// The live voice line (owner, 2026-12-19: "implement this in the real backend and the mobile phone"): the phone's
// voice mode held open as one talk instead of one request a turn.
//
//   phone ── microphone, as it is heard ──▶ this line ──▶ Sonic (services/sonic-ears.service.js): began to speak,
//                                                          stopped, the words
//   phone ◀── the turn's events ── this line ◀── the same voice turn the phone's POST runs
//                                                 (controllers/ai-voice.controller.js answerVoiceTurn): the model the
//                                                 person picked, its tools, ElevenLabs in the picked voice, the
//                                                 plan's checks, the credits, the chat
//
// How a talk starts: POST /api/ai/voice/live (the route's own sign-in checks) gives a ticket for the phone's socket,
// and the socket's "voice:start" hands it in. So the line is opened by a request that passed every check a voice
// turn's request passes, and each turn is checked again (the person's row, a blocked account, maintenance).
//
// The socket's events
//   phone → server   voice:start { ticket, sessionId?, model?, voice?, language?, speak? }   ack { ok, code? }
//                    voice:audio  base64 (or bytes) of 16 kHz 16-bit mono sound, about 100 ms a piece
//                    voice:set    { sessionId?, model?, voice?, language?, speak? }   a choice changed in the talk
//                    voice:barge  the person stopped the answer by hand
//                    voice:stop   the talk is over
//   server → phone   voice:event  one object, `type`:
//                      the turn's own (as the POST's stream: session, heard, notice, text, audio, tool, done, error),
//                      each with `turn` (the turn's number in this talk), then { type: "end", turn }
//                      partial   { text }   the words so far of a long sentence that is still being said
//                      hold      the person began to speak while an answer may be playing: the phone pauses it
//                      resume    ... and it was nothing (a cough, the answer's own echo): the phone plays on
//                      interrupt the person said something: whatever is playing or being written is dropped
//                      live_ended { reason }   this line is over; the phone hears its own way from here
//
// Interrupting, like a person does (the owner's test page, the same day): the answer is paused the moment the person
// starts to speak and dropped when their words arrive; a sound with no words in it costs the answer nothing.
import crypto from "node:crypto";
import redis from "../config/redis.js";

const TICKET_TTL_S = 60;
const ticketKey = (id) => `voice:live:ticket:${id}`;
const MAX_CHUNK_BYTES = 64 * 1024; // (100 ms is 3,200 bytes)
const MAX_BYTES_A_SECOND = 32000 * 4; // four times as fast as sound is made: more is not a microphone
const HOLD_WAIT_MS = 1500; // after the person stopped: their words come at once, or there were none
const HOLD_MAX_MS = 8000; // a sound that never "stops" (a fan, a road): the answer plays on
const ECHO_AFTER_MS = 1500; // the answer's last words can still come back this long after their sound was sent
const FALSE_HOLDS = 2; // an answer paused this many times for nothing (a phone that hears its own speaker)...
const NO_HOLD_MS = 60 * 1000; // ...is not paused again for this long: words still stop it, a sound does not
const IDLE_END_MS = 10 * 60 * 1000; // nothing said for this long: the line is closed (the phone's own hearing costs nothing)
const MAX_HEARD_CHARS = 4000;
const NO_WORDS = /^[\s.,!?…\-]*$/;
const HEARD_SECONDS_MAX = 60;

/** A ticket for one socket to open one live talk. Kept in Redis: the request and the socket can be on two processes. */
export async function makeLiveTicket({ userId, socketId, issuedAtMs = null, website = false }) {
    const id = crypto.randomBytes(24).toString("base64url");
    await redis.set(ticketKey(id), JSON.stringify({ userId: String(userId), socketId: String(socketId || ""), issuedAtMs, website: !!website }), "EX", TICKET_TTL_S);
    return id;
}

