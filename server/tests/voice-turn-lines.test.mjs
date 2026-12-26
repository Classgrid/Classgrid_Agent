// The real voice turn (controllers/ai-voice.controller.js answerVoiceTurn) on its two lines: the phone's POST
// (POST /api/ai/voice/turn, one stream of events) and the live voice line (services/voice-live.service.js).
// Everything the turn reaches is a stand-in (the model, the voice, the chat, the plan, the counts): no network, no
// database, no paid call. The turn's own code is the real one.
// Checked:
//   - the POST: the same answer as before the live line was built (headers, padding, events in order, [DONE])
//   - a refusal on the POST is a plain JSON answer with its status; on the live line it is the line's refusal
//   - the phone closing the stream stops the model, on both lines
//   - a live turn's words and seconds are counted on the day's voice input; a typed-in text turn's are not
//   - the AI is told the picked language first; the chat's events go to the given io
//   - the live line end to end: Sonic's words in, the real turn's events out
// Run: node --experimental-test-module-mocks --test tests/voice-turn-lines.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = { saved: [], history: [], asked: [], counted: [], charged: [], settled: 0, io: [], spoken: [], formats: [], agent: [], kinds: [], dailyTaken: 0 };
const knobs = { tokensOk: true, inputAllowed: true, modelDelayMs: 0, session: null, askAgent: "", agentHangs: false, chat: [] };
const kept = new Map(); // what the turn keeps in Redis (the mark of a cut answer)
const reads = { tokens: 0, input: 0, plan: 0, history: 0, session: 0 }; // how many times each check was read
const reset = () => { for (const k of ["saved", "history", "asked", "counted", "charged", "io", "spoken", "formats", "agent", "kinds"]) log[k] = []; kept.clear(); log.settled = 0; log.dailyTaken = 0; Object.assign(knobs, { tokensOk: true, inputAllowed: true, modelDelayMs: 0, session: null, askAgent: "", agentHangs: false, chat: [], fallbackFails: false, claudeFor: null, geminiFor: null, checkHands: "", checkFails: false }); for (const k of Object.keys(reads)) reads[k] = 0; };

