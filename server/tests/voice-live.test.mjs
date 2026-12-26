// The live voice line (services/voice-live.service.js): one talk held open. Sonic's ears, the voice turn and the
// person's row are stand-ins here: no network, no database, no paid call.
// Checked:
//   - what was heard is answered by the voice turn, with the server's own words and seconds, never the phone's
//   - the turn's events reach the phone with the turn's number, and the chat it made is used for the next turn
//   - the person speaks while an answer plays: it is paused at once, dropped when words arrive, and the new turn
//     starts only after the stopped one has finished (its answer is saved in the chat first)
//   - a sound with no words, or the answer's own voice coming back, costs the answer nothing: it plays on
//   - words said in a burst are answered together, none lost
//   - a turn stopped while its checks were still running is told at once
//   - a blocked account, a person who is gone, a language Sonic does not hear, hearing that failed: the line ends
//   - the ticket: one use, this person's socket only
//   - a desktop talk goes on over the line that comes after a drop: what was said, the work handed over whose end
//     is still to be told and a note that was waiting are known to the new line; a talk that names no id, another
//     talk's id and another person's are new talks; Redis away never refuses a line; a note that was being said when
//     the line ended is said on the next line, once more and never a third time; an older line of the talk that is
//     still held for open is ended by the new one and never writes over what the new one learned; a long quiet line
//     writes what it knows again; a connection gone while the line was opening gets no talk
//   - "is this line still there?" is answered
//   - as fast as the owner's test page: the words go to the phone the moment they are heard, before the turn; the
//     turn's checks are read while the person speaks and handed to the turn; the words so far are shown while a long
//     sentence is said; a phone that plays the voice in pieces is told to the turn
// Run: node --experimental-test-module-mocks --test tests/voice-live.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
mock.module("../src/config/redis.js", {
    defaultExport: {
        set: async (k, v) => { if (store.down) throw new Error("redis is away"); store.set(k, v); return "OK"; },
        get: async (k) => { if (store.down) throw new Error("redis is away"); return store.get(k) ?? null; },
        multi: () => { const ops = []; const m = { get: (k) => { ops.push(() => [null, store.get(k) ?? null]); return m; }, del: (k) => { ops.push(() => [null, store.delete(k) ? 1 : 0]); return m; }, exec: async () => ops.map((f) => f()) }; return m; },
    },
});
const { createTalk, isEcho, makeLiveTicket, registerVoiceLiveSocket, liveElsewhere, LIVE_TALKS_MAX, cleanMemory } = await import("../src/services/voice-live.service.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 100 ms of answer voice, as a voice turn sends it (24 kHz 16-bit as base64)
const sound = (ms = 100) => Buffer.alloc(Math.round(24000 * 2 * ms / 1000)).toString("base64");

// A talk with stand-ins. `answer(turn, line, api)` plays the voice turn; the default says one sentence with its voice.
function talkWith({ answer = null, choices = { language: "en-IN", voice: "classgrid", model: "claude-opus-5-5" }, user = { _id: "u1", email: "a@b.c" }, block = null, more = {} } = {}) {
    const events = [], turns = [], settled = [], counted = [], logged = [];
    let ears = null, earsClosed = false, closedWith = null;
    const deps = {
        openEars: (handlers) => { ears = handlers; return { audio: (c) => { ears.got = (ears.got || 0) + 1; ears.last = c; }, close: () => { earsClosed = true; } }; },
        sonicHears: (code) => !["mr", "gu", "ta"].includes(String(code || "en").split("-")[0]),
        loadUser: async () => user,
        accessBlock: async () => block,
        voiceTurnInput: (u) => ({ settle: () => settled.push(u._id) }),
        answerVoiceTurn: async (turn, line, voiceInput) => {
            const mine = { turn, line, voiceInput, closed: false };
            turns.push(mine);
            line.open();
            line.onClose(() => { mine.closed = true; });
            if (answer) return answer(mine);
            line.write({ type: "session", sessionId: "chat-1", isNew: turns.length === 1 });
            line.write({ type: "heard", text: turn.body.text });
            line.write({ type: "text", delta: "The capital of Japan is Tokyo." });
            line.write({ type: "audio", index: 0, text: "The capital of Japan is Tokyo.", format: "pcm_24000", sampleRate: 24000, data: sound(100) });
            line.write({ type: "done" });
            line.end();
        },
        countUsd: (t) => counted.push(t),
        logUse: (row) => logged.push(row),
        ...more,
    };
    const talk = createTalk({ emit: (e) => events.push(e), userId: "u1", issuedAtMs: 1000, website: false, choices, deps, onClosed: (r) => { closedWith = r; } });
    return { talk, events, turns, settled, counted, logged, ears: () => ears, earsClosed: () => earsClosed, closedWith: () => closedWith, types: () => events.map((e) => e.type) };
}

test("what was heard is answered by the voice turn, with the server's own words and seconds", async () => {
    const t = talkWith();
    t.ears().onSpeechStart();
    await sleep(60);
    t.ears().onSpeechEnd();
    t.ears().onHeard("  what is the   capital of japan ");
    await sleep(20);
    assert.equal(t.turns.length, 1);
    const { turn } = t.turns[0];
    assert.deepEqual(turn.body, { text: "what is the capital of japan", sessionId: "", voice: "classgrid", language: "en-IN", speak: true, model: "claude-opus-5-5" });
    assert.equal(turn.live, true);
    assert.ok(turn.heardSeconds >= 0.5 && turn.heardSeconds < 2, `the seconds are this server's own (${turn.heardSeconds})`);
    assert.equal(turn.user._id, "u1");
    // (the words first, the moment they are heard, then the turn's own events)
    assert.deepEqual(t.types(), ["partial", "session", "heard", "text", "audio", "done", "end"]);
    assert.deepEqual(t.events[0], { type: "partial", text: "what is the capital of japan" });
    assert.ok(t.events.slice(1).every((e) => e.turn === 1), "every event of the turn names its turn");
    assert.deepEqual(t.settled, ["u1"], "the turn's voice input is settled once");
    // The chat the first turn made is the next turn's chat
    t.ears().onHeard("and of france");
    await sleep(20);
    assert.equal(t.turns[1].turn.body.sessionId, "chat-1");
    assert.equal(t.events.at(-1).turn, 2);
    t.talk.close();
});

test("the person speaks while the answer plays: paused at once, dropped when their words arrive, the new turn after the old one finished", async () => {
    let release = null;
    const t = talkWith({
        answer: async (mine) => {
            const { line, turn } = mine;
            line.write({ type: "session", sessionId: "chat-1" });
            if (turn.body.text === "tell me a long story") {
                line.write({ type: "text", delta: "Once upon a time there was a king." });
                line.write({ type: "audio", index: 0, data: sound(3000), sampleRate: 24000 });
                await new Promise((r) => { release = r; }); // (the model is still writing)
                mine.finishedAt = Date.now();
            } else {
                mine.startedAt = Date.now();
                line.write({ type: "text", delta: "Sure." });
            }
            line.end();
        },
    });
    t.ears().onHeard("tell me a long story");
    await sleep(20);
    t.ears().onSpeechStart();
    assert.equal(t.types().at(-1), "hold", "the phone pauses the answer the moment the person starts");
    t.ears().onSpeechEnd();
    t.ears().onHeard("wait stop");
    assert.deepEqual(t.types().slice(-2), ["interrupt", "partial"], "the answer is dropped, and the new words are shown at once");
    assert.equal(t.turns[0].closed, true, "the model is stopped");
    assert.equal(t.turns.length, 1, "the new turn waits for the stopped one to be saved");
    await sleep(30);
    assert.equal(t.turns.length, 1);
    release();
    await sleep(20);
    assert.equal(t.turns.length, 2);
    assert.equal(t.turns[1].turn.body.text, "wait stop");
    assert.ok(t.turns[1].startedAt >= t.turns[0].finishedAt);
    const after = t.events.slice(t.types().lastIndexOf("interrupt") + 1).filter((e) => e.type !== "partial");
    assert.ok(after.every((e) => e.turn === 2), "nothing more of the stopped turn reaches the phone");
    assert.deepEqual(t.settled, ["u1", "u1"]);
    t.talk.close();
});

test("a sound with no words in it costs the answer nothing: it is paused and plays on", async () => {
    const t = talkWith();
    t.ears().onHeard("hello");
    await sleep(20);
    t.ears().onSpeechStart();
    t.ears().onSpeechEnd();
    t.ears().onHeard(""); // (Sonic had no words for it)
    assert.deepEqual(t.types().slice(-2), ["hold", "resume"]);
    assert.equal(t.turns.length, 1);
    // ... and when Sonic says nothing at all about it, the answer plays on by itself
    await sleep(450); // (the 100 ms of voice has long been played: a new sound holds nothing)
    t.ears().onSpeechStart();
    assert.equal(t.types().at(-1), "resume", "nothing is playing, so nothing is held");
    t.talk.close();
});

test("the answer's own voice comes back through the microphone: not taken for the person", async () => {
    const t = talkWith({
        answer: async ({ line }) => {
            line.write({ type: "session", sessionId: "chat-1" });
            line.write({ type: "text", delta: "The capital of Japan is Tokyo, a city of fourteen million people." });
            line.write({ type: "audio", index: 0, data: sound(4000), sampleRate: 24000 });
            line.end();
        },
    });
    t.ears().onHeard("what is the capital of japan");
    await sleep(20);
    t.ears().onSpeechStart();
    t.ears().onSpeechEnd();
    t.ears().onHeard("the capital of japan is tokyo");
    assert.deepEqual(t.types().slice(-2), ["hold", "resume"]);
    assert.equal(t.turns.length, 1, "no turn for an echo");
    // A short word is never an echo, and so are the person's own words
    t.ears().onSpeechStart();
    t.ears().onHeard("no stop");
    assert.deepEqual(t.types().slice(-2), ["interrupt", "partial"]);
    await sleep(20);
    assert.equal(t.turns.length, 2);
    t.talk.close();
});

test("an answer paused for nothing twice is not paused again for a while; words still stop it, and a paused answer is always dropped when words come", async () => {
    let release = null;
    const t = talkWith({
        answer: async (mine) => {
            mine.line.write({ type: "text", delta: "A very long answer about the history of the city." });
            mine.line.write({ type: "audio", index: 0, data: sound(60000), sampleRate: 24000 });
            await new Promise((r) => { release = r; mine.line.onClose(() => { mine.closed = true; r(); }); });
            mine.line.end();
        },
    });
    t.ears().onHeard("tell me about the city");
    await sleep(20);
    // Twice a sound with no words (the phone's own speaker): paused and played on, twice
    for (let i = 0; i < 2; i++) {
        t.ears().onSpeechStart();
        t.ears().onSpeechEnd();
        t.ears().onHeard("");
    }
    assert.deepEqual(t.types().filter((x) => x === "hold" || x === "resume"), ["hold", "resume", "hold", "resume"]);
    // The third sound pauses nothing
    t.ears().onSpeechStart();
    await sleep(10);
    assert.equal(t.types().filter((x) => x === "hold").length, 2, "the answer is not paused a third time");
    // ... and words still stop the answer
    t.ears().onHeard("stop please");
    await sleep(20);
    assert.ok(t.types().includes("interrupt"));
    assert.equal(t.turns[0].closed, true);
    release?.();
    t.talk.close();

    // A paused answer whose sound, by this server's clock, has already ended: the phone is still told to drop it
    const late = talkWith();
    late.ears().onHeard("what is the capital of japan");
    await sleep(20);
    late.ears().onSpeechStart(); // (100 ms of voice + the slack: still "playing")
    assert.equal(late.types().at(-1), "hold");
    await sleep(1700); // the sound and the echo time are over; the phone is still paused
    late.ears().onHeard("and of france");
    await sleep(20);
    const after = late.types().slice(late.types().indexOf("hold") + 1);
    assert.equal(after[0], "interrupt", `the paused answer is dropped on the phone (${after.join(", ")})`);
    late.talk.close();
});

test("isEcho", () => {
    const said = "The capital of Japan is Tokyo, a city of fourteen million people.";
    assert.equal(isEcho("the capital of japan is tokyo", said), true);
    assert.equal(isEcho("a city of fourteen million people", said), true);
    assert.equal(isEcho("stop", said), false);
    assert.equal(isEcho("wait tokyo", said), false, "two words are never an echo");
    assert.equal(isEcho("how many people live in tokyo today", said), false);
    assert.equal(isEcho("जापान की राजधानी टोक्यो है", "जापान की राजधानी टोक्यो है, बहुत बड़ा शहर।"), true);
    assert.equal(isEcho("anything at all here", ""), false);
});

test("words said in a burst are answered together, none lost", async () => {
    let release = null;
    const t = talkWith({
        answer: async ({ line, turn }) => {
            line.write({ type: "session", sessionId: "chat-1" });
            if (turn.body.text === "first") await new Promise((r) => { release = r; });
            line.end();
        },
    });
    t.ears().onHeard("first");
    await sleep(10);
    t.ears().onHeard("how does the internet work");
    t.ears().onHeard("explain it step by step");
    release();
    await sleep(20);
    assert.deepEqual(t.turns.map((x) => x.turn.body.text), ["first", "how does the internet work explain it step by step"]);
    t.talk.close();
});

test("a turn stopped while its checks were still running is told the moment it asks", async () => {
    let told = false, register = null;
    // The voice turn registers its "the phone closed" listener only after its checks (controllers/ai-voice.controller.js)
    const deps = {
        openEars: (h) => { register = h; return { audio() {}, close() {} }; },
        sonicHears: () => true, loadUser: async () => ({ _id: "u1" }), accessBlock: async () => null,
        voiceTurnInput: () => ({ settle() {} }),
        answerVoiceTurn: async (turn, line) => { await sleep(30); line.open(); line.onClose(() => { told = true; }); await sleep(5); line.end(); },
    };
    const talk = createTalk({ emit: () => {}, userId: "u1", choices: {}, deps });
    register.onHeard("one");
    await sleep(10);
    talk.barge(); // (the person stopped it by hand while the checks ran)
    await sleep(40);
    assert.equal(told, true);
    talk.close();
});

test("stopping by hand, and a text-only talk", async () => {
    let release = null;
    const t = talkWith({ choices: { language: "hi-IN", speak: false }, answer: async ({ line }) => { line.write({ type: "text", delta: "ठीक है।" }); await new Promise((r) => { release = r; }); line.end(); } });
    t.ears().onHeard("नमस्ते");
    await sleep(10);
    assert.equal(t.turns[0].turn.body.speak, false);
    assert.equal(t.turns[0].turn.body.language, "hi-IN");
    t.talk.barge();
    assert.equal(t.turns[0].closed, true);
    release();
    await sleep(10);
    assert.equal(t.types().includes("end"), false, "a stopped turn says nothing more");
    t.talk.close();
});

test("the line ends: a blocked account, a language Sonic does not hear, hearing that failed", async () => {
    const blocked = talkWith({ block: { status: 403, body: { success: false, message: "Your account is not active. Please contact support.", code: "USER_INACTIVE" } } });
    blocked.ears().onHeard("hello");
    await sleep(20);
    assert.equal(blocked.turns.length, 0, "no turn for a blocked account");
    assert.deepEqual(blocked.types(), ["partial", "error", "live_ended"]);
    assert.equal(blocked.events[1].code, "USER_INACTIVE");
    assert.equal(blocked.events[1].status, 403);
    assert.equal(blocked.earsClosed(), true);

    const marathi = talkWith();
    marathi.talk.set({ language: "mr-IN" });
    assert.deepEqual(marathi.events, [{ type: "live_ended", reason: "language" }]);
    assert.equal(marathi.closedWith(), "language");
    marathi.talk.audio(Buffer.alloc(3200)); // (nothing happens)

    const hindi = talkWith();
    hindi.talk.set({ language: "hi-IN", voice: "asha", model: "gemini-3.8-flash", sessionId: "chat-9" });
    hindi.ears().onHeard("नमस्ते");
    await sleep(20);
    assert.deepEqual(hindi.turns[0].turn.body, { text: "नमस्ते", sessionId: "chat-9", voice: "asha", language: "hi-IN", speak: true, model: "gemini-3.8-flash" });
    hindi.talk.close();

    const broken = talkWith();
    broken.ears().onError(new Error("sonic is gone"));
    assert.deepEqual(broken.events, [{ type: "live_ended", reason: "hearing_failed" }]);

    const quiet = talkWith();
    quiet.talk.close("stopped");
    assert.deepEqual(quiet.events, [], "the phone closed it: nothing to tell");
});

// Owner, 2026-12-26: "silent for 30 minutes or 40 minutes or hundreds of minutes or any time ... it must speak in the
// same". The line was closed after 10 minutes with nothing said and the rest of the talk was the read-aloud player.
test("nothing said for hours: the line stays, and the next words are answered on it", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const silent = talkWith();
    t.mock.timers.tick(5 * 60 * 60 * 1000);
    assert.deepEqual(silent.events, [], "the app is told nothing: the line did not end");
    assert.equal(silent.closedWith(), null);
    assert.equal(silent.earsClosed(), false, "Sonic still listens");
    t.mock.timers.reset();
    silent.ears().onHeard("are you still there");
    await sleep(20);
    assert.equal(silent.turns.length, 1, "the words after the long silence are answered on the same line");
    assert.equal(silent.turns[0].turn.body.text, "are you still there");
    silent.talk.close();
});

