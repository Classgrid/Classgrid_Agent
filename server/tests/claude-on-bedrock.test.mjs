// Claude on Amazon Bedrock when Anthropic's own address does not answer (owner, 2026-12-22: "if Anthropic's Claude
// model does not respond, forward the request to Bedrock"). Checked here with Anthropic, Bedrock, Redis and the
// database as stand-ins (nothing is sent anywhere; the real models are asked by tests/claude-on-bedrock-live.check.mjs):
//   services/claude-on-bedrock.js
//   - the request: the SDK's request as Bedrock takes it (no model, no stream, no `fallbacks`, no `fallback` block,
//     the betas in the body without the server-side fallback's)
//   - the answer: Bedrock's binary stream becomes Anthropic's stream, event by event; a failure inside it becomes
//     Anthropic's error event; the round's usage is counted once, also when the stream is dropped
//   - which failures move (no connection, a timeout, 5xx, 529, 429, a dead key, a broken or quiet stream) and which
//     never do (a request refused for what is in it, an answer the person stopped)
//   - the plain-fetch jobs: the same request goes to Bedrock, and comes back as Anthropic's message
//   services/llm-stream-anthropic.js, the real Claude loop with the real SDK
//   - Anthropic fails before anything: the same model answers on Bedrock, the usage says "bedrock", the month's
//     Bedrock count grows
//   - Anthropic fails in the middle of an answer: what was shown is kept and Bedrock goes on from it
//   - Anthropic fails after a tool ran: Bedrock goes on with the same conversation, the tool is not run again, and
//     the rounds after it stay on Bedrock
//   - a request Anthropic refuses for what is in it, the month's Bedrock limit, no Bedrock key, an answer the person
//     stopped: nothing goes to Bedrock
//   - after a move, the next answers start on Bedrock for two minutes, then Anthropic is asked again
// Run: node --experimental-test-module-mocks --test tests/claude-on-bedrock.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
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

// ── Anthropic's and Bedrock's addresses: stand-ins (set before the SDK's clients are made) ──
const calls = [];
let onAnthropic = async () => { throw new Error("Anthropic was not expected"); };
let onBedrock = async () => { throw new Error("Bedrock was not expected"); };
globalThis.fetch = async (url, init = {}) => {
    const address = String(url);
    const body = (() => { try { return JSON.parse(String(init.body || "{}")); } catch { return {}; } })();
    const headers = new Headers(init.headers || {});
    if (/api\.anthropic\.com/.test(address)) { calls.push({ to: "anthropic", url: address, body, headers }); return onAnthropic({ url: address, body, headers, init }); }
    if (/bedrock-runtime\./.test(address)) { calls.push({ to: "bedrock", url: address, body, headers }); return onBedrock({ url: address, body, headers, init }); }
    throw new Error(`an address nobody expected: ${address}`);
};
const sent = (to) => calls.filter((c) => c.to === to);

const Anthropic = (await import("@anthropic-ai/sdk")).default;
const cob = await import("../src/services/claude-on-bedrock.js");
const spend = await import("../src/services/bedrock-spend.service.js");
const { streamClaudeChat } = await import("../src/services/llm-stream-anthropic.js");
const { StreamChatError, CONTINUE_PROMPT } = await import("../src/services/llm-stream.js");

