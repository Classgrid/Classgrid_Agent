// The server's second Anthropic key (owner, 2026-12-25: "add this second key ... when the first API key failed then
// this will work"; services/anthropic-keys.js, the Claude loop in llm-stream-anthropic.js, the plain-fetch jobs in
// claude-on-bedrock.js claudeFetchWithBedrock).
// Checked here, with Anthropic's and Bedrock's addresses as stand-ins (nothing real is asked, no real key is used):
//   - the keys: their order, the same key on both lines once, how a key is named in the log (never its value)
//   - which refusals are the key's (dead, not allowed, no credit, the month's limit, too many requests) and which are
//     not (Anthropic's own failures, a request refused for what is in it, a stopped answer)
//   - the loop: the first key refused, the second answers at Anthropic's own address; nothing goes to Bedrock
//   - the answers after it start with the second key; later the first is asked first again
//   - both keys refused: Bedrock, as before; a failure that is not the key's goes to Bedrock without the second key
//   - a request refused for what is in it is not asked again with another key
//   - the plain-fetch jobs: the same, with the key handed to the job's own request
//   - one key only: everything as before
// Run: node --experimental-test-module-mocks --test tests/anthropic-second-key.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const FIRST = "test-first-key";
const SECOND = "test-second-key";
process.env.ANTHROPIC_API_KEY = FIRST;
process.env.ANTHROPIC_API_KEY_2 = SECOND;
process.env.BEDROCK_API_KEY = "test-bedrock-key";
delete process.env.BEDROCK_MONTHLY_USD_CAP;
delete process.env.CLAUDE_ON_BEDROCK;

// ── Redis and the database: stand-ins ──
const store = new Map();
mock.module("../src/config/redis.js", {
    defaultExport: {
        async get(k) { return store.has(k) ? store.get(k) : null; },
        async set(k, v) { store.set(k, String(v)); return "OK"; },
        async incrbyfloat(k, v) { const n = (Number(store.get(k)) || 0) + Number(v); store.set(k, String(n)); return String(n); },
    },
});
mock.module("../src/models/BedrockMonth.js", {
    defaultExport: { db: { readyState: 1 }, updateOne: async () => ({}), findOne: () => ({ select: () => ({ lean: async () => null }) }) },
});
mock.module("../src/services/cf-neuron-cap.service.js", { namedExports: { cfAiFetch: async () => { throw new Error("not used"); }, isCfNeuronCapError: () => false } });

// ── Anthropic's and Bedrock's addresses: stand-ins ──
const calls = [];
let onAnthropic = async () => { throw new Error("Anthropic was not expected"); };
let onBedrock = async () => { throw new Error("Bedrock was not expected"); };
globalThis.fetch = async (url, init = {}) => {
    const address = String(url);
    const body = (() => { try { return JSON.parse(String(init.body || "{}")); } catch { return {}; } })();
    const headers = new Headers(init.headers || {});
    const key = headers.get("x-api-key") || "";
    if (/api\.anthropic\.com/.test(address)) { calls.push({ to: "anthropic", key, body }); return onAnthropic({ key, body, headers, init }); }
    if (/bedrock-runtime\./.test(address)) { calls.push({ to: "bedrock", key, body }); return onBedrock({ body, headers, init }); }
    throw new Error(`an address nobody expected: ${address}`);
};
const sent = (to) => calls.filter((c) => c.to === to);
const keysAsked = () => sent("anthropic").map((c) => (c.key === FIRST ? "first" : c.key === SECOND ? "second" : c.key));

const keys = await import("../src/services/anthropic-keys.js");
const cob = await import("../src/services/claude-on-bedrock.js");
const spend = await import("../src/services/bedrock-spend.service.js");
const { streamClaudeChat } = await import("../src/services/llm-stream-anthropic.js");

const fresh = () => {
    calls.length = 0;
    store.clear();
    spend.forgetBedrockCounts();
    cob.forgetAnthropicDown();
    keys.forgetRefusedKeys();
    process.env.ANTHROPIC_API_KEY = FIRST;
    process.env.ANTHROPIC_API_KEY_2 = SECOND;
    process.env.BEDROCK_API_KEY = "test-bedrock-key";
    onAnthropic = async () => { throw new Error("Anthropic was not expected"); };
    onBedrock = async () => { throw new Error("Bedrock was not expected"); };
};