test("the microphone's sound: passed on, never more than a microphone makes; Sonic's use is counted and logged once", async () => {
    const t = talkWith();
    t.talk.audio(Buffer.alloc(3200).toString("base64"));
    t.talk.audio(Buffer.alloc(3200));
    assert.equal(t.ears().got, 2);
    t.talk.audio(Buffer.alloc(70 * 1024)); // (not a piece of microphone sound)
    t.talk.audio(12345);
    assert.equal(t.ears().got, 2);
    for (let i = 0; i < 100; i++) t.talk.audio(Buffer.alloc(3200)); // 10 s of sound in one moment
    assert.ok(t.ears().got < 45, `a flood is cut (${t.ears().got})`);
    t.ears().onUsage({ speechIn: 211, speechOut: 21, textIn: 371, textOut: 18 });
    t.ears().onUsage({ speechIn: 100, speechOut: 0, textIn: 0, textOut: 0 });
    assert.equal(t.counted.length, 2);
    t.talk.close();
    t.talk.close();
    assert.equal(t.logged.length, 1);
    assert.deepEqual(t.logged[0].tokens, { speechIn: 311, speechOut: 21, textIn: 371, textOut: 18 });
});

test("the ticket opens one talk, once, on the socket it was made for", async () => {
    const socketOf = (id, userId) => {
        const handlers = {};
        return { id, userId, emitted: [], on: (name, fn) => { handlers[name] = fn; }, emit(name, e) { this.emitted.push([name, e]); }, fire: (name, ...args) => handlers[name]?.(...args) };
    };
    const deps = { openEars: () => ({ audio() {}, close() {} }), sonicHears: (c) => c !== "mr-IN", loadUser: async () => ({ _id: "u1" }), accessBlock: async () => null, voiceTurnInput: () => ({ settle() {} }), answerVoiceTurn: async () => {} };
    const start = (socket, opts) => new Promise((resolve) => socket.fire("voice:start", opts, resolve));

    const mine = socketOf("s1", "u1");
    registerVoiceLiveSocket(mine, { deps });
    const ticket = await makeLiveTicket({ userId: "u1", socketId: "s1", issuedAtMs: 5, website: false });
    assert.deepEqual(await start(mine, { ticket, language: "en-IN" }), { ok: true, ping: true });
    assert.deepEqual(await start(mine, { ticket, language: "en-IN" }), { ok: false, code: "bad_ticket" }, "a ticket is used once");

    const other = socketOf("s2", "u2");
    registerVoiceLiveSocket(other, { deps });
    const theirs = await makeLiveTicket({ userId: "u1", socketId: "s1" });
    assert.deepEqual(await start(other, { ticket: theirs }), { ok: false, code: "bad_ticket" }, "another person's socket cannot use it");
    const wrongSocket = socketOf("s3", "u1");
    registerVoiceLiveSocket(wrongSocket, { deps });
    assert.deepEqual(await start(wrongSocket, { ticket: await makeLiveTicket({ userId: "u1", socketId: "s1" }) }), { ok: false, code: "bad_ticket" }, "nor another socket of the same person");
    assert.deepEqual(await start(mine, { ticket: "nope" }), { ok: false, code: "bad_ticket" });
    assert.deepEqual(await start(mine, {}), { ok: false, code: "bad_ticket" });
    assert.deepEqual(await start(mine, { ticket: await makeLiveTicket({ userId: "u1", socketId: "s1" }), language: "mr-IN" }), { ok: false, code: "language" });

    // The same person talks live on ten devices at the same time: no talk takes another's line
    assert.equal(LIVE_TALKS_MAX, 10);
    const ended = (socket) => socket.emitted.filter(([name, e]) => name === "voice:event" && e?.type === "live_ended");
    const more = [];
    for (let i = 2; i <= LIVE_TALKS_MAX; i += 1) {
        const next = socketOf(`d${i}`, "u1");
        registerVoiceLiveSocket(next, { deps });
        assert.deepEqual(await start(next, { ticket: await makeLiveTicket({ userId: "u1", socketId: `d${i}` }), language: "en-IN" }), { ok: true, ping: true }, `talk ${i} of the same person starts`);
        more.push(next);
    }
    assert.equal(ended(mine).length, 0, "the first talk keeps its line while nine more of the person's are open");
    for (const s of more) assert.equal(ended(s).length, 0, "and so does every other one");
    assert.equal(liveElsewhere("u1", "s1"), false, "a talk that has a line is not refused one");
    assert.equal(liveElsewhere("u1", "new"), true, "seen from an eleventh socket, every line of the person's is taken");
    assert.equal(liveElsewhere("nobody", "s1"), false);

    // An eleventh talk takes the oldest one's line; that one has a line back only once one is free
    const eleventh = socketOf("d11", "u1");
    registerVoiceLiveSocket(eleventh, { deps });
    assert.deepEqual(await start(eleventh, { ticket: await makeLiveTicket({ userId: "u1", socketId: "d11" }), language: "en-IN" }), { ok: true, ping: true });
    assert.deepEqual(mine.emitted.at(-1), ["voice:event", { type: "live_ended", reason: "replaced" }], "the oldest talk is told its line was taken over");
    for (const s of more) assert.equal(ended(s).length, 0, "the other nine keep theirs");
    assert.equal(liveElsewhere("u1", "s1"), true, "the oldest talk asks to come back: every line is taken");
    more[0].fire("voice:stop");
    assert.equal(liveElsewhere("u1", "s1"), false, "one talk is over: the oldest one may have a line back");
    assert.deepEqual(await start(mine, { ticket: await makeLiveTicket({ userId: "u1", socketId: "s1" }), language: "en-IN" }), { ok: true, ping: true });
    assert.equal(ended(eleventh).length, 0, "and coming back takes nobody's line");
    // another person's talks are their own
    const stranger = socketOf("x1", "u2");
    registerVoiceLiveSocket(stranger, { deps });
    assert.deepEqual(await start(stranger, { ticket: await makeLiveTicket({ userId: "u2", socketId: "x1" }), language: "en-IN" }), { ok: true, ping: true });
    assert.equal(ended(eleventh).length, 0);
    for (const s of [mine, eleventh, stranger, ...more]) s.fire("disconnect");
    assert.equal(liveElsewhere("u1", "new"), false, "every talk is over: no line is taken");
});

