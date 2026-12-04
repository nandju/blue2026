// pnpm migrate:local-to-supabase [--dry-run]
//
// Transfère les données du pilote local vers Supabase :
//   data/*.json            → tables (même schéma que lib/data/supabase/*)
//   public/uploads/**      → bucket public "uploads"
//   data/recruitment-files → bucket privé "recruitment-files"
//   data/payment-files     → bucket privé "payment-files"
//
// Idempotent : relançable sans doublons (upserts sur clés naturelles ou
// vérifications d'existence). Les URL des médias n'ont PAS à être réécrites :
// le pilote supabase conserve le format "/uploads/<chemin>" et la route
// app/uploads/[...path] redirige vers l'URL publique du bucket.
//
// Prérequis : migrations exécutées (docs/SUPABASE-SETUP.sql) + .env.local avec
// NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY.

import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const DRY = process.argv.includes("--dry-run");
const ROOT = process.cwd();
const DATA = path.join(ROOT, "data");
const UPLOADS = path.join(ROOT, "public", "uploads");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
	console.error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis (.env.local).");
	process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false } });

const report = { created: [], skipped: [], errors: [] };
const ok = (label) => report.created.push(label);
const skip = (label) => report.skipped.push(label);
const errMsg = (e) =>
	[e?.message, e?.details, e?.hint, e?.code].filter(Boolean).join(" — ") ||
	(typeof e === "string" ? e : JSON.stringify(e));
const fail = (label, e) => {
	const msg = errMsg(e);
	report.errors.push(`${label} : ${msg}`);
	console.error(`  ✗ ${label} : ${msg}`);
};

const MIME_BY_EXT = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".pdf": "application/pdf",
	".mp4": "video/mp4",
	".webm": "video/webm",
};
const contentTypeOf = (name) =>
	MIME_BY_EXT[path.extname(name).toLowerCase()] || "application/octet-stream";

async function readJson(name, fallback = null) {
	try {
		return JSON.parse(await fs.readFile(path.join(DATA, `${name}.json`), "utf8"));
	} catch {
		return fallback;
	}
}
const byTxt = (by) => (by ? JSON.stringify({ name: by.name || null, department: by.department || null }) : null);
const by2 = (p, by) => (by ? { [`${p}_by_name`]: by.name || null, [`${p}_by_department`]: by.department || null } : {});

/** Upsert par paquets ; idempotent via onConflict. */
async function upsertTable(table, rows, onConflict, label) {
	if (!rows.length) return skip(`${label} : rien`);
	for (let i = 0; i < rows.length; i += 200) {
		const chunk = rows.slice(i, i + 200);
		if (DRY) continue;
		const { error } = await sb.from(table).upsert(chunk, { onConflict, ignoreDuplicates: true });
		if (error) return fail(label, error);
	}
	ok(`${label} : ${rows.length} ligne(s)${DRY ? " (dry-run)" : ""}`);
}

/** Insertion seulement des lignes absentes (tables sans clé de reprise). */
async function insertMissing(table, rows, matchCols, label) {
	if (!rows.length) return skip(`${label} : rien`);
	if (DRY) return ok(`${label} : ${rows.length} ligne(s) à insérer (dry-run)`);
	let done = 0;
	for (const r of rows) {
		let q = sb.from(table).select("id", { count: "exact", head: true });
		for (const c of matchCols) q = q.eq(c, r[c]);
		const { count, error: e1 } = await q;
		if (e1) { fail(`${label} (vérif)`, e1); continue; }
		if (count > 0) { skip(`${label} ${matchCols.map((c) => r[c]).join("/")}`); continue; }
		const { error } = await sb.from(table).insert(r);
		if (error) fail(`${label}`, error);
		else done++;
	}
	if (done) ok(`${label} : ${done} ligne(s) insérée(s)`);
	else skip(`${label} : déjà à jour`);
}

