import "server-only";
import bcrypt from "bcryptjs";
import { sb } from "./client";
import { run, runMaybe, runOne, nowIso, byToText, byFromText, norm } from "./helpers";
import { ConflictError, NotFoundError } from "../errors";
import { identifierOf, missingForActive } from "@/lib/memberModel";
import { normalizePhone } from "@/lib/recruitmentModel";

// Registre des membres + accès aux formations (course_access).
// L'identifiant BLUE-ADH-0001 / BLUE-EXT-0001 vient de la fonction SQL
// next_member_id(prefix) — jamais réattribué.

const MEMBER_SELECT =
	"id,kind,identifier,first_name,last_name,phone,email,commune,joined_at,status,activities_count,tshirt,department,notes,origin,access_disabled,code_version,submission_id,chat_user_id,created_by,updated_by,created_at,updated_at,access_code_hash";

const fromRow = (r) =>
	r && {
		id: r.id,
		kind: r.kind,
		identifier: r.identifier,
		firstName: r.first_name,
		lastName: r.last_name,
		phone: r.phone,
		email: r.email,
		commune: r.commune,
		joinedAt: r.joined_at,
		status: r.status,
		activitiesCount: r.activities_count,
		tshirt: r.tshirt,
		department: r.department,
		notes: r.notes,
		origin: r.origin,
		submissionId: r.submission_id,
		chatUserId: r.chat_user_id,
		accessDisabled: r.access_disabled,
		codeVersion: r.code_version,
		accessCodeHash: r.access_code_hash,
		createdBy: byFromText(r.created_by),
		updatedBy: byFromText(r.updated_by),
		createdAt: r.created_at,
		updatedAt: r.updated_at,
	};

const MEMBER_FIELDS = {
	kind: "kind",
	identifier: "identifier",
	firstName: "first_name",
	lastName: "last_name",
	phone: "phone",
	email: "email",
	commune: "commune",
	joinedAt: "joined_at",
	status: "status",
	activitiesCount: "activities_count",
	tshirt: "tshirt",
	department: "department",
	notes: "notes",
	origin: "origin",
	submissionId: "submission_id",
	chatUserId: "chat_user_id",
	accessDisabled: "access_disabled",
	codeVersion: "code_version",
	accessCodeHash: "access_code_hash",
};

const pickRow = (m = {}) => {
	const row = {};
	for (const [k, col] of Object.entries(MEMBER_FIELDS)) {
		if (m[k] !== undefined) row[col] = m[k];
	}
	return row;
};

const withoutSecret = (m) => (m ? { ...m, accessCodeHash: undefined } : m);

async function nextMemberSeq(kind) {
	const { data, error } = await sb().rpc("next_member_id", { p_kind: kind });
	if (error) throw new Error(error.message);
	return data;
}

async function phoneTaken(phone, exceptId = null) {
	const p = normalizePhone(phone || "");
	if (!p) return null;
	let q = sb().from("members").select(MEMBER_SELECT).eq("phone", p);
	if (exceptId) q = q.neq("id", exceptId);
	return fromRow(await runMaybe(q.limit(1).maybeSingle()));
}

async function emailTaken(email, exceptId = null) {
	if (!email) return null;
	let q = sb().from("members").select(MEMBER_SELECT).eq("email", String(email).trim().toLowerCase());
	if (exceptId) q = q.neq("id", exceptId);
	return fromRow(await runMaybe(q.limit(1).maybeSingle()));
}

const notFound = () => new NotFoundError("Membre introuvable.");

