import "server-only";
import { ConflictError, DataError, NotFoundError } from "../errors";

// Helpers partagés du pilote supabase : traduction d'erreurs Postgres en
// erreurs métier, pagination, tri et conversions de lignes.

export const nowIso = () => new Date().toISOString();
export const sameId = (a, b) => String(a) === String(b);
export const norm = (s) => String(s ?? "").toLowerCase();

/** Exécute une requête supabase-js et traduit les erreurs courantes. */
export async function run(query, { notFound = null, conflict = null } = {}) {
	const { data, error } = await query;
	if (error) {
		if (error.code === "23505") throw new ConflictError(conflict || "Cet élément existe déjà.");
		if (error.code === "PGRST116") throw new NotFoundError(notFound || "Élément introuvable.");
		throw new DataError(error.message || "Erreur de base de données", 500, { code: error.code });
	}
	return data;
}

/** Requête qui doit renvoyer exactement une ligne (ou erreur métier). */
export async function runOne(query, notFound = "Élément introuvable") {
	const { data, error } = await query;
	if (error) {
		if (error.code === "PGRST116" || error.code === "23505") {
			if (error.code === "PGRST116") throw new NotFoundError(notFound);
			throw new ConflictError("Cet élément existe déjà.");
		}
		throw new DataError(error.message || "Erreur de base de données", 500, { code: error.code });
	}
	if (data == null) throw new NotFoundError(notFound);
	return data;
}

/** Renvoie null au lieu de lever quand la ligne n'existe pas. */
export async function runMaybe(query) {
	const { data, error } = await query;
	if (error) {
		if (error.code === "PGRST116") return null;
		throw new DataError(error.message || "Erreur de base de données", 500, { code: error.code });
	}
	return data;
}

/** Découpe { items, total, page, pageSize } comme les pilotes locaux. */
export function paginate(list, { page = 1, pageSize = 20 } = {}) {
	const size = Math.min(Math.max(Number(pageSize) || 20, 1), 200);
	const total = list.length;
	const current = Math.max(Number(page) || 1, 1);
	return { items: list.slice((current - 1) * size, current * size), total, page: current, pageSize: size };
}

/** { name, department } ↔ { *_by_name, *_by_department }. */
export const byCols = (prefix, by) =>
	by
		? { [`${prefix}_by_name`]: by.name || null, [`${prefix}_by_department`]: by.department || null }
		: {};
export const byFromCols = (row, prefix) =>
	row[`${prefix}_by_name`] || row[`${prefix}_by_department`]
		? { name: row[`${prefix}_by_name`], department: row[`${prefix}_by_department`] }
		: null;

/** Colonnes created_by/updated_by en texte : l'objet by y est stocké en JSON. */
export const byToText = (by) => (by ? JSON.stringify({ name: by.name || null, department: by.department || null }) : null);
export const byFromText = (v) => {
	if (!v) return null;
	try {
		const p = JSON.parse(v);
		return p && typeof p === "object" ? { name: p.name || null, department: p.department || null } : { name: String(v), department: null };
	} catch {
		return { name: String(v), department: null };
	}
};
