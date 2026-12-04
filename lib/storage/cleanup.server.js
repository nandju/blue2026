import "server-only";
import { storageAdmin, media, payments, recruitment, chat, adminLog, courses } from "@/lib/data";

// Centre de nettoyage (/admin/stockage → onglet « Libérer de l'espace »).
// Chaque outil expose preview(params) → { count, bytes, items, hint } et
// execute(params) → { removed, freedBytes }. AUCUNE suppression automatique :
// tout part d'une action explicite de l'admin. Jamais touchés : membres,
// fiches de paiement, certificats, formations publiées, contenu, réglages.

const MB = 1024 * 1024;
const day = 86400000;
const month = 30 * day;
const isoDaysAgo = (n) => new Date(Date.now() - n * day).toISOString();
const isoMonthsAgo = (n) => new Date(Date.now() - n * month).toISOString();

const BUCKETS = ["uploads", "recruitment-files", "payment-files"];

// ─── 1. Fichiers les plus lourds ──────────────────────────────────────────
async function previewTopFiles() {
	const all = [];
	for (const b of BUCKETS) {
		for (const f of await storageAdmin.listFiles(b)) all.push({ bucket: b, ...f });
	}
	all.sort((a, b) => b.bytes - a.bytes);
	const items = [];
	for (const f of all.slice(0, 50)) {
		let usage = null;
		if (f.bucket === "uploads") {
			const u = await media.findUsages(`/uploads/${f.name}`).catch(() => []);
			usage = u.map((x) => x.label).join(", ") || null;
		}
		items.push({ ...f, usage });
	}
	return { count: items.length, bytes: items.reduce((s, i) => s + i.bytes, 0), items };
}
async function executeTopFiles({ items = [] }) {
	const byBucket = {};
	for (const i of items) (byBucket[i.bucket] ??= []).push(i.name);
	let removed = 0;
	let freed = 0;
	for (const [bucket, names] of Object.entries(byBucket)) {
		const files = await storageAdmin.listFiles(bucket);
		freed += files.filter((f) => names.includes(f.name)).reduce((s, f) => s + f.bytes, 0);
		removed += await storageAdmin.removeFiles(bucket, names);
		// Si un fichier du bucket public était référencé en médiathèque, on
		// retire aussi sa fiche pour ne pas garder d'entrée morte.
		if (bucket === "uploads") {
			for (const n of names) {
				const rec = await media.getByUrl(`/uploads/${n}`);
				if (rec) await media.remove(rec.id).catch(() => {});
			}
		}
	}
	return { removed, freedBytes: freed };
}

// ─── 2. Médias inutilisés ─────────────────────────────────────────────────
async function findUnusedMedia() {
	const list = await media.list({});
	const unused = [];
	for (const m of list) {
		const u = await media.findUsages(m.url).catch(() => []);
		if (!u.length) unused.push(m);
	}
	return unused;
}
async function previewUnusedMedia() {
	const unused = await findUnusedMedia();
	return {
		count: unused.length,
		bytes: unused.reduce((s, m) => s + (Number(m.size) || 0), 0),
		items: unused.map((m) => ({ id: m.id, name: m.originalName, url: m.url, bytes: Number(m.size) || 0 })),
	};
}
async function executeUnusedMedia() {
	const unused = await findUnusedMedia();
	let freed = 0;
	let removed = 0;
	for (const m of unused) {
		try {
			await media.deleteFile(m.storagePath);
			await media.remove(m.id);
			freed += Number(m.size) || 0;
			removed++;
		} catch {}
	}
	return { removed, freedBytes: freed };
}

