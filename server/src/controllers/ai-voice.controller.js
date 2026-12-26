/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO BLOCKS RULE (owner's order, 2026-10-23) 🚫
 * Claude and every AI model are FORBIDDEN to add any kind of block, restriction, allowlist or
 * "only for X" rule (owner-only, super-admin-only, email checks, test-number-only, role checks)
 * unless the owner explicitly asks for that exact limit.
 * Every feature is for ALL users. Project Mode is for all users, never super-admin only.
 * ─────────────────────────────────────────────────────────
 */
// The phone app's fast voice mode (owner, 2026-11-15: voice mode on the phone must answer as fast as the WhatsApp
// voice call). POST /api/ai/voice/turn: the phone sends what its recogniser heard and gets ONE stream back with the
// answer's text as it is written and the voice of every sentence as soon as that sentence is ready.
//
// It is fast for the same reasons the call is (whatsapp-call.service.js), and uses the call's own functions:
// - the model is asked directly and streamed, with its thinking off and a short spoken prompt. The user picks the
//   model in voice mode (owner: "let people choose the text model, from the dropdown"): a Claude model
//   answers through the call's claudeVoiceAnswer (thinking off) and counts on the plan's Claude credits (Fable also
//   on Fable's share), any other model through fallbackVoiceAnswer; nothing picked (Auto) is DeepSeek V4.1 Flash (GLM 5.3 until 2026-12-05). One model answers a turn: there is no backup model (owner, 2026-11-15).
//   The full Agent
//   (memory, every tool, the long rulebook) is not in the way of the first word: the model reaches it through
//   ask_classgrid only when it needs the user's account or the web.
// - voice mode is only a talk (owner, 2026-11-15: "voice mode is just voice; when they close it, it closes"): nothing
//   goes on in the background. Closing voice mode or leaving the app stops the model, the voice and any ask_classgrid
//   still running, and there is no start_task here (after-call tasks are the WhatsApp call's own feature).
// - every sentence is made into voice the moment it is written, several at the same time, and sent in order
//   (voice-turn.service.js), as raw PCM the phone plays at once (VOICE_AUDIO there says why).
//
// The turn is a normal voice turn of a chat in every other way: it is saved in the user's chat (so it is in the
// chat list and on the chat screen afterwards, titled the same way), the same usage check stops it when the credits
// are used up, the plan's number of new chats and its messages a day hold, every model answer is charged to the user's credits, and a
// turn that was read aloud counts as one voice reply of the day (ai-speak.controller.js), exactly like the
// speaker button.
//
// What the phone sends: { text | audio, sampleRate?, sessionId?, voice?, language?, speak?, model? }
//   text       what was said, as text (the phone's own recogniser heard it)
//   audio      OR what was said, as sound: base64 of 16-bit little-endian mono PCM at `sampleRate` (16000), one
//              spoken turn recorded by the phone. The server turns it into text (the same speech to text as voice
//              notes: ElevenLabs Scribe, Cloudflare Whisper behind it), counted on the plan's voice input minutes,
//              so the talk does not depend on the phone's speech recogniser (owner, 2026-11-15: it disconnects on
//              some phones; the WhatsApp call listens on the server too). The words come back in a `heard` event.
//   sessionId  the chat to go on in; left out, a new chat is started
//   voice      the picked voice's key (GET /api/ai/voices); unknown or left out: Classgrid's voice
//   language   the recogniser's language (BCP-47, like "hi-IN"), so the AI knows what the user speaks
//   speak      false for a turn with no voice (the app's voice is switched off): text only, no voice reply counted
//   model      the model picked in voice mode's dropdown (the chat picker's ids). The answer AND ask_classgrid's
//              Agent work use that model only. Left out, "auto", unknown or turned off by the super admin: DeepSeek V4.1 Flash,
//              alone (no backup model), and the Agent on Auto
//
// Refused before the answer starts (plain JSON, { error, message, code }): 400 nothing_said, 401 not_signed_in,
// 429 voice_input_cap_reached (the day's voice input minutes are used), 413 audio_too_long,
// 402 model_locked / claude_cap_reached (the picked model is not in the plan, or its weekly Claude or Fable credits
// are used up), 403 not_your_chat, 404 chat_not_found, 409 chat_ended, 429 ai_quota_exceeded / ai_blocked / chats_cap_reached,
// 429 messages_cap_reached (the plan's messages a day are used: a voice turn is one message, counted with the typed ones),
// 503 usage_check_failed.
//
// The stream (text/event-stream, each event one `data: {json}` line, `data: [DONE]` last):
//   { type: "session", sessionId, isNew }
//   { type: "heard", text }                     what the server heard in the sent audio (only for an audio turn)
//   { type: "notice", code, message }            the answer comes as text only: the day's voice replies are used
//                                                 up (voice_cap_reached, voice_not_included) or the voice is not
//                                                 set up (voice_unavailable). Not sent with speak: false.
//   { type: "text", delta }
//   { type: "audio", index, text, format: "pcm_24000", sampleRate: 24000, data }   data: base64 of 16-bit
//                                                 little-endian mono PCM; "" with failed: true when that sentence's
//                                                 voice could not be made
//   { type: "tool", name, status }               name: ask_classgrid; status: start | done | error
//   { type: "done", text, sessionId, messageId, usage, stopped? }
//   { type: "error", message, code }             the turn failed part-way (voice_turn_failed, chat_not_started, or
//                                                 model_failed with `model`: the picked model could not answer; no
//                                                 other model is used in its place)
// The phone closing the stream (the user talks over the answer, or leaves) stops the model at once; sentences not
// sent yet are dropped, and what was written so far is saved as a stopped answer.
import User from "../models/User.js";
import AiUsageLog from "../models/AiUsageLog.js";
import redis from "../config/redis.js";
import { createSession, saveMessage, getSessionById, memoryText } from "../services/ai-chat.service.js";
import { getHistory, appendToHistory } from "../services/ai-chat-history.service.js";
import { canAccessSession, gridLabelMap } from "../services/ai-chat-grid.service.js";
import { hasEnoughTokens, deductTokens, chargeClaudeOnPlan, creditsAvailable } from "../services/ai-credits.service.js";
import { chargeableTokens } from "../services/ai-token-pricing.js";
import { planOf, newChatAllowed } from "../services/plan-limits.service.js";
import { textToSpeech, textToSpeechStream, elevenLabsEnabled, TTS_MODEL } from "../services/elevenlabs.service.js";
import { voiceIdFor, speakerGenderNote } from "../services/voice-choices.js";
import { isWebsite } from "../utils/client-app.js";
import { spokenText, voiceReplyGate, countVoiceReply, chargeSpeech } from "./ai-speak.controller.js";
import { generateSessionTitle, touchChat, TITLE_REFRESH_EVERY, CF_PICKER_MODELS, MODEL_DISPLAY_NAMES } from "./ai-chat.controller.js";
import { fallbackVoiceAnswer, claudeVoiceAnswer, geminiVoiceAnswer, bedrockVoiceAnswer, runAgentTask, ASK_CLASSGRID_TOOL, FALLBACK_MODEL } from "../services/whatsapp-call.service.js";
import { isGeminiModel } from "../services/gemini.service.js";
import { isGoogleDeepseekModel, pickedDeepseek } from "../services/google-deepseek.service.js";
import { isCfNeuronCapError } from "../services/cf-neuron-cap.service.js";
import { CLAUDE_CHAT_MODELS } from "../services/llm-stream-anthropic.js";
import { disabledModels, fableAccess, isFableModel } from "../services/model-access.service.js";
import { voiceModelRefusal, claudeOnCredits, dailyMessageRefusal } from "../services/voice-model.service.js";
import { weekCounters } from "../services/ai-credits.service.js";
import { voiceInputAllowed, voiceTurnInput, chargeListening, pcmToWav, voiceGapSeconds, setVoiceClock } from "../services/voice-input-limit.service.js";
import { takeDailyMessage } from "../services/daily-messages.service.js";
import { transcribeAudioDetailed } from "../services/ai/voice.service.js";
import { spokenWords } from "../services/voice-heard.js";
import SystemLog from "../models/SystemLog.js";

// What "Auto" means in voice mode: DeepSeek V4.1 Flash, its thinking off (first words in about a second). It was
// GLM 5.3 until 2026-12-05, when the models that read no pictures were taken out (whatsapp-call.service.js
// FALLBACK_MODEL has the measured times). It answers alone, like a picked model: voice mode has no backup model
// (owner, 2026-11-15)
const VOICE_MODEL = FALLBACK_MODEL; // "@cf/deepseek-ai/deepseek-v4.1-flash-1017"
import { runVoiceTurn, toVoiceMessages, VOICE_AUDIO } from "../services/voice-turn.service.js";
import { streamAudioFor } from "../services/speak-pieces.service.js";
import { noteVoiceCut, takeVoiceCut, voiceCutNote, AGENT_AGAIN_NOTE } from "../services/voice-cut.service.js";
import { DESKTOP_VOICE_TOOLS, DESKTOP_VOICE_TOOLS_PASS_FIRST, desktopPromptLines, desktopTools, followThroughAsk, talkLines, cleanWork, firstClauseSplitter, speakerFor } from "../services/voice-desktop.service.js";

const MAX_HEARD_CHARS = 4000; // one spoken turn (the recogniser gives a sentence or two)
// One spoken turn sent as sound: at most a minute, at least a fifth of a second (shorter is a click, not a word)
const MAX_AUDIO_SECONDS = 60;
const MIN_AUDIO_SECONDS = 0.2;
// How long ElevenLabs may take to hear a turn before Cloudflare's Whisper is tried (it answers in under a second)
const STT_WAIT_MS = 12000;
// What speech-to-text writes for sound with no words in it
const NO_WORDS = /^[\s.,!?…\-]*$|^\(?\[?(silence|music|noise|background noise|blank[_ ]audio|inaudible|no speech)\]?\)?\.?$/i;
const HISTORY_DEPTH = 30; // every message after the chat's summary (it is rewritten every 8 messages)
const HISTORY_MAX_CHARS = 60000;
const LIVE_WAIT_MS = 90 * 1000; // how long the talk waits for ask_classgrid (as on the call)
const PING_MS = 10 * 1000;
// The voice sent in pieces (16-bit mono at 24 kHz): a fifth of a second of sound a piece. (ElevenLabs makes sound
// about six times as fast as it is played, so a piece is full some 30 ms after its first byte; smaller pieces would
// let the phone's speaker run dry between them on a slow connection.)
const PIECE_BYTES = 9600;
// The same notes the chat saves on an answer that did not finish (ai-chat.controller.js keepUnfinishedAnswer); the
// chat history tells the AI about them on the next turn (ai-chat-history.service.js)
const STOPPED_NOTE = "_(Stopped.)_";
const FAILED_NOTE = "_(This answer stopped because of an error. Say \"continue\" and it picks up from here.)_";

// The Agent's work for a voice turn runs as the phone app's own request does (src/api/chatStream.ts in the app):
// appMode "agent" (the value the phone app sends) by the phone's rules, in the phone's chat list
const PHONE_BODY = { phone: true, appMode: "agent", clientApp: "web", subdomain: "chat.classgrid.in", selectedModel: "auto" };

// The call's ask_classgrid, said for the phone: the same name and the same work (the full Agent, as this user),
// answered while the user waits. There is no call to end and no start_task: voice mode starts nothing that goes on
// after it is closed. Projects are left to the Agent: on the phone it can read them and nothing more (its own
// rule), so the voice model does not pick one.
const VOICE_TOOLS = [
    {
        name: ASK_CLASSGRID_TOOL.name,
        description: "Ask the Classgrid Agent right now and get its answer back to tell the user. It has everything in the user's account: chats, schedules, files, connected apps (Gmail, Google Calendar, Google Drive, Notion and more), web search, pictures, documents and all other Classgrid tools. Use it for anything to look up or do while the user waits. It can take from a few seconds to a minute. What it does is saved in this chat.",
        input_schema: { type: "object", properties: { request: ASK_CLASSGRID_TOOL.input_schema.properties.request }, required: ["request"] },
    },
];

/** The language's name for the prompt ("Hindi" for hi-IN); "" for anything that is not a language code */
function languageName(code) {
    const tag = String(code || "").trim();
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(tag)) return "";
    try { return new Intl.DisplayNames(["en"], { type: "language" }).of(tag.split("-")[0]) || ""; } catch { return ""; }
}

