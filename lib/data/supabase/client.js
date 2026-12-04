import "server-only";
import { createClient } from "@supabase/supabase-js";
import { DataError } from "../errors";

// Client Supabase unique, côté serveur uniquement (clé service). Supabase
// sert exclusivement de base de données et de stockage : pas de Supabase
// Auth, pas de comptes utilisateurs Supabase.

export const BUCKETS = { uploads: "uploads", recruitment: "recruitment-files", payments: "payment-files" };

const url = () => (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
const key = () => (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

export function supabaseConfigured() {
	return Boolean(url() && key());
}

const globalForSb = globalThis;

/** Client service (bypass RLS — l'accès est déjà contrôlé par requireAdmin/zod). */
export function sb() {
	if (!supabaseConfigured()) {
		throw new DataError("Supabase n'est pas configuré (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).", 503);
	}
	if (!globalForSb.__blueSupabase) {
		globalForSb.__blueSupabase = createClient(url(), key(), {
			auth: { persistSession: false, autoRefreshToken: false },
		});
	}
	return globalForSb.__blueSupabase;
}

/** Traduit une erreur PostgREST en erreur métier quand possible. */
export function dbError(error, fallback = "Erreur de base de données") {
	if (!error) return null;
	return new DataError(error.message || fallback, 500, { code: error.code });
}
