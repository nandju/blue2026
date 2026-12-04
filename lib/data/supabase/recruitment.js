import "server-only";
import crypto from "node:crypto";
import { sb, BUCKETS } from "./client";
import { run, runMaybe, runOne, nowIso, sameId, byToText, byFromText } from "./helpers";
import { BadRequestError, ConflictError, NotFoundError } from "../errors";
import { computeStatus, contactOf } from "@/lib/recruitmentModel";

// Recrutements : recruitment_forms + recruitment_submissions +
// recruitment_status_history + recruitment_link_clicks.
// Les pièces jointes vont dans le bucket PRIVÉ "recruitment-files".

const FORM_FIELDS = [
	"title", "slug", "type", "typeOther", "summary", "description", "coverImage", "location",
	"confirmationMessage", "maxSubmissions", "position", "featured",
	"published", "hidden", "visibleFrom", "visibleUntil", "applyFrom", "applyUntil",
	"fields", "buttons",
];

const FORM_COLS = {
	title: "title", slug: "slug", type: "type", typeOther: "type_other",
	summary: "summary", description: "description", coverImage: "cover_image",
	location: "location", confirmationMessage: "confirmation_message",
	maxSubmissions: "max_submissions", position: "position", featured: "featured",
	published: "published", hidden: "hidden",
	visibleFrom: "visible_from", visibleUntil: "visible_until",
	applyFrom: "apply_from", applyUntil: "apply_until",
	fields: "fields", buttons: "buttons",
};

const pickForm = (f = {}) =>
	Object.fromEntries(FORM_FIELDS.filter((k) => f[k] !== undefined).map((k) => [FORM_COLS[k], f[k]]));

const formFromRow = (r) =>
	r && {
		id: r.id,
		...Object.fromEntries(Object.entries(FORM_COLS).map(([k, col]) => [k, r[col]])),
		createdBy: byFromText(r.created_by),
		updatedBy: byFromText(r.updated_by),
		createdAt: r.created_at,
		updatedAt: r.updated_at,
	};

const subFromRow = (r, history = []) =>
	r && {
		id: r.id,
		formId: r.form_id,
		answers: r.answers,
		email: r.email,
		phone: r.phone,
		ip: r.ip,
		status: r.status,
		note: r.note,
		history,
		createdAt: r.created_at,
	};

const histFromRow = (h) => ({ from: h.from_status, status: h.to_status, at: h.changed_at, by: h.changed_by });

async function historiesFor(submissionIds) {
	if (!submissionIds.length) return {};
	const rows = await run(
		sb().from("recruitment_status_history").select("*").in("submission_id", submissionIds).order("changed_at")
	);
	const map = {};
	for (const h of rows) (map[h.submission_id] ??= []).push(histFromRow(h));
	return map;
}

async function slugTaken(slug, exceptId = null) {
	let q = sb().from("recruitment_forms").select("id").eq("slug", slug);
	if (exceptId) q = q.neq("id", exceptId);
	return Boolean(await runMaybe(q.maybeSingle()));
}

async function submissionCounts() {
	const rows = await run(sb().from("recruitment_submissions").select("form_id"));
	const counts = {};
	for (const s of rows) counts[s.form_id] = (counts[s.form_id] || 0) + 1;
	return counts;
}

async function allClickCounts() {
	const rows = await run(sb().from("recruitment_link_clicks").select("form_id,button_id"));
	const counts = {};
	for (const c of rows) {
		counts[c.form_id] ??= {};
		counts[c.form_id][c.button_id] = (counts[c.form_id][c.button_id] || 0) + 1;
	}
	return counts;
}

export function withStatus(form, submissionCount, clickCounts = {}, now = new Date()) {
	if (!form) return null;
	const buttons = (form.buttons || []).map((b) => ({ ...b, clicks: clickCounts[b.id] || 0 }));
	return { ...form, buttons, submissionCount, status: computeStatus(form, submissionCount, now) };
}