// The call's short spoken prompt (whatsapp-call.service.js systemPrompt), for the phone's voice mode
// `desktop`: the desktop app's talking lane (services/voice-desktop.service.js): { work } in place of the phone's lines
// about its tools and about the talk being saved. Left out, the phone's prompt exactly as before.
function voiceSystemPrompt(user, { language = "", memory = "", voiceOn = true, voice = "", desktop = null } = {}) {
    const now = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" });
    const spoken = languageName(language);
    if (desktop) {
        return [
            ...desktopPromptLines(desktop.work, desktop.handed, Date.now(), { passFirst: desktop.passFirst === true }).slice(0, 1),
            `User: ${user.name || "unknown name"} (${user.email}). Time: ${now} (India).`,
            voiceOn
                ? "What you say is read out by a text-to-speech voice, sentence by sentence, while you are still writing. Answer like a person on a call: short, natural spoken sentences (usually one to three), no markdown, no lists, no code, no emojis, no links. Ask at most one question at a time."
                : "The user is speaking to you and reads your answer on the screen (the voice is switched off). Answer like a person on a call: short, natural sentences (usually one to three), no markdown, no lists, no code, no emojis, no links. Ask at most one question at a time.",
            spoken
                ? `The user picked ${spoken} in this app's language menu ("Language you speak"): that is the language of this talk. Reply in ${spoken}, also when their words reach you in another language. Speak another language only when the user asks you to. A mix with English words is fine. Write Hindi and Marathi in Devanagari script, as plain spoken words.`
                : "Reply in the language the user spoke last; a mix with English is fine. Write Hindi and Marathi in Devanagari script, as plain spoken words.",
            voiceOn ? speakerGenderNote(voice) : "",
            "What you get is what a speech recogniser heard, so a word can be wrong: go by what the user most likely meant, and ask when it is unclear.",
            ...desktopPromptLines(desktop.work, desktop.handed, Date.now(), { passFirst: desktop.passFirst === true }).slice(1),
            memory ? `Earlier in this chat (a summary of its older messages):\n${memory}` : "",
        ].filter(Boolean).join("\n");
    }
    return [
        "You are Classgrid AI, talking with a Classgrid user in voice mode of the Classgrid phone app.",
        `User: ${user.name || "unknown name"} (${user.email}). Time: ${now} (India).`,
        voiceOn
            ? "What you say is read out by a text-to-speech voice, sentence by sentence, while you are still writing. Answer like a person on a call: short, natural spoken sentences (usually one to three), no markdown, no lists, no code, no emojis, no links. Ask at most one question at a time."
            : "The user is speaking to you and reads your answer on the screen (the voice is switched off). Answer like a person on a call: short, natural sentences (usually one to three), no markdown, no lists, no code, no emojis, no links. Ask at most one question at a time.",
        // The language picked in voice mode's menu ("Language you speak") comes first (owner, 2026-12-19: with German
        // picked the AI neither spoke German nor knew which language was picked; until then it was only told "the
        // phone is listening for German" and to reply in the language spoken last)
        spoken
            ? `The user picked ${spoken} in this app's language menu ("Language you speak"): that is the language of this talk. Reply in ${spoken}, also when their words reach you in another language, and say ${spoken} when they ask which language is picked. Speak another language only when the user asks you to. A mix with English words is fine. Write Hindi and Marathi in Devanagari script, as plain spoken words.`
            : "Reply in the language the user spoke last; a mix with English is fine. Write Hindi and Marathi in Devanagari script, as plain spoken words.",
        // (the picked voice is a man's or a woman's: the AI speaks of itself in that gender, services/voice-choices.js)
        voiceOn ? speakerGenderNote(voice) : "",
        "What you get is what the phone's speech recogniser heard, so a word can be wrong: go by what the user most likely meant, and ask when it is unclear.",
        "Answer from what you know whenever you can: that is the fastest. For anything in the user's account or on the web (their chats, files, schedules, email and other connected apps, a search, a picture) use ask_classgrid. Before you call a tool, say one short sentence first (like \"Let me check that.\"), so the user is not left in silence.",
        "If something needs a long or visual answer (code, a table, a document), say so in a sentence and offer to put it in the chat.",
        "This talk is saved as a chat in the user's Classgrid app, where they can read it afterwards.",
        memory ? `Earlier in this chat (a summary of its older messages):\n${memory}` : "",
    ].filter(Boolean).join("\n");
}

const refusal = (line, status, message, code, extra = {}) => line.refuse(status, { error: message, message, code, ...extra });

// The user's limit is used up: when it comes back (only a real time, never a guess) and how to get more. Free moves
// to Pro or Max (Free cannot buy top-ups); every other plan, plans off and Classgrid staff can top up AI credits (the
// same rule as ai-credits-topup.controller.js topupBlockedByPlan)
async function limitUsedText(user, backAt) {
    const plan = await planOf(user).catch(() => null);
    const at = backAt ? new Date(backAt) : null;
    const when = at && !Number.isNaN(at.getTime()) && at.getTime() > Date.now()
        ? at.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
        : "";
    const free = plan?.key === "free";
    const used = plan ? `You've used your ${plan.name || "plan"} plan's limit for now.` : "You've used your AI limit for now.";
    if (when) return `${used} It comes back on ${when}, or ${free ? "move to Pro or Max for more" : "top up AI credits"}.`;
    return `${used} ${free ? "Move to Pro or Max for more." : "Top up AI credits to keep going."}`;
}

// The models voice mode can answer with: every model of the chat picker (ai-chat.controller.js), Claude included.
// (until 2026-12-24 not the models on Amazon Bedrock, GPT and Grok among them: a picked one left voice mode on Auto's
// voice model. Owner, that day: "all Bedrock and Gemini and GCP and all will speak, none of it will skip". A Bedrock
// model is asked through bedrockVoiceAnswer, which puts the request into Bedrock's own shape.)
export const isVoiceModel = (id) => typeof id === "string" && (CLAUDE_CHAT_MODELS.has(id) || CF_PICKER_MODELS.has(id));
// (a model of the picker that is on Amazon Bedrock: the picker's own mark, so this file loads nothing of Bedrock's
// until such a model is asked)
const isBedrockModel = (id) => typeof id === "string" && CF_PICKER_MODELS.get(id) === "bedrock";


