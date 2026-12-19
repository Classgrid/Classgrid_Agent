// The live voice's ears (services/sonic-ears.service.js): what Amazon's Sonic says about the microphone's sound, read
// into "began to speak", "stopped" and the words. The event orders here are the real model's, written down on
// 2026-12-19 (one long sentence, and two sentences with a pause between them). No network: Sonic is a stand-in.
// Run: node --test tests/sonic-ears.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { sonicEventReader, sonicHears, sonicUsd, sonicReady, openEars } from "../src/services/sonic-ears.service.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const userText = (text) => [
    { contentStart: { role: "USER", type: "TEXT", additionalModelFields: "{\"generationStage\":\"FINAL\"}" } },
    { textOutput: { content: text } },
    { contentEnd: { type: "TEXT", stopReason: "PARTIAL_TURN" } },
];
const okAnswer = () => [
    { contentStart: { role: "ASSISTANT", type: "TEXT", additionalModelFields: "{\"generationStage\":\"SPECULATIVE\"}" } },
    { textOutput: { content: "ok" } },
    { contentEnd: { type: "TEXT", stopReason: "PARTIAL_TURN" } },
    { contentStart: { role: "ASSISTANT", type: "AUDIO" } },
    { audioOutput: { content: "AAAA" } },
    { contentEnd: { type: "AUDIO", stopReason: "END_TURN" } },
];

function reading() {
    const seen = [];
    const read = sonicEventReader({
        onSpeechStart: () => seen.push("start"),
        onSpeechEnd: () => seen.push("end"),
        onHeard: (w) => seen.push(`heard: ${w}`),
        onPartial: (w) => seen.push(`so far: ${w}`),
        onUsage: (t) => seen.push(`used: ${t.speechIn}/${t.speechOut}/${t.textIn}/${t.textOut}`),
    });
    return { seen, feed: (events) => events.forEach(read) };
}

test("a short sentence: the words are handed over once, after the person stopped", async () => {
    const { seen, feed } = reading();
    feed([{ userSpeechStart: {} }, { completionStart: {} }, ...userText("how does the internet work"), { userSpeechEnd: {} }]);
    // (the words are shown at once, and no turn starts before the last part had its moment to arrive)
    assert.deepEqual(seen, ["start", "so far: how does the internet work", "end"]);
    await sleep(120);
    assert.deepEqual(seen, ["start", "so far: how does the internet work", "end", "heard: how does the internet work"]);
    feed(okAnswer());
    await sleep(200);
    assert.equal(seen.filter((s) => s.startsWith("heard")).length, 1, "Sonic's own \"ok\" is never taken for the person's words");
});

test("the end of speech arrives before the words: they are waited for", async () => {
    const { seen, feed } = reading();
    feed([{ userSpeechStart: {} }, { userSpeechEnd: {} }]);
    await sleep(20);
    feed(userText("explain it step by step"));
    await sleep(120);
    assert.deepEqual(seen, ["start", "end", "heard: explain it step by step"]);
});

test("a long sentence comes in parts while the person is still speaking: one turn, the parts joined", async () => {
    const { seen, feed } = reading();
    feed([{ userSpeechStart: {} }, ...userText("i want to plan a trip to goa next month with four friends")]);
    await sleep(250);
    assert.deepEqual(seen, ["start", "so far: i want to plan a trip to goa next month with four friends"], "a part that arrives in the middle of the sentence starts no turn: it is only shown");
    feed(userText("and we have about twenty thousand rupees each so tell me where we should"));
    feed([{ userSpeechEnd: {} }, ...userText("stay and what we should do there")]);
    await sleep(120);
    assert.deepEqual(seen.slice(2), ["so far: i want to plan a trip to goa next month with four friends and we have about twenty thousand rupees each so tell me where we should", "end", "heard: i want to plan a trip to goa next month with four friends and we have about twenty thousand rupees each so tell me where we should stay and what we should do there"]);
});

test("the person speaks on after a short pause: the wait for words is dropped and nothing is lost", async () => {
    const { seen, feed } = reading();
    feed([{ userSpeechStart: {} }, { userSpeechEnd: {} }, { userSpeechStart: {} }]);
    await sleep(250);
    assert.deepEqual(seen, ["start", "end", "start"]);
    feed([...userText("one two"), { userSpeechEnd: {} }]);
    await sleep(120);
    assert.equal(seen.at(-1), "heard: one two");
});

