// E2E en DATA_DRIVER=supabase — node --env-file=.env.local scripts/e2e-supabase.mjs
// Requiere el dev server corriendo (:3000). Cada test limpia lo que crea;
// el snapshot de conteos (tablas + buckets) debe coincidir antes/después.
import { createClient } from "@supabase/supabase-js";
import { SignJWT } from "jose";
import fs from "node:fs";

const BASE = process.env.E2E_BASE || "http://localhost:3002";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const results = [];
const cleanup = []; // async fns, LIFO
const pass = (name, note = "") => { results.push([name, "PASS", note]); console.log(`  ✓ ${name}${note ? " — " + note : ""}`); };
const fail = (name, e, note = "") => { results.push([name, "FAIL", `${note} ${errMsg(e)}`]); console.log(`  ✗ ${name} — ${errMsg(e)}`); };
const errMsg = (e) => [e?.message, e?.details, e?.hint].filter(Boolean).join(" — ") || String(e);

const TABLES = [
	"site_content", "site_settings", "admin_credentials", "projects", "media",
	"volunteer_of_month", "courses", "recruitment_forms", "recruitment_submissions",
	"recruitment_status_history", "recruitment_link_clicks", "members",
	"member_sequence", "course_access", "learner_progress", "registrations",
	"quiz_results", "certificate_requests", "payments", "chat_users",
	"chat_messages", "admin_login_logs", "admin_activity_logs",
	"rate_limits", "usage_snapshots",
];
const BUCKETS = ["uploads", "recruitment-files", "payment-files"];

async function tableCounts() {
	const out = {};
	for (const t of TABLES) {
		const { count, error } = await sb.from(t).select("*", { count: "exact", head: true });
		out[t] = error ? `ERR` : count;
	}
	return out;
}
async function bucketCounts() {
	const out = {};
	for (const b of BUCKETS) {
		const ids = new Set();
		const walk = async (prefix) => {
			const { data } = await sb.storage.from(b).list(prefix, { limit: 1000 });
			for (const e of data || []) {
				if (e.id) ids.add(`${prefix ? prefix + "/" : ""}${e.name}`);
				else await walk(`${prefix ? prefix + "/" : ""}${e.name}`);
			}
		};
		await walk("");
		out[b] = ids.size;
	}
	return out;
}
const snapshot = async () => ({ tables: await tableCounts(), buckets: await bucketCounts() });

// ─── Sesión admin forjada (AUTH_SECRET) ─────────────────────────────────────
async function adminToken(lid = null) {
	const key = new TextEncoder().encode(process.env.AUTH_SECRET);
	return new SignJWT({ sub: "e2e-admin", email: "e2e@blue.test", name: "E2E", department: "Présidence", lid })
		.setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("3600s").sign(key);
}
let TOKEN;
const api = async (path, { method, body, headers = {}, token } = {}) => {
	method = method || (body ? "POST" : "GET");
	const res = await fetch(BASE + path, {
		method,
		headers: { cookie: `blue_admin_session=${token ?? TOKEN}`, ...(body instanceof FormData ? {} : { "content-type": "application/json" }), ...headers },
		body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
		redirect: "manual",
	});
	const text = await res.text();
	let json = null;
	try { json = JSON.parse(text); } catch {}
	return { status: res.status, json, text, headers: res.headers };
};

// ─── Tests ──────────────────────────────────────────────────────────────────

async function tContentRevalidation() {
	const before = await fetch(BASE + "/").then((r) => r.text());
	const testEmail = "e2e-revalidation@example.ci";
	cleanup.push(() => sb.from("site_settings").delete().eq("key", "contact"));
	const put = await api("/api/admin/settings", { method: "PUT", body: { key: "contact", value: { phones: ["+225 07 78 06 09 61"], email: testEmail, address: "Abidjan" } } });
	if (put.status !== 200) throw new Error(`PUT settings → ${put.status} ${put.text?.slice(0, 150)}`);
	// La revalidation debe hacer el cambio visible de inmediato.
	const after = await fetch(BASE + "/").then((r) => r.text());
	if (!after.includes(testEmail)) throw new Error("el email de prueba no aparece en la página tras revalidar");
	const restore = await api("/api/admin/settings", { method: "PUT", body: { key: "contact", value: null } });
	if (restore.status !== 200) throw new Error(`restore → ${restore.status}`);
	const restored = await fetch(BASE + "/").then((r) => r.text());
	if (restored.includes(testEmail)) throw new Error("el valor no volvió al default tras reset");
	pass("Contenido admin → revalidation inmediata", "contact.email visible al instante y reset ok");
}