test("the turn's checks are read while the person speaks, and handed to the turn that answers those words", async () => {
    const prepared = [];
    const t = talkWith({ more: { prepareTurn: (user, body) => { const early = { for: body, n: prepared.length + 1 }; prepared.push({ user, body, early }); return early; } } });
    t.ears().onSpeechStart();
    await sleep(10);
    assert.equal(prepared.length, 1, "asked for the moment the person begins, long before the words");
    assert.deepEqual(prepared[0].body, { sessionId: "", voice: "classgrid", language: "en-IN", speak: true, model: "claude-opus-5-5" });
    assert.equal(prepared[0].user._id, "u1");
    t.ears().onSpeechStart(); // (Sonic says "began" again in the same sentence: nothing is read twice)
    t.ears().onSpeechEnd();
    t.ears().onHeard("what is the capital of japan");
    await sleep(20);
    assert.equal(prepared.length, 1);
    assert.equal(t.turns[0].turn.early, prepared[0].early, "the turn gets what was read ahead");
    assert.equal(typeof t.turns[0].turn.heardAt, "number");
    // The first turn made the chat: what is read ahead next is for that chat
    t.ears().onSpeechStart();
    await sleep(10);
    assert.equal(prepared.length, 2);
    assert.equal(prepared[1].body.sessionId, "chat-1");
    // ... and when a choice changes before the words come (another model), the turn reads its own
    t.talk.set({ model: "claude-haiku-5-5" });
    t.ears().onHeard("and of france");
    await sleep(20);
    assert.equal(t.turns[1].turn.early, null, "checks read for another model are not used");
    assert.equal(t.turns[1].turn.body.model, "claude-haiku-5-5");
    // Words that come with no "began" before them: the turn reads its own, as before
    t.ears().onHeard("and of spain");
    await sleep(20);
    assert.equal(t.turns[2].turn.early, null);
    t.talk.close();
});