const named = (path, namedExports, defaultExport) => mock.module(path, { namedExports, ...(defaultExport !== undefined ? { defaultExport } : {}) });
const model = { updateOne: () => ({ catch() {} }), findById: () => ({ select: () => ({ lean: () => ({ catch: async () => null }) }) }), create: async () => ({}) };
named("../src/models/User.js", {}, model);
named("../src/models/AiUsageLog.js", {}, { create: async () => ({}) });
named("../src/models/SystemLog.js", {}, { create: async () => ({}) });
named("../src/config/redis.js", {}, { incr: async () => 1, expire: async () => 1, get: async (k) => kept.get(k) ?? null, set: async (k, v) => { kept.set(k, v); return "OK"; }, del: async (k) => (kept.delete(k) ? 1 : 0), multi: () => ({ get() { return this; }, del() { return this; }, exec: async () => [[null, null], [null, 0]] }) });
named("../src/services/ai-chat.service.js", {
    createSession: async () => ({ id: "chat-new" }),
    saveMessage: async (sessionId, role, content) => { log.saved.push({ sessionId, role, content }); return { id: `m${log.saved.length}` }; },
    getSessionById: async () => { reads.session++; return knobs.session; },
    memoryText: () => "",
});
named("../src/services/ai-chat-history.service.js", { getHistory: async () => { reads.history++; return knobs.chat; }, appendToHistory: async (sessionId, role, content) => { log.history.push({ sessionId, role, content }); } });
named("../src/services/ai-chat-grid.service.js", { canAccessSession: async () => true, gridLabelMap: async () => null });
named("../src/services/ai-credits.service.js", {
    hasEnoughTokens: async () => { reads.tokens++; return knobs.tokensOk ? { allowed: true, source: "weekly_free" } : { allowed: false, reason: "Insufficient tokens." }; },
    deductTokens: async () => ({ success: true, remaining: 1, type: "weekly_free" }),
    chargeClaudeOnPlan: async () => ({ success: true }),
    creditsAvailable: async () => null,
    weekCounters: async () => null,
});
named("../src/services/ai-token-pricing.js", { chargeableTokens: () => 10 });
named("../src/services/plan-limits.service.js", { planOf: async () => { reads.plan++; return null; }, newChatAllowed: async () => ({ ok: true }) });
named("../src/services/elevenlabs.service.js", {
    textToSpeech: async (words, options) => { log.spoken.push(words); log.formats.push(options?.outputFormat); return Buffer.alloc(options?.outputFormat === "mp3_24000_48" ? 6001 : 4800); },
    // (ElevenLabs' stream: uneven pieces, one of them an odd number of bytes)
    textToSpeechStream: async (words) => { log.spoken.push(`stream:${words}`); return (async function* pieces() { yield Buffer.alloc(1001); yield Buffer.alloc(4000); yield Buffer.alloc(6000); yield Buffer.alloc(9000); yield Buffer.alloc(301); })(); },
    elevenLabsEnabled: () => true, TTS_MODEL: "eleven_v4_turbo",
});
named("../src/services/voice-choices.js", { voiceIdFor: () => "voice-1", speakerGenderNote: () => "" });
named("../src/controllers/ai-speak.controller.js", { spokenText: (s) => String(s || "").trim(), voiceReplyGate: async () => ({ allowed: true, maxChars: 4000 }), countVoiceReply: () => {}, chargeSpeech: () => {} });
named("../src/controllers/ai-chat.controller.js", { generateSessionTitle: async () => {}, touchChat: () => {}, TITLE_REFRESH_EVERY: 5, CF_PICKER_MODELS: new Map(), MODEL_DISPLAY_NAMES: {} });
const voiceAnswer = async ({ system, messages, onSentence, onText, signal }) => {
    log.asked.push({ system, messages: [...messages] }); // (as they were when the model was asked: the turn adds to them)
    if (knobs.modelDelayMs) await new Promise((resolve, reject) => { const t = setTimeout(resolve, knobs.modelDelayMs); signal?.addEventListener("abort", () => { clearTimeout(t); reject(Object.assign(new Error("aborted"), { name: "AbortError" })); }); });
    // (the AI asks the Classgrid Agent first, then says what came back)
    if (knobs.askAgent && !messages.some((m) => Array.isArray(m.content) && m.content.some((b) => b.type === "tool_result"))) {
        onText?.("Let me check that.");
        await onSentence?.("Let me check that.");
        return { model: "test-model", content: [{ type: "text", text: "Let me check that." }, { type: "tool_use", id: "t1", name: "ask_classgrid", input: { request: knobs.askAgent } }], text: "Let me check that.", tools: [{ id: "t1", name: "ask_classgrid", input: { request: knobs.askAgent } }], cutOff: false, usage: { prompt_tokens: 100, completion_tokens: 8 }, aborted: false };
    }
    const text = "Tokyo is the capital of Japan.";
    onText?.(text);
    await onSentence?.(text);
    return { model: "test-model", content: [{ type: "text", text }], text, tools: [], cutOff: false, usage: { prompt_tokens: 100, completion_tokens: 8 }, aborted: false };
};
// (which kind of model was asked, and with which model; the fast voice model can be made to fail)
const asKind = (kind) => async (ask) => {
    log.kinds.push({ kind, model: ask.model, ...(ask.mustCall ? { mustCall: true, tools: ask.tools.map((t) => t.name), lines: ask.messages[0].content } : {}) });
    if (kind === "fallback" && knobs.fallbackFails) throw new Error("the model could not answer");
    // (the desktop talking lane's follow-through check: it has to call one of its two tools)
    if (ask.mustCall) {
        if (knobs.checkFails) throw new Error("the check could not be asked");
        const tool = knobs.checkHands ? { id: "c1", name: "hand_to_chat", input: { request: knobs.checkHands } } : { id: "c1", name: "nothing_to_start", input: {} };
        return { model: "test-model", content: [{ type: "tool_use", ...tool }], text: "", tools: [tool], cutOff: false, usage: { prompt_tokens: 60, completion_tokens: 6 }, aborted: false };
    }
    return voiceAnswer(ask);
};
named("../src/services/whatsapp-call.service.js", { fallbackVoiceAnswer: asKind("fallback"), claudeVoiceAnswer: asKind("claude"), geminiVoiceAnswer: asKind("gemini"), bedrockVoiceAnswer: asKind("bedrock"), runAgentTask: async (who, question, a, b, sessionId, c, body, signal) => {
    log.agent.push(question);
    // (work that goes on until the talk stops it)
    if (knobs.agentHangs) return new Promise((resolve) => { if (signal?.aborted) resolve({ aborted: true }); else signal?.addEventListener("abort", () => resolve({ aborted: true })); });
    return { answer: "Three new emails today." };
}, ASK_CLASSGRID_TOOL: { name: "ask_classgrid", input_schema: { properties: { request: { type: "string" } } } }, FALLBACK_MODEL: "@cf/test-auto" });
named("../src/services/gemini.service.js", { isGeminiModel: () => false });
named("../src/services/google-deepseek.service.js", { isGoogleDeepseekModel: () => false, pickedDeepseek: (m) => m });
named("../src/services/cf-neuron-cap.service.js", { isCfNeuronCapError: () => false });
named("../src/services/llm-stream-anthropic.js", { CLAUDE_CHAT_MODELS: new Set(["claude-opus-5-5"]) });
named("../src/services/model-access.service.js", { disabledModels: async () => [], fableAccess: async () => ({ unlocked: false }), isFableModel: () => false, planAllowsModel: () => true });
named("../src/services/voice-input-limit.service.js", {
    voiceInputAllowed: async () => { reads.input++; return knobs.inputAllowed ? { allowed: true } : { allowed: false, error: "You've used today's voice minutes." }; },
    voiceTurnInput: () => ({ check: () => {}, count: (s) => log.counted.push(s), settle: () => { log.settled++; } }),
    chargeListening: (_u, _g, seconds) => log.charged.push(seconds),
    pcmToWav: (b) => b,
    voiceGapSeconds: async () => 0,
    setVoiceClock: () => {},
});
named("../src/services/daily-messages.service.js", { takeDailyMessage: async () => { log.dailyTaken++; return null; } });
named("../src/services/ai/voice.service.js", { transcribeAudioDetailed: async () => ({ text: "what is the capital of japan", by: "elevenlabs" }) });
named("../src/services/cap-fallback.service.js", { claudeSwitches: async () => ({ claudeOff: false, disabled: [] }), sameModelWhenCapped: async () => null, geminiWhenCapped: async () => null, claudeWhenCapped: async () => null, sameModelOnGoogle: async () => null, geminiFor: async () => knobs.geminiFor || null, claudeFor: async () => knobs.claudeFor || null });
named("../src/services/user-push.service.js", { pushSharedChat: async () => {} });
named("../src/services/socket.service.js", { getIO: () => null });
named("../src/services/sonic-ears.service.js", { sonicHears: (c) => !String(c || "").startsWith("mr"), sonicReady: async () => true, sonicUsd: () => 0, SONIC_USAGE_MODEL: "nova-2-sonic", openEars: () => ({ audio() {}, close() {} }) });
named("../src/services/bedrock-spend.service.js", { bedrockCapReached: async () => knobs.bedrockCapped === true, countBedrockUsd: async () => 0 });