// ── Answers, written the way each address writes them ──
const usageOf = (input = 10, output = 5) => ({ input_tokens: input, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
const textEvents = (text, { model = "claude-haiku-5-5", input = 10, output = 5 } = {}) => [
    { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: usageOf(input, 1) } },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: output } },
    { type: "message_stop" },
];
const sse = (events) => new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { status: 200, headers: { "content-type": "text/event-stream" } });
const refusal = (status, type, message) => new Response(JSON.stringify({ type: "error", error: { type, message } }), { status, headers: { "content-type": "application/json", "x-should-retry": "false" } });
// AWS's event stream
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function frame(headers, payload) {
    const head = Buffer.concat(Object.entries(headers).map(([name, value]) => {
        const n = Buffer.from(name), v = Buffer.from(String(value));
        const len = Buffer.alloc(2); len.writeUInt16BE(v.length);
        return Buffer.concat([Buffer.from([n.length]), n, Buffer.from([7]), len, v]);
    }));
    const body = Buffer.from(typeof payload === "string" ? payload : JSON.stringify(payload));
    const total = 12 + head.length + body.length + 4;
    const prelude = Buffer.alloc(8); prelude.writeUInt32BE(total, 0); prelude.writeUInt32BE(head.length, 4);
    const preludeCrc = Buffer.alloc(4); preludeCrc.writeUInt32BE(crc32(prelude));
    const most = Buffer.concat([prelude, preludeCrc, head, body]);
    const end = Buffer.alloc(4); end.writeUInt32BE(crc32(most));
    return Buffer.concat([most, end]);
}
const chunk = (event) => frame({ ":event-type": "chunk", ":content-type": "application/json", ":message-type": "event" }, { bytes: Buffer.from(JSON.stringify(event)).toString("base64") });
const awsStream = (events) => {
    const all = events.map((e, i) => chunk(i === events.length - 1 ? { ...e, "amazon-bedrock-invocationMetrics": { inputTokenCount: 1, outputTokenCount: 1 } } : e));
    return new Response(new ReadableStream({ start(c) { for (const f of all) c.enqueue(new Uint8Array(f)); c.close(); } }), { status: 200, headers: { "content-type": "application/vnd.amazon.eventstream", "x-amzn-requestid": "aws-req-1" } });
};
const ask = (extra = {}) => streamClaudeChat({ model: "claude-haiku-5-5", messages: [{ role: "system", content: "You are helpful." }, { role: "user", content: "Hi" }], maxTokens: 2000, ...extra });
// (what the log got is kept, to see that no key's value is ever written)
const logged = [];
const quiet = async (fn) => {
    const warn = console.warn, log = console.log;
    console.warn = (...a) => { logged.push(a.join(" ")); }; console.log = (...a) => { logged.push(a.join(" ")); };
    try { return await fn(); } finally { console.warn = warn; console.log = log; }
};

const NO_CREDIT = "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.";
const MONTH_LIMIT = "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.";
// The first key is refused the given way; the second answers
const firstRefused = (status, type, message, text = "Hello from the second key") => async ({ key }) => (key === FIRST ? refusal(status, type, message) : sse(textEvents(text)));