test("Sonic starts its own answer: whatever words are there are handed over at once", () => {
    const { seen, feed } = reading();
    feed([{ userSpeechStart: {} }, ...userText("hello there"), ...okAnswer()]);
    assert.deepEqual(seen, ["start", "so far: hello there", "heard: hello there"]);
});

test("a sound with no words in it gives no turn", async () => {
    const { seen, feed } = reading();
    feed([{ userSpeechStart: {} }, { userSpeechEnd: {} }]);
    await sleep(250);
    assert.deepEqual(seen, ["start", "end"]);
});

test("usage: Sonic reports totals, only what is new is counted", () => {
    const { seen, feed } = reading();
    const total = (si, so, ti, to) => ({ usageEvent: { details: { total: { input: { speechTokens: si, textTokens: ti }, output: { speechTokens: so, textTokens: to } } } } });
    feed([total(100, 0, 371, 0), total(211, 21, 371, 18), total(211, 21, 371, 18)]);
    assert.deepEqual(seen, ["used: 100/0/371/0", "used: 111/21/0/18"]);
});

test("the languages Sonic hears, and its price", () => {
    for (const code of ["en-IN", "en-US", "en-GB", "hi-IN", "fr-FR", "de-DE", "es-ES", "", undefined]) assert.equal(sonicHears(code), true, String(code));
    for (const code of ["mr-IN", "gu-IN", "ta-IN", "te-IN", "kn-IN", "bn-IN", "ja-JP"]) assert.equal(sonicHears(code), false, code);
    // (the silent listener's turn measured that day: 211 speech in, 371 text in, 21 speech out, 18 text out)
    const usd = sonicUsd({ speechIn: 211, textIn: 371, speechOut: 21, textOut: 18 });
    assert.ok(usd > 0.0009 && usd < 0.0012, String(usd));
    assert.equal(sonicUsd({}), 0);
});

// A stand-in for the connection to Amazon: what the ears send is kept, what "Sonic" says is pushed by the test
function fakeSonic() {
    const streams = [];
    const connect = async (body) => {
        const sent = [];
        const out = [];
        let wake = null, over = false;
        const stream = {
            sent,
            say(event) { out.push({ chunk: { bytes: Buffer.from(JSON.stringify({ event })) } }); wake?.(); },
            fail(message) { out.push({ modelStreamErrorException: { message } }); wake?.(); },
            closed: false,
        };
        streams.push(stream);
        (async () => { for await (const part of body) sent.push(JSON.parse(Buffer.from(part.chunk.bytes).toString("utf8")).event); stream.closed = true; over = true; wake?.(); })();
        return { async *[Symbol.asyncIterator]() { for (;;) { while (out.length) yield out.shift(); if (over) return; await new Promise((r) => { wake = r; }); wake = null; } } };
    };
    return { streams, connect };
}

test("the ears: Sonic is opened as a silent listener, the sound goes to it, its words come back", async () => {
    const sonic = fakeSonic();
    const heard = [];
    const ears = openEars({ connect: sonic.connect, onHeard: (w) => heard.push(w) });
    ears.audio(Buffer.alloc(3200, 1));
    ears.audio(Buffer.alloc(3200, 2).toString("base64"));
    await sleep(30);
    const [stream] = sonic.streams;
    const kinds = stream.sent.map((e) => Object.keys(e)[0]);
    assert.deepEqual(kinds.slice(0, 6), ["sessionStart", "promptStart", "contentStart", "textInput", "contentEnd", "contentStart"]);
    assert.ok(stream.sent[1].promptStart.audioOutputConfiguration, "Sonic refuses a prompt without its sound output");
    assert.match(stream.sent[3].textInput.content, /silent listener/);
    assert.equal(stream.sent[5].contentStart.audioInputConfiguration.sampleRateHertz, 16000);
    const audio = stream.sent.filter((e) => e.audioInput);
    assert.equal(audio[0].audioInput.content, Buffer.alloc(3200, 1).toString("base64"));
    assert.equal(audio[1].audioInput.content, Buffer.alloc(3200, 2).toString("base64"));
    [{ userSpeechStart: {} }, ...userText("what time is it"), { userSpeechEnd: {} }].forEach(stream.say);
    await sleep(200);
    assert.deepEqual(heard, ["what time is it"]);
    ears.close();
    await sleep(30);
    assert.deepEqual(stream.sent.slice(-3).map((e) => Object.keys(e)[0]), ["contentEnd", "promptEnd", "sessionEnd"]);
    assert.equal(stream.closed, true);
});

