// The desktop app's voice to voice (services/voice-desktop.service.js, the live line's `desktop: true` in
// services/voice-live.service.js) and the "Language you speak" passed to speech to text (utils/stt-language.js).
// Stand-ins only: no network, no database, no paid call.
// Checked:
//   - a phone (no `desktop`) gets exactly today's turn: same body, no talk memory, cannot become a desktop talk later
//   - the hand-off: an event with its id, request and chat; a second one while the chat works is queued, never lost
//   - talking over the answer stops only the voice: nothing stops the chat's work, whose end is still told afterwards
//   - a note turn only for a hand-off this talk made; an approval card is told once
//   - the microphone switched off: words still being heard are dropped
//   - the language allowlist: only the apps' languages, as their base code; anything else is today's request
// Run: node --experimental-test-module-mocks --test tests/voice-desktop.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

mock.module("../src/config/redis.js", { defaultExport: { set: async () => "OK", multi: () => ({ get() { return this; }, del() { return this; }, exec: async () => [[null, null], [null, 0]] }) } });
const { createTalk } = await import("../src/services/voice-live.service.js");
const { desktopTools, cleanWork, noteText, desktopPromptLines, firstClauseSplitter, speakerFor } = await import("../src/services/voice-desktop.service.js");
const { sttLanguage } = await import("../src/utils/stt-language.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function talkWith({ choices, answer = null } = {}) {
    const events = [], turns = [];
    let ears = null;
    const deps = {
        openEars: (h) => { ears = h; return { audio() {}, close() {} }; },
        sonicHears: () => true,
        loadUser: async () => ({ _id: "u1", email: "a@b.c" }),
        accessBlock: async () => null,
        voiceTurnInput: () => ({ settle() {} }),
        answerVoiceTurn: async (turn, line) => {
            const mine = { turn, line, closed: false };
            turns.push(mine);
            line.open();
            line.onClose(() => { mine.closed = true; });
            if (answer) return answer(mine);
            line.write({ type: "text", delta: "Sure." });
            line.end();
        },
    };
    const talk = createTalk({ emit: (e) => events.push(e), userId: "u1", choices, deps });
    return { talk, events, turns, ears: () => ears, types: () => events.map((e) => e.type) };
}

test("a phone's talk is exactly as before: no desktop fields, no talk memory, and it cannot turn into a desktop talk", async () => {
    const t = talkWith({ choices: { language: "en-IN", voice: "classgrid", model: "claude-opus-5-5" } });
    t.ears().onHeard("hello");
    await sleep(20);
    assert.deepEqual(t.turns[0].turn.body, { text: "hello", sessionId: "", voice: "classgrid", language: "en-IN", speak: true, model: "claude-opus-5-5" });
    assert.equal("recent" in t.turns[0].turn, false);
    assert.equal("note" in t.turns[0].turn, false);
    t.talk.set({ desktop: true, work: { state: "running" } });
    t.ears().onHeard("and again");
    await sleep(20);
    assert.equal("desktop" in t.turns[1].turn.body, false, "voice:set cannot make a phone's talk a desktop one");
    assert.equal(t.talk.note("done", "x"), false, "a phone's talk takes no notes");
    t.talk.close();
});

test("the desktop talk: its turns carry the work lane and the talk's own memory, and the hand-off reaches the app", async () => {
    const t = talkWith({
        choices: { desktop: true, sessionId: "chat-1", language: "en-IN" },
        answer: async ({ line, turn }) => {
            const run = desktopTools({ write: (e) => line.write(e), work: () => turn.body.work, chat: () => turn.body.sessionId, makeId: () => "h1" });
            line.write({ type: "text", delta: "On it." });
            if (turn.body.text.includes("make")) await run({ name: "hand_to_chat", input: { request: "Make hello.md on the desktop" } });
            line.end();
        },
    });
    t.talk.set({ work: { state: "idle", step: 42 } });
    t.ears().onHeard("make a file called hello");
    await sleep(20);
    const { turn } = t.turns[0];
    assert.equal(turn.body.desktop, true);
    assert.deepEqual(turn.body.work, { state: "idle" }, "the work lane is cleaned: a step that is not text is left out");
    assert.deepEqual(turn.recent, []);
    const handoff = t.events.find((e) => e.type === "handoff");
    assert.deepEqual(handoff, { type: "handoff", id: "h1", request: "Make hello.md on the desktop", chat: "chat-1", turn: 1 });
    t.ears().onHeard("thanks");
    await sleep(20);
    assert.deepEqual(t.turns[1].turn.recent, [{ role: "user", content: "make a file called hello" }, { role: "assistant", content: "On it." }]);
    t.talk.close();
});