async function takeLiveTicket(id) {
    if (typeof id !== "string" || !/^[\w-]{20,64}$/.test(id)) return null;
    const [[, raw]] = await redis.multi().get(ticketKey(id)).del(ticketKey(id)).exec();
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

const words = (text) => String(text || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
/**
 * Whether what was heard is the answer's own voice coming back through the microphone: three words or more, nearly
 * all of them words the answer has just said. A short "stop" or "wait" is never taken for an echo.
 */
export function isEcho(heard, said) {
    const h = words(heard);
    if (h.length < 3) return false;
    const spoken = new Set(words(said).slice(-150));
    if (!spoken.size) return false;
    return h.filter((w) => spoken.has(w)).length / h.length >= 0.8;
}

const cleanChoices = (o, before = {}) => {
    const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
    const next = { ...before };
    if (o && typeof o === "object") {
        for (const [key, max] of [["sessionId", 80], ["model", 120], ["voice", 80], ["language", 20]]) {
            const v = text(o[key], max);
            if (v !== undefined) next[key] = v;
        }
        if (typeof o.speak === "boolean") next.speak = o.speak;
    }
    return next;
};

async function realDeps() {
    const [ears, auth, input, controller, { default: User }, spend, { default: AiUsageLog }] = await Promise.all([
        import("./sonic-ears.service.js"),
        import("../middleware/auth.middleware.js"),
        import("./voice-input-limit.service.js"),
        import("../controllers/ai-voice.controller.js"),
        import("../models/User.js"),
        import("./bedrock-spend.service.js"),
        import("../models/AiUsageLog.js"),
    ]);
    return {
        openEars: ears.openEars,
        sonicHears: ears.sonicHears,
        // (the person's row as a request reads it: kept a few seconds, a fresh document each time)
        loadUser: async (userId) => { const row = await auth.keptUser(userId); return row ? User.hydrate(row) : null; },
        accessBlock: async (user, issuedAtMs) => auth.getUserAccessBlock(user, { ...(typeof issuedAtMs === "number" ? { issuedAtMs } : {}), settings: await auth.keptSettings() }),
        voiceTurnInput: input.voiceTurnInput,
        answerVoiceTurn: controller.answerVoiceTurn,
        // Sonic's cost: on the month's Amazon count as it is used, and one line in the usage log when the talk ends
        countUsd: (tokens) => spend.countBedrockUsd(ears.sonicUsd(tokens)).catch(() => 0),
        logUse: ({ user, tokens, seconds, turns }) => AiUsageLog.create({
            organization_id: user?.organization_id || null, userId: user?._id, provider: "bedrock", model: ears.SONIC_USAGE_MODEL, feature: "chat_ai",
            promptTokens: tokens.speechIn + tokens.textIn, completionTokens: tokens.speechOut + tokens.textOut, totalTokens: tokens.speechIn + tokens.textIn + tokens.speechOut + tokens.textOut, success: true,
            metadata: { poolTokens: 0, voiceLive: true, ...tokens, usd: Math.round(ears.sonicUsd(tokens) * 1e6) / 1e6, seconds: Math.round(seconds), turns },
        }).catch((e) => console.error("[voice live] usage log:", e.message)),
    };
}

/**
 * One live talk. `emit(event)` sends to the phone. Returns { audio(chunk), set(choices), barge(), close(reason) }.
 * `deps` are the real parts unless a test gives its own.
 */
export function createTalk({ emit, io = null, userId, issuedAtMs = null, website = false, choices = {}, deps, onClosed = null }) {
    let set = cleanChoices(choices);
    let turnNo = 0, closed = false;
    let running = null; // the turn that is being answered: { no, stop(), said }
    let lastSaid = ""; // the newest answer's words so far
    let playingUntil = 0; // when the sound sent for it has been played on the phone, about
    let held = false, resumeTimer = null, holdTimer = null, idleTimer = null;
    let falseHolds = 0, noHoldUntil = 0;
    let speechStartedAt = 0, lastUser = null;
    let pending = []; // what was heard and not yet given to a turn: { heard, seconds }
    const playing = (slack = 0) => Date.now() < playingUntil + slack;
    let chain = Promise.resolve();
    const openedAt = Date.now();
    const used = { speechIn: 0, speechOut: 0, textIn: 0, textOut: 0 };
    let rate = { at: 0, bytes: 0 };
    const send = (event) => { if (!closed) emit(event); };
    const resume = () => {
        clearTimeout(resumeTimer); resumeTimer = null;
        clearTimeout(holdTimer); holdTimer = null;
        if (held) {
            held = false;
            send({ type: "resume" });
            // (paused for nothing, again and again: this phone hears its own speaker, so the pausing rests a while)
            if (++falseHolds >= FALSE_HOLDS) { falseHolds = 0; noHoldUntil = Date.now() + NO_HOLD_MS; }
        }
    };
    const idle = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => close("idle"), IDLE_END_MS);
        idleTimer.unref?.();
    };

    const ears = deps.openEars({
        onSpeechStart() {
            if (closed) return;
            if (!speechStartedAt) speechStartedAt = Date.now();
            clearTimeout(resumeTimer); resumeTimer = null;
            // An answer's voice is playing: the phone pauses it until it is known whether words were said
            if (playing(300) && !held && Date.now() >= noHoldUntil) {
                held = true;
                send({ type: "hold" });
                clearTimeout(holdTimer);
                holdTimer = setTimeout(resume, HOLD_MAX_MS);
            }
        },
        onSpeechEnd() {
            if (closed || !held) return;
            clearTimeout(resumeTimer);
            resumeTimer = setTimeout(resume, HOLD_WAIT_MS);
        },
        onHeard(text) {
            if (closed) return;
            const heard = String(text || "").replace(/\s+/g, " ").trim().slice(0, MAX_HEARD_CHARS);
            const startedAt = speechStartedAt;
            speechStartedAt = 0;
            // Nothing said, or the answer's own voice came back through the microphone: the answer plays on
            if (!heard || NO_WORDS.test(heard) || (playing(ECHO_AFTER_MS) && isEcho(heard, lastSaid))) { resume(); return; }
            clearTimeout(resumeTimer); resumeTimer = null;
            clearTimeout(holdTimer); holdTimer = null;
            const wasHeld = held;
            held = false;
            if (wasHeld) falseHolds = 0;
            idle();
            // How long the person spoke, by this server's clock (never the phone's word): from when Sonic said they
            // began; a turn whose start was not seen is counted by its words
            const seconds = Math.min(HEARD_SECONDS_MAX, startedAt ? Math.max(0.5, (Date.now() - startedAt) / 1000) : Math.max(1, words(heard).length / 2.5));
            // Whatever is being written or played is dropped: the person said something
            if (running) running.stop();
            // (a paused answer is behind this server's clock on the phone: it is dropped there too)
            if (running || wasHeld || playing(ECHO_AFTER_MS)) send({ type: "interrupt" });
            lastSaid = "";
            playingUntil = 0;
            pending.push({ heard, seconds });
            // (one after another: a stopped answer is saved in the chat before the next turn reads the chat. Words
            // said while that is done are answered together, as one turn.)
            chain = chain.then(() => {
                if (closed || !pending.length) return null;
                const said = pending;
                pending = [];
                return runTurn(++turnNo, said.map((p) => p.heard).join(" ").slice(0, MAX_HEARD_CHARS), Math.min(HEARD_SECONDS_MAX, said.reduce((n, p) => n + p.seconds, 0)));
            }).catch((e) => console.error("[voice live] turn failed:", e));
        },
        onPartial(text) {
            const soFar = String(text || "").replace(/\s+/g, " ").trim().slice(0, MAX_HEARD_CHARS);
            // (never the answer's own voice coming back)
            if (soFar && !(playing(ECHO_AFTER_MS) && isEcho(soFar, lastSaid))) send({ type: "partial", text: soFar });
        },
        onUsage(tokens) {
            for (const k of Object.keys(used)) used[k] += Number(tokens?.[k]) || 0;
            deps.countUsd?.(tokens);
        },
        onError() { close("hearing_failed"); },
    });
    idle();

    async function runTurn(no, heard, heardSeconds) {
        if (closed) return;
        let ended = false, onLineClose = null;
        const me = { no, stop() { if (ended) return; ended = true; try { onLineClose?.(); } catch { /* the turn is over */ } } };
        running = me;
        const line = {
            refuse: (status, payload) => { if (!ended && !closed) emit({ type: "error", turn: no, status, ...payload }); },
            open() {},
            // (a turn stopped while its checks were still running hears of it the moment it asks)
            onClose: (fn) => { onLineClose = fn; if (ended) queueMicrotask(() => { try { fn(); } catch { /* the turn is over */ } }); },
            ended: () => ended || closed,
            write(event) {
                if (ended || closed) return;
                if (event.type === "session" && event.sessionId) set.sessionId = String(event.sessionId);
                if (event.type === "text" && typeof event.delta === "string") lastSaid += event.delta;
                // (16-bit sound as base64: how long it plays, after what was sent before it)
                if (event.type === "audio" && typeof event.data === "string" && event.data) {
                    playingUntil = Math.max(Date.now(), playingUntil) + (event.data.length * 0.75 / 2 / (Number(event.sampleRate) || 24000)) * 1000;
                }
                emit({ ...event, turn: no });
            },
            end() { if (!ended && !closed) emit({ type: "end", turn: no }); ended = true; },
        };
        let voiceInput = null;
        try {
            const user = await deps.loadUser(userId);
            if (!user) { line.refuse(401, { error: "Please sign in to use Classgrid AI.", message: "Please sign in to use Classgrid AI.", code: "not_signed_in" }); close("signed_out"); return; }
            lastUser = user;
            const block = await deps.accessBlock(user, issuedAtMs);
            if (block) { line.refuse(block.status, { ...block.body, error: block.body?.message, code: block.body?.code || "not_allowed" }); close("not_allowed"); return; }
            if (ended || closed) return;
            voiceInput = deps.voiceTurnInput(user);
            await deps.answerVoiceTurn({
                user, io, website, live: true, heardSeconds,
                body: { text: heard, sessionId: set.sessionId || "", voice: set.voice || "", language: set.language || "", speak: set.speak !== false, model: set.model || "" },
            }, line, voiceInput);
        } catch (e) {
            console.error("[voice live] turn error:", e);
            line.write({ type: "error", message: "Classgrid AI could not answer just now. Say it again in a moment.", code: "voice_turn_failed" });
        } finally {
            try { voiceInput?.settle(); } catch (e) { console.error("[voice live] voice input not settled:", e.message); }
            line.end();
            if (running === me) running = null;
        }
    }

    function close(reason = "stopped") {
        if (closed) return;
        if (reason !== "stopped" && reason !== "disconnected") { try { emit({ type: "live_ended", reason }); } catch { /* the phone has gone */ } }
        closed = true;
        clearTimeout(resumeTimer); clearTimeout(holdTimer); clearTimeout(idleTimer);
        if (running) running.stop();
        try { ears.close(); } catch { /* already closed */ }
        if (Object.values(used).some((n) => n > 0)) deps.logUse?.({ user: lastUser || { _id: userId }, tokens: { ...used }, seconds: (Date.now() - openedAt) / 1000, turns: turnNo });
        onClosed?.(reason);
    }

    return {
        audio(chunk) {
            if (closed) return;
            const size = typeof chunk === "string" ? Math.floor(chunk.length * 0.75) : Buffer.isBuffer(chunk) ? chunk.length : 0;
            if (!size || size > MAX_CHUNK_BYTES) return;
            // (a second's worth of sound a second, with room for a burst after a slow moment of the network)
            const now = Date.now();
            if (now - rate.at >= 1000) rate = { at: now, bytes: 0 };
            rate.bytes += size;
            if (rate.bytes > MAX_BYTES_A_SECOND) return;
            ears.audio(chunk);
        },
        set(next) {
            if (closed) return;
            set = cleanChoices(next, set);
            // A language Sonic does not hear was picked in the middle of the talk: the phone hears it its own way
            if (!deps.sonicHears(set.language)) close("language");
        },
        barge() {
            if (closed) return;
            clearTimeout(resumeTimer); resumeTimer = null;
            clearTimeout(holdTimer); holdTimer = null;
            held = false;
            lastSaid = "";
            playingUntil = 0;
            if (running) running.stop();
        },
        close,
        get closed() { return closed; },
    };
}