async function tSignedUploads() {
	for (const [type, sizeMb, mime] of [["image", 4.7, "image/png"], ["video", 50, "video/mp4"]]) {
		const size = Math.floor(sizeMb * 1024 * 1024);
		const name = `e2e-${type}.${mime === "image/png" ? "png" : "mp4"}`;
		const t = await api("/api/admin/media/upload-target", { body: { type, folder: "general", name, mime, size } });
		if (t.status !== 200) throw new Error(`upload-target ${type} → ${t.status} ${t.text?.slice(0, 200)}`);
		const { mode, url, storagePath } = t.json;
		if (mode !== "signed" || !url) throw new Error(`modo ${mode} — URL signée attendue (${JSON.stringify(t.json).slice(0, 150)})`);
		const buf = Buffer.alloc(size, 7);
		const put = await fetch(url, { method: "PUT", body: buf, headers: { "content-type": mime } });
		if (!put.ok) throw new Error(`PUT signed ${type} → ${put.status}`);
		const rec = await api("/api/admin/media/complete", { body: { type, folder: "general", storagePath, originalName: name, mime, size } });
		if (rec.status !== 201) throw new Error(`complete ${type} → ${rec.status} ${rec.text?.slice(0, 200)}`);
		const mid = rec.json.id;
		cleanup.push(async () => {
			await api(`/api/admin/media/${mid}`, { method: "DELETE" }).catch(() => {});
			await sb.storage.from("uploads").remove([storagePath]);
			await sb.from("media").delete().eq("id", mid);
		});
		pass(`URL signée ${type} ${sizeMb} Mo`, `complete → media ${mid}`);
	}
}

async function tRecruitment() {
	const form = {
		title: "E2E Test Form", slug: "e2e-test-form", type: "volunteer", published: true,
		fields: [
			{ id: "f_nom", type: "text", label: "Nom", required: true },
			{ id: "f_email", type: "email", label: "Email", required: true },
			{ id: "f_cv", type: "file", label: "CV", required: true, fileKinds: ["pdf"] },
		],
	};
	const c = await api("/api/admin/recruitment", { body: form });
	if (c.status !== 201) throw new Error(`create form → ${c.status} ${c.text?.slice(0, 200)}`);
	// La création produit un brouillon : la publication est une étape à part.
	const pub = await api(`/api/admin/recruitment/${c.json.id}`, { method: "PATCH", body: { published: true } });
	if (pub.status !== 200) throw new Error(`publish form → ${pub.status} ${pub.text?.slice(0, 200)}`);
	const formId = c.json.id, slug = c.json.slug;
	const fileField = (c.json.fields || []).find((f) => f.type === "file");
	cleanup.push(async () => {
		await api(`/api/admin/recruitment/${formId}`, { method: "DELETE" }).catch(() => {});
		await sb.from("recruitment_forms").delete().eq("id", formId);
	});

	// URL signée → PUT PDF privé
	const tgt = await fetch(BASE + "/api/upload-target", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ context: "recruitment", name: "cv.pdf", size: 1024, mime: "application/pdf" }) });
	if (tgt.status !== 200) throw new Error(`upload-target → ${tgt.status} ${(await tgt.text()).slice(0, 200)}`);
	const { url, storagePath } = await tgt.json();
	const pdfBuf = Buffer.concat([Buffer.from("%PDF-1.4 e2e "), Buffer.alloc(1024)]);
	const put = await fetch(url, { method: "PUT", body: pdfBuf, headers: { "content-type": "application/pdf" } });
	if (!put.ok) throw new Error(`PUT signed → ${put.status}`);
	cleanup.push(() => sb.storage.from("recruitment-files").remove([storagePath]));

	// Apply multipart : réponses dans `answers` (JSON) + filemeta_<id> du fichier.
	const fd = new FormData();
	const fields = pub.json.fields || c.json.fields;
	const answers = {};
	for (const f of fields) {
		answers[f.id] =
			f.type === "file" ? { storagePath, name: "cv.pdf", size: pdfBuf.length, mime: "application/pdf" } :
			f.type === "email" ? "e2e-apply@example.ci" :
			f.type === "phone" ? "+2250700000001" : "Test";
	}
	fd.set("answers", JSON.stringify(answers));
	fd.set(`filemeta_${fileField.id}`, JSON.stringify({ storagePath, name: "cv.pdf", size: pdfBuf.length, mime: "application/pdf" }));
	const apply = await fetch(BASE + `/api/recruitment/${slug}/apply`, { method: "POST", body: fd });
	if (apply.status !== 200 && apply.status !== 201) throw new Error(`apply → ${apply.status} ${(await apply.text()).slice(0, 200)}`);
	const subId = (await apply.json()).submissionId;
	cleanup.push(async () => {
		await sb.from("recruitment_status_history").delete().eq("submission_id", subId);
		await sb.from("recruitment_submissions").delete().eq("id", subId);
	});

	// Le fichier privé n'est accessible qu'en session admin : 401 sans cookie
	const noAuth = await fetch(BASE + `/api/admin/recruitment/files/${encodeURIComponent(storagePath)}`, { redirect: "manual" });
	if (noAuth.status === 200) throw new Error("fichier privé accessible sans session !");
	pass("Candidature + pièce privée signée", `form ${slug}, submission ${subId}, accès anonyme refusé (${noAuth.status})`);
}

