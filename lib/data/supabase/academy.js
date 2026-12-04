import "server-only";
import seedCourses from "../seed/courses.json";
import { sb } from "./client";
import { run, runMaybe, runOne, nowIso, sameId, byCols, byFromCols, norm } from "./helpers";
import { ConflictError, NotFoundError } from "../errors";
import { normalizeCourse, isPublished } from "@/lib/courseRules";

// Formations + inscriptions + quiz + certificats + progression apprenant.
// Formats de sortie identiques au pilote local.

const COURSE_NOT_FOUND = "Formation introuvable";

const courseFromRow = (r) =>
	r &&
	normalizeCourse({
		...r,
		created_by: r.created_by_name || r.created_by_department ? { name: r.created_by_name, department: r.created_by_department } : null,
		updated_by: r.updated_by_name || r.updated_by_department ? { name: r.updated_by_name, department: r.updated_by_department } : null,
	});

const courseToRow = (c, by, isNew) => {
	const row = {
		title: c.title ?? "",
		description: c.description ?? "",
		category: c.category ?? "environnement",
		level: c.level ?? "Débutant",
		duration: c.duration ?? "",
		video: c.video ?? "",
		sections: c.sections ?? [],
		resources: c.resources ?? [],
		quiz: c.quiz ?? [],
		enrolled: c.enrolled ?? 0,
		status: c.status ?? "draft",
		source_pdf: c.source_pdf ?? c.sourcePdf ?? null,
		cover: c.cover ?? null,
		pass_threshold: c.pass_threshold ?? c.passThreshold ?? 80,
		quiz_duration_min: c.quiz_duration_min ?? c.quizDurationMin ?? 20,
		objectives: c.objectives ?? [],
		glossary: c.glossary ?? [],
		ai_provider: c.ai_provider ?? c.aiProvider ?? null,
		ai_model: c.ai_model ?? c.aiModel ?? null,
		generated_at: c.generated_at ?? c.generatedAt ?? null,
		price_fcfa: c.price_fcfa ?? c.priceFcfa ?? 0,
		updated_at: nowIso(),
		...byCols("updated", by),
	};
	if (isNew) {
		row.id = c.id;
		row.created_at = nowIso();
		Object.assign(row, byCols("created", by));
	}
	return row;
};

export const courses = {
	async list() {
		const rows = await run(sb().from("courses").select("*").order("created_at"));
		return rows.map(courseFromRow);
	},
	async listPublished() {
		return (await this.list()).filter(isPublished);
	},
	async get(id) {
		return courseFromRow(await runMaybe(sb().from("courses").select("*").eq("id", id).maybeSingle()));
	},
	async count() {
		const { count, error } = await sb().from("courses").select("id", { count: "exact", head: true });
		if (error) throw new Error(error.message);
		return count || 0;
	},
	async create(course, by = null) {
		const existing = await this.get(course.id);
		if (existing) throw new ConflictError("Une formation avec cet identifiant existe déjà");
		const row = await runOne(sb().from("courses").insert(courseToRow(course, by, true)).select().single());
		return courseFromRow(row);
	},
	async update(id, updates, by = null) {
		const { id: _i, created_at: _c, ...rest } = updates;
		const row = await runOne(
			sb().from("courses").update(courseToRow(rest, by, false)).eq("id", id).select().single(),
			COURSE_NOT_FOUND
		);
		return courseFromRow(row);
	},
	async remove(id) {
		const removed = await this.get(id);
		if (!removed) throw new NotFoundError(COURSE_NOT_FOUND);
		// on delete cascade en base pour registrations, quiz_results,
		// certificate_requests, learner_progress, course_access.
		await run(sb().from("courses").delete().eq("id", id));
		return removed;
	},
	async incrementEnrolled(id) {
		const row = await runMaybe(sb().from("courses").select("enrolled").eq("id", id).maybeSingle());
		if (!row) return null;
		const updated = await runOne(
			sb().from("courses").update({ enrolled: (row.enrolled || 0) + 1 }).eq("id", id).select().single()
		);
		return courseFromRow(updated);
	},
};

// ─── Inscriptions (visiteurs non connectés) ────────────────────────────────

const regFromRow = (r) =>
	r && {
		id: r.id,
		courseId: r.course_id,
		firstName: r.first_name,
		lastName: r.last_name,
		age: r.age,
		organization: r.organization,
		whatsapp: r.whatsapp,
		email: r.email,
		date: r.created_at,
	};

export const registrations = {
	async list() {
		const rows = await run(sb().from("registrations").select("*").order("created_at", { ascending: false }));
		return rows.map(regFromRow);
	},
	async count() {
		const { count, error } = await sb().from("registrations").select("id", { count: "exact", head: true });
		if (error) throw new Error(error.message);
		return count || 0;
	},
	async isRegistered(courseId, email) {
		const row = await runMaybe(
			sb().from("registrations").select("id").eq("course_id", courseId).eq("email", String(email || "").trim()).limit(1).maybeSingle()
		);
		return Boolean(row);
	},
	async add(reg) {
		const row = await runOne(
			sb()
				.from("registrations")
				.insert({
					course_id: reg.courseId,
					first_name: reg.firstName,
					last_name: reg.lastName,
					age: reg.age ?? null,
					organization: reg.organization || null,
					whatsapp: reg.whatsapp,
					email: reg.email,
				})
				.select()
				.single(),
			"Inscription impossible"
		);
		await courses.incrementEnrolled(reg.courseId);
		return regFromRow(row);
	},
};

