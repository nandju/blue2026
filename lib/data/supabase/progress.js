import "server-only";
import { sb } from "./client";
import { run, runMaybe, runOne, nowIso } from "./helpers";

// Progression apprenant : une ligne par (learner_id, course_id).

export const progress = {
	async getForLearner(courseId, learnerId) {
		return runMaybe(
			sb().from("learner_progress").select("*").eq("learner_id", learnerId).eq("course_id", courseId).maybeSingle()
		);
	},
	async listForLearner(learnerId) {
		return run(sb().from("learner_progress").select("*").eq("learner_id", learnerId));
	},
	async markRead(courseId, learnerId, moduleIndex) {
		const rec = await this.getForLearner(courseId, learnerId);
		const idx = Number(moduleIndex);
		const read = new Set(rec?.modules_read || []);
		if (Number.isInteger(idx) && idx >= 0) read.add(idx);
		const modules = [...read].sort((a, b) => a - b);
		if (rec) {
			return runOne(
				sb().from("learner_progress").update({ modules_read: modules, updated_at: nowIso() }).eq("id", rec.id).select().single()
			);
		}
		return runOne(
			sb().from("learner_progress").insert({ learner_id: learnerId, course_id: courseId, modules_read: modules }).select().single()
		);
	},
	async reset(courseId, learnerId) {
		const rec = await this.getForLearner(courseId, learnerId);
		if (!rec) return null;
		return runOne(
			sb().from("learner_progress").update({ modules_read: [], updated_at: nowIso() }).eq("id", rec.id).select().single()
		);
	},
	async removeForCourse(courseId) {
		await run(sb().from("learner_progress").delete().eq("course_id", courseId));
	},
};
