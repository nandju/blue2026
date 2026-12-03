import { NextResponse } from "next/server";
import { chat } from "@/lib/data";
import { requireAdmin } from "@/lib/apiAuth";
import { apiHandler } from "@/lib/apiHandler";
import { logAdminAction } from "@/lib/adminLog.server";
import { ACTIONS, MODULES } from "@/lib/adminLogConstants";

// Suppression d'une conversation MR BLUE (profil + tous ses messages).
export const DELETE = apiHandler(async (req, { params }) => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	const { id } = await params;
	const removed = await chat.removeUser(id);
	await logAdminAction({
		action: ACTIONS.DELETE,
		module: MODULES.MR_BLUE,
		target: `${removed.firstName || ""} ${removed.lastName || ""}`.trim() || removed.id,
		changes: [{ field: "Conversation", from: `${removed.firstName || ""} ${removed.lastName || ""}`.trim(), to: null }],
	});
	return NextResponse.json({ ok: true });
});