async function uploadDir(localDir, bucket, prefix = "") {
	let entries;
	try {
		entries = await fs.readdir(localDir, { withFileTypes: true });
	} catch {
		return skip(`${bucket} : dossier ${path.basename(localDir)} absent`);
	}
	for (const e of entries) {
		const p = path.join(localDir, e.name);
		if (e.isDirectory()) {
			await uploadDir(p, bucket, `${prefix}${e.name}/`);
			continue;
		}
		const storagePath = `${prefix}${e.name}`;
		if (DRY) { ok(`${bucket}/${storagePath} (dry-run)`); continue; }
		const buf = await fs.readFile(p);
		const { error } = await sb.storage.from(bucket).upload(storagePath, buf, {
			upsert: true,
			contentType: contentTypeOf(e.name),
		});
		if (error) fail(`${bucket}/${storagePath}`, error);
		else ok(`${bucket}/${storagePath}`);
	}
}

// ─── Références existantes en base (pour écarter les orphelins) ────────────

const idsCache = new Map();
async function existingIds(table, col = "id") {
	const k = `${table}.${col}`;
	if (!idsCache.has(k)) {
		const ids = new Set();
		for (let from = 0; ; from += 1000) {
			const { data, error } = await sb.from(table).select(col).range(from, from + 999);
			if (error) { fail(`références ${table}`, error); break; }
			for (const r of data) ids.add(r[col]);
			if (data.length < 1000) break;
		}
		idsCache.set(k, ids);
	}
	return idsCache.get(k);
}

/** Retire les lignes dont la clé étrangère n'existe ni en base ni dans le lot local. */
function withoutOrphans(rows, fk, refIds, label) {
	const kept = [];
	let orphans = 0;
	for (const r of rows) {
		if (!r[fk] || refIds.has(r[fk])) kept.push(r);
		else orphans++;
	}
	if (orphans) skip(`${label} : ${orphans} ligne(s) ignorée(s) — référence absente (${fk})`);
	return kept;
}

// ─── Pré-vérification (--dry-run uniquement) ───────────────────────────────
// Vérifie réellement : existence + lecture de chaque table cible, privilèges
// d'écriture via migration_write_probe (INSERT tenté puis annulé), et accès +
// envoi effectif sur chaque bucket (fichier sonde créé puis supprimé).

const TARGET_TABLES = [
	"site_content", "site_settings", "admin_credentials", "projects", "media",
	"volunteer_of_month", "courses", "recruitment_forms",
	"recruitment_submissions", "recruitment_status_history",
	"recruitment_link_clicks", "members", "member_sequence", "course_access",
	"learner_progress", "registrations", "quiz_results",
	"certificate_requests", "payments", "chat_users", "chat_messages",
	"admin_login_logs", "admin_activity_logs",
];
const TARGET_BUCKETS = ["uploads", "recruitment-files", "payment-files"];

async function preflight() {
	console.log("──── Pré-vérification des droits ────────────");
	let probeAvailable = true;
	for (const t of TARGET_TABLES) {
		const { error: e1 } = await sb.from(t).select("*", { count: "exact", head: true });
		if (e1) { fail(`lecture ${t}`, e1); continue; }
		if (!probeAvailable) { ok(`${t} : lecture ok`); continue; }
		const { data: canWrite, error: e2 } = await sb.rpc("migration_write_probe", { p_table: t });
		if (e2) {
			probeAvailable = false;
			fail("migration_write_probe", { message: "fonction absente — exécutez la migration 0013", details: errMsg(e2) });
		} else if (canWrite !== true) {
			fail(`${t} : écriture refusée pour service_role`, "migration_write_probe a renvoyé false");
		} else {
			ok(`${t} : lecture + écriture ok`);
		}
	}
	for (const b of TARGET_BUCKETS) {
		// Sonde en image/png : MIME autorisé par les trois buckets.
		const probePath = `.__probe-${Date.now()}.png`;
		const { error: e1 } = await sb.storage.from(b).list("", { limit: 1 });
		if (e1) { fail(`bucket ${b} (lecture)`, e1); continue; }
		const { error: e2 } = await sb.storage.from(b).upload(probePath, Buffer.from("probe"), { contentType: "image/png" });
		if (e2) { fail(`bucket ${b} (envoi sonde)`, e2); continue; }
		await sb.storage.from(b).remove([probePath]);
		ok(`bucket ${b} : lecture + envoi ok`);
	}
	console.log("");
}

