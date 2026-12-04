import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/apiAuth";
import { apiHandler, parseJson } from "@/lib/apiHandler";
import { CLEANUP_TOOLS } from "@/lib/storage/cleanup.server";
import { invalidateStorageCache } from "@/lib/storage/usage.server";
import { logAdminAction } from "@/lib/adminLog.server";
import { ACTIONS, MODULES } from "@/lib/adminLogConstants";
import { BadRequestError } from "@/lib/data";

// Centre de nettoyage : chaque outil affiche d'abord un APERÇU (mode
// "preview"), puis supprime (mode "execute"). Au-delà de 50 éléments, le
// client doit renvoyer confirm:"SUPPRIMER". Journalisé module « Stockage ».

const schema = z.object({
	tool: z.enum(Object.keys(CLEANUP_TOOLS), { error: "Outil inconnu" }),
	mode: z.enum(["preview", "execute"]).default("preview"),
	days: z.coerce.number().int().min(1).max(3650).optional(),
	months: z.coerce.number().int().min(1).max(120).optional(),
	items: z.array(z.object({ bucket: z.string(), name: z.string() })).max(500).optional(),
	confirm: z.string().optional(),
	exported: z.boolean().optional(),
});

export const POST = apiHandler(async (req) => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	const body = await parseJson(req, schema);
	const tool = CLEANUP_TOOLS[body.tool];
	const params = {
		days: body.days ?? 90,
		months: body.months ?? (body.tool === "old-logins" ? 12 : 6),
		items: body.items || [],
	};

	const preview = await tool.preview(params);
	if (body.mode === "preview") {
		return NextResponse.json({ ...preview, tool: body.tool, exportUrl: tool.exportUrl || null, exportRequired: !!tool.exportRequired });
	}

	if (tool.needsItems && !params.items.length) {
		throw new BadRequestError("Sélectionnez au moins un fichier à supprimer.");
	}
	if (tool.exportRequired && !body.exported) {
		throw new BadRequestError("L'export CSV est obligatoire avant cette purge.");
	}
	if (preview.count > 50 && body.confirm !== "SUPPRIMER") {
		throw new BadRequestError(`${preview.count} éléments seront supprimés : tapez SUPPRIMER pour confirmer.`);
	}

	const result = tool.needsItems ? await tool.execute(params) : await tool.execute(params);
	invalidateStorageCache();
	await logAdminAction({
		action: ACTIONS.DELETE,
		module: MODULES.STORAGE,
		target: `${tool.label} — ${result.removed} élément(s)`,
		changes: [{ field: "Espace libéré", from: "", to: result.freedBytes != null ? `${Math.round(result.freedBytes / 1024)} Ko` : "n/c" }],
	});
	return NextResponse.json({ ok: true, ...result });
});