const fresh = () => {
    calls.length = 0;
    store.clear();
    spend.forgetBedrockCounts();
    cob.forgetAnthropicDown();
    delete process.env.BEDROCK_MONTHLY_USD_CAP;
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
const toolEvents = (id, name, input, { model = "claude-haiku-5-5" } = {}) => [
    { type: "message_start", message: { id: "msg_t", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: usageOf(20, 1) } },
    { type: "content_block_start", index: 0, content_block: { type: "tool_use", id, name, input: {} } },
    { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(input) } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 12 } },
    { type: "message_stop" },
];
// Anthropic's stream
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
const awsStream = (events, { metrics = true } = {}) => {
    const all = events.map((e, i) => chunk(metrics && i === events.length - 1 ? { ...e, "amazon-bedrock-invocationMetrics": { inputTokenCount: 1, outputTokenCount: 1 } } : e));
    return new Response(new ReadableStream({ start(c) { for (const f of all) c.enqueue(new Uint8Array(f)); c.close(); } }), { status: 200, headers: { "content-type": "application/vnd.amazon.eventstream", "x-amzn-requestid": "aws-req-1" } });
};
const messagesOf = async function* (frames) { for (const f of frames) yield f; };
const collect = async (iter) => { const out = []; for await (const x of iter) out.push(x); return out; };
const ask = (extra = {}) => streamClaudeChat({ model: "claude-haiku-5-5", messages: [{ role: "system", content: "You are helpful." }, { role: "user", content: "Hi" }], maxTokens: 2000, ...extra });
const quiet = async (fn) => { const warn = console.warn, log = console.log; console.warn = () => {}; console.log = () => {}; try { return await fn(); } finally { console.warn = warn; console.log = log; } };

// ── The request ──
test("the request as Bedrock takes it: no model, stream or fallbacks; the betas in the body", () => {
    const body = cob.toBedrockClaudeBody({
        model: "claude-sonnet-5-5", stream: true, max_tokens: 100, fallbacks: "default",
        thinking: { type: "adaptive", display: "summarized", block_binding: { prefix_mismatch_behavior: "drop_block" } },
        output_config: { effort: "medium" }, cache_control: { type: "ephemeral" },
        system: [{ type: "text", text: "S", cache_control: { type: "ephemeral", ttl: "1h" } }],
        tools: [{ type: "tool_search_tool_bm25_20251119", name: "tool_search_tool_bm25" }, { name: "t", description: "d", input_schema: { type: "object" }, defer_loading: true }],
        messages: [
            { role: "user", content: "Hi" },
            { role: "assistant", content: [{ type: "text", text: "kept" }, { type: "fallback" }, { type: "thinking", thinking: "x", signature: "s" }, { type: "text", text: "Hello." }] },
            { role: "user", content: "Go on" },
        ],
    }, "thinking-binding-controls-2026-08-01,server-side-fallback-2026-07-01");
    assert.equal(body.anthropic_version, "bedrock-2023-05-31");
    assert.deepEqual(body.anthropic_beta, ["thinking-binding-controls-2026-08-01"]);
    for (const gone of ["model", "stream", "fallbacks", "betas"]) assert.ok(!(gone in body), `${gone} is left out`);
    assert.deepEqual(body.messages[1].content.map((b) => b.type), ["text", "thinking", "text"]);
    // (everything else goes as it is)
    assert.equal(body.max_tokens, 100);
    assert.deepEqual(body.thinking, { type: "adaptive", display: "summarized", block_binding: { prefix_mismatch_behavior: "drop_block" } });
    assert.deepEqual(body.output_config, { effort: "medium" });
    assert.deepEqual(body.cache_control, { type: "ephemeral" });
    assert.equal(body.system[0].cache_control.ttl, "1h");
    assert.equal(body.tools[1].defer_loading, true);
    assert.equal(body.messages[0].content, "Hi");
});

test("the request: no beta, no anthropic_beta; a message of only a fallback block keeps a text", () => {
    const body = cob.toBedrockClaudeBody({ model: "claude-haiku-5-5", max_tokens: 5, messages: [{ role: "user", content: "a" }, { role: "assistant", content: [{ type: "fallback" }] }, { role: "user", content: "b" }] }, "");
    assert.ok(!("anthropic_beta" in body));
    assert.deepEqual(body.messages[1].content, [{ type: "text", text: "(continued)" }]);
});

test("the model's id on Bedrock", () => {
    assert.equal(cob.bedrockClaudeId("claude-opus-5-6"), "global.anthropic.claude-opus-5-6");
    assert.equal(cob.bedrockClaudeId("us.anthropic.claude-haiku-5-5"), "global.anthropic.claude-haiku-5-5");
});

