"use client";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { getDepartmentsSetting, saveDepartmentsSetting, getAdminSettings, saveSiteSetting, getAdminAccount, adminAccountAction } from "@/lib/store";
import LastModified from "@/components/admin/LastModified";
import MoveButtons, { moveItem } from "@/components/admin/MoveButtons";
import MediaPicker from "@/components/admin/MediaPicker";
import { inputCls, labelCls, cardCls, btnPrimary, btnSecondary, btnGhost } from "@/components/admin/ui";
import { FONT_OPTIONS, googleFontsUrl, fontById } from "@/lib/content/fonts";
import { DEFAULT_COLORS, isValidHex, whiteTextReadable, paletteFrom } from "@/lib/colors";
import Icon from "@/components/ui/Icon";
import BrandLogo from "@/components/BrandLogo";

const SOCIAL_FIELDS = [
	{ key: "facebook", label: "Facebook" },
	{ key: "instagram", label: "Instagram" },
	{ key: "linkedin", label: "LinkedIn" },
	{ key: "whatsapp", label: "WhatsApp (lien du groupe ou wa.me)" },
	{ key: "tiktok", label: "TikTok" },
	{ key: "youtube", label: "YouTube" },
];

function DepartmentsEditor() {
	const [list, setList] = useState(null);
	const [entry, setEntry] = useState(null);
	const [newItem, setNewItem] = useState("");
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState(null);

	const apply = (data) => {
		setEntry(data);
		setList(data.value);
	};

	useEffect(() => {
		getDepartmentsSetting().then(apply).catch((e) => setMessage({ type: "error", text: e.message }));
	}, []);

	const save = async (value) => {
		setSaving(true);
		setMessage(null);
		try {
			apply(await saveDepartmentsSetting(value));
			setMessage({ type: "ok", text: value === null ? "Liste par défaut rétablie" : "Liste enregistrée" });
		} catch (e) {
			setMessage({ type: "error", text: e.message });
		} finally {
			setSaving(false);
		}
	};

	const add = () => {
		const v = newItem.trim();
		if (!v) return;
		if (list.some((d) => d.toLowerCase() === v.toLowerCase())) {
			setMessage({ type: "error", text: "Ce département existe déjà." });
			return;
		}
		setList([...list, v]);
		setNewItem("");
		setMessage(null);
	};

	if (!list) {
		return message ? <p className="text-sm text-red-500 bg-red-50 rounded-xl px-4 py-3">{message.text}</p> : <div className="h-64 bg-white rounded-2xl animate-pulse" />;
	}

	const dirty = JSON.stringify(list) !== JSON.stringify(entry.value);
	const isDefaultList = JSON.stringify(entry.value) === JSON.stringify(entry.defaultValue);

	return (
		<SettingCard title="Départements (connexion admin)" description="Liste proposée à l'étape « Qui êtes-vous ? ». « Autre » est toujours ajouté en dernier." entry={entry}
			onReset={() => confirm("Rétablir la liste par défaut ?") && save(null)} saving={saving}>
			<ul className="space-y-2">
				{list.map((d, i) => (
					<li key={`${d}-${i}`} className="flex items-center gap-3">
						<MoveButtons index={i} length={list.length} onMove={(from, to) => setList(moveItem(list, from, to))} label={d} />
						<input value={d} onChange={(e) => setList(list.map((x, idx) => (idx === i ? e.target.value : x)))} className={inputCls} maxLength={60} aria-label={`Département ${i + 1}`} />
						<button type="button" onClick={() => setList(list.filter((_, idx) => idx !== i))} disabled={list.length <= 1}
							className="text-red-400 hover:text-red-600 text-sm px-2 py-1 rounded-lg hover:bg-red-50 disabled:opacity-30" aria-label={`Retirer ${d}`}><Icon name="x" size={15} /></button>
					</li>
				))}
				<li className="flex items-center gap-3 pl-10 text-sm text-gray-400 italic">Autre (champ libre)</li>
			</ul>

			<div className="flex gap-2 mt-4">
				<input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Nouveau département…" className={inputCls} maxLength={60}
					onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} />
				<button type="button" className={btnSecondary} onClick={add}>+ Ajouter</button>
			</div>

			<SaveBar dirty={dirty} saving={saving} message={message} onSave={() => save(list.map((d) => d.trim()).filter(Boolean))}
				onCancel={() => setList(entry.value)} />
		</SettingCard>
	);
}

