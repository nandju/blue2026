import { chat } from "@/lib/data";
import { requireAdmin } from "@/lib/apiAuth";
import { apiHandler } from "@/lib/apiHandler";
import { logAdminAction } from "@/lib/adminLog.server";
import { ACTIONS, MODULES } from "@/lib/adminLogConstants";
import { csvResponse } from "@/lib/csv";

// Export CSV d'une conversation MR BLUE (question + réponse par ligne).
export const GET = apiHandler(async (req, { params }) => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	const { id } = await params;
	const user = await chat.getUser(id);
	const msgs = await chat.listMessages(id);
	const rows = msgs.map((m) => [
		m.createdAt ? new Date(m.createdAt).toLocaleString("fr-FR") : "",
		m.userMessage || "",
		m.aiResponse || "",
	]);
	const name = `${user?.firstName || ""} ${user?.lastName || ""}`.trim() || id;
	await logAdminAction({ action: ACTIONS.EXPORT, module: MODULES.MR_BLUE, target: `Conversation de ${name}` });
	return csvResponse(
		["Date", "Message utilisateur", "Réponse MR BLUE"],
		rows,
		`mrblue-conversation-${new Date().toISOString().slice(0, 10)}.csv`
	);
});