const { voiceTurn, answerVoiceTurn, voiceLiveStart, prepareVoiceTurn } = await import("../src/controllers/ai-voice.controller.js");
const { createTalk } = await import("../src/services/voice-live.service.js");

const user = { _id: "u1", email: "nikita@example.com", name: "Nikita", organization_id: null, ai_tokens: {} };
const io = { to: (room) => ({ emit: (name, payload) => log.io.push({ room, name, payload }) }) };

// The phone's POST: a response that keeps what was written to it
function fakeResponse() {
    const listeners = {};
    const res = {
        statusCode: 0, headers: null, body: "", json: null, writableEnded: false, destroyed: false,
        status(code) { res.statusCode = code; return res; },
        json(payload) { res.jsonBody = payload; res.writableEnded = true; return res; },
        writeHead(code, headers) { res.statusCode = code; res.headers = headers; },
        write(chunk) { res.body += chunk; return true; },
        flushHeaders() {}, socket: { setNoDelay() {} },
        on(name, fn) { listeners[name] = fn; },
        end() { res.writableEnded = true; },
        close() { res.destroyed = true; listeners.close?.(); },
        events() { return res.body.split("\n\n").filter((b) => b.startsWith("data: ") && b !== "data: [DONE]").map((b) => JSON.parse(b.slice(6))); },
    };
    return res;
}
const request = (body, headers = {}) => ({ user, body, headers, app: { get: () => io } });

test("the phone's POST: one stream of events, as before", async () => {
    reset();
    const res = fakeResponse();
    await voiceTurn(request({ text: "what is the capital of japan", language: "en-IN", voice: "classgrid" }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["Content-Type"], "text/event-stream");
    assert.equal(res.headers["X-Accel-Buffering"], "no");
    assert.ok(res.body.startsWith(":" + " ".repeat(2047) + "\n\n"), "the 2 KB of padding comes first");
    assert.ok(res.body.endsWith("data: [DONE]\n\n"));
    assert.equal(res.writableEnded, true);
    const events = res.events();
    assert.deepEqual(events.map((e) => e.type), ["session", "text", "audio", "done"]);
    assert.deepEqual(events[0], { type: "session", sessionId: "chat-new", isNew: true });
    assert.equal(events[1].delta, "Tokyo is the capital of Japan.");
    assert.equal(events[2].format, "pcm_24000");
    assert.equal(events[2].data, Buffer.alloc(4800).toString("base64"));
    assert.equal(events[3].sessionId, "chat-new");
    assert.deepEqual(log.saved.map((m) => [m.role, m.content]), [["user", "what is the capital of japan"], ["assistant", "Tokyo is the capital of Japan."]]);
    assert.deepEqual(log.charged, [], "a typed-in text turn is not charged as listening");
    assert.equal(log.settled, 1);
});

test("the POST's refusals are plain JSON answers with their status", async () => {
    reset();
    let res = fakeResponse();
    await voiceTurn(request({}), res);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.jsonBody, { error: "I didn't catch that. Say it again.", message: "I didn't catch that. Say it again.", code: "nothing_said" });
    assert.equal(res.body, "", "no stream was opened");

    knobs.tokensOk = false;
    res = fakeResponse();
    await voiceTurn(request({ text: "hello" }), res);
    assert.equal(res.statusCode, 429);
    assert.equal(res.jsonBody.code, "ai_quota_exceeded");
    assert.ok(res.jsonBody.resetDate);
    assert.equal(log.asked.length, 0, "the model was never asked");

    reset();
    res = fakeResponse();
    await voiceTurn({ user: null, body: { text: "hello" }, headers: {}, app: { get: () => io } }, res);
    assert.equal(res.statusCode, 401);
    assert.equal(res.jsonBody.code, "not_signed_in");
});

