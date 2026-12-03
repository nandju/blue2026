import { chat } from "@/lib/data";
import { requireAdmin } from "@/lib/apiAuth";
import { apiHandler } from "@/lib/apiHandler";
import { logAdminAction } from "@/lib/adminLog.server";
import { ACTIONS, MODULES } from "@/lib/adminLogConstants";
import { csvResponse } from "@/lib/csv";

// Export CSV des profils MR BLUE (un visiteur = une ligne).
export const GET = apiHandler(async () => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	const users = await chat.listUsers();
	const rows = [];
	for (const u of users) {
		const msgs = await chat.listMessages(u.id);
		rows.push([
			u.lastName || "",
			u.firstName || "",
			u.age ?? "",
			u.location || "",
			u.job || "",
			u.isMember ? "Oui" : "Non",
			u.motivation || "",
			u.createdAt ? String(u.createdAt).slice(0, 10) : "",
			msgs.length,
		]);
	}
	await logAdminAction({ action: ACTIONS.EXPORT, module: MODULES.MR_BLUE, target: `${users.length} profil(s)` });
	return csvResponse(
		["Nom", "Prénom", "Âge", "Localité", "Profession", "Membre", "Motivation", "Date", "Messages"],
		rows,
		`mrblue-profils-${new Date().toISOString().slice(0, 10)}.csv`
	);
});
