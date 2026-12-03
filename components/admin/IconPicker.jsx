"use client";
import { useMemo, useState } from "react";
import Icon from "@/components/ui/Icon";
import { ICON_OPTIONS, contentIconName } from "@/lib/content/icons";
import { inputCls } from "./ui";

// Sélecteur visuel d'icône : bouton affichant l'icône courante, puis grille
// avec recherche (~75 icônes pertinentes pour l'ONG).
export default function IconPicker({ value, onChange }) {
	const [open, setOpen] = useState(false);
	const [q, setQ] = useState("");

	const current = ICON_OPTIONS.find((o) => o.value === value);
	const shown = useMemo(() => {
		const t = q.trim().toLowerCase();
		if (!t) return ICON_OPTIONS;
		return ICON_OPTIONS.filter((o) => o.label.toLowerCase().includes(t) || o.value.includes(t));
	}, [q]);

	return (
		<div className="relative">
			<button type="button" onClick={() => setOpen((o) => !o)}
				className={`${inputCls} flex items-center gap-2 text-left`}>
				<Icon name={contentIconName(value)} size={18} className="text-[#0D6EBB]" />
				<span className="flex-1 truncate">{current?.label || value || "Choisir une icône"}</span>
				<Icon name={open ? "chevron-up" : "chevron-down"} size={15} className="text-gray-400" />
			</button>
			{open && (
				<div className="absolute z-30 mt-1 w-full min-w-64 rounded-xl border border-[rgba(13,110,187,0.15)] bg-white shadow-xl p-2">
					<input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une icône…"
						className={`${inputCls} !py-1.5 mb-2`} />
					<div className="grid grid-cols-6 gap-1 max-h-52 overflow-y-auto">
						{shown.map((o) => (
							<button key={o.value} type="button" title={o.label}
								onClick={() => { onChange(o.value); setOpen(false); setQ(""); }}
								className={`aspect-square rounded-lg flex items-center justify-center transition-colors ${
									o.value === value ? "bg-[#0D6EBB] text-white" : "text-gray-500 hover:bg-[rgba(13,110,187,0.08)] hover:text-[#0D6EBB]"
								}`}>
								<Icon name={contentIconName(o.value)} size={18} />
							</button>
						))}
					</div>
					{!shown.length && <p className="text-xs text-gray-400 text-center py-3">Aucune icône trouvée</p>}
				</div>
			)}
		</div>
	);
}