// ─── 3. Captures de paiement décidées ─────────────────────────────────────
async function oldDecidedPayments(days) {
	const limit = isoDaysAgo(days);
	return (await payments.list({})).filter((p) => p.screenshot && p.status !== "pending" && (p.decidedAt || p.createdAt) < limit);
}
async function previewPaymentShots({ days = 90 }) {
	const list = await oldDecidedPayments(days);
	return { count: list.length, bytes: null, items: list.map((p) => ({ id: p.id, label: `${p.firstName} ${p.lastName} — ${p.transactionRef}`, screenshot: p.screenshot, status: p.status })) };
}
async function executePaymentShots({ days = 90 }) {
	const list = await oldDecidedPayments(days);
	let removed = 0;
	for (const p of list) {
		await storageAdmin.removeFiles("payment-files", [p.screenshot]).catch(() => 0);
		removed++;
	}
	return { removed, freedBytes: null };
}

// ─── 4. Pièces jointes de candidatures ────────────────────────────────────
async function oldSubmissionFiles({ days, months }) {
	const files = await storageAdmin.listFiles("recruitment-files");
	// Pièces des candidatures rejetées > days, et de tout formulaire clôturé
	// (statut closed ou applyUntil passé) depuis > months.
	const rejected = [];
	for (const form of await recruitment.list({})) {
		const res = await recruitment.listSubmissions(form.id, { status: "rejected", all: true });
		for (const s of res.items || res) if ((s.createdAt || "") < isoDaysAgo(days)) rejected.push(s);
	}
	const wanted = new Set();
	for (const s of rejected) for (const v of Object.values(s.answers || {})) if (v?.storagePath) wanted.add(v.storagePath);
	const closedCut = isoMonthsAgo(months);
	for (const form of await recruitment.list({})) {
		const closed = form.status === "closed" || (form.applyUntil && form.applyUntil < closedCut);
		if (!closed) continue;
		const res = await recruitment.listSubmissions(form.id, { all: true });
		for (const s of res.items || res) for (const v of Object.values(s.answers || {})) if (v?.storagePath) wanted.add(v.storagePath);
	}
	return files.filter((f) => wanted.has(f.name));
}
async function previewSubmissionFiles({ days = 90, months = 6 }) {
	const list = await oldSubmissionFiles({ days, months });
	return { count: list.length, bytes: list.reduce((s, f) => s + f.bytes, 0), items: list.map((f) => ({ name: f.name, bytes: f.bytes })) };
}
async function executeSubmissionFiles({ days = 90, months = 6 }) {
	const list = await oldSubmissionFiles({ days, months });
	const freed = list.reduce((s, f) => s + f.bytes, 0);
	const removed = await storageAdmin.removeFiles("recruitment-files", list.map((f) => f.name));
	return { removed, freedBytes: freed };
}

// ─── 5. Conversations MR BLUE anciennes ───────────────────────────────────
async function oldChatUsers(months) {
	const cut = isoMonthsAgo(months);
	const res = await chat.listUsers({ all: true });
	return (res.items || res || []).filter((u) => (u.createdAt || "") < cut);
}
async function previewConversations({ months = 6 }) {
	const list = await oldChatUsers(months);
	return { count: list.length, bytes: null, items: list.map((u) => ({ id: u.id, label: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.id, at: u.createdAt })) };
}
async function executeConversations({ months = 6 }) {
	const list = await oldChatUsers(months);
	let removed = 0;
	for (const u of list) {
		await chat.removeUser(u.id).catch(() => {});
		removed++;
	}
	return { removed, freedBytes: null };
}

// ─── 6. Journal des connexions > 12 mois ──────────────────────────────────
async function previewLogins({ months = 12 }) {
	const cut = isoMonthsAgo(months);
	const { items } = await adminLog.listLogins({ to: cut, all: true });
	return { count: items.length, bytes: null, items: items.slice(0, 50).map((l) => ({ label: `${l.name} — ${l.success ? "connexion" : "échec"}`, at: l.at })) };
}
async function executeLogins({ months = 12 }) {
	const removed = await adminLog.purgeLogins(isoMonthsAgo(months));
	return { removed, freedBytes: null };
}