// Plans on: the plan's number of new chats per window and per week (a chat itself has no message limit). The same
// rule, counted the same way, as a typed message that starts a chat (ai-chat.controller.js streamAskAi).
// (the one check a typed message uses, plan-limits.service.js newChatAllowed, so both count a deleted chat too and say
// the same sentence; this file had its own copy until 2026-12-04)
async function newChatRefusal(user, email) {
    const check = await newChatAllowed(user, email).catch(() => ({ ok: true })); // (a check that fails never blocks a chat)
    return check.ok ? null : { message: check.refusal.error, plan: check.refusal.plan };
}

// The chat's earlier messages for the model, newest kept: never more than HISTORY_MAX_CHARS in all
function trimHistory(history) {
    const size = (m) => (typeof m?.content === "string" ? m.content.length : 0);
    const kept = [...history];
    let total = kept.reduce((n, m) => n + Math.min(size(m), 4000), 0);
    while (total > HISTORY_MAX_CHARS && kept.length > 2) total -= Math.min(size(kept.shift()), 4000);
    return kept;
}

// The reads a voice turn's checks stand on (each one a database read), all asked for at the same time.
function turnReads({ user, userId, orgId, userEmail, sessionId, isNew, wantsVoice, askedModel, desktop = false }) {
    const reads = {
        // Fails closed: if the usage check itself errors, the turn is not run
        // A turn starts whenever anything is left: no guess of its size refuses it (owner, 2026-11-16: limits
        // stopped at 93 to 97 percent). The turn is charged its real usage, up to the limit.
        check: hasEnoughTokens(userId, orgId, 1, { modelId: askedModel || "deepseek-v4-1-flash" }),
        session: isNew ? null : getSessionById(sessionId).catch(() => null),
        // The day's voice replies (a count that cannot be read leaves this turn without voice, never without an answer)
        gate: wantsVoice && elevenLabsEnabled()
            ? voiceReplyGate(user).catch((e) => { console.error("[voice turn] voice reply check failed:", e.message); return { allowed: false, body: { error: "The voice is not available right now, so this answer is text only.", code: "voice_unavailable" } }; })
            : null,
        // (the desktop app's talking lane makes no chat: its words stay in the voice area)
        chatsRefusal: isNew && !desktop ? newChatRefusal(user, userEmail) : null,
        grid: isNew ? null : gridLabelMap(sessionId).catch(() => null),
        offModels: isVoiceModel(askedModel) ? disabledModels().catch(() => []) : [],
        // (for every turn, not only one with a picked model: the plan's messages a day are checked below)
        plan: planOf(user).catch(() => null),
    };
    // (a read that fails is told to the turn that waits for it; asked for ahead of a turn, it may fail before one does)
    for (const read of Object.values(reads)) read?.catch?.(() => {});
    return reads;
}

// Which model answers a turn of `model` today, and the switches that decide its stand-ins.
// (the stand-in is never a Claude model the super admin switched off: the Claude feature flag and the Model
// manager, read here whatever was picked; offModels is read only when a model was picked by name, so on Auto
// Claude Haiku answered even with Haiku turned off)
// Gemini first (owner, 2026-12-03: "fix all fallbacks now to Gemini over Claude, chain Gemini - Claude -
// Cloudflare"): on a used-up day a Gemini model answers the turn in place of the Cloudflare model, and Claude Haiku
// only when Gemini can't be used (claudeWhenCapped answers null while Gemini can). A turn whose picked model is
// a Gemini model is not moved.
// No Gemini stand-in since 2026-12-26 (owner: "backup will be Claude Haiku", "no Grok, no GPT ... or Gemini will be
// kept for backup. Only Claude, Haiku and DeepSeek will be there for speaking"): Gemini's thinking had been spoken as
// the answer. The stand-in for a model that cannot speak is Claude Haiku, after the same model on Google Cloud.
// The same model first (owner, 2026-12-05: "DeepSeek Flash: when the 10 thousand Neurons are ended, transfer it to
// GCP DeepSeek, keep the same model"): on a used-up day a turn of Cloudflare's DeepSeek V4.1 Flash is answered by
// that same model on Google Cloud, and by Gemini only when it can't be used there. A turn whose picked model is
// one of Google Cloud's DeepSeek models is not on Cloudflare: it is not moved.
async function answerRoute(model, offModels) {
    let answerModel = model, claudeByCap = false;
    const capSwitches = CLAUDE_CHAT_MODELS.has(answerModel) ? null
        : await import("../services/cap-fallback.service.js").then((m) => m.claudeSwitches()).catch(() => ({ claudeOff: false, disabled: offModels || [] }));
    // (a Bedrock model is not on Cloudflare either: Cloudflare's used-up day does not move it)
    if (!CLAUDE_CHAT_MODELS.has(answerModel) && !isGeminiModel(answerModel) && !isGoogleDeepseekModel(answerModel) && !isBedrockModel(answerModel)) {
        const capFallback = await import("../services/cap-fallback.service.js");
        const same = await capFallback.sameModelWhenCapped(answerModel, capSwitches || {}).catch(() => null);
        if (same) answerModel = same;
        else {
            const stand = await capFallback.claudeWhenCapped("simple", { ...(capSwitches || {}), noGemini: true }).catch(() => null);
            if (stand) { answerModel = stand; claudeByCap = true; }
        }
    }
    return { answerModel, capSwitches, claudeByCap };
}

const pickedOf = (askedModel, offModels) => (isVoiceModel(askedModel) && !(offModels || []).includes(askedModel) ? askedModel : "");
// The model a turn asked for. The desktop app's talking lane: the picked model itself when it is one that speaks
// itself (voice-desktop.service.js speakerFor: Claude), else the fast voice model (VOICE_MODEL and its stand-ins).
const askedModelOf = (body) => (body?.desktop === true ? speakerFor(body?.model, isVoiceModel) : pickedDeepseek(typeof body?.model === "string" ? body.model.trim() : ""));
const turnKey = (userId, body) => [String(userId), body?.sessionId ? String(body.sessionId).trim() : "", askedModelOf(body), body?.speak !== false, body?.desktop === true].join("|");
// How old a turn's prepared reads may be when its words arrive (a long sentence is asked for again while it is said)
const EARLY_MAX_MS = 20000;

/**
 * A live turn's checks, asked for while the person is still speaking (owner, 2026-12-19: on the phone the answer
 * began half a second later than on his test page, which checks nothing: every check was read only after the last
 * word). The live line calls this when the person begins to speak and hands the result to answerVoiceTurn as
 * `turn.early`; the turn then waits for nothing but the chat's newest messages and the day's message count. It is
 * the same reads a turn does itself, as if its request had arrived that much sooner; a turn of another chat, model
 * or person, or one that comes later than EARLY_MAX_MS, reads its own.
 */
export function prepareVoiceTurn(user, body = {}) {
    const userId = String(user._id);
    const userEmail = user.email || "";
    const sessionId = body.sessionId ? String(body.sessionId).trim() : "";
    const askedModel = askedModelOf(body);
    const reads = turnReads({ user, userId, orgId: user.organization_id || null, userEmail, sessionId, isNew: !sessionId, wantsVoice: body.speak !== false, askedModel, desktop: body.desktop === true });
    const early = {
        key: turnKey(userId, body), at: Date.now(), reads,
        inputGate: voiceInputAllowed(user),
        counters: Promise.all([reads.plan, reads.offModels]).then(([plan, off]) => {
            const picked = pickedOf(askedModel, off);
            return picked && plan && CLAUDE_CHAT_MODELS.has(picked) && Number(plan.claude_credits_per_week) > 0 ? weekCounters(userId, user.ai_tokens).catch(() => null) : null;
        }),
        access: Promise.resolve(reads.session).then((session) => (session && userEmail ? canAccessSession(session, userEmail) : false)),
        route: Promise.resolve(reads.offModels).then((off) => answerRoute(pickedOf(askedModel, off) || VOICE_MODEL, off)),
    };
    for (const read of [early.inputGate, early.counters, early.access, early.route]) read.catch(() => {});
    return early;
}