test("the POST: a turn sent as sound is heard on the server and its seconds counted", async () => {
    reset();
    const res = fakeResponse();
    await voiceTurn(request({ audio: Buffer.alloc(16000 * 2 * 2).toString("base64"), sampleRate: 16000 }), res);
    assert.deepEqual(res.events().map((e) => e.type), ["session", "heard", "text", "audio", "done"]);
    assert.equal(res.events()[1].text, "what is the capital of japan");
    assert.deepEqual(log.charged, [2]);
});

test("the phone closes the stream: the model stops and the turn is saved as stopped", async () => {
    reset();
    knobs.modelDelayMs = 200;
    const res = fakeResponse();
    const done = voiceTurn(request({ text: "tell me a story" }), res);
    await sleep(40);
    res.close();
    await done;
    assert.equal(res.events().some((e) => e.type === "text"), false);
    assert.equal(log.saved.filter((m) => m.role === "assistant").length, 0, "nothing was written, so nothing is saved as an answer");
    assert.equal(log.settled, 1);
});

test("the AI is told the picked language first", async () => {
    reset();
    await voiceTurn(request({ text: "hello", language: "de-DE" }), fakeResponse());
    const system = log.asked[0].system;
    assert.match(system, /The user picked German in this app's language menu/);
    assert.match(system, /Reply in German, also when their words reach you in another language/);
    assert.match(system, /say German when they ask which language is picked/);
    reset();
    await voiceTurn(request({ text: "नमस्ते", language: "hi-IN" }), fakeResponse());
    assert.match(log.asked[0].system, /The user picked Hindi/);
    reset();
    await voiceTurn(request({ text: "hello" }), fakeResponse());
    assert.match(log.asked[0].system, /Reply in the language the user spoke last/);
});

// The live line's own kind of line, as voice-live.service.js builds it
function liveLine() {
    const out = { events: [], refused: null, ended: false, closeFn: null };
    out.line = {
        refuse: (status, payload) => { out.refused = { status, ...payload }; },
        open() {}, onClose: (fn) => { out.closeFn = fn; }, ended: () => out.ended,
        write: (event) => { out.events.push(event); }, end: () => { out.ended = true; },
    };
    return out;
}
const input = () => ({ check() {}, count: (s) => log.counted.push(s), settle() {} });

test("a live turn: the same answer, and what was listened to is counted on the day's voice input", async () => {
    reset();
    const out = liveLine();
    await answerVoiceTurn({ user, io, website: false, live: true, heardSeconds: 3.2, body: { text: "what is the capital of japan", language: "en-IN", speak: true } }, out.line, input());
    assert.deepEqual(out.events.map((e) => e.type), ["session", "heard", "text", "audio", "done"]);
    assert.deepEqual(out.events[1], { type: "heard", text: "what is the capital of japan" });
    assert.equal(out.ended, true);
    assert.deepEqual(log.charged, [3.2], "the seconds Sonic listened to the person");
    assert.equal(log.counted[0], 3.2);
    assert.deepEqual(log.saved.map((m) => m.role), ["user", "assistant"]);
});

test("a live turn's refusals go to the line: the day's voice input used up, the usage used up", async () => {
    reset();
    knobs.inputAllowed = false;
    let out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { text: "hello" } }, out.line, input());
    assert.deepEqual(out.refused, { status: 429, error: "You've used today's voice minutes.", message: "You've used today's voice minutes.", code: "voice_input_cap_reached" });
    assert.equal(log.asked.length, 0);
    assert.deepEqual(log.charged, []);

    reset();
    knobs.tokensOk = false;
    out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { text: "hello" } }, out.line, input());
    assert.equal(out.refused.status, 429);
    assert.equal(out.refused.code, "ai_quota_exceeded");
    assert.deepEqual(log.charged, [2], "what was listened to is still counted, as for a turn sent as sound");
});

test("a live turn's seconds are the server's: never more than a turn's limit, never from the phone's body", async () => {
    reset();
    const out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 9999, body: { text: "hello", heardSeconds: 0, live: false } }, out.line, input());
    assert.deepEqual(log.charged, [60]);
    reset();
    // (the phone's POST cannot claim to be a live turn: `live` is not read from a body)
    await voiceTurn(request({ text: "hello", live: true, heardSeconds: 50 }), fakeResponse());
    assert.deepEqual(log.charged, []);
});