// ─── Blocs génériques ──────────────────────────────────────────────────────

function SettingCard({ title, description, entry, onReset, saving, children, showReset = true }) {
	return (
		<div className={`${cardCls} p-6`}>
			<div className="flex flex-wrap items-start justify-between gap-3 mb-4">
				<div>
					<h3 className="font-bold text-gray-900">{title}</h3>
					{description && <p className="text-sm text-gray-500 mt-0.5">{description}</p>}
					{entry && <LastModified at={entry.updatedAt} by={entry.updatedBy} isDefault={entry.isDefault} className="mt-1" />}
				</div>
				{showReset && entry && !entry.isDefault && (
					<button type="button" className={btnGhost} disabled={saving} onClick={onReset}>
						<Icon name="rotate-ccw" size={14} className="inline-block align-[-0.15em] mr-1" /> Rétablir par défaut
					</button>
				)}
			</div>
			{children}
		</div>
	);
}

function SaveBar({ dirty, saving, message, onSave, onCancel, label = "Enregistrer" }) {
	return (
		<div className="flex flex-wrap items-center gap-3 mt-6 pt-4 border-t border-[rgba(13,110,187,0.1)]">
			<motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} className={btnPrimary} disabled={!dirty || saving}
				onClick={onSave}>
				{saving ? "Enregistrement…" : label}
			</motion.button>
			{dirty && <button type="button" className={btnGhost} onClick={onCancel}>Annuler les changements</button>}
			{message && (
				<p className={`text-sm ${message.type === "ok" ? "text-[#0DBD9F]" : "text-red-500"}`} role="status">{message.text}</p>
			)}
		</div>
	);
}

/** Éditeur générique d'un bloc de réglages ({ key } sur /api/admin/settings). */
function SettingsEditor({ settingKey, entry, onSaved, children, onLocalChange }) {
	const [value, setValue] = useState(entry.value);
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState(null);

	useEffect(() => {
		setValue(entry.value);
	}, [entry]);

	const dirty = JSON.stringify(value) !== JSON.stringify(entry.value);
	const set = (v) => {
		setValue(v);
		onLocalChange?.(v);
	};

	const save = async (val) => {
		setSaving(true);
		setMessage(null);
		try {
			onSaved(settingKey, await saveSiteSetting(settingKey, val));
			setMessage({ type: "ok", text: val === null ? "Réglages par défaut rétablis" : "Réglages enregistrés" });
		} catch (e) {
			setMessage({ type: "error", text: e.message });
		} finally {
			setSaving(false);
		}
	};

	return (
		<>
			{children({ value, set, saving })}
			<SaveBar dirty={dirty} saving={saving} message={message} onSave={() => save(value)} onCancel={() => set(entry.value)} />
			<input type="hidden" data-setting={settingKey} />
			<button type="button" hidden data-reset={settingKey} onClick={() => save(null)} />
		</>
	);
}

// ─── Identité ──────────────────────────────────────────────────────────────

function IdentityEditor({ entry, onSaved }) {
	return (
		<SettingsEditor settingKey="identity" entry={entry} onSaved={onSaved}>
			{({ value, set }) => (
				<div className="space-y-4">
					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<div>
							<label className={labelCls}>Nom de l’organisation</label>
							<input value={value.name || ""} onChange={(e) => set({ ...value, name: e.target.value })} maxLength={80} className={inputCls} />
						</div>
						<div>
							<label className={labelCls}>Slogan</label>
							<input value={value.slogan || ""} onChange={(e) => set({ ...value, slogan: e.target.value })} maxLength={160} className={inputCls} />
						</div>
					</div>
					<MediaPicker type="image" label="Logo (navbar, pied de page, JSON-LD)"
						value={value.logo === entry.defaultValue.logo ? null : value.logo} defaultValue={entry.defaultValue.logo}
						folder="identite" onChange={(v) => set({ ...value, logo: v ?? entry.defaultValue.logo })} previewClassName="w-32 h-32 mx-auto" />
					<p className="text-xs text-gray-500 -mt-2">Idéal : PNG transparent ou SVG, carré, 512 × 512 px minimum.</p>
					<LogoFraming value={value} set={set} defaults={entry.defaultValue} />
					<MediaPicker type="image" label="Favicon (icône de l'onglet navigateur)"
						value={value.favicon === entry.defaultValue.favicon ? null : value.favicon} defaultValue={entry.defaultValue.favicon}
						folder="identite" onChange={(v) => set({ ...value, favicon: v ?? entry.defaultValue.favicon })} previewClassName="w-16 h-16 mx-auto" />
				</div>
			)}
		</SettingsEditor>
	);
}

