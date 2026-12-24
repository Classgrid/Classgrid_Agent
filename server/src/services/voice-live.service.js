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
//   phone → server   voice:start { ticket, sessionId?, model?, voice?, language?, speak?, pieces?, voiceAudio? }   ack { ok, code? }
//                                 (pieces: this app plays a sentence's raw voice in pieces as it is made;
//                                  voiceAudio: "mp3": this app decodes, so each sentence comes as one compressed file,
//                                  an eighth of the raw sound, which a phone's line carries in time)
//                    voice:audio  base64 (or bytes) of 16 kHz 16-bit mono sound, about 100 ms a piece
//                    voice:set    { sessionId?, model?, voice?, language?, speak? }   a choice changed in the talk
//                    voice:barge  the person stopped the answer by hand
//                    voice:stop   the talk is over
//   server → phone   voice:event  one object, `type`:
//                      the turn's own (as the POST's stream: session, heard, notice, text, audio, tool, done, error),
//                      each with `turn` (the turn's number in this talk), then { type: "end", turn }
//                      partial   { text }   the words so far of what is being said (about three times a second
//                                           while the person speaks: live-words.service.js; about every two
//                                           seconds when that hearing cannot be opened), then all of them the
//                                           moment they are heard, before the turn's own events
//                      hold      the person began to speak while an answer may be playing: the phone pauses it
//                      resume    ... and it was nothing (a cough, the answer's own echo): the phone plays on
//                      interrupt the person said something: whatever is playing or being written is dropped
//                      live_ended { reason }   this line is over; the phone hears its own way from here
//
// Interrupting, like a person does (the owner's test page, the same day): the answer is paused the moment the person
// starts to speak and dropped when their words arrive; a sound with no words in it costs the answer nothing.
//
// As fast as his test page (owner, the same night: "you must do the same behaviour"; on the phone the words showed
// late and the answer began later than on the page, which checks nothing and reads no chat):
//   - the words go to the phone the moment Sonic has them, before any check of the turn;
//   - the turn's checks are read while the person is still speaking (ai-voice.controller.js prepareVoiceTurn), so the
//     model is asked as soon as the last word is heard;
//   - while the person speaks, their words so far are shown from the first word on (Sonic gives words only when a
//     sentence is over, so ElevenLabs' live hearing listens beside it: live-words.service.js. Owner, 2026-12-20:
//     "ChatGPT shows it as soon as I speak the first word". Sonic still says when the person began and stopped and
//     gives the words the answer is made from. Without that hearing: about every two seconds, as before);
//   - a phone that can (`pieces`) gets each sentence's voice as it is made, not when the whole sentence is ready.
//
// The desktop app (owner, 2026-12-24) opens the same line with `desktop: true` (services/voice-desktop.service.js):
//   phone → server   voice:start { ..., desktop: true }   the talking lane: the fast voice model, hand-offs to the chat
//                    voice:set    { work?, muted? }   how the chat's own work is going; the microphone switched off
//                    voice:note   { kind, text? }   the work handed to the chat finished / failed / was stopped / waits for
//                                                 an approval: the talking model says so in a short turn of its own
//   server → phone   voice:event  handoff { id, request, chat, queued? }   send this into the open chat
//                                 stop_work { id, chat }                  the person asked to stop the chat's work
// None of these exist for a phone that does not send `desktop: true`: its talk is exactly as before.
import crypto from "node:crypto";
import redis from "../config/redis.js";
import { cleanWork, noteText, NOTE_KINDS } from "./voice-desktop.service.js";

