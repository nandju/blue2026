"use client";
import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { inputCls, btnSecondary } from "@/components/admin/ui";

const PROFILES = [
  { key: "visitor", label: "Nouveau visiteur", info: { isMember: false, firstName: "Awa", lastName: "Test", age: "24", location: "Yopougon", job: "Étudiante", motivation: "Découvrir BLUE" } },
  { key: "member", label: "Membre BLUE", info: { isMember: true, firstName: "Jean", lastName: "Test", age: "30", location: "Cocody", job: "Commerçant", motivation: "Infos sur les activités" } },
];

// Onglet « Tester » : conversation réelle avec l'IA en utilisant les réglages
// EN COURS D'ÉDITION (non enregistrés) et un profil fictif. Rien n'est
// enregistré dans les conversations ni compté dans les statistiques.
export default function TestChatPanel({ form }) {
  const [profileKey, setProfileKey] = useState("visitor");
  const [messages, setMessages] = useState([]);
  const [history, setHistory] = useState([]); // [{role,content}] envoyé à l'IA
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const endRef = useRef(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const reset = () => { setMessages([]); setHistory([]); };

  const send = async () => {
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");
    const nextHistory = [...history, { role: "user", content: text }];
    setHistory(nextHistory);
    const msgId = `${Date.now()}`;
    setMessages((p) => [...p, { id: `u${msgId}`, role: "user", content: text }, { id: msgId, role: "assistant", content: "", streaming: true }]);
    setStreaming(true);
    try {
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextHistory,
          test: true,
          testProfile: PROFILES.find((p) => p.key === profileKey)?.info || null,
          overrides: form,
        }),
      });
      if (!resp.ok) throw new Error(`Erreur ${resp.status}`);
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let aiText = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        aiText += decoder.decode(value, { stream: true });
        setMessages((p) => p.map((m) => (m.id === msgId ? { ...m, content: aiText } : m)));
      }
      setHistory((h) => [...h, { role: "assistant", content: aiText }]);
    } catch (e) {
      setMessages((p) => p.map((m) => (m.id === msgId ? { ...m, content: `⚠️ ${e.message}` } : m)));
    } finally {
      setMessages((p) => p.map((m) => (m.id === msgId ? { ...m, streaming: false } : m)));
      setStreaming(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-800">
        Mode test : MR BLUE utilise les connaissances et réglages <strong>en cours d'édition</strong>
        (même non enregistrés) avec un profil fictif. Rien n'est conservé ni compté dans les statistiques.
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm font-medium text-gray-700">Profil fictif :</label>
        <div className="flex gap-2">
          {PROFILES.map((p) => (
            <button key={p.key} onClick={() => { setProfileKey(p.key); reset(); }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                profileKey === p.key ? "bg-[#0D6EBB] text-white" : "bg-white text-gray-600 border border-[rgba(13,110,187,0.2)]"
              }`}>
              {p.label}
            </button>
          ))}
        </div>
        <button onClick={reset} className={`${btnSecondary} ml-auto`}>Réinitialiser</button>
      </div>

      {/* Fenêtre de chat */}
      <div className="bg-white rounded-2xl border border-[rgba(13,110,187,0.12)] overflow-hidden flex flex-col" style={{ height: "460px" }}>
        <div className="bg-gradient-to-r from-[#0D6EBB] to-[#0DBD9F] px-4 py-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-[#0D6EBB] font-bold text-xs">MB</div>
          <div>
            <p className="text-white font-bold text-sm">MR BLUE — test</p>
            <p className="text-blue-100 text-[11px]">Profil : {PROFILES.find((p) => p.key === profileKey)?.label}</p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#f7faff]">
          {messages.length === 0 && (
            <p className="text-center text-xs text-gray-400 pt-16">
              Posez une question — la réponse utilise vos modifications non enregistrées.
            </p>
          )}
          <AnimatePresence>
            {messages.map((m) => (
              <motion.div key={m.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === "user"
                    ? "bg-gradient-to-br from-[#0D6EBB] to-[#095a9c] text-white rounded-br-sm"
                    : "bg-white text-gray-800 rounded-bl-sm shadow-sm border border-[rgba(13,110,187,0.08)]"
                }`}>
                  {m.content}
                  {m.streaming && <span className="inline-block w-1.5 h-3.5 bg-[#0D6EBB] ml-0.5 animate-pulse align-middle rounded-sm" />}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          <div ref={endRef} />
        </div>
        <div className="p-3 bg-white border-t border-[rgba(13,110,187,0.1)] flex items-center gap-2">
          <input value={input} onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Votre question de test..." disabled={streaming}
            className={`${inputCls} rounded-full`} />
          <button onClick={send} disabled={!input.trim() || streaming}
            className="w-10 h-10 rounded-full bg-[#0D6EBB] text-white flex items-center justify-center disabled:opacity-40 flex-shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