// ── The keys ──
test("the keys: the first, then the second; the same key on both lines counts once; none is no key", () => {
    fresh();
    assert.deepEqual(keys.anthropicKeys(), [FIRST, SECOND]);
    assert.equal(keys.hasAnthropicKey(), true);
    assert.equal(keys.anthropicKey(), FIRST);
    assert.equal(keys.anthropicKeyName(FIRST), "first");
    assert.equal(keys.anthropicKeyName(SECOND), "second");
    assert.equal(keys.anthropicKeyName("something-else"), "unknown");
    assert.equal(keys.anthropicKeyName(""), "unknown");

    process.env.ANTHROPIC_API_KEY_2 = `  ${FIRST}  `;
    assert.deepEqual(keys.anthropicKeys(), [FIRST]);
    process.env.ANTHROPIC_API_KEY_2 = "   ";
    assert.deepEqual(keys.anthropicKeys(), [FIRST]);
    delete process.env.ANTHROPIC_API_KEY_2;
    assert.deepEqual(keys.anthropicKeys(), [FIRST]);

    // (only the second line is set: it is the key)
    delete process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY_2 = SECOND;
    assert.deepEqual(keys.anthropicKeys(), [SECOND]);
    assert.equal(keys.anthropicKey(), SECOND);

    delete process.env.ANTHROPIC_API_KEY_2;
    assert.deepEqual(keys.anthropicKeys(), []);
    assert.equal(keys.hasAnthropicKey(), false);
    assert.equal(keys.anthropicKey(), "");
    fresh();
});

test("which refusals are the key's own", () => {
    const yes = [
        { status: 401, message: "invalid x-api-key" },
        { status: 403, message: "This key may not use this model" },
        { status: 429, message: "rate limited" },
        { status: 400, message: NO_CREDIT },
        { status: 400, message: MONTH_LIMIT },
        { type: "authentication_error", message: "in the middle of a stream" },
        { type: "billing_error", message: "in the middle of a stream" },
        { error: { error: { type: "rate_limit_error" } }, message: "x" },
    ];
    for (const e of yes) assert.equal(keys.anthropicKeyRefused(e), true, JSON.stringify(e));
    const no = [
        null,
        { status: 400, message: "messages: text content blocks must be non-empty" },
        { status: 404, message: "model not found" },
        { status: 413, message: "request too large" },
        { status: 500, message: "internal" },
        { status: 529, message: "Overloaded" },
        { type: "overloaded_error", message: "x" },
        { type: "api_error", message: "x" },
        { message: "fetch failed" },
        { message: "Anthropic stream stalled: nothing arrived for 90 seconds" },
        { name: "AbortError", status: 401, message: "aborted" },
        { name: "APIUserAbortError", message: "Request was aborted." },
    ];
    for (const e of no) assert.equal(keys.anthropicKeyRefused(e), false, JSON.stringify(e));
});

test("a refused key is not asked first for a while: ten minutes, one minute for \"too many requests\"", () => {
    fresh();
    const t0 = 1_800_000_000_000;
    keys.noteKeyRefused(FIRST, { status: 400, message: NO_CREDIT }, t0);
    assert.equal(keys.anthropicKey(t0 + 1), SECOND);
    assert.equal(keys.anthropicKey(t0 + keys.REMEMBER_REFUSED_MS - 1), SECOND);
    assert.equal(keys.anthropicKey(t0 + keys.REMEMBER_REFUSED_MS + 1), FIRST, "the first key is asked first again");
    // (the key that takes over from a refused one)
    assert.equal(keys.nextAnthropicKey(new Set([FIRST]), t0 + 1), SECOND);
    assert.equal(keys.nextAnthropicKey([FIRST, SECOND], t0 + 1), "");

    // both refused: the first is asked (and refused) again, nothing takes over from it: the answer moves to Bedrock
    keys.noteKeyRefused(SECOND, { status: 401 }, t0);
    assert.equal(keys.anthropicKey(t0 + 1), FIRST);
    assert.equal(keys.nextAnthropicKey(new Set([FIRST]), t0 + 1), "");

    fresh();
    keys.noteKeyRefused(FIRST, { status: 429 }, t0);
    assert.equal(keys.anthropicKey(t0 + keys.REMEMBER_BUSY_MS - 1), SECOND);
    assert.equal(keys.anthropicKey(t0 + keys.REMEMBER_BUSY_MS + 1), FIRST);
    keys.noteKeyRefused("", { status: 401 }, t0); // (no key: nothing is kept)
    fresh();
});