const TICKET_TTL_S = 60;
const ticketKey = (id) => `voice:live:ticket:${id}`;
const MAX_CHUNK_BYTES = 64 * 1024; // (100 ms is 3,200 bytes)
const MAX_BYTES_A_SECOND = 32000 * 4; // four times as fast as sound is made: more is not a microphone
const HOLD_WAIT_MS = 1500; // after the person stopped: their words come at once, or there were none
const HOLD_MAX_MS = 8000; // a sound that never "stops" (a fan, a road): the answer plays on
const ECHO_AFTER_MS = 1500; // the answer's last words can still come back this long after their sound was sent
const FALSE_HOLDS = 2; // an answer paused this many times for nothing (a phone that hears its own speaker)...
const NO_HOLD_MS = 60 * 1000; // ...is not paused again for this long: words still stop it, a sound does not
const NO_HOLD_DESKTOP_MS = 15 * 1000; // (the desktop app: shorter, a laptop's speakers are heard by its microphone often)
const OWN_WORDS_SHARE = 0.5; // words so far that are this much the answer's own are its voice coming back, not the person
const IDLE_END_MS = 10 * 60 * 1000; // nothing said for this long: the line is closed (the phone's own hearing costs nothing)
const MAX_HEARD_CHARS = 4000;
const NO_WORDS = /^[\s.,!?…\-]*$/;
const HEARD_SECONDS_MAX = 60;
const EARLY_AGAIN_MS = 8000; // a turn's checks read ahead are read again when they are this old and the person still speaks
const EARLY_MAX_MS = 20000; // ... and are not used when they are older than this
const SOFAR_EVERY_MS = 2000; // the words so far, while the person speaks
const SOFAR_MIN_BYTES = 32000; // (from a second of sound on)
const SOFAR_MAX = 15; // at most this many times for one turn
const SOFAR_WAIT_MS = 6000;
const BEFORE_BYTES = 19200; // the sound kept from just before Sonic says the person began (0.6 s): the first word is in it
const SOUND_MAX_BYTES = 32000 * HEARD_SECONDS_MAX;
const SOUND_STALE_MS = 3000; // sound that was never followed by words is dropped when the person speaks again this much later
const RECENT_KEPT = 12; // the desktop talking lane: what was said in this talk, kept for its next turns (it is not in the chat)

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
        if (typeof o.pieces === "boolean") next.pieces = o.pieces;
        // (the desktop app's own fields; a phone never sends them)
        if (o.desktop === true) next.desktop = true;
        if (typeof o.muted === "boolean") next.muted = o.muted;
        if (o.work !== undefined) next.work = cleanWork(o.work);
        if (o.voiceAudio === "mp3" || o.voiceAudio === "pcm") next.voiceAudio = o.voiceAudio; // (the sound the phone can play: compressed or raw)
    }
    return next;
};