test("a check read ahead that fails is the turn's to tell: the line does not break", async () => {
    const t = talkWith({ more: { prepareTurn: () => { throw new Error("database is away"); } } });
    t.ears().onSpeechStart();
    await sleep(10);
    t.ears().onHeard("hello there");
    await sleep(20);
    assert.equal(t.turns.length, 1, "the turn still runs");
    assert.equal(t.turns[0].turn.early, null, "... and reads its own checks");
    t.talk.close();
});

test("while the person speaks, their words so far are shown; never after the words themselves have come", async () => {
    const asked = [];
    let release = null;
    const t = talkWith({ more: { wordsSoFar: async (pcm) => { asked.push(pcm.length); if (asked.length === 2) await new Promise((r) => { release = r; }); return asked.length === 1 ? "what is the capital" : "what is the capital of"; } } });
    const piece = Buffer.alloc(3200).toString("base64"); // 100 ms of the microphone
    for (let i = 0; i < 4; i++) t.talk.audio(piece); // (before Sonic says the person began)
    t.ears().onSpeechStart();
    for (let i = 0; i < 12; i++) t.talk.audio(piece);
    await sleep(2100);
    assert.equal(asked.length, 1, "asked about every two seconds");
    assert.equal(asked[0], 16 * 3200, "the sound from just before the person began is in it: the first word");
    assert.deepEqual(t.events.at(-1), { type: "partial", text: "what is the capital" });
    for (let i = 0; i < 10; i++) t.talk.audio(piece);
    await sleep(2000);
    assert.equal(asked.length, 2);
    // The whole sentence arrives while the second look is still being heard: its older words are not shown over it
    t.ears().onSpeechEnd();
    t.ears().onHeard("what is the capital of japan");
    release();
    await sleep(30);
    const partials = t.events.filter((e) => e.type === "partial").map((e) => e.text);
    assert.deepEqual(partials, ["what is the capital", "what is the capital of japan"]);
    await sleep(2100);
    assert.equal(asked.length, 2, "nothing is asked once the person has stopped");
    t.talk.close();
});

