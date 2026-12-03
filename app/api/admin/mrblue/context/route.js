import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/apiAuth";
import { apiHandler } from "@/lib/apiHandler";
import { getSetting } from "@/lib/siteSettings.server";
import { SETTING_SCHEMAS } from "@/lib/validation";
import { buildAutoContext, buildSystemPrompt, knowledgeText } from "@/lib/ai/mrblue.server";

// Aperçu en lecture seule de ce que MR BLUE « sait » : contexte automatique
// recalculé + taille du prompt complet. POST { value } prévisualise les
// réglages en cours d'édition (non enregistrés) ; GET utilise l'enregistré.
async function preview(value) {
	const autoContext = await buildAutoContext();
	const systemPrompt = buildSystemPrompt({ mrblue: value, autoContext, userInfo: null });
	return {
		autoContext,
		knowledgeText: knowledgeText(value?.knowledge),
		promptSize: systemPrompt.length,
	};
}

export const GET = apiHandler(async () => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	const { value } = await getSetting("mrblue");
	return NextResponse.json(await preview(value));
});

export const POST = apiHandler(async (req) => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	const body = await req.json().catch(() => ({}));
	const value = body?.value ? SETTING_SCHEMAS.mrblue.parse(body.value) : (await getSetting("mrblue")).value;
	return NextResponse.json(await preview(value));
});
