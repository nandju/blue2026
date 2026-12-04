import "server-only";
import { sb } from "./client";
import { run, runMaybe, runOne, nowIso } from "./helpers";
import { NotFoundError } from "../errors";

// MR BLUE : chat_users + chat_messages. Sortie identique au pilote local.

const genId = () => `user_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const userFromRow = (r) =>
	r && {
		id: r.id,
		sessionId: r.session_id,
		lastName: r.last_name,
		firstName: r.first_name,
		age: r.age,
		location: r.location,
		job: r.job,
		isMember: r.is_member,
		motivation: r.motivation,
		memberId: r.member_id || null,
		createdAt: r.created_at,
	};

const msgFromRow = (r) =>
	r && {
		id: r.id,
		userMessage: r.user_message,
		aiResponse: r.ai_response,
		createdAt: r.created_at,
	};

export const chat = {
	async listUsers() {
		const rows = await run(sb().from("chat_users").select("*").order("created_at", { ascending: false }));
		return rows.map(userFromRow);
	},
	async getUser(id) {
		return userFromRow(await runMaybe(sb().from("chat_users").select("*").eq("id", id).maybeSingle()));
	},
	async getUserBySession(sessionId) {
		return userFromRow(await runMaybe(sb().from("chat_users").select("*").eq("session_id", sessionId).maybeSingle()));
	},
	async addUser(data) {
		const existing = await this.getUserBySession(data.sessionId);
		if (existing) return existing;
		const row = await runOne(
			sb()
				.from("chat_users")
				.insert({
					id: genId(),
					session_id: data.sessionId,
					last_name: data.lastName ?? null,
					first_name: data.firstName ?? null,
					age: data.age ?? null,
					location: data.location ?? null,
					job: data.job ?? null,
					is_member: !!data.isMember,
					motivation: data.motivation ?? null,
				})
				.select()
				.single()
		);
		return userFromRow(row);
	},
	async listMessages(chatUserId) {
		const rows = await run(
			sb().from("chat_messages").select("id,user_message,ai_response,created_at").eq("chat_user_id", chatUserId).order("created_at")
		);
		return rows.map(msgFromRow);
	},
	async addMessage(chatUserId, userMessage, aiResponse) {
		const user = await this.getUser(chatUserId);
		if (!user) throw new NotFoundError("Utilisateur MR BLUE introuvable");
		const row = await runOne(
			sb()
				.from("chat_messages")
				.insert({ chat_user_id: chatUserId, user_message: userMessage, ai_response: aiResponse })
				.select()
				.single()
		);
		return msgFromRow(row);
	},
	async removeUser(id) {
		const user = await this.getUser(id);
		if (!user) throw new NotFoundError("Utilisateur MR BLUE introuvable");
		// chat_messages supprimés en cascade ; members.chat_user_id mis à null par on delete set null.
		await run(sb().from("chat_users").delete().eq("id", id));
		return user;
	},
	async stats() {
		const users = await run(sb().from("chat_users").select("id,location,created_at"));
		const { count: totalMessages } = await sb().from("chat_messages").select("id", { count: "exact", head: true });
		const today = new Date().toDateString();
		const newToday = users.filter((u) => new Date(u.created_at).toDateString() === today).length;
		const counts = {};
		users.forEach((u) => {
			if (u.location) {
				const key = u.location.toLowerCase().trim();
				counts[key] = (counts[key] || 0) + 1;
			}
		});
		const topLocations = Object.entries(counts)
			.sort((a, b) => b[1] - a[1])
			.slice(0, 5)
			.map(([loc, count]) => ({ loc, count }));
		return { totalUsers: users.length, totalMessages: totalMessages || 0, newToday, topLocations };
	},
};
