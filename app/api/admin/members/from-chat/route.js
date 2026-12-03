import { NextResponse } from "next/server";
import { chat, members, NotFoundError } from "@/lib/data";
import { requireAdmin } from "@/lib/apiAuth";
import { apiHandler } from "@/lib/apiHandler";

// Pont « Créer une fiche membre » depuis un profil MR BLUE : fiche préremplie
// (statut « En cours », origine « MR BLUE ») + détection d'un membre déjà
// lié ou portant le même nom.
export const GET = apiHandler(async (req) => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	const chatUserId = new URL(req.url).searchParams.get("chatUser");
	if (!chatUserId) return NextResponse.json({ error: "chatUser requis" }, { status: 400 });

	const user = await chat.getUser(chatUserId);
	if (!user) throw new NotFoundError("Profil MR BLUE introuvable.");

	const notes = [
		user.age ? `Âge : ${user.age}` : null,
		user.job ? `Profession : ${user.job}` : null,
		user.motivation ? `Motivation : ${user.motivation}` : null,
	]
		.filter(Boolean)
		.join(" · ");

	const draft = {
		firstName: user.firstName || "",
		lastName: user.lastName || "",
		phone: "",
		email: "",
		commune: user.location || "",
		status: "pending",
		activitiesCount: 0,
		tshirt: false,
		department: "",
		notes: `Profil MR BLUE${notes ? ` — ${notes}` : ""}`,
		origin: "mrblue",
		submissionId: null,
		chatUserId: user.id,
	};

	// Doublon : membre déjà lié à ce profil, ou même nom + prénom.
	const norm = (s) => String(s || "").trim().toLowerCase();
	const { items } = await members.list({ pageSize: 100000 });
	const existing =
		items.find((m) => m.chatUserId === user.id) ||
		items.find(
			(m) => norm(m.firstName) === norm(user.firstName) && norm(m.lastName) === norm(user.lastName) && norm(user.lastName)
		) ||
		null;
	return NextResponse.json({ draft, existing });
});