test("the live line end to end: Sonic's words in, the real turn's events out, an interrupt in the middle", async () => {
    reset();
    const events = [];
    let ears = null;
    const deps = {
        openEars: (h) => { ears = h; return { audio() {}, close() {} }; },
        sonicHears: () => true,
        loadUser: async () => user,
        accessBlock: async () => null,
        voiceTurnInput: () => input(),
        answerVoiceTurn,
        prepareTurn: prepareVoiceTurn,
    };
    const talk = createTalk({ emit: (e) => events.push(e), io, userId: "u1", choices: { language: "hi-IN", voice: "classgrid" }, deps });
    ears.onSpeechStart();
    await sleep(10);
    assert.deepEqual([reads.tokens, reads.input, reads.plan], [1, 1, 1], "the checks are read when the person begins to speak");
    ears.onSpeechEnd();
    ears.onHeard("जापान की राजधानी क्या है");
    await sleep(60);
    assert.deepEqual([reads.tokens, reads.input, reads.plan], [1, 1, 1], "... and the turn reads none of them again");
    assert.deepEqual(events.map((e) => e.type), ["partial", "session", "heard", "text", "audio", "done", "end"]);
    assert.deepEqual(events[0], { type: "partial", text: "जापान की राजधानी क्या है" }, "the words are on the phone before the turn");
    assert.ok(events.slice(1).every((e) => e.turn === 1));
    assert.match(log.asked[0].system, /The user picked Hindi/);
    // The next turn is in the chat the first one made, and is stopped by the person speaking again
    knobs.session = { id: "chat-new", user_email: user.email, ended: false };
    knobs.modelDelayMs = 150;
    ears.onHeard("और फ्रांस की");
    await sleep(40);
    ears.onSpeechStart();
    ears.onHeard("रुको, जर्मनी की बताओ");
    await sleep(400);
    const second = events.filter((e) => e.turn === 2).map((e) => e.type);
    assert.deepEqual(second, ["session", "heard"], "the stopped turn wrote nothing more");
    assert.ok(events.some((e) => e.type === "interrupt"));
    const third = events.filter((e) => e.turn === 3);
    assert.deepEqual(third.map((e) => e.type), ["session", "heard", "text", "audio", "done", "end"]);
    assert.equal(third[0].sessionId, "chat-new");
    assert.equal(third[0].isNew, false);
    const userLines = log.saved.filter((m) => m.role === "user").map((m) => m.content);
    assert.deepEqual(userLines, ["जापान की राजधानी क्या है", "और फ्रांस की", "रुको, जर्मनी की बताओ"], "every sentence the person said is in the chat, in order");
    talk.close();
});

test("the ticket request: live for a language Sonic hears, the phone's own way for the others and for support's log in as", async () => {
    reset();
    const ask = async (body, extra = {}) => { const res = fakeResponse(); await voiceLiveStart({ ...request(body), authIssuedAtMs: 1700000000000, ...extra }, res); return res.jsonBody; };
    const yes = await ask({ socketId: "abc123", language: "hi-IN" });
    assert.equal(yes.live, true);
    assert.match(yes.ticket, /^[\w-]{20,64}$/);
    assert.deepEqual(await ask({ socketId: "abc123", language: "mr-IN" }), { live: false, reason: "language" });
    assert.equal((await ask({ socketId: "abc123", language: "en-IN", back: true })).live, true, "a talk asking for its line back gets it when no other talk of the person's has it");
    assert.deepEqual(await ask({ language: "en-IN" }), { live: false, reason: "not_ready" }, "no socket id yet: a passing no, the app asks again");
    assert.deepEqual(await ask({ socketId: "abc123", language: "en-IN" }, { isImpersonating: true }), { live: false, reason: "unavailable" });
    knobs.inputAllowed = false;
    assert.deepEqual(await ask({ socketId: "abc123", language: "en-IN" }), { live: false, reason: "unavailable" });
    // (owner, 2026-12-26: the month's Amazon Bedrock limit does not stop the live voice)
    knobs.inputAllowed = true;
    knobs.bedrockCapped = true;
    try {
        assert.equal((await ask({ socketId: "abc123", language: "en-IN" })).live, true, "live with the month's Bedrock limit reached");
    } finally {
        knobs.bedrockCapped = false;
    }
});

