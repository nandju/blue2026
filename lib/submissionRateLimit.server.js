import "server-only";
import { rateLimit } from "@/lib/data";

// Anti-spam des candidatures et déclarations de paiement : 5 envois maximum
// par heure et par IP. Compteur partagé (base en supabase).

const WINDOW_S = 60 * 60;
const MAX_SUBMISSIONS = 5;

const key = (ip) => `submission:${ip}`;

/** @returns {Promise<{ allowed: boolean, retryAfterSeconds?: number }>} */
export async function checkSubmissionAllowed(ip) {
	const r = await rateLimit.check(key(ip), MAX_SUBMISSIONS, WINDOW_S, 0);
	return r.over ? { allowed: false, retryAfterSeconds: r.retryAfter } : { allowed: true };
}

export async function recordSubmission(ip) {
	await rateLimit.check(key(ip), MAX_SUBMISSIONS, WINDOW_S, 1);
}