test("a phone that plays the voice in pieces: the turn is told", async () => {
    const t = talkWith({ choices: { language: "en-IN", pieces: true } });
    t.ears().onHeard("hello");
    await sleep(20);
    assert.equal(t.turns[0].turn.pieces, true);
    const old = talkWith();
    old.ears().onHeard("hello");
    await sleep(20);
    assert.equal(old.turns[0].turn.pieces, false, "an app that did not say so gets whole sentences, as before");
    t.talk.close();
    old.talk.close();
});

test("a phone that asks for the voice compressed: the turn's request says so, and its playing time is the file's, not raw sound's", async () => {
    // One second of voice as a compressed file: 6000 bytes at 48 thousand bits a second (as raw sound it would be an eighth of a second)
    const second = Buffer.alloc(6000).toString("base64");
    const t = talkWith({
        choices: { language: "en-IN", voiceAudio: "mp3" },
        answer: async (mine) => {
            mine.line.write({ type: "audio", index: 0, text: "Hello there.", format: "mp3_24000_48", sampleRate: 24000, encoding: "mp3", data: second });
            mine.line.write({ type: "done", text: "Hello there." });
            return {};
        },
    });
    t.ears().onHeard("hello");
    await sleep(20);
    assert.equal(t.turns[0].turn.body.voiceAudio, "mp3");
    await sleep(400); // (raw sound of that size would be over by now; the file still plays)
    t.ears().onSpeechStart();
    assert.equal(t.types().at(-1), "hold", "the answer is still being heard, so a sound over it pauses it");
    t.talk.close();
    const old = talkWith();
    old.ears().onHeard("hello");
    await sleep(20);
    assert.equal("voiceAudio" in old.turns[0].turn.body, false, "an app that did not ask gets raw sound, as before");
    old.talk.close();
});

// A stand-in for the live hearing of the words so far (services/live-words.service.js)
function liveWordsStub({ fails = false } = {}) {
    const opened = [];
    const openLiveWords = ({ language, onWords, onClosed }) => {
        const mine = { language, got: [], cuts: 0, closed: false, alive: true, onWords, onClosed };
        opened.push(mine);
        if (fails) { mine.alive = false; onClosed("failed"); }
        return { audio: (c) => mine.got.push(c), cut: () => { mine.cuts++; }, close: () => { mine.closed = true; mine.alive = false; }, alive: () => mine.alive, seconds: () => mine.got.length * 0.1 };
    };
    return { opened, openLiveWords };
}
const mic = (fill = 0) => Buffer.alloc(3200, fill).toString("base64");