test("a live turn with its checks read ahead: nothing is read twice, the chat's newest messages are read at the turn, and a refusal is still a refusal", async () => {
    reset();
    knobs.session = { id: "chat-7", user_email: user.email, ended: false };
    const body = { sessionId: "chat-7", language: "en-IN", speak: true, model: "" };
    const early = prepareVoiceTurn(user, body);
    await sleep(10);
    assert.deepEqual([reads.tokens, reads.input, reads.plan, reads.session, reads.history], [1, 1, 1, 1, 0]);
    let out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, early, body: { ...body, text: "hello" } }, out.line, input());
    assert.deepEqual(out.events.map((e) => e.type), ["session", "heard", "text", "audio", "done"]);
    assert.deepEqual([reads.tokens, reads.input, reads.plan, reads.session], [1, 1, 1, 1], "read once, ahead");
    assert.equal(reads.history, 1, "the chat's messages are read when the turn runs: the answer before it is in them");
    assert.equal(log.dailyTaken, 0, "(no plan: no message of the day is taken)");

    // Checks read for another chat, or a POST's turn: not used
    reset();
    knobs.session = { id: "chat-8", user_email: user.email, ended: false };
    out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, early, body: { ...body, sessionId: "chat-8", text: "hello" } }, out.line, input());
    assert.deepEqual([reads.tokens, reads.input, reads.plan], [1, 1, 1], "the turn read its own");

    // The usage is used up: the checks read ahead refuse the turn in the same words
    reset();
    knobs.tokensOk = false;
    const refused = prepareVoiceTurn(user, { language: "en-IN" });
    out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, early: refused, body: { language: "en-IN", text: "hello" } }, out.line, input());
    assert.equal(out.refused.code, "ai_quota_exceeded");
    assert.equal(log.asked.length, 0);
});

test("a live turn for a phone that plays pieces: the sentence's voice goes out as ElevenLabs makes it, in whole samples", async () => {
    reset();
    const out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, pieces: true, body: { text: "what is the capital of japan", speak: true } }, out.line, input());
    assert.deepEqual(log.spoken, ["stream:Tokyo is the capital of Japan."], "ElevenLabs' stream is read, not the whole sentence");
    const audio = out.events.filter((e) => e.type === "audio");
    const sizes = audio.map((e) => Buffer.from(e.data, "base64").length);
    assert.deepEqual(audio.map((e) => e.part), [0, 1]);
    assert.deepEqual(sizes, [11000, 9302], "a piece from a fifth of a second of sound on, an odd byte carried to the next piece, the rest at the end");
    assert.ok(audio.every((e) => e.index === 0 && e.text === "Tokyo is the capital of Japan." && e.sampleRate === 24000));
    assert.deepEqual(out.events.map((e) => e.type), ["session", "heard", "text", "audio", "audio", "done"]);
    // An app that does not: one whole sentence, as before
    reset();
    const whole = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { text: "hello", speak: true } }, whole.line, input());
    assert.deepEqual(whole.events.filter((e) => e.type === "audio").map((e) => e.part), [undefined]);
    assert.deepEqual(log.spoken, ["Tokyo is the capital of Japan."]);
});

test("a phone that asks for the voice compressed gets one whole mp3 a sentence, in a live turn and in a posted one", async () => {
    reset();
    const out = liveLine();
    // (it wins over the pieces: a compressed sentence is one file)
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, pieces: true, body: { text: "what is the capital of japan", speak: true, voiceAudio: "mp3" } }, out.line, input());
    assert.deepEqual(log.spoken, ["Tokyo is the capital of Japan."], "the whole sentence is asked for, not ElevenLabs' stream of raw sound");
    assert.deepEqual(log.formats, ["mp3_24000_48"]);
    const audio = out.events.filter((e) => e.type === "audio");
    assert.equal(audio.length, 1);
    assert.deepEqual([audio[0].encoding, audio[0].format, audio[0].part], ["mp3", "mp3_24000_48", undefined]);
    assert.equal(Buffer.from(audio[0].data, "base64").length, 6001, "every byte of the file, an odd count too");
    // The day's voice minutes count the second it plays (6001 bytes at 48 thousand bits a second), not its bytes as raw sound
    assert.ok(log.counted.every((seconds) => seconds < 4), JSON.stringify(log.counted));
    // An app that asks for nothing: raw sound, as before
    reset();
    const raw = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { text: "hello", speak: true } }, raw.line, input());
    assert.deepEqual(log.formats, ["pcm_24000"]);
    assert.equal(raw.events.find((e) => e.type === "audio").encoding, undefined);
});

test("a posted turn that carries the person's own sound and asks for the voice compressed: both are read, each from its own field", async () => {
    reset();
    const out = liveLine();
    await answerVoiceTurn({ user, io, body: { audio: Buffer.alloc(32000).toString("base64"), sampleRate: 16000, speak: true, voiceAudio: "mp3" } }, out.line, input());
    assert.deepEqual(log.formats, ["mp3_24000_48"], JSON.stringify(out.events.map((e) => e.type)));
    assert.equal(out.events.find((e) => e.type === "audio")?.encoding, "mp3");
});