// ─── Mappings fichiers → tables ────────────────────────────────────────────

async function run() {
	console.log(`Migration local → Supabase ${DRY ? "(DRY-RUN — aucune écriture)" : ""}\n`);
	if (DRY) await preflight();

	// Contenu + réglages : {key: {value, isDefault, updatedAt, updatedBy}}
	for (const [file, table] of [["content", "site_content"], ["settings", "site_settings"]]) {
		const data = (await readJson(file, {})) || {};
		const rows = Object.entries(data).map(([k, v]) => ({
			key: k, value: v?.value ?? null, is_default: !!v?.isDefault,
			updated_at: v?.updatedAt || new Date().toISOString(),
			...by2("updated", v?.updatedBy),
		}));
		await upsertTable(table, rows, "key", table);
	}

	// Identifiants admin enregistrés (si présents)
	const creds = await readJson("admin-credentials", null);
	if (creds?.email && creds?.passwordHash) {
		await upsertTable("admin_credentials", [{ id: 1, email: creds.email, password_hash: creds.passwordHash, updated_at: creds.updatedAt || new Date().toISOString() }], "id", "admin_credentials");
	}

	// Projets
	const projects = (await readJson("projects", [])) || [];
	await upsertTable("projects", projects.map((p, i) => ({
		id: p.slug || p.id, slug: p.slug || p.id, title: p.title || "",
		description: p.desc || p.description || [], year: p.year || null,
		thumbnail: p.thumbnail || null, images: p.images || [], tags: p.tech || p.tags || [],
		categories: p.category || p.categories || [], show: p.show !== false,
		preview: p.preview || null, code: p.code || null, position: p.position ?? i,
		created_at: p.createdAt || new Date().toISOString(), updated_at: p.updatedAt || new Date().toISOString(),
		...by2("created", p.createdBy), ...by2("updated", p.updatedBy),
	})), "id", "projects");

	// Médiathèque
	const media = (await readJson("media", [])) || [];
	await upsertTable("media", media.map((m) => ({
		id: m.id, type: m.type, folder: m.folder || "general", url: m.url,
		storage_path: m.storagePath, original_name: m.originalName || "fichier",
		mime: m.mime || "application/octet-stream", size: Number(m.size) || 0,
		width: m.width ?? null, height: m.height ?? null, alt: m.alt || "",
		created_at: m.createdAt || new Date().toISOString(), ...by2("uploaded", m.uploadedBy),
	})), "id", "media");

	// Bénévole du mois — upsert délicat : index uniques « un par mois » et
	// « un seul publié ». On dépublie tout d'abord si nécessaire, puis on
	// rattache chaque fiche locale à la ligne existante (par id ou par mois).
	const vols = (await readJson("volunteers", [])) || [];
	const volRows = vols.map((v) => ({
		id: v.id, first_name: v.firstName || "", last_name: v.lastName || "",
		location: v.location || null, photo_url: v.photo || v.photoUrl || null,
		actions: v.actions || null, contribution: v.contribution || null,
		period: v.period || new Date().toISOString(), active: v.active !== false,
		month: v.month || null, published: !!v.published, notify_enabled: !!v.notifyEnabled,
		show_popup: v.showPopup !== false, show_banner: !!v.showBanner, show_petals: v.showPetals !== false,
		notify_from: v.notifyFrom || null, notify_until: v.notifyUntil || null,
		popup_delay_ms: v.popupDelayMs ?? 1800, frequency: v.frequency || "session",
		notify_version: v.notifyVersion ?? 1,
		text_badge: v.texts?.badge || null, text_banner: v.texts?.bannerText || null,
		text_popup_button: v.texts?.popupButton || null, text_banner_button: v.texts?.bannerButton || null,
		updated_at: v.updatedAt || new Date().toISOString(), ...by2("updated", v.updatedBy),
	}));
	if (!volRows.length) skip("volunteer_of_month : rien");
	else if (DRY) ok(`volunteer_of_month : ${volRows.length} ligne(s) (dry-run)`);
	else {
		try {
			if (volRows.some((r) => r.published)) {
				const { error } = await sb.from("volunteer_of_month").update({ published: false }).eq("published", true);
				if (error) throw error;
			}
			const { data: existing, error: e0 } = await sb.from("volunteer_of_month").select("id, month");
			if (e0) throw e0;
			const byId = new Map(existing.map((r) => [r.id, r]));
			const byMonth = new Map(existing.filter((r) => r.month).map((r) => [r.month, r]));
			for (const row of volRows) {
				const target = byId.get(row.id) || byMonth.get(row.month);
				const { id: _omit, ...payload } = row;
				const { error } = target
					? await sb.from("volunteer_of_month").update(payload).eq("id", target.id)
					: await sb.from("volunteer_of_month").insert(row);
				if (error) return fail("volunteer_of_month", error);
			}
			ok(`volunteer_of_month : ${volRows.length} ligne(s)`);
		} catch (e) {
			fail("volunteer_of_month", e);
		}
	}

	// Formations
	const courses = (await readJson("courses", [])) || [];
	await upsertTable("courses", courses.map((c) => ({
		id: c.id, title: c.title || "", description: c.description || "",
		category: c.category || "environnement", level: c.level || "Débutant",
		duration: c.duration || "", video: c.video || "", sections: c.sections || [],
		resources: c.resources || [], quiz: c.quiz || [], enrolled: Number(c.enrolled) || 0,
		status: c.status || "published", source_pdf: c.sourcePdf || c.source_pdf || null,
		cover: c.cover || null, pass_threshold: c.passThreshold ?? c.pass_threshold ?? 80,
		quiz_duration_min: c.quizDurationMin ?? c.quiz_duration_min ?? 20,
		objectives: c.objectives || [], glossary: c.glossary || [],
		ai_provider: c.aiProvider || c.ai_provider || null, ai_model: c.aiModel || c.ai_model || null,
		generated_at: c.generatedAt || c.generated_at || null,
		created_at: c.createdAt || new Date().toISOString(), updated_at: c.updatedAt || new Date().toISOString(),
		...by2("created", c.createdBy), ...by2("updated", c.updatedBy),
	})), "id", "courses");

	// Recrutement : formulaires puis candidatures (+ historique) puis clics
	const forms = (await readJson("recruitment", [])) || [];
	await upsertTable("recruitment_forms", forms.map((f, i) => ({
		id: f.id, slug: f.slug, title: f.title || "", type: f.type || "other",
		type_other: f.typeOther || null, summary: f.summary || null, description: f.description || null,
		cover_image: f.coverImage || null, location: f.location || null,
		confirmation_message: f.confirmationMessage || null, max_submissions: f.maxSubmissions ?? null,
		position: f.position ?? i, featured: !!f.featured, published: !!f.published, hidden: !!f.hidden,
		visible_from: f.visibleFrom || null, visible_until: f.visibleUntil || null,
		apply_from: f.applyFrom || null, apply_until: f.applyUntil || null,
		fields: f.fields || [], buttons: f.buttons || [],
		created_by: byTxt(f.createdBy), updated_by: byTxt(f.updatedBy),
		created_at: f.createdAt || new Date().toISOString(), updated_at: f.updatedAt || new Date().toISOString(),
	})), "id", "recruitment_forms");

	const subs = (await readJson("recruitment-submissions", [])) || [];
	const formRef = new Set([...(await existingIds("recruitment_forms")), ...forms.map((f) => f.id)]);
	const subRows = withoutOrphans(
		subs.map((s) => ({
			id: s.id, form_id: s.formId, answers: s.answers || {}, email: s.email || null,
			phone: s.phone || null, ip: s.ip || null, status: s.status || "new",
			note: s.note || null, created_at: s.createdAt || new Date().toISOString(),
		})),
		"form_id", formRef, "recruitment_submissions"
	);
	await upsertTable("recruitment_submissions", subRows, "id", "recruitment_submissions");
	const subRef = new Set([...(await existingIds("recruitment_submissions")), ...subRows.map((s) => s.id)]);

	const hist = withoutOrphans(
		subs.flatMap((s) =>
			(s.history || []).map((h) => ({
				submission_id: s.id, from_status: h.from ?? h.fromStatus ?? null,
				to_status: h.status || h.to || h.toStatus || "new", changed_by: h.by || h.changedBy || null,
				changed_at: h.at || h.changedAt || new Date().toISOString(),
			}))
		),
		"submission_id", subRef, "recruitment_status_history"
	);
	await insertMissing("recruitment_status_history", hist, ["submission_id", "to_status", "changed_at"], "recruitment_status_history");

	const clicks = (await readJson("recruitment-clicks", [])) || [];
	await insertMissing("recruitment_link_clicks", withoutOrphans(
		clicks.map((c) => ({
			form_id: c.formId, button_id: c.buttonId, clicked_at: c.at || c.clickedAt || new Date().toISOString(),
		})).filter((c) => c.form_id && c.button_id),
		"form_id", formRef, "recruitment_link_clicks"
	), ["form_id", "button_id", "clicked_at"], "recruitment_link_clicks");

	// Membres + séquence
	const members = (await readJson("members", [])) || [];
	await upsertTable("members", members.map((m) => ({
		id: m.id, kind: m.kind || "member", identifier: m.identifier,
		first_name: m.firstName || "", last_name: m.lastName || "", phone: m.phone || "",
		email: m.email || null, commune: m.commune || null,
		joined_at: m.joinedAt || new Date().toISOString(), status: m.status || "pending",
		activities_count: Number(m.activitiesCount) || 0, tshirt: !!m.tshirt,
		department: m.department || null, notes: m.notes || null, origin: m.origin || "manual",
		submission_id: m.submissionId || null, access_code_hash: m.accessCodeHash || null,
		code_version: m.codeVersion ?? 0, access_disabled: !!m.accessDisabled,
		chat_user_id: m.chatUserId || null,
		created_by: byTxt(m.createdBy), updated_by: byTxt(m.updatedBy),
		created_at: m.createdAt || new Date().toISOString(), updated_at: m.updatedAt || new Date().toISOString(),
	})), "id", "members");

	const seq = await readJson("member-sequence", null);
	const seqRows = Array.isArray(seq)
		? seq.map((s) => ({ kind: s.kind || s.id, next: s.next ?? s.value ?? 1 })).filter((s) => ["member", "external"].includes(s.kind))
		: seq && typeof seq === "object"
			? Object.entries(seq).map(([k, v]) => ({ kind: k, next: typeof v === "object" ? v.next ?? 1 : v })).filter((s) => ["member", "external"].includes(s.kind))
			: [];
	await upsertTable("member_sequence", seqRows, "kind", "member_sequence");

	// Accès formations + progression (références : membres + formations)
	const memberRef = new Set([...(await existingIds("members")), ...members.map((m) => m.id)]);
	const courseRef = new Set([...(await existingIds("courses")), ...courses.map((c) => c.id)]);
	const access = (await readJson("course-access", [])) || [];
	const accessRows = withoutOrphans(withoutOrphans(access.map((a) => ({
		member_id: a.memberId || a.member_id, course_id: a.courseId || a.course_id,
		payment_id: a.paymentId || a.payment_id || null, granted_at: a.grantedAt || a.granted_at || new Date().toISOString(),
	})).filter((a) => a.member_id && a.course_id), "member_id", memberRef, "course_access"),
		"course_id", courseRef, "course_access");
	await upsertTable("course_access", accessRows, "member_id,course_id", "course_access");

	const progress = (await readJson("learner-progress", [])) || [];
	const progressRows = withoutOrphans(withoutOrphans(progress.map((p) => ({
		learner_id: p.learnerId || p.learner_id, course_id: p.courseId || p.course_id,
		modules_read: p.modulesRead || p.modules_read || [],
		updated_at: p.updatedAt || new Date().toISOString(), created_at: p.createdAt || new Date().toISOString(),
	})).filter((p) => p.learner_id && p.course_id), "learner_id", memberRef, "learner_progress"),
		"course_id", courseRef, "learner_progress");
	await upsertTable("learner_progress", progressRows, "learner_id,course_id", "learner_progress");

	// Inscriptions, quiz, certificats
	const regs = (await readJson("registrations", [])) || [];
	await insertMissing("registrations", withoutOrphans(regs.map((r) => ({
		course_id: r.courseId, first_name: r.firstName || "", last_name: r.lastName || "",
		age: r.age ?? null, organization: r.organization || null, whatsapp: r.whatsapp || "",
		email: r.email || "", created_at: r.createdAt || new Date().toISOString(),
	})).filter((r) => r.course_id && r.email), "course_id", courseRef, "registrations"), ["course_id", "email"], "registrations");

	const quiz = (await readJson("quiz-results", [])) || [];
	await insertMissing("quiz_results", withoutOrphans(quiz.map((r) => ({
		course_id: r.courseId, email: r.email || "", learner_id: r.learnerId || null,
		score: r.score ?? 0, correct: r.correct ?? 0, total: r.total ?? 0, passed: !!r.passed,
		created_at: r.createdAt || new Date().toISOString(),
	})).filter((r) => r.course_id && r.email), "course_id", courseRef, "quiz_results"), ["course_id", "email", "created_at"], "quiz_results");

	const certs = (await readJson("certificate-requests", [])) || [];
	await insertMissing("certificate_requests", withoutOrphans(certs.map((r) => ({
		course_id: r.courseId, course_title: r.courseTitle || "", email: r.email || "",
		learner_id: r.learnerId || null, first_name: r.firstName || "", last_name: r.lastName || "",
		score: r.score ?? 0, payment_info: r.paymentInfo || null, status: r.status || "pending",
		created_at: r.createdAt || new Date().toISOString(), updated_at: r.updatedAt || new Date().toISOString(),
		...by2("updated", r.updatedBy),
	})).filter((r) => r.course_id && r.email), "course_id", courseRef, "certificate_requests"), ["course_id", "email", "created_at"], "certificate_requests");

	// Paiements
	const pays = (await readJson("payments", [])) || [];
	const paysRows = withoutOrphans(pays.map((p) => ({
		id: p.id, course_id: p.courseId, course_title: p.courseTitle || null,
		amount_fcfa: p.amountFcfa ?? null, first_name: p.firstName || "", last_name: p.lastName || "",
		phone: p.phone || "", email: p.email || null, operator: p.operator || "orange",
		transaction_ref: p.transactionRef, screenshot: p.screenshot || null,
		status: p.status || "pending", reject_reason: p.rejectReason || null,
		member_id: p.memberId || null, ip: p.ip || null,
		decided_by: byTxt(p.decidedBy), decided_at: p.decidedAt || null,
		created_at: p.createdAt || new Date().toISOString(),
	})).filter((p) => p.id && p.course_id && p.transaction_ref), "course_id", courseRef, "payments");
	await upsertTable("payments", paysRows, "id", "payments");

	// MR BLUE : utilisateurs puis messages (ordre des clés étrangères)
	const chatUsers = (await readJson("chat-users", [])) || [];
	await upsertTable("chat_users", chatUsers.map((u) => ({
		id: u.id, session_id: u.sessionId, last_name: u.lastName || null, first_name: u.firstName || null,
		age: u.age || null, location: u.location || null, job: u.job || null,
		is_member: !!u.isMember, motivation: u.motivation || null, member_id: u.memberId || null,
		created_at: u.createdAt || new Date().toISOString(),
	})).filter((u) => u.id && u.session_id), "id", "chat_users");

	const chatMsgs = (await readJson("chat-messages", [])) || [];
	const chatUserRef = new Set([...(await existingIds("chat_users")), ...chatUsers.map((u) => u.id)]);
	await insertMissing("chat_messages", withoutOrphans(chatMsgs.map((m) => ({
		chat_user_id: m.chatUserId || m.userId || m.chat_user_id,
		user_message: m.userMessage || m.user_message || "", ai_response: m.aiResponse || m.ai_response || "",
		created_at: m.createdAt || new Date().toISOString(),
	})).filter((m) => m.chat_user_id), "chat_user_id", chatUserRef, "chat_messages"), ["chat_user_id", "created_at"], "chat_messages");

	// Journaux admin
	const logins = (await readJson("admin-logins", [])) || [];
	await upsertTable("admin_login_logs", logins.map((l) => ({
		id: l.id, at: l.at || new Date().toISOString(), name: l.name || "", department: l.department || "",
		email: l.email || null, success: !!l.success, reason: l.reason || null, ip: l.ip || null,
		user_agent: l.userAgent || null, browser: l.browser || null, os: l.os || null,
		device: l.device || null, expires_at: l.expiresAt || null, logout_at: l.logoutAt || null,
		logout_reason: l.logoutReason || null,
	})).filter((l) => l.id), "id", "admin_login_logs");

	const acts = (await readJson("admin-activities", [])) || [];
	await upsertTable("admin_activity_logs", acts.map((a) => ({
		id: a.id, at: a.at || new Date().toISOString(), login_id: a.loginId || null,
		name: a.name || "", department: a.department || "", email: a.email || null,
		action: a.action || "", module: a.module || "", target: a.target || null, changes: a.changes || [],
	})).filter((a) => a.id), "id", "admin_activity_logs");

	// ─── Fichiers ──────────────────────────────────────────────────────────
	await uploadDir(UPLOADS, "uploads");
	await uploadDir(path.join(DATA, "recruitment-files"), "recruitment-files");
	await uploadDir(path.join(DATA, "payment-files"), "payment-files");

	// ─── Retrait du bucket "media" (remplacé par "uploads") ───────────────
	// Suppression interdite en SQL → API Storage ; "non trouvé" est ignoré.
	{
		const { data: buckets } = await sb.storage.listBuckets();
		const exists = (buckets || []).some((b) => b.id === "media" || b.name === "media");
		if (!exists) skip("bucket media : déjà absent");
		else if (DRY) ok("bucket media : serait supprimé (dry-run)");
		else {
			const { error } = await sb.storage.deleteBucket("media");
			if (error) fail("bucket media (suppression)", error);
			else ok("bucket media : supprimé");
		}
	}

	// ─── Recalage des séquences identity (ids insérés explicitement) ──────
	if (!DRY) {
		const { error } = await sb.rpc("reset_identity_sequences");
		if (error) fail("reset_identity_sequences", error);
		else ok("séquences identity recalées");
	}

	// ─── Rapport ───────────────────────────────────────────────────────────
	console.log("\n──── Rapport ──────────────────────────────");
	console.log(`Créés / envoyés : ${report.created.length}`);
	report.created.slice(0, 40).forEach((l) => console.log(`  ✓ ${l}`));
	if (report.created.length > 40) console.log(`  … et ${report.created.length - 40} autres`);
	console.log(`Ignorés (déjà présents / vides) : ${report.skipped.length}`);
	console.log(`Erreurs : ${report.errors.length}`);
	report.errors.forEach((l) => console.log(`  ✗ ${l}`));
	process.exit(report.errors.length ? 1 : 0);
}

run().catch((e) => {
	console.error("Migration interrompue :", e);
	process.exit(1);
});
