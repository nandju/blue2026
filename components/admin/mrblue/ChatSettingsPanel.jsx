"use client";
import MoveButtons, { moveItem } from "@/components/admin/MoveButtons";
import Icon from "@/components/ui/Icon";
import { inputCls, labelCls } from "@/components/admin/ui";
import { ONBOARDING_KEYS, ONBOARDING_LABELS } from "@/lib/mrblueModel";

const field = (form, setForm) => (k, v) => setForm((f) => ({ ...f, chat: { ...f.chat, [k]: v } }));

// Onglet « Réglages » : visibilité de la bulle, textes d'accueil, questions
// d'accueil (clés fixes), suggestions, fournisseur/modèle IA et message
// d'indisponibilité.
export default function ChatSettingsPanel({ form, setForm }) {
  const set = field(form, setForm);
  const chat = form?.chat || {};
  const questions = chat.questions || {};
  const suggestions = chat.suggestions || [];

  const setQuestion = (key, k, v) =>
    set("questions", { ...questions, [key]: { ...(questions[key] || {}), [k]: v } });
  const setSuggestion = (i, v) => set("suggestions", suggestions.map((s, j) => (j === i ? v : s)));

  return (
    <div className="space-y-5 max-w-2xl">
      {/* Visibilité de la bulle */}
      <div className="bg-white rounded-xl border border-[rgba(13,110,187,0.12)] p-5 space-y-4">
        <p className="font-semibold text-gray-900">Bulle MR BLUE sur le site</p>
        <label className="flex items-center gap-3 cursor-pointer">
          <input type="checkbox" checked={chat.bubbleEnabled !== false}
            onChange={(e) => set("bubbleEnabled", e.target.checked)}
            className="w-4 h-4 accent-[#0D6EBB]" />
          <span className="text-sm text-gray-800">Afficher la bulle de discussion sur le site public</span>
        </label>
        <div>
          <label className={labelCls}>Pages où la bulle est masquée (un motif par ligne)</label>
          <textarea
            value={(chat.hiddenPaths || []).join("\n")}
            onChange={(e) => set("hiddenPaths", e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))}
            rows={3} placeholder={"/academy/*/payer\n/academy/connexion"}
            className={`${inputCls} font-mono text-xs`} />
          <p className="text-[11px] text-gray-400 mt-1">
            « * » remplace un segment d'adresse (ex. /academy/*/payer masque toutes les pages de paiement).
            Sans joker, le motif masque la page et ses sous-pages.
          </p>
        </div>
      </div>

      {/* Messages */}
      <div className="bg-white rounded-xl border border-[rgba(13,110,187,0.12)] p-5 space-y-4">
        <p className="font-semibold text-gray-900">Messages du chat</p>
        {[
          ["welcome", "Message d'accueil (premier contact)"],
          ["welcomeBack", "Message de retour (visiteur déjà connu)"],
          ["thanksMember", "Remerciement après l'accueil — membre"],
          ["thanksVisitor", "Remerciement après l'accueil — visiteur"],
        ].map(([k, label]) => (
          <div key={k}>
            <label className={labelCls}>{label}</label>
            <textarea value={chat[k] || ""} onChange={(e) => set(k, e.target.value)} rows={3}
              className={`${inputCls} resize-y`} />
          </div>
        ))}
        <p className="text-[11px] text-gray-400">
          Placeholders : {"{prénom}"} (prénom du visiteur), {"{reponse}"} (réponse à la question précédente).
        </p>
      </div>

      {/* Questions d'accueil */}
      <div className="bg-white rounded-xl border border-[rgba(13,110,187,0.12)] p-5 space-y-4">
        <div>
          <p className="font-semibold text-gray-900">Questions d'accueil</p>
          <p className="text-[11px] text-gray-400 mt-0.5">
            L'ordre et les clés sont fixes (profils enregistrés) ; seuls les textes sont modifiables.
          </p>
        </div>
        {ONBOARDING_KEYS.map((key) => (
          <div key={key} className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-start">
            <div>
              <label className={labelCls}>{ONBOARDING_LABELS[key] || key} — question</label>
              <input value={questions[key]?.ask || ""} onChange={(e) => setQuestion(key, "ask", e.target.value)}
                className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Placeholder</label>
              <input value={questions[key]?.placeholder || ""} onChange={(e) => setQuestion(key, "placeholder", e.target.value)}
                className={inputCls} />
            </div>
          </div>
        ))}
      </div>

      {/* Suggestions */}
      <div className="bg-white rounded-xl border border-[rgba(13,110,187,0.12)] p-5 space-y-3">
        <p className="font-semibold text-gray-900">Suggestions de questions</p>
        {suggestions.map((s, i) => (
          <div key={i} className="flex items-center gap-2">
            <MoveButtons index={i} length={suggestions.length} label="la suggestion"
              onMove={(a, b) => set("suggestions", moveItem(suggestions, a, b))} />
            <input value={s} onChange={(e) => setSuggestion(i, e.target.value)} className={inputCls} />
            <button type="button" onClick={() => set("suggestions", suggestions.filter((_, j) => j !== i))}
              className="text-red-400 hover:text-red-600 text-sm px-1" aria-label="Supprimer"><Icon name="x" size={14} /></button>
          </div>
        ))}
        {suggestions.length < 10 && (
          <button type="button" onClick={() => set("suggestions", [...suggestions, ""])}
            className="text-xs font-semibold text-[#0D6EBB] hover:text-[#0DBD9F]">
            + Ajouter une suggestion
          </button>
        )}
      </div>

      {/* Fournisseur IA */}
      <div className="bg-white rounded-xl border border-[rgba(13,110,187,0.12)] p-5 space-y-4">
        <div>
          <p className="font-semibold text-gray-900">IA du chat</p>
          <p className="text-[11px] text-gray-400 mt-0.5">
            Si le fournisseur principal échoue, le chat bascule automatiquement sur l'autre fournisseur configuré
            (clés GROQ_API_KEY et GEMINI_API_KEY).
          </p>
        </div>
        <div>
          <label className={labelCls}>Fournisseur principal</label>
          <select value={chat.provider || "groq"} onChange={(e) => set("provider", e.target.value)} className={inputCls}>
            <option value="groq">Groq</option>
            <option value="google">Google Gemini</option>
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Modèle Groq</label>
            <input value={chat.models?.groq || ""} onChange={(e) => set("models", { ...chat.models, groq: e.target.value })}
              placeholder="openai/gpt-oss-120b" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Modèle Gemini</label>
            <input value={chat.models?.google || ""} onChange={(e) => set("models", { ...chat.models, google: e.target.value })}
              placeholder="gemini-3.5-flash-lite" className={inputCls} />
          </div>
        </div>
        <p className="text-[11px] text-gray-400">Vide = variable d'environnement (GROQ_MODEL / GEMINI_MODEL) puis modèle par défaut.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Température ({chat.temperature ?? 0.7})</label>
            <input type="range" min="0" max="1" step="0.05" value={chat.temperature ?? 0.7}
              onChange={(e) => set("temperature", Number(e.target.value))}
              className="w-full accent-[#0D6EBB]" />
          </div>
          <div>
            <label className={labelCls}>Longueur max. de réponse (tokens)</label>
            <input type="number" min="100" max="4000" value={chat.maxTokens ?? 600}
              onChange={(e) => set("maxTokens", Number(e.target.value))} className={inputCls} />
          </div>
        </div>
      </div>

      {/* Indisponibilité */}
      <div className="bg-white rounded-xl border border-[rgba(13,110,187,0.12)] p-5">
        <label className={labelCls}>Message affiché si l'IA est indisponible</label>
        <textarea value={chat.unavailableMessage || ""} onChange={(e) => set("unavailableMessage", e.target.value)}
          rows={2} className={`${inputCls} resize-y`} />
      </div>
    </div>
  );
}
