import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR, UPLOADS_DIR } from "./store";

const BUCKET_DIRS = {
	uploads: UPLOADS_DIR,
	"recruitment-files": path.join(DATA_DIR, "recruitment-files"),
	"payment-files": path.join(DATA_DIR, "payment-files"),
};

// Espace occupé en mode local : les « tables » sont les fichiers data/*.json
// et le « bucket » est public/uploads/. Permet de tester /admin/stockage
// sans Supabase.

async function dirBytes(dir) {
	try {
		const entries = await fs.readdir(dir, { withFileTypes: true });
		let total = 0;
		for (const e of entries) {
			const p = path.join(dir, e.name);
			if (e.isDirectory()) total += await dirBytes(p);
			else total += (await fs.stat(p)).size;
		}
		return total;
	} catch {
		return 0;
	}
}

async function fileSizes(dir) {
	try {
		const entries = await fs.readdir(dir);
		const out = [];
		for (const f of entries) {
			if (f.endsWith(".json")) {
				const st = await fs.stat(path.join(dir, f)).catch(() => null);
				if (st?.isFile()) out.push({ name: f.slice(0, -5), bytes: st.size });
			}
		}
		return out;
	} catch {
		return [];
	}
}

export const storageAdmin = {
	async usage() {
		const tables = await fileSizes(DATA_DIR);
		const dbBytes = tables.reduce((s, t) => s + t.bytes, 0);
		const fileBytes = await dirBytes(UPLOADS_DIR) + (await dirBytes(path.join(DATA_DIR, "recruitment-files"))) + (await dirBytes(path.join(DATA_DIR, "payment-files")));
		return {
			at: new Date().toISOString(),
			dbBytes,
			fileBytes,
			tables: tables.map((t) => ({ name: t.name, bytes: t.bytes, rows: null })),
			buckets: [
				{ name: "uploads", files: null, bytes: await dirBytes(UPLOADS_DIR) },
				{ name: "recruitment-files", files: null, bytes: await dirBytes(path.join(DATA_DIR, "recruitment-files")) },
				{ name: "payment-files", files: null, bytes: await dirBytes(path.join(DATA_DIR, "payment-files")) },
			],
		};
	},
	async snapshot() {
		return null; // pas d'historique en mode local
	},
	async listSnapshots() {
		return [];
	},

	// ─── Nettoyage : liste et suppression des objets d'un « bucket » ─────
	// Buckets locaux : uploads → public/uploads, les deux autres → data/*.
	async listFiles(bucket) {
		const root = BUCKET_DIRS[bucket];
		if (!root) return [];
		const out = [];
		const walk = async (dir, prefix) => {
			let entries;
			try {
				entries = await fs.readdir(dir, { withFileTypes: true });
			} catch {
				return;
			}
			for (const e of entries) {
				const p = path.join(dir, e.name);
				if (e.isDirectory()) await walk(p, `${prefix}${e.name}/`);
				else {
					const st = await fs.stat(p).catch(() => null);
					if (st?.isFile()) out.push({ name: `${prefix}${e.name}`, bytes: st.size, updatedAt: st.mtime.toISOString() });
				}
			}
		};
		await walk(root, "");
		return out;
	},
	async removeFiles(bucket, names) {
		const root = BUCKET_DIRS[bucket];
		if (!root) return 0;
		let removed = 0;
		for (const n of names || []) {
			const clean = String(n).replace(/\\/g, "/");
			const abs = path.resolve(root, clean);
			if (!abs.startsWith(root + path.sep) && abs !== path.join(root, clean)) continue;
			if (clean.includes("..")) continue;
			try {
				await fs.unlink(abs);
				removed++;
			} catch {}
		}
		return removed;
	},
};
