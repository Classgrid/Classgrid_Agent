// The desktop app's voice to voice (services/voice-desktop.service.js, the live line's `desktop: true` in
// services/voice-live.service.js) and the "Language you speak" passed to speech to text (utils/stt-language.js).
// Stand-ins only: no network, no database, no paid call.
// Checked:
//   - a phone (no `desktop`) gets exactly today's turn: same body, no talk memory, cannot become a desktop talk later
//   - the hand-off: an event with its id, request and chat; a second one while the chat works is queued, never lost
//   - talking over the answer stops only the voice: nothing stops the chat's work, whose end is still told afterwards
//   - a note turn only for a hand-off this talk made; an approval card is told once
//   - the microphone switched off: words still being heard are dropped
//   - an app that pauses its own voice (`ownHold`): this server pauses nothing for a sound and takes no words for the
//     answer's own by its clock; the app's pause is ended by words ("interrupt", and a turn for them) or by none
//     ("resume", also when the sound never ends: after eight seconds); a short reply made of the answer's own last
//     words is the person's; a short moment the app sends while it plays on (voice:short): the voice's own last words
//     in it stop nothing, any other word is the person's, and it is heard in pieces of the usual size; one pause at a
//     time however often the app says it; it is the talk's from its start or never; each of these is one line in the log
//   - the language allowlist: only the apps' languages, as their base code; anything else is today's request
// Run: node --experimental-test-module-mocks --test tests/voice-desktop.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