test("the phone stops sending (its microphone is closed): Sonic gets silence, so it can still end the turn", async () => {
    const sonic = fakeSonic();
    const ears = openEars({ connect: sonic.connect });
    await sleep(600);
    const quiet = sonic.streams[0].sent.filter((e) => e.audioInput);
    assert.ok(quiet.length >= 2, `silence was sent (${quiet.length} pieces)`);
    assert.equal(Buffer.from(quiet[0].audioInput.content, "base64").every((b) => b === 0), true);
    ears.close();
});

test("Sonic drops the stream in the middle of a talk: a new one is opened; when it keeps failing the talk is told once", async () => {
    const sonic = fakeSonic();
    const errors = [], heard = [];
    const ears = openEars({ connect: sonic.connect, onHeard: (w) => heard.push(w), onError: (e) => errors.push(e.message) });
    await sleep(20);
    sonic.streams[0].fail("stream broke");
    await sleep(40);
    assert.equal(sonic.streams.length, 2, "a second stream was opened");
    [{ userSpeechStart: {} }, ...userText("still there"), { userSpeechEnd: {} }].forEach(sonic.streams[1].say);
    await sleep(200);
    assert.deepEqual(heard, ["still there"]);
    sonic.streams[1].fail("again");
    await sleep(40);
    sonic.streams[2].fail("and again");
    await sleep(40);
    assert.equal(sonic.streams.length, 3, "no more than two new streams a minute");
    assert.deepEqual(errors, ["and again"]);
    ears.audio(Buffer.alloc(3200)); // (nothing happens: the ears are closed)
});

test("Amazon refuses the sign-in (no permission for Sonic): the talk is told at once, nothing is tried again, and the live line is not offered for a while", async () => {
    let asked = 0;
    const errors = [];
    const connect = async () => { asked += 1; const e = new Error("User is not authorized to perform: bedrock:InvokeModelWithBidirectionalStream"); e.name = "AccessDeniedException"; e.$metadata = { httpStatusCode: 403 }; throw e; };
    const ears = openEars({ connect, onError: (e) => errors.push(e.name) });
    await sleep(60);
    assert.equal(asked, 1, "not asked again");
    assert.deepEqual(errors, ["AccessDeniedException"]);
    assert.equal(await sonicReady(), false, "the live line is not offered while Amazon refuses");
    ears.close();
});

test("a stream lives about 8 minutes: after 6 a new one takes over in a quiet moment, and the old one is closed properly", async (t) => {
    t.mock.timers.enable({ apis: ["Date"] });
    const sonic = fakeSonic();
    const heard = [];
    const ears = openEars({ connect: sonic.connect, onHeard: (w) => heard.push(w) });
    ears.audio(Buffer.alloc(3200, 1));
    await new Promise((r) => setImmediate(r));
    t.mock.timers.tick(5 * 60 * 1000);
    ears.audio(Buffer.alloc(3200, 2));
    assert.equal(sonic.streams.length, 1, "not yet");
    // (the person is in the middle of a sentence at 6 minutes: the stream is kept until they stop, or 7 and a quarter)
    await new Promise((r) => setImmediate(r));
    sonic.streams[0].say({ userSpeechStart: {} });
    await new Promise((r) => setImmediate(r));
    t.mock.timers.tick(70 * 1000);
    ears.audio(Buffer.alloc(3200, 3));
    assert.equal(sonic.streams.length, 1, "kept while the person speaks");
    sonic.streams[0].say({ userSpeechEnd: {} });
    await new Promise((r) => setImmediate(r));
    ears.audio(Buffer.alloc(3200, 4));
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.equal(sonic.streams.length, 2, "a new stream once they stopped");
    const last = (s) => s.sent.filter((e) => e.audioInput).at(-1)?.audioInput.content;
    assert.equal(last(sonic.streams[1]), Buffer.alloc(3200, 4).toString("base64"), "the sound goes to the new stream");
    assert.deepEqual(sonic.streams[0].sent.slice(-3).map((e) => Object.keys(e)[0]), ["contentEnd", "promptEnd", "sessionEnd"]);
    ears.close();
});