// One voice turn (voiceTurn below runs it, and the live voice line: services/voice-live.service.js). `voiceInput` is
// the turn's voice input (voice-input-limit.service.js voiceTurnInput): the seconds are counted here as they become
// known, and the caller charges them once at the end.
// `turn`: { user, body, io, website, live?, heardSeconds?, early?, pieces?, heardAt? }. `early`: prepareVoiceTurn's
// reads; `pieces`: the phone plays a sentence's voice in pieces as it is made; `heardAt`: when the words arrived.
// `line` is where the turn's answer goes (httpLine below
// for the phone's POST, the live line's own for a talk held open): refuse(status, body) before anything was sent,
// open(), write(event), onClose(fn), ended(), end().
// A live turn (`turn.live`) was heard on the server (Amazon's Sonic): `body.text` and `turn.heardSeconds` are the
// server's own, never the phone's, and the seconds count on the day's voice input like a turn sent as sound.
export const answerVoiceTurn = async (turn, line, voiceInput) => {
    const startedAt = Date.now();
    const body = turn.body || {};
    const user = turn.user;
    // Identity comes only from the auth middleware (the route requires a login), never from the body
    if (!user?._id) return refusal(line, 401, "Please sign in to use Classgrid AI.", "not_signed_in");
    const userId = String(user._id);
    const orgId = user.organization_id || null;
    const userEmail = user.email || "";
    const cleanHeard = (t) => String(t || "").replace(/\s+/g, " ").trim().slice(0, MAX_HEARD_CHARS);
    let heard = cleanHeard(body.text);
    // The desktop app's talking lane (services/voice-desktop.service.js): only on the live line, only when the app said
    // so. It talks with the fast voice model, hands work to the chat, and writes nothing into the chat itself.
    // `turn.note`: a turn the line started for an update from the work lane (no words of the person's in it).
    const desktop = turn.live === true && body.desktop === true;
    const isNote = desktop && turn.note === true;
    const early = turn.live && turn.early && turn.early.key === turnKey(userId, body) && Date.now() - turn.early.at <= EARLY_MAX_MS ? turn.early : null;
    // The turn as sound (no text): its length is known now, its words once the speech to text has answered (it runs
    // at the same time as the checks below, so listening on the server costs the answer no extra wait)
    let pcm = null, audioSeconds = 0, inputGate = null, heardText = null, heardMs = null, heardBy = null;
    // A turn that was not answered leaves a line in the system log (how long its sound was, what was decided), so a
    // talk that "stopped answering" can be read afterwards: the usage log only has the turns that were answered
    const noteNotAnswered = (code) => {
        SystemLog.create({
            userId: user._id, level: "info", context: "voice_turn", message: `voice turn not answered: ${code}`,
            metadata: { code, audioSeconds: Math.round(audioSeconds * 10) / 10, heardMs, heardBy },
        }).catch(() => {});
    };
    if (!heard && typeof body.audio === "string" && body.audio) {
        const rate = Number(body.sampleRate) === 24000 ? 24000 : Number(body.sampleRate) === 48000 ? 48000 : 16000;
        pcm = Buffer.from(body.audio, "base64");
        audioSeconds = pcm.length / 2 / rate;
        if (audioSeconds > MAX_AUDIO_SECONDS + 1) { noteNotAnswered("audio_too_long"); return refusal(line, 413, "That was too long for one turn. Say it in shorter parts.", "audio_too_long"); }
        if (audioSeconds < MIN_AUDIO_SECONDS) { noteNotAnswered("nothing_said"); return refusal(line, 400, "I didn't catch that. Say it again.", "nothing_said"); }
        try {
            inputGate = await voiceInputAllowed(user);
        } catch (e) {
            console.error("[voice turn] voice input check failed:", e.message);
            inputGate = { allowed: true }; // (a count that cannot be read never blocks)
        }
        if (!inputGate.allowed) return refusal(line, 429, inputGate.error, "voice_input_cap_reached");
        voiceInput.check(inputGate); // (past the day's minutes this turn pays for its length, once, when it is over)
        const sttStartedAt = Date.now();
        // Only spoken words count (services/voice-heard.js): noise and silence come back as nothing said, never as a
        // sound tag or an invented "Thank you." that the AI would answer. ElevenLabs gets STT_WAIT_MS before Whisper
        // is tried, so a slow speech service does not leave the phone waiting a minute
        heardText = transcribeAudioDetailed(pcmToWav(pcm, rate), "audio/wav", { speechOnly: true, timeoutMs: STT_WAIT_MS })
            .then((r) => { heardMs = Date.now() - sttStartedAt; heardBy = r?.by || null; return cleanHeard(spokenWords(r?.text, r?.by)); })
            .catch((e) => { heardMs = Date.now() - sttStartedAt; console.error("[voice turn] speech to text failed:", e.message); return null; });
    } else if (!heard) {
        return refusal(line, 400, "I didn't catch that. Say it again.", "nothing_said");
    } else if (turn.live) {
        audioSeconds = Math.min(MAX_AUDIO_SECONDS, Math.max(0, Number(turn.heardSeconds) || 0));
        try {
            inputGate = await (early?.inputGate ?? voiceInputAllowed(user));
        } catch (e) {
            console.error("[voice turn] voice input check failed:", e.message);
            inputGate = { allowed: true }; // (a count that cannot be read never blocks)
        }
        if (!inputGate.allowed) return refusal(line, 429, inputGate.error, "voice_input_cap_reached");
        voiceInput.check(inputGate);
        voiceInput.count(audioSeconds);
        chargeListening(user, inputGate, audioSeconds);
    }
    // The quiet time the phone listened before this turn: from the end of the last turn's reading until the user
    // began to speak (their words are counted on their own, when heard), at most VOICE_GAP_MAX_S. Counted on the
    // day's voice minutes when the turn is over
    const gapSeconds = voiceGapSeconds(userId, startedAt - audioSeconds * 1000);
    let sessionId = body.sessionId ? String(body.sessionId).trim() : "";
    const isNew = !sessionId;
    const wantsVoice = body.speak !== false;
    // (there is one DeepSeek V4.1 Flash to pick: a pick of its Google Cloud id is that one)
    const askedModel = desktop ? speakerFor(body.model, isVoiceModel) : pickedDeepseek(typeof body.model === "string" ? body.model.trim() : "");

    // ── Before the answer: the same checks as a typed message, all at the same time (each is a database read) ──
    let check, session, gate, chatsRefusal, history, grid, offModels, plan;
    try {
        // (a live turn's were asked for when the person began to speak: prepareVoiceTurn)
        const reads = early?.reads ?? turnReads({ user, userId, orgId, userEmail, sessionId, isNew, wantsVoice, askedModel, desktop });
        [check, session, gate, chatsRefusal, history, grid, offModels, plan] = await Promise.all([
            reads.check,
            reads.session,
            reads.gate,
            reads.chatsRefusal,
            // (read while the chat's owner is checked, used only after that check passed; always read now: the answer
            // before this turn is in it)
            isNew ? [] : getHistory(sessionId, HISTORY_DEPTH).catch(() => []),
            reads.grid,
            reads.offModels,
            reads.plan,
        ]);
        // The words of a turn sent as sound (asked for above, while these checks ran)
        if (pcm) {
            const text = await heardText;
            if (text === null) { noteNotAnswered("speech_to_text_failed"); return refusal(line, 503, "I couldn't hear that just now. Say it again.", "speech_to_text_failed"); }
            // The seconds that were listened to count on the day's voice input minutes, words or not (past the day's
            // minutes they are charged with the rest of the turn, once: voiceTurn)
            voiceInput.count(audioSeconds);
            chargeListening(user, inputGate, audioSeconds); // (the sound that went to speech-to-text, as credits)
            if (!text || NO_WORDS.test(text)) { noteNotAnswered("nothing_said"); return refusal(line, 400, "I didn't catch that. Say it again.", "nothing_said"); }
            heard = text;
        }
    } catch (err) {
        console.error("[voice turn] usage check error:", err);
        return refusal(line, 503, "We couldn't check your AI usage balance right now, so this was not sent. Please try again in a minute.", "usage_check_failed");
    }
    // The picked model (the voice dropdown): one the chat picker has and the super admin has not turned off, else
    // Auto's DeepSeek V4.1 Flash (alone, no backup). A Claude model on a plan with Claude counts on the plan's Claude credits
    // (and Fable's share) and on the session window and the week, as in a typed chat (owner, 2026-11-21: the session
    // limit and the weekly limit are for every model; the Claude limit is only a cap inside them).
    const picked = pickedOf(askedModel, offModels);
    // Cloudflare's free Neurons of the day are used up (the cap switch is on): Claude Haiku answers in place of a
    // Cloudflare model (services/cap-fallback.service.js). The system's choice, so it is counted on the person's
    // normal limits, never on the plan's weekly Claude credits.
    let claudeByCap = false;
    // The plan's weekly Claude credits (or Fable's share) are used up and the person has credits: they pay for this
    // turn, as in a typed chat (owner, 2026-11-17: "Claude and Fable take from credits when their limit is over";
    // until 2026-11-21 a voice turn was refused here even with credits)
    let claudeCredits = null;
    // (with the session window or the week used up, `check` allows the turn only on the person's credits: then they
    // pay for it and nothing is counted on the plan)
    const claudePooled = (model) => !claudeByCap && !claudeCredits && !!plan && CLAUDE_CHAT_MODELS.has(model) && Number(plan.claude_credits_per_week) !== 0 && check?.source === "weekly_free";
    if (picked) {
        const claudeLimited = !!plan && CLAUDE_CHAT_MODELS.has(picked) && Number(plan.claude_credits_per_week) > 0;
        const counters = claudeLimited ? await (early?.counters ?? weekCounters(userId, user.ai_tokens).catch(() => null)) : null;
        const refusedModel = voiceModelRefusal({
            model: picked,
            isClaude: CLAUDE_CHAT_MODELS.has(picked),
            modelName: MODEL_DISPLAY_NAMES[picked] || picked,
            plan,
            fableUnlocked: isFableModel(picked) && !plan ? (await fableAccess(user)).unlocked : false,
            counters,
            refillText: counters?.weekEnd ? counters.weekEnd.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "",
        });
        if (refusedModel?.code === "claude_cap_reached") {
            const credits = await creditsAvailable(userId, { modelId: picked }).catch(() => null);
            // (the same rule decides whether Claude answers a WhatsApp call: voice-model.service.js)
            if (claudeOnCredits(refusedModel, credits)) claudeCredits = credits;
        }
        if (refusedModel && !claudeCredits) return refusal(line, refusedModel.status, refusedModel.message, refusedModel.code, { plan: refusedModel.plan });
    }
    // (the session window and the week stop every model, a Claude model too)
    if (!check.allowed) {
        const row = await User.findById(userId).select("ai_tokens").lean().catch(() => null);
        // When the limit comes back: the check says which limit ran out (the session window, or the week), as in the chat
        const backAt = check.resetAt || row?.ai_tokens?.week_reset_date || null;
        const resetDate = backAt ? new Date(backAt) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        const out = check.reason === "Insufficient tokens.";
        return refusal(line, 429, out ? await limitUsedText(user, backAt) : String(check.reason || "Classgrid AI is not available for your account right now."), out ? "ai_quota_exceeded" : "ai_blocked", { resetDate: resetDate.toISOString() });
    }
    const tokenSource = claudeCredits ? claudeCredits.source : check.source;
    if (!isNew) {
        if (!session) return refusal(line, 404, "This chat was not found.", "chat_not_found");
        if (!userEmail || !(await (early?.access ?? canAccessSession(session, userEmail)))) {
            console.error(`[SECURITY] Unauthorized chat access attempt! User ${userEmail} tried to talk in session ${sessionId} owned by ${session.user_email}`);
            return refusal(line, 403, "You do not have permission to use this chat.", "not_your_chat");
        }
        // Ended chats are read-only: no model call, no tokens burned
        if (session.ended) return refusal(line, 409, "This chat has ended. Start a new one to keep talking.", "chat_ended", { sessionId: session.id, reason: session.end_reason || null, canReopen: session.end_reason === "user_requested" });
    }
    if (chatsRefusal) return refusal(line, 429, chatsRefusal.message, "chats_cap_reached", { plan: chatsRefusal.plan });
    // The plan's messages a day (owner, 2026-12-04: voice mode skipped them, so a person at the day's number could go
    // on by talking). A voice turn is one message of the day: it takes one from the same count a typed message does
    // (daily-messages.service.js), and is refused in the same words when the day's are used up. Taken last, after
    // every other check, so a turn refused for another reason costs no message. No plan row (plans off, a staff
    // account) or a plan with no number: nothing is counted; a count that can't be read never blocks.
    const dayRefusal = plan ? dailyMessageRefusal(await takeDailyMessage(user._id, plan), plan) : null;
    if (dayRefusal) return refusal(line, dayRefusal.status, dayRefusal.message, dayRefusal.code, { plan: dayRefusal.plan });

    // The voice: on when the app wants it, ElevenLabs is set up and the user still has a voice reply today
    const voiceOn = wantsVoice && !!gate?.allowed;
    const notice = !wantsVoice || voiceOn ? null
        : gate?.body ? { type: "notice", code: gate.body.code, message: gate.body.error, ...(gate.body.plan ? { plan: gate.body.plan } : {}), ...(gate.body.extraCredits !== undefined ? { extraCredits: gate.body.extraCredits } : {}) }
            : { type: "notice", code: "voice_unavailable", message: "Voice is not set up right now, so this answer is text only." };
    // Share Grid: the AI sees each user message as "Name: text", and the message is saved with who sent it
    const sender = grid ? { email: userEmail.toLowerCase(), name: grid.labels?.[userEmail.toLowerCase()] || userEmail } : null;
    const said = sender ? `${sender.name}: ${heard}` : heard;

    // ── The stream ──
    line.open();

    // The phone closed the stream (the user talked over the answer, or left): the model stops at once and nothing
    // more is voiced or sent
    const abort = new AbortController();
    let closed = false, finished = false;
    line.onClose(() => { if (finished) return; closed = true; abort.abort(); });
    const marks = {}; // when the first text and the first voice went out, for the log
    const write = (event) => {
        if (closed || line.ended()) return;
        if ((event.type === "text" || event.type === "audio") && !marks[event.type]) marks[event.type] = Date.now() - startedAt;
        line.write(event);
    };
    // The answer's events wait until the chat's id has gone out (a new chat is made while the model is already
    // being asked, so the first word is not kept waiting for the database)
    let held = [];
    const send = (event) => { if (held) held.push(event); else write(event); };

    // The chat: made now when this is its first message, then the user's words are saved in it
    let userSaved = Promise.resolve();
    const setup = (async () => {
        // The desktop app's talking lane: its words are shown in the voice area and kept in the talk, never saved in
        // the chat (the work lane writes there; two writers in one chat would break its order)
        if (desktop) {
            if (!isNote) write({ type: "heard", text: heard });
            if (notice) write(notice);
            const waiting = held;
            held = null;
            for (const event of waiting) write(event);
            return;
        }
        if (isNew) {
            const row = await createSession(userEmail, heard.length > 50 ? heard.substring(0, 47) + "..." : heard, false);
            if (!row?.id) throw new Error("the chat was not made");
            sessionId = String(row.id);
            // A real title in the background (after 5 s, so it does not compete with the answer), as for a typed chat
            setTimeout(() => generateSessionTitle(sessionId, heard, user._id).catch(console.error), 5000);
            // Where this chat started (first message wins): the phone's chats are filed with the website's
            if (turn.website) User.updateOne({ _id: user._id, desktop_chat_ids: { $ne: sessionId }, web_chat_ids: { $ne: sessionId } }, { $addToSet: { web_chat_ids: sessionId } }).catch(() => {});
        }
        write({ type: "session", sessionId, isNew });
        // (a turn sent as sound, or heard on the live line: the phone shows what was heard as the user's line)
        if (pcm || turn.live) write({ type: "heard", text: heard });
        if (notice) write(notice);
        const waiting = held;
        held = null;
        for (const event of waiting) write(event);
        touchChat(userEmail, sessionId);
        // The user's message: to Supabase (source of truth) + Redis (the AI's history) together
        userSaved = Promise.all([
            saveMessage(sessionId, "user", heard, [], sender?.email || null)
                .then(() => { if (sender) turn.io?.to(`aigrid:${sessionId}`).emit("aigrid:update", { sessionId, kind: "messages", by: sender.email }); })
                .catch((err) => console.error("[voice turn] Failed to save user message:", err)),
            appendToHistory(sessionId, "user", said).catch((err) => console.error("[voice turn] Failed to append user msg to Redis:", err)),
        ]);
        // Share Grid: the others in the chat get it marked unread, and a push when they don't have it open (as for
        // a typed message: ai-chat.controller.js)
        if (sender) import("../services/user-push.service.js").then((m) => m.pushSharedChat({ sessionId, fromEmail: sender.email, fromName: sender.name, text: heard })).catch(() => {});
        // Every TITLE_REFRESH_EVERY user messages the chat is titled again from its recent messages, unless the
        // user renamed it themselves
        const titleCountKey = `ai:title-count:${sessionId}`;
        const recentUserText = [...history.filter((m) => m.role === "user" && typeof m.content === "string").slice(-(TITLE_REFRESH_EVERY - 1)), { content: heard }].map((m) => m.content.slice(0, 300)).join("\n");
        redis.incr(titleCountKey).then(async (count) => {
            if (count === 1) redis.expire(titleCountKey, 60 * 60 * 24 * 90).catch(() => {});
            if (count < TITLE_REFRESH_EVERY || count % TITLE_REFRESH_EVERY !== 0) return;
            if (await redis.get(`ai:title-custom:${sessionId}`).catch(() => null)) return;
            setTimeout(() => generateSessionTitle(sessionId, recentUserText, user._id).catch(console.error), 5000);
        }).catch(() => {});
    })();
    // The chat could not be made: the model is stopped at once (the error is sent below)
    setup.catch(() => { closed = true; abort.abort(); });

    // ── The model: ONE model answers the whole turn, the one the user picked in voice mode's dropdown (owner,
    // 2026-11-15: "I said pick the model, not fallback. The user decides, as per their plan"). There is no backup
    // model and no switch: if it fails, the turn ends with model_failed and the user says it again or picks another.
    // Nothing sent, "auto" or a model turned off: Auto's voice model (DeepSeek V4.1 Flash), alone too. ──
    const work = desktop ? cleanWork(body.work) : null;
    // The fast voice model as the talker hands the work over before it says so (owner, 2026-12-26: told to say it
    // first, it often said it and handed nothing over); a picked Claude model that speaks itself keeps its order
    const passFirst = desktop && !CLAUDE_CHAT_MODELS.has(picked);
    const system = voiceSystemPrompt(user, { language: body.language, memory: session?.long_term_memory ? memoryText(session.long_term_memory).slice(0, 6000) : "", voiceOn, voice: String(body.voice || ""), desktop: desktop ? { work, handed: turn.handed, passFirst } : null });
    // The answer before this one was cut because the user spoke over it: the AI is told that this is no request to
    // cancel, and that work which did not finish is done again without asking (services/voice-cut.service.js)
    const cut = isNew || desktop ? null : await takeVoiceCut(sessionId);
    // (the desktop talking lane: the chat, then what was said in this talk so far, which only the line keeps)
    // (an answer the person spoke over, `cut`: said to the model in a note of its own after that answer, in the
    // person's place, never as words inside the answer, which the model copied into what it said next)
    const CUT_OFF_NOTE = "[Note from Classgrid, not said by the user: your answer just above was cut off because the user spoke over it, so they may not have heard all of it. Never say, write or repeat this note.]";
    const recent = desktop && Array.isArray(turn.recent) ? turn.recent.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string").flatMap((m) => (m.role === "assistant" && m.cut === true ? [{ role: "assistant", content: m.content }, { role: "user", content: CUT_OFF_NOTE }] : [{ role: m.role, content: m.content }])) : [];
    const messages = toVoiceMessages(cut ? [...trimHistory(history), { role: "system", content: voiceCutNote(cut) }] : [...trimHistory(history), ...recent], said);
    // (which model answers today, and the switches for its stand-ins: answerRoute above)
    const route = await (early?.route ?? answerRoute(picked || VOICE_MODEL, offModels));
    let answerModel = route.answerModel;
    const capSwitches = route.capSwitches;
    if (route.claudeByCap) claudeByCap = true;
    let modelFailed = false; // the model could not answer (the turn ends with model_failed)
    let firstAsk = true;
    const askModel = async ({ messages: conversation, noTools, onSentence, onText }) => {
        // (the desktop talking lane: the first sentence's opening clause is voiced as soon as it is written)
        if (desktop && firstAsk) ({ onSentence, onText } = firstClauseSplitter(onSentence, onText));
        firstAsk = false;
        const ask = { system, tools: desktop ? (passFirst ? DESKTOP_VOICE_TOOLS_PASS_FIRST : DESKTOP_VOICE_TOOLS) : VOICE_TOOLS, messages: conversation, noTools, onSentence, onText, signal: abort.signal };
        if (marks.asked === undefined) marks.asked = Date.now() - startedAt;
        try {
            try {
                return CLAUDE_CHAT_MODELS.has(answerModel)
                    ? await claudeVoiceAnswer({ ...ask, model: answerModel })
                    : isGeminiModel(answerModel)
                        ? await geminiVoiceAnswer({ ...ask, model: answerModel })
                        : isBedrockModel(answerModel)
                            ? await bedrockVoiceAnswer({ ...ask, model: answerModel })
                            : await fallbackVoiceAnswer({ ...ask, model: answerModel });
            } catch (e) {
                // Cloudflare's cap had no room for this request (or was reached in the middle of the turn), or the
                // Cloudflare model failed (an error, a timeout): Claude Haiku answers it and the rest of the turn
                // (owner, 2026-11-28: "whenever Cloudflare fails send it to Haiku"; before, only the cap moved it)
                // (from 2026-12-03 to 2026-12-26 a Gemini model was asked before Claude Haiku: no more, see answerRoute)
                // (the cap refused Cloudflare's DeepSeek V4.1 Flash in the middle of the day: the same model on Google
                // Cloud answers this request and the rest of the turn, before Claude Haiku is asked)
                // A picked model that speaks itself where it may (a Gemini, GPT or Grok model on the phone or the
                // website) and cannot answer is stood in for by Claude Haiku too.
                if (!abort.signal.aborted && isCfNeuronCapError(e)) {
                    const same = await import("../services/cap-fallback.service.js").then((m) => m.sameModelOnGoogle(answerModel, capSwitches || {})).catch(() => null);
                    if (same) {
                        answerModel = same;
                        try {
                            return await fallbackVoiceAnswer({ ...ask, model: answerModel });
                        } catch (sameErr) {
                            console.warn(`[voice turn] ${same} could not answer (${String(sameErr?.message || sameErr).slice(0, 160)}); Claude Haiku is asked`);
                        }
                    }
                }
                const stand = !abort.signal.aborted && !CLAUDE_CHAT_MODELS.has(answerModel)
                    ? await import("../services/cap-fallback.service.js").then((m) => m.claudeFor("simple", capSwitches || {})).catch(() => null)
                    : null;
                if (!stand) throw e;
                answerModel = stand;
                claudeByCap = true;
                return await claudeVoiceAnswer({ ...ask, model: answerModel });
            }
        } catch (e) {
            if (!closed) modelFailed = true;
            throw e;
        }
    };

    // The follow-through check of the desktop talking lane (owner, 2026-12-26: "you need to force DeepSeek to pass the
    // work"): the fast voice model answered in words only, so it is asked once more, in a small request where it has
    // to call hand_to_chat or nothing_to_start (voice-desktop.service.js followThroughAsk). Not for a picked Claude
    // model that speaks itself, not when Claude Haiku stood in (they hand over themselves), not in a turn that only
    // tells how work ended. A check that fails or takes too long changes nothing: the turn ends as it did before.
    const FOLLOW_THROUGH_MS = 8000;
    const followThrough = desktop && passFirst && !isNote ? async ({ messages: talk }) => {
        if (abort.signal.aborted || CLAUDE_CHAT_MODELS.has(answerModel) || isGeminiModel(answerModel) || isBedrockModel(answerModel)) return null;
        const check = followThroughAsk({ work, past: Array.isArray(turn.handed) ? turn.handed : [], recent: talkLines(talk) });
        const stop = new AbortController();
        const onAbort = () => stop.abort();
        abort.signal.addEventListener("abort", onAbort, { once: true });
        const timer = setTimeout(() => stop.abort(), FOLLOW_THROUGH_MS);
        const began = Date.now();
        try {
            const ask = { system: check.system, tools: check.tools, messages: check.messages, mustCall: true, signal: stop.signal };
            let answer;
            try {
                answer = await fallbackVoiceAnswer({ ...ask, model: answerModel });
            } catch (e) {
                // (Cloudflare's cap has no room for it: the same model on Google Cloud, as for the answer itself)
                const same = !stop.signal.aborted && isCfNeuronCapError(e) ? await import("../services/cap-fallback.service.js").then((m) => m.sameModelOnGoogle(answerModel, capSwitches || {})).catch(() => null) : null;
                if (!same) throw e;
                answer = await fallbackVoiceAnswer({ ...ask, model: same });
            }
            if (answer.aborted) return null;
            const hand = answer.tools.filter((t) => t.name === "hand_to_chat" && String(t.input?.request || "").trim()).slice(0, 1);
            console.log(`[voice turn] follow-through check by ${answer.model}: ${hand.length ? "the work is handed over" : "nothing to start"} (${Date.now() - began} ms)`);
            return { model: answer.model, usage: answer.usage, tools: hand };
        } finally {
            clearTimeout(timer);
            abort.signal.removeEventListener("abort", onAbort);
        }
    } : null;

    // Every model answer is charged to the user's credits the moment its real usage is known (as each answer of a
    // call is: chargeCall), and written to the usage log like a chat answer
    const used = { input: 0, output: 0, credits: 0, model: "" };
    const onRound = (model, usage) => {
        const credits = chargeableTokens(usage, model);
        used.input += usage?.prompt_tokens || 0;
        used.output += usage?.completion_tokens || 0;
        used.credits += credits;
        used.model = model;
        if (credits > 0 && claudePooled(model)) {
            // A Claude answer on a plan with Claude: the plan's weekly Claude credits (and Fable's share), the session
            // window and the week, together, as in a chat
            chargeClaudeOnPlan(userId, orgId, credits, { fable: isFableModel(model), label: { model, what: "Chat" } })
                .catch((e) => console.error("[voice turn] Claude week count failed:", e.message));
        } else if (credits > 0) {
            deductTokens(userId, orgId, credits, tokenSource, { label: { model, what: "Chat" } }).then(async (r) => {
                if (!r?.success) return;
                const { getIO } = await import("../services/socket.service.js");
                const io = getIO();
                io?.to("superadmin:ai_usage").emit("ai_usage_updated");
                io?.to(userId).emit("ai_token_update", { remaining: r.remaining, type: r.type, used: credits });
            }).catch((e) => console.error("[voice turn] token charge failed:", e.message));
        }
        AiUsageLog.create({
            organization_id: orgId || null, userId, provider: String(model).startsWith("claude-") ? "anthropic" : isGeminiModel(model) || isGoogleDeepseekModel(model) ? "google" : isBedrockModel(model) ? "bedrock" : "cloudflare", model, feature: "chat_ai",
            promptTokens: usage?.prompt_tokens || 0, completionTokens: usage?.completion_tokens || 0, totalTokens: (usage?.prompt_tokens || 0) + (usage?.completion_tokens || 0), success: true,
            metadata: { poolTokens: credits, voiceTurn: true, ...(usage?.cache_read_input_tokens !== undefined ? { cacheReadTokens: usage.cache_read_input_tokens, cacheWriteTokens: usage.cache_creation_input_tokens } : {}) },
        }).catch((err) => console.error("AiUsageLog Error:", err));
    };

    // ── The voice: the user's picked voice; if ElevenLabs refuses that voice, Classgrid's own voice reads on ──
    const classgridVoice = voiceIdFor("classgrid");
    let voiceId = voiceIdFor(String(body.voice || ""));
    const voiceStartedAt = Date.now();
    let voiceError = "";
    // How long the AI spoke in this turn: it counts on the day's voice minutes with the time the user spoke (owner,
    // 2026-11-15: "I talked 30 minutes and it still shows the full 300 minutes"), so the minutes are the talk
    let spokenSeconds = 0;
    // The sound the phone asked for (`voiceAudio: "mp3"`: a whole compressed sentence, an eighth of the raw size, because
    // the raw sound came down a phone's line slower than it plays; voice-turn.service.js VOICE_AUDIO says what was
    // measured). Nothing asked: raw PCM, as before.
    const sound = streamAudioFor(body.voiceAudio);
    const compressed = sound.encoding !== "pcm";
    const soundSeconds = (bytes) => (compressed ? (bytes * 8) / ((Number(sound.format.split("_")[2]) || 48) * 1000) : bytes / 2 / sound.sampleRate);
    const speak = async (sentence) => {
        const words = spokenText(sentence);
        if (!words) return null;
        const make = (id) => textToSpeech(words, { voiceId: id, outputFormat: sound.format, timeoutMs: 20000 });
        let pcm;
        try {
            try {
                pcm = await make(voiceId);
            } catch (voiceErr) {
                if (voiceId === classgridVoice) throw voiceErr;
                console.error(`[voice turn] voice ${body.voice} failed, using Classgrid's voice:`, voiceErr.message);
                voiceId = classgridVoice; // (the sentences after this one too)
                pcm = await make(classgridVoice);
            }
        } catch (e) {
            voiceError = String(e.message).slice(0, 500);
            throw e;
        }
        // (16-bit samples: a whole number of them; a compressed sentence is one whole file, every byte of it)
        const whole = !compressed && pcm.length % 2 ? pcm.subarray(0, pcm.length - 1) : pcm;
        spokenSeconds += soundSeconds(whole.length);
        return whole;
    };

    // The same voice, sent as it is made (a phone that plays a sentence's sound in pieces: `turn.pieces`): the first
    // words are heard while ElevenLabs is still making the rest of the sentence (owner, 2026-12-19: his test page
    // played ElevenLabs' stream and "felt like a chat"; the phone waited for each whole sentence). A piece is whole
    // 16-bit samples, PIECE_BYTES of them at a time; what is left at the sentence's end goes out as the last piece.
    const speakPieces = async (sentence, onPiece) => {
        const words = spokenText(sentence);
        if (!words) return;
        let sent = false, kept = Buffer.alloc(0);
        const give = (all) => {
            const whole = kept.length - (kept.length % 2);
            if (!whole || (!all && whole < PIECE_BYTES)) return;
            const out = kept.subarray(0, whole);
            kept = kept.subarray(whole);
            sent = true;
            spokenSeconds += out.length / 2 / VOICE_AUDIO.sampleRate;
            onPiece(out);
        };
        const read = async (id) => {
            for await (const piece of await textToSpeechStream(words, { voiceId: id, outputFormat: VOICE_AUDIO.format, timeoutMs: 20000, signal: abort.signal })) {
                kept = kept.length ? Buffer.concat([kept, piece]) : piece;
                give(false);
            }
        };
        try {
            try {
                await read(voiceId);
            } catch (voiceErr) {
                // (a sentence already being heard is not started again in another voice)
                if (sent || voiceId === classgridVoice || abort.signal.aborted) throw voiceErr;
                console.error(`[voice turn] voice ${body.voice} failed, using Classgrid's voice:`, voiceErr.message);
                voiceId = classgridVoice; // (the sentences after this one too)
                kept = Buffer.alloc(0);
                await read(classgridVoice);
            }
        } catch (e) {
            if (!abort.signal.aborted) voiceError = String(e.message).slice(0, 500);
            throw e;
        }
        give(true);
    };

    // ── The tools: the full Agent, as this user, through the normal chat route (its own checks, credits and saved
    // chat), as on the call ──
    // (the desktop talking lane's own tools: the hand-off to the chat and stopping its work)
    const desktopRun = desktop ? desktopTools({ write, work: () => work, chat: () => sessionId, past: Array.isArray(turn.handed) ? turn.handed : [], note: isNote, passFirst }) : null;
    const runTool = async (tool, { cutOff }) => {
        // A tool request cut off by the answer length limit has a broken input: ask the AI to try again
        if (cutOff) return { content: "Your request was cut off before it was complete. Try again, shorter.", is_error: true };
        await setup; // the chat exists, and what the user said is in it
        await userSaved;
        if (desktopRun) return desktopRun(tool);
        if (tool.name === "ask_classgrid") {
            const request = String(tool.input?.request || "").trim();
            if (!request) return { content: "No request was given.", is_error: true };
            // Asked in this same chat, so the Agent knows what was said and its work is kept here. The note is a
            // "[SYSTEM: ...]" message: for the AI only, the app does not show it as something the user wrote.
            // (work that the user's own speaking cut a moment ago and that is sent again: the Agent is told so too)
            const question = `[SYSTEM: Live question from this chat's voice mode in the Classgrid phone app. The user is waiting and your answer is read out to them, so keep it short and spoken; no tables or links.${cut?.unfinished ? ` ${AGENT_AGAIN_NOTE}` : ""}]\n${request}`;
            // The Agent's work never outlives the talk: it stops when the turn stops (the user talked over it, closed
            // voice mode or left the app), and when it takes longer than the talk can wait. Nothing goes on in the
            // background from voice mode.
            const stop = new AbortController();
            const stopWithTurn = () => stop.abort();
            if (abort.signal.aborted) stop.abort(); else abort.signal.addEventListener("abort", stopWithTurn, { once: true });
            // (the Agent's lookups and actions run on the model the user picked, or Auto when none was picked)
            const work = runAgentTask(user, question, null, null, sessionId, null, { ...PHONE_BODY, selectedModel: picked || "auto", voice: true, ...(voiceOn ? { voiceKey: String(body.voice || "") } : {}) }, stop.signal).catch((e) => ({ answer: "", error: e.message }));
            let waitTimer = null;
            const result = await Promise.race([work, new Promise((resolve) => { waitTimer = setTimeout(() => resolve(null), LIVE_WAIT_MS); })]);
            clearTimeout(waitTimer);
            abort.signal.removeEventListener("abort", stopWithTurn);
            if (!result) {
                stop.abort();
                return { content: "It took too long, so it was stopped and nothing more is being done. Tell the user this one is a longer job: they can ask for it by typing in the chat.", is_error: true };
            }
            if (result.aborted) return { content: "Stopped.", is_error: true };
            if (result.quota) return { content: `Classgrid could not do it: the user's limit is used up. Tell them: "${await limitUsedText(user, result.quota.resetDate)}"`, is_error: true };
            if (!result.answer) return { content: `Classgrid could not answer${result.error ? `: ${result.error}` : "."}`, is_error: true };
            return { content: result.answer.slice(0, 4000) };
        }
        return { content: "This tool is not available.", is_error: true };
    };

    // ── When the turn is over (finished, stopped or failed): the answer is saved in the chat like any answer, and
    // a turn that was read aloud counts as one voice reply of the day ──
    // (what the log line says of this turn: `finish` is handed the answer's own record under the same name)
    const logged = { live: !!turn.live, pieces: !!turn.pieces && !compressed, heardAt: turn.heardAt };
    const finish = async (turn, failed = false) => {
        await setup.catch(() => {});
        if (!sessionId && !desktop) return {};
        await userSaved.catch(() => {});
        const note = failed ? FAILED_NOTE : turn.aborted ? STOPPED_NOTE : "";
        let messageId = null;
        // (cut by the user speaking over it: the chat's next voice turn is told what that was)
        if (!failed && !desktop) await noteVoiceCut(sessionId, turn);
        // (the desktop talking lane is not saved in the chat: everything after this, the counts and charges, is)
        if (!desktop && (turn.text || turn.steps.length)) {
            const content = note ? `${turn.text}${turn.text ? "\n\n" : ""}${note}` : turn.text;
            // (with the tools it used, the chat screen shows them as steps, as for any answer)
            const steps = turn.steps.map((s, i) => ({ id: `${Date.now()}-${i}`, type: "tool", tool: s.tool, title: s.tool === "ask_classgrid" ? "Asked the Classgrid Agent" : s.tool, details: String(s.args?.request || s.args?.task || ""), args: s.args, status: s.error ? "error" : "success", result: s.result }));
            const saved = steps.length || note ? JSON.stringify({ classgrid_ai_message: true, content, thought: "", steps, worked_ms: Date.now() - startedAt }) : content;
            const [row] = await Promise.all([
                saveMessage(sessionId, "assistant", saved, []).catch((err) => { console.error("[voice turn] Failed to save assistant message:", err); return null; }),
                appendToHistory(sessionId, "assistant", saved).catch((err) => console.error("[voice turn] Failed to append assistant reply to Redis:", err)),
            ]);
            messageId = row?.id ?? null;
            if (sender) {
                turn.io?.to(`aigrid:${sessionId}`).emit("aigrid:update", { sessionId, kind: "messages", by: sender.email });
                // Share Grid: the answer is marked unread for the others, with a push when they don't have the chat open
                if (turn.text) import("../services/user-push.service.js").then((m) => m.pushSharedChat({ sessionId, fromEmail: sender.email, text: turn.text, answer: true })).catch(() => {});
            }
        }
        if (!desktop) touchChat(userEmail, sessionId);
        const spoke = turn.spoken.sentences > 0;
        if (spoke) countVoiceReply(user, gate);
        if (spoke) chargeSpeech(user, gate, turn.spoken.characters); // (the characters that were voiced, as credits)
        // The whole turn counts on the day's voice minutes (the user's own words were counted when heard): the quiet
        // time before it, and from the moment it arrived until its reading ends on the phone (the reading starts with
        // the first voice and lasts as long as the sound sent, which can outlast the stream)
        const now = Date.now();
        const readingEnds = marks.audio !== undefined ? Math.max(now, startedAt + marks.audio + spokenSeconds * 1000) : now;
        const turnSeconds = (await gapSeconds) + (readingEnds - startedAt) / 1000;
        setVoiceClock(userId, readingEnds);
        voiceInput.count(turnSeconds);
        if (spoke || turn.spoken.failed) {
            AiUsageLog.create({
                organization_id: orgId || null, userId: user._id, provider: "elevenlabs", model: TTS_MODEL, feature: "chat_ai", success: spoke, ...(spoke ? {} : { error: voiceError || "no sentence could be voiced" }), latencyMs: Date.now() - voiceStartedAt,
                metadata: { characters: turn.spoken.characters, sentences: turn.spoken.sentences, failed: turn.spoken.failed, cut: turn.spoken.cut, voiceTurn: true, messageId: String(messageId || "") },
            }).catch(() => {});
        }
        console.log(`[voice turn] ${used.model || "no model"} for ${userEmail || userId}: ${pcm ? `heard ${audioSeconds.toFixed(1)} s of sound in ${heardMs ?? "-"} ms, ` : ""}${logged.live ? `live${early ? ", checks read ahead" : ""}${logged.pieces ? ", voice in pieces" : ""}, began ${typeof logged.heardAt === "number" ? startedAt - logged.heardAt : "-"} ms after the words, ` : ""}${compressed ? "voice compressed, " : ""}model asked +${marks.asked ?? "-"} ms, first text +${marks.text ?? "-"} ms, first voice +${marks.audio ?? "-"} ms, ${turn.spoken.sentences} sentence(s), ${turn.steps.length} tool(s), ${used.credits} credits, ${Date.now() - startedAt} ms${turn.aborted ? " (stopped)" : failed ? " (failed)" : ""}`);
        return {
            sessionId, messageId,
            usage: { model: used.model, inputTokens: used.input, outputTokens: used.output, credits: used.credits, rounds: turn.rounds.length, spokenSentences: turn.spoken.sentences, spokenCharacters: turn.spoken.characters, voiceReply: spoke, ms: Date.now() - startedAt },
            ...(turn.aborted ? { stopped: true } : {}),
        };
    };

    try {
        await Promise.all([
            runVoiceTurn({ messages, askModel, runTool, speak: voiceOn && (compressed || !turn.pieces) ? speak : null, speakStream: voiceOn && turn.pieces && !compressed ? speakPieces : null, audio: compressed ? sound : VOICE_AUDIO, send, isClosed: () => closed, onRound, beforeDone: (turn) => finish(turn), maxSpeakChars: gate?.maxChars || 4000, followThrough }),
            setup,
        ]);
    } catch (err) {
        // (the model can fail before a new chat's row is back from the database: whether the chat was made is known
        // only once that has settled, never from the id being empty at this moment)
        const chatFailed = !(await setup.then(() => true, () => false));
        console.error(`[voice turn] ${chatFailed ? "the chat could not be started" : "failed"}:`, err);
        // What was said before the failure stays in the chat, marked as unfinished
        await finish(err?.turn || { text: "", steps: [], rounds: [], spoken: { sentences: 0, characters: 0, failed: 0, cut: false }, aborted: false }, true).catch((e) => console.error("[voice turn] could not save the unfinished answer:", e.message));
        if (!line.ended()) {
            const event = chatFailed
                ? { type: "error", message: "The chat could not be started. Please try again.", code: "chat_not_started" }
                : modelFailed
                    ? { type: "error", message: `${picked ? (MODEL_DISPLAY_NAMES[picked] || picked) : "Auto"} could not answer just now. Say it again, or pick another model.`, code: "model_failed", model: picked || "auto" }
                    : { type: "error", message: "Classgrid AI could not answer just now. Say it again in a moment.", code: "voice_turn_failed" };
            line.write(event);
        }
    } finally {
        finished = true;
        line.end();
    }
};

