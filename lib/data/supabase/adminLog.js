import "server-only";
import { sb } from "./client";
import { run, runMaybe, runOne, nowIso, norm } from "./helpers";

// Journal des connexions et des actions admin. Lecture filtrée + pagination
// identiques au pilote local. Aucune suppression possible.

const loginFromRow = (r) =>
	r && {
		id: r.id,
		at: r.at,
		name: r.name,
		department: r.department,
		email: r.email,
		success: r.success,
		reason: r.reason,
		ip: r.ip,
		userAgent: r.user_agent,
		browser: r.browser,
		os: r.os,
		device: r.device,
		expiresAt: r.expires_at,
		logoutAt: r.logout_at,
		logoutReason: r.logout_reason,
	};

const activityFromRow = (r) =>
	r && {
		id: r.id,
		at: r.at,
		loginId: r.login_id,
		name: r.name,
		department: r.department,
		email: r.email,
		action: r.action,
		module: r.module,
		target: r.target,
		changes: r.changes || [],
	};

function matchPeriod(at, from, to) {
	if (from && at < `${from}T00:00:00.000Z`) return false;
	if (to && at > `${to}T23:59:59.999Z`) return false;
	return true;
}

function paginate(list, { page = 1, pageSize = 25 } = {}) {
	const size = Math.min(Math.max(Number(pageSize) || 25, 1), 200);
	const total = list.length;
	const pages = Math.max(Math.ceil(total / size), 1);
	const current = Math.min(Math.max(Number(page) || 1, 1), pages);
	return { items: list.slice((current - 1) * size, current * size), total, page: current, pageSize: size, pages };
}

async function allLogins() {
	return run(sb().from("admin_login_logs").select("*").order("at", { ascending: false }).limit(5000));
}
async function allActivities() {
	return run(sb().from("admin_activity_logs").select("*").order("at", { ascending: false }).limit(5000));
}

export const adminLog = {
	async addLogin(entry) {
		const row = await runOne(
			sb()
				.from("admin_login_logs")
				.insert({
					at: entry.at || nowIso(),
					name: entry.name,
					department: entry.department,
					email: entry.email || null,
					success: !!entry.success,
					reason: entry.reason || null,
					ip: entry.ip || null,
					user_agent: entry.userAgent || null,
					browser: entry.browser || null,
					os: entry.os || null,
					device: entry.device || null,
					expires_at: entry.expiresAt || null,
				})
				.select()
				.single()
		);
		return loginFromRow(row);
	},
	async getLogin(id) {
		return loginFromRow(await runMaybe(sb().from("admin_login_logs").select("*").eq("id", id).maybeSingle()));
	},
	async closeLogin(id, { reason = "Déconnexion" } = {}) {
		const l = await this.getLogin(id);
		if (!l || l.logoutAt) return l || null;
		const row = await runOne(
			sb().from("admin_login_logs").update({ logout_at: nowIso(), logout_reason: reason }).eq("id", id).select().single()
		);
		return loginFromRow(row);
	},
	/** Clôture toutes les sessions ouvertes (sauf exceptId). Renvoie le nombre de sessions fermées. */
	async closeAllLogins({ exceptId = null, reason = "Révocation globale" } = {}) {
		let q = sb()
			.from("admin_login_logs")
			.update({ logout_at: nowIso(), logout_reason: reason })
			.is("logout_at", null)
			.eq("success", true);
		if (exceptId) q = q.neq("id", exceptId);
		const rows = await run(q.select("id"));
		return rows.length;
	},
	async listLogins(filters = {}) {
		let list = (await allLogins()).map(loginFromRow).filter((l) => {
			if (!matchPeriod(l.at, filters.from, filters.to)) return false;
			if (filters.person && !norm(l.name).includes(norm(filters.person))) return false;
			if (filters.department && l.department !== filters.department) return false;
			if (filters.result === "success" && !l.success) return false;
			if (filters.result === "failure" && l.success) return false;
			if (filters.q) {
				const hay = norm([l.name, l.department, l.email, l.reason, l.ip, l.browser, l.os, l.device].join(" "));
				if (!hay.includes(norm(filters.q))) return false;
			}
			return true;
		});
		return filters.all ? { items: list, total: list.length } : paginate(list, filters);
	},
	async addActivity(entry) {
		const row = await runOne(
			sb()
				.from("admin_activity_logs")
				.insert({
					at: entry.at || nowIso(),
					login_id: entry.loginId || null,
					name: entry.name,
					department: entry.department,
					email: entry.email || null,
					action: entry.action,
					module: entry.module,
					target: entry.target || null,
					changes: entry.changes || [],
				})
				.select()
				.single()
		);
		return activityFromRow(row);
	},
	async listActivities(filters = {}) {
		const list = (await allActivities()).map(activityFromRow).filter((a) => {
			if (!matchPeriod(a.at, filters.from, filters.to)) return false;
			if (filters.person && !norm(a.name).includes(norm(filters.person))) return false;
			if (filters.department && a.department !== filters.department) return false;
			if (filters.module && a.module !== filters.module) return false;
			if (filters.action && a.action !== filters.action) return false;
			if (filters.q) {
				const changes = (a.changes || []).map((c) => `${c.field} ${c.from} ${c.to}`).join(" ");
				const hay = norm([a.name, a.department, a.action, a.module, a.target, changes].join(" "));
				if (!hay.includes(norm(filters.q))) return false;
			}
			return true;
		});
		return filters.all ? { items: list, total: list.length } : paginate(list, filters);
	},
	/** Purge les connexions antérieures à `before` (centre de nettoyage). */
	async purgeLogins(before) {
		const rows = await run(sb().from("admin_login_logs").delete().lt("at", before).select("id"));
		return rows.length;
	},
	async facets() {
		const [logins, activities] = await Promise.all([allLogins(), allActivities()]);
		const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
		return {
			names: uniq([...logins.map((l) => l.name), ...activities.map((a) => a.name)]),
			departments: uniq([...logins.map((l) => l.department), ...activities.map((a) => a.department)]),
			modules: uniq(activities.map((a) => a.module)),
			actions: uniq(activities.map((a) => a.action)),
		};
	},
};
