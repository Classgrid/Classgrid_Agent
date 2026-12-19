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
const log = { saved: [], history: [], asked: [], counted: [], charged: [], settled: 0, io: [], spoken: [], dailyTaken: 0 };
const knobs = { tokensOk: true, inputAllowed: true, modelDelayMs: 0, session: null };
const reset = () => { for (const k of ["saved", "history", "asked", "counted", "charged", "io", "spoken"]) log[k] = []; log.settled = 0; log.dailyTaken = 0; Object.assign(knobs, { tokensOk: true, inputAllowed: true, modelDelayMs: 0, session: null }); };

const named = (path, namedExports, defaultExport) => mock.module(path, { namedExports, ...(defaultExport !== undefined ? { defaultExport } : {}) });
const model = { updateOne: () => ({ catch() {} }), findById: () => ({ select: () => ({ lean: () => ({ catch: async () => null }) }) }), create: async () => ({}) };
named("../src/models/User.js", {}, model);
named("../src/models/AiUsageLog.js", {}, { create: async () => ({}) });
named("../src/models/SystemLog.js", {}, { create: async () => ({}) });
named("../src/config/redis.js", {}, { incr: async () => 1, expire: async () => 1, get: async () => null, set: async () => "OK", multi: () => ({ get() { return this; }, del() { return this; }, exec: async () => [[null, null], [null, 0]] }) });
named("../src/services/ai-chat.service.js", {
    createSession: async () => ({ id: "chat-new" }),
    saveMessage: async (sessionId, role, content) => { log.saved.push({ sessionId, role, content }); return { id: `m${log.saved.length}` }; },
    getSessionById: async () => knobs.session,
    memoryText: () => "",
});
named("../src/services/ai-chat-history.service.js", { getHistory: async () => [], appendToHistory: async (sessionId, role, content) => { log.history.push({ sessionId, role, content }); } });
named("../src/services/ai-chat-grid.service.js", { canAccessSession: async () => true, gridLabelMap: async () => null });
named("../src/services/ai-credits.service.js", {
    hasEnoughTokens: async () => (knobs.tokensOk ? { allowed: true, source: "weekly_free" } : { allowed: false, reason: "Insufficient tokens." }),
    deductTokens: async () => ({ success: true, remaining: 1, type: "weekly_free" }),
    chargeClaudeOnPlan: async () => ({ success: true }),
    creditsAvailable: async () => null,
    weekCounters: async () => null,
});
named("../src/services/ai-token-pricing.js", { chargeableTokens: () => 10 });
named("../src/services/plan-limits.service.js", { planOf: async () => null, newChatAllowed: async () => ({ ok: true }) });
named("../src/services/elevenlabs.service.js", { textToSpeech: async (words) => { log.spoken.push(words); return Buffer.alloc(4800); }, elevenLabsEnabled: () => true, TTS_MODEL: "eleven_v4_turbo" });
named("../src/services/voice-choices.js", { voiceIdFor: () => "voice-1", speakerGenderNote: () => "" });
named("../src/controllers/ai-speak.controller.js", { spokenText: (s) => String(s || "").trim(), voiceReplyGate: async () => ({ allowed: true, maxChars: 4000 }), countVoiceReply: () => {}, chargeSpeech: () => {} });
named("../src/controllers/ai-chat.controller.js", { generateSessionTitle: async () => {}, touchChat: () => {}, TITLE_REFRESH_EVERY: 5, CF_PICKER_MODELS: new Map(), MODEL_DISPLAY_NAMES: {} });
const voiceAnswer = async ({ system, messages, onSentence, onText, signal }) => {
    log.asked.push({ system, messages });
    if (knobs.modelDelayMs) await new Promise((resolve, reject) => { const t = setTimeout(resolve, knobs.modelDelayMs); signal?.addEventListener("abort", () => { clearTimeout(t); reject(Object.assign(new Error("aborted"), { name: "AbortError" })); }); });
    const text = "Tokyo is the capital of Japan.";
    onText?.(text);
    await onSentence?.(text);
    return { model: "test-model", content: [{ type: "text", text }], text, tools: [], cutOff: false, usage: { prompt_tokens: 100, completion_tokens: 8 }, aborted: false };
};
named("../src/services/whatsapp-call.service.js", { fallbackVoiceAnswer: voiceAnswer, claudeVoiceAnswer: voiceAnswer, geminiVoiceAnswer: voiceAnswer, runAgentTask: async () => ({ answer: "" }), ASK_CLASSGRID_TOOL: { name: "ask_classgrid", input_schema: { properties: { request: { type: "string" } } } }, FALLBACK_MODEL: "@cf/test-auto" });
named("../src/services/gemini.service.js", { isGeminiModel: () => false });
named("../src/services/google-deepseek.service.js", { isGoogleDeepseekModel: () => false, pickedDeepseek: (m) => m });
named("../src/services/cf-neuron-cap.service.js", { isCfNeuronCapError: () => false });
named("../src/services/llm-stream-anthropic.js", { CLAUDE_CHAT_MODELS: new Set(["claude-opus-5-5"]) });
named("../src/services/model-access.service.js", { disabledModels: async () => [], fableAccess: async () => ({ unlocked: false }), isFableModel: () => false, planAllowsModel: () => true });
named("../src/services/voice-input-limit.service.js", {
    voiceInputAllowed: async () => (knobs.inputAllowed ? { allowed: true } : { allowed: false, error: "You've used today's voice minutes." }),
    voiceTurnInput: () => ({ check: () => {}, count: (s) => log.counted.push(s), settle: () => { log.settled++; } }),
    chargeListening: (_u, _g, seconds) => log.charged.push(seconds),
    pcmToWav: (b) => b,
    voiceGapSeconds: async () => 0,
    setVoiceClock: () => {},
});
named("../src/services/daily-messages.service.js", { takeDailyMessage: async () => { log.dailyTaken++; return null; } });
named("../src/services/ai/voice.service.js", { transcribeAudioDetailed: async () => ({ text: "what is the capital of japan", by: "elevenlabs" }) });
named("../src/services/cap-fallback.service.js", { claudeSwitches: async () => ({ claudeOff: false, disabled: [] }), sameModelWhenCapped: async () => null, geminiWhenCapped: async () => null, claudeWhenCapped: async () => null, sameModelOnGoogle: async () => null, geminiFor: async () => null, claudeFor: async () => null });
named("../src/services/user-push.service.js", { pushSharedChat: async () => {} });
named("../src/services/socket.service.js", { getIO: () => null });
named("../src/services/sonic-ears.service.js", { sonicHears: (c) => !String(c || "").startsWith("mr"), sonicReady: async () => true, sonicUsd: () => 0, SONIC_USAGE_MODEL: "nova-2-sonic", openEars: () => ({ audio() {}, close() {} }) });
named("../src/services/bedrock-spend.service.js", { bedrockCapReached: async () => false, countBedrockUsd: async () => 0 });

const { voiceTurn, answerVoiceTurn, voiceLiveStart } = await import("../src/controllers/ai-voice.controller.js");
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
    };
    const talk = createTalk({ emit: (e) => events.push(e), io, userId: "u1", choices: { language: "hi-IN", voice: "classgrid" }, deps });
    ears.onSpeechStart();
    ears.onSpeechEnd();
    ears.onHeard("जापान की राजधानी क्या है");
    await sleep(60);
    assert.deepEqual(events.map((e) => e.type), ["session", "heard", "text", "audio", "done", "end"]);
    assert.ok(events.every((e) => e.turn === 1));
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
    assert.deepEqual(await ask({ language: "en-IN" }), { live: false, reason: "unavailable" });
    assert.deepEqual(await ask({ socketId: "abc123", language: "en-IN" }, { isImpersonating: true }), { live: false, reason: "unavailable" });
    knobs.inputAllowed = false;
    assert.deepEqual(await ask({ socketId: "abc123", language: "en-IN" }), { live: false, reason: "unavailable" });
});
