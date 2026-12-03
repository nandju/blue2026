"use client";
import { useState, useEffect, useCallback } from "react";
import Icon from "@/components/ui/Icon";
import MoveButtons, { moveItem } from "@/components/admin/MoveButtons";
import { inputCls, labelCls, btnGhost } from "@/components/admin/ui";
import { getMrblueContext } from "@/lib/store";

const PROMPT_WARN_CHARS = 12000;

/** Éditeur d'une entrée question/réponse du bloc FAQ. */
function FaqItems({ items, onChange }) {
  const set = (i, k, v) => onChange(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="flex gap-2 items-start bg-gray-50 rounded-xl p-3">
          <MoveButtons index={i} length={items.length} label="la question"
            onMove={(a, b) => onChange(moveItem(items, a, b))} />
          <div className="flex-1 space-y-1.5">
            <input value={it.q} onChange={(e) => set(i, "q", e.target.value)}
              placeholder="Question" className={inputCls} />
            <textarea value={it.a} onChange={(e) => set(i, "a", e.target.value)} rows={2}
              placeholder="Réponse attendue de MR BLUE" className={`${inputCls} resize-y`} />
          </div>
          <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))}
            className="text-red-400 hover:text-red-600 text-sm px-1" aria-label="Supprimer"><Icon name="x" size={14} /></button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, { q: "", a: "" }])}
        className="text-xs font-semibold text-[#0D6EBB] hover:text-[#0DBD9F]">
        + Ajouter une question
      </button>
    </div>
  );
}

// Onglet « Connaissances » : blocs modifiables (ordre + interrupteur +
// rétablissement par défaut) et aperçu du contexte automatique.
export default function KnowledgePanel({ form, setForm, defaults }) {
  const [preview, setPreview] = useState(null);
  const [previewErr, setPreviewErr] = useState("");
  const [previewing, setPreviewing] = useState(false);

  const blocks = form?.knowledge || [];
  const setBlocks = (list) => setForm((f) => ({ ...f, knowledge: list }));
  const setBlock = (i, patch) => setBlocks(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)));

  const defaultBlock = (id) => (defaults?.knowledge || []).find((b) => b.id === id);
  const resetBlock = (i) => {
    const def = defaultBlock(blocks[i].id);
    if (!def || !confirm(`Rétablir le contenu par défaut de « ${blocks[i].title} » ?`)) return;
    setBlock(i, { content: def.content || "", items: def.items ? [...def.items] : undefined });
  };

  const loadPreview = useCallback((value) => {
    setPreviewing(true);
    setPreviewErr("");
    getMrblueContext(value)
      .then(setPreview)
      .catch((e) => setPreviewErr(e.message))
      .finally(() => setPreviewing(false));
  }, []);
  useEffect(() => { loadPreview(); }, [loadPreview]);

  const size = preview?.promptSize || 0;
  const tooLong = size > PROMPT_WARN_CHARS;

  return (
    <div className="space-y-6 max-w-3xl">
      <p className="text-sm text-gray-500">
        Ces blocs forment la base de connaissances de MR BLUE. Les règles de comportement
        (identité, ton, interdits) restent définies dans le code et ne sont pas modifiables.
      </p>

      {/* Blocs de connaissances */}
      <div className="space-y-3">
        {blocks.map((b, i) => (
          <div key={b.id} className={`bg-white rounded-xl border p-4 ${b.enabled === false ? "border-gray-200 opacity-70" : "border-[rgba(13,110,187,0.12)]"}`}>
            <div className="flex items-center gap-3 mb-3">
              <MoveButtons index={i} length={blocks.length} label="le bloc"
                onMove={(a, c) => setBlocks(moveItem(blocks, a, c))} />
              <label className="flex items-center gap-2 cursor-pointer flex-1">
                <input type="checkbox" checked={b.enabled !== false}
                  onChange={(e) => setBlock(i, { enabled: e.target.checked })}
                  className="w-4 h-4 accent-[#0D6EBB]" />
                <span className="text-sm font-bold text-gray-900">{b.title}</span>
              </label>
              {b.enabled === false && <span className="text-[10px] font-bold text-gray-400 uppercase">Inactif</span>}
              {defaultBlock(b.id) && (
                <button type="button" onClick={() => resetBlock(i)} className={btnGhost}>Rétablir par défaut</button>
              )}
            </div>
            {b.id === "faq" ? (
              <FaqItems items={b.items || []} onChange={(items) => setBlock(i, { items })} />
            ) : (
              <textarea value={b.content || ""} onChange={(e) => setBlock(i, { content: e.target.value })}
                rows={Math.min(8, Math.max(3, (b.content || "").split("\n").length + 1))}
                className={`${inputCls} resize-y font-mono text-xs`} />
            )}
          </div>
        ))}
      </div>

      {/* Contexte automatique (lecture seule) */}
      <div className="bg-white rounded-xl border border-[rgba(13,110,187,0.12)] p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="font-semibold text-gray-900">Contexte automatique</p>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Recalculé à chaque conversation : coordonnées, formations publiées, recrutements visibles, bénévole du mois. Jamais modifiable à la main.
            </p>
          </div>
          <button type="button" onClick={() => loadPreview(form)} disabled={previewing}
            className="text-sm text-[#0D6EBB] hover:text-[#0DBD9F] transition-colors disabled:opacity-50">
            {previewing ? "Calcul…" : "Actualiser"}
          </button>
        </div>
        {previewErr && <p className="text-sm text-red-500 bg-red-50 rounded-xl px-4 py-2">{previewErr}</p>}
        {preview && (
          <>
            <pre className="text-xs text-gray-700 bg-[#f7faff] rounded-xl p-4 whitespace-pre-wrap max-h-72 overflow-y-auto border border-[rgba(13,110,187,0.08)]">
              {preview.autoContext || "(vide — aucune donnée publiée pour le moment)"}
            </pre>
            <p className={`text-xs mt-3 font-semibold ${tooLong ? "text-amber-600" : "text-gray-400"}`}>
              Prompt complet : {size.toLocaleString("fr-FR")} caractères
              {tooLong ? " — long : envisagez de désactiver ou raccourcir certains blocs." : ""}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
