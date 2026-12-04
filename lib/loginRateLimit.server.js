import "server-only";
import { rateLimit } from "@/lib/data";

// Limite les tentatives de connexion admin : 5 échecs en 15 minutes par IP.
// Compteur partagé : en mémoire en local, en base (rate_limits) en supabase
// — la limite s'applique sur toutes les instances Vercel.

const WINDOW_S = 15 * 60;
const MAX_FAILURES = 5;

const key = (ip) => `login:${ip}`;

/** @returns {Promise<{ allowed: true } | { allowed: false, retryAfterSeconds: number }>} */
export async function checkLoginAllowed(ip) {
	const r = await rateLimit.check(key(ip), MAX_FAILURES, WINDOW_S, 0);
	return r.over ? { allowed: false, retryAfterSeconds: r.retryAfter } : { allowed: true };
}

export async function recordLoginFailure(ip) {
	const r = await rateLimit.check(key(ip), MAX_FAILURES, WINDOW_S, 1);
	return { remainingAttempts: null, blocked: r.over };
}

export async function resetLoginFailures(ip) {
	await rateLimit.reset(key(ip));
}
