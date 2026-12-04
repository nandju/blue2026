"use client";
import { useState, useRef } from "react";
import Icon from "@/components/ui/Icon";
import { motion } from "framer-motion";
import { generateCoursePlan, generateCourseStep } from "@/lib/store";
import { UPLOAD_LIMITS, formatBytes } from "@/lib/uploadLimits";
import { inputCls, labelCls, btnPrimary, btnSecondary } from "@/components/admin/ui";

// « Créer depuis un PDF » : la génération est découpée en étapes courtes
// (plan → un module par requête → quiz → assemblage) pour respecter la limite
// de durée des fonctions Vercel. Chaque étape est relançable isolément.
export default function GenerateFromPdf({ onDone, onClose }) {
	const [file, setFile] = useState(null);
	const [options, setOptions] = useState({ modules: "auto", questions: 10, level: "Débutant", audience: "", lang: "français" });
	const [gen, setGen] = useState(null); // { storagePath, originalName, plan, provider, model, sections: [], quiz }
	const [stepIndex, setStepIndex] = useState(0); // 0=plan, 1..n=modules, n+1=quiz, n+2=finish
	const [failedStep, setFailedStep] = useState(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const inputRef = useRef(null);

	const pick = (f) => {
		setError("");
		if (!f) return;
		if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) {
			setError("Seuls les fichiers PDF sont acceptés.");
			return;
		}
		if (f.size > UPLOAD_LIMITS.pdf.maxBytes) {
			setError(`Le fichier dépasse la taille maximale de ${formatBytes(UPLOAD_LIMITS.pdf.maxBytes)}.`);
			return;
		}
		setFile(f);
	};

	// Exécute l'étape `idx` : 0=plan, 1..n=modules, n+1=quiz, n+2=assemblage.
	const runStep = async (g, idx) => {
		if (idx === 0) {
			const res = await generateCoursePlan(file, options);
			return { ...g, ...res, sections: [], quiz: null };
		}
		const n = g.plan.modules.length;
		if (idx <= n) {
			const res = await generateCourseStep({ step: "module", storagePath: g.storagePath, plan: g.plan, index: idx - 1, options });
			const sections = [...g.sections];
			sections[idx - 1] = res.section;
			return { ...g, sections };
		}
		if (idx === n + 1) {
			const res = await generateCourseStep({ step: "quiz", storagePath: g.storagePath, plan: g.plan, options });
			return { ...g, quiz: res.quiz };
		}
		const res = await generateCourseStep({
			step: "finish", storagePath: g.storagePath, originalName: g.originalName,
			plan: g.plan, sections: g.sections, quiz: g.quiz || [],
			provider: g.provider, model: g.model, options,
		});
		return { ...g, course: res.course };
	};

	// Enchaîne les étapes à partir de `startIdx`, s'arrête au premier échec.
	const runFrom = async (g, startIdx) => {
		setBusy(true);
		setError("");
		setFailedStep(null);
		let current = startIdx;
		try {
			let cur = g;
			const total = (cur.plan?.modules.length || 0) + 2;
			for (let i = startIdx; i <= total; i++) {
				current = i;
				setStepIndex(i);
				cur = await runStep(cur, i);
				setGen({ ...cur });
			}
			setTimeout(() => onDone({ course: cur.course, provider: cur.provider, model: cur.model }), 600);
		} catch (e) {
			setError(e.message || "L'étape a échoué.");
			setFailedStep(current);
		} finally {
			setBusy(false);
		}
	};

	const submit = () => file && !busy && runFrom(gen || {}, 0);
	const retryStep = () => failedStep !== null && !busy && runFrom(gen, failedStep);

	return (
		<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
			className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center px-4">
			<motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
				className="bg-white rounded-2xl shadow-2xl w-full max-w-xl p-6" role="dialog" aria-modal="true">
				<div className="flex items-center justify-between mb-4">
					<h3 className="text-lg font-bold text-gray-900">Créer une formation depuis un PDF</h3>
					<button onClick={onClose} disabled={busy} className="text-gray-400 hover:text-gray-600 min-w-10 min-h-10 flex items-center justify-center rounded-lg hover:bg-gray-100" aria-label="Fermer"><Icon name="x" size={20} /></button>
				</div>

				{!busy ? (
					<div className="space-y-4">
						<button type="button" onClick={() => inputRef.current?.click()}
							className="w-full border-2 border-dashed border-[rgba(13,110,187,0.3)] rounded-2xl p-6 text-center hover:bg-[rgba(13,110,187,0.03)] transition-colors">
							<Icon name="file-text" size={30} className="text-[#0D6EBB]" />
							{file ? (
								<p className="mt-2 text-sm font-semibold text-gray-800">{file.name} <span className="text-gray-400 font-normal">({formatBytes(file.size)})</span></p>
							) : (
								<p className="mt-2 text-sm text-gray-500">Cliquez pour choisir un PDF (≤ {formatBytes(UPLOAD_LIMITS.pdf.maxBytes)})</p>
							)}
						</button>
						<input ref={inputRef} type="file" hidden accept="application/pdf,.pdf" onChange={(e) => pick(e.target.files?.[0])} />

						<div className="grid grid-cols-2 gap-4">
							<div>
								<label className={labelCls}>Nombre de modules</label>
								<select value={options.modules} onChange={(e) => setOptions((o) => ({ ...o, modules: e.target.value === "auto" ? "auto" : Number(e.target.value) }))} className={inputCls}>
									<option value="auto">Automatique</option>
									{[3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n} modules</option>)}
								</select>
							</div>
							<div>
								<label className={labelCls}>Questions du quiz</label>
								<select value={options.questions} onChange={(e) => setOptions((o) => ({ ...o, questions: Number(e.target.value) }))} className={inputCls}>
									{Array.from({ length: 16 }, (_, i) => i + 5).map((n) => <option key={n} value={n}>{n} questions</option>)}
								</select>
							</div>
						</div>
						<div className="grid grid-cols-2 gap-4">
							<div>
								<label className={labelCls}>Niveau visé</label>
								<select value={options.level} onChange={(e) => setOptions((o) => ({ ...o, level: e.target.value }))} className={inputCls}>
									<option>Débutant</option><option>Intermédiaire</option><option>Avancé</option>
								</select>
							</div>
							<div>
								<label className={labelCls}>Langue</label>
								<input value={options.lang} onChange={(e) => setOptions((o) => ({ ...o, lang: e.target.value }))} className={inputCls} />
							</div>
						</div>
						<div>
							<label className={labelCls}>Public visé (optionnel)</label>
							<input value={options.audience} onChange={(e) => setOptions((o) => ({ ...o, audience: e.target.value }))}
								placeholder="Ex : étudiants, agriculteurs, membres BLUE…" className={inputCls} />
						</div>

						{error && <p className="text-sm text-red-500 bg-red-50 rounded-xl px-4 py-2" role="alert">{error}</p>}
						<div className="flex gap-3">
							<motion.button onClick={submit} disabled={!file} whileHover={{ scale: 1.02 }} className={`flex-1 ${btnPrimary}`}>
								<Icon name="sparkles" size={15} className="inline-block align-[-0.15em] mr-1" /> Générer la formation (brouillon)
							</motion.button>
							<button onClick={onClose} className={btnSecondary}>Annuler</button>
						</div>
					</div>
				) : (
					<div className="py-6">
						<div className="space-y-3 max-w-xs mx-auto">
							{(() => {
								const moduleCount = gen?.plan?.modules?.length || 0;
								const labels = [
									"Lecture du PDF et plan de la formation",
									...Array.from({ length: moduleCount }, (_, i) => `Module ${i + 1} : ${gen.plan.modules[i]?.title || ""}`),
									"Quiz final",
									"Enregistrement du brouillon",
								];
								return labels.map((s, i) => (
									<div key={s} className={`flex items-center gap-3 text-sm ${i < stepIndex ? "text-[#0a8f78]" : i === stepIndex ? "text-[#0D6EBB] font-semibold" : "text-gray-300"}`}>
										<span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs border-2 shrink-0 ${i < stepIndex ? "border-[#0a8f78] bg-[rgba(13,189,159,0.1)]" : i === stepIndex ? "border-[#0D6EBB]" : "border-gray-200"}`}>
											{i < stepIndex ? <Icon name="check" size={14} /> : i + 1}
										</span>
										<span className="truncate">{s}</span>
										{i === stepIndex && busy && <span className="ml-auto w-4 h-4 shrink-0 rounded-full border-2 border-[#0D6EBB] border-t-transparent animate-spin" />}
										{i === failedStep && !busy && <span className="ml-auto text-red-500 text-xs shrink-0">échec</span>}
									</div>
								));
							})()}
						</div>
						{error && <p className="text-sm text-red-500 bg-red-50 rounded-xl px-4 py-2 mt-4" role="alert">{error}</p>}
						{failedStep !== null && !busy && (
							<button type="button" onClick={retryStep} className={`${btnSecondary} w-full mt-4`}>
								<Icon name="rotate-ccw" size={14} className="inline-block align-[-0.15em] mr-1" /> Réessayer cette étape
							</button>
						)}
						<p className="text-center text-xs text-gray-400 mt-4">Chaque étape est une requête séparée — en cas d&apos;échec, vous pouvez la relancer sans tout recommencer.</p>
					</div>
				)}
			</motion.div>
		</motion.div>
	);
}
