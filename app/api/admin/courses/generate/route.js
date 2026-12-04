import { NextResponse } from "next/server";
import { z } from "zod";
import { courses, media, BadRequestError } from "@/lib/data";
import { requireAdmin, getOperator } from "@/lib/apiAuth";
import { apiHandler } from "@/lib/apiHandler";
import { UPLOAD_LIMITS, sniffMime } from "@/lib/uploadLimits";
import { logAdminAction } from "@/lib/adminLog.server";
import { ACTIONS, MODULES } from "@/lib/adminLogConstants";
import { getSetting } from "@/lib/siteSettings.server";
import {
	generatePlanFromPdf,
	generateModuleFromPdf,
	generateQuizFromPdf,
	friendlyAiError,
} from "@/lib/ai/courseGenerator.server";
import { normalizeCourse } from "@/lib/courseRules";

// Génération d'une formation par IA, découpée en étapes courtes pilotées par
// le navigateur (limite de durée des fonctions Vercel) :
//   a) POST multipart  → dépose le PDF + génère le PLAN (titre, modules…)
//   b) POST {step:"module", index} → un module par appel
//   c) POST {step:"quiz"} → le quiz complet
//   d) POST {step:"finish"} → assemblage + enregistrement du brouillon
// Le PDF n'est envoyé qu'une fois (Storage) ; les étapes le relisent côté
// serveur via media.openFile. Chaque étape est relançable isolément.

export const maxDuration = 300; // marge de sécurité (plafond du plan Vercel)

const optionsSchema = z.object({
	modules: z.union([z.literal("auto"), z.coerce.number().int().min(3).max(10)]).default("auto"),
	questions: z.coerce.number().int().min(5).max(20).default(10),
	level: z.enum(["Débutant", "Intermédiaire", "Avancé"]).default("Débutant"),
	audience: z.string().trim().max(200).optional().default(""),
	lang: z.string().trim().max(30).default("français"),
});

const planSchema = z.object({
	title: z.string().trim().min(1).max(200),
	description: z.string().trim().min(1).max(2000),
	category: z.string().trim().max(50).default("environnement"),
	level: z.string().trim().max(50).default("Débutant"),
	duration: z.string().trim().max(50).default(""),
	objectives: z.array(z.string().trim().min(1).max(300)).max(12).default([]),
	modules: z.array(z.object({ title: z.string().trim().min(1).max(200), summary: z.string().trim().max(500).default("") })).min(1).max(15),
	glossary: z.array(z.object({ term: z.string().trim().min(1).max(120), definition: z.string().trim().min(1).max(1000) })).max(60).default([]),
});

const sectionSchema = z.object({
	title: z.string().trim().min(1).max(200),
	summary: z.string().trim().max(500).default(""),
	content: z.string().trim().min(1).max(20000),
	keyPoints: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
});

const stepSchema = z.discriminatedUnion("step", [
	z.object({ step: z.literal("module"), storagePath: z.string(), plan: planSchema, index: z.coerce.number().int().min(0).max(14), options: optionsSchema }),
	z.object({ step: z.literal("quiz"), storagePath: z.string(), plan: planSchema, options: optionsSchema }),
	z.object({
		step: z.literal("finish"),
		storagePath: z.string(),
		originalName: z.string().trim().min(1).max(200),
		plan: planSchema,
		sections: z.array(sectionSchema).min(1).max(15),
		quiz: z
			.array(
				z.object({
					question: z.string().trim().min(1).max(500),
					options: z.array(z.string().trim().min(1).max(300)).min(2).max(8),
					answer: z.number().int().min(0),
					explanation: z.string().trim().max(1000).default(""),
				})
			)
			.max(30)
			.default([]),
		provider: z.string().trim().max(40).default(""),
		model: z.string().trim().max(80).default(""),
		options: optionsSchema,
	}),
]);

const slugify = (s) =>
	String(s || "")
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 60) || `formation-${Date.now()}`;

/** Re-lit le PDF déposé depuis le stockage (toutes les étapes après init). */
async function pdfBufferOf(storagePath) {
	const clean = String(storagePath || "").replace(/\\/g, "/");
	if (!/^courses\/[\w.-]+$/.test(clean)) throw new BadRequestError("Fichier source invalide.");
	const file = await media.openFile(clean);
	if (!file?.stream) throw new BadRequestError("Le document source est introuvable — recommencez depuis le début.");
	return Buffer.from(await new Response(file.stream).arrayBuffer());
}

const logAiError = (target, e) =>
	logAdminAction({
		action: ACTIONS.GENERATE,
		module: MODULES.COURSES,
		target,
		changes: [
			{ field: "Fournisseurs tentés", from: null, to: (e.attempts || []).map((a) => `${a.provider}:${a.model}`).join(", ") || "—" },
			{ field: "Erreur", from: null, to: friendlyAiError(e) },
		],
	});

