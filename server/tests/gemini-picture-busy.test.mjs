// A picture Google refuses with 429 is asked for again while the caller allows it (gemini.service.js
// generateGeminiImage, busyWaitMs): Google makes about two pictures in a row and refuses the next for a while
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_CLOUD_API_KEY = process.env.GEMINI_CLOUD_API_KEY || "test-key";
const { generateGeminiImage, GeminiError } = await import("../src/services/gemini.service.js");

const realFetch = globalThis.fetch;
let answers = [];
let asked = 0;
const waits = [];
const sleep = async (ms) => { waits.push(ms); };
const busy = () => new Response(JSON.stringify({ error: { message: "Resource exhausted. Please try again later." } }), { status: 429 });
const picture = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: Buffer.from("png").toString("base64") } }] } }], usageMetadata: { totalTokenCount: 1300 } }), { status: 200 });

beforeEach(() => {
    asked = 0; waits.length = 0;
    globalThis.fetch = async () => { asked += 1; return (answers.shift() || picture)(); };
});
afterEach(() => { globalThis.fetch = realFetch; });

test("with no waiting allowed a 429 is thrown at once (as before)", async () => {
    answers = [busy, picture];
    await assert.rejects(generateGeminiImage("a red apple", { sleep }), (e) => e instanceof GeminiError && e.status === 429);
    assert.equal(asked, 1);
    assert.deepEqual(waits, []);
});

test("refused twice, then made: the same request is asked again every 5 seconds", async () => {
    answers = [busy, busy, picture];
    const made = await generateGeminiImage("a red apple", { busyWaitMs: 60000, sleep });
    assert.equal(made.buffer.toString(), "png");
    assert.equal(asked, 3);
    assert.deepEqual(waits, [5000, 5000]);
});

test("a refusal that outlasts the waiting is thrown, so the caller's backup makes the picture", async () => {
    answers = Array.from({ length: 40 }, () => busy);
    await assert.rejects(generateGeminiImage("a red apple", { busyWaitMs: 60000, sleep }), (e) => e.status === 429);
    // (the first request and one more every 5 seconds for a minute)
    assert.equal(asked, 13);
    assert.equal(waits.length, 12);
    assert.equal(waits.reduce((a, b) => a + b, 0), 60000);
});

test("any other failure is not asked again", async () => {
    answers = [() => new Response(JSON.stringify({ error: { message: "bad request" } }), { status: 400 })];
    await assert.rejects(generateGeminiImage("a red apple", { busyWaitMs: 60000, sleep }), (e) => e.status === 400);
    assert.equal(asked, 1);
});

test("a picture made at once needs no waiting", async () => {
    answers = [picture];
    await generateGeminiImage("a red apple", { busyWaitMs: 60000, sleep });
    assert.equal(asked, 1);
    assert.deepEqual(waits, []);
});