// The phone's POST as a turn's line: a refusal is a plain JSON answer, the turn itself one stream of events
function httpLine(res) {
    let ping = null;
    const gone = () => res.writableEnded || res.destroyed;
    return {
        refuse: (status, payload) => res.status(status).json(payload),
        open() {
            res.writeHead(200, {
                "Content-Type": "text/event-stream",
                "Cache-Control": "no-cache, no-transform",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no", // tells NGINX to pass every event on at once instead of buffering
            });
            // 2 KB of padding makes NGINX and the load balancer pass the headers on and start the stream at once
            res.write(":" + Array(2048).join(" ") + "\n\n");
            res.flushHeaders?.();
            res.socket?.setNoDelay?.(true); // an event is one small write: it must not wait for the next one
            // (a tool can take a minute: the connection is kept open through that silence)
            ping = setInterval(() => { if (!gone()) { try { res.write(": ping\n\n"); } catch { /* the phone has gone */ } } }, PING_MS);
        },
        onClose: (fn) => { res.on("close", fn); },
        ended: gone,
        write(event) {
            if (gone()) return;
            try { res.write(`data: ${JSON.stringify(event)}\n\n`); } catch { /* the phone has gone */ }
        },
        end() {
            clearInterval(ping);
            if (res.writableEnded) return;
            try { res.write("data: [DONE]\n\n"); } catch { /* the phone has gone */ }
            res.end();
        },
    };
}

