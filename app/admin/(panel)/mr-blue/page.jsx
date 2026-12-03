"use client";
import { useState, useEffect, useCallback } from "react";
import Icon from "@/components/ui/Icon";
import { getAdminSettings, saveSiteSetting } from "@/lib/store";
import LastModified from "@/components/admin/LastModified";
import { btnPrimary } from "@/components/admin/ui";
import ConversationsPanel from "@/components/admin/mrblue/ConversationsPanel";
import KnowledgePanel from "@/components/admin/mrblue/KnowledgePanel";
import ChatSettingsPanel from "@/components/admin/mrblue/ChatSettingsPanel";
import TestChatPanel from "@/components/admin/mrblue/TestChatPanel";

const TABS = [
  { key: "conversations", label: "Conversations" },
  { key: "connaissances", label: "Connaissances" },
  { key: "reglages", label: "Réglages" },
  { key: "tester", label: "Tester" },
];

// MR BLUE piloté depuis l'admin : conversations réelles, base de
// connaissances, réglages du chat et bac à sable de test.
export default function MrBlueAdminPage() {
  const [tab, setTab] = useState("conversations");
  const [entry, setEntry] = useState(undefined); // entrée du réglage "mrblue"
  const [form, setForm] = useState(null);        // valeur complète en cours d'édition
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(() => {
    getAdminSettings()
      .then(({ settings }) => {
        setEntry(settings.mrblue);
        setForm((f) => f || settings.mrblue?.value || null);
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await saveSiteSetting("mrblue", form);
      setEntry(res);
      setForm(res.value);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const needsForm = tab === "connaissances" || tab === "reglages" || tab === "tester";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0D6EBB] to-[#0DBD9F] flex items-center justify-center text-white"><Icon name="bot" size={18} /></div>
          <h2 className="text-xl font-bold text-gray-900">MR BLUE</h2>
          {(tab === "connaissances" || tab === "reglages") && (
            <LastModified at={entry?.updatedAt} by={entry?.updatedBy} />
          )}
        </div>
        {(tab === "connaissances" || tab === "reglages") && form && (
          <button onClick={save} disabled={saving} className={btnPrimary}>
            {saving ? "Enregistrement…" : saved ? "Enregistré" : "Enregistrer"}
          </button>
        )}
      </div>

      {/* Onglets */}
      <div className="flex gap-1 mb-6 bg-white rounded-xl border border-[rgba(13,110,187,0.12)] p-1 w-fit">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
              tab === t.key ? "bg-[#0D6EBB] text-white" : "text-gray-500 hover:bg-[rgba(13,110,187,0.06)]"
            }`}>
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-500 bg-red-50 rounded-xl px-4 py-3 mb-4" role="alert">{error}</p>}

      {tab === "conversations" && <ConversationsPanel />}

      {needsForm && !form && !error && <div className="h-64 bg-white rounded-xl animate-pulse max-w-3xl" />}
      {needsForm && form && tab === "connaissances" && (
        <KnowledgePanel form={form} setForm={setForm} defaults={entry?.defaultValue} />
      )}
      {needsForm && form && tab === "reglages" && (
        <ChatSettingsPanel form={form} setForm={setForm} />
      )}
      {needsForm && form && tab === "tester" && (
        <TestChatPanel form={form} />
      )}
    </div>
  );
}