test("the words while they are said: shown from the first word, the sound from just before the person began with them", async () => {
    const words = liveWordsStub();
    const wordsLogged = [];
    const t = talkWith({ more: { openLiveWords: words.openLiveWords, logWords: (row) => wordsLogged.push(row), wordsSoFar: async () => { throw new Error("the slower way is not asked while the live words are heard"); } } });
    assert.equal(words.opened.length, 1, "opened when the talk starts, so the first thing said needs no connection");
    assert.equal(words.opened[0].language, "en-IN");
    const live = words.opened[0];
    // Sound before anyone speaks is not given to it (only its last moment is kept)
    for (let n = 1; n <= 10; n++) t.talk.audio(mic(n));
    assert.equal(live.got.length, 0);
    t.ears().onSpeechStart();
    assert.equal(live.got.length, 6, "the 0.6 s from just before Sonic said the person began: the first word is in it");
    assert.equal(live.got[0][0], 5);
    for (let n = 0; n < 6; n++) t.talk.audio(mic(11));
    assert.equal(live.got.length, 12);
    live.onWords("how does");
    live.onWords("how does the  internet");
    assert.deepEqual(t.events.filter((e) => e.type === "partial").map((e) => e.text), ["how does", "how does the internet"]);
    // Sonic has the words: the live words start from nothing, and the turn is answered from Sonic's words
    t.ears().onSpeechEnd();
    t.ears().onHeard("how does the internet work");
    assert.equal(live.cuts, 1);
    await sleep(20);
    assert.equal(t.turns[0].turn.body.text, "how does the internet work");
    assert.equal(t.events.filter((e) => e.type === "partial").at(-1).text, "how does the internet work");
    t.talk.close();
    assert.equal(live.closed, true);
    assert.equal(wordsLogged.length, 1, "one line in the usage log for the hearing");
    assert.ok(wordsLogged[0].seconds > 0);
});

test("the live words are never the answer's own voice, and a sound with no words in it ends them", async () => {
    const words = liveWordsStub();
    const t = talkWith({ more: { openLiveWords: words.openLiveWords } });
    const live = words.opened[0];
    t.ears().onSpeechStart();
    t.ears().onSpeechEnd();
    t.ears().onHeard("what is the capital of japan");
    await sleep(30); // (the answer's 100 ms of voice is on its way to the phone)
    const before = t.events.filter((e) => e.type === "partial").length;
    // The phone hears its own speaker while the answer plays and nobody is speaking: nothing is shown
    live.onWords("the capital of Japan is Tokyo");
    assert.equal(t.events.filter((e) => e.type === "partial").length, before);
    await sleep(450);
    // A sound, Sonic says someone began, then quiet and no words: after a while the sound no longer goes to the hearing
    t.ears().onSpeechStart();
    t.talk.audio(mic());
    const given = live.got.length;
    assert.ok(given >= 1);
    t.ears().onSpeechEnd();
    await sleep(3100);
    const cuts = live.cuts;
    t.talk.audio(mic());
    assert.equal(live.got.length, given, "quiet for three seconds: it was only a sound");
    assert.equal(live.cuts, cuts + 1, "... and what the hearing made of it is ended");
    live.onWords("late words of that sound");
    assert.equal(t.events.filter((e) => e.type === "partial").at(-1).text.includes("late words"), false);
    t.talk.close();
});

test("the live words cannot be had: the words so far come the slower way; ended by ElevenLabs: opened again; a new language: heard in it", async () => {
    const dead = liveWordsStub({ fails: true });
    let asked = 0;
    const t = talkWith({ more: { openLiveWords: dead.openLiveWords, wordsSoFar: async () => { asked++; return "the slower words"; } } });
    t.ears().onSpeechStart();
    for (let n = 0; n < 12; n++) t.talk.audio(mic());
    await sleep(2100);
    assert.equal(asked, 1, "the two-second way still works");
    assert.equal(dead.opened.length, 1, "it is not tried again in this talk");
    t.talk.close();

    const words = liveWordsStub();
    const again = talkWith({ more: { openLiveWords: words.openLiveWords } });
    words.opened[0].alive = false; // (ElevenLabs ended it)
    again.ears().onSpeechStart();
    assert.equal(words.opened.length, 2);
    again.talk.audio(mic());
    assert.equal(words.opened[1].got.length, 1);
    // An old hearing's late words are not shown
    words.opened[0].onWords("old words");
    assert.equal(again.events.filter((e) => e.type === "partial").length, 0);
    again.talk.set({ language: "hi-IN" });
    assert.equal(words.opened[1].closed, true);
    again.ears().onSpeechStart();
    assert.equal(words.opened[2].language, "hi-IN");
    again.talk.close();
});

// ── One talk over several lines ──
const lineSocket = (id, userId) => {
    const handlers = {};
    return { id, userId, emitted: [], on: (name, fn) => { handlers[name] = fn; }, emit(name, e) { this.emitted.push([name, e]); }, fire: (name, ...args) => handlers[name]?.(...args), events() { return this.emitted.filter(([n]) => n === "voice:event").map(([, e]) => e); } };
};
// (each line has its own ears; the voice turn says one sentence, hands work over when asked to, and says a note)
const linesWith = () => {
    const ears = [], turns = [];
    const api = { hang: false };
    const deps = {
        openEars: (handlers) => { ears.push(handlers); return { audio() {}, close() {} }; },
        sonicHears: () => true, loadUser: async () => ({ _id: "u1" }), accessBlock: async () => null, voiceTurnInput: () => ({ settle() {} }),
        answerVoiceTurn: async (turn, line) => {
            turns.push(turn);
            line.open();
            line.write({ type: "heard", text: turn.body.text });
            // (a note that is still being said: its turn ends only when the line does)
            if (turn.note && api.hang) { await new Promise((resolve) => line.onClose(resolve)); return; }
            if (/make the file/.test(turn.body.text)) { turn.handed.push({ request: "make the file", at: Date.now() }); line.write({ type: "handoff", id: `h${turns.length}`, request: "make the file", chat: "chat-1" }); }
            line.write({ type: "text", delta: turn.note ? "It's done." : "Okay." });
            line.write({ type: "done" });
            line.end();
        },
    };
    const start = async (socket, opts) => { registerVoiceLiveSocket(socket, { deps }); return new Promise((resolve) => socket.fire("voice:start", { ticket: null, ...opts }, resolve)); };
    const open = async (socket, opts = {}) => start(socket, { ticket: await makeLiveTicket({ userId: socket.userId, socketId: socket.id }), language: "en-IN", desktop: true, ...opts });
    const say = async (text) => { const e = ears.at(-1); e.onSpeechStart(); e.onSpeechEnd(); e.onHeard(text); await sleep(30); };
    return Object.assign(api, { deps, ears, turns, open, say });
};