// POST /api/ai/voice/live   { socketId, language? }
// Asks to hold the talk open as a live line (services/voice-live.service.js): the answer is { live: true, ticket }, and
// the phone's socket hands the ticket in with "voice:start". { live: false, reason } means this talk goes the phone's
// own way, a turn a request (POST /api/ai/voice/turn), which every version of the app knows: the picked language is
// one Sonic does not hear ("language"), or the live hearing cannot be used just now ("unavailable": no AWS sign-in on
// this server, the day's voice input minutes used up and no credits to go on).
// "not_ready": it cannot be used at this moment only (Amazon's sign-in could not be read just now, the app's socket
// had no id yet, something failed here). An app asks again after that one; "unavailable" and "language" are final for
// the talk. Before, all of them were "unavailable", and one bad moment left the whole talk on the read-aloud player
// (owner, 2026-12-26: "fix every single case"). "busy": see `back` below.
// The month's Amazon Bedrock limit does not stop the live voice (owner, 2026-12-26: "keep voice to voice out of that,
// keep it running"): when the limit was reached every app fell back to the turn-a-request way with Read aloud. Sonic's
// own cost is still added to the month's count (voice-live.service.js countUsd), so the count stays what AWS charged.
export const voiceLiveStart = async (req, res) => {
    const no = (reason) => res.json({ live: false, reason });
    try {
        const user = req.user;
        if (!user?._id) return res.status(401).json({ error: "Please sign in to use Classgrid AI.", message: "Please sign in to use Classgrid AI.", code: "not_signed_in" });
        const socketId = typeof req.body?.socketId === "string" ? req.body.socketId.trim().slice(0, 64) : "";
        // (support's "log in as" never opens a live line: its socket is the support person's own)
        if (req.isImpersonating) return no("unavailable");
        if (!socketId) return no("not_ready");
        const [{ sonicHears, sonicReady }, { makeLiveTicket, liveElsewhere }] = await Promise.all([
            import("../services/sonic-ears.service.js"),
            import("../services/voice-live.service.js"),
        ]);
        if (!sonicHears(typeof req.body?.language === "string" ? req.body.language : "")) return no("language");
        const [ready, gate] = await Promise.all([
            sonicReady(),
            voiceInputAllowed(user).catch(() => ({ allowed: true })), // (a count that cannot be read never blocks)
        ]);
        if (!gate.allowed) return no("unavailable");
        if (!ready) return no("not_ready");
        // A person has several live talks at once, each on its own line (voice-live.service.js LIVE_TALKS_MAX). A talk
        // whose line was taken over, because the person began one more than that, asks for one back (`back`): not
        // while every line is taken ("busy": the app asks again later). A talk the person starts always gets a line.
        if (req.body?.back === true && liveElsewhere(user._id, socketId)) return no("busy");
        const ticket = await makeLiveTicket({ userId: user._id, socketId, issuedAtMs: typeof req.authIssuedAtMs === "number" ? req.authIssuedAtMs : null, website: isWebsite(req) });
        return res.json({ live: true, ticket });
    } catch (e) {
        console.error("[voice live] could not give a ticket:", e);
        return no("not_ready");
    }
};

// POST /api/ai/voice/turn
// The turn's voice input is charged here, once, however the turn ended: answered, stopped, failed, or refused after
// its sound was heard (owner, 2026-12-04: past the day's minutes one short turn was charged two minutes, one for
// its words and one for the rest of the turn; voice-input-limit.service.js voiceTurnInput).
export const voiceTurn = async (req, res) => {
    const voiceInput = voiceTurnInput(req.user);
    try {
        await answerVoiceTurn({ user: req.user, body: req.body, io: req.app.get("io"), website: isWebsite(req) }, httpLine(res), voiceInput);
    } finally {
        voiceInput.settle();
    }
};