// ── The answer ──
test("the answer: Bedrock's messages become Anthropic's events; the usage is counted once; AWS's numbers are left out", async () => {
    const seen = [];
    const events = textEvents("Hello", { input: 40, output: 7 });
    const frames = events.map((e, i) => ({ headers: { ":message-type": "event", ":event-type": "chunk" }, payload: JSON.stringify({ bytes: Buffer.from(JSON.stringify(i === events.length - 1 ? { ...e, "amazon-bedrock-invocationMetrics": { inputTokenCount: 40 } } : e)).toString("base64") }) }));
    const lines = await collect(cob.anthropicLines(messagesOf(frames), { onUsage: (u) => seen.push(u) }));
    assert.equal(lines.length, events.length);
    assert.ok(lines[0].startsWith("event: message_start\ndata: {"));
    assert.deepEqual(lines.map((l) => JSON.parse(l.split("\ndata: ")[1])), events);
    assert.equal(seen.length, 1);
    assert.deepEqual(cob.countShape(seen[0]), { prompt_tokens: 40, completion_tokens: 7, total_tokens: 47, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
});

test("the answer: a failure inside Bedrock's stream becomes Anthropic's error event, and what was read is still counted", async () => {
    const seen = [];
    const start = textEvents("x")[0];
    const lines = await collect(cob.anthropicLines(messagesOf([
        { headers: { ":message-type": "event", ":event-type": "chunk" }, payload: JSON.stringify({ bytes: Buffer.from(JSON.stringify(start)).toString("base64") }) },
        { headers: { ":message-type": "exception", ":exception-type": "throttlingException" }, payload: JSON.stringify({ message: "Too many requests" }) },
    ]), { onUsage: (u) => seen.push(u) }));
    assert.equal(lines.length, 2);
    assert.ok(lines[1].startsWith("event: error\n"));
    const error = JSON.parse(lines[1].split("\ndata: ")[1]);
    assert.equal(error.error.type, "rate_limit_error");
    assert.match(error.error.message, /throttlingException: Too many requests/);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].input_tokens, 10);
});

test("the answer: a stream dropped in the middle is counted for what it had used", async () => {
    const seen = [];
    const events = textEvents("Hello");
    const iter = cob.anthropicLines(messagesOf(events.map((e) => ({ headers: { ":message-type": "event", ":event-type": "chunk" }, payload: JSON.stringify({ bytes: Buffer.from(JSON.stringify(e)).toString("base64") }) }))), { onUsage: (u) => seen.push(u) });
    await iter.next();
    await iter.next();
    await iter.return();
    assert.equal(seen.length, 1);
    assert.equal(seen[0].input_tokens, 10);
});

