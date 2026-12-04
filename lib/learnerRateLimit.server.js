import "server-only";
import { rateLimit } from "@/lib/data";

// Limite les tentatives de connexion apprenant : 5 échecs en 15 minutes,
// comptés par couple (IP, identifiant). Compteur partagé (base en supabase).

const WINDOW_S = 15 * 60;
const MAX_FAILURES = 5;

const key = (ip, identifier) => `learner:${ip}|${String(identifier || "").toLowerCase()}`;

export async function checkLearnerLoginAllowed(ip, identifier) {
	const r = await rateLimit.check(key(ip, identifier), MAX_FAILURES, WINDOW_S, 0);
	return r.over ? { allowed: false, retryAfterSeconds: r.retryAfter } : { allowed: true };
}

export async function recordLearnerLoginFailure(ip, identifier) {
	const r = await rateLimit.check(key(ip, identifier), MAX_FAILURES, WINDOW_S, 1);
	return { blocked: r.over };
}

export async function resetLearnerLoginFailures(ip, identifier) {
	await rateLimit.reset(key(ip, identifier));
}
