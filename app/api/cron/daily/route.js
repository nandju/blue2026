import { NextResponse } from "next/server";
import { storageAdmin } from "@/lib/data";
import { apiHandler } from "@/lib/apiHandler";

// Vercel Cron quotidien (vercel.json) — deux rôles :
// 1. Keep-alive : un projet Supabase gratuit est mis en pause après une
//    semaine sans activité ; le snapshot fait une vraie requête sur la base.
// 2. Relevé journalier d'espace (usage_snapshots) pour /admin/stockage.
// Protégé par CRON_SECRET (Bearer ou ?secret=) — Vercel envoie le Bearer.

export const maxDuration = 60;
export const dynamic = "force-dynamic";

function authorized(req) {
	const secret = process.env.CRON_SECRET;
	if (!secret) return false;
	const bearer = req.headers.get("authorization");
	if (bearer === `Bearer ${secret}`) return true;
	return new URL(req.url).searchParams.get("secret") === secret;
}

export const GET = apiHandler(async (req) => {
	if (!authorized(req)) {
		return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
	}
	let snapshot = null;
	try {
		snapshot = await storageAdmin.snapshot();
	} catch (e) {
		// En mode local (pas de snapshots) ou base indisponible : la requête a
		// quand même été tentée — on journalise sans casser le cron.
		console.error("[cron] snapshot:", e.message);
	}
	return NextResponse.json({ ok: true, at: new Date().toISOString(), snapshot });
});