// ── Which failures move ──
test("what moves to Bedrock and what never does", () => {
    const headers = new Headers();
    const api = (status, type = "", message = "x") => Anthropic.APIError.generate(status, { type: "error", error: { type, message } }, undefined, headers);
    const moves = [
        new Anthropic.APIConnectionError({ message: "Connection error." }),
        new Anthropic.APIConnectionTimeoutError(),
        api(500, "api_error"), api(502), api(503), api(529, "overloaded_error"),
        api(429, "rate_limit_error"), api(401, "authentication_error"), api(403, "permission_error"), api(408), api(409),
        api(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API."),
        new Anthropic.APIError(undefined, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, undefined, headers, "overloaded_error"),
        new Anthropic.APIError(undefined, "broken", undefined, headers),
        new StreamChatError("Anthropic stream stalled: nothing arrived for 150 seconds"),
        new TypeError("terminated"),
        Object.assign(new Error("fetch failed"), { cause: { code: "ECONNRESET" } }),
    ];
    for (const e of moves) assert.equal(cob.anthropicDidNotAnswer(e), true, `moves: ${e.constructor.name} ${e.status || ""} ${e.message}`);
    const stays = [
        null,
        new Anthropic.APIUserAbortError(),
        Object.assign(new Error("This operation was aborted"), { name: "AbortError" }),
        api(400, "invalid_request_error", "messages.0: bad"), api(404, "not_found_error"), api(413, "request_too_large"), api(422),
        new Anthropic.APIError(undefined, { type: "error", error: { type: "invalid_request_error", message: "bad" } }, undefined, headers, "invalid_request_error"),
        new StreamChatError("Request aborted"),
        new StreamChatError("No user message to send"),
        new Error("Cannot read properties of undefined"),
    ];
    for (const e of stays) assert.equal(cob.anthropicDidNotAnswer(e), false, `stays: ${e?.constructor?.name} ${e?.status || ""} ${e?.message}`);
});

// ── The loop ──
test("Anthropic fails before anything: the same model answers on Bedrock", async () => {
    fresh();
    onAnthropic = async () => refusal(529, "overloaded_error", "Overloaded");
    onBedrock = async () => awsStream(textEvents("Hello from Bedrock", { model: "claude-sonnet-5-5", input: 1000, output: 200 }));
    const tokens = [];
    const r = await quiet(() => ask({ model: "claude-sonnet-5-5", onToken: (t) => tokens.push(t) }));
    assert.equal(r.answer, "Hello from Bedrock");
    assert.equal(tokens.join(""), "Hello from Bedrock");
    assert.equal(r.servedModel, "claude-sonnet-5-5");
    assert.equal(r.usage.via, "bedrock");
    assert.equal(r.usage.prompt_tokens, 1000);
    assert.equal(r.usage.completion_tokens, 200);
    assert.equal(sent("anthropic").length, 1);
    assert.equal(sent("bedrock").length, 1);
    const b = sent("bedrock")[0];
    assert.match(b.url, /bedrock-runtime\.us-east-1\.amazonaws\.com\/model\/global\.anthropic\.claude-sonnet-5-5\/invoke-with-response-stream$/);
    assert.equal(b.headers.get("authorization"), "Bearer test-bedrock-key");
    assert.ok(!b.headers.get("x-api-key"), "Anthropic's key header does not go to Bedrock");
    // (the same request, in Bedrock's form)
    const a = sent("anthropic")[0];
    assert.equal(a.body.fallbacks, "default");
    assert.ok(!("fallbacks" in b.body) && !("model" in b.body) && !("stream" in b.body));
    assert.deepEqual(b.body.anthropic_beta, ["thinking-binding-controls-2026-08-01"]);
    assert.equal(b.body.anthropic_version, "bedrock-2023-05-31");
    for (const same of ["system", "messages", "thinking", "output_config", "cache_control", "max_tokens"]) assert.deepEqual(b.body[same], a.body[same], `${same} is the same`);
    // (the month's Bedrock count: 1,000 in at $2 and 200 out at $10 a million)
    const spent = await spend.bedrockSpentUsd(undefined, { fresh: true });
    assert.ok(Math.abs(spent - 0.004) < 1e-9, `counted ${spent}`);
});

test("Anthropic answers: nothing goes to Bedrock, nothing is counted there", async () => {
    fresh();
    onAnthropic = async () => sse(textEvents("Hello from Anthropic"));
    const r = await quiet(() => ask());
    assert.equal(r.answer, "Hello from Anthropic");
    assert.ok(!("via" in r.usage));
    assert.equal(sent("bedrock").length, 0);
    assert.equal(await spend.bedrockSpentUsd(undefined, { fresh: true }), 0);
});

test("Anthropic fails in the middle of an answer: what was shown is kept and Bedrock goes on from it", async () => {
    fresh();
    const begun = textEvents("Hello ").slice(0, 3);
    onAnthropic = async () => new Response(begun.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("") + `event: error\ndata: ${JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } })}\n\n`, { status: 200, headers: { "content-type": "text/event-stream" } });
    onBedrock = async () => awsStream(textEvents("world", { input: 30, output: 4 }));
    const tokens = [];
    const r = await quiet(() => ask({ onToken: (t) => tokens.push(t) }));
    assert.equal(r.answer, "Hello world");
    assert.equal(tokens.join(""), "Hello world");
    assert.equal(r.usage.via, "bedrock");
    // (what the failed round had read at Anthropic, 10, and Bedrock's round, 30)
    assert.equal(r.usage.input_tokens, 40);
    const b = sent("bedrock")[0].body;
    assert.deepEqual(b.messages.slice(-2), [{ role: "assistant", content: [{ type: "text", text: "Hello " }] }, { role: "user", content: CONTINUE_PROMPT }]);
});

test("Anthropic fails after a tool ran: Bedrock goes on with the same conversation and the rounds after stay there", async () => {
    fresh();
    const tools = [{ type: "function", function: { name: "lookup", description: "Looks up a fact", parameters: { type: "object", properties: { q: { type: "string" } }, required: ["q"] } } }];
    let ran = 0;
    let anthropicRound = 0;
    onAnthropic = async () => (++anthropicRound === 1 ? sse(toolEvents("toolu_1", "lookup", { q: "capital of Maharashtra" })) : refusal(500, "api_error", "Internal server error"));
    let bedrockRound = 0;
    onBedrock = async () => (++bedrockRound === 1 ? awsStream(toolEvents("toolu_2", "lookup", { q: "population of Mumbai" })) : awsStream(textEvents("Mumbai, about 2 crore people.")));
    const r = await quiet(() => ask({ tools, loadedToolNames: new Set(["lookup"]), toolHandlers: { lookup: async ({ q }) => { ran++; return `result for ${q}`; } } }));
    assert.equal(r.answer, "Mumbai, about 2 crore people.");
    assert.equal(ran, 2, "each tool call ran once");
    assert.equal(r.toolsRun, 2);
    assert.equal(sent("anthropic").length, 2, "Anthropic was not asked again after the move");
    assert.equal(sent("bedrock").length, 2);
    const first = sent("bedrock")[0].body.messages;
    assert.equal(first.at(-2).content.find((x) => x.type === "tool_use").id, "toolu_1");
    assert.deepEqual(first.at(-1).content[0], { type: "tool_result", tool_use_id: "toolu_1", content: "result for capital of Maharashtra" });
    assert.equal(r.usage.via, "bedrock");
});

test("a request Anthropic refuses for what is in it does not move", async () => {
    fresh();
    onAnthropic = async () => refusal(400, "invalid_request_error", "messages.0: something is wrong");
    await assert.rejects(quiet(() => ask()), (e) => e instanceof StreamChatError && e.status === 400 && /^Anthropic 400/.test(e.message));
    assert.equal(sent("bedrock").length, 0);
    assert.equal(cob.anthropicSeenDown(), false);
});

test("at the month's Bedrock limit nothing moves: the failure goes up as before", async () => {
    fresh();
    process.env.BEDROCK_MONTHLY_USD_CAP = "0";
    onAnthropic = async () => refusal(529, "overloaded_error", "Overloaded");
    await assert.rejects(quiet(() => ask()), (e) => e instanceof StreamChatError && e.status === 529);
    assert.equal(sent("bedrock").length, 0);
});

test("with no Bedrock key, or switched off, nothing moves", async () => {
    fresh();
    delete process.env.BEDROCK_API_KEY;
    onAnthropic = async () => refusal(529, "overloaded_error", "Overloaded");
    await assert.rejects(quiet(() => ask()), (e) => e.status === 529);
    fresh();
    process.env.CLAUDE_ON_BEDROCK = "off";
    onAnthropic = async () => refusal(529, "overloaded_error", "Overloaded");
    await assert.rejects(quiet(() => ask()), (e) => e.status === 529);
    delete process.env.CLAUDE_ON_BEDROCK;
    assert.equal(sent("bedrock").length, 0);
});

test("an answer the person stopped does not move", async () => {
    fresh();
    const stop = new AbortController();
    onAnthropic = async () => { stop.abort(); throw Object.assign(new Error("This operation was aborted"), { name: "AbortError" }); };
    await assert.rejects(quiet(() => ask({ signal: stop.signal })), (e) => e instanceof StreamChatError);
    assert.equal(sent("bedrock").length, 0);
});

test("after a move the next answers start on Bedrock for two minutes; then Anthropic is asked again", async () => {
    fresh();
    onAnthropic = async () => refusal(503, "overloaded_error", "Service unavailable");
    onBedrock = async () => awsStream(textEvents("one"));
    assert.equal((await quiet(() => ask())).answer, "one");
    assert.equal(cob.anthropicSeenDown(), true);
    onBedrock = async () => awsStream(textEvents("two"));
    const second = await quiet(() => ask());
    assert.equal(second.answer, "two");
    assert.equal(second.usage.via, "bedrock");
    assert.equal(sent("anthropic").length, 1, "the second answer did not wait for Anthropic to fail");
    // (two minutes on)
    assert.equal(cob.anthropicSeenDown(Date.now() + cob.REMEMBER_DOWN_MS + 1), false);
    cob.forgetAnthropicDown();
    onAnthropic = async () => sse(textEvents("three"));
    const third = await quiet(() => ask());
    assert.equal(third.answer, "three");
    assert.ok(!("via" in third.usage));
    assert.equal(sent("anthropic").length, 2);
});

test("Bedrock fails too: the error goes up, named as Bedrock's", async () => {
    fresh();
    onAnthropic = async () => refusal(529, "overloaded_error", "Overloaded");
    onBedrock = async () => new Response(JSON.stringify({ message: "The provided model identifier is invalid." }), { status: 400, headers: { "content-type": "application/json" } });
    await assert.rejects(quiet(() => ask()), (e) => e instanceof StreamChatError && e.status === 400 && /^Claude on Bedrock 400/.test(e.message) && /model identifier is invalid/.test(e.message));
});

// ── The plain-fetch jobs ──
test("a plain-fetch job: Anthropic's failure sends the same request to Bedrock; its answer is Anthropic's message", async () => {
    fresh();
    const body = { model: "claude-haiku-5-5", max_tokens: 300, system: "Be brief.", messages: [{ role: "user", content: "Hi" }] };
    const message = { id: "msg_b", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{ type: "text", text: "Hello." }], stop_reason: "end_turn", usage: usageOf(100000, 1000) };
    onBedrock = async () => new Response(JSON.stringify(message), { status: 200, headers: { "content-type": "application/json" } });
    const res = await quiet(() => cob.claudeFetchWithBedrock(async () => refusal(529, "overloaded_error", "Overloaded"), body));
    assert.equal(res.ok, true);
    assert.deepEqual(await res.json(), message);
    const b = sent("bedrock")[0];
    assert.match(b.url, /\/model\/global\.anthropic\.claude-haiku-5-5\/invoke$/);
    assert.deepEqual(b.body, { anthropic_version: "bedrock-2023-05-31", max_tokens: 300, system: "Be brief.", messages: [{ role: "user", content: "Hi" }] });
    // (100,000 in at $0.10 and 1,000 out at $0.50 a million)
    const spent = await spend.bedrockSpentUsd(undefined, { fresh: true });
    assert.ok(Math.abs(spent - 0.0105) < 1e-9, `counted ${spent}`);
});