// ─── Cadrage du logo (zoom, recadrage, forme, fond) + aperçu tailles réelles ─

const SHAPE_OPTIONS = [
	{ value: "circle", label: "Cercle" },
	{ value: "rounded", label: "Carré arrondi" },
	{ value: "none", label: "Sans forme" },
];

function LogoFraming({ value, set, defaults }) {
	const d = defaults || {};
	const framing = {
		shape: value.logoShape ?? d.logoShape ?? "circle",
		zoom: value.logoZoom ?? d.logoZoom ?? 1,
		x: value.logoX ?? d.logoX ?? 0,
		y: value.logoY ?? d.logoY ?? 0,
		bg: value.logoBg ?? d.logoBg ?? "",
	};
	const patch = (p) => set({ ...value, ...p });
	const reset = () =>
		set({
			...value,
			logoShape: d.logoShape ?? "circle",
			logoZoom: d.logoZoom ?? 1,
			logoX: d.logoX ?? 0,
			logoY: d.logoY ?? 0,
			logoBg: d.logoBg ?? "",
		});

	return (
		<div className="rounded-xl border border-[rgba(13,110,187,0.15)] bg-[#f7faff] p-4 space-y-4">
			<div className="flex items-center justify-between">
				<p className="text-sm font-semibold text-gray-800">Cadrage du logo</p>
				<button type="button" onClick={reset} className={btnGhost}>
					<Icon name="rotate-ccw" size={14} /> Rétablir par défaut
				</button>
			</div>

			<div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
				<div>
					<label className={labelCls}>Zoom : {Math.round(framing.zoom * 100)} %</label>
					<input type="range" min="80" max="150" step="1" value={Math.round(framing.zoom * 100)}
						onChange={(e) => patch({ logoZoom: Number(e.target.value) / 100 })} className="w-full accent-[#0D6EBB]" />
				</div>
				<div>
					<label className={labelCls}>Forme</label>
					<div className="flex gap-1.5">
						{SHAPE_OPTIONS.map((o) => (
							<button key={o.value} type="button" onClick={() => patch({ logoShape: o.value })}
								className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
									framing.shape === o.value ? "bg-[#0D6EBB] text-white" : "bg-white text-gray-600 border border-[rgba(13,110,187,0.2)] hover:bg-gray-50"
								}`}>
								{o.label}
							</button>
						))}
					</div>
				</div>
				<div>
					<label className={labelCls}>Décalage horizontal : {framing.x} %</label>
					<input type="range" min="-50" max="50" step="1" value={framing.x}
						onChange={(e) => patch({ logoX: Number(e.target.value) })} className="w-full accent-[#0D6EBB]" />
				</div>
				<div>
					<label className={labelCls}>Décalage vertical : {framing.y} %</label>
					<input type="range" min="-50" max="50" step="1" value={framing.y}
						onChange={(e) => patch({ logoY: Number(e.target.value) })} className="w-full accent-[#0D6EBB]" />
				</div>
				<div>
					<label className={labelCls}>Couleur de fond</label>
					<div className="flex items-center gap-2">
						<input type="color" value={framing.bg || "#0D6EBB"} onChange={(e) => patch({ logoBg: e.target.value })}
							className="w-9 h-9 rounded-lg border border-[rgba(13,110,187,0.2)] cursor-pointer bg-white" />
						<span className="text-xs text-gray-500">{framing.bg || "Couleur principale"}</span>
						{framing.bg && (
							<button type="button" onClick={() => patch({ logoBg: "" })} className="text-xs text-[#0D6EBB] hover:underline">
								couleur principale
							</button>
						)}
					</div>
				</div>
			</div>

			{/* Aperçu aux tailles réelles */}
			<div>
				<p className={labelCls}>Aperçu en direct</p>
				<div className="flex items-end gap-6 flex-wrap bg-white rounded-lg border border-[rgba(13,110,187,0.1)] p-4">
					{[
						{ label: "Navbar", size: 40 },
						{ label: "Pied de page", size: 44 },
						{ label: "Popup MR BLUE", size: 40 },
						{ label: "Sidebar admin", size: 36 },
						{ label: "Favicon", size: 16 },
					].map((p) => (
						<div key={p.label} className="flex flex-col items-center gap-1.5">
							<BrandLogo src={value.logo} size={p.size} shape={framing.shape} zoom={framing.zoom} x={framing.x} y={framing.y} bg={framing.bg} />
							<span className="text-[10px] text-gray-400">{p.label}</span>
						</div>
					))}
				</div>
			</div>
		</div>
	);
}

// ─── Coordonnées & réseaux ─────────────────────────────────────────────────

function ContactEditor({ entry, onSaved }) {
	return (
		<SettingsEditor settingKey="contact" entry={entry} onSaved={onSaved}>
			{({ value, set }) => (
				<div className="space-y-4">
					<div>
						<label className={labelCls}>Téléphones</label>
						{(value.phones || []).map((p, i) => (
							<div key={i} className="flex gap-2 mb-1.5">
								<input value={p} onChange={(e) => set({ ...value, phones: value.phones.map((x, j) => (j === i ? e.target.value : x)) })}
									maxLength={30} className={inputCls} aria-label={`Téléphone ${i + 1}`} />
								<button type="button" onClick={() => set({ ...value, phones: value.phones.filter((_, j) => j !== i) })}
									className="text-red-400 hover:text-red-600 px-2" aria-label={`Retirer le téléphone ${i + 1}`}><Icon name="x" size={15} /></button>
							</div>
						))}
						<button type="button" className={btnGhost} onClick={() => set({ ...value, phones: [...(value.phones || []), ""] })}>+ Ajouter un téléphone</button>
					</div>
					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<div>
							<label className={labelCls}>Email</label>
							<input value={value.email || ""} onChange={(e) => set({ ...value, email: e.target.value })} maxLength={120} className={inputCls} />
						</div>
						<div>
							<label className={labelCls}>Adresse</label>
							<input value={value.address || ""} onChange={(e) => set({ ...value, address: e.target.value })} maxLength={200} className={inputCls} />
						</div>
					</div>
				</div>
			)}
		</SettingsEditor>
	);
}

function SocialsEditor({ entry, onSaved }) {
	return (
		<SettingsEditor settingKey="socials" entry={entry} onSaved={onSaved}>
			{({ value, set }) => (
				<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
					{SOCIAL_FIELDS.map((f) => (
						<div key={f.key}>
							<label className={labelCls}>{f.label}</label>
							<input value={value[f.key] || ""} onChange={(e) => set({ ...value, [f.key]: e.target.value })}
								placeholder="https://…" maxLength={500} className={inputCls} />
							<p className="text-[11px] text-gray-400 mt-0.5">Vide = masqué sur le site</p>
						</div>
					))}
				</div>
			)}
		</SettingsEditor>
	);
}

// ─── Typographie ───────────────────────────────────────────────────────────

function FontsEditor({ entry, onSaved }) {
	const [preview, setPreview] = useState(entry.value); // polices en cours d'essai
	useEffect(() => setPreview(entry.value), [entry]);
	const shown = preview;
	const fontUrl = googleFontsUrl(shown);

	return (
		<SettingsEditor settingKey="fonts" entry={entry} onSaved={onSaved} onLocalChange={setPreview}>
			{({ value, set }) => (
				<div className="space-y-5">
					{/* Charge les 2 polices affichées dans l'aperçu */}
					{/* eslint-disable-next-line @next/next/no-css-tags */}
					<link rel="stylesheet" href={fontUrl} />
					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						{[
							{ key: "heading", label: "Police des titres" },
							{ key: "body", label: "Police du texte" },
						].map((f) => (
							<div key={f.key}>
								<label className={labelCls}>{f.label}</label>
								<select value={value[f.key] || "outfit"} onChange={(e) => set({ ...value, [f.key]: e.target.value })} className={inputCls}>
									{FONT_OPTIONS.map((o) => (
										<option key={o.id} value={o.id}>{o.label}</option>
									))}
								</select>
							</div>
						))}
					</div>
					<div className="rounded-2xl border border-[rgba(13,110,187,0.12)] bg-[#f7faff] p-5" aria-label="Aperçu des polices">
						<p className="text-[11px] uppercase tracking-[0.2em] text-gray-400 mb-3">Aperçu en direct</p>
						<p className="text-2xl font-bold" style={{ fontFamily: fontById(shown.heading).stack }}>
							Ensemble contre la pollution plastique
						</p>
						<p className="mt-2 text-sm leading-relaxed" style={{ fontFamily: fontById(shown.body).stack }}>
							BLUE mobilise citoyens et communautés pour lutter contre la pollution plastique et protéger l&apos;environnement en Côte d&apos;Ivoire.
						</p>
					</div>
				</div>
			)}
		</SettingsEditor>
	);
}

// ─── Couleurs ──────────────────────────────────────────────────────────────

const COLOR_FIELDS = [
	{ key: "primary", label: "Couleur principale", defaultHex: DEFAULT_COLORS.primary },
	{ key: "secondary", label: "Couleur secondaire", defaultHex: DEFAULT_COLORS.secondary },
	{ key: "dark", label: "Couleur foncée (titres, fonds)", defaultHex: DEFAULT_COLORS.dark },
];

function ColorsEditor({ entry, onSaved }) {
	return (
		<SettingsEditor settingKey="colors" entry={entry} onSaved={onSaved}>
			{({ value, set, saving }) => (
				<div className="space-y-5">
					<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
						{COLOR_FIELDS.map((f) => {
							const v = value[f.key] || f.defaultHex;
							const ok = isValidHex(v);
							const readable = ok && whiteTextReadable(v);
							return (
								<div key={f.key} className="rounded-2xl border border-[rgba(13,110,187,0.12)] p-4">
									<label className={labelCls}>{f.label}</label>
									<div className="flex items-center gap-3">
										<input type="color" value={ok ? v : f.defaultHex} onChange={(e) => set({ ...value, [f.key]: e.target.value.toUpperCase() })}
											className="w-12 h-10 rounded-lg cursor-pointer border border-gray-200" aria-label={`${f.label} — palette`} />
										<input value={v} onChange={(e) => set({ ...value, [f.key]: e.target.value.toUpperCase() })}
											maxLength={7} className={inputCls} aria-label={`${f.label} — code hexadécimal`} />
									</div>
									<p className={`text-[11px] mt-1.5 ${ok ? (readable ? "text-gray-400" : "text-amber-600") : "text-red-500"}`}>
										{!ok ? "Code hexadécimal invalide (#RRGGBB)" : readable ? "Texte blanc lisible" : "Texte blanc peu lisible sur cette couleur"}
									</p>
								</div>
							);
						})}
					</div>
					{/* Aperçu */}
					{(() => {
						const p = paletteFrom(value);
						return (
							<div className="rounded-2xl border border-[rgba(13,110,187,0.12)] overflow-hidden" aria-label="Aperçu des couleurs">
								<div className="h-16 flex items-center justify-center text-white text-sm font-bold" style={{ background: `linear-gradient(90deg, ${p.primary}, ${p.secondary})` }}>
									Bouton principal · Dégradé
								</div>
								<div className="flex">
									<div className="flex-1 h-10 flex items-center justify-center text-white text-xs" style={{ background: p.navy }}>Fond foncé</div>
									<div className="flex-1 h-10 flex items-center justify-center text-white text-xs" style={{ background: p.primary }}>Principale</div>
									<div className="flex-1 h-10 flex items-center justify-center text-xs" style={{ background: p.secondary, color: whiteTextReadable(p.secondary) ? "#fff" : "#073A63" }}>Secondaire</div>
								</div>
							</div>
						);
					})()}
					<button type="button" className={btnGhost} disabled={saving}
						onClick={() => confirm("Rétablir les couleurs BLUE d'origine ?") && set({ ...DEFAULT_COLORS })}>
						<Icon name="rotate-ccw" size={14} className="inline-block align-[-0.15em] mr-1" /> Rétablir les couleurs BLUE
					</button>
				</div>
			)}
		</SettingsEditor>
	);
}

// ─── Sécurité du compte (complément phase 7) ────────────────────────────────

function passwordStrength(pwd) {
	if (!pwd) return { score: 0, label: "" };
	let score = 0;
	if (pwd.length >= 10) score++;
	if (pwd.length >= 14) score++;
	if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score++;
	if (/\d/.test(pwd)) score++;
	if (/[^A-Za-z0-9]/.test(pwd)) score++;
	const labels = ["Très faible", "Faible", "Moyen", "Correct", "Fort", "Très fort"];
	return { score, label: labels[score] };
}

const STRENGTH_COLORS = ["#ef4444", "#ef4444", "#f59e0b", "#f59e0b", "#0DBD9F", "#0DBD9F"];

function AccountSecurityPanel() {
	const [account, setAccount] = useState(null);
	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [newEmail, setNewEmail] = useState("");
	const [busy, setBusy] = useState(null); // "password" | "email" | "revoke"
	const [message, setMessage] = useState(null);

	useEffect(() => {
		getAdminAccount()
			.then((a) => {
				setAccount(a);
				setNewEmail(a.email || "");
			})
			.catch((e) => setMessage({ type: "error", text: e.message }));
	}, []);

	const run = async (kind, body, okText) => {
		setBusy(kind);
		setMessage(null);
		try {
			await adminAccountAction(body);
			setMessage({ type: "ok", text: okText });
			setCurrentPassword("");
			setNewPassword("");
			setConfirmPassword("");
			return true;
		} catch (e) {
			setMessage({ type: "error", text: e.message });
			return false;
		} finally {
			setBusy(null);
		}
	};

	const changePassword = () => {
		if (newPassword.length < 10) return setMessage({ type: "error", text: "Le nouveau mot de passe doit faire au moins 10 caractères." });
		if (newPassword !== confirmPassword) return setMessage({ type: "error", text: "La confirmation ne correspond pas au nouveau mot de passe." });
		run("password", { action: "password", currentPassword, newPassword }, "Mot de passe modifié. Les autres sessions ont été déconnectées.");
	};

	const changeEmail = () => {
		if (!/^\S+@\S+\.\S+$/.test(newEmail)) return setMessage({ type: "error", text: "Adresse e-mail invalide." });
		run("email", { action: "email", currentPassword, newEmail }, "Adresse e-mail de connexion modifiée.").then((ok) => ok && setAccount((a) => ({ ...a, email: newEmail.trim().toLowerCase() })));
	};

	const revoke = (keepCurrent) => {
		const label = keepCurrent
			? "Déconnecter toutes les autres sessions ? La vôtre restera active."
			: "Déconnecter TOUTES les sessions, y compris la vôtre ? Vous devrez vous reconnecter.";
		if (!confirm(label)) return;
		run("revoke", { action: "revoke-sessions", keepCurrent }, "Sessions déconnectées.");
	};

	const strength = passwordStrength(newPassword);
	const canSubmit = currentPassword.length > 0;

	if (!account) return <div className="h-64 bg-white rounded-2xl animate-pulse" />;

	return (
		<div className="space-y-6">
			<p className="text-sm text-gray-500">
				Connexion actuelle : <span className="font-semibold text-gray-800">{account.email || "non configurée"}</span>
				{account.source && (
					<span className="ml-2 text-xs text-gray-400">
						({account.source === "table" ? "identifiants enregistrés dans la base" : "identifiants des variables d'environnement"})
					</span>
				)}
			</p>

			<div>
				<label className={labelCls}>Mot de passe actuel (requis pour toute modification)</label>
				<input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" className={inputCls} />
			</div>

			<div className="rounded-xl border border-[rgba(13,110,187,0.15)] bg-[#f7faff] p-4 space-y-3">
				<p className="text-sm font-semibold text-gray-800">Changer le mot de passe</p>
				<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
					<div>
						<label className={labelCls}>Nouveau mot de passe (10 caractères min.)</label>
						<input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" className={inputCls} />
						{newPassword && (
							<div className="mt-1.5">
								<div className="h-1.5 rounded-full bg-gray-200 overflow-hidden">
									<div className="h-full rounded-full transition-all" style={{ width: `${(strength.score / 5) * 100}%`, background: STRENGTH_COLORS[strength.score] }} />
								</div>
								<p className="text-[11px] mt-1" style={{ color: STRENGTH_COLORS[strength.score] }}>{strength.label}</p>
							</div>
						)}
					</div>
					<div>
						<label className={labelCls}>Confirmer le nouveau mot de passe</label>
						<input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" className={inputCls} />
						{confirmPassword && newPassword !== confirmPassword && <p className="text-[11px] text-red-500 mt-1">Ne correspond pas</p>}
					</div>
				</div>
				<button type="button" className={btnPrimary} disabled={!canSubmit || !newPassword || busy !== null} onClick={changePassword}>
					{busy === "password" ? "Modification…" : "Modifier le mot de passe"}
				</button>
				<p className="text-[11px] text-gray-400">Changer le mot de passe déconnecte automatiquement toutes les autres sessions.</p>
			</div>

			<div className="rounded-xl border border-[rgba(13,110,187,0.15)] bg-[#f7faff] p-4 space-y-3">
				<p className="text-sm font-semibold text-gray-800">Changer l'adresse e-mail de connexion</p>
				<div>
					<label className={labelCls}>Nouvelle adresse e-mail</label>
					<input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className={inputCls} />
				</div>
				<button type="button" className={btnPrimary} disabled={!canSubmit || !newEmail.trim() || busy !== null} onClick={changeEmail}>
					{busy === "email" ? "Modification…" : "Modifier l'adresse e-mail"}
				</button>
				<p className="text-[11px] text-gray-400">Aucun e-mail de confirmation n'est envoyé : le changement est immédiat.</p>
			</div>

			<div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
				<p className="text-sm font-semibold text-gray-800">Sessions actives</p>
				<p className="text-xs text-gray-500">Utile quand quelqu'un quitte l'ONG ou en cas de doute : coupe l'accès sur tous les appareils.</p>
				<div className="flex flex-wrap gap-2">
					<button type="button" className={btnSecondary} disabled={busy !== null} onClick={() => revoke(true)}>
						Déconnecter les autres sessions
					</button>
					<button type="button" disabled={busy !== null} onClick={() => revoke(false)}
						className="px-4 py-2 rounded-xl text-sm font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50">
						{busy === "revoke" ? "Déconnexion…" : "Déconnecter toutes les sessions"}
					</button>
				</div>
			</div>

			{message && <p className={`text-sm ${message.type === "ok" ? "text-[#0DBD9F]" : "text-red-500"}`} role="status">{message.text}</p>}
		</div>
	);
}

// ─── Page ──────────────────────────────────────────────────────────────────

export default function AdminWebmasterPage() {
	const [settings, setSettings] = useState(null);
	const [error, setError] = useState(null);

	useEffect(() => {
		getAdminSettings()
			.then((res) => setSettings(res.settings))
			.catch((e) => setError(e.message));
	}, []);

	const onSaved = (key, res) => setSettings((s) => ({ ...s, [key]: res }));

	return (
		<div className="space-y-6 max-w-3xl">
			{error && <p className="text-sm text-red-500 bg-red-50 rounded-xl px-4 py-3">{error}</p>}
			{!settings ? (
				!error && <div className="h-64 bg-white rounded-2xl animate-pulse" />
			) : (
				<>
					<SettingCard title="Identité du site" description="Logo, favicon, nom et slogan utilisés dans la navbar, le pied de page et le référencement."
						entry={settings.identity} onReset={() => saveSiteSetting("identity", null).then((r) => onSaved("identity", r))}>
						<IdentityEditor entry={settings.identity} onSaved={onSaved} />
					</SettingCard>
					<SettingCard title="Coordonnées" description="Téléphones, email et adresse affichés dans le pied de page, la page contact et les données structurées (SEO)."
						entry={settings.contact} onReset={() => saveSiteSetting("contact", null).then((r) => onSaved("contact", r))}>
						<ContactEditor entry={settings.contact} onSaved={onSaved} />
					</SettingCard>
					<SettingCard title="Réseaux sociaux" description="Liens affichés dans le pied de page et la page contact. Un réseau vide est masqué."
						entry={settings.socials} onReset={() => saveSiteSetting("socials", null).then((r) => onSaved("socials", r))}>
						<SocialsEditor entry={settings.socials} onSaved={onSaved} />
					</SettingCard>
					<SettingCard title="Typographie" description="Police des titres et du texte. Seules les deux polices choisies sont chargées sur le site."
						entry={settings.fonts} onReset={() => saveSiteSetting("fonts", null).then((r) => onSaved("fonts", r))}>
						<FontsEditor entry={settings.fonts} onSaved={onSaved} />
					</SettingCard>
					<SettingCard title="Couleurs" description="Couleurs principale, secondaire et foncée, appliquées sur tout le site (boutons, navbar, titres…)."
						entry={settings.colors} onReset={() => saveSiteSetting("colors", null).then((r) => onSaved("colors", r))}>
						<ColorsEditor entry={settings.colors} onSaved={onSaved} />
					</SettingCard>
					<DepartmentsEditor />
					<SettingCard title="Sécurité du compte" description="Mot de passe, adresse e-mail de connexion et sessions actives du compte administrateur unique." showReset={false} entry={null}>
						<AccountSecurityPanel />
					</SettingCard>
				</>
			)}
		</div>
	);
}