test("talking over the answer stops only the voice; the chat's work goes on and its end is still told", async () => {
    let release = null;
    const t = talkWith({
        choices: { desktop: true, sessionId: "chat-1" },
        answer: async (mine) => {
            const { line, turn } = mine;
            if (turn.note) { line.write({ type: "text", delta: "It is done." }); line.end(); return; }
            if (turn.body.text === "build the site") {
                await desktopTools({ write: (e) => line.write(e), makeId: () => "h1" })({ name: "hand_to_chat", input: { request: "Build the site" } });
                line.write({ type: "text", delta: "Started, it will take a while and I will tell you more about it now." });
                line.write({ type: "audio", index: 0, data: Buffer.alloc(24000 * 2 * 3).toString("base64"), sampleRate: 24000 });
                await new Promise((r) => { release = r; });
            }
            line.end();
        },
    });
    t.ears().onHeard("build the site");
    await sleep(20);
    t.ears().onSpeechStart();
    t.ears().onHeard("ok stop talking");
    assert.ok(t.types().includes("interrupt"));
    assert.equal(t.turns[0].closed, true, "the voice turn is stopped");
    assert.equal(t.types().includes("stop_work"), false, "nothing asks the chat to stop its work");
    release();
    await sleep(20);
    assert.equal(t.talk.note("done", "Built the site in C:\\site."), true, "the hand-off's end is still told");
    await sleep(20);
    const noteTurn = t.turns.find((x) => x.turn.note);
    assert.ok(noteTurn, "a note turn ran");
    assert.match(noteTurn.turn.body.text, /^\[Update from the work, not said by the user: the work you started for the user has finished\. What was written: Built the site/);
    assert.equal(noteTurn.turn.heardSeconds, 0, "a note is not the person's speech");
    assert.equal(t.talk.note("done", "again"), false, "one end per hand-off");
    t.talk.close();
});

test("notes only for this talk's hand-offs; an approval card is told once", async () => {
    const t = talkWith({ choices: { desktop: true } });
    assert.equal(t.talk.note("done", "made up"), false, "no hand-off yet: no note turn");
    assert.equal(t.talk.note("approval"), false);
    assert.equal(t.talk.note("weird"), false);
    t.talk.close();
    const h = talkWith({ choices: { desktop: true }, answer: async ({ line }) => { line.write({ type: "handoff", id: "x", request: "r", chat: "" }); line.end(); } });
    h.ears().onHeard("do it");
    await sleep(20);
    assert.equal(h.talk.note("approval"), true);
    assert.equal(h.talk.note("approval"), false, "once");
    assert.equal(h.talk.note("done"), true);
    h.talk.close();
});

test("one task at a time: a new task while the chat works waits in the queue and is said truthfully; only a change to the running task joins it; never more than two a turn", async () => {
    const sent = [];
    let n = 0;
    const run = desktopTools({ write: (e) => sent.push(e), work: () => ({ state: "running" }), chat: () => "c", makeId: () => `h${++n}` });
    const first = await run({ name: "hand_to_chat", input: { request: "Search the news" } });
    assert.deepEqual(sent[0], { type: "handoff", id: "h1", request: "Search the news", chat: "c", queued: true });
    assert.match(first.content, /waits until it has finished/);
    assert.match(first.content, /I'll do that next, after this finishes/);
    assert.match(first.content, /not lost/);
    const same = await run({ name: "hand_to_chat", input: { request: "Also add a footer to that page", same_task: true } });
    assert.deepEqual(sent[1], { type: "handoff", id: "h2", request: "Also add a footer to that page", chat: "c", joins: true });
    assert.match(same.content, /Added to the work that is running now/);
    // (idle: it starts now, neither queued nor joining, whatever same_task says)
    const fresh = [];
    await desktopTools({ write: (e) => fresh.push(e), work: () => ({ state: "idle" }), makeId: () => "f" })({ name: "hand_to_chat", input: { request: "Make it", same_task: true } });
    assert.deepEqual(fresh[0], { type: "handoff", id: "f", request: "Make it", chat: "" });
    const third = await run({ name: "hand_to_chat", input: { request: "and more" } });
    assert.equal(third.is_error, true);
    assert.equal(sent.length, 2);
    assert.equal((await run({ name: "hand_to_chat", input: { request: "   " } })).is_error, true);
    // Stopping the work: only while it works, and only by the tool (a person's clear request)
    const idle = desktopTools({ write: (e) => sent.push(e), work: () => ({ state: "idle" }) });
    assert.equal((await idle({ name: "stop_chat_work", input: {} })).is_error, true);
    const busy = desktopTools({ write: (e) => sent.push(e), work: () => ({ state: "waiting" }), makeId: () => "s1", chat: () => "c" });
    await busy({ name: "stop_chat_work", input: {} });
    assert.deepEqual(sent.at(-1), { type: "stop_work", id: "s1", chat: "c" });
    assert.equal((await busy({ name: "ask_classgrid", input: { request: "x" } })).is_error, true, "the phone's Agent tool is not the desktop's");
});

test("the work lane as the app tells it is cleaned, and the talking model is told the truth about it", () => {
    assert.equal(cleanWork(null), null);
    assert.equal(cleanWork({ state: "hacked" }), null);
    assert.deepEqual(cleanWork({ state: "running", step: "  run_command ", request: "x".repeat(900), extra: 1 }), { state: "running", step: "run_command", request: "x".repeat(500) });
    assert.match(desktopPromptLines({ state: "running", request: "Build it", step: "write_file" }).at(-1), /running on: "Build it" \(current step: write_file\)\. It is not done yet\./);
    assert.match(desktopPromptLines(null).at(-1), /No work is running/);
    assert.equal(noteText("nope"), null);
    assert.match(noteText("approval"), /I need your OK on the card on screen/);
});

test("one assistant to the user: first person, no talk of other models, honest when asked", () => {
    const lines = desktopPromptLines({ state: "idle" }).join("\n");
    assert.match(lines, /one assistant/);
    assert.match(lines, /I'm making that file now/);
    assert.match(lines, /Never say "the main model", "the other model"/);
    assert.match(lines, /asks directly which model does the work, answer honestly/);
    assert.match(lines, /Answer ordinary talk, questions and anything you can do well by talking yourself/);
    for (const kind of ["done", "failed", "stopped", "approval"]) assert.doesNotMatch(noteText(kind, "x"), /main model|other model|handed to the chat/i);
});

test("ordinary talk makes no hand-off: only the hand_to_chat tool does", async () => {
    const t = talkWith({ choices: { desktop: true } }); // (the stand-in answers by talking, with no tool)
    t.ears().onHeard("how are you today");
    await sleep(20);
    assert.equal(t.types().includes("handoff"), false);
    assert.equal(t.talk.note("done"), false, "and no work to tell of");
    t.talk.close();
    const sent = [];
    const run = desktopTools({ write: (e) => sent.push(e) });
    await run({ name: "nothing_like_it", input: {} });
    assert.deepEqual(sent, []);
});

test("the microphone switched off: words still being heard are dropped, never answered", async () => {
    const t = talkWith({ choices: { desktop: true } });
    t.ears().onSpeechStart();
    t.talk.set({ muted: true });
    t.ears().onHeard("this should not be sent");
    await sleep(20);
    assert.equal(t.turns.length, 0);
    assert.equal(t.types().includes("partial"), false);
    t.talk.set({ muted: false });
    t.ears().onHeard("now it is");
    await sleep(20);
    assert.equal(t.turns.length, 1);
    assert.equal(t.turns[0].turn.body.text, "now it is");
    t.talk.close();
});

// A desktop talk whose first turn hands work to the chat (so notes are allowed), and whose note turns can be held open
function handedTalk() {
    const ctl = { release: null };
    const t = talkWith({
        choices: { desktop: true },
        answer: async (mine) => {
            const { line, turn } = mine;
            if (turn.body.text === "do the work") { line.write({ type: "handoff", id: "h", request: "r", chat: "" }); line.end(); return; }
            if (turn.note) {
                line.write({ type: "text", delta: "The work is done." });
                line.write({ type: "audio", index: 0, data: Buffer.alloc(24000 * 2 * 2).toString("base64"), sampleRate: 24000 });
                if (ctl.release !== false) await new Promise((r) => { ctl.release = r; mine.line.onClose(r); });
            }
            line.end();
        },
    });
    return { t, ctl };
}

test("a note waits while the person speaks, and until their words are answered", async () => {
    const { t } = handedTalk();
    t.ears().onHeard("do the work");
    await sleep(20);
    t.ears().onSpeechStart(); // (the person is talking when the work ends)
    assert.equal(t.talk.note("done", "Made it."), true);
    await sleep(30);
    assert.equal(t.turns.filter((x) => x.turn.note).length, 0, "not said over the person");
    t.ears().onSpeechEnd();
    t.ears().onHeard("what is the time");
    await sleep(30);
    const order = t.turns.map((x) => (x.turn.note ? "note" : x.turn.body.text));
    assert.deepEqual(order.slice(0, 3), ["do the work", "what is the time", "note"], "their turn first, then the note");
    t.talk.close();
});

test("a note cut before it was heard is said once more after the person's turn, never in a loop; the cut answer is marked in the talk's memory", async () => {
    const { t, ctl } = handedTalk();
    t.ears().onHeard("do the work");
    await sleep(20);
    t.talk.note("done", "Made it.");
    await sleep(20);
    assert.equal(t.turns.filter((x) => x.turn.note).length, 1);
    t.ears().onSpeechStart();
    t.ears().onHeard("wait");
    await sleep(10);
    ctl.release = false; // (the next note turns finish at once)
    await sleep(60);
    const notes = t.turns.filter((x) => x.turn.note);
    assert.equal(notes.length, 2, "said once more");
    const after = t.turns.findIndex((x) => x.turn.body.text === "wait");
    assert.ok(t.turns.indexOf(notes[1]) > after, "after the person's turn");
    t.ears().onHeard("ok");
    await sleep(30);
    assert.equal(t.turns.filter((x) => x.turn.note).length, 2, "no third time");
    const memory = t.turns.at(-1).turn.recent;
    assert.ok(memory.some((m) => m.role === "assistant" && /cut off: the user spoke over this/.test(m.content)), "the cut answer is marked");
    t.talk.close();
});

test("the microphone switched off while an answer is paused for the person's sound: it plays on at once", async () => {
    const t = talkWith({ choices: { desktop: true }, answer: async ({ line }) => { line.write({ type: "text", delta: "A long answer." }); line.write({ type: "audio", index: 0, data: Buffer.alloc(24000 * 2 * 5).toString("base64"), sampleRate: 24000 }); line.end(); } });
    t.ears().onHeard("tell me");
    await sleep(20);
    t.ears().onSpeechStart();
    assert.equal(t.types().at(-1), "hold");
    t.talk.set({ muted: true });
    assert.equal(t.types().at(-1), "resume", "no 8 second wait");
    t.talk.set({ muted: false });
    t.ears().onHeard("next");
    await sleep(20);
    assert.ok(t.turns.at(-1).turn.heardSeconds < 2, "not counted from before the mute");
    t.talk.close();
});

test("the first clause is voiced as soon as it is written; the rest of the sentence follows, nothing twice", () => {
    const said = [], shown = [];
    const s = firstClauseSplitter((x) => said.push(x), (p) => shown.push(p));
    for (const p of ["Sure, ", "I'll get ", "that started ", "right now. "]) s.onText(p);
    assert.deepEqual(said, [], "a clause of under twelve letters waits");
    const t = firstClauseSplitter((x) => said.push(x), () => {});
    for (const p of ["Sure thing Nikhil, ", "I will make ", "the file now."]) t.onText(p);
    assert.deepEqual(said, ["Sure thing Nikhil,"]);
    t.onSentence("Sure thing Nikhil, I will make the file now.");
    t.onSentence("It takes a moment.");
    assert.deepEqual(said, ["Sure thing Nikhil,", "I will make the file now.", "It takes a moment."]);
    const n = []; const u = firstClauseSplitter((x) => n.push(x), () => {});
    u.onText("It costs 1,000 rupees and ");
    assert.deepEqual(n, [], "a number is not a clause break");
    assert.equal(shown.join(""), "Sure, I'll get that started right now. ", "the text itself goes out unchanged");
});

test("who speaks: Claude picked in the chat speaks itself; anything else, or a model the voice turn cannot ask, has the fast voice model speak", () => {
    assert.equal(speakerFor("claude-opus-5-6"), "claude-opus-5-6");
    assert.equal(speakerFor(" claude-haiku-5-5 "), "claude-haiku-5-5");
    assert.equal(speakerFor("gpt-6.2-sol"), "gpt-6.2-sol", "on the strong list");
    assert.equal(speakerFor("gpt-6.2-sol", (id) => id.startsWith("claude-")), "", "... but a model the voice turn cannot ask falls back");
    for (const slow of ["gemini-3.8-flash", "deepseek-v4-pro", "auto", "", null, undefined, 42, "kimi-k3"]) assert.equal(speakerFor(slow), "", String(slow));
});

test("the language allowlist: the apps' languages as their base code; anything else is today's request", () => {
    assert.equal(sttLanguage("mr-IN"), "mr");
    assert.equal(sttLanguage("hi-IN"), "hi");
    assert.equal(sttLanguage("en-IN"), "en");
    assert.equal(sttLanguage("EN-gb"), "en");
    assert.equal(sttLanguage("ja-JP"), "ja");
    for (const bad of [undefined, null, "", "auto", "xx-YY", "en_IN", "<script>", "e".repeat(30), 42, { code: "en" }]) assert.equal(sttLanguage(bad), null, String(bad));
});