// ─── 7. Brouillons abandonnés ─────────────────────────────────────────────
async function oldDrafts(months) {
	const cut = isoMonthsAgo(months);
	const drafts = [];
	for (const c of await courses.list({})) {
		if (c.status === "draft" && (c.updatedAt || c.createdAt || "") < cut) drafts.push({ kind: "formation", id: c.id, label: c.title, at: c.updatedAt || c.createdAt });
	}
	for (const f of await recruitment.list({})) {
		if (!f.published && (f.updatedAt || f.createdAt || "") < cut) drafts.push({ kind: "recrutement", id: f.id, label: f.title, at: f.updatedAt || f.createdAt });
	}
	return drafts;
}
async function previewDrafts({ months = 6 }) {
	const list = await oldDrafts(months);
	return { count: list.length, bytes: null, items: list };
}
async function executeDrafts({ months = 6 }) {
	const list = await oldDrafts(months);
	let removed = 0;
	for (const d of list) {
		if (d.kind === "formation") await courses.remove(d.id).catch(() => {});
		else await recruitment.remove(d.id).catch(() => {});
		removed++;
	}
	return { removed, freedBytes: null };
}

// ─── 8. Optimisation des images > 2000 px ─────────────────────────────────
async function oversizedImages() {
	const list = await media.list({ type: "image" });
	return list.filter((m) => (m.width || 0) > 2000 || (m.height || 0) > 2000 || !/\.webp$/i.test(m.url));
}
async function previewOptimize() {
	const list = await oversizedImages();
	return {
		count: list.length,
		bytes: list.reduce((s, m) => s + (Number(m.size) || 0), 0),
		items: list.map((m) => ({ id: m.id, name: m.originalName, bytes: Number(m.size) || 0, dims: `${m.width || "?"}×${m.height || "?"}` })),
	};
}
// Réencode EN PLACE (même storagePath, même url) pour ne casser aucune
// référence dans le contenu. Seul le poids change ; mime/dims mis à jour.
async function executeOptimize() {
	const sharp = (await import("sharp")).default;
	const list = await oversizedImages();
	let freed = 0;
	let done = 0;
	for (const m of list) {
		try {
			const file = await media.openFile(m.storagePath);
			if (!file?.stream) continue;
			const buf = Buffer.from(await new Response(file.stream).arrayBuffer());
			const out = await sharp(buf).resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
			if (out.length >= buf.length) continue; // pas de gain
			await media.overwriteFile(m.storagePath, out);
			freed += buf.length - out.length;
			done++;
		} catch {}
	}
	return { removed: done, freedBytes: freed };
}

export const CLEANUP_TOOLS = {
	"top-files": { label: "Fichiers les plus lourds", preview: previewTopFiles, execute: executeTopFiles, needsItems: true },
	"unused-media": { label: "Médias inutilisés", preview: previewUnusedMedia, execute: executeUnusedMedia },
	"payment-screenshots": { label: "Captures de paiement traités", preview: previewPaymentShots, execute: executePaymentShots, daysParam: true, exportUrl: "/api/admin/payments/export" },
	"submission-files": { label: "Pièces jointes de candidatures", preview: previewSubmissionFiles, execute: executeSubmissionFiles, daysParam: true, monthsParam: true },
	"old-conversations": { label: "Conversations MR BLUE anciennes", preview: previewConversations, execute: executeConversations, monthsParam: true, exportUrl: "/api/admin/chat-users/export" },
	"old-logins": { label: "Journal des connexions > 12 mois", preview: previewLogins, execute: executeLogins, monthsParam: true, exportUrl: "/api/admin/logs/export?type=logins", exportRequired: true },
	"old-drafts": { label: "Brouillons abandonnés", preview: previewDrafts, execute: executeDrafts, monthsParam: true },
	"optimize-images": { label: "Optimiser les images", preview: previewOptimize, execute: executeOptimize },
};
