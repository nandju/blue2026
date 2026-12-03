import "server-only";

// Limiteur de débit en mémoire (fenêtre glissante). Suffisant pour le mode
// local ; sur un hébergement multi-instances (Vercel), la limite s'applique
// par instance — voir docs phase 7 pour un stockage partagé.

// globalThis pour survivre aux rechargements de modules en dev (même
// approche que submissionRateLimit / loginRateLimit).
const buckets = (globalThis.__blueRateLimits ??= new Map()); // key → timestamps[]

const MAX_KEYS = 10000;

function prune(arr, now, windowMs) {
  while (arr.length && arr[0] <= now - windowMs) arr.shift();
  return arr;
}

/**
 * Enregistre une tentative pour `key`. Renvoie { allowed, retryAfterSec } :
 * allowed=false quand `limit` tentations sont déjà dans la fenêtre.
 */
export function rateLimitHit(key, { limit = 20, windowMs = 10 * 60 * 1000 } = {}) {
  const now = Date.now();
  let arr = buckets.get(key);
  if (!arr) {
    arr = [];
    buckets.set(key, arr);
  }
  prune(arr, now, windowMs);
  if (arr.length >= limit) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((arr[0] + windowMs - now) / 1000)) };
  }
  arr.push(now);
  // Garde-fou mémoire : purge les clés dont la fenêtre est vide.
  if (buckets.size > MAX_KEYS) {
    for (const [k, v] of buckets) {
      if (!v.length || v[v.length - 1] <= now - windowMs) buckets.delete(k);
    }
  }
  return { allowed: true };
}