test("a desktop talk goes on over the line that comes after a drop: what was said and the work handed over are known to it, and that work's end is said", async () => {
    const t = linesWith();
    const first = lineSocket("a1", "u1");
    assert.deepEqual(await t.open(first, { talk: "talk-12345678" }), { ok: true, ping: true });
    await t.say("please make the file");
    assert.equal(t.turns.length, 1);
    assert.ok(first.events().some((e) => e.type === "handoff"), "the work was handed over on the first line");
    // the connection drops (a server restart is the same: the socket is gone, and what the talk knew is in Redis)
    first.fire("disconnect");
    const second = lineSocket("a2", "u1");
    assert.deepEqual(await t.open(second, { talk: "talk-12345678" }), { ok: true, ping: true });
    // the work ends while the new line is open: its end is said, though this line handed nothing over itself
    second.fire("voice:note", { kind: "done", text: "The file is on the desktop." });
    await sleep(30);
    assert.equal(t.turns.length, 2, "the note is a turn of the talking model");
    assert.equal(t.turns[1].note, true);
    assert.match(t.turns[1].body.text, /the work you started for the user has finished/);
    assert.deepEqual(t.turns[1].recent.map((r) => r.content), ["please make the file", "Okay."], "the talking model still knows what was said before the drop");
    assert.equal(t.turns[1].handed.length, 1);
    assert.ok(t.turns[1].handed[0].endedAt, "and the work it handed over is marked as ended");
    assert.ok(second.events().some((e) => e.type === "text" && e.delta === "It's done."));
    // once: a second note for the same work is refused, as on one line
    second.fire("voice:note", { kind: "done", text: "again" });
    await sleep(30);
    assert.equal(t.turns.length, 2);
    // a third line of the talk knows all of it, the note's turn too
    second.fire("disconnect");
    const third = lineSocket("a3", "u1");
    await t.open(third, { talk: "talk-12345678" });
    await t.say("thanks");
    assert.equal(t.turns[2].recent.length, 4);
    third.fire("disconnect");
});

test("a note that was waiting to be said when the line dropped is said on the next line", async () => {
    const t = linesWith();
    const first = lineSocket("b1", "u1");
    await t.open(first, { talk: "talk-waiting-1" });
    await t.say("please make the file");
    // the person is speaking when the work ends: the note waits; then the line drops
    t.ears.at(-1).onSpeechStart();
    first.fire("voice:note", { kind: "done", text: "Made." });
    await sleep(20);
    assert.equal(t.turns.length, 1, "nothing is said over the person");
    first.fire("disconnect");
    const second = lineSocket("b2", "u1");
    await t.open(second, { talk: "talk-waiting-1" });
    await sleep(1700); // (after the moment left for words the app kept while it had no line)
    assert.equal(t.turns.length, 2, "the new line says it");
    assert.equal(t.turns[1].note, true);
    second.fire("disconnect");
});

test("a line with no talk id, another talk's id or another person's is a new talk; Redis away never refuses a line", async () => {
    const t = linesWith();
    const first = lineSocket("c1", "u1");
    await t.open(first, { talk: "talk-mine-0001" });
    await t.say("please make the file");
    first.fire("disconnect");
    for (const [socket, opts, why] of [
        [lineSocket("c2", "u1"), {}, "no talk id"],
        [lineSocket("c3", "u1"), { talk: "talk-other-001" }, "another talk"],
        [lineSocket("c4", "u2"), { talk: "talk-mine-0001" }, "another person"],
        [lineSocket("c5", "u1"), { talk: "../../etc" }, "not an id"],
        [lineSocket("c6", "u1"), { talk: "talk-mine-0001", desktop: undefined }, "a phone's talk"],
    ]) {
        const before = t.turns.length;
        assert.equal((await t.open(socket, opts)).ok, true, why);
        socket.fire("voice:note", { kind: "done", text: "x" });
        await sleep(20);
        assert.equal(t.turns.length, before, `${why}: no note is taken for work this talk did not hand over`);
        socket.fire("disconnect");
    }
    store.down = true;
    try {
        // (the ticket itself needs Redis; the talk's memory must not)
        const ticket = "t".repeat(24);
        store.down = false; store.set(`voice:live:ticket:${ticket}`, JSON.stringify({ userId: "u1", socketId: "c7" })); store.down = true;
        const socket = lineSocket("c7", "u1");
        registerVoiceLiveSocket(socket, { deps: t.deps });
        const multi = () => { const m = { get: () => m, del: () => m, exec: async () => [[null, store.get(`voice:live:ticket:${ticket}`)], [null, 1]] }; return m; };
        const redis = (await import("../src/config/redis.js")).default;
        const real = redis.multi;
        redis.multi = multi;
        try { assert.deepEqual(await new Promise((resolve) => socket.fire("voice:start", { ticket, language: "en-IN", desktop: true, talk: "talk-mine-0001" }, resolve)), { ok: true, ping: true }, "the line opens as a new talk"); } finally { redis.multi = real; }
        await t.say("hello");
        assert.deepEqual(t.turns.at(-1).recent, [], "with nothing known from before");
        socket.fire("disconnect");
    } finally { store.down = false; }
});

