import "server-only";
import seedVolunteers from "../seed/volunteers.json";
import { sb } from "./client";
import { run, runMaybe, runOne, nowIso, byCols, byFromCols } from "./helpers";
import { normalizeVolunteer } from "@/lib/volunteerModel";
import { ConflictError, NotFoundError } from "../errors";

// Bénévoles du mois : table volunteer_of_month (colonnes text_* → texts.*).

const fromRow = (r) =>
	r &&
	normalizeVolunteer({
		id: r.id,
		firstName: r.first_name,
		lastName: r.last_name,
		location: r.location,
		photo: r.photo_url,
		actions: r.actions,
		contribution: r.contribution,
		month: r.month,
		published: r.published,
		notifyEnabled: r.notify_enabled,
		showPopup: r.show_popup,
		showBanner: r.show_banner,
		showPetals: r.show_petals,
		notifyFrom: r.notify_from,
		notifyUntil: r.notify_until,
		popupDelayMs: r.popup_delay_ms,
		frequency: r.frequency,
		notifyVersion: r.notify_version,
		texts: {
			badge: r.text_badge,
			banner: r.text_banner,
			popupButton: r.text_popup_button,
			bannerButton: r.text_banner_button,
		},
		createdAt: r.period || r.created_at,
		updatedAt: r.updated_at,
		updatedBy: byFromCols(r, "updated"),
	});

const toRow = (v) => ({
	first_name: v.firstName ?? "",
	last_name: v.lastName ?? "",
	location: v.location ?? null,
	photo_url: v.photo ?? null,
	actions: v.actions ?? null,
	contribution: v.contribution ?? null,
	month: v.month ?? null,
	published: !!v.published,
	active: !!v.published,
	notify_enabled: !!v.notifyEnabled,
	show_popup: v.showPopup ?? true,
	show_banner: !!v.showBanner,
	show_petals: v.showPetals ?? true,
	notify_from: v.notifyFrom ?? null,
	notify_until: v.notifyUntil ?? null,
	popup_delay_ms: v.popupDelayMs ?? 1800,
	frequency: v.frequency ?? "session",
	notify_version: v.notifyVersion ?? 1,
	text_badge: v.texts?.badge ?? null,
	text_banner: v.texts?.banner ?? null,
	text_popup_button: v.texts?.popupButton ?? null,
	text_banner_button: v.texts?.bannerButton ?? null,
	updated_at: nowIso(),
});

/** Dépublie les autres fiches quand une fiche devient publiée. */
async function unpublishOthers(exceptId) {
	await run(sb().from("volunteer_of_month").update({ published: false, active: false }).neq("id", exceptId).eq("published", true));
}

async function monthTaken(month, exceptId = null) {
	if (!month) return false;
	let q = sb().from("volunteer_of_month").select("id").eq("month", month);
	if (exceptId) q = q.neq("id", exceptId);
	return Boolean((await runMaybe(q.maybeSingle()))?.id);
}

export const volunteers = {
	async getCurrent() {
		const row = await runMaybe(sb().from("volunteer_of_month").select("*").eq("published", true).limit(1).maybeSingle());
		if (row) return fromRow(row);
		// Amorçage : la seed sert quand la table est vide.
		const any = await runMaybe(sb().from("volunteer_of_month").select("id").limit(1).maybeSingle());
		return any ? null : normalizeVolunteer(seedVolunteers[0] || null);
	},
	async list() {
		const rows = await run(sb().from("volunteer_of_month").select("*").order("month", { ascending: false }).order("id", { ascending: false }));
		return rows.map(fromRow);
	},
	async get(id) {
		return fromRow(await runMaybe(sb().from("volunteer_of_month").select("*").eq("id", id).maybeSingle()));
	},
	async create(v, by = null) {
		const rec = normalizeVolunteer(v) || {};
		if (await monthTaken(rec.month)) throw new ConflictError(`Un bénévole existe déjà pour ${rec.month}.`);
		const row = await runOne(
			sb().from("volunteer_of_month").insert({ ...toRow(rec), period: nowIso(), ...byCols("updated", by) }).select().single()
		);
		if (rec.published) await unpublishOthers(row.id);
		return fromRow(row);
	},
	async update(id, patch, by = null) {
		const existing = await runMaybe(sb().from("volunteer_of_month").select("*").eq("id", id).maybeSingle());
		if (!existing) throw new NotFoundError("Bénévole introuvable.");
		const merged = normalizeVolunteer({
			...fromRow(existing),
			...patch,
			texts: patch.texts ? { ...(fromRow(existing).texts || {}), ...patch.texts } : fromRow(existing).texts,
		});
		if (await monthTaken(merged.month, id)) throw new ConflictError(`Un bénévole existe déjà pour ${merged.month}.`);
		const row = await runOne(
			sb().from("volunteer_of_month").update({ ...toRow(merged), ...byCols("updated", by) }).eq("id", id).select().single(),
			"Bénévole introuvable."
		);
		if (merged.published) await unpublishOthers(id);
		return fromRow(row);
	},
	async remove(id) {
		const existing = await this.get(id);
		if (!existing) throw new NotFoundError("Bénévole introuvable.");
		await run(sb().from("volunteer_of_month").delete().eq("id", id));
		return existing;
	},
};
