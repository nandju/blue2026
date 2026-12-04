import "server-only";
import { rateLimit } from "@/lib/data";

// Limiteur de débit partagé (fenêtre). En mémoire en local, en base
// (rate_limits) en supabase — la limite s'applique sur toutes les instances.

/**
 * Enregistre une tentative pour `key`.
 * @returns {Promise<{ allowed: boolean, retryAfterSec: number }>}
 */
export async function rateLimitHit(key, { limit = 20, windowMs = 10 * 60 * 1000 } = {}) {
	const r = await rateLimit.check(key, limit, Math.floor(windowMs / 1000), 1);
	return { allowed: !r.over, retryAfterSec: r.retryAfter };
}
