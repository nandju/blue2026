import { chat } from "@/lib/data";
import { chatRequestSchema, SETTING_SCHEMAS } from "@/lib/validation";
import { apiHandler, getClientIp } from "@/lib/apiHandler";
import { getAdminSession } from "@/lib/apiAuth";
import { getSetting } from "@/lib/siteSettings.server";
import { rateLimitHit } from "@/lib/rateLimit";
import {
  buildAutoContext,
  buildSystemPrompt,
  chatCandidates,
  streamChatWithFallback,
} from "@/lib/ai/mrblue.server";

export const maxDuration = 60;

// Protection du chat public : 20 messages / 10 min par session ET par IP.
const CHAT_LIMIT = { limit: 20, windowMs: 10 * 60 * 1000 };
const MAX_USER_CHARS = 1000; // longueur max d'un message utilisateur
const HISTORY_LIMIT = 20; // derniers messages envoyés à l'IA

const textResponse = (text, status = 200) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

const streamResponse = (textStream) => {
  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of textStream) controller.enqueue(encoder.encode(chunk));
        controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
  });
  return new Response(readable, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
};

export const POST = apiHandler(async (req) => {
  let body;
  try {
    body = await req.json();
  } catch {
    return new Response("Requête invalide.", { status: 400 });
  }
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(`Requête invalide : ${parsed.error.issues[0]?.message || "données incorrectes"}.`, { status: 400 });
  }
  const { messages, sessionId, test, testProfile, overrides } = parsed.data;

  // Longueur max d'un message utilisateur (dernier message envoyé).
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (lastUser && lastUser.content.length > MAX_USER_CHARS) {
    return new Response(`Message trop long : ${MAX_USER_CHARS} caractères maximum.`, { status: 400 });
  }

  // Mode test : réservé à l'admin (onglet « Tester »), aucune persistance ni
  // comptage ; les réglages en cours d'édition (overrides) sont utilisés.
  const admin = test ? await getAdminSession() : null;
  if (test && !admin) {
    return new Response("Session admin requise pour le mode test.", { status: 401 });
  }

  // Limite de débit (le mode test admin est exempt).
  if (!test) {
    const ip = getClientIp(req);
    const checks = await Promise.all([
      rateLimitHit(`chat:ip:${ip}`, CHAT_LIMIT),
      ...(sessionId ? [rateLimitHit(`chat:sess:${sessionId}`, CHAT_LIMIT)] : []),
    ]);
    if (checks.some((c) => !c.allowed)) {
      return textResponse("Vous envoyez beaucoup de messages, réessayez dans quelques minutes. 🙏");
    }
  }

  // Réglages MR BLUE : valeur enregistrée, ou version en cours d'édition en
  // mode test (validée par le même schéma zod).
  const { value: saved } = await getSetting("mrblue");
  let mrblue = saved;
  if (test && overrides) {
    const clean = SETTING_SCHEMAS.mrblue.safeParse(overrides);
    if (clean.success) mrblue = clean.data;
  }
  const chatCfg = mrblue?.chat || {};

  // Profil : relu côté serveur depuis la session — jamais pris du navigateur
  // (sauf profil fictif en mode test admin).
  let userInfo = null;
  if (test) {
    userInfo = testProfile || null;
  } else if (sessionId) {
    try {
      userInfo = await chat.getUserBySession(sessionId);
    } catch {
      userInfo = null;
    }
  }

  const [autoContext] = await Promise.all([buildAutoContext()]);
  const system = buildSystemPrompt({ mrblue, autoContext, userInfo });

  const candidates = chatCandidates(chatCfg);
  if (!candidates.length) {
    return textResponse(chatCfg.unavailableMessage || "MR BLUE est momentanément indisponible.");
  }

  // Historique limité aux derniers messages.
  const history = messages.slice(-HISTORY_LIMIT);

  const outcome = await streamChatWithFallback(candidates, {
    system,
    messages: history,
    temperature: chatCfg.temperature ?? 0.7,
    maxOutputTokens: chatCfg.maxTokens ?? 600,
  });

  if (!outcome.textStream) {
    return textResponse(chatCfg.unavailableMessage || "MR BLUE est momentanément indisponible.");
  }
  return streamResponse(outcome.textStream);
});
