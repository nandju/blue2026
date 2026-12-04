import "server-only";
import crypto from "node:crypto";
import { sb, BUCKETS } from "./client";
import { run, runMaybe, runOne, nowIso, byCols, byFromCols } from "./helpers";
import { BadRequestError } from "../errors";

// Médiathèque : table media + bucket PUBLIC "uploads". Le champ `url`
// conserve le format "/uploads/<chemin>" : la route app/uploads/[...path]
// redirige vers l'URL publique Supabase — aucun contenu à réécrire.

const MEDIA_COLS =
	"id,type,folder,url,storage_path,original_name,mime,size,width,height,alt,created_at,uploaded_by_name,uploaded_by_department";

const fromRow = (r) =>
	r && {
		id: r.id,
		type: r.type,
		folder: r.folder,
		url: r.url,
		storagePath: r.storage_path,
		originalName: r.original_name,
		mime: r.mime,
		size: Number(r.size),
		width: r.width,
		height: r.height,
		alt: r.alt,
		createdAt: r.created_at,
		uploadedBy: byFromCols(r, "uploaded"),
	};

const validPath = (p) => {
	const clean = String(p || "").replace(/\\/g, "/");
	return clean && !clean.includes("\0") && !clean.split("/").some((x) => x === ".." || x === "") ? clean : null;
};

const publicUrl = (storagePath) => sb().storage.from(BUCKETS.uploads).getPublicUrl(storagePath).data.publicUrl;

