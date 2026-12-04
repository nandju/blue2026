import "server-only";
import bcrypt from "bcryptjs";
import { sb } from "./client";
import { runMaybe } from "./helpers";

// Compte administrateur UNIQUE. Priorité : table admin_credentials (une
// seule ligne, mise à jour depuis /admin/webmaster) ; sinon repli sur
// ADMIN_EMAIL / ADMIN_PASSWORD_HASH (variables d'environnement).

const BCRYPT_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const DUMMY_HASH = "$2b$12$6dtgjSBtpsaPLqUwovK.fO2.qZ5AhiPxVDJmUmcCO7aEK3JhcZbvG";

export const adminCredentials = {
	/** Identifiants actifs : { email, passwordHash, source: "table" | "env" | null }. */
	async get() {
		const row = await runMaybe(sb().from("admin_credentials").select("*").eq("id", 1).maybeSingle());
		if (row?.email && row?.password_hash) {
			return { email: row.email, passwordHash: row.password_hash, source: "table", updatedAt: row.updated_at };
		}
		const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
		const hash = (process.env.ADMIN_PASSWORD_HASH || "").trim();
		if (email && BCRYPT_RE.test(hash)) return { email, passwordHash: hash, source: "env" };
		return { email, passwordHash: BCRYPT_RE.test(hash) ? hash : null, source: null };
	},

	/** Enregistre/remplace les identifiants (hash bcrypt déjà calculé). */
	async set({ email, passwordHash }) {
		const { error } = await sb()
			.from("admin_credentials")
			.upsert({ id: 1, email, password_hash: passwordHash, updated_at: new Date().toISOString() }, { onConflict: "id" });
		if (error) throw new Error(error.message);
	},
};

export const adminAccount = {
	/** @returns {{ ok: true, user: { id, email } } | { ok: false, reason: "config" | "email" | "password" }} */
	async verify(email, password) {
		let creds;
		try {
			creds = await adminCredentials.get();
		} catch {
			creds = { source: null };
		}
		const expectedEmail = creds?.email || (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
		const hash = creds?.passwordHash || (process.env.ADMIN_PASSWORD_HASH || "").trim();

		if (!expectedEmail || !BCRYPT_RE.test(hash)) {
			console.error(
				!expectedEmail
					? "[auth] ADMIN_EMAIL n'est pas défini."
					: "[auth] ADMIN_PASSWORD_HASH absent ou mal formé. Dans .env.local, échappez chaque « $ » en « \\$ »."
			);
			return { ok: false, reason: "config" };
		}

		const emailOk = String(email || "").trim().toLowerCase() === expectedEmail;
		const passwordOk = await bcrypt.compare(String(password || ""), emailOk ? hash : DUMMY_HASH);
		if (!emailOk) return { ok: false, reason: "email" };
		if (!passwordOk) return { ok: false, reason: "password" };
		return { ok: true, user: { id: "admin", email: expectedEmail } };
	},
};