mock.module("../src/config/redis.js", { defaultExport: { set: async () => "OK", multi: () => ({ get() { return this; }, del() { return this; }, exec: async () => [[null, null], [null, 0]] }) } });
const { createTalk } = await import("../src/services/voice-live.service.js");
const { desktopTools, cleanWork, noteText, desktopPromptLines, firstClauseSplitter, speakerFor, sameWork, DESKTOP_VOICE_TOOLS, DESKTOP_VOICE_TOOLS_PASS_FIRST, followThroughAsk, talkLines } = await import("../src/services/voice-desktop.service.js");
const { sttLanguage } = await import("../src/utils/stt-language.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function talkWith({ choices, answer = null, more = {} } = {}) {
    const events = [], turns = [], sound = [];
    let ears = null;
    const deps = {
        openEars: (h) => { ears = h; return { audio(chunk) { sound.push(chunk); }, close() {} }; },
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
        ...more,
    };
    const talk = createTalk({ emit: (e) => events.push(e), userId: "u1", choices, deps });
    return { talk, events, turns, sound, ears: () => ears, types: () => events.map((e) => e.type) };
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

test("the same work is never started twice: not while it runs, not after it ended (unless the person asks once more), not in a turn that only tells how it ended", async () => {
    const sent = [], past = [];
    let at = 1000, n = 0;
    const tools = (more = {}) => desktopTools({ write: (e) => sent.push(e), work: () => ({ state: "idle" }), chat: () => "c", makeId: () => `h${++n}`, past, now: () => at, ...more });
    const ask = "Open YouTube in a new tab in the controlled browser on the user's computer";
    assert.equal((await tools()({ name: "hand_to_chat", input: { request: ask } })).is_error, undefined);
    assert.equal(sent.length, 1);
    // (another turn, the same work in nearly the same words, while it has not ended)
    const twice = await tools()({ name: "hand_to_chat", input: { request: "Open YouTube in a new tab in the controlled browser on the user's computer now", again: true } });
    assert.equal(twice.is_error, true);
    assert.match(twice.content, /has not ended yet/);
    // (other work is not held back)
    assert.equal((await tools()({ name: "hand_to_chat", input: { request: "Open Gmail in the browser" } })).is_error, undefined);
    assert.equal(sent.length, 2);
    // (it ended: still not again by itself, only when the person asked once more)
    past[0].endedAt = at;
    at += 20000;
    const after = await tools()({ name: "hand_to_chat", input: { request: ask } });
    assert.equal(after.is_error, true);
    assert.match(after.content, /already done a moment ago/);
    assert.equal((await tools()({ name: "hand_to_chat", input: { request: ask, again: true } })).is_error, undefined);
    assert.equal(sent.length, 3);
    // (a turn that only tells how the work ended starts nothing)
    const told = await tools({ note: true })({ name: "hand_to_chat", input: { request: "Something else entirely" } });
    assert.equal(told.is_error, true);
    assert.equal(sent.length, 3);
    // (long after it ended it is new work again)
    past.length = 0;
    past.push({ request: ask, at: 0, endedAt: 1000 });
    at = 1000 + 4 * 60 * 1000;
    assert.equal((await tools()({ name: "hand_to_chat", input: { request: ask } })).is_error, undefined);
    assert.equal(sameWork("Open YouTube in the browser", "Open Gmail in the browser"), false);
    // (owner, 2026-12-25: a long request written out again in other words while the first still ran: the contact form
    // was sent twice. The two requests as they were handed over.)
    const form1 = `In the browser already open on the user's computer, open the Classgrid site's contact page at https://classgrid.in/contact and fill in the contact form. If the form already has leftover values from an earlier attempt (for example first name "Test"), clear them and start fresh. Use the user's real details for name and email: First name "Nikhil", Last name "Shinde", email nikhilsubsun123@gmail.com. For every other field use plain test placeholder values only (for example company "Test Company"). The "Tell us about your project so we can connect you with the right team" field should be a test message like "This is a test message." Submit the form, and then tell the user briefly what happened: whether it was submitted successfully or whether there was a captcha, extra required fields, or a failure.`;
    const form2 = `In the browser already open on the user's computer, open the Classgrid site's contact page. Fill in the contact form: First name "Nikhil", Last name "Shinde", email nikhilsubsun123@gmail.com, and for the message field (the "tell us about your project so we can connect you with the right team" field) put "test". Use sensible placeholder test values only for any other required fields. Do not use "Test User" as the name. Then submit/send the form and report briefly whether it was submitted successfully, or whether there was a captcha, extra required fields, or a failure. If any field already shows "Test User" or "test@example.com" from the earlier attempt, clear it and put the correct values.`;
    assert.equal(sameWork(form1, form2), true);
    past.length = 0;
    past.push({ request: form1, at });
    const again2 = await tools()({ name: "hand_to_chat", input: { request: form2 } });
    assert.equal(again2.is_error, true);
    assert.match(again2.content, /has not ended yet/);
    // (other long work in the same browser is still new work)
    assert.equal(sameWork(form1, "In the browser that is already open on the user's computer, go to https://classgrid.in and show the page on screen. Then open the pricing page, read every plan's price and limits, and tell the user briefly what each plan costs and what it includes."), false);
    // (the talking model is told what it already started)
    const lines = desktopPromptLines({ state: "idle" }, [{ request: ask, at: 0, endedAt: 1000 }], 31000).join("\n");
    assert.match(lines, /Never start the same work twice/);
    assert.match(lines, /Work you already started in this talk: "Open YouTube[^"]*" \(ended 30 seconds ago\)/);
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
    assert.ok(memory.some((m) => m.role === "assistant" && m.cut === true), "the cut answer is marked");
    assert.ok(!memory.some((m) => /cut off/.test(m.content)), "and the mark is never words inside the answer");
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
    assert.equal(speakerFor("claude-sonnet-5-5", (id) => id !== "claude-sonnet-5-5"), "", "a Claude model the voice turn cannot ask (turned off) falls back");
    // (only Claude speaks itself; GPT and Grok did too until 2026-12-26, and are spoken by the fast voice model now)
    for (const other of ["gpt-6.2-sol", "gpt-6-astra", "gpt-5.5", "grok-4.7", "gemini-3.8-flash", "gemini-4-hydrogen", "deepseek-v4-pro", "auto", "", null, undefined, 42, "kimi-k3", "qwen3-vl-235b", "nova-2-lite", "ergo-1.0"]) assert.equal(speakerFor(other), "", String(other));
});

test("the language allowlist: the apps' languages as their base code; anything else is today's request", () => {
    assert.equal(sttLanguage("mr-IN"), "mr");
    assert.equal(sttLanguage("hi-IN"), "hi");
    assert.equal(sttLanguage("en-IN"), "en");
    assert.equal(sttLanguage("EN-gb"), "en");
    assert.equal(sttLanguage("ja-JP"), "ja");
    for (const bad of [undefined, null, "", "auto", "xx-YY", "en_IN", "<script>", "e".repeat(30), 42, { code: "en" }]) assert.equal(sttLanguage(bad), null, String(bad));
});

// A desktop talk whose app pauses its own voice. The answer: one long sentence and 6 s of its voice.
const SAID = "The capital of Japan is Tokyo, a city of fourteen million people.";
function ownHoldTalk(more = {}, deps = {}) {
    return talkWith({
        more: deps,
        choices: { desktop: true, ownHold: true, ...more },
        answer: async ({ line }) => {
            line.write({ type: "text", delta: SAID });
            line.write({ type: "audio", index: 0, data: Buffer.alloc(24000 * 2 * 6).toString("base64"), sampleRate: 24000 });
            line.end();
        },
    });
}

test("an app that pauses its own voice: a sound pauses nothing from here, and words are never taken for the answer's own by the clock", async () => {
    const t = ownHoldTalk();
    t.ears().onHeard("what is the capital of japan");
    await sleep(20);
    // (by this server's clock the voice is playing; the app sends silence meanwhile, so whatever is heard is the person)
    t.ears().onSpeechStart();
    assert.equal(t.types().includes("hold"), false, "no pause is sent: the app pauses itself");
    t.ears().onSpeechEnd();
    t.ears().onHeard("");
    assert.equal(t.types().includes("resume"), false, "and nothing was paused, so nothing plays on");
    // The person repeats the answer's words: that is the person, and it is answered
    t.ears().onSpeechStart();
    t.ears().onHeard("the capital of japan is tokyo");
    assert.deepEqual(t.types().slice(-2), ["interrupt", "partial"]);
    await sleep(20);
    assert.equal(t.turns.length, 2);
    assert.equal(t.turns[1].turn.body.text, "the capital of japan is tokyo");
    t.talk.close();
});

test("the app paused its voice for the person: their first words drop the answer and are answered; no words, and it plays on", async () => {
    const t = ownHoldTalk();
    t.ears().onHeard("what is the capital of japan");
    await sleep(20);
    const before = t.events.length;
    t.talk.hold({ mic: 2300, far: 4100, share: 0.04, room: 30, top: 0.4 });
    assert.equal(t.events.length, before, "the app has paused already: nothing is sent back for it");
    t.ears().onSpeechStart();
    t.ears().onPartial("wait");
    assert.equal(t.types().at(-2), "interrupt", "the first word drops the paused answer");
    t.ears().onSpeechEnd();
    t.ears().onHeard("wait stop");
    await sleep(20);
    assert.equal(t.turns.length, 2);
    assert.equal(t.turns[1].turn.body.text, "wait stop", "the next turn starts from what the person said");
    assert.equal(t.types().includes("resume"), false);
    t.talk.close();

    // Only a sound: Sonic says nothing at all about it
    const quiet = ownHoldTalk();
    quiet.ears().onHeard("what is the capital of japan");
    await sleep(20);
    quiet.talk.hold({});
    await sleep(1300);
    assert.equal(quiet.types().includes("resume"), false, "it waits a moment for the words");
    await sleep(400);
    assert.equal(quiet.types().at(-1), "resume");
    assert.equal(quiet.turns.length, 1);
    // ... or Sonic heard it begin and end and no words came of it (a cough): a moment after it ended
    quiet.talk.hold({});
    quiet.ears().onSpeechStart();
    await sleep(1700);
    assert.equal(quiet.types().filter((x) => x === "resume").length, 1, "not played over a sound that is still going on");
    quiet.ears().onSpeechEnd();
    await sleep(1300);
    assert.equal(quiet.types().filter((x) => x === "resume").length, 1, "its words may still come");
    await sleep(400);
    assert.equal(quiet.types().filter((x) => x === "resume").length, 2);
    assert.equal(quiet.turns.length, 1);
    quiet.talk.close();
});

test("words so far with nobody speaking stop nothing: the live words' late guess after a turn does not drop its answer", async () => {
    let writing = null;
    const t = talkWith({
        choices: { desktop: true, ownHold: true },
        answer: ({ line }) => new Promise((done) => { writing = () => { line.write({ type: "text", delta: "Sure." }); line.end(); done(); }; }),
    });
    t.ears().onSpeechStart();
    t.ears().onSpeechEnd();
    t.ears().onHeard("god who loves all");
    await sleep(20);
    assert.equal(t.turns.length, 1);
    // (the answer is being written; the live words give one more word for the turn that is already heard)
    const before = t.types().filter((x) => x === "interrupt").length;
    t.ears().onPartial("What?");
    assert.equal(t.types().filter((x) => x === "interrupt").length, before, "nobody is speaking: nothing is stopped");
    assert.equal(t.turns[0].closed, false, "the answer is still being written");
    // The person really speaks over it: Sonic says they began, and their first word stops it
    t.ears().onSpeechStart();
    t.ears().onPartial("wait");
    assert.equal(t.types().filter((x) => x === "interrupt").length, before + 1);
    assert.equal(t.turns[0].closed, true);
    writing?.();
    t.talk.close();
});

test("a live word with nobody speaking is neither acted on nor shown: the app does not stand on \"Hearing you\" for a word nobody said", async () => {
    let words = null;
    const openLiveWords = ({ onWords }) => {
        const mine = { audio() {}, cut() {}, close() {}, alive: () => true, seconds: () => 0 };
        words = (text) => onWords(text);
        return mine;
    };
    let writing = null;
    const t = talkWith({
        choices: { desktop: true, ownHold: true },
        answer: ({ line }) => new Promise((done) => { writing = () => { line.write({ type: "text", delta: "Sure." }); line.end(); done(); }; }),
        more: { openLiveWords },
    });
    t.ears().onSpeechStart();
    t.ears().onSpeechEnd();
    t.ears().onHeard("create one artifact");
    await sleep(20);
    const count = (type) => t.types().filter((x) => x === type).length;
    const interrupts = count("interrupt"), partials = count("partial");
    // (the live words still hear for a moment after the turn, and give a word)
    words("Can I-");
    assert.equal(count("interrupt"), interrupts, "the answer is not stopped");
    assert.equal(count("partial"), partials, "and the word is not shown");
    assert.equal(t.turns[0].closed, false);
    // The person really speaks on: Sonic says so, and their words are shown and stop the answer
    t.ears().onSpeechStart();
    words("Can I ask");
    assert.equal(count("interrupt"), interrupts + 1);
    assert.equal(count("partial"), partials + 1);
    writing?.();
    t.talk.close();
});

test("the app's pause never lasts: a sound that does not end plays the voice on after eight seconds", async () => {
    const t = ownHoldTalk();
    t.ears().onHeard("what is the capital of japan");
    await sleep(20);
    // (the person was already speaking when the voice began and the app paused it)
    t.ears().onSpeechStart();
    t.talk.hold({});
    await sleep(7600);
    assert.equal(t.types().includes("resume"), false, "paused while the sound goes on");
    await sleep(600);
    assert.equal(t.types().at(-1), "resume");
    // ... and words that come after that are still the person's
    t.ears().onHeard("go on");
    assert.deepEqual(t.types().slice(-2), ["interrupt", "partial"]);
    t.talk.close();
});

test("after the app's pause every word is the person's: a short reply made of the answer's own last words stops it and is answered", async () => {
    for (const reply of ["people", "fourteen million", "a city of fourteen million people"]) {
        const t = ownHoldTalk();
        t.ears().onHeard("what is the capital of japan");
        await sleep(20);
        t.talk.hold({});
        t.ears().onSpeechStart();
        t.ears().onPartial(reply);
        assert.equal(t.types().at(-2), "interrupt", `"${reply}" (so far) drops the answer`);
        t.ears().onSpeechEnd();
        t.ears().onHeard(reply);
        await sleep(20);
        assert.equal(t.turns.length, 2, `"${reply}" is answered`);
        assert.equal(t.turns[1].turn.body.text, reply);
        assert.equal(t.types().includes("resume"), false);
        t.talk.close();
    }
});

test("a short sound under the voice, sent while the app plays on: the voice's own last words in it stop nothing, the person's short word does", async () => {
    const said = "The capital of Japan is Tokyo, a city of fourteen million people.";
    // Only the voice itself was in it
    const t = ownHoldTalk();
    t.ears().onHeard("what is the capital of japan");
    await sleep(20);
    t.talk.short({ said, share: 0.2, room: 30 });
    const before = t.events.length;
    t.ears().onSpeechStart();
    t.ears().onPartial("million people");
    t.ears().onSpeechEnd();
    t.ears().onHeard("million people");
    await sleep(20);
    assert.equal(t.events.length, before, "nothing is stopped, shown or answered");
    assert.equal(t.turns.length, 1);
    // ... and that was that moment only: the same words said afterwards are the person's
    t.ears().onSpeechStart();
    t.ears().onHeard("million people");
    await sleep(20);
    assert.equal(t.turns.length, 2);
    t.talk.close();

    // The person's short word: it stops the answer from its first hearing and is answered
    const s = ownHoldTalk();
    s.ears().onHeard("what is the capital of japan");
    await sleep(20);
    s.talk.short({ said });
    s.ears().onSpeechStart();
    s.ears().onPartial("stop");
    assert.equal(s.types().at(-2), "interrupt", "the first hearing of it drops the answer");
    s.ears().onSpeechEnd();
    s.ears().onHeard("stop");
    await sleep(20);
    assert.equal(s.turns.length, 2);
    assert.equal(s.turns[1].turn.body.text, "stop");
    s.talk.close();

    // The voice's own words in it, heard to the end only a long while later: still that moment, still nothing
    const late = ownHoldTalk();
    late.ears().onHeard("what is the capital of japan");
    await sleep(20);
    late.talk.short({ said });
    late.ears().onSpeechStart();
    late.ears().onPartial("fourteen million");
    late.ears().onSpeechEnd();
    await sleep(2700);
    const lateBefore = late.events.length;
    late.ears().onHeard("fourteen million");
    await sleep(20);
    assert.equal(late.events.length, lateBefore);
    assert.equal(late.turns.length, 1);
    late.talk.close();

    // No words at all came of it: nothing happens (the voice is playing). Then the person speaks (sound at the
    // level of speech follows that moment): what they say is theirs, also a word that the voice had just said
    const speech = () => { const b = Buffer.alloc(3200); for (let at = 0; at < b.length; at += 2) b.writeInt16LE(at % 4 ? 2000 : -2000, at); return b.toString("base64"); };
    const silence = Buffer.alloc(3200).toString("base64");
    const moment = Buffer.alloc(3200 * 7, 3).toString("base64"); // (the kept moment, as one piece: it is not "what follows")
    const q = ownHoldTalk();
    q.ears().onHeard("what is the capital of japan");
    await sleep(20);
    q.talk.short({ said });
    q.talk.audio(moment);
    const quiet = q.events.length;
    for (let i = 0; i < 12; i++) q.talk.audio(silence);
    await sleep(1200);
    assert.equal(q.events.length, quiet);
    for (let i = 0; i < 4; i++) q.talk.audio(speech());
    q.ears().onSpeechStart();
    q.ears().onHeard("people");
    assert.deepEqual(q.types().slice(-2), ["interrupt", "partial"], "the person spoke after that moment");
    await sleep(20);
    assert.equal(q.turns.length, 2);
    assert.equal(q.turns[1].turn.body.text, "people");
    q.talk.close();

    // ... and the same when their reply is heard as one with that moment (Sonic waits 1.75 s before it ends one)
    const q2 = ownHoldTalk();
    q2.ears().onHeard("what is the capital of japan");
    await sleep(20);
    q2.talk.short({ said });
    q2.talk.audio(moment);
    q2.ears().onSpeechStart();
    q2.ears().onPartial("million");
    assert.equal(q2.turns.length, 1);
    for (let i = 0; i < 4; i++) q2.talk.audio(speech());
    q2.ears().onHeard("million people");
    await sleep(20);
    assert.equal(q2.turns.length, 2, "speech followed the moment: these words are the person's");
    q2.talk.close();

    // The voice itself twice in a row (a second short moment while the first is still being heard): still nothing;
    // and its words stop nothing either when the live words have them before Sonic says anything began
    const two = ownHoldTalk();
    two.ears().onHeard("what is the capital of japan");
    await sleep(20);
    two.talk.short({ said });
    two.talk.audio(moment);
    const twoBefore = two.events.length;
    two.ears().onPartial("a city of");
    two.ears().onSpeechStart();
    await sleep(350);
    two.talk.short({ said });
    two.talk.audio(moment);
    for (let i = 0; i < 6; i++) two.talk.audio(silence);
    two.ears().onPartial("million people");
    two.ears().onSpeechEnd();
    two.ears().onHeard("million people");
    await sleep(20);
    assert.equal(two.events.length, twoBefore);
    assert.equal(two.turns.length, 1);
    two.talk.close();

    // Sonic says it began only a second later (a busy moment): it is still that moment
    const slow = ownHoldTalk();
    slow.ears().onHeard("what is the capital of japan");
    await sleep(20);
    slow.talk.short({ said, room: 40 });
    slow.talk.audio(moment);
    await sleep(1000);
    slow.ears().onSpeechStart();
    slow.ears().onHeard("fourteen million people");
    await sleep(20);
    assert.equal(slow.turns.length, 1);
    slow.talk.close();

    // The person goes on right after the short sound and the app pauses for them: that pause counts (it is answered
    // with "resume" when no words come), and every word is theirs
    const h = ownHoldTalk();
    h.ears().onHeard("what is the capital of japan");
    await sleep(20);
    h.talk.short({ said });
    await sleep(100);
    h.talk.hold({});
    await sleep(1700);
    assert.equal(h.types().at(-1), "resume", "a pause right after a short sound is not lost");
    await sleep(320);
    h.talk.short({ said });
    h.talk.hold({});
    h.ears().onSpeechStart();
    h.ears().onHeard("people");
    await sleep(20);
    assert.equal(h.turns.length, 2);
    h.talk.close();

    // A talk that does not pause its own voice knows nothing of it: the same words are answered there
    const old = talkWith({ choices: { desktop: true }, answer: async ({ line }) => { line.write({ type: "text", delta: SAID }); line.end(); } });
    old.ears().onHeard("hello");
    await sleep(20);
    old.talk.short({ said });
    old.ears().onSpeechStart();
    old.ears().onHeard("million people");
    await sleep(20);
    assert.equal(old.turns.length, 2);
    old.talk.close();
});

test("the moment an app kept reaches the live words whole, however long Sonic takes to say the person began", async () => {
    const opened = [];
    const openLiveWords = () => {
        const mine = { got: [] };
        opened.push(mine);
        return { audio: (c) => mine.got.push(c), cut() {}, close() {}, alive: () => true, seconds: () => 0 };
    };
    for (const how of ["short", "hold"]) {
        opened.length = 0;
        const t = ownHoldTalk({}, { openLiveWords });
        t.ears().onHeard("what is the capital of japan");
        await sleep(20);
        // (silence in place of the voice, then the moment: 0.9 s as one piece, then half a second more before Sonic speaks)
        for (let i = 0; i < 10; i++) t.talk.audio(Buffer.alloc(3200, 0).toString("base64"));
        if (how === "short") t.talk.short({ said: SAID }); else t.talk.hold({});
        t.talk.audio(Buffer.alloc(28800, 7).toString("base64"));
        for (let i = 0; i < 5; i++) t.talk.audio(Buffer.alloc(3200, 9).toString("base64"));
        t.ears().onSpeechStart();
        const got = Buffer.concat(opened.at(-1).got);
        assert.equal(got.length, 28800 + 16000, `${how}: all of the moment and what followed, none of the silence before it`);
        assert.equal(got[0], 7);
        t.talk.close();
    }
});

test("the moment an app kept is sent as one piece and heard in pieces of the usual size; a talk without it hears every piece as it came", async () => {
    const t = ownHoldTalk();
    const big = Buffer.alloc(3200 * 4 + 640, 1).toString("base64");
    t.talk.audio(big);
    assert.deepEqual(t.sound.map((c) => c.length), [3200, 3200, 3200, 3200, 640]);
    t.talk.audio(Buffer.alloc(3200).toString("base64"));
    assert.equal(typeof t.sound.at(-1), "string", "a usual piece goes on as it came");
    t.talk.close();
    const old = talkWith({ choices: { desktop: true } });
    old.talk.audio(big);
    assert.deepEqual(old.sound, [big]);
    old.talk.close();
});

test("pausing its own voice is the talk's from its start or never; the microphone off: the voice plays on at once; one pause at a time", async () => {
    // A desktop talk that did not ask for it: voice:hold does nothing, voice:set cannot switch it on, and a sound is
    // paused from here as before
    const t = talkWith({
        choices: { desktop: true },
        answer: async ({ line }) => { line.write({ type: "text", delta: SAID }); line.write({ type: "audio", index: 0, data: Buffer.alloc(24000 * 2 * 6).toString("base64"), sampleRate: 24000 }); line.end(); },
    });
    t.ears().onHeard("what is the capital of japan");
    await sleep(20);
    const before = t.events.length;
    t.talk.hold({});
    t.talk.gate({ share: 0.1, room: 30, top: 0.2 });
    t.talk.set({ ownHold: true });
    assert.equal(t.events.length, before);
    t.ears().onSpeechStart();
    assert.equal(t.types().at(-1), "hold");
    t.talk.close();

    const off = ownHoldTalk();
    off.ears().onHeard("what is the capital of japan");
    await sleep(20);
    off.talk.hold({});
    off.talk.set({ muted: true });
    assert.equal(off.types().at(-1), "resume");
    await sleep(320);
    off.talk.hold({}); // (a pause that crossed the switch on its way)
    assert.deepEqual(off.types().slice(-2), ["resume", "resume"]);
    // An app that says it again and again is answered once
    const sent = off.events.length;
    for (let i = 0; i < 50; i++) off.talk.hold({ mic: i });
    assert.equal(off.events.length, sent);
    off.talk.close();
});

test("the log: one line each for speech start, what was heard, an echo rejected, hold, resume and interrupt, with the talk's state", async () => {
    const lines = [];
    const real = console.log;
    console.log = (...a) => { lines.push(a.join(" ")); };
    try {
        const t = ownHoldTalk();
        t.ears().onHeard("what is the capital of japan");
        await sleep(20);
        t.talk.hold({ mic: 2300.4, far: 4100, share: 0.04, room: 30, top: 0.4 });
        for (let i = 0; i < 50; i++) t.talk.hold({ mic: "x".repeat(5000), far: NaN }); // (one pause, one line)
        t.ears().onSpeechStart();
        t.ears().onHeard("");
        t.talk.gate({ share: 0.04, room: 30, top: 0.4 });
        await sleep(320);
        t.talk.short({ said: SAID, share: 0.2, room: 30 });
        t.ears().onSpeechStart();
        t.ears().onHeard("million people");
        await sleep(320);
        t.talk.hold({});
        t.ears().onSpeechStart();
        t.ears().onPartial("wait");
        t.ears().onHeard("wait stop");
        await sleep(20);
        t.talk.barge();
        t.talk.close();
        // ... and a talk that is paused from here
        const p = talkWith({ choices: { desktop: true }, answer: async ({ line }) => { line.write({ type: "text", delta: SAID }); line.write({ type: "audio", index: 0, data: Buffer.alloc(24000 * 2 * 6).toString("base64"), sampleRate: 24000 }); line.end(); } });
        p.ears().onHeard("hello");
        await sleep(20);
        p.ears().onSpeechStart();
        p.ears().onHeard("the capital of japan is tokyo");
        p.ears().onSpeechStart();
        p.ears().onHeard("");
        p.talk.close();
    } finally {
        console.log = real;
    }
    const mine = lines.filter((l) => l.startsWith("[voice live] u1: "));
    const has = (re) => assert.ok(mine.some((l) => re.test(l)), `${re} in\n${mine.join("\n")}`);
    has(/speech start \| turn 1, not writing, paused by the app, sound \d\.\d s left by the clock, the app pauses itself$/);
    has(/heard "what is the capital of japan" \|/);
    has(/hold by the app \(microphone 2300\.4, voice 4100, share 0\.04, room 30\) \|/);
    assert.equal(mine.filter((l) => /hold by the app/.test(l)).length, 2, "a pause said fifty times over is one line");
    assert.ok(mine.every((l) => l.length < 400), "nothing an app sends makes a long line");
    has(/a short sound under the voice: the app played on and sends it to be heard \(share 0\.2, room 30\) \|/);
    has(/echo rejected \(heard\) "million people" \| turn 1, not writing, not paused, sound \d\.\d s left by the clock, the app pauses itself$/);
    has(/the app's gate after the voice: share 0\.04, room 30, the microphone came to 0\.4 of the line \|/);
    has(/interrupt sent \(words so far\) "wait" \|/);
    has(/interrupt sent \(heard\) \|/);
    has(/stopped by hand \|/);
    has(/hold sent \| turn 1, not writing, not paused, sound \d\.\d s left by the clock$/);
    has(/echo rejected \(heard\) "the capital of japan is tokyo" \|/);
    has(/resume sent \(it was the answer's own voice\) \|/);
    has(/heard no words \|/);
    has(/resume sent \(no words came\) \|/);
});

test("a message sent from the chat box during a desktop talk: its answer's end is told once, and only after the app said one was sent", async () => {
    const t = talkWith({ choices: { desktop: true, sessionId: "chat-1", language: "en-IN" } });
    assert.equal(t.talk.note("done", "Read the PDF.", true), false, "no note before the app said a message was sent");
    t.talk.typed();
    assert.equal(t.talk.note("approval", "", true), false, "an approval card is not told for it");
    assert.equal(t.talk.note("done", "Read the PDF: a one-page revision sheet.", true), true);
    await sleep(20);
    const noteTurn = t.turns.find((x) => x.turn.note);
    assert.ok(noteTurn, "a note turn ran");
    assert.match(noteTurn.turn.body.text, /^\[Update from the work, not said by the user: the answer to a message the user sent from the chat box during this talk .* has finished and is written in the chat\. What was written: Read the PDF/);
    assert.doesNotMatch(noteTurn.turn.body.text, /the work you started/);
    assert.equal(t.talk.note("done", "again", true), false, "one end per message");
    for (let i = 0; i < 9; i++) t.talk.typed();
    let told = 0;
    for (let i = 0; i < 9; i++) if (t.talk.note("stopped", "", true)) told += 1;
    assert.equal(told, 3, "never more than a few waiting");
    t.talk.close();
    const phone = talkWith({ choices: { language: "en-IN" } });
    phone.talk.typed();
    assert.equal(phone.talk.note("done", "x", true), false, "a phone's talk takes none");
    phone.talk.close();
});

test("chat-box messages and their ends sent in turn, again and again: only a few are said in a minute", async () => {
    const t = talkWith({ choices: { desktop: true, sessionId: "chat-1", language: "en-IN" } });
    let told = 0;
    for (let i = 0; i < 40; i++) {
        t.talk.typed();
        if (t.talk.note("done", `answer ${i}`, true)) told += 1;
        if (i % 4 === 3) await sleep(15);
    }
    assert.ok(told >= 1 && told <= 6, `told ${told}`);
    t.talk.close();
});

test("a turn that only tells how work ended can stop no work", async () => {
    const sent = [];
    const run = desktopTools({ write: (e) => sent.push(e), work: () => ({ state: "running" }), chat: () => "c", note: true });
    const out = await run({ name: "stop_chat_work", input: {} });
    assert.equal(out.is_error, true);
    assert.equal(sent.length, 0);
});

// Owner, 2026-12-26: "For DeepSeek he will first pass and then he will say." and "You need to force DeepSeek to pass
// the work."
test("the fast voice model hands the work over before it says so; a Claude model that speaks itself keeps its order", () => {
    const first = desktopPromptLines({ state: "idle" }, [], Date.now(), { passFirst: true }).join("\n");
    assert.match(first, /call hand_to_chat at once with the full request, before any words/);
    assert.match(first, /Never say that you will open, make, check, find, look up or do something/);
    assert.match(first, /or that you have done it/);
    assert.doesNotMatch(first, /say one short sentence first/);
    const usual = desktopPromptLines({ state: "idle" }).join("\n");
    assert.match(usual, /say one short sentence first in the first person/);
    assert.doesNotMatch(usual, /before any words/);
    // (every other line is the same for both)
    assert.deepEqual(desktopPromptLines({ state: "idle" }, [], 1, { passFirst: true }).filter((_, i) => i !== 1), desktopPromptLines({ state: "idle" }, [], 1).filter((_, i) => i !== 1));

    const hand = (tools) => tools.find((t) => t.name === "hand_to_chat");
    assert.match(hand(DESKTOP_VOICE_TOOLS_PASS_FIRST).description, /Call this tool at once, before you say anything/);
    assert.match(hand(DESKTOP_VOICE_TOOLS).description, /First say one short sentence/);
    assert.deepEqual(hand(DESKTOP_VOICE_TOOLS_PASS_FIRST).input_schema, hand(DESKTOP_VOICE_TOOLS).input_schema);
    assert.deepEqual(DESKTOP_VOICE_TOOLS_PASS_FIRST.map((t) => t.name), DESKTOP_VOICE_TOOLS.map((t) => t.name));
});

test("handed over first: the tool's answer tells the model to say its sentence now", async () => {
    const sent = [];
    const first = desktopTools({ write: (e) => sent.push(e), work: () => ({ state: "idle" }), makeId: () => "p1", passFirst: true });
    const started = await first({ name: "hand_to_chat", input: { request: "Open the page" } });
    assert.match(started.content, /Now tell the user in one short sentence/);
    assert.deepEqual(sent.map((e) => [e.type, e.request]), [["handoff", "Open the page"]]);
    const joins = desktopTools({ write: () => {}, work: () => ({ state: "running" }), passFirst: true });
    assert.match((await joins({ name: "hand_to_chat", input: { request: "Also add a footer", same_task: true } })).content, /Tell the user so in one short sentence/);
    // (the usual order is as it was)
    const usual = desktopTools({ write: () => {}, work: () => ({ state: "idle" }) });
    assert.match((await usual({ name: "hand_to_chat", input: { request: "Open the page" } })).content, /You already told the user, so say nothing more/);
});

test("the follow-through check: a small request of its own, with two tools and the talk's last lines", () => {
    const recent = [
        { role: "user", content: "open the college website" }, { role: "assistant", content: "Okay, I'll open the college website now." },
        { role: "user", content: "open the computer department page" }, { role: "assistant", content: "I'll open the department page from there." },
    ];
    const check = followThroughAsk({ work: { state: "done", result: "The site is open." }, past: [{ request: "Open the college website", at: 0, endedAt: 1000 }], recent, at: 5000 });
    assert.deepEqual(check.tools.map((t) => t.name), ["hand_to_chat", "nothing_to_start"]);
    assert.deepEqual(Object.keys(check.tools[0].input_schema.properties), ["request", "same_task"], "the same work is never asked for again by the check");
    assert.match(check.system, /starts only when hand_to_chat is called/);
    assert.match(check.system, /It does not matter what the assistant answered/);
    assert.match(check.system, /the same work is never started twice/);
    assert.match(check.system, /The last work has finished; what was written: The site is open\./);
    assert.match(check.system, /Work you already started in this talk: "Open the college website" \(ended 4 seconds ago\)/);
    assert.equal(check.messages.length, 1);
    assert.equal(check.messages[0].role, "user");
    assert.match(check.messages[0].content, /User: open the computer department page\nAssistant: I'll open the department page from there\./);
    assert.ok(check.system.length < 3000, "a small request");
    // (only the last lines of a long talk)
    const long = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `line ${i}` }));
    const lines = followThroughAsk({ recent: long }).messages[0].content;
    assert.match(lines, /line 39/);
    assert.doesNotMatch(lines, /line 31\b/);
});

test("the talk as plain lines: what was said, without tool calls and their answers", () => {
    assert.deepEqual(talkLines([
        { role: "user", content: "open the page" },
        { role: "assistant", content: [{ type: "text", text: "Okay." }, { type: "tool_use", id: "t1", name: "hand_to_chat", input: { request: "Open the page" } }] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "Started." }] },
        { role: "assistant", content: [{ type: "text", text: "I'm on it." }] },
        { role: "system", content: "a note" },
        null,
    ]), [{ role: "user", content: "open the page" }, { role: "assistant", content: "Okay." }, { role: "assistant", content: "I'm on it." }]);
});