test("the user speaks over an answer that was working: the next turn is told it was no request to cancel, and the work is sent again", async () => {
    reset();
    knobs.session = { id: "chat-9", user_email: user.email, ended: false };
    Object.assign(knobs, { askAgent: "Check the user's Gmail for new emails", agentHangs: true });
    const body = { sessionId: "chat-9", language: "en-IN", speak: true, model: "" };
    // The Agent is at work when the user speaks: the live line closes the turn
    let out = liveLine();
    const first = answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { ...body, text: "check my gmail" } }, out.line, input());
    await sleep(60);
    assert.equal(log.agent.length, 1);
    assert.doesNotMatch(log.agent[0], /cut off/);
    out.closeFn();
    await first;
    const cutAnswer = JSON.parse(log.saved.find((m) => m.role === "assistant").content);
    assert.match(cutAnswer.content, /^Let me check that\.\n\n_\(Stopped\.\)_$/);
    assert.deepEqual(cutAnswer.steps.map((s) => [s.tool, s.status, s.result]), [["ask_classgrid", "error", "Stopped."]]);
    // What they said over it is the next turn: the AI gets the note in front of their words, and the Agent is told too
    knobs.agentHangs = false;
    knobs.chat = [{ role: "user", content: "check my gmail" }, { role: "assistant", content: cutAnswer.content }, { role: "system", content: "[SYSTEM NOTE: the user stopped (interrupted) this answer of yours before it finished. Whatever it did before that is done.]" }];
    out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { ...body, text: "hello are you there" } }, out.line, input());
    // (what the model was given when the turn of these words first asked it)
    const askedWith = (words) => log.asked.map((a) => a.messages.at(-1).content).find((c) => typeof c === "string" && c.includes(words));
    const asked = askedWith("hello are you there");
    assert.match(asked, /voice mode\. Your last answer was cut short only because the user began to speak over it/);
    assert.match(asked, /never ask whether to try again/);
    assert.match(asked, /did not finish \("Check the user's Gmail for new emails"\)\. Send it again now with ask_classgrid/);
    assert.ok(asked.indexOf("the user stopped (interrupted)") < asked.indexOf("voice mode. Your last answer") && asked.indexOf("voice mode. Your last answer") < asked.indexOf("hello are you there"), "after the chat's own notes, in front of the user's words");
    assert.equal(log.agent.length, 2);
    assert.match(log.agent[1], /Your last try at this was cut off only because the user spoke over it in the talk: that was not a request to cancel it\. Do it now/);
    assert.deepEqual(out.events.map((e) => e.type).filter((t) => t !== "audio"), ["session", "heard", "text", "tool", "tool", "text", "done"]);
    // The note is for that one turn: the turn after it is an ordinary one
    out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { ...body, text: "thank you" } }, out.line, input());
    assert.doesNotMatch(askedWith("thank you"), /cut short/);
    assert.equal(log.agent.length, 3);
    assert.doesNotMatch(log.agent.at(-1), /cut off/);
});

test("an answer that was not cut, and one cut before it wrote anything, leave no note", async () => {
    reset();
    knobs.session = { id: "chat-10", user_email: user.email, ended: false };
    const body = { sessionId: "chat-10", language: "en-IN", speak: true, model: "" };
    let out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { ...body, text: "what is the capital of japan" } }, out.line, input());
    knobs.modelDelayMs = 200;
    out = liveLine();
    const cut = answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { ...body, text: "and of china" } }, out.line, input());
    await sleep(40);
    out.closeFn();
    await cut;
    knobs.modelDelayMs = 0;
    out = liveLine();
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { ...body, text: "hello" } }, out.line, input());
    assert.doesNotMatch(log.asked.at(-1).messages.at(-1).content, /cut short/);
});

// Owner, 2026-12-26: "Only two models will speak. One is DeepSeek and one is Claude Haiku." A Gemini model is never
// the backup, even when one could be used.
test("the fast voice model cannot answer: Claude Haiku speaks, a Gemini model is never asked", async () => {
    reset();
    knobs.fallbackFails = true;
    knobs.claudeFor = "claude-haiku-5-5";
    knobs.geminiFor = "google/gemini-4-hydrogen";
    const res = fakeResponse();
    await voiceTurn(request({ text: "what is the capital of japan", language: "en-IN", voice: "classgrid" }), res);
    assert.deepEqual(log.kinds.map((k) => k.kind), ["fallback", "claude"]);
    assert.equal(log.kinds[1].model, "claude-haiku-5-5");
    assert.ok(!log.kinds.some((k) => k.kind === "gemini" || /gemini/i.test(String(k.model))), "no Gemini model was asked");
    const events = res.events();
    assert.equal(events.find((e) => e.type === "text")?.delta, "Tokyo is the capital of Japan.");
    assert.ok(events.some((e) => e.type === "audio"), "the answer is spoken");
    assert.deepEqual(log.saved.map((m) => m.role), ["user", "assistant"]);
});