export const media = {
	async list({ type, folder, q, url } = {}) {
		let query = sb().from("media").select(MEDIA_COLS).order("created_at", { ascending: false });
		if (type) query = query.eq("type", type);
		if (folder) query = query.eq("folder", folder);
		if (url) query = query.eq("url", url);
		const rows = await run(query);
		let list = rows.map(fromRow);
		if (q) {
			const needle = q.toLowerCase();
			list = list.filter((m) => `${m.originalName} ${m.alt || ""} ${m.url}`.toLowerCase().includes(needle));
		}
		return list;
	},
	async get(id) {
		return fromRow(await runMaybe(sb().from("media").select(MEDIA_COLS).eq("id", id).maybeSingle()));
	},
	async getByUrl(url) {
		return fromRow(await runMaybe(sb().from("media").select(MEDIA_COLS).eq("url", url).maybeSingle()));
	},
	async create(record, by = null) {
		const row = await runOne(
			sb()
				.from("media")
				.insert({
					type: record.type,
					folder: record.folder || "general",
					url: record.url,
					storage_path: record.storagePath,
					original_name: record.originalName,
					mime: record.mime,
					size: record.size,
					width: record.width ?? null,
					height: record.height ?? null,
					alt: record.alt || "",
					...byCols("uploaded", by),
				})
				.select(MEDIA_COLS)
				.single()
		);
		return fromRow(row);
	},
	async remove(id) {
		const existing = await this.get(id);
		if (!existing) return null;
		await run(sb().from("media").delete().eq("id", id));
		return existing;
	},

	/** Enregistre un fichier dans le bucket uploads ; renvoie storagePath + url /uploads/. */
	async saveFile({ folder, ext, buffer }) {
		const name = `${Date.now()}-${crypto.randomBytes(5).toString("hex")}.${ext}`;
		const storagePath = validPath(`${folder}/${name}`);
		if (!storagePath) throw new BadRequestError("Dossier de destination invalide");
		const { error } = await sb().storage.from(BUCKETS.uploads).upload(storagePath, buffer, { upsert: false });
		if (error) throw new Error(error.message);
		return { storagePath, url: `/uploads/${storagePath}` };
	},
	async deleteFile(storagePath) {
		const clean = validPath(storagePath);
		if (clean) await sb().storage.from(BUCKETS.uploads).remove([clean]).catch(() => {});
	},
	/** Réécrit un objet au même chemin (optimisation d'images en place). */
	async overwriteFile(storagePath, buffer) {
		const clean = validPath(storagePath);
		if (!clean) throw new BadRequestError("Chemin invalide");
		const { error } = await sb().storage.from(BUCKETS.uploads).upload(clean, buffer, { upsert: true });
		if (error) throw new Error(error.message);
	},

	/**
	 * Ouvre un fichier du bucket uploads. Renvoie le même format que le
	 * pilote local : { stream, size, start, end, partial, ext }.
	 */
	async openFile(relPath, range) {
		const clean = validPath(relPath);
		if (!clean) return null;
		const { data, error } = await sb().storage.from(BUCKETS.uploads).download(clean);
		if (error || !data) return null;
		const buf = Buffer.from(await data.arrayBuffer());
		const size = buf.length;
		let start = 0;
		let end = size - 1;
		let partial = false;
		const m = /^bytes=(\d*)-(\d*)$/.exec(range || "");
		if (m && size > 0) {
			if (m[1] === "" && m[2] !== "") start = Math.max(size - Number(m[2]), 0);
			else {
				start = Number(m[1] || 0);
				if (m[2] !== "") end = Math.min(Number(m[2]), size - 1);
			}
			if (start > end || start >= size) return { size, unsatisfiable: true };
			partial = true;
		}
		const { Readable } = await import("node:stream");
		const stream = Readable.toWeb(Readable.from(buf.subarray(start, end + 1)));
		const ext = clean.split(".").pop().toLowerCase();
		return { stream, size, start, end, partial, ext };
	},

	/** URL publique réelle d'un objet du bucket uploads (redirections). */
	getPublicUrl: publicUrl,

	/** Cherche où une URL de média est utilisée dans les données du site. */
	async findUsages(url) {
		if (!url) return [];
		const usages = [];
		const needle = url;
		const sources = [
			{ table: "site_content", label: "Contenu du site", col: "value" },
			{ table: "site_settings", label: "Réglages / Webmaster", col: "value" },
			{ table: "projects", label: "Projets", col: "*" },
			{ table: "volunteer_of_month", label: "Bénévole du mois", col: "*" },
			{ table: "courses", label: "Formations", col: "*" },
			{ table: "recruitment_forms", label: "Recrutement", col: "*" },
			{ table: "members", label: "Membres", col: "*" },
			{ table: "payments", label: "Paiements", col: "*" },
		];
		for (const s of sources) {
			const rows = await run(sb().from(s.table).select(s.col).limit(5000)).catch(() => []);
			if (JSON.stringify(rows).includes(needle)) usages.push({ source: s.table, label: s.label });
		}
		return usages;
	},

	// ─── Envoi direct vers Storage (contourne la limite de 4,5 Mo) ────────
	/** URL d'envoi signée : le navigateur envoie le fichier directement à Storage. */
	async createUploadTarget({ folder, ext, mime }) {
		const name = `${Date.now()}-${crypto.randomBytes(5).toString("hex")}.${ext}`;
		const storagePath = validPath(`${folder}/${name}`);
		if (!storagePath) throw new BadRequestError("Dossier de destination invalide");
		const { data, error } = await sb().storage.from(BUCKETS.uploads).createSignedUploadUrl(storagePath);
		if (error) throw new Error(error.message);
		return {
			mode: "signed",
			method: "PUT",
			url: data.signedUrl,
			token: data.token,
			storagePath,
			publicUrl: `/uploads/${storagePath}`,
			mime,
		};
	},
	/**
	 * Vérifie que l'objet existe après envoi signé puis ENREGISTRE la fiche
	 * media (même contrat que saveFile + create : la route attend le record).
	 */
	async completeSignedUpload(record) {
		const clean = validPath(record?.storagePath);
		if (!clean) throw new BadRequestError("Chemin invalide");
		const { data, error } = await sb().storage.from(BUCKETS.uploads).list(clean.split("/").slice(0, -1).join("/") || undefined, {
			search: clean.split("/").pop(),
		});
		const file = data?.find((f) => f.name === clean.split("/").pop());
		if (error || !file) throw new BadRequestError("Le fichier n'a pas été reçu par le stockage.");
		return this.create({
			type: record.type,
			folder: record.folder,
			url: `/uploads/${clean}`,
			storagePath: clean,
			originalName: record.originalName,
			mime: record.mime,
			size: file.metadata?.size ?? record.size ?? null,
			width: record.width ?? null,
			height: record.height ?? null,
			alt: record.alt,
		}, record.uploadedBy);
	},
};