export const POST = apiHandler(async (req) => {
	const unauthorized = await requireAdmin();
	if (unauthorized) return unauthorized;

	const contentType = req.headers.get("content-type") || "";

	// ─── Étape a : envoi du PDF + génération du plan ────────────────────────
	if (contentType.includes("multipart/form-data")) {
		const form = await req.formData().catch(() => null);
		if (!form) throw new BadRequestError("Envoi invalide : formulaire multipart attendu.");
		const file = form.get("file");
		if (!file || typeof file === "string") throw new BadRequestError("Aucun fichier reçu.");
		if (file.size > UPLOAD_LIMITS.pdf.maxBytes) {
			throw new BadRequestError("Le PDF dépasse la taille maximale de 20 Mo.");
		}
		const options = optionsSchema.parse({
			modules: form.get("modules") || "auto",
			questions: form.get("questions") || 10,
			level: form.get("level") || "Débutant",
			audience: form.get("audience") || "",
			lang: form.get("lang") || "français",
		});
		const buffer = Buffer.from(await file.arrayBuffer());
		if (sniffMime(buffer.subarray(0, 8)) !== "application/pdf") {
			throw new BadRequestError("Le fichier envoyé n'est pas un PDF valide.");
		}

		// Le PDF est conservé dans la médiathèque (ressource de la formation).
		const originalName = String(file.name || "document.pdf").slice(0, 200);
		const { storagePath, url } = await media.saveFile({ folder: "courses", ext: "pdf", buffer });
		await media.create({
			type: "pdf", folder: "courses", url, storagePath, originalName,
			mime: "application/pdf", size: buffer.length, uploadedBy: await getOperator(),
		});

		const { value: aiSettings } = await getSetting("ai");
		try {
			const { result: plan, provider, model, attempts } = await generatePlanFromPdf({ pdfBuffer: buffer, options, aiSettings: aiSettings || {} });
			if (plan.title.trim().toUpperCase() === "INEXPLOITABLE") {
				throw new BadRequestError("Le document n'est pas exploitable pour créer une formation (contenu vide ou hors sujet).");
			}
			return NextResponse.json({ plan, storagePath, pdfUrl: url, originalName, provider, model, fallback: attempts.length > 0 });
		} catch (e) {
			if (e instanceof BadRequestError) throw e;
			await logAiError(originalName, e);
			throw new BadRequestError(friendlyAiError(e));
		}
	}

	// ─── Étapes b, c, d : JSON ──────────────────────────────────────────────
	const body = stepSchema.parse(await req.json().catch(() => ({})));
	const { value: aiSettings } = await getSetting("ai");

	if (body.step === "module") {
		const pdfBuffer = await pdfBufferOf(body.storagePath);
		try {
			const { result, provider, model } = await generateModuleFromPdf({
				pdfBuffer, plan: body.plan, index: body.index, options: body.options, aiSettings: aiSettings || {},
			});
			return NextResponse.json({ section: result, index: body.index, provider, model });
		} catch (e) {
			await logAiError(`${body.plan.title} — module ${body.index + 1}`, e);
			throw new BadRequestError(friendlyAiError(e));
		}
	}

	if (body.step === "quiz") {
		const pdfBuffer = await pdfBufferOf(body.storagePath);
		try {
			const { result, provider, model } = await generateQuizFromPdf({
				pdfBuffer, plan: body.plan, options: body.options, aiSettings: aiSettings || {},
			});
			return NextResponse.json({ quiz: result, provider, model });
		} catch (e) {
			await logAiError(`${body.plan.title} — quiz`, e);
			throw new BadRequestError(friendlyAiError(e));
		}
	}

	// ─── Étape d : assemblage + brouillon ───────────────────────────────────
	const { plan, sections, quiz } = body;
	let id = slugify(plan.title);
	if (await courses.get(id)) id = `${id}-${Date.now().toString(36)}`;

	const record = await courses.create(
		normalizeCourse({
			id,
			title: plan.title,
			description: plan.description,
			category: plan.category,
			level: body.options.level || plan.level,
			duration: plan.duration,
			video: "",
			cover: "",
			objectives: plan.objectives,
			sections,
			quiz,
			glossary: plan.glossary,
			resources: [{ name: `Document source — ${body.originalName}`, url: `/uploads/${body.storagePath}` }],
			source_pdf: { name: body.originalName, url: `/uploads/${body.storagePath}`, storagePath: body.storagePath },
			status: "draft",
			price_fcfa: 0,
			ai_provider: body.provider,
			ai_model: body.model,
			generated_at: new Date().toISOString(),
		}),
		await getOperator()
	);

	await logAdminAction({
		action: ACTIONS.GENERATE,
		module: MODULES.COURSES,
		target: record.title,
		changes: [
			{ field: "Fichier", from: null, to: body.originalName },
			{ field: "Fournisseur", from: null, to: `${body.provider} (${body.model})` },
			{ field: "Modules", from: null, to: sections.length },
		],
	});

	return NextResponse.json({ course: record }, { status: 201 });
});
