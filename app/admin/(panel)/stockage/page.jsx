"use client";
import { useEffect, useState } from "react";
import Icon from "@/components/ui/Icon";
import { inputCls, labelCls, cardCls, btnPrimary, btnSecondary, btnGhost } from "@/components/admin/ui";

const fmtBytes = (n) => {
	if (n == null) return "n/c";
	if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} Go`;
	if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} Mo`;
	return `${Math.max(1, Math.round(n / 1024))} Ko`;
};
const pctColor = (p) => (p > 90 ? "#ef4444" : p >= 70 ? "#f59e0b" : "#0DBD9F");

const TABLE_LABELS = {
	site_content: "Contenu du site",
	site_settings: "Réglages du site",
	projects: "Projets",
	media: "Médiathèque (fiches)",
	volunteer_of_month: "Bénévole du mois",
	recruitment_forms: "Formulaires de recrutement",
	recruitment_submissions: "Candidatures",
	recruitment_status_history: "Historique des statuts",
	recruitment_link_clicks: "Cics sur les liens",
	members: "Membres",
	member_sequence: "Séquence des identifiants",
	learner_sessions: "Sessions apprenants",
	course_access: "Accès aux formations",
	payments: "Paiements",
	courses: "Formations",
	registrations: "Inscriptions aux formations",
	quiz_results: "Résultats de quiz",
	certificate_requests: "Demandes de certificats",
	learner_progress: "Progression des apprenants",
	chat_users: "Utilisateurs MR BLUE",
	chat_messages: "Conversations MR BLUE",
	admin_login_logs: "Journal des connexions",
	admin_activity_logs: "Journal des activités",
	admin_credentials: "Identifiants admin",
	rate_limits: "Limiteurs de débit",
	usage_snapshots: "Relevés d'espace",
	users: "Comptes (hérité)",
};
const BUCKET_LABELS = {
	uploads: "Médiathèque (fichiers publics)",
	"recruitment-files": "Pièces jointes des candidatures",
	"payment-files": "Captures de paiement",
};