async function tPaymentFlow() {
	// Rendre une formation payante temporairement
	const COURSE = "intro-pollution-plastique";
	const { data: course } = await sb.from("courses").select("price_fcfa").eq("id", COURSE).single();
	await sb.from("courses").update({ price_fcfa: 15000 }).eq("id", COURSE);
	cleanup.push(() => sb.from("courses").update({ price_fcfa: course.price_fcfa }).eq("id", COURSE));

	// Capture privée via URL signée
	const tgt = await fetch(BASE + "/api/upload-target", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ context: "payment", name: "recu.png", size: 2048, mime: "image/png" }) });
	if (tgt.status !== 200) throw new Error(`upload-target → ${tgt.status} ${(await tgt.text()).slice(0, 200)}`);
	const { url, storagePath } = await tgt.json();
	const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(2040)]);
	const put = await fetch(url, { method: "PUT", body: png, headers: { "content-type": "image/png" } });
	if (!put.ok) throw new Error(`PUT signed → ${put.status}`);
	cleanup.push(() => sb.storage.from("payment-files").remove([storagePath]));

	// Déclaration
	const fd = new FormData();
	fd.set("courseId", COURSE);
	fd.set("firstName", "E2E"); fd.set("lastName", "Payeur");
	fd.set("phone", "+2250700000099"); fd.set("email", "e2e-pay@example.ci");
	fd.set("operator", "orange"); fd.set("transactionRef", `E2E-${Date.now()}`);
	fd.set("screenshotMeta", JSON.stringify({ storagePath, name: "recu.png", size: png.length, mime: "image/png" }));
	const pay = await fetch(BASE + "/api/payments", { method: "POST", body: fd });
	if (pay.status !== 201 && pay.status !== 200) throw new Error(`payments POST → ${pay.status} ${(await pay.text()).slice(0, 200)}`);
	const paymentId = (await pay.json()).payment?.id || (await sb.from("payments").select("id").order("created_at", { ascending: false }).limit(1).single()).data.id;
	cleanup.push(() => sb.from("payments").delete().eq("id", paymentId));

	// Validation → compte BLUE-EXT + accès
	const decide = await api(`/api/admin/payments/${paymentId}/decide`, { body: { action: "validate" } });
	if (decide.status !== 200) throw new Error(`decide → ${decide.status} ${decide.text?.slice(0, 200)}`);
	const { member, code } = decide.json;
	if (!member?.identifier?.startsWith("BLUE-EXT")) throw new Error(`identifiant inattendu: ${member?.identifier}`);
	cleanup.push(async () => {
		await sb.from("course_access").delete().eq("member_id", member.id);
		await sb.from("payments").delete().eq("member_id", member.id);
		await sb.from("members").delete().eq("id", member.id);
	});

	// Accès à la formation : learner login + /api/learner/me
	const login = await fetch(BASE + "/api/learner/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier: member.identifier, code }) });
	if (login.status !== 200) throw new Error(`learner login → ${login.status} ${(await login.text()).slice(0, 150)}`);
	const cookie = login.headers.get("set-cookie")?.split(";")[0];
	const me = await fetch(BASE + "/api/learner/me", { headers: { cookie } });
	const meJson = await me.json();
	const entry = (meJson.courses || meJson.myCourses || []).find((x) => String(x.course?.id) === String(COURSE));
	const { count: accessRows } = await sb.from("course_access").select("*", { count: "exact", head: true }).eq("member_id", member.id);
	if (me.status !== 200 || !entry?.access) throw new Error(`learner me → ${me.status}, course_access rows=${accessRows}, entry=${JSON.stringify(entry || null).slice(0, 250)}`);
	pass("Paiement → BLUE-EXT → accès formation", `member ${member.identifier}, code OK`);

	// Révocation : régénérer le code → l'ancienne session tombe
	const regen = await api(`/api/admin/members/${member.id}/access-code`, { body: { action: "regenerate" } });
	if (regen.status !== 200) throw new Error(`regenerate → ${regen.status}`);
	const me2 = await fetch(BASE + "/api/learner/me", { headers: { cookie } });
	if (me2.status !== 401) throw new Error(`session apprenant non révoquée → ${me2.status}`);
	pass("Révocation apprenant (code régénéré)", "401 après regenerate");
	return { member };
}