// ── The loop ──
test("the first key is refused: the second answers at Anthropic's own address, nothing goes to Bedrock", async () => {
    for (const [status, type, message] of [[400, "invalid_request_error", NO_CREDIT], [400, "invalid_request_error", MONTH_LIMIT], [401, "authentication_error", "invalid x-api-key"], [403, "permission_error", "not allowed"], [429, "rate_limit_error", "too many requests"]]) {
        fresh();
        logged.length = 0;
        onAnthropic = firstRefused(status, type, message);
        const tokens = [];
        const r = await quiet(() => ask({ onToken: (t) => tokens.push(t) }));
        assert.equal(r.answer, "Hello from the second key", `${status} ${type}`);
        assert.equal(tokens.join(""), "Hello from the second key");
        assert.deepEqual(keysAsked(), ["first", "second"], `${status} ${type}`);
        assert.equal(sent("bedrock").length, 0);
        assert.ok(!("via" in r.usage), "the answer is Anthropic's own");
        assert.equal(await spend.bedrockSpentUsd(undefined, { fresh: true }), 0);
        // (the same request went out both times)
        assert.deepEqual(sent("anthropic")[1].body, sent("anthropic")[0].body);
        // (the log names the keys, never their values)
        const line = logged.find((l) => /refused the first key/.test(l));
        assert.ok(line && /goes on with the second key/.test(line), line);
        assert.ok(!logged.some((l) => l.includes(FIRST) || l.includes(SECOND)), "no key value in the log");
        assert.equal(cob.anthropicSeenDown(), false, "Anthropic's address is not marked as down");
    }
});

test("the answers after it start with the second key", async () => {
    fresh();
    onAnthropic = firstRefused(400, "invalid_request_error", NO_CREDIT);
    await quiet(() => ask());
    calls.length = 0;
    const r = await quiet(() => ask());
    assert.equal(r.answer, "Hello from the second key");
    assert.deepEqual(keysAsked(), ["second"], "the refused key is not asked again at once");
});

test("both keys refused: the answer moves to Bedrock, as before", async () => {
    fresh();
    onAnthropic = async () => refusal(400, "invalid_request_error", NO_CREDIT);
    onBedrock = async () => awsStream(textEvents("Here on Bedrock"));
    const r = await quiet(() => ask());
    assert.equal(r.answer, "Here on Bedrock");
    assert.equal(r.usage.via, "bedrock");
    assert.deepEqual(keysAsked(), ["first", "second"]);
    assert.equal(sent("bedrock").length, 1);
    assert.equal(cob.anthropicSeenDown(), true);
});

test("both keys refused and Bedrock closed: the refusal goes up as it is", async () => {
    fresh();
    delete process.env.BEDROCK_API_KEY;
    onAnthropic = async () => refusal(401, "authentication_error", "invalid x-api-key");
    await assert.rejects(quiet(() => ask()), /invalid x-api-key/);
    assert.deepEqual(keysAsked(), ["first", "second"]);
    assert.equal(sent("bedrock").length, 0);
});

test("a failure that is not the key's goes to Bedrock at once: the second key is not asked", async () => {
    fresh();
    onAnthropic = async () => refusal(529, "overloaded_error", "Overloaded");
    onBedrock = async () => awsStream(textEvents("Here on Bedrock"));
    const r = await quiet(() => ask());
    assert.equal(r.answer, "Here on Bedrock");
    assert.deepEqual(keysAsked(), ["first"]);
    assert.equal(keys.anthropicKey(), FIRST, "the first key is not marked as refused");
});

test("a request refused for what is in it is not asked again with another key", async () => {
    fresh();
    onAnthropic = async () => refusal(400, "invalid_request_error", "messages: text content blocks must be non-empty");
    await assert.rejects(quiet(() => ask()), /non-empty/);
    assert.deepEqual(keysAsked(), ["first"]);
    assert.equal(sent("bedrock").length, 0);
});

test("the first key answers: the second is never asked", async () => {
    fresh();
    onAnthropic = async () => sse(textEvents("Hello from the first key"));
    const r = await quiet(() => ask());
    assert.equal(r.answer, "Hello from the first key");
    assert.deepEqual(keysAsked(), ["first"]);
});