function Gauge({ title, used, quota, pct, icon }) {
	const color = pctColor(pct);
	return (
		<div className={`${cardCls} p-5`}>
			<div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
				<Icon name={icon} size={16} /> {title}
			</div>
			<div className="mt-3 h-3 rounded-full bg-gray-100 overflow-hidden">
				<div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, pct)}%`, background: color }} />
			</div>
			<p className="mt-2 text-xs text-gray-500">
				<span className="font-bold" style={{ color }}>{pct} %</span> utilisés — {fmtBytes(used)} / {fmtBytes(quota)}
			</p>
		</div>
	);
}

function HistoryChart({ snapshots }) {
	if (!snapshots?.length) return <p className="text-xs text-gray-400">Aucun relevé pour l'instant — le premier est enregistré par le cron quotidien ou le bouton « Actualiser ».</p>;
	const pts = [...snapshots].sort((a, b) => a.day.localeCompare(b.day));
	const max = Math.max(...pts.map((s) => s.dbBytes + s.fileBytes), 1);
	// Estimation : régression linéaire simple sur les totaux.
	let saturation = null;
	if (pts.length >= 2) {
		const xs = pts.map((_, i) => i);
		const ys = pts.map((s) => s.dbBytes + s.fileBytes);
		const xm = xs.reduce((a, b) => a + b) / xs.length;
		const ym = ys.reduce((a, b) => a + b) / ys.length;
		const slope = xs.reduce((s, x, i) => s + (x - xm) * (ys[i] - ym), 0) / xs.reduce((s, x) => s + (x - xm) ** 2, 0);
		if (slope > 0) {
			const daysLeft = Math.round((max * 1.5 - ym) / slope); // ordre de grandeur
			if (daysLeft > 0 && daysLeft < 3650) saturation = new Date(Date.now() + daysLeft * 86400000).toLocaleDateString("fr-FR");
		}
	}
	return (
		<div>
			<div className="flex items-end gap-[3px] h-28" role="img" aria-label="Évolution de l'espace utilisé sur 90 jours">
				{pts.map((s) => (
					<div key={s.day} title={`${s.day} — ${fmtBytes(s.dbBytes + s.fileBytes)}`}
						className="flex-1 rounded-t bg-[#0D6EBB]/80 hover:bg-[#0D6EBB] min-w-[3px]"
						style={{ height: `${Math.max(4, (100 * (s.dbBytes + s.fileBytes)) / max)}%` }} />
				))}
			</div>
			<p className="mt-2 text-xs text-gray-500">
				{pts.length} relevé(s) — {pts[0].day} → {pts[pts.length - 1].day}
				{saturation ? ` — saturation estimée vers le ${saturation} au rythme actuel` : ""}
			</p>
		</div>
	);
}

function Overview({ status, onRefresh, refreshing }) {
	return (
		<div className="space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<p className="text-xs text-gray-400">Dernier calcul : {new Date(status.cachedAt || status.at).toLocaleString("fr-FR")} (cache 10 min)</p>
				<button type="button" className={btnSecondary} disabled={refreshing} onClick={onRefresh}>
					<Icon name="rotate-ccw" size={14} /> {refreshing ? "Calcul…" : "Actualiser"}
				</button>
			</div>
			{status.error && <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">Relevé indisponible : {status.error}</p>}
			<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
				<Gauge title="Base de données" icon="hard-drive" used={status.dbBytes} quota={status.dbQuotaBytes} pct={status.dbPct} />
				<Gauge title="Fichiers (Storage)" icon="image" used={status.fileBytes} quota={status.fileQuotaBytes} pct={status.filePct} />
			</div>

			<div className={`${cardCls} p-5`}>
				<h3 className="text-sm font-semibold text-gray-800 mb-3">Historique (90 jours)</h3>
				<HistoryChart snapshots={status.snapshots} />
			</div>

			<div className={`${cardCls} p-5`}>
				<h3 className="text-sm font-semibold text-gray-800 mb-3">Détail par table</h3>
				<ul className="divide-y divide-gray-100">
					{[...(status.tables || [])].sort((a, b) => b.bytes - a.bytes).map((t) => (
						<li key={t.name} className="flex items-center justify-between py-1.5 text-sm">
							<span className="text-gray-700">{TABLE_LABELS[t.name] || t.name}{t.rows != null && <span className="text-gray-400"> · ~{Number(t.rows).toLocaleString("fr-FR")} lignes</span>}</span>
							<span className="font-mono text-xs text-gray-500">{fmtBytes(t.bytes)}</span>
						</li>
					))}
					{!(status.tables || []).length && <li className="text-sm text-gray-400 py-2">Aucune donnée</li>}
				</ul>
				<h3 className="text-sm font-semibold text-gray-800 mt-5 mb-3">Détail par espace de fichiers</h3>
				<ul className="divide-y divide-gray-100">
					{[...(status.buckets || [])].sort((a, b) => b.bytes - a.bytes).map((b) => (
						<li key={b.name} className="flex items-center justify-between py-1.5 text-sm">
							<span className="text-gray-700">{BUCKET_LABELS[b.name] || b.name}{b.files != null && <span className="text-gray-400"> · {b.files} fichier(s)</span>}</span>
							<span className="font-mono text-xs text-gray-500">{fmtBytes(b.bytes)}</span>
						</li>
					))}
				</ul>
			</div>

			<QuotaEditor />
		</div>
	);
}

function QuotaEditor() {
	const [q, setQ] = useState(null);
	const [saving, setSaving] = useState(false);
	const [msg, setMsg] = useState(null);
	useEffect(() => {
		fetch("/api/admin/settings", { credentials: "include" })
			.then((r) => r.json())
			.then((res) => setQ(res.settings?.storage?.value))
			.catch(() => setQ({ dbQuotaMb: 500, fileQuotaMb: 1024 }));
	}, []);
	const save = async () => {
		setSaving(true);
		setMsg(null);
		try {
			const res = await fetch("/api/admin/settings", {
				method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ key: "storage", value: q }),
			});
			const body = await res.json().catch(() => ({}));
			setMsg(res.ok ? { type: "ok", text: "Quotas enregistrés" } : { type: "error", text: body.error || `Erreur ${res.status}` });
		} finally {
			setSaving(false);
		}
	};
	if (!q) return null;
	return (
		<div className={`${cardCls} p-5`}>
			<h3 className="text-sm font-semibold text-gray-800">Quotas du plan</h3>
			<p className="text-xs text-gray-400 mb-3">Plan gratuit Supabase par défaut (500 Mo base / 1 Go fichiers). À modifier si le plan change.</p>
			<div className="grid grid-cols-2 gap-4 max-w-sm">
				<div>
					<label className={labelCls}>Base de données (Mo)</label>
					<input type="number" min="50" className={inputCls} value={q.dbQuotaMb} onChange={(e) => setQ({ ...q, dbQuotaMb: Number(e.target.value) })} />
				</div>
				<div>
					<label className={labelCls}>Fichiers (Mo)</label>
					<input type="number" min="100" className={inputCls} value={q.fileQuotaMb} onChange={(e) => setQ({ ...q, fileQuotaMb: Number(e.target.value) })} />
				</div>
			</div>
			<button type="button" className={`${btnPrimary} mt-4`} disabled={saving} onClick={save}>{saving ? "…" : "Enregistrer"}</button>
			{msg && <span className={`ml-3 text-sm ${msg.type === "ok" ? "text-[#0DBD9F]" : "text-red-500"}`}>{msg.text}</span>}
		</div>
	);
}

// ─── Onglet « Libérer de l'espace » ────────────────────────────────────────

const TOOLS = [
	{ id: "top-files", label: "Fichiers les plus lourds", desc: "Top 50 tous espaces confondus, avec l'endroit où chacun est utilisé." },
	{ id: "unused-media", label: "Médias inutilisés", desc: "Fichiers de la médiathèque référencés nulle part sur le site." },
	{ id: "payment-screenshots", label: "Captures de paiement traités", desc: "Captures des paiements validés ou refusés. La fiche du paiement est conservée.", days: 90, exportUrl: "/api/admin/payments/export" },
	{ id: "submission-files", label: "Pièces jointes de candidatures", desc: "Candidatures refusées et recrutements clôturés. Exportez avant de supprimer.", days: 90, months: 6 },
	{ id: "old-conversations", label: "Conversations MR BLUE anciennes", desc: "Conversations de plus de N mois.", months: 6, exportUrl: "/api/admin/chat-users/export" },
	{ id: "old-logins", label: "Journal des connexions ancien", desc: "Connexions de plus de 12 mois. L'export CSV est obligatoire.", months: 12, exportUrl: "/api/admin/logs/export?type=logins", exportRequired: true },
	{ id: "old-drafts", label: "Brouillons abandonnés", desc: "Brouillons de formations et recrutements non modifiés depuis N mois.", months: 6 },
	{ id: "optimize-images", label: "Optimiser les images", desc: "Réencode en WebP (2000 px max) les images plus grandes — sans casser les liens." },
];

function Cleanup() {
	const [tool, setTool] = useState("top-files");
	const [days, setDays] = useState(90);
	const [months, setMonths] = useState(6);
	const [preview, setPreview] = useState(null);
	const [selected, setSelected] = useState(new Set());
	const [busy, setBusy] = useState(false);
	const [confirmText, setConfirmText] = useState("");
	const [exported, setExported] = useState(false);
	const [msg, setMsg] = useState(null);

	const meta = TOOLS.find((t) => t.id === tool);

	const load = async (t = tool, d = days, m = months) => {
		setBusy(true);
		setMsg(null);
		setPreview(null);
		setSelected(new Set());
		setConfirmText("");
		setExported(false);
		try {
			const res = await fetch("/api/admin/storage/cleanup", {
				method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ tool: t, mode: "preview", days: d, months: m }),
			});
			const body = await res.json();
			if (!res.ok) throw new Error(body.error || `Erreur ${res.status}`);
			setPreview(body);
		} catch (e) {
			setMsg({ type: "error", text: e.message });
		} finally {
			setBusy(false);
		}
	};

	const execute = async () => {
		if (!preview) return;
		if (preview.count > 50 && confirmText !== "SUPPRIMER") {
			return setMsg({ type: "error", text: `Tapez SUPPRIMER pour confirmer la suppression de ${preview.count} éléments.` });
		}
		if (meta.exportRequired && !exported) {
			return setMsg({ type: "error", text: "Téléchargez l'export CSV avant cette purge." });
		}
		if (!confirm(`Supprimer définitivement ${tool === "top-files" ? selected.size : preview.count} élément(s) ?`)) return;
		setBusy(true);
		setMsg(null);
		try {
			const res = await fetch("/api/admin/storage/cleanup", {
				method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					tool, mode: "execute", days, months, confirm: confirmText, exported,
					items: tool === "top-files" ? [...selected].map((k) => preview.items[k]) : [],
				}),
			});
			const body = await res.json();
			if (!res.ok) throw new Error(body.error || `Erreur ${res.status}`);
			setMsg({ type: "ok", text: `${body.removed} élément(s) supprimé(s)${body.freedBytes != null ? ` — ${fmtBytes(body.freedBytes)} libérés` : ""}.` });
			load();
		} catch (e) {
			setMsg({ type: "error", text: e.message });
			setBusy(false);
		}
	};

	return (
		<div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
			<div className={`${cardCls} p-5 h-fit`}>
				<h3 className="text-sm font-semibold text-gray-800 mb-3">Outils de nettoyage</h3>
				<ul className="space-y-1">
					{TOOLS.map((t) => (
						<li key={t.id}>
							<button type="button" onClick={() => { setTool(t.id); setDays(t.days || 90); setMonths(t.months || 6); setPreview(null); setMsg(null); }}
								className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition-colors ${tool === t.id ? "bg-[rgba(13,110,187,0.1)] text-[#0D6EBB] font-semibold" : "text-gray-600 hover:bg-gray-50"}`}>
								{t.label}
							</button>
						</li>
					))}
				</ul>
				<p className="mt-4 text-[11px] text-gray-400 leading-relaxed">Ne sont jamais proposés à la suppression : membres, paiements, certificats, formations publiées, contenu du site, réglages, journal des activités des 12 derniers mois.</p>
			</div>

			<div className={`${cardCls} p-5 lg:col-span-2`}>
				<h3 className="text-sm font-semibold text-gray-800">{meta.label}</h3>
				<p className="text-xs text-gray-500 mt-1 mb-4">{meta.desc}</p>

				<div className="flex flex-wrap items-end gap-3 mb-4">
					{meta.days != null && (
						<div>
							<label className={labelCls}>Plus vieux que (jours)</label>
							<input type="number" min="1" className={`${inputCls} w-28`} value={days} onChange={(e) => setDays(Number(e.target.value))} />
						</div>
					)}
					{meta.months != null && (
						<div>
							<label className={labelCls}>Plus vieux que (mois)</label>
							<input type="number" min="1" className={`${inputCls} w-28`} value={months} onChange={(e) => setMonths(Number(e.target.value))} />
						</div>
					)}
					<button type="button" className={btnPrimary} disabled={busy} onClick={() => load()}>
						{busy ? "Analyse…" : "Voir l'aperçu"}
					</button>
				</div>

				{preview && (
					<div>
						<p className="text-sm font-semibold text-gray-800 mb-3">
							{preview.count} élément(s){preview.bytes != null ? ` — ${fmtBytes(preview.bytes)} libérables` : ""}
						</p>
						{meta.exportUrl && (
							<a href={preview.exportUrl || meta.exportUrl} className="inline-flex items-center gap-1.5 text-sm text-[#0D6EBB] hover:underline mb-3"
								onClick={() => setExported(true)}>
								<Icon name="download" size={14} /> Exporter en CSV d'abord{meta.exportRequired ? " (obligatoire)" : " (recommandé)"}
							</a>
						)}
						{tool === "top-files" ? (
							<ul className="max-h-80 overflow-y-auto divide-y divide-gray-100 text-sm">
								{preview.items.map((f, i) => (
									<li key={f.bucket + f.name} className="flex items-center gap-3 py-1.5">
										<input type="checkbox" checked={selected.has(i)} onChange={(e) => { const s = new Set(selected); e.target.checked ? s.add(i) : s.delete(i); setSelected(s); }} />
										<span className="flex-1 truncate text-gray-700" title={f.name}>{f.name}</span>
										{f.usage ? <span className="text-[10px] text-amber-600 bg-amber-50 rounded px-1.5 py-0.5">utilisé : {f.usage}</span> : null}
										<span className="font-mono text-xs text-gray-500">{fmtBytes(f.bytes)}</span>
									</li>
								))}
							</ul>
						) : (
							<ul className="max-h-80 overflow-y-auto divide-y divide-gray-100 text-sm">
								{(preview.items || []).slice(0, 100).map((it, i) => (
									<li key={i} className="flex items-center justify-between gap-3 py-1.5">
										<span className="text-gray-700 truncate">{it.label || it.name}</span>
										<span className="font-mono text-xs text-gray-400 shrink-0">{it.bytes != null ? fmtBytes(it.bytes) : it.at ? new Date(it.at).toLocaleDateString("fr-FR") : ""}</span>
									</li>
								))}
							</ul>
						)}
						{preview.count > 50 && tool !== "top-files" && (
							<div className="mt-3">
								<label className={labelCls}>Tapez SUPPRIMER pour confirmer ({preview.count} éléments)</label>
								<input className={`${inputCls} w-48`} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
							</div>
						)}
						<button type="button" disabled={busy || preview.count === 0 || (tool === "top-files" && selected.size === 0)} onClick={execute}
							className="mt-4 px-4 py-2 rounded-xl text-sm font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-40">
							<Icon name="trash-2" size={14} className="inline-block align-[-0.15em] mr-1" />
							Supprimer {tool === "top-files" ? `(${selected.size})` : `(${preview.count})`}
						</button>
					</div>
				)}
				{msg && <p className={`mt-4 text-sm ${msg.type === "ok" ? "text-[#0DBD9F]" : "text-red-500"}`} role="status">{msg.text}</p>}
			</div>
		</div>
	);
}