test("a plain-fetch job: an answer, and a request refused for what is in it, come back as they are", async () => {
    fresh();
    const body = { model: "claude-haiku-5-5", max_tokens: 300, messages: [{ role: "user", content: "Hi" }] };
    const ok = await cob.claudeFetchWithBedrock(async () => new Response("{\"content\":[]}", { status: 200 }), body);
    assert.equal(ok.status, 200);
    const bad = await cob.claudeFetchWithBedrock(async () => refusal(400, "invalid_request_error", "bad"), body);
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.message, "bad");
    assert.equal(sent("bedrock").length, 0);
});

test("a plain-fetch job: no connection to Anthropic goes to Bedrock; with Bedrock closed the error is the job's own", async () => {
    fresh();
    const body = { model: "claude-haiku-5-5", max_tokens: 300, messages: [{ role: "user", content: "Hi" }] };
    onBedrock = async () => new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], usage: usageOf(1, 1) }), { status: 200 });
    const res = await quiet(() => cob.claudeFetchWithBedrock(async () => { throw new TypeError("fetch failed"); }, body));
    assert.equal((await res.json()).content[0].text, "ok");
    fresh();
    process.env.BEDROCK_MONTHLY_USD_CAP = "0";
    await assert.rejects(cob.claudeFetchWithBedrock(async () => { throw new TypeError("fetch failed"); }, body), /fetch failed/);
    assert.equal(sent("bedrock").length, 0);
});

