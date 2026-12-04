import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { requireAdmin, getAdminSession } from "@/lib/apiAuth";
import { apiHandler, parseJson } from "@/lib/apiHandler";
import { adminAccount, adminCredentials, adminLog } from "@/lib/data";
import { logAdminAction } from "@/lib/adminLog.server";
import { ACTIONS, MODULES } from "@/lib/adminLogConstants";

// Sécurité du compte admin unique (/admin/webmaster → « Sécurité du compte »).
// Le hash n'est jamais renvoyé ni journalisé.

const passwordSchema = z.object({
	action: z.literal("password"),
	currentPassword: z.string().min(1, "Le mot de passe actuel est requis."),
	newPassword: z.string().min(10, "Le nouveau mot de passe doit faire au moins 10 caractères."),
});

const emailSchema = z.object({
	action: z.literal("email"),
	currentPassword: z.string().min(1, "Le mot de passe actuel est requis."),
	newEmail: z.string().email("Adresse e-mail invalide."),
});

const revokeSchema = z.object({
	action: z.literal("revoke-sessions"),
	keepCurrent: z.boolean().optional().default(true),
});

const bodySchema = z.discriminatedUnion("action", [passwordSchema, emailSchema, revokeSchema]);

/** État actuel : email de connexion + source des identifiants. */
export const GET = apiHandler(async () => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	const creds = await adminCredentials.get();
	return NextResponse.json({ email: creds?.email || null, source: creds?.source || "env" });
});

export const POST = apiHandler(async (req) => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	const session = await getAdminSession();
	const body = await parseJson(req, bodySchema);

	// ─── Déconnexion de toutes les sessions ───────────────────────────────
	if (body.action === "revoke-sessions") {
		const closed = await adminLog.closeAllLogins
			? await adminLog.closeAllLogins({
					exceptId: body.keepCurrent ? session?.loginId : null,
					reason: "Révocation manuelle (sécurité du compte)",
				})
			: 0;
		await logAdminAction({
			action: ACTIONS.UPDATE,
			module: MODULES.ACCOUNT,
			target: "Sessions administrateur",
			changes: [{ field: "Sessions révoquées", from: "", to: closed }],
		});
		return NextResponse.json({ ok: true, closed });
	}

	// ─── Vérification du mot de passe actuel ──────────────────────────────
	const creds = await adminCredentials.get();
	const email = creds?.email;
	const check = await adminAccount.verify(email, body.currentPassword);
	if (!check.ok) {
		return NextResponse.json({ error: "Le mot de passe actuel est incorrect." }, { status: 403 });
	}

	if (body.action === "password") {
		const passwordHash = await bcrypt.hash(body.newPassword, 12);
		await adminCredentials.set({ email, passwordHash });
		// Changer le mot de passe révoque toutes les autres sessions.
		if (adminLog.closeAllLogins) {
			await adminLog.closeAllLogins({ exceptId: session?.loginId, reason: "Mot de passe modifié" });
		}
		await logAdminAction({
			action: ACTIONS.UPDATE,
			module: MODULES.ACCOUNT,
			target: "Mot de passe administrateur",
			changes: [{ field: "Mot de passe", from: "•••", to: "modifié" }],
		});
		return NextResponse.json({ ok: true });
	}

	// body.action === "email"
	await adminCredentials.set({ email: body.newEmail.trim().toLowerCase(), passwordHash: creds.passwordHash });
	await logAdminAction({
		action: ACTIONS.UPDATE,
		module: MODULES.ACCOUNT,
		target: "Adresse e-mail de connexion",
		changes: [{ field: "E-mail", from: email, to: body.newEmail.trim().toLowerCase() }],
	});
	return NextResponse.json({ ok: true });
});