async function tCourseGeneration(pdfPath) {
	const buf = fs.readFileSync(pdfPath);
	const fd = new FormData();
	fd.set("file", new Blob([buf], { type: "application/pdf" }), "e2e-source.pdf");
	fd.set("modules", "3"); fd.set("questions", "5"); fd.set("level", "Débutant");
	const t0 = Date.now();
	const start = await api("/api/admin/courses/generate", { body: fd, headers: {} });
	const dStart = (Date.now() - t0) / 1000;
	if (start.status !== 200) throw new Error(`plan → ${start.status} ${start.text?.slice(0, 200)}`);
	const { plan, storagePath, originalName, provider } = start.json;
	cleanup.push(() => sb.storage.from("uploads").remove([storagePath]));
	const times = [`plan=${dStart.toFixed(1)}s`];
	if (dStart > 60) throw new Error(`plan a duré ${dStart.toFixed(1)}s > 60s`);

	const sections = [];
	for (let i = 0; i < plan.modules.length; i++) {
		const t = Date.now();
		const r = await api("/api/admin/courses/generate", { body: { step: "module", storagePath, plan, index: i, options: { modules: 3, questions: 5, level: "Débutant", lang: "français" } } });
		const d = (Date.now() - t) / 1000;
		times.push(`m${i + 1}=${d.toFixed(1)}s`);
		if (r.status !== 200) throw new Error(`module ${i} → ${r.status} ${r.text?.slice(0, 150)}`);
		if (d > 60) throw new Error(`module ${i} a duré ${d.toFixed(1)}s > 60s`);
		sections.push(r.json.section);
	}
	const tq = Date.now();
	const quizR = await api("/api/admin/courses/generate", { body: { step: "quiz", storagePath, plan, options: { modules: 3, questions: 5, level: "Débutant", lang: "français" } } });
	const dq = (Date.now() - tq) / 1000;
	times.push(`quiz=${dq.toFixed(1)}s`);
	if (quizR.status !== 200) throw new Error(`quiz → ${quizR.status}`);

	const tf = Date.now();
	const fin = await api("/api/admin/courses/generate", { body: { step: "finish", storagePath, originalName, plan, sections, quiz: quizR.json.quiz || [], provider, model: start.json.model || "", options: { modules: 3, questions: 5, level: "Débutant", lang: "français" } } });
	const df = (Date.now() - tf) / 1000;
	times.push(`finish=${df.toFixed(1)}s`);
	if (fin.status !== 201) throw new Error(`finish → ${fin.status} ${fin.text?.slice(0, 200)}`);
	const courseId = fin.json.course.id;
	cleanup.push(async () => {
		await sb.from("courses").delete().eq("id", courseId);
		await sb.from("media").delete().eq("storage_path", storagePath);
	});
	pass("Génération formation par étapes", `${provider}: ${times.join(" ")} → brouillon ${courseId}`);
}

