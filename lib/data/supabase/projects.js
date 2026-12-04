import "server-only";
import { sb } from "./client";
import { run, runMaybe, runOne, nowIso, byCols, byFromCols } from "./helpers";

// Projets : table projects (id = slug). Conversion colonnes SQL ↔ champs
// JSON attendus par le site (desc, tech, category…).

const fromRow = (r) =>
	r && {
		id: r.id,
		slug: r.slug,
		title: r.title,
		desc: r.description,
		year: r.year,
		thumbnail: r.thumbnail,
		images: r.images || [],
		tech: r.tags || [],
		category: r.categories || [],
		show: r.show,
		preview: r.preview,
		code: r.code,
		position: r.position,
		createdAt: r.created_at,
		updatedAt: r.updated_at,
		createdBy: byFromCols(r, "created"),
		updatedBy: byFromCols(r, "updated"),
	};

const toRow = (p, by, isNew) => {
	const row = {
		slug: p.slug ?? p.id,
		title: p.title,
		description: p.desc ?? [],
		year: p.year ?? null,
		thumbnail: p.thumbnail ?? null,
		images: p.images ?? [],
		tags: p.tech ?? [],
		categories: p.category ?? [],
		show: p.show ?? true,
		preview: p.preview ?? null,
		code: p.code ?? null,
		position: p.position ?? 0,
		updated_at: nowIso(),
		...byCols("updated", by),
	};
	if (isNew) {
		row.id = p.id ?? p.slug;
		row.created_at = nowIso();
		Object.assign(row, byCols("created", by));
	}
	return row;
};

export const projects = {
	async list() {
		const rows = await run(sb().from("projects").select("*").order("position").order("created_at"));
		return rows.map(fromRow);
	},
	async get(id) {
		return fromRow(await runMaybe(sb().from("projects").select("*").eq("id", id).maybeSingle()));
	},
	async create(record, by = null) {
		const row = await runOne(sb().from("projects").insert(toRow(record, by, true)).select().single());
		return fromRow(row);
	},
	async update(id, patch, by = null) {
		const row = await runOne(
			sb().from("projects").update(toRow(patch, by, false)).eq("id", id).select().single(),
			"Projet introuvable"
		);
		return fromRow(row);
	},
	async remove(id) {
		const existing = await this.get(id);
		if (!existing) return null;
		await run(sb().from("projects").delete().eq("id", id));
		return existing;
	},
};