test("a plain-fetch job that streams (a spoken answer): Bedrock's answer comes back as Anthropic's stream", async () => {
    fresh();
    const body = { model: "claude-haiku-5-5", max_tokens: 1024, stream: true, output_config: { effort: "low" }, system: "Speak.", messages: [{ role: "user", content: "Hi" }] };
    onBedrock = async () => awsStream(textEvents("Hello there.", { input: 40, output: 6 }));
    const res = await quiet(() => cob.claudeFetchWithBedrock(async () => refusal(529, "overloaded_error", "Overloaded"), body, { signal: () => AbortSignal.timeout(5000), stopped: () => false, label: "spoken answer" }));
    assert.equal(res.ok, true);
    assert.match(res.headers.get("content-type"), /text\/event-stream/);
    const text = await res.text();
    assert.match(text, /event: message_start\n/);
    assert.match(text, /"text_delta","text":"Hello there\."/);
    assert.match(text, /event: message_stop\n/);
    assert.doesNotMatch(text, /invocationMetrics/);
    const b = sent("bedrock")[0];
    assert.match(b.url, /\/model\/global\.anthropic\.claude-haiku-5-5\/invoke-with-response-stream$/);
    assert.equal("stream" in b.body, false);
    assert.deepEqual(b.body.output_config, { effort: "low" });
    assert.ok((await spend.bedrockSpentUsd(undefined, { fresh: true })) > 0);
});

