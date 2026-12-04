import "server-only";
import { updateJson, readJson } from "./store";

// Identifiants du compte admin unique : data/admin-credentials.json.
// Une seule entrée ; priorité sur ADMIN_EMAIL / ADMIN_PASSWORD_HASH.

export const adminCredentials = {
	async get() {
		const creds = await readJson("admin-credentials", {});
		if (creds?.email && creds?.passwordHash) {
			return { email: creds.email, passwordHash: creds.passwordHash, source: "table", updatedAt: creds.updatedAt };
		}
		const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
		const hash = (process.env.ADMIN_PASSWORD_HASH || "").trim();
		const bcryptRe = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
		if (email && bcryptRe.test(hash)) return { email, passwordHash: hash, source: "env" };
		return { email: email || null, passwordHash: null, source: null };
	},
	async set({ email, passwordHash }) {
		return updateJson("admin-credentials", {}, (creds) => {
			creds.email = email;
			creds.passwordHash = passwordHash;
			creds.updatedAt = new Date().toISOString();
			return creds;
		});
	},
};