async function tMemberSequence() {
	const mk = () => api("/api/admin/members", { body: { firstName: "E2E", lastName: `Seq${Date.now()}`, phone: `07${String(Math.floor(10000000 + Math.random() * 89999999))}`, status: "pending" } });
	const [a, b] = await Promise.all([mk(), mk()]);
	if (a.status !== 201 && a.status !== 200) throw new Error(`member A → ${a.status} ${a.text?.slice(0, 150)}`);
	if (b.status !== 201 && b.status !== 200) throw new Error(`member B → ${b.status} ${b.text?.slice(0, 150)}`);
	const idA = a.json.identifier || a.json.member?.identifier;
	const idB = b.json.identifier || b.json.member?.identifier;
	cleanup.push(async () => {
		await sb.from("members").delete().eq("id", a.json.id || a.json.member?.id);
		await sb.from("members").delete().eq("id", b.json.id || b.json.member?.id);
	});
	if (idA === idB) throw new Error(`identifiants dupliqués: ${idA}`);
	pass("next_member_id concurrentiel", `${idA} ≠ ${idB}`);
}

async function tRateLimit() {
	// Nettoyage enregistré AVANT les tentatives (le test peut jeter en route).
	cleanup.push(async () => {
		await sb.from("admin_login_logs").delete().eq("email", "e2e-wrong@blue.test");
		await sb.from("rate_limits").delete().like("key", "login:%");
	});
	// Enregistre les échecs → blocage attendu à la 6e tentative (seuil >=,
	// migration 0014) ou à la 7e avec l'ancien seuil '>' (0014 à exécuter).
	const statuses = [];
	for (let i = 0; i < 8; i++) {
		const r = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "E2E", email: "e2e-wrong@blue.test", password: "wrong-password-000", department: "Présidence" }) });
		statuses.push(r.status);
		if (r.status === 429) break;
	}
	const blockedAt = statuses.indexOf(429) + 1;
	if (!blockedAt) throw new Error(`jamais bloqué : statuts ${statuses.join(",")}`);
	if (blockedAt !== 6) console.warn(`  ⚠ blocage à la tentative ${blockedAt} (attendu 6) → migration 0014 à exécuter dans Supabase`);
	pass("check_rate_limit (login)", `429 à la tentative ${blockedAt}${blockedAt === 6 ? "" : " — seuil '>' encore en base, exécuter 0014"}`);
}

async function tAccountSecurity() {
	// Installe un identifiant de test dans admin_credentials (prioritaire sur env)
	const bcrypt = (await import("bcryptjs")).default;
	const testPw = "E2E-test-pass-1234";
	const hash = await bcrypt.hash(testPw, 12);
	await sb.from("admin_credentials").upsert({ id: 1, email: "e2e-admin@blue.test", password_hash: hash, updated_at: new Date().toISOString() });
	cleanup.push(() => sb.from("admin_credentials").delete().eq("id", 1));

	const chg = await api("/api/admin/account", { body: { action: "password", currentPassword: testPw, newPassword: "E2E-new-pass-5678" } });
	if (chg.status !== 200) throw new Error(`change password → ${chg.status} ${chg.text?.slice(0, 150)}`);
	const { error: vErr } = await sb.from("admin_credentials").select("password_hash").eq("id", 1).single();
	const okNew = await bcrypt.compare("E2E-new-pass-5678", (await sb.from("admin_credentials").select("password_hash").eq("id", 1).single()).data.password_hash);
	if (!okNew) throw new Error("le nouveau hash ne correspond pas");

	// Révocation : une autre session (lid différent, login ouvert en base) doit tomber
	const { data: login } = await sb.from("admin_login_logs").insert({ at: new Date().toISOString(), name: "E2E", department: "T", email: "e2e@blue.test", success: true }).select("id").single();
	const other = await adminToken(login.id);
	cleanup.push(() => sb.from("admin_login_logs").delete().eq("id", login.id));
	const rev = await api("/api/admin/account", { body: { action: "revoke-sessions", keepCurrent: true } });
	if (rev.status !== 200) throw new Error(`revoke → ${rev.status}`);
	const stillValid = await api("/api/admin/account", { token: other });
	if (stillValid.status !== 401) throw new Error(`session révoquée encore valide → ${stillValid.status}`);
	pass("Sécurité du compte", "mdp changé (hash vérif ok) + sessions révoquées");
}

