import "server-only";

// Limiteur de débit en mémoire (mode local = instance unique, suffisant).
// Même signature que le pilote supabase :
//   check(key, max, windowSeconds, inc) → { over, retryAfter }
//   reset(key)

const buckets = (globalThis.__blueRateBuckets ??= new Map());

export const rateLimit = {
	async check(key, max, windowSeconds, inc = 1) {
		const now = Date.now();
		const windowMs = windowSeconds * 1000;
		const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
		list.push(now);
		buckets.set(key, list);
		const over = inc === 0 ? list.length >= max : list.length > max;
		const retryAfter = over ? Math.ceil((list[0] + windowMs - now) / 1000) : 0;
		return { over, retryAfter };
	},
	async reset(key) {
		buckets.delete(key);
	},
};