// ─── Page ──────────────────────────────────────────────────────────────────

export default function StoragePage() {
	const [status, setStatus] = useState(null);
	const [tab, setTab] = useState("overview");
	const [refreshing, setRefreshing] = useState(false);

	const load = () => fetch("/api/admin/storage", { credentials: "include" }).then((r) => r.json()).then(setStatus).catch(() => {});
	useEffect(() => { load(); }, []);

	const refresh = async () => {
		setRefreshing(true);
		try {
			const res = await fetch("/api/admin/storage", { method: "POST", credentials: "include" });
			setStatus(await res.json());
		} finally {
			setRefreshing(false);
		}
	};

	return (
		<div className="space-y-6 max-w-5xl">
			<div className="flex gap-2 border-b border-[rgba(13,110,187,0.1)]">
				{[["overview", "Vue d'ensemble"], ["cleanup", "Libérer de l'espace"]].map(([id, label]) => (
					<button key={id} type="button" onClick={() => setTab(id)}
						className={`px-4 py-2.5 text-sm font-semibold rounded-t-xl transition-colors ${tab === id ? "bg-white text-[#0D6EBB] border border-b-0 border-[rgba(13,110,187,0.15)]" : "text-gray-500 hover:text-gray-700"}`}>
						{label}
					</button>
				))}
			</div>
			{tab === "cleanup" ? (
				<Cleanup />
			) : !status ? (
				<div className="h-64 bg-white rounded-2xl animate-pulse" />
			) : (
				<Overview status={status} onRefresh={refresh} refreshing={refreshing} />
			)}
		</div>
	);
}
