import "server-only";
import { sb } from "./client";
import { run, nowIso } from "./helpers";

// Contenus et réglages : tables site_content / site_settings (clé → jsonb).
// Format de sortie identique au pilote local :
//   { [clé]: { value, isDefault, updatedAt, updatedBy: {name,department} } }

const makeKv = (table) => ({
	async getAll() {
		const rows = await run(sb().from(table).select("key,value,is_default,updated_at,updated_by_name,updated_by_department"));
		const out = {};
		for (const r of rows) {
			out[r.key] = {
				value: r.value,
				isDefault: r.is_default,
				updatedAt: r.updated_at,
				updatedBy:
					r.updated_by_name || r.updated_by_department
						? { name: r.updated_by_name, department: r.updated_by_department }
						: null,
			};
		}
		return out;
	},
	async get(key) {
		const all = await this.getAll();
		return all[key] ?? null;
	},
	async set(key, value, by) {
		const rec = {
			key,
			value,
			is_default: false,
			updated_at: nowIso(),
			updated_by_name: by?.name || null,
			updated_by_department: by?.department || null,
		};
		await run(sb().from(table).upsert(rec, { onConflict: "key" }));
		return { value, isDefault: false, updatedAt: rec.updated_at, updatedBy: by || null };
	},
	async reset(key, by) {
		const rec = {
			key,
			value: null,
			is_default: true,
			updated_at: nowIso(),
			updated_by_name: by?.name || null,
			updated_by_department: by?.department || null,
		};
		await run(sb().from(table).upsert(rec, { onConflict: "key" }));
		return { value: null, isDefault: true, updatedAt: rec.updated_at, updatedBy: by || null };
	},
});

export const content = makeKv("site_content");
export const settings = makeKv("site_settings");