test("one key only: a refused key moves to Bedrock, as before", async () => {
    fresh();
    delete process.env.ANTHROPIC_API_KEY_2;
    onAnthropic = async () => refusal(400, "invalid_request_error", NO_CREDIT);
    onBedrock = async () => awsStream(textEvents("Here on Bedrock"));
    const r = await quiet(() => ask());
    assert.equal(r.answer, "Here on Bedrock");
    assert.deepEqual(keysAsked(), ["first"]);
    fresh();
});

// ── The plain-fetch jobs ──
const body = { model: "claude-haiku-5-5", max_tokens: 300, system: "Be brief.", messages: [{ role: "user", content: "Hi" }] };
const message = { id: "msg_b", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{ type: "text", text: "Hello." }], stop_reason: "end_turn", usage: usageOf(100, 10) };
const job = (key) => fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify(body) });
const answered = () => new Response(JSON.stringify(message), { status: 200, headers: { "content-type": "application/json" } });

test("a plain-fetch job: the first key refused, the same request is asked with the second key", async () => {
    fresh();
    logged.length = 0;
    onAnthropic = async ({ key }) => (key === FIRST ? refusal(400, "invalid_request_error", NO_CREDIT) : answered());
    const res = await quiet(() => cob.claudeFetchWithBedrock(job, body, { label: "picture" }));
    assert.equal(res.ok, true);
    assert.deepEqual(await res.json(), message);
    assert.deepEqual(keysAsked(), ["first", "second"]);
    assert.equal(sent("bedrock").length, 0);
    assert.ok(!logged.some((l) => l.includes(FIRST) || l.includes(SECOND)), "no key value in the log");

    // (the job after it starts with the second key)
    calls.length = 0;
    const next = await quiet(() => cob.claudeFetchWithBedrock(job, body));
    assert.equal(next.ok, true);
    assert.deepEqual(keysAsked(), ["second"]);
});

test("a plain-fetch job: both keys refused goes to Bedrock; with Bedrock closed the refusal comes back as it is", async () => {
    fresh();
    onAnthropic = async () => refusal(401, "authentication_error", "invalid x-api-key");
    onBedrock = async () => answered();
    const res = await quiet(() => cob.claudeFetchWithBedrock(job, body));
    assert.equal(res.ok, true);
    assert.deepEqual(keysAsked(), ["first", "second"]);
    assert.equal(sent("bedrock").length, 1);

    fresh();
    delete process.env.BEDROCK_API_KEY;
    onAnthropic = async () => refusal(401, "authentication_error", "invalid x-api-key");
    const back = await quiet(() => cob.claudeFetchWithBedrock(job, body));
    assert.equal(back.status, 401);
    assert.deepEqual(keysAsked(), ["first", "second"]);
    fresh();
});

test("a plain-fetch job: an answer, a request refused for what is in it and Anthropic's own failure never ask the second key", async () => {
    fresh();
    onAnthropic = async () => answered();
    assert.equal((await cob.claudeFetchWithBedrock(job, body)).ok, true);
    assert.deepEqual(keysAsked(), ["first"]);

    fresh();
    onAnthropic = async () => refusal(400, "invalid_request_error", "bad request");
    const bad = await cob.claudeFetchWithBedrock(job, body);
    assert.equal(bad.status, 400);
    assert.deepEqual(keysAsked(), ["first"]);

    fresh();
    onAnthropic = async () => refusal(529, "overloaded_error", "Overloaded");
    onBedrock = async () => answered();
    const moved = await quiet(() => cob.claudeFetchWithBedrock(job, body));
    assert.equal(moved.ok, true);
    assert.deepEqual(keysAsked(), ["first"]);
    assert.equal(sent("bedrock").length, 1);
});

test("a plain-fetch job the person stopped is not asked again with the second key", async () => {
    fresh();
    onAnthropic = async () => refusal(401, "authentication_error", "invalid x-api-key");
    const res = await quiet(() => cob.claudeFetchWithBedrock(job, body, { stopped: () => true }));
    assert.equal(res.status, 401);
    assert.deepEqual(keysAsked(), ["first"]);
    assert.equal(sent("bedrock").length, 0);
});