// One live talk for a person at a time on this process (a second phone's talk ends the first one's line)
const talks = new Map();

/** The socket's part of the live line (services/socket.service.js, for every connection). */
export function registerVoiceLiveSocket(socket, { io = null, deps: given = null } = {}) {
    let talk = null;
    const emit = (event) => socket.emit("voice:event", event);
    socket.on("voice:start", async (opts, ack) => {
        const answer = typeof ack === "function" ? ack : () => {};
        try {
            const ticket = await takeLiveTicket(opts?.ticket);
            if (!ticket || ticket.userId !== String(socket.userId) || (ticket.socketId && ticket.socketId !== socket.id)) return answer({ ok: false, code: "bad_ticket" });
            const deps = given || await realDeps();
            const choices = cleanChoices(opts);
            if (!deps.sonicHears(choices.language)) return answer({ ok: false, code: "language" });
            if (talk) talk.close("stopped");
            const userId = ticket.userId;
            talks.get(userId)?.close("replaced");
            const mine = createTalk({
                emit, io, userId, issuedAtMs: ticket.issuedAtMs, website: ticket.website, choices, deps,
                onClosed: () => { if (talks.get(userId) === mine) talks.delete(userId); if (talk === mine) talk = null; },
            });
            talk = mine;
            talks.set(userId, mine);
            answer({ ok: true });
        } catch (e) {
            console.error("[voice live] could not start:", e);
            answer({ ok: false, code: "live_unavailable" });
        }
    });
    socket.on("voice:audio", (chunk) => { talk?.audio(chunk); });
    socket.on("voice:set", (opts) => { talk?.set(opts); });
    socket.on("voice:barge", () => { talk?.barge(); });
    socket.on("voice:stop", () => { talk?.close("stopped"); });
    socket.on("disconnect", () => { talk?.close("disconnected"); });
}