export const members = {
	async list({ q, status, tshirt, kind, origin, sort = "recent", page = 1, pageSize = 20 } = {}) {
		const rows = await run(sb().from("members").select(MEMBER_SELECT));
		let list = rows.map(fromRow);
		if (kind) list = list.filter((m) => (m.kind || "member") === kind);
		if (status) list = list.filter((m) => m.status === status);
		if (tshirt === "yes") list = list.filter((m) => m.tshirt);
		if (tshirt === "no") list = list.filter((m) => !m.tshirt);
		if (origin) list = list.filter((m) => m.origin === origin);
		if (q) {
			const n = q.toLowerCase();
			list = list.filter((m) =>
				`${m.lastName} ${m.firstName} ${m.phone} ${m.identifier} ${m.email || ""}`.toLowerCase().includes(n)
			);
		}
		const sorts = {
			recent: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)),
			oldest: (a, b) => String(a.createdAt).localeCompare(String(b.createdAt)),
			name: (a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "fr"),
		};
		list = list.sort(sorts[sort] || sorts.recent);
		const total = list.length;
		const items = list.slice((page - 1) * pageSize, page * pageSize).map(withoutSecret);
		return { items, total, page, pageSize };
	},

	async get(id) {
		return withoutSecret(fromRow(await runMaybe(sb().from("members").select(MEMBER_SELECT).eq("id", id).maybeSingle())));
	},

	/** Version interne avec le hash (vérification de code uniquement). */
	async getInternal(id) {
		return fromRow(await runMaybe(sb().from("members").select(MEMBER_SELECT).eq("id", id).maybeSingle()));
	},

	async getByIdentifier(identifier) {
		const row = await runMaybe(
			sb().from("members").select(MEMBER_SELECT).ilike("identifier", String(identifier || "").trim()).maybeSingle()
		);
		return fromRow(row);
	},

	getByPhone: (phone) => phoneTaken(phone),

	async create(data, by = null) {
		const phoneHit = await phoneTaken(data.phone);
		if (phoneHit) throw new ConflictError(`Ce numéro est déjà enregistré pour ${phoneHit.identifier} (${phoneHit.firstName} ${phoneHit.lastName}).`);
		const emailHit = await emailTaken(data.email);
		if (emailHit) throw new ConflictError("Cet email est déjà utilisé par un autre membre.");
		const kind = data.kind === "external" ? "external" : "member";
		const seq = await nextMemberSeq(kind);
		const row = await runOne(
			sb()
				.from("members")
				.insert({
					kind,
					identifier: identifierOf(kind, seq),
					...pickRow(data),
					phone: normalizePhone(data.phone || "") || data.phone,
					email: data.email ? String(data.email).trim().toLowerCase() : null,
					joined_at: data.joinedAt || nowIso(),
					activities_count: Number(data.activitiesCount) || 0,
					code_version: 0,
					access_code_hash: null,
					created_by: byToText(by),
					updated_by: byToText(by),
				})
				.select(MEMBER_SELECT)
				.single()
		);
		return withoutSecret(fromRow(row));
	},

	async update(id, patch, by = null) {
		const phoneHit = patch.phone !== undefined ? await phoneTaken(patch.phone, id) : null;
		if (phoneHit) throw new ConflictError(`Ce numéro est déjà enregistré pour ${phoneHit.identifier}.`);
		const emailHit = patch.email !== undefined ? await emailTaken(patch.email, id) : null;
		if (emailHit) throw new ConflictError("Cet email est déjà utilisé par un autre membre.");
		const clean = pickRow(patch);
		delete clean.identifier;
		if (clean.phone) clean.phone = normalizePhone(clean.phone) || clean.phone;
		if (clean.email !== undefined) clean.email = clean.email ? String(clean.email).trim().toLowerCase() : null;
		const row = await runOne(
			sb().from("members").update({ ...clean, updated_at: nowIso(), updated_by: byToText(by) }).eq("id", id).select(MEMBER_SELECT).single(),
			"Membre introuvable."
		);
		return withoutSecret(fromRow(row));
	},

	async remove(id) {
		const existing = await this.get(id);
		if (!existing) throw notFound();
		await run(sb().from("members").delete().eq("id", id));
		return existing;
	},

	// ─── Code d'accès (6 chiffres, haché bcrypt, affiché une seule fois) ────
	async regenerateAccessCode(id) {
		const code = String(Math.floor(100000 + Math.random() * 900000));
		const hash = await bcrypt.hash(code, 10);
		const row = await runOne(
			sb()
				.from("members")
				.update({
					access_code_hash: hash,
					code_version: await this._bumpCodeVersion(id),
					access_disabled: false,
					updated_at: nowIso(),
				})
				.eq("id", id)
				.select(MEMBER_SELECT)
				.single(),
			"Membre introuvable."
		);
		return { code, member: withoutSecret(fromRow(row)) };
	},
	async _bumpCodeVersion(id) {
		const row = await runMaybe(sb().from("members").select("code_version").eq("id", id).maybeSingle());
		if (!row) throw notFound();
		return (row.code_version || 0) + 1;
	},

	async setAccessDisabled(id, disabled) {
		const row = await runOne(
			sb().from("members").update({ access_disabled: !!disabled, updated_at: nowIso() }).eq("id", id).select(MEMBER_SELECT).single(),
			"Membre introuvable."
		);
		return withoutSecret(fromRow(row));
	},

	async verifyAccessCode(identifier, code) {
		const member = await this.getByIdentifier(identifier);
		if (!member) return { ok: false, reason: "identifier" };
		if (member.accessDisabled || !member.accessCodeHash) return { ok: false, reason: "disabled" };
		const ok = await bcrypt.compare(String(code || "").trim(), member.accessCodeHash);
		return ok ? { ok: true, member: withoutSecret(member) } : { ok: false, reason: "code" };
	},

	// ─── Sessions apprenant (révocation par version de code) ──────────────
	async createLearnerSession(memberId, { codeVersion, expiresAt }) {
		const row = await runOne(
			sb()
				.from("learner_sessions")
				.insert({ member_id: memberId, code_version: codeVersion || 0, expires_at: expiresAt })
				.select()
				.single()
		);
		return row;
	},
	async revokeLearnerSession(id) {
		await run(sb().from("learner_sessions").update({ revoked_at: nowIso() }).eq("id", id).is("revoked_at", null));
	},

	// ─── Accès aux formations (course_access) ─────────────────────────────
	async listAccess(memberId) {
		const rows = await run(sb().from("course_access").select("course_id").eq("member_id", memberId));
		return rows.map((a) => a.course_id);
	},
	async grantAccess(memberId, courseId, paymentId = null) {
		const existing = await runMaybe(
			sb().from("course_access").select("id").eq("member_id", memberId).eq("course_id", courseId).maybeSingle()
		);
		if (existing) return existing;
		return runOne(
			sb()
				.from("course_access")
				.insert({ member_id: memberId, course_id: courseId, payment_id: paymentId, granted_at: nowIso() })
				.select()
				.single()
		);
	},

	// ─── Import CSV (déjà parsé côté route) ───────────────────────────────
	async importRows(rows, by = null) {
		const report = { created: 0, skipped: 0, errors: [] };
		for (const [i, row] of rows.entries()) {
			try {
				await this.create({ ...row, origin: row.origin || "import" }, by);
				report.created++;
			} catch (e) {
				if (e instanceof ConflictError) report.skipped++;
				else report.errors.push({ line: i + 2, error: e.message });
			}
		}
		return report;
	},

	async count() {
		const { count, error } = await sb().from("members").select("id", { count: "exact", head: true });
		if (error) throw new Error(error.message);
		return count || 0;
	},
	activeSuggestion(member) {
		return member && member.status !== "active" && !missingForActive(member);
	},
};