test("a plain-fetch job the person stopped does not move; one that ran out of time does", async () => {
    fresh();
    const body = { model: "claude-haiku-5-5", max_tokens: 300, messages: [{ role: "user", content: "Hi" }] };
    const stoppedError = Object.assign(new Error("This operation was aborted"), { name: "AbortError" });
    await assert.rejects(cob.claudeFetchWithBedrock(async () => { throw stoppedError; }, body, { stopped: () => true }), /aborted/);
    assert.equal(sent("bedrock").length, 0);
    onBedrock = async () => new Response(JSON.stringify({ content: [{ type: "text", text: "late but here" }], usage: usageOf(1, 1) }), { status: 200 });
    const timedOut = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    const res = await quiet(() => cob.claudeFetchWithBedrock(async () => { throw timedOut; }, body, { signal: () => AbortSignal.timeout(5000), stopped: () => false }));
    assert.equal((await res.json()).content[0].text, "late but here");
    assert.equal(cob.anthropicDidNotAnswer(timedOut), true);
});

test("the month's count: a cache write kept for an hour costs twice the input price, the five-minute one a quarter over it", () => {
    const u = { input_tokens: 1000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 1_000_000, cache_creation: { ephemeral_5m_input_tokens: 400_000, ephemeral_1h_input_tokens: 600_000 } };
    const shape = cob.countShape(u);
    assert.equal(shape.cache_write_1h_input_tokens, 600_000);
    // (Sonnet 5.6: input $2, five-minute write $2.50, one-hour write $4 a million)
    const usd = spend.bedrockUsd("claude-sonnet-5-6", shape);
    assert.ok(Math.abs(usd - (1000 * 2 + 400_000 * 2.5 + 600_000 * 4) / 1e6) < 1e-9, `counted ${usd}`);
    // (no hour part named: all of it at the five-minute price, as before)
    assert.equal("cache_write_1h_input_tokens" in cob.countShape({ input_tokens: 10, output_tokens: 1, cache_creation_input_tokens: 500 }), false);
    assert.ok(Math.abs(spend.bedrockUsd("claude-sonnet-5-6", cob.countShape({ input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1_000_000 })) - 2.5) < 1e-9);
});