// ─── Résultats de quiz ────────────────────────────────────────────────────

const quizFromRow = (r) =>
	r && {
		id: r.id,
		course_id: r.course_id,
		courseId: r.course_id,
		email: r.email,
		learner_id: r.learner_id,
		learnerId: r.learner_id,
		score: r.score,
		correct: r.correct,
		total: r.total,
		passed: r.passed,
		created_at: r.created_at,
	};

const forLearner = (r, learner) =>
	sameId(r.learner_id, learner.id) || (learner.email && norm(r.email) === norm(learner.email));

export const quizResults = {
	async add(r) {
		const row = await runOne(
			sb()
				.from("quiz_results")
				.insert({
					course_id: r.courseId,
					email: r.email,
					learner_id: r.learnerId || null,
					score: r.score,
					correct: r.correct,
					total: r.total,
					passed: r.passed,
				})
				.select()
				.single()
		);
		return quizFromRow(row);
	},
	async _latest(courseId, email, passedOnly, learner) {
		let q = sb().from("quiz_results").select("*").eq("course_id", courseId).order("created_at", { ascending: false }).limit(1);
		if (passedOnly) q = q.eq("passed", true);
		if (learner) {
			const rows = await run(sb().from("quiz_results").select("*").eq("course_id", courseId).order("created_at", { ascending: false }).limit(50));
			const hit = rows.find((r) => forLearner(r, learner) && (!passedOnly || r.passed));
			return quizFromRow(hit || null);
		}
		q = q.eq("email", String(email || "").trim());
		return quizFromRow(await runMaybe(q.maybeSingle()));
	},
	getLatest(courseId, email) {
		return this._latest(courseId, email, false);
	},
	getLatestPassed(courseId, email) {
		return this._latest(courseId, email, true);
	},
	getLatestForLearner(courseId, learner) {
		return this._latest(courseId, null, false, learner);
	},
	getLatestPassedForLearner(courseId, learner) {
		return this._latest(courseId, null, true, learner);
	},
	async listByLearner(learner) {
		let rows = await run(sb().from("quiz_results").select("*").order("created_at", { ascending: false }).limit(500));
		if (learner.id) rows = rows.filter((r) => forLearner(r, learner));
		return rows.map(quizFromRow);
	},
};

// ─── Demandes de certificats ──────────────────────────────────────────────

const certFromRow = (r) =>
	r && {
		id: r.id,
		courseId: r.course_id,
		courseTitle: r.course_title,
		email: r.email,
		learner_id: r.learner_id,
		learnerId: r.learner_id,
		firstName: r.first_name,
		lastName: r.last_name,
		score: r.score,
		paymentInfo: r.payment_info,
		status: r.status,
		date: r.created_at,
		updatedAt: r.updated_at,
		updatedBy: byFromCols(r, "updated"),
	};

export const certificates = {
	async list() {
		const rows = await run(sb().from("certificate_requests").select("*").order("created_at", { ascending: false }));
		return rows.map(certFromRow);
	},
	async get(id) {
		return certFromRow(await runMaybe(sb().from("certificate_requests").select("*").eq("id", id).maybeSingle()));
	},
	async countByStatus(status) {
		const { count, error } = await sb().from("certificate_requests").select("id", { count: "exact", head: true }).eq("status", status);
		if (error) throw new Error(error.message);
		return count || 0;
	},
	async add(req) {
		const row = await runOne(
			sb()
				.from("certificate_requests")
				.insert({
					course_id: req.courseId,
					course_title: req.courseTitle,
					email: req.email,
					learner_id: req.learnerId || null,
					first_name: req.firstName,
					last_name: req.lastName,
					score: req.score,
					payment_info: req.paymentInfo || null,
					status: "pending",
				})
				.select()
				.single()
		);
		return certFromRow(row);
	},
	async listByLearner(learner) {
		const rows = await run(sb().from("certificate_requests").select("*").order("created_at", { ascending: false }).limit(200));
		return rows.filter((r) => forLearner(r, learner)).map(certFromRow);
	},
	async update(id, updates, by = null) {
		const existing = await this.get(id);
		if (!existing) throw new NotFoundError("Demande de certificat introuvable");
		const row = await runOne(
			sb()
				.from("certificate_requests")
				.update({
					status: updates.status ?? existing.status,
					payment_info: updates.paymentInfo ?? existing.paymentInfo,
					updated_at: nowIso(),
					...byCols("updated", by),
				})
				.eq("id", id)
				.select()
				.single(),
			"Demande de certificat introuvable"
		);
		return certFromRow(row);
	},
};
