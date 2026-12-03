// The transcribe_audio tool counts what it heard whichever service heard it (owner, 2026-12-04). The tool had its own
// copy of the two speech-to-text services, and its Cloudflare Whisper way gave no length: with ElevenLabs away, what
// was heard through the tool was never counted on the plan's voice minutes of the day. It now uses the speech to text
// of a voice note (services/ai/voice.service.js transcribeAudioDetailed).
// Checked here:
//   - that function gives the audio's length when Cloudflare's Whisper heard it: ElevenLabs not set up, and failing
//   - and ElevenLabs' own length when ElevenLabs heard it
//   - the tool (src/mcp/tools.js) asks that function, and hands the seconds to its caller on the one way left
// The two services are stand-ins: nothing is sent anywhere.
// Run: node --experimental-test-module-mocks --test tests/transcribe-tool-count.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

let elevenOn = false;
let elevenAnswer = async () => ({ text: "", seconds: 0 });
let sentToCloudflare = 0;
mock.module("../src/services/elevenlabs.service.js", {
    namedExports: { elevenLabsEnabled: () => elevenOn, speechToText: (...args) => elevenAnswer(...args) },
});
mock.module("../src/services/cf-neuron-cap.service.js", {
    namedExports: {
        cfAiFetch: async () => { sentToCloudflare++; return { ok: true, json: async () => ({ success: true, result: { text: "hello from whisper" } }) }; },
    },
});
process.env.CLOUDFLARE_ACCOUNT_ID = "test-account";
process.env.CLOUDFLARE_WORKERS_AI_TOKEN = "test-token";

const { transcribeAudioDetailed } = await import("../src/services/ai/voice.service.js");

const webm20s = Buffer.alloc(80000); // compressed voice runs about 4 KB a second

test("Cloudflare's Whisper heard it (ElevenLabs not set up): the words come with the audio's length", async () => {
    elevenOn = false;
    sentToCloudflare = 0;
    const heard = await transcribeAudioDetailed(webm20s, "audio/webm");
    assert.equal(heard.text, "hello from whisper");
    assert.equal(heard.by, "cloudflare");
    assert.equal(heard.seconds, 20);
    assert.equal(sentToCloudflare, 1);
});

test("ElevenLabs failed and Whisper heard it: the length is there too", async () => {
    elevenOn = true;
    elevenAnswer = async () => { throw new Error("ElevenLabs is away"); };
    const heard = await transcribeAudioDetailed(webm20s, "audio/webm");
    assert.equal(heard.by, "cloudflare");
    assert.ok(heard.seconds > 0);
});

test("ElevenLabs heard it: its own length is the one counted", async () => {
    elevenOn = true;
    elevenAnswer = async () => ({ text: "hello from scribe", seconds: 17.4 });
    sentToCloudflare = 0;
    const heard = await transcribeAudioDetailed(webm20s, "audio/webm");
    assert.deepEqual(heard, { text: "hello from scribe", seconds: 17.4, by: "elevenlabs" });
    assert.equal(sentToCloudflare, 0);
});

test("the tool asks the voice note's speech to text and hands its seconds to the caller, on every way out", () => {
    const tools = fs.readFileSync(new URL("../src/mcp/tools.js", import.meta.url), "utf8");
    const start = tools.indexOf("if (name === 'transcribe_audio')");
    assert.ok(start > 0);
    const block = tools.slice(start, tools.indexOf("if (name === 'unified_db_query')", start));
    assert.match(block, /transcribeAudioDetailed\(Buffer\.from\(audioBuffer\), cleanMime\)/);
    // one place returns the words, and the seconds are handed over right before it
    assert.equal((block.match(/onSeconds/g) || []).length, 1);
    assert.match(block, /context\?\.onSeconds\?\.\(seconds\);[^\n]*\r?\n\s*return \{ content: \[\{ type: 'text', text \}\] \};/);
    // no way of its own to a speech-to-text service is left in the tool
    assert.doesNotMatch(block, /cfAiFetch|eleven\.speechToText|whisper-large/);
});