test("the fast voice model cannot answer and Claude Haiku is switched off: the turn fails, a Gemini model is still not asked", async () => {
    reset();
    knobs.fallbackFails = true;
    knobs.geminiFor = "google/gemini-4-hydrogen";
    const res = fakeResponse();
    await voiceTurn(request({ text: "what is the capital of japan", language: "en-IN", voice: "classgrid" }), res);
    assert.deepEqual(log.kinds.map((k) => k.kind), ["fallback"]);
    assert.ok(!res.events().some((e) => e.type === "audio"), "nothing is spoken by another model");
});

// Owner, 2026-12-26: "You need to force DeepSeek to pass the work." In the desktop app's talk the fast voice model
// answered a request for work in words only; the server asks it once more, and there it has to hand the work over or
// say there is nothing to start.
test("the desktop talk: an answer in words only is followed by the check, and the work it names is handed over", async () => {
    reset();
    knobs.checkHands = "Open wikipedia.com in the browser";
    const out = liveLine();
    knobs.session = { id: "chat-d1", user_email: user.email, ended: false };
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { text: "open wikipedia", language: "en-IN", speak: true, desktop: true, model: "gpt-6.2-sol", sessionId: "chat-d1" } }, out.line, input());
    assert.deepEqual(log.kinds.map((k) => [k.kind, !!k.mustCall]), [["fallback", false], ["fallback", true]]);
    assert.deepEqual(log.kinds[1].tools, ["hand_to_chat", "nothing_to_start"]);
    assert.match(log.kinds[1].lines, /User: open wikipedia\nAssistant: Tokyo is the capital of Japan\./, "the check sees what was asked and what was answered");
    const handoff = out.events.find((e) => e.type === "handoff");
    assert.equal(handoff?.request, "Open wikipedia.com in the browser");
    assert.ok(out.events.findIndex((e) => e.type === "handoff") < out.events.findIndex((e) => e.type === "done"), "handed over before the turn is done");
    assert.equal(out.events.filter((e) => e.type === "text").map((e) => e.delta).join(""), "Tokyo is the capital of Japan.", "nothing more is said");
});

test("the desktop talk: the check finds nothing to start, or fails, and the turn ends as before", async () => {
    reset();
    let out = liveLine();
    knobs.session = { id: "chat-d2", user_email: user.email, ended: false };
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { text: "what is the capital of japan", language: "en-IN", speak: true, desktop: true, model: "gpt-6.2-sol", sessionId: "chat-d2" } }, out.line, input());
    assert.deepEqual(log.kinds.map((k) => !!k.mustCall), [false, true]);
    assert.ok(!out.events.some((e) => e.type === "handoff"));
    assert.equal(out.events.at(-1).type, "done");

    reset();
    knobs.checkFails = true;
    out = liveLine();
    knobs.session = { id: "chat-d3", user_email: user.email, ended: false };
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { text: "open wikipedia", language: "en-IN", speak: true, desktop: true, model: "gpt-6.2-sol", sessionId: "chat-d3" } }, out.line, input());
    assert.ok(!out.events.some((e) => e.type === "handoff"));
    assert.equal(out.events.at(-1).type, "done", "a failed check does not fail the turn");
    assert.ok(out.events.some((e) => e.type === "audio"), "the answer was still spoken");
});

test("the check is the desktop talk's only: a picked Claude model, a turn that tells how work ended, and the phone are not checked", async () => {
    // (a picked Claude model speaks itself and hands over itself)
    reset();
    knobs.checkHands = "Open wikipedia.com in the browser";
    let out = liveLine();
    knobs.session = { id: "chat-d4", user_email: user.email, ended: false };
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { text: "open wikipedia", language: "en-IN", speak: true, desktop: true, model: "claude-opus-5-5", sessionId: "chat-d4" } }, out.line, input());
    assert.ok(!log.kinds.some((k) => k.mustCall), "no check for a Claude model that speaks itself");
    assert.ok(!out.events.some((e) => e.type === "handoff"));
    // (the phone's talk)
    reset();
    knobs.checkHands = "Open wikipedia.com in the browser";
    out = liveLine();
    knobs.session = { id: "chat-d5", user_email: user.email, ended: false };
    await answerVoiceTurn({ user, io, live: true, heardSeconds: 2, body: { text: "open wikipedia", language: "en-IN", speak: true, sessionId: "chat-d5" } }, out.line, input());
    assert.ok(!log.kinds.some((k) => k.mustCall), "no check on the phone");
    // (a turn that only tells how the work ended starts none)
    reset();
    knobs.checkHands = "Open wikipedia.com in the browser";
    out = liveLine();
    knobs.session = { id: "chat-d6", user_email: user.email, ended: false };
    await answerVoiceTurn({ user, io, live: true, note: true, heardSeconds: 0, body: { text: "[Update from the work, not said by the user: the work you started for the user has finished.]", language: "en-IN", speak: true, desktop: true, model: "gpt-6.2-sol", sessionId: "chat-d6" } }, out.line, input());
    assert.ok(!log.kinds.some((k) => k.mustCall), "no check in a turn that tells how work ended");
});
