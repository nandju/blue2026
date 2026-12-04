import { NextResponse } from "next/server";
import { z } from "zod";
import { recruitment, payments, BadRequestError } from "@/lib/data";
import { apiHandler, parseJson, getClientIp } from "@/lib/apiHandler";
import { checkSubmissionAllowed, recordSubmission } from "@/lib/submissionRateLimit.server";
import { MIME_TO_EXT } from "@/lib/uploadLimits";

// Cible d'envoi pour les formulaires PUBLICS (candidature, capture de
// paiement). En mode supabase : URL signée directe vers le bucket privé
// (contourne la limite de 4,5 Mo par requête sur Vercel). En mode local :
// { mode: "direct" } → le formulaire envoie le fichier en multipart comme
// avant. La route est limitée par IP comme un envoi réel.

const schema = z.object({
	context: z.enum(["recruitment", "payment"]),
	name: z.string().min(1).max(200),
	size: z.number().int().positive(),
	mime: z.string().min(3).max(100),
});

const RECRUITMENT_MAX = 20 * 1024 * 1024; // aligné sur le bucket
const RECRUITMENT_MIMES = new Set([
	"image/png", "image/jpeg", "image/webp", "application/pdf",
	"application/msword",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const PAYMENT_MAX = 5 * 1024 * 1024;
const PAYMENT_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

export const POST = apiHandler(async (req) => {
	const ip = getClientIp(req);
	const rate = await checkSubmissionAllowed(ip);
	if (!rate.allowed) {
		return NextResponse.json(
			{ error: `Trop d'envois. Réessayez dans ${Math.ceil(rate.retryAfterSeconds / 60)} minute(s).` },
			{ status: 429 }
		);
	}
	await recordSubmission(ip);

	const { context, name, size, mime } = await parseJson(req, schema);
	const allowed = context === "recruitment" ? RECRUITMENT_MIMES : PAYMENT_MIMES;
	const max = context === "recruitment" ? RECRUITMENT_MAX : PAYMENT_MAX;
	if (!allowed.has(mime)) throw new BadRequestError("Ce type de fichier n'est pas accepté.");
	if (size > max) throw new BadRequestError(`Fichier trop volumineux (max ${Math.round(max / 1048576)} Mo).`);

	const ext = MIME_TO_EXT[mime];
	if (!ext) throw new BadRequestError("Extension inconnue pour ce type de fichier.");

	const target =
		context === "recruitment"
			? await recruitment.createFileTarget({ ext, name, size, mime })
			: await payments.createScreenshotTarget({ ext, name, size, mime });
	return NextResponse.json(target);
});
