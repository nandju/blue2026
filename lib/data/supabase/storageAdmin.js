import "server-only";
import { sb } from "./client";

// Espace occupé (/admin/stockage) : fonction SQL get_platform_usage()
// (security definer, clé serveur uniquement) + relevés journaliers
// usage_snapshots. Mêmes formats de retour que le pilote local.

export const storageAdmin = {
	/** { at, dbBytes, fileBytes, tables: [{name,bytes,rows}], buckets: [{name,files,bytes}] } */
	async usage() {
		const { data, error } = await sb().rpc("get_platform_usage");
		if (error) throw new Error(error.message);
		return {
			at: data?.at || new Date().toISOString(),
			dbBytes: Number(data?.dbBytes || 0),
			fileBytes: Number(data?.fileBytes || 0),
			tables: (data?.tables || []).map((t) => ({ name: t.name, bytes: Number(t.bytes || 0), rows: t.rows ?? null })),
			buckets: (data?.buckets || []).map((b) => ({ name: b.name, files: b.files ?? null, bytes: Number(b.bytes || 0) })),
		};
	},

	/** Enregistre le relevé du jour (au plus une fois par jour côté SQL). */
	async snapshot() {
		const usage = await this.usage();
		const { error } = await sb().rpc("record_usage_snapshot", {
			p_db_bytes: usage.dbBytes,
			p_file_bytes: usage.fileBytes,
		});
		if (error) throw new Error(error.message);
		return usage;
	},

	/** Relevés des derniers jours, du plus récent au plus ancien. */
	async listSnapshots({ days = 90 } = {}) {
		const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
		const { data, error } = await sb()
			.from("usage_snapshots")
			.select("day,db_bytes,file_bytes,taken_at")
			.gte("day", since)
			.order("day", { ascending: false });
		if (error) throw new Error(error.message);
		return (data || []).map((r) => ({ day: r.day, dbBytes: Number(r.db_bytes), fileBytes: Number(r.file_bytes), at: r.taken_at }));
	},

	// ─── Nettoyage : liste récursive et suppression d'objets ──────────────
	/** [{ name, bytes, updatedAt }] — tous les objets du bucket (récursif). */
	async listFiles(bucket) {
		const out = [];
		const walk = async (prefix) => {
			let offset = 0;
			for (;;) {
				const { data, error } = await sb()
					.storage.from(bucket)
					.list(prefix || "", { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
				if (error || !data?.length) return;
				for (const item of data) {
					const full = prefix ? `${prefix}/${item.name}` : item.name;
					if (item.id === null) await walk(full); // dossier
					else out.push({ name: full, bytes: Number(item.metadata?.size || 0), updatedAt: item.updated_at || item.created_at || null });
				}
				if (data.length < 1000) return;
				offset += 1000;
			}
		};
		await walk("");
		return out;
	},
	/** Supprime des objets du bucket. Renvoie le nombre supprimé. */
	async removeFiles(bucket, names) {
		const clean = (names || []).filter((n) => typeof n === "string" && n && !n.includes("..") && !n.startsWith("/"));
		if (!clean.length) return 0;
		const { data, error } = await sb().storage.from(bucket).remove(clean);
		if (error) throw new Error(error.message);
		return data?.length ?? clean.length;
	},
};