test("what a talk knew is read back clean", () => {
    assert.equal(cleanMemory(null), null);
    assert.equal(cleanMemory("x"), null);
    const m = cleanMemory({ recent: [{ role: "user", content: "a" }, { role: "system", content: "b" }, { role: "assistant", content: "c", cut: true }, "junk", { role: "user" }], handoffsOpen: 99, approvalTold: "yes", typedOpen: -4, handed: [{ request: "r", at: 5, endedAt: 9 }, { request: 3, at: 1 }, { request: "q" }], notes: ["n", 4, ""] });
    assert.deepEqual(m, { recent: [{ role: "user", content: "a" }, { role: "assistant", content: "c", cut: true }], handoffsOpen: 5, approvalTold: false, typedOpen: 0, handed: [{ request: "r", at: 5, endedAt: 9 }], notes: [{ said: "n", again: false }] });
    // (a note is kept with its mark: said once already or not. What an older server kept, plain words, is read too)
    assert.deepEqual(cleanMemory({ notes: ["old", { said: "cut once", again: true }, { said: "new" }, { said: 4 }, { again: true }, null, { said: "" }] }).notes, [{ said: "old", again: false }, { said: "cut once", again: true }, { said: "new", again: false }]);
    assert.deepEqual(cleanMemory({}), { recent: [], handoffsOpen: 0, approvalTold: false, typedOpen: 0, handed: [], notes: [] });
});

test("a note that was being said when the line ended is said on the next line, once more and never a third time", async () => {
    const t = linesWith();
    const first = lineSocket("d1", "u1");
    await t.open(first, { talk: "talk-saying-01" });
    await t.say("please make the file");
    // the work ends and its note is being said when the connection drops: it is in no list at that moment
    t.hang = true;
    first.fire("voice:note", { kind: "done", text: "Made." });
    await sleep(30);
    assert.equal(t.turns.length, 2, "the note's turn has begun");
    first.fire("disconnect");
    await sleep(20);
    const second = lineSocket("d2", "u1");
    await t.open(second, { talk: "talk-saying-01" });
    await sleep(1700);
    assert.equal(t.turns.length, 3, "the new line says the note the old one could not finish");
    assert.equal(t.turns[2].note, true);
    // it is cut again, the same way: twice is the most a note is said
    second.fire("disconnect");
    await sleep(20);
    t.hang = false;
    const third = lineSocket("d3", "u1");
    await t.open(third, { talk: "talk-saying-01" });
    await sleep(1700);
    assert.equal(t.turns.length, 3, "a third line does not say it again");
    third.fire("disconnect");
});

test("a new line of a talk ends the older one that is still held for open, and the older one never writes over what the new one learned", async () => {
    const t = linesWith();
    const first = lineSocket("e1", "u1");
    await t.open(first, { talk: "talk-two-lines1" });
    await t.say("one");
    // the connection died without a word: this server still holds the first line for open when the app asks again
    const second = lineSocket("e2", "u1");
    assert.deepEqual(await t.open(second, { talk: "talk-two-lines1" }), { ok: true, ping: true });
    assert.deepEqual(await new Promise((resolve) => first.fire("voice:ping", resolve)), { ok: true, live: false }, "the older line was ended");
    assert.ok(!first.events().some((e) => e.type === "live_ended"), "without a word to the app: its talk goes on over the new line");
    await t.say("two");
    assert.deepEqual(t.turns.at(-1).recent.map((r) => r.content), ["one", "Okay."], "the new line knows what the older one heard");
    // only now does the network tell the server that the first connection is gone
    first.fire("disconnect");
    second.fire("disconnect");
    const third = lineSocket("e3", "u1");
    await t.open(third, { talk: "talk-two-lines1" });
    await t.say("three");
    assert.deepEqual(t.turns.at(-1).recent.map((r) => r.content), ["one", "Okay.", "two", "Okay."], "nothing the newer line learned was lost");
    third.fire("disconnect");
});

test("a line that stays open and quiet writes what the talk knows again, so a late drop still finds it", async () => {
    const t = linesWith();
    mock.timers.enable({ apis: ["setInterval"] });
    try {
        const first = lineSocket("f1", "u1");
        await t.open(first, { talk: "talk-long-quiet" });
        await t.say("one");
        const key = [...store.keys()].find((k) => k.includes("talk-long-quiet"));
        assert.ok(key, "what the talk knows is kept");
        // (what was kept runs out after half an hour: here it is simply gone)
        store.delete(key);
        mock.timers.tick(10 * 60 * 1000);
        assert.ok(store.has(key), "it is written again while the line lives");
        assert.deepEqual(JSON.parse(store.get(key)).recent.map((r) => r.content), ["one", "Okay."]);
        first.fire("disconnect");
        store.delete(key);
        mock.timers.tick(10 * 60 * 1000);
        assert.ok(!store.has(key), "and no more once the line has ended");
    } finally { mock.timers.reset(); }
});

test("a connection that went away while its line was opening gets no talk", async () => {
    const t = linesWith();
    const socket = lineSocket("g1", "u1");
    const opening = t.open(socket, { talk: "talk-gone-0001" });
    socket.disconnected = true;
    assert.deepEqual(await opening, { ok: false, code: "gone" });
    assert.equal(t.ears.length, 0, "no hearing was opened for it");
    assert.deepEqual(await new Promise((resolve) => socket.fire("voice:ping", resolve)), { ok: true, live: false });
});

test("\"is this line still there?\" is answered, with and without a talk", async () => {
    const t = linesWith();
    const socket = lineSocket("p1", "u1");
    registerVoiceLiveSocket(socket, { deps: t.deps });
    assert.deepEqual(await new Promise((resolve) => socket.fire("voice:ping", resolve)), { ok: true, live: false });
    await new Promise((resolve) => socket.fire("voice:start", { ticket: null }, resolve));
    const open = lineSocket("p2", "u1");
    await t.open(open);
    assert.deepEqual(await new Promise((resolve) => open.fire("voice:ping", resolve)), { ok: true, live: true });
    open.fire("voice:stop");
    assert.deepEqual(await new Promise((resolve) => open.fire("voice:ping", resolve)), { ok: true, live: false });
    open.fire("voice:ping"); // (an app that sends no ack function breaks nothing)
});