// A request the model declines (nothing written), as either address answers it
const declinedEvents = (model) => [
    { type: "message_start", message: { id: "msg_r", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: usageOf(50, 1) } },
    { type: "message_delta", delta: { stop_reason: "refusal", stop_sequence: null, stop_details: { type: "refusal", category: "reasoning_extraction" } }, usage: { output_tokens: 1 } },
    { type: "message_stop" },
];
const modelAsked = (call) => (call.url.match(/global\.anthropic\.([^/]+)\//) || [])[1];

test("on Bedrock a request the picked model declines goes to the next model of Anthropic's list, which answers the rounds after it too", async () => {
    fresh();
    onAnthropic = async () => refusal(529, "overloaded_error", "Overloaded");
    let asked = 0;
    onBedrock = async ({ url }) => {
        asked++;
        if (/claude-opus-5-5\//.test(url)) return awsStream(declinedEvents("claude-opus-5-5"));
        if (asked === 2) return awsStream(toolEvents("toolu_1", "get_weather", { city: "Pune" }, { model: "claude-opus-5" }));
        return awsStream(textEvents("Sunny in Pune.", { model: "claude-opus-5" }));
    };
    let ran = 0;
    const r = await quiet(() => ask({
        model: "claude-opus-5-5",
        tools: [{ type: "function", function: { name: "get_weather", description: "The weather of a city.", parameters: { type: "object", properties: { city: { type: "string" } } } } }],
        loadedToolNames: new Set(["get_weather"]),
        toolHandlers: { get_weather: async () => { ran++; return "Sunny, 29 C."; } },
    }));
    assert.equal(r.answer, "Sunny in Pune.");
    assert.equal(ran, 1);
    assert.equal(r.servedModel, "claude-opus-5");
    assert.deepEqual(sent("bedrock").map(modelAsked), ["claude-opus-5-5", "claude-opus-5", "claude-opus-5"]);
    // (the same conversation went to the next model)
    assert.deepEqual(sent("bedrock")[1].body.messages, sent("bedrock")[0].body.messages);
    // (the declined round is counted too: 50 in at Opus 5.5's $4 a million; the rest at Opus 5's prices)
    assert.ok((await spend.bedrockSpentUsd(undefined, { fresh: true })) > 50 * 4 / 1e6);
});

test("on Bedrock every model of the list declining, or a model with no list, ends as a declined request does", async () => {
    fresh();
    onAnthropic = async () => refusal(529, "overloaded_error", "Overloaded");
    onBedrock = async ({ url }) => awsStream(declinedEvents((url.match(/global\.anthropic\.([^/]+)\//) || [])[1]));
    let r = await quiet(() => ask({ model: "claude-fable-5-2" }));
    assert.equal(r.answer, "I can't help with that request.");
    assert.deepEqual(sent("bedrock").map(modelAsked), ["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5", "claude-opus-4-8"]);
    fresh();
    onAnthropic = async () => refusal(529, "overloaded_error", "Overloaded");
    onBedrock = async () => awsStream(declinedEvents("claude-opus-5-6"));
    r = await quiet(() => ask({ model: "claude-opus-5-6" }));
    assert.equal(r.answer, "I can't help with that request.");
    assert.deepEqual(sent("bedrock").map(modelAsked), ["claude-opus-5-6"]);
    assert.deepEqual(cob.bedrockStandIns("claude-haiku-5-5"), []);
});

test("at Anthropic's address a declined request is not asked again by the loop (its server hands it on)", async () => {
    fresh();
    onAnthropic = async () => sse(declinedEvents("claude-opus-5-5"));
    const r = await quiet(() => ask({ model: "claude-opus-5-5" }));
    assert.equal(r.answer, "I can't help with that request.");
    assert.equal(sent("anthropic").length, 1);
    assert.equal(sent("bedrock").length, 0);
});

test("Anthropic's account out of credit, or at its own month limit, moves to Bedrock (the two refusals read in the live log)", async () => {
    for (const said of ["Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.", "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."]) {
        fresh();
        onAnthropic = async () => refusal(400, "invalid_request_error", said);
        onBedrock = async () => awsStream(textEvents("Here on Bedrock"));
        const r = await quiet(() => ask());
        assert.equal(r.answer, "Here on Bedrock");
        assert.equal(r.usage.via, "bedrock");
    }
});