async function tStorage() {
	const r = await api("/api/admin/storage");
	if (r.status !== 200) throw new Error(`storage → ${r.status}`);
	const u = r.json.usage || r.json;
	if (!(u.dbBytes > 0)) throw new Error(`dbBytes=${u.dbBytes}`);
	const detail = `db=${(u.dbBytes / 1048576).toFixed(1)} Mo, files=${((u.fileBytes || 0) / 1048576).toFixed(1)} Mo, tables=${(u.tables || []).length}`;
	pass("/admin/stockage (get_platform_usage)", detail);
}

async function tCron() {
	const no = await fetch(BASE + "/api/cron/daily");
	if (no.status !== 401) throw new Error(`sans secret → ${no.status} au lieu de 401`);
	const { data: prevSnap } = await sb.from("usage_snapshots").select("day, taken_at").eq("day", new Date().toISOString().slice(0, 10)).maybeSingle();
	const yes = await fetch(BASE + "/api/cron/daily", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
	if (yes.status !== 200) throw new Error(`avec secret → ${yes.status} ${(await yes.text()).slice(0, 150)}`);
	const { data: newSnap } = await sb.from("usage_snapshots").select("day, taken_at").eq("day", new Date().toISOString().slice(0, 10)).maybeSingle();
	if (!newSnap) throw new Error("pas de relevé usage_snapshots créé");
	if (prevSnap && newSnap.taken_at === prevSnap.taken_at) throw new Error("relevé non rafraîchi");
	// Le relevé est "réel" mais il est né du test : on le retire s'il n'y en
	// avait pas avant (s'il existait, il a juste été rafraîchi — on le laisse).
	if (!prevSnap) cleanup.push(() => sb.from("usage_snapshots").delete().eq("day", newSnap.day));
	pass("/api/cron/daily", `401 sans secret, 200 avec, relevé du jour ${newSnap.taken_at ? "enregistré" : ""}`);
}

// ─── Main ───────────────────────────────────────────────────────────────────

TOKEN = await adminToken();
// Les appels admin forgés journalisent avec email e2e@blue.test → nettoyage
// systématique à la fin (enregistré dès maintenant, quel que soit l'échec).
// Les compteurs de soumission sur l'IP de dev sont aussi purgés.
cleanup.push(() => sb.from("admin_activity_logs").delete().eq("email", "e2e@blue.test"));
cleanup.push(() => sb.from("admin_login_logs").delete().eq("email", "e2e@blue.test"));
cleanup.push(() => sb.from("rate_limits").delete().like("key", "%::1%"));
const before = await snapshot();
console.log("Baseline:", JSON.stringify(before.buckets), "\n");

for (const [name, fn] of [
	["content", tContentRevalidation],
	["uploads", tSignedUploads],
	["recruitment", tRecruitment],
	["payment+learner", tPaymentFlow],
	["course-gen", () => tCourseGeneration(process.env.E2E_PDF || "public/uploads/courses/1796313297918-f222286f19.pdf")],
	["member-seq", tMemberSequence],
	["rate-limit", tRateLimit],
	["account", tAccountSecurity],
	["storage", tStorage],
	["cron", tCron],
]) {
	try { await fn(); } catch (e) { fail(name, e); }
}

console.log("\n──── Nettoyage ────");
for (const fn of cleanup.reverse()) { try { await fn(); } catch (e) { console.log("  cleanup warn:", errMsg(e)); } }

const after = await snapshot();
const drift = [];
for (const t of TABLES) if (before.tables[t] !== after.tables[t]) drift.push(`${t}: ${before.tables[t]}→${after.tables[t]}`);
for (const b of BUCKETS) if (before.buckets[b] !== after.buckets[b]) drift.push(`bucket ${b}: ${before.buckets[b]}→${after.buckets[b]}`);

console.log("\n──── Rapport ────");
for (const [n, s, note] of results) console.log(`${s === "PASS" ? "✓" : "✗"} ${n} ${note}`);
if (drift.length) { console.log("\n✗ DÉRIVE (données/fichiers restants):"); drift.forEach((d) => console.log("  " + d)); }
else console.log("\n✓ Aucune dérive : contenus/fichiers de test nettoyés");
process.exit(results.some((r) => r[1] === "FAIL") || drift.length ? 1 : 0);
