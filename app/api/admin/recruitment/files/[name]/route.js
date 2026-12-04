import { BadRequestError, NotFoundError } from "@/lib/data";
import { dataDriver, recruitment } from "@/lib/data";
import { requireAdmin } from "@/lib/apiAuth";
import { apiHandler } from "@/lib/apiHandler";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import { Readable } from "node:stream";

// Sert une pièce jointe de candidature — admin uniquement.
// Mode supabase : redirection vers une URL signée de 5 minutes (bucket privé).
// Mode local : lecture depuis data/recruitment-files/ (hors public/).
export const GET = apiHandler(async (req, ctx) => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;
	const { name } = await ctx.params;

	if (dataDriver === "supabase") {
		const url = await recruitment.fileSignedUrl(name);
		if (!url) throw new NotFoundError("Fichier introuvable.");
		return Response.redirect(url, 302);
	}

	const { filesPathOf } = await import("@/lib/data/local/recruitment");
	const abs = filesPathOf(name);
	if (!abs) throw new BadRequestError("Nom de fichier invalide.");

	let stat;
	try {
		stat = await fs.stat(abs);
	} catch {
		throw new NotFoundError("Fichier introuvable.");
	}

	const ext = (name.split(".").pop() || "").toLowerCase();
	const mime =
		{ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }[ext] ||
		"application/octet-stream";

	return new Response(Readable.toWeb(createReadStream(abs)), {
		headers: {
			"Content-Type": mime,
			"Content-Length": String(stat.size),
			"Content-Disposition": `inline; filename="${encodeURIComponent(name)}"`,
			"Cache-Control": "private, no-store",
		},
	});
});
