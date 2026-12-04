import "server-only";
import crypto from "node:crypto";
import { sb, BUCKETS } from "./client";
import { run, runMaybe, runOne, nowIso } from "./helpers";
import { BadRequestError, ConflictError, NotFoundError } from "../errors";
import { normalizePhone } from "@/lib/recruitmentModel";
import { members } from "./members";

// Paiements manuels (Mobile Money). Les captures vont dans le bucket PRIVÉ
// "payment-files" — jamais publiques, servies via URL signée pour l'admin.

export const PAYMENT_STATUSES = {
	pending: "En attente",
	validated: "Validé",
	rejected: "Refusé",
};

const PAYMENT_FIELDS = {
	courseId: "course_id",
	courseTitle: "course_title",
	amountFcfa: "amount_fcfa",
	firstName: "first_name",
	lastName: "last_name",
	phone: "phone",
	email: "email",
	operator: "operator",
	transactionRef: "transaction_ref",
	screenshot: "screenshot",
	status: "status",
	rejectReason: "reject_reason",
	memberId: "member_id",
	ip: "ip",
};

const pickRow = (p = {}) => {
	const row = {};
	for (const [k, col] of Object.entries(PAYMENT_FIELDS)) {
		if (p[k] !== undefined) row[col] = p[k];
	}
	return row;
};

const fromRow = (r) =>
	r && {
		id: r.id,
		courseId: r.course_id,
		courseTitle: r.course_title,
		amountFcfa: r.amount_fcfa,
		firstName: r.first_name,
		lastName: r.last_name,
		phone: r.phone,
		email: r.email,
		operator: r.operator,
		transactionRef: r.transaction_ref,
		screenshot: r.screenshot,
		status: r.status,
		rejectReason: r.reject_reason,
		memberId: r.member_id,
		ip: r.ip,
		decidedBy: r.decided_by,
		decidedAt: r.decided_at,
		createdAt: r.created_at,
	};

export const payments = {
	async list({ status, q, sort = "newest", page = 1, pageSize = 20 } = {}) {
		let query = sb().from("payments").select("*");
		if (status) query = query.eq("status", status);
		const rows = await run(query);
		let list = rows.map(fromRow);
		if (q) {
			const n = q.toLowerCase();
			list = list.filter((p) =>
				`${p.lastName} ${p.firstName} ${p.phone} ${p.transactionRef} ${p.courseTitle || ""}`.toLowerCase().includes(n)
			);
		}
		const dir = sort === "oldest" ? 1 : -1;
		list = list.sort((a, b) => dir * String(a.createdAt).localeCompare(String(b.createdAt)));
		const total = list.length;
		return { items: list.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize };
	},

	async get(id) {
		return fromRow(await runMaybe(sb().from("payments").select("*").eq("id", id).maybeSingle()));
	},

	async create(data, by = null) {
		const dup = await runMaybe(
			sb().from("payments").select("id").ilike("transaction_ref", String(data.transactionRef).trim()).maybeSingle()
		);
		if (dup) {
			throw new ConflictError(
				"Cette référence de transaction a déjà été envoyée. Si votre paiement n'est pas vérifié sous peu, contactez-nous."
			);
		}
		const row = await runOne(
			sb()
				.from("payments")
				.insert({
					...pickRow(data),
					phone: normalizePhone(data.phone || "") || data.phone,
					email: data.email ? String(data.email).trim().toLowerCase() : null,
					status: "pending",
				})
				.select()
				.single()
		);
		return fromRow(row);
	},

	/**
	 * Valide un paiement : ouvre l'accès et crée/retrouve le compte
	 * apprenant BLUE-EXT par téléphone. Renvoie { payment, member, code }.
	 */
	async validate(id, by = null) {
		const payment = await this.get(id);
		if (!payment) throw new NotFoundError("Paiement introuvable.");
		if (payment.status !== "pending") throw new ConflictError("Ce paiement a déjà été traité.");

		let member = await members.getByPhone(payment.phone);
		if (!member) {
			member = await members.create(
				{
					kind: "external",
					firstName: payment.firstName,
					lastName: payment.lastName,
					phone: payment.phone,
					email: payment.email,
					status: "pending",
					origin: "payment",
				},
				by
			);
		}
		await members.grantAccess(member.id, payment.courseId, payment.id);
		const { code } = await members.regenerateAccessCode(member.id);

		const updated = await runOne(
			sb()
				.from("payments")
				.update({ status: "validated", member_id: member.id, decided_at: nowIso(), decided_by: by?.name || null })
				.eq("id", payment.id)
				.select()
				.single(),
			"Paiement introuvable."
		);
		return { payment: fromRow(updated), member, code };
	},

	async reject(id, reason, by = null) {
		const payment = await this.get(id);
		if (!payment) throw new NotFoundError("Paiement introuvable.");
		if (payment.status !== "pending") throw new ConflictError("Ce paiement a déjà été traité.");
		const row = await runOne(
			sb()
				.from("payments")
				.update({ status: "rejected", reject_reason: reason, decided_at: nowIso(), decided_by: by?.name || null })
				.eq("id", id)
				.select()
				.single(),
			"Paiement introuvable."
		);
		return fromRow(row);
	},

	async countPending() {
		const { count, error } = await sb().from("payments").select("id", { count: "exact", head: true }).eq("status", "pending");
		if (error) throw new Error(error.message);
		return count || 0;
	},

	// ─── Captures de paiement (bucket privé payment-files) ────────────────
	async saveScreenshot({ ext, buffer }) {
		const name = `pay-${Date.now().toString(36)}-${crypto.randomBytes(5).toString("hex")}.${ext}`;
		const { error } = await sb().storage.from(BUCKETS.payments).upload(name, buffer, { upsert: false });
		if (error) throw new Error(error.message);
		return name;
	},

	/** URL signée de 5 minutes pour afficher une capture (admin uniquement). */
	async screenshotSignedUrl(name) {
		const { data, error } = await sb().storage.from(BUCKETS.payments).createSignedUrl(name, 300);
		if (error || !data?.signedUrl) return null;
		return data.signedUrl;
	},

	/** URL d'envoi signée : le navigateur dépose la capture dans le bucket privé. */
	async createScreenshotTarget({ ext }) {
		const name = `pay-${Date.now().toString(36)}-${crypto.randomBytes(5).toString("hex")}.${ext}`;
		const { data, error } = await sb().storage.from(BUCKETS.payments).createSignedUploadUrl(name);
		if (error) throw new Error(error.message);
		return { mode: "signed", method: "PUT", url: data.signedUrl, storagePath: name };
	},
	/** Vérifie que la capture existe bien dans le bucket après envoi signé. */
	async commitScreenshot(storagePath) {
		const name = String(storagePath || "");
		if (!/^pay-[\w-]+\.\w{1,5}$/.test(name)) throw new BadRequestError("Capture invalide.");
		const { data, error } = await sb().storage.from(BUCKETS.payments).list("", { search: name });
		if (error || !data?.some((f) => f.name === name)) {
			throw new BadRequestError("La capture n'a pas été reçue par le stockage.");
		}
		return name;
	},
};
