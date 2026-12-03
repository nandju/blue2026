"use client";
import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { addChatUser, getChatUserBySession, addChatMessage } from "@/lib/store";
import { useSiteSettings } from "@/components/SiteContentProvider";
import { ONBOARDING_KEYS, pathMatches, fillTemplate } from "@/lib/mrblueModel";
import Icon from "@/components/ui/Icon";
import { SiteLogo } from "@/components/BrandLogo";

const SESSION_KEY = "mr_blue_session";

function genSession() {
  return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// Textes de repli si les réglages ne sont pas encore chargés.
const FALLBACK_QUESTIONS = {
  lastName: { ask: "Quel est votre nom de famille ?", placeholder: "Votre nom de famille..." },
  firstName: { ask: "Merci {reponse} ! Quel est votre prénom ?", placeholder: "Votre prénom..." },
  age: { ask: "Quel est votre âge ?", placeholder: "Votre âge..." },
  location: { ask: "Dans quelle ville ou commune habitez-vous ?", placeholder: "Votre ville / commune..." },
  job: { ask: "Quelle est votre profession ou fonction ?", placeholder: "Votre profession..." },
  isMember: { ask: "Êtes-vous déjà membre de BLUE ? (oui/non)", placeholder: "oui ou non..." },
  motivation: { ask: "Quelle est votre motivation aujourd'hui ?", placeholder: "Votre motivation..." },
};
const FALLBACK_WELCOME =
  "Bonjour 👋 et bienvenue chez BLUE.\n\nJe suis MR BLUE, votre assistant et bibliothèque vivante de BLUE.\n\nAvant de poursuivre, j'aimerais apprendre à vous connaître afin de mieux vous accompagner.";
const FALLBACK_SUGGESTIONS = [
  "Comment devenir bénévole ?",
  "Quelles sont vos formations ?",
  "Quels sont vos projets ?",
  "Comment vous contacter ?",
];

const formatText = (text) => {
  if (!text) return null;
  return text.split("\n").map((line, i, arr) => (
    <span key={i}>
      {line.split(/(https?:\/\/[^\s]+|\/[\w\-/]*|\*\*[^*]+\*\*)/g).map((part, j) => {
        // Les URL ne s'affichent jamais en clair : bouton « Ouvrir le lien ».
        if (/^https?:\/\//.test(part)) {
          return (
            <a key={j} href={part} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 mt-1 mb-0.5 px-3 py-1 rounded-lg bg-[rgb(var(--color-primary-rgb)/0.08)] text-[var(--color-primary)] text-xs font-semibold hover:bg-[rgb(var(--color-primary-rgb)/0.16)] transition-colors">
              Ouvrir le lien <Icon name="arrow-up-right" size={12} />
            </a>
          );
        }
        // Liens internes /... : même onglet.
        if (/^\/[\w\-/]+$/.test(part)) {
          return (
            <a key={j} href={part}
              className="inline-flex items-center gap-1 mt-1 mb-0.5 px-3 py-1 rounded-lg bg-[rgb(var(--color-primary-rgb)/0.08)] text-[var(--color-primary)] text-xs font-semibold hover:bg-[rgb(var(--color-primary-rgb)/0.16)] transition-colors">
              Ouvrir le lien <Icon name="arrow-up-right" size={12} />
            </a>
          );
        }
        if (/^\*\*[^*]+\*\*$/.test(part)) {
          return <strong key={j}>{part.slice(2, -2)}</strong>;
        }
        return part;
      })}
      {i < arr.length - 1 && <br />}
    </span>
  ));
};

export default function MrBlueChat() {
  const pathname = usePathname();
  const siteContact = useSiteSettings().contact || {};
  const cfg = useSiteSettings().mrblue || {};
  const questions = { ...FALLBACK_QUESTIONS, ...(cfg.questions || {}) };
  const steps = ONBOARDING_KEYS.map((key) => ({ key, ...(questions[key] || {}) }));
  const suggestions = (cfg.suggestions?.length ? cfg.suggestions : FALLBACK_SUGGESTIONS).slice(0, 10);
  const [isOpen,      setIsOpen]      = useState(false);
  const [messages,    setMessages]    = useState([]);
  const [step,        setStep]        = useState(0);

  const [onboardDone, setOnboardDone] = useState(false);
  const [userInfo,    setUserInfo]    = useState({ lastName: "", firstName: "", age: "", location: "", job: "", isMember: false, motivation: "" });
  const [localTyping, setLocalTyping] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [input,       setInput]       = useState("");

  const userIdRef   = useRef(null);
  const aiConvRef   = useRef([]);
  const initialized = useRef(false);
  const inputRef    = useRef(null);
  const endRef      = useRef(null);
  const abortRef    = useRef(null);

  const [sessionId] = useState(() => {
    if (typeof window === "undefined") return genSession();
    const s = sessionStorage.getItem(SESSION_KEY);
    if (s) return s;
    const id = genSession();
    sessionStorage.setItem(SESSION_KEY, id);
    return id;
  });

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, localTyping]);

  const uid = () => `${Date.now()}_${Math.random()}`;

  const pushMsg = (role, content, extra = {}) => {
    const msg = { id: uid(), role, content, time: new Date(), ...extra };
    setMessages((p) => [...p, msg]);
    return msg.id;
  };

  const botDelay = (text, delay = 800) =>
    new Promise((res) => {
      setLocalTyping(true);
      setTimeout(() => {
        setLocalTyping(false);
        pushMsg("assistant", text);
        res();
      }, delay);
    });

  useEffect(() => {
    if (!isOpen || initialized.current) return;
    initialized.current = true;
    const start = async () => {
      const existing = await getChatUserBySession(sessionId).catch(() => null);
      if (existing) {
        userIdRef.current = existing.id;
        setUserInfo({ lastName: existing.lastName, firstName: existing.firstName, age: existing.age, location: existing.location, job: existing.job, isMember: existing.isMember || false, motivation: existing.motivation });
        setOnboardDone(true);
        await botDelay(
          fillTemplate(cfg.welcomeBack || "Bon retour {prénom} ! 👋\n\nJe suis MR BLUE, votre assistant officiel BLUE.\nComment puis-je vous aider aujourd'hui ?", existing),
          600
        );
      } else {
        await botDelay(cfg.welcome || FALLBACK_WELCOME, 600);
        await botDelay(steps[0]?.ask || FALLBACK_QUESTIONS.lastName.ask, 400);
      }
    };
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) setTimeout(() => inputRef.current?.focus(), 350);
  }, [isOpen]);

  const handleOnboarding = async (val, info) => {
    const s = steps[step];
    let processedVal = val;
    if (s.key === "isMember") {
      processedVal = val.toLowerCase().includes("oui") ? true : false;
    }
    const newInfo = { ...info, [s.key]: processedVal };
    setUserInfo(newInfo);

    if (step < steps.length - 1) {
      setStep((n) => n + 1);
      const next = steps[step + 1];
      await botDelay(fillTemplate(next?.ask || "", { answer: val, firstName: newInfo.firstName }));
    } else {
      setStep((n) => n + 1);
      const uid2 = await addChatUser({ ...newInfo, sessionId }).catch(() => null);
      userIdRef.current = uid2?.id || uid2;
      const thanks = newInfo.isMember
        ? cfg.thanksMember || "Merci beaucoup {prénom} ! 🙏\n\nBienvenue parmi nous !\n\nComment puis-je vous aider aujourd'hui ?"
        : cfg.thanksVisitor || "Merci beaucoup {prénom} ! 🙏\n\nJe suis ravi de vous accueillir !\n\nComment puis-je vous aider aujourd'hui ?";
      await botDelay(fillTemplate(thanks, newInfo), 1000);
      if (!newInfo.isMember) {
        setTimeout(() => {
          setMessages((p) => [...p, { id: uid(), role: "assistant", content: "Toutes nos candidatures passent par la page Recrutement :", time: new Date(), recruitLink: true }]);
        }, 2400);
      }
      setOnboardDone(true);
    }
  };

  const streamAI = async (userMessage, info) => {
    setIsStreaming(true);
    const msgId = uid();
    setMessages((p) => [...p, { id: msgId, role: "assistant", content: "", time: new Date(), streaming: true }]);

    aiConvRef.current = [...aiConvRef.current, { role: "user", content: userMessage }];

    try {
      abortRef.current = new AbortController();
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: aiConvRef.current, sessionId }),
        signal: abortRef.current.signal,
      });
      if (!resp.ok) throw new Error("API error");

      const reader  = resp.body.getReader();
      const decoder = new TextDecoder();
      let aiText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        aiText += decoder.decode(value, { stream: true });
        setMessages((p) => p.map((m) => m.id === msgId ? { ...m, content: aiText } : m));
      }

      setMessages((p) => p.map((m) => m.id === msgId ? { ...m, streaming: false } : m));
      aiConvRef.current = [...aiConvRef.current, { role: "assistant", content: aiText }];
      if (userIdRef.current) addChatMessage(userIdRef.current, userMessage, aiText, sessionId).catch(() => {});

    } catch (e) {
      if (e.name !== "AbortError") {
        const contactLines = [
          siteContact.email ? `📧 ${siteContact.email}` : null,
          siteContact.phones?.[0] ? `📞 ${siteContact.phones[0]}` : null,
        ].filter(Boolean).join("\n");
        const fallback = cfg.unavailableMessage
          || `Désolé, je rencontre un problème technique.${contactLines ? `\nContactez-nous directement :\n${contactLines}` : ""}`;
        setMessages((p) => p.map((m) => m.id === msgId ? { ...m, content: fallback, streaming: false } : m));
      }
    } finally {
      setIsStreaming(false);
    }
  };

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed || localTyping || isStreaming) return;
    const snap = { ...userInfo };
    setInput("");
    pushMsg("user", trimmed);
    if (!onboardDone) {
      handleOnboarding(trimmed, snap);
    } else {
      streamAI(trimmed, snap);
    }
  };

  const handleKey = (e) => {
    e.stopPropagation();
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const placeholder = onboardDone
    ? "Posez votre question à MR BLUE..."
    : (steps[Math.min(step, steps.length - 1)]?.placeholder || "Votre réponse...");

  const showDots = localTyping || (isStreaming && messages.length > 0 && messages[messages.length - 1]?.role === "user");
  const showSuggestions = onboardDone && !localTyping && !isStreaming && suggestions.length > 0 && messages.length > 0 && messages[messages.length - 1]?.role === "assistant" && aiConvRef.current.length === 0;

  const sendSuggestion = (text) => {
    if (localTyping || isStreaming) return;
    pushMsg("user", text);
    streamAI(text, { ...userInfo });
  };

  // Bulle masquée : interrupteur global ou page exclue par les réglages.
  if (cfg.bubbleEnabled === false || pathMatches(cfg.hiddenPaths, pathname)) return null;

  return (
    <>
      <motion.button
        onClick={() => setIsOpen((o) => !o)}
        className="fixed bottom-6 right-6 z-[100] w-16 h-16 rounded-full bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-secondary)] text-white shadow-2xl flex items-center justify-center"
        whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.95 }}
        aria-label="Ouvrir MR BLUE">
        {!isOpen && (
          <motion.span
            className="absolute inset-0 rounded-full bg-[var(--color-primary)]"
            animate={{ scale: [1, 1.35], opacity: [0.4, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }}
          />
        )}
        <AnimatePresence mode="wait">
          {isOpen
            ? <motion.span key="x" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} className="relative flex"><Icon name="x" size={24} strokeWidth={2.25} /></motion.span>
            : <motion.span key="c" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="relative flex"><Icon name="message-circle" size={26} strokeWidth={2} /></motion.span>
          }
        </AnimatePresence>
      </motion.button>

      <AnimatePresence>
        {!isOpen && (
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0, transition: { delay: 2 } }}
            exit={{ opacity: 0, x: 20 }}
            className="fixed bottom-10 right-24 z-[99] bg-white text-[var(--color-primary)] text-xs font-semibold px-4 py-2 rounded-full shadow-lg border border-[rgb(var(--color-primary-rgb)/0.15)] pointer-events-none hidden md:block">
            Discutez avec MR BLUE
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 60, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 60, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            className="fixed bottom-24 right-6 z-[100] w-[360px] max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-[rgb(var(--color-primary-rgb)/0.15)]"
            style={{ height: "520px" }}>

            {/* Header */}
            <div className="relative bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-primary-dark)] px-5 py-4 flex items-center gap-3 flex-shrink-0 overflow-hidden">
              <motion.div
                className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-[var(--color-secondary)] opacity-20"
                animate={{ scale: [1, 1.2, 1] }}
                transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
              />
              <motion.div
                animate={{ y: [0, -3, 0] }}
                transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}>
                <SiteLogo size={40} variant="chat" className="shadow-md" />
              </motion.div>
              <div className="relative">
                <p className="text-white font-bold text-sm">MR BLUE</p>
                <p className="text-blue-200 text-xs">Assistant officiel BLUE</p>
              </div>
              <div className="relative ml-auto flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--color-secondary)] animate-pulse inline-block" />
                <span className="text-white text-xs">En ligne</span>
              </div>
            </div>

            {/* Onboarding progress */}
            {!onboardDone && (
              <div className="h-1 bg-[rgb(var(--color-primary-rgb)/0.1)] flex-shrink-0">
                <motion.div
                  className="h-full bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)]"
                  initial={{ width: 0 }}
                  animate={{ width: `${(step / steps.length) * 100}%` }}
                  transition={{ type: "spring", stiffness: 120, damping: 20 }}
                />
              </div>
            )}

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#f7faff]">
              {messages.map((msg) => (
                <motion.div key={msg.id}
                  initial={{ opacity: 0, y: 14, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: "spring", stiffness: 260, damping: 22 }}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-dark)] text-white rounded-br-sm shadow-md"
                      : "bg-white text-gray-800 rounded-bl-sm shadow-sm border border-[rgb(var(--color-primary-rgb)/0.08)]"
                  }`}>
                    {msg.recruitLink ? (
                      <div>
                        {formatText(msg.content)}
                        <Link href="/recrutement"
                          className="mt-2 flex items-center gap-2 bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)] text-white rounded-xl px-3 py-2 text-xs font-semibold hover:opacity-90 transition-opacity">
                          <Icon name="megaphone" size={14} /> Voir les recrutements en cours
                        </Link>
                      </div>
                    ) : (
                      <>
                        {formatText(msg.content)}
                        {msg.streaming && msg.content && (
                          <span className="inline-block w-1.5 h-3.5 bg-[var(--color-primary)] ml-0.5 animate-pulse align-middle rounded-sm" />
                        )}
                      </>
                    )}
                  </div>
                </motion.div>
              ))}
              {showSuggestions && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex flex-wrap gap-2 pt-1">
                  {suggestions.map((s, i) => (
                    <motion.button
                      key={s}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: 0.15 + i * 0.08 }}
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => sendSuggestion(s)}
                      className="text-xs text-[var(--color-primary)] bg-white border border-[rgb(var(--color-primary-rgb)/0.25)] rounded-full px-3 py-1.5 hover:bg-[var(--color-primary)] hover:text-white transition-colors shadow-sm">
                      {s}
                    </motion.button>
                  ))}
                </motion.div>
              )}
              {showDots && (
                <div className="flex justify-start">
                  <div className="bg-white rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm border border-[rgb(var(--color-primary-rgb)/0.08)]">
                    <div className="flex gap-1 items-center h-4">
                      {[0, 1, 2].map((i) => (
                        <motion.div key={i} className="w-2 h-2 rounded-full bg-[var(--color-primary)]"
                          animate={{ y: [0, -4, 0] }} transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.15 }} />
                      ))}
                    </div>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {/* Input */}
            <div className="p-3 bg-white border-t border-[rgb(var(--color-primary-rgb)/0.1)] flex-shrink-0">
              <div className="flex items-center gap-2">
                <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKey}
                  placeholder={placeholder} disabled={localTyping || isStreaming}
                  className="flex-1 bg-[#f7faff] rounded-full px-4 py-2 text-sm outline-none border border-[rgb(var(--color-primary-rgb)/0.15)] focus:border-[var(--color-primary)] transition-colors disabled:opacity-60" />
                <motion.button onClick={handleSend} whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}
                  disabled={!input.trim() || localTyping || isStreaming}
                  className="w-10 h-10 rounded-full bg-[var(--color-primary)] text-white flex items-center justify-center disabled:opacity-40 transition-opacity flex-shrink-0">
                  <Icon name="send" size={18} strokeWidth={2.25} />
                </motion.button>
              </div>
              <p className="flex items-center justify-center gap-1 text-center text-[10px] text-gray-400 mt-2">Propulsé par BLUE <Icon name="waves" size={11} /> · IA</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
