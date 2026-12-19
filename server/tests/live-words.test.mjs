// The words while they are said (services/live-words.service.js): ElevenLabs' live hearing, with a stand-in for its
// connection here (no network, no paid call).
// Checked:
//   - the sound goes out as ElevenLabs asks, with the picked language, and the words so far come back
//   - sound given while the connection is being made is sent the moment it is open (three seconds of it at most)
//   - a cut ends what was being said: words of it that still arrive are not shown; nothing given means nothing to
//     cut; a cut always carries enough sound for ElevenLabs to take it
//   - a hum alone and a sound tag are not words
//   - a key or model that is refused: the next one; none left: "failed"; ended by ElevenLabs later: "closed"
//   - a little quiet keeps it open
// Run: node --experimental-test-module-mocks --test tests/live-words.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

let keys = ["key-1", "key-2"];
mock.module("../src/services/elevenlabs.service.js", { namedExports: { elevenLabsKeys: () => keys } });
const { openLiveWords, liveWordsLanguage, liveWordsEnabled } = await import("../src/services/live-words.service.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// ElevenLabs' side of one connection
function line() {
    const sockets = [];
    const connect = (url, headers) => {
        const s = new EventEmitter();
        Object.assign(s, { url, headers, sent: [], closed: false, send: (raw) => s.sent.push(JSON.parse(raw)), close: () => { s.closed = true; }, terminate: () => { s.closed = true; } });
        s.says = (message) => s.emit("message", Buffer.from(JSON.stringify(message)));
        sockets.push(s);
        return s;
    };
    return { sockets, connect };
}
const bytesOf = (message) => Buffer.from(message.audio_base_64, "base64").length;

test("the picked language, as ElevenLabs names it", () => {
    assert.equal(liveWordsLanguage("hi-IN"), "hi");
    assert.equal(liveWordsLanguage("en_US"), "en");
    assert.equal(liveWordsLanguage("mr"), "mr");
    assert.equal(liveWordsLanguage("auto"), "");
    assert.equal(liveWordsLanguage(""), "");
    assert.equal(liveWordsEnabled(), true);
});

test("the sound goes out as it comes and the words so far come back", async () => {
    const { sockets, connect } = line();
    const got = [];
    const words = openLiveWords({ language: "hi-IN", onWords: (t) => got.push(t), connect });
    const s = sockets[0];
    assert.match(s.url, /^wss:\/\/api\.elevenlabs\.io\/v1\/speech-to-text\/realtime\?model_id=scribe_v3_live&audio_format=pcm_16000&commit_strategy=manual&language_code=hi$/);
    assert.equal(s.headers["xi-api-key"], "key-1");
    // Sound that comes before the connection is open waits, and goes out the moment it is
    words.audio(Buffer.alloc(3200, 1));
    words.audio(Buffer.alloc(3200, 2).toString("base64"));
    assert.equal(s.sent.length, 0);
    s.says({ message_type: "session_started", config: {} });
    assert.deepEqual(s.sent.map((m) => [m.message_type, bytesOf(m), m.commit, m.sample_rate]), [["input_audio_chunk", 3200, false, 16000], ["input_audio_chunk", 3200, false, 16000]]);
    words.audio(Buffer.alloc(3200));
    assert.equal(s.sent.length, 3);
    s.says({ message_type: "partial_transcript", text: "मुझे" });
    s.says({ message_type: "partial_transcript", text: "मुझे अगले  महीने" });
    assert.equal(got.length, 2);
    assert.equal(got[0], "मुझे");
    assert.equal(words.seconds(), 9600 / 32000);
    assert.equal(words.alive(), true);
    words.close();
    assert.equal(s.closed, true);
    assert.equal(words.alive(), false);
});

test("sound that waits for the connection: three seconds of it at most, the newest", () => {
    const { sockets, connect } = line();
    const words = openLiveWords({ onWords: () => {}, connect });
    for (let n = 0; n < 50; n++) words.audio(Buffer.alloc(3200, n)); // five seconds
    sockets[0].says({ message_type: "session_started" });
    const sent = sockets[0].sent;
    assert.ok(sent.length <= 31 && sent.length >= 29, `about three seconds (${sent.length} pieces)`);
    assert.equal(Buffer.from(sent.at(-1).audio_base_64, "base64")[0], 49, "the newest sound is kept");
    assert.doesNotMatch(sockets[0].url, /language_code/, "no language picked: ElevenLabs finds it");
    words.close();
});

test("a cut ends what was being said: its late words are not shown, the next words are", async () => {
    const { sockets, connect } = line();
    const got = [];
    const words = openLiveWords({ language: "en-IN", onWords: (t) => got.push(t), connect });
    const s = sockets[0];
    s.says({ message_type: "session_started" });
    // Nothing was given yet: there is nothing to cut (a commit with no sound closes the hearing at ElevenLabs)
    words.cut();
    assert.equal(s.sent.length, 0);
    words.audio(Buffer.alloc(3200));
    s.says({ message_type: "partial_transcript", text: "how does" });
    words.cut();
    const commit = s.sent.at(-1);
    assert.equal(commit.commit, true);
    assert.ok(bytesOf(commit) >= 16000 * 2 * 0.3, "the cut carries at least 0.3 s of sound, so ElevenLabs takes it");
    // ... and a second one right after it does nothing
    words.cut();
    assert.equal(s.sent.filter((m) => m.commit).length, 1);
    s.says({ message_type: "partial_transcript", text: "how does the internet work" }); // (of before the cut)
    assert.deepEqual(got, ["how does"]);
    s.says({ message_type: "committed_transcript", text: "how does the internet work" });
    words.audio(Buffer.alloc(3200));
    s.says({ message_type: "partial_transcript", text: "and who" });
    assert.deepEqual(got, ["how does", "and who"]);
    // (ElevenLabs saying a cut came too soon is no fault of the hearing)
    s.says({ message_type: "insufficient_audio_activity", error: "too little" });
    assert.equal(words.alive(), true);
    words.close();
});

test("a hum alone, a sound tag and nothing are not words", () => {
    const { sockets, connect } = line();
    const got = [];
    const words = openLiveWords({ onWords: (t) => got.push(t), connect });
    sockets[0].says({ message_type: "session_started" });
    for (const text of ["Mm-hmm.", "Mhm", "Hmm...", "uh", "", "   ", "(laughs)", "..."]) sockets[0].says({ message_type: "partial_transcript", text });
    assert.deepEqual(got, []);
    sockets[0].says({ message_type: "partial_transcript", text: "Mm-hmm, that is right" });
    assert.deepEqual(got, ["Mm-hmm, that is right"]);
    words.close();
});

test("a key or model that is refused: the next one; none left: failed", async () => {
    const { sockets, connect } = line();
    const closed = [];
    const words = openLiveWords({ onWords: () => {}, onClosed: (r) => closed.push(r), connect });
    words.audio(Buffer.alloc(3200, 7));
    sockets[0].emit("unexpected-response", {}, { statusCode: 401 });
    assert.equal(sockets.length, 2);
    assert.equal(sockets[1].headers["xi-api-key"], "key-2");
    sockets[1].says({ message_type: "auth_error", error: "bad key" });
    assert.equal(sockets.length, 3);
    assert.match(sockets[2].url, /model_id=scribe_v2_realtime/, "the older model, with the first key again");
    sockets[2].says({ message_type: "session_started" });
    assert.equal(sockets[2].sent.length, 1, "the sound that waited goes to the one that opened");
    assert.deepEqual(closed, []);
    // Ended by ElevenLabs while it was hearing: "closed" (a new one can be opened)
    sockets[2].emit("close");
    assert.deepEqual(closed, ["closed"]);
    assert.equal(words.alive(), false);
    // The one that opened is tried first the next time
    const again = openLiveWords({ onWords: () => {}, connect });
    assert.match(sockets[3].url, /model_id=scribe_v2_realtime/);
    again.close();
    // No key or model opens it
    const none = line();
    const failed = [];
    const dead = openLiveWords({ onWords: () => {}, onClosed: (r) => failed.push(r), connect: none.connect });
    for (let n = 0; n < 4; n++) none.sockets[n].emit("error", new Error("no route"));
    assert.deepEqual(failed, ["failed"]);
    assert.equal(dead.alive(), false);
    // No key at all
    keys = [];
    const noKey = [];
    const off = openLiveWords({ onWords: () => {}, onClosed: (r) => noKey.push(r), connect: line().connect });
    assert.deepEqual(noKey, ["failed"]);
    assert.equal(off.alive(), false);
    assert.equal(liveWordsEnabled(), false);
    keys = ["key-1", "key-2"];
});