async function realDeps() {
    const [ears, auth, input, controller, { default: User }, spend, { default: AiUsageLog }, eleven, heardWords, words] = await Promise.all([
        import("./sonic-ears.service.js"),
        import("../middleware/auth.middleware.js"),
        import("./voice-input-limit.service.js"),
        import("../controllers/ai-voice.controller.js"),
        import("../models/User.js"),
        import("./bedrock-spend.service.js"),
        import("../models/AiUsageLog.js"),
        import("./elevenlabs.service.js"),
        import("./voice-heard.js"),
        import("./live-words.service.js"),
    ]);
    return {
        openEars: ears.openEars,
        sonicHears: ears.sonicHears,
        // (the person's row as a request reads it: kept a few seconds, a fresh document each time)
        loadUser: async (userId) => { const row = await auth.keptUser(userId); return row ? User.hydrate(row) : null; },
        accessBlock: async (user, issuedAtMs) => auth.getUserAccessBlock(user, { ...(typeof issuedAtMs === "number" ? { issuedAtMs } : {}), settings: await auth.keptSettings() }),
        voiceTurnInput: input.voiceTurnInput,
        answerVoiceTurn: controller.answerVoiceTurn,
        prepareTurn: controller.prepareVoiceTurn,
        // The words so far of sound that is still being said (16 kHz 16-bit mono): spoken words only, "" for none.
        // ElevenLabs alone: these words are only shown, so no second service is asked when it cannot
        wordsSoFar: eleven.elevenLabsEnabled()
            ? async (pcm) => heardWords.spokenWords((await eleven.speechToText(input.pcmToWav(pcm, 16000), { mimeType: "audio/wav", tagAudioEvents: false, timeoutMs: SOFAR_WAIT_MS }))?.text, "elevenlabs")
            : null,
        // The words while they are said (ElevenLabs' live hearing beside Sonic), and one line in the usage log for it
        openLiveWords: words.liveWordsEnabled() ? words.openLiveWords : null,
        logWords: ({ user, seconds }) => AiUsageLog.create({
            organization_id: user?.organization_id || null, userId: user?._id, provider: "elevenlabs", model: "scribe_live", feature: "chat_ai", success: true,
            metadata: { poolTokens: 0, voiceLive: true, liveWords: true, seconds: Math.round(seconds) },
        }).catch((e) => console.error("[voice live] live words usage log:", e.message)),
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
    let held = false, heldAt = 0, resumeTimer = null, holdTimer = null, idleTimer = null;
    let falseHolds = 0, noHoldUntil = 0;
    let speechStartedAt = 0, lastUser = null;
    let pending = []; // what was heard and not yet given to a turn: { heard, seconds, at }
    let early = null; // the next turn's checks, read while the person speaks: { key, at, user, block, reads }
    // The sound of what is being said now (for its words so far), and the last moment of sound before it
    let sound = [], soundBytes = 0, before = [], beforeBytes = 0, speaking = false, quietAt = 0;
    let sofarTimer = null, sofarBusy = false, sofarCount = 0, saying = 0;
    // The live hearing of the words so far: `wordsOn` while what is being said is given to it
    let liveWords = null, wordsOff = !deps.openLiveWords, wordsOn = false, wordsSeconds = 0;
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
            // (the sound stood still while it was paused: it ends that much later)
            if (heldAt && playingUntil > heldAt) playingUntil += Date.now() - heldAt;
            heldAt = 0;
            send({ type: "resume" });
            // (paused for nothing, again and again: this phone hears its own speaker, so the pausing rests a while)
            if (++falseHolds >= FALSE_HOLDS) { falseHolds = 0; noHoldUntil = Date.now() + (set.desktop ? NO_HOLD_DESKTOP_MS : NO_HOLD_MS); }
        }
    };
    // The desktop app (owner, 2026-12-25: "interrupt not working"): real words said over an answer stop it the moment
    // they are heard (the words so far), not when the whole sentence and its silence are over. Words that are mostly
    // the answer's own are its voice coming back through the microphone and stop nothing.
    const ownWords = (text) => {
        const h = words(text);
        if (!h.length) return true;
        const spoken = new Set(words(lastSaid).slice(-150));
        return h.filter((w) => spoken.has(w)).length / h.length >= OWN_WORDS_SHARE;
    };
    const cutIn = (text) => {
        if (closed || !set.desktop || set.muted) return false;
        if (!((running && !running.stopped) || held || playing(ECHO_AFTER_MS))) return false;
        if (ownWords(text)) return false;
        clearTimeout(resumeTimer); resumeTimer = null;
        clearTimeout(holdTimer); holdTimer = null;
        if (held) falseHolds = 0;
        held = false; heldAt = 0;
        if (running) running.stop();
        send({ type: "interrupt" });
        lastSaid = "";
        playingUntil = 0;
        return true;
    };
    const bodyNow = () => ({ sessionId: set.sessionId || "", voice: set.voice || "", language: set.language || "", speak: set.speak !== false, model: set.model || "", ...(set.voiceAudio ? { voiceAudio: set.voiceAudio } : {}), ...(set.desktop ? { desktop: true, work: set.work || null } : {}) });
    // (what the checks read ahead depend on: not how the chat's work is going)
    const keyOf = (body) => JSON.stringify({ ...body, work: undefined });
    // The desktop talking lane: what was said in this talk (it is not saved in the chat), the hand-offs whose end has not
    // been told yet, and whether their approval card was told
    const recent = [];
    let handoffsOpen = 0, approvalTold = false;
    // Notes from the work lane wait for the person: never said while they speak, or before their words are answered
    // ({ said, again }: again = it was cut once before it was heard and is said one more time, never more)
    let notesWaiting = [], noteChained = false;
    const personBusy = () => speaking || pending.length > 0 || (speechStartedAt && Date.now() - speechStartedAt < 10000);
    const drainNotes = () => {
        if (closed || !set.desktop || noteChained || !notesWaiting.length || running || personBusy()) return;
        const n = notesWaiting.shift();
        noteChained = true;
        chain = chain.then(() => (closed ? null : runTurn(++turnNo, n.said, 0, Date.now(), n)))
            .catch((e) => console.error("[voice live] note turn failed:", e))
            .finally(() => { noteChained = false; drainNotes(); });
    };
    // The turn that is coming: the person's row, a blocked account, and the turn's own checks are read now
    const prepare = () => {
        if (closed || !deps.prepareTurn) return;
        const body = bodyNow();
        const key = keyOf(body);
        if (early && early.key === key && Date.now() - early.at < EARLY_AGAIN_MS) return;
        const user = Promise.resolve().then(() => deps.loadUser(userId));
        const mine = {
            key, at: Date.now(), user,
            block: user.then((u) => (u ? deps.accessBlock(u, issuedAtMs) : null)),
            reads: user.then((u) => (u ? deps.prepareTurn(u, body) : null)),
        };
        // (one that fails is told to the turn that waits for it)
        for (const read of [mine.user, mine.block, mine.reads]) read.catch(() => {});
        early = mine;
    };
    // The words so far, live: never of the answer's own voice (a phone that hears its speaker)
    const showWords = (text) => {
        if (closed || !wordsOn || set.muted) return;
        const soFar = String(text || "").replace(/\s+/g, " ").trim().slice(0, MAX_HEARD_CHARS);
        if (!soFar || NO_WORDS.test(soFar)) return;
        cutIn(soFar);
        if (playing(300) && !held) return;
        if (playing(ECHO_AFTER_MS) && isEcho(soFar, lastSaid)) return;
        send({ type: "partial", text: [...pending.map((p) => p.heard), soFar].join(" ").slice(0, MAX_HEARD_CHARS) });
    };
    const endWords = () => {
        if (!liveWords) return;
        wordsSeconds += liveWords.seconds();
        try { liveWords.close(); } catch { /* already closed */ }
        liveWords = null;
    };
    // The live hearing, opened when there is none (ElevenLabs ended the last one); null when it cannot be had
    const wordsNow = () => {
        if (wordsOff || closed) return null;
        if (liveWords?.alive()) return liveWords;
        endWords();
        let mine = null;
        try {
            mine = deps.openLiveWords({
                language: set.language,
                onWords: (text) => { if (mine && liveWords === mine) showWords(text); },
                // (no key or model could open it: the words so far come the slower way for the rest of this talk)
                onClosed: (reason) => { if (reason === "failed") wordsOff = true; },
            });
        } catch (e) {
            console.warn("[voice live] the live words could not be opened:", String(e?.message || e).slice(0, 160));
            wordsOff = true;
            return null;
        }
        liveWords = mine;
        return mine?.alive() ? mine : null;
    };
    const stopSoFar = () => { clearInterval(sofarTimer); sofarTimer = null; };
    const dropSound = () => { sound = []; soundBytes = 0; sofarCount = 0; saying++; };
    // The words so far: never of the answer's own voice (a phone that hears its speaker), never after the words came
    const soFar = async () => {
        if (closed || !speaking || sofarBusy || sofarCount >= SOFAR_MAX || soundBytes < SOFAR_MIN_BYTES || soundBytes >= SOUND_MAX_BYTES) return;
        if (playing(300) && !held && !set.desktop) return;
        const mine = saying;
        sofarBusy = true;
        sofarCount++;
        try {
            const text = String(await deps.wordsSoFar(Buffer.concat(sound)) || "").replace(/\s+/g, " ").trim().slice(0, MAX_HEARD_CHARS);
            if (closed || mine !== saying || !text || NO_WORDS.test(text)) return;
            cutIn(text);
            if (playing(300) && !held) return;
            if (playing(ECHO_AFTER_MS) && isEcho(text, lastSaid)) return;
            send({ type: "partial", text });
        } catch (e) {
            console.warn("[voice live] the words so far were not heard:", String(e?.message || e).slice(0, 160));
        } finally {
            sofarBusy = false;
        }
    };
    const idle = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => close("idle"), IDLE_END_MS);
        idleTimer.unref?.();
    };

    const ears = deps.openEars({
        onSpeechStart() {
            if (closed || set.muted) return;
            if (!speechStartedAt) speechStartedAt = Date.now();
            clearTimeout(resumeTimer); resumeTimer = null;
            prepare();
            const live = wordsNow();
            if (live) {
                // (the moment of sound from just before Sonic said the person began: the first word is in it)
                if (!wordsOn) { for (const bytes of before) live.audio(bytes); wordsOn = true; }
                before = []; beforeBytes = 0;
                speaking = true;
            } else if (deps.wordsSoFar) {
                // (sound that was followed by no words, a while ago: it is not part of this)
                if (sound.length && !speaking && Date.now() - quietAt > SOUND_STALE_MS) dropSound();
                if (!sound.length) { sound = before; soundBytes = beforeBytes; before = []; beforeBytes = 0; }
                speaking = true;
                if (!sofarTimer) { sofarTimer = setInterval(() => { prepare(); soFar(); }, SOFAR_EVERY_MS); sofarTimer.unref?.(); }
            }
            // An answer's voice is playing: the phone pauses it until it is known whether words were said
            if (playing(300) && !held && Date.now() >= noHoldUntil) {
                held = true;
                heldAt = Date.now();
                send({ type: "hold" });
                clearTimeout(holdTimer);
                holdTimer = setTimeout(resume, HOLD_MAX_MS);
            }
        },
        onSpeechEnd() {
            speaking = false;
            quietAt = Date.now();
            stopSoFar();
            if (set.desktop && notesWaiting.length) { const t = setTimeout(drainNotes, HOLD_WAIT_MS + 300); t.unref?.(); }
            if (closed || !held) return;
            clearTimeout(resumeTimer);
            resumeTimer = setTimeout(resume, HOLD_WAIT_MS);
        },
        onHeard(text) {
            if (closed) return;
            // (the microphone was switched off: words still being heard are dropped, never answered)
            if (set.muted) { speechStartedAt = 0; speaking = false; stopSoFar(); dropSound(); if (wordsOn) liveWords?.cut(); resume(); return; }
            const heard = String(text || "").replace(/\s+/g, " ").trim().slice(0, MAX_HEARD_CHARS);
            const startedAt = speechStartedAt;
            speechStartedAt = 0;
            speaking = false;
            stopSoFar();
            dropSound();
            // (the live words start from nothing: what comes next is new. The sound still goes to them for a moment,
            // so a person who talks on sees those words too)
            if (wordsOn) { liveWords?.cut(); quietAt = Date.now(); }
            // Nothing said, or the answer's own voice came back through the microphone: the answer plays on
            if (!heard || NO_WORDS.test(heard) || (playing(ECHO_AFTER_MS) && isEcho(heard, lastSaid))) { resume(); if (set.desktop) drainNotes(); return; }
            clearTimeout(resumeTimer); resumeTimer = null;
            clearTimeout(holdTimer); holdTimer = null;
            const wasHeld = held;
            held = false; heldAt = 0;
            if (wasHeld) falseHolds = 0;
            idle();
            // How long the person spoke, by this server's clock (never the phone's word): from when Sonic said they
            // began; a turn whose start was not seen is counted by its words
            const seconds = Math.min(HEARD_SECONDS_MAX, startedAt ? Math.max(0.5, (Date.now() - startedAt) / 1000) : Math.max(1, words(heard).length / 2.5));
            // Whatever is being written or played is dropped: the person said something
            if (running) running.stop();
            // (a paused answer is behind this server's clock on the phone: it is dropped there too)
            // (the desktop app always: its player may still hold sound this server's clock thinks is over)
            if (running || wasHeld || playing(ECHO_AFTER_MS) || set.desktop) send({ type: "interrupt" });
            lastSaid = "";
            playingUntil = 0;
            pending.push({ heard, seconds, at: Date.now() });
            // The words are on the phone's screen now, before anything of the turn is checked or read
            send({ type: "partial", text: pending.map((p) => p.heard).join(" ").slice(0, MAX_HEARD_CHARS) });
            // (one after another: a stopped answer is saved in the chat before the next turn reads the chat. Words
            // said while that is done are answered together, as one turn.)
            chain = chain.then(() => {
                if (closed || !pending.length) return null;
                const said = pending;
                pending = [];
                if (set.muted) return null; // (switched off while they waited: dropped)
                return runTurn(++turnNo, said.map((p) => p.heard).join(" ").slice(0, MAX_HEARD_CHARS), Math.min(HEARD_SECONDS_MAX, said.reduce((n, p) => n + p.seconds, 0)), said[said.length - 1].at);
            }).catch((e) => console.error("[voice live] turn failed:", e));
        },
        onPartial(text) {
            if (set.muted) return;
            const soFar = String(text || "").replace(/\s+/g, " ").trim().slice(0, MAX_HEARD_CHARS);
            if (soFar && !NO_WORDS.test(soFar)) cutIn(soFar);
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
    // (made now, so the first thing said is heard from its first word)
    wordsNow();

    // note: a turn for an update from the desktop app's work lane (voice:note), not for words of the person's
    async function runTurn(no, heard, heardSeconds, heardAt, note = false) {
        if (closed) return;
        // (the checks read while these words were said, when they are of this chat, model and voice, and new enough)
        const body = bodyNow();
        const ahead = !note && early && early.key === keyOf(body) && Date.now() - early.at <= EARLY_MAX_MS ? early : null;
        let turnSaid = "", cut = false;
        // (a note whose moment has passed: the person began to speak meanwhile. It waits for them again)
        if (note && personBusy()) { notesWaiting.unshift(note); return; }
        early = null;
        let ended = false, onLineClose = null;
        const me = { no, stopped: false, stop() { if (ended) return; ended = true; cut = true; me.stopped = true; try { onLineClose?.(); } catch { /* the turn is over */ } } };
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
                if (event.type === "text" && typeof event.delta === "string") { lastSaid += event.delta; turnSaid += event.delta; }
                if (event.type === "handoff" && set.desktop) { handoffsOpen += 1; approvalTold = false; }
                // (the sound as base64: how long it plays, after what was sent before it. Raw 16-bit sound by its
                // samples, a compressed sentence by its bit rate: "mp3_24000_48" is 48 thousand bits a second)
                if (event.type === "audio" && typeof event.data === "string" && event.data) {
                    const bytes = event.data.length * 0.75;
                    const seconds = event.encoding === "mp3" ? (bytes * 8) / ((Number(String(event.format || "").split("_")[2]) || 48) * 1000) : bytes / 2 / (Number(event.sampleRate) || 24000);
                    playingUntil = Math.max(Date.now(), playingUntil) + seconds * 1000;
                }
                emit({ ...event, turn: no });
            },
            end() { if (!ended && !closed) emit({ type: "end", turn: no }); ended = true; },
        };
        let voiceInput = null;
        try {
            const user = await (ahead ? ahead.user : deps.loadUser(userId));
            if (!user) { line.refuse(401, { error: "Please sign in to use Classgrid AI.", message: "Please sign in to use Classgrid AI.", code: "not_signed_in" }); close("signed_out"); return; }
            lastUser = user;
            const block = await (ahead ? ahead.block : deps.accessBlock(user, issuedAtMs));
            if (block) { line.refuse(block.status, { ...block.body, error: block.body?.message, code: block.body?.code || "not_allowed" }); close("not_allowed"); return; }
            if (ended || closed) return;
            voiceInput = deps.voiceTurnInput(user);
            const prepared = ahead ? await ahead.reads.catch(() => null) : null;
            await deps.answerVoiceTurn({
                user, io, website, live: true, heardSeconds, heardAt, pieces: set.pieces === true, early: prepared,
                body: { ...body, text: heard },
                ...(set.desktop ? { recent: recent.slice(), ...(note ? { note: true } : {}) } : {}),
            }, line, voiceInput);
        } catch (e) {
            console.error("[voice live] turn error:", e);
            line.write({ type: "error", message: "Classgrid AI could not answer just now. Say it again in a moment.", code: "voice_turn_failed" });
        } finally {
            try { voiceInput?.settle(); } catch (e) { console.error("[voice live] voice input not settled:", e.message); }
            line.end();
            if (running === me) running = null;
            // (the desktop talking lane remembers this exchange itself: it is not in the chat. An answer the person
            // spoke over is marked so, as they may not have heard all of it)
            if (set.desktop) {
                const answer = turnSaid.trim().slice(0, MAX_HEARD_CHARS);
                recent.push({ role: "user", content: heard }, ...(answer ? [{ role: "assistant", content: cut ? `${answer} [cut off: the user spoke over this, so they may not have heard all of it]` : answer }] : []));
                while (recent.length > RECENT_KEPT) recent.shift();
                // (a note stopped before it was heard is said once more, after the person's turn)
                if (note && cut && !note.again) notesWaiting.unshift({ said: note.said, again: true });
                queueMicrotask(drainNotes);
            }
        }
    }

    function close(reason = "stopped") {
        if (closed) return;
        if (reason !== "stopped" && reason !== "disconnected") { try { emit({ type: "live_ended", reason }); } catch { /* the phone has gone */ } }
        closed = true;
        clearTimeout(resumeTimer); clearTimeout(holdTimer); clearTimeout(idleTimer);
        stopSoFar();
        sound = []; before = [];
        endWords();
        if (wordsSeconds >= 1) deps.logWords?.({ user: lastUser || { _id: userId }, seconds: wordsSeconds });
        if (running) running.stop();
        try { ears.close(); } catch { /* already closed */ }
        if (Object.values(used).some((n) => n > 0)) deps.logUse?.({ user: lastUser || { _id: userId }, tokens: { ...used }, seconds: (Date.now() - openedAt) / 1000, turns: turnNo });
        onClosed?.(reason);
    }

    return {
        audio(chunk) {
            if (closed || set.muted) return;
            const size = typeof chunk === "string" ? Math.floor(chunk.length * 0.75) : Buffer.isBuffer(chunk) ? chunk.length : 0;
            if (!size || size > MAX_CHUNK_BYTES) return;
            // (a second's worth of sound a second, with room for a burst after a slow moment of the network)
            const now = Date.now();
            if (now - rate.at >= 1000) rate = { at: now, bytes: 0 };
            rate.bytes += size;
            if (rate.bytes > MAX_BYTES_A_SECOND) return;
            ears.audio(chunk);
            if (!deps.wordsSoFar && wordsOff) return;
            // The same sound is kept while it is being said (for its words so far), and a moment of it before that
            const bytes = typeof chunk === "string" ? Buffer.from(chunk, "base64") : chunk;
            if (wordsOn) {
                // (quiet for a while with no words: it was only a sound, and the live words start from nothing)
                if (!speaking && Date.now() - quietAt > SOUND_STALE_MS) { wordsOn = false; liveWords?.cut(); }
                else { liveWords?.audio(bytes); return; }
            }
            // (sound that was followed by no words: dropped once it has been quiet a while)
            if (!speaking && sound.length && Date.now() - quietAt > SOUND_STALE_MS) dropSound();
            if (speaking || sound.length) {
                if (soundBytes < SOUND_MAX_BYTES) { sound.push(bytes); soundBytes += bytes.length; }
            } else {
                before.push(bytes); beforeBytes += bytes.length;
                while (before.length > 1 && beforeBytes - before[0].length >= BEFORE_BYTES) beforeBytes -= before.shift().length;
            }
        },
        set(next) {
            if (closed) return;
            const spoke = set.language, wasDesktop = set.desktop === true;
            set = cleanChoices(next, set);
            // (a talk is the desktop app's from its start, or never)
            if (wasDesktop) set.desktop = true; else delete set.desktop;
            // (switched off: what was heard and not yet answered is dropped)
            if (set.muted) {
                pending = []; stopSoFar(); dropSound();
                speechStartedAt = 0; speaking = false;
                // (an answer paused for the person's sound plays on at once: nothing more of theirs is coming)
                if (held) { held = false; if (heldAt && playingUntil > heldAt) playingUntil += Date.now() - heldAt; heldAt = 0; clearTimeout(resumeTimer); resumeTimer = null; clearTimeout(holdTimer); holdTimer = null; send({ type: "resume" }); }
                drainNotes();
            }
            // (another language was picked: the live words are heard in it from the next thing said)
            if (set.language !== spoke) { endWords(); wordsOn = false; }
            // A language Sonic does not hear was picked in the middle of the talk: the phone hears it its own way
            if (!deps.sonicHears(set.language)) close("language");
        },
        // The desktop app's work lane has news: the talking model says it in a short turn of its own. Only for a
        // hand-off this talk made and whose end was not told yet (an approval card once per hand-off), so the app
        // cannot start turns of its own at will.
        note(kind, detail) {
            if (closed || !set.desktop || !NOTE_KINDS.has(kind) || handoffsOpen < 1) return false;
            if (kind === "approval") { if (approvalTold) return false; approvalTold = true; }
            else { handoffsOpen -= 1; approvalTold = false; }
            const said = noteText(kind, typeof detail === "string" ? detail : "");
            idle();
            notesWaiting.push({ said, again: false });
            drainNotes();
            return true;
        },
        barge() {
            if (closed) return;
            clearTimeout(resumeTimer); resumeTimer = null;
            clearTimeout(holdTimer); holdTimer = null;
            held = false; heldAt = 0;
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
    socket.on("voice:note", (o) => { talk?.note(o?.kind, o?.text); });
    socket.on("voice:stop", () => { talk?.close("stopped"); });
    socket.on("disconnect", () => { talk?.close("disconnected"); });
}
