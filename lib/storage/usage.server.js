import "server-only";
import { storageAdmin, settings } from "@/lib/data";
import { logAdminAction } from "@/lib/adminLog.server";
import { ACTIONS, MODULES } from "@/lib/adminLogConstants";

// Relevé d'espace mutualisé : mis en cache 10 minutes pour ne pas surcharger
// la base (le calcul agrège pg_total_relation_size + storage.objects).
// Utilisé par /admin/stockage, la carte du dashboard et le bandeau d'alerte
// global des pages admin.

const CACHE_MS = 10 * 60 * 1000;
let cache = { at: 0, data: null };

export const DEFAULT_QUOTAS = { dbQuotaMb: 500, fileQuotaMb: 1024 };

async function quotas() {
	try {
		const { value } = await settings.get("storage");
		return { ...DEFAULT_QUOTAS, ...(value || {}) };
	} catch {
		return DEFAULT_QUOTAS;
	}
}

export async function getStorageStatus({ force = false } = {}) {
	if (!force && cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;

	let usage = null;
	let error = null;
	try {
		usage = await storageAdmin.usage();
	} catch (e) {
		error = e.message;
	}
	const q = await quotas();
	const snapshots = await storageAdmin.listSnapshots({ days: 90 }).catch(() => []);

	const dbQuota = q.dbQuotaMb * 1024 * 1024;
	const fileQuota = q.fileQuotaMb * 1024 * 1024;
	const data = {
		at: usage?.at || new Date().toISOString(),
		cachedAt: new Date().toISOString(),
		error,
		dbBytes: usage?.dbBytes ?? 0,
		fileBytes: usage?.fileBytes ?? 0,
		dbQuotaBytes: dbQuota,
		fileQuotaBytes: fileQuota,
		dbPct: dbQuota ? Math.round((100 * (usage?.dbBytes ?? 0)) / dbQuota) : 0,
		filePct: fileQuota ? Math.round((100 * (usage?.fileBytes ?? 0)) / fileQuota) : 0,
		tables: usage?.tables || [],
		buckets: usage?.buckets || [],
		snapshots,
	};
	data.worstPct = Math.max(data.dbPct, data.filePct);
	data.alert = data.worstPct >= 95 ? "critical" : data.worstPct >= 80 ? "warning" : null;

	cache = { at: Date.now(), data };

	// Journalisé seulement si le calcul déclenche une alerte.
	if (data.alert && force) {
		await logAdminAction({
			action: ACTIONS.UPDATE,
			module: MODULES.STORAGE,
			target: "Calcul de l'espace occupé",
			changes: [{ field: "Niveau", from: "", to: `${data.worstPct} % (${data.alert})` }],
		}).catch(() => {});
	}
	return data;
}

export function invalidateStorageCache() {
	cache = { at: 0, data: null };
}
