import "server-only";
import { sb, BUCKETS } from "./client";

// Pilote Supabase — implémentation complète (phase 7).
// Mêmes domaines, mêmes méthodes et mêmes formats de retour que le pilote
// local. Supabase sert de base de données (clé service) et de stockage ;
// pas de Supabase Auth (complément A).

export { content, settings } from "./kv";
export { projects } from "./projects";
export { volunteers } from "./volunteers";
export { media } from "./media";
export { recruitment } from "./recruitment";
export { members } from "./members";
export { courses, registrations, quizResults, certificates } from "./academy";
export { progress } from "./progress";
export { payments } from "./payments";
export { chat } from "./chat";
export { adminLog } from "./adminLog";
export { adminAccount, adminCredentials } from "./adminAccount";

// ─── Limiteur de débit en base (multi-instances Vercel) ───────────────────
export const rateLimit = {
	/**
	 * check(key, max, windowSeconds, inc) → { over, retryAfter }.
	 * inc = 1 enregistre un essai, 0 lit sans compter. Jamais bloquant si la
	 * base est indisponible (renvoie over:false).
	 */
	async check(key, max, windowSeconds, inc = 1) {
		const { data, error } = await sb().rpc("check_rate_limit", {
			p_key: String(key),
			p_max: Math.floor(max),
			p_window: Math.floor(windowSeconds),
			p_inc: Math.floor(inc),
		});
		if (error) {
			console.error("[rateLimit]", error.message);
			return { over: false, retryAfter: 0 };
		}
		return { over: !!data?.over, retryAfter: data?.retryAfter || 0 };
	},
	/** Remet le compteur à zéro (ex. connexion réussie). */
	async reset(key) {
		const { error } = await sb().from("rate_limits").delete().eq("key", String(key));
		if (error) console.error("[rateLimit]", error.message);
	},
};

export { storageAdmin } from "./storageAdmin";
export { BUCKETS };