export const recruitment = {
	// ─── Formulaires ──────────────────────────────────────────────────────
	async list() {
		const [rows, counts, clicks] = await Promise.all([
			run(sb().from("recruitment_forms").select("*")),
			submissionCounts(),
			allClickCounts(),
		]);
		return rows
			.map(formFromRow)
			.map((f) => withStatus(f, counts[f.id] || 0, clicks[f.id] || {}))
			.sort((a, b) => (a.position ?? 999) - (b.position ?? 999) || String(a.createdAt).localeCompare(String(b.createdAt)));
	},
	async get(id) {
		const r = await runMaybe(sb().from("recruitment_forms").select("*").eq("id", id).maybeSingle());
		if (!r) return null;
		const form = formFromRow(r);
		const counts = await submissionCounts();
		return withStatus(form, counts[form.id] || 0, await this.clickCounts(id));
	},
	async getBySlug(slug) {
		const r = await runMaybe(sb().from("recruitment_forms").select("*").eq("slug", slug).maybeSingle());
		if (!r) return null;
		const form = formFromRow(r);
		const counts = await submissionCounts();
		return withStatus(form, counts[form.id] || 0, await this.clickCounts(form.id));
	},
	async create(data, by = null) {
		if (data.slug && (await slugTaken(data.slug))) {
			throw new ConflictError(`Le slug « ${data.slug} » est déjà utilisé par un autre recrutement.`);
		}
		const row = await runOne(
			sb()
				.from("recruitment_forms")
				.insert({
					...pickForm(data),
					published: false,
					hidden: false,
					created_by: byToText(by),
					updated_by: byToText(by),
				})
				.select()
				.single()
		);
		return withStatus(formFromRow(row), 0);
	},
	async update(id, patch, by = null) {
		if (patch.slug && (await slugTaken(patch.slug, id))) {
			throw new ConflictError(`Le slug « ${patch.slug} » est déjà utilisé par un autre recrutement.`);
		}
		const row = await runOne(
			sb()
				.from("recruitment_forms")
				.update({ ...pickForm(patch), updated_at: nowIso(), updated_by: byToText(by) })
				.eq("id", id)
				.select()
				.single(),
			"Recrutement introuvable."
		);
		const counts = await submissionCounts();
		return withStatus(formFromRow(row), counts[row.id] || 0);
	},
	async remove(id) {
		const r = await runMaybe(sb().from("recruitment_forms").select("*").eq("id", id).maybeSingle());
		if (!r) throw new NotFoundError("Recrutement introuvable.");
		// Candidatures, historiques et clics supprimés en cascade.
		await run(sb().from("recruitment_forms").delete().eq("id", id));
		return formFromRow(r);
	},
	async duplicate(id, by = null) {
		const src = await runMaybe(sb().from("recruitment_forms").select("*").eq("id", id).maybeSingle());
		if (!src) throw new NotFoundError("Recrutement introuvable.");
		const { id: _id, created_at: _c, updated_at: _u, created_by: _cb, updated_by: _ub, ...rest } = src;
		const row = await runOne(
			sb()
				.from("recruitment_forms")
				.insert({
					...rest,
					title: `${src.title} (copie)`,
					slug: `${src.slug}-copie-${Date.now().toString(36)}`,
					published: false,
					hidden: false,
					created_by: byToText(by),
					updated_by: byToText(by),
				})
				.select()
				.single()
		);
		return withStatus(formFromRow(row), 0);
	},

	// ─── Candidatures ─────────────────────────────────────────────────────
	async listSubmissions(formId, { status, q, sort = "newest", page = 1, pageSize = 20 } = {}) {
		let query = sb().from("recruitment_submissions").select("*").eq("form_id", formId);
		if (status) query = query.eq("status", status);
		const rows = await run(query.order("created_at", { ascending: sort === "oldest" }));
		let list = rows;
		if (q) {
			const needle = q.toLowerCase();
			list = list.filter((s) => JSON.stringify(s.answers || {}).toLowerCase().includes(needle));
		}
		const total = list.length;
		const slice = list.slice((page - 1) * pageSize, page * pageSize);
		const histories = await historiesFor(slice.map((s) => s.id));
		return { items: slice.map((s) => subFromRow(s, histories[s.id] || [])), total, page, pageSize };
	},
	async getSubmission(id) {
		const r = await runMaybe(sb().from("recruitment_submissions").select("*").eq("id", id).maybeSingle());
		if (!r) return null;
		const histories = await historiesFor([id]);
		return subFromRow(r, histories[id] || []);
	},
	async countSubmissions(formId, { since } = {}) {
		let q = sb().from("recruitment_submissions").select("id", { count: "exact", head: true }).eq("form_id", formId);
		if (since) q = q.gte("created_at", since);
		const { count, error } = await q;
		if (error) throw new Error(error.message);
		return count || 0;
	},
	async findDuplicate(formId, { email, phone }) {
		if (!email && !phone) return null;
		const rows = await run(sb().from("recruitment_submissions").select("*").eq("form_id", formId));
		const hit = rows.find(
			(s) =>
				(email && s.email && String(s.email).trim().toLowerCase() === String(email).trim().toLowerCase()) ||
				(phone && s.phone && s.phone === phone)
		);
		return hit ? subFromRow(hit) : null;
	},
	async addSubmission(formId, { answers, email, phone, ip }) {
		const form = await runMaybe(sb().from("recruitment_forms").select("*").eq("id", formId).maybeSingle());
		if (!form) throw new NotFoundError("Recrutement introuvable.");
		const dup = await this.findDuplicate(formId, { email, phone });
		if (dup) throw new ConflictError("Vous avez déjà postulé à ce recrutement.");
		if (form.max_submissions != null) {
			const count = await this.countSubmissions(formId);
			if (count >= form.max_submissions) throw new ConflictError("Le nombre maximum de candidatures est atteint.");
		}
		const row = await runOne(
			sb()
				.from("recruitment_submissions")
				.insert({ form_id: formId, answers, email: email || null, phone: phone || null, ip: ip || null, status: "new" })
				.select()
				.single()
		);
		await run(
			sb().from("recruitment_status_history").insert({ submission_id: row.id, to_status: "new", changed_by: "Candidat(e)" })
		);
		return subFromRow(row, [{ from: null, status: "new", at: row.created_at, by: "Candidat(e)" }]);
	},
	async updateSubmission(id, patch, by = null) {
		const before = await runMaybe(sb().from("recruitment_submissions").select("*").eq("id", id).maybeSingle());
		if (!before) throw new NotFoundError("Candidature introuvable.");
		const clean = {};
		if (patch.status !== undefined) clean.status = patch.status;
		if (patch.note !== undefined) clean.note = patch.note;
		const row = await runOne(
			sb().from("recruitment_submissions").update(clean).eq("id", id).select().single(),
			"Candidature introuvable."
		);
		if (clean.status && clean.status !== before.status) {
			await run(
				sb().from("recruitment_status_history").insert({
					submission_id: id,
					from_status: before.status,
					to_status: clean.status,
					changed_by: by?.name || "Admin",
				})
			);
		}
		const histories = await historiesFor([id]);
		return subFromRow(row, histories[id] || []);
	},
	async removeSubmission(id) {
		const r = await runMaybe(sb().from("recruitment_submissions").select("*").eq("id", id).maybeSingle());
		if (!r) throw new NotFoundError("Candidature introuvable.");
		await run(sb().from("recruitment_submissions").delete().eq("id", id));
		return subFromRow(r);
	},

	async stats() {
		const forms = await this.list();
		const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
		const { count: recent } = await sb()
			.from("recruitment_submissions")
			.select("id", { count: "exact", head: true })
			.gte("created_at", weekAgo);
		const nextClosing =
			forms
				.filter((f) => f.status === "open" && f.applyUntil)
				.map((f) => f.applyUntil)
				.sort()[0] || null;
		return { open: forms.filter((f) => f.status === "open").length, submissions7d: recent || 0, nextClosing };
	},

	// ─── Clics sur les boutons-liens ─────────────────────────────────────
	async recordClick(formId, buttonId) {
		const row = await runOne(
			sb().from("recruitment_link_clicks").insert({ form_id: formId, button_id: buttonId }).select().single()
		);
		return { id: row.id, formId: row.form_id, buttonId: row.button_id, at: row.clicked_at };
	},
	async clickCounts(formId) {
		const rows = await run(sb().from("recruitment_link_clicks").select("button_id").eq("form_id", formId));
		const counts = {};
		for (const c of rows) counts[c.button_id] = (counts[c.button_id] || 0) + 1;
		return counts;
	},

	// ─── Pièces jointes (bucket privé recruitment-files) ─────────────────
	async saveSubmissionFile({ submissionId, ext, buffer }) {
		const name = `${submissionId}-${crypto.randomBytes(5).toString("hex")}.${ext}`;
		const { error } = await sb().storage.from(BUCKETS.recruitment).upload(name, buffer, { upsert: false });
		if (error) throw new Error(error.message);
		return name;
	},

	/** URL signée de 5 minutes pour une pièce jointe (admin uniquement). */
	async fileSignedUrl(name) {
		const { data, error } = await sb().storage.from(BUCKETS.recruitment).createSignedUrl(name, 300);
		if (error || !data?.signedUrl) return null;
		return data.signedUrl;
	},

	/** URL d'envoi signée : le navigateur dépose la pièce directement dans le bucket privé. */
	async createFileTarget({ ext }) {
		const name = `sub-${Date.now().toString(36)}-${crypto.randomBytes(5).toString("hex")}.${ext}`;
		const { data, error } = await sb().storage.from(BUCKETS.recruitment).createSignedUploadUrl(name);
		if (error) throw new Error(error.message);
		return { mode: "signed", method: "PUT", url: data.signedUrl, storagePath: name };
	},
	/** Vérifie que la pièce existe bien dans le bucket après envoi signé. */
	async commitFile(storagePath) {
		const name = String(storagePath || "");
		if (!/^sub-[\w-]+\.\w{1,5}$/.test(name)) throw new BadRequestError("Pièce jointe invalide.");
		const { data, error } = await sb().storage.from(BUCKETS.recruitment).list("", { search: name });
		if (error || !data?.some((f) => f.name === name)) {
			throw new BadRequestError("La pièce jointe n'a pas été reçue par le stockage.");
		}
		return name;
	},
};

export { contactOf };
