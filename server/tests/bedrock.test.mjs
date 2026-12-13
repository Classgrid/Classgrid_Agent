// The models on Amazon Bedrock (owner, 2026-12-05). Checked here, with Bedrock, Redis and the database as stand-ins
// (nothing is sent anywhere; the real models are asked by tests/bedrock-live.check.mjs):
//   services/bedrock.service.js
//   - the request: the loop's OpenAI request becomes Bedrock's (one system prompt in front, a later system message
//     as a note, neighbours of one role joined, a tool's result inside the next user message, a call with no result
//     and a result with no call put right, no empty text, pictures as the picture itself, at most 20, none for a
//     text-only model, tool ids Bedrock takes, max_tokens within the model's limit, no temperature where AWS
//     refuses one)
//   - the thinking level each model really has, and what a quick round sends
//   - the answer: Bedrock's binary stream, whole or cut anywhere, becomes the OpenAI stream the loop reads (text,
//     thinking, tool calls, the reason it ended, the usage); a broken stream and a failure inside the stream are errors
//   - Qwen's thinking, written in front of its answer and closed with "</think>", is sent as thinking, also when the
//     tag arrives in pieces; a round with no tag is all answer
//   - bedrockFetch: Bedrock's own refusal comes back with its status; the usage is counted once
//   - the prompt cache: a model that takes cache markers gets one after the fixed front of the system prompt and one
//     after the whole of it, Nova also at the end of the newest message a person wrote (never after a tool's
//     result); Kimi K3 and the models without a cache get none; a request refused over a marker is sent again
//     without them; what was written to the cache is added up by the chat loop, so it is charged at its own price
//   services/bedrock-spend.service.js
//   - a round's cost at AWS's prices; the month's count is the highest of Redis, memory and the database's copy
//   - at the limit nothing is sent; "off" means no limit; Redis away: the count goes on in memory
//   services/llm-stream.js
//   - a Bedrock model at the month's limit: the loop moves to its next model at once, and with none the answer stops
//   - a Bedrock provider is asked through its own fetch, with the model's thinking setting for a quick round
// Run: node --experimental-test-module-mocks --test tests/bedrock.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

process.env.BEDROCK_API_KEY = "test-key";
delete process.env.BEDROCK_MONTHLY_USD_CAP;

// ── Redis and the database: stand-ins ──
const store = new Map();
let redisDown = false;
mock.module("../src/config/redis.js", {
    defaultExport: {
        async get(k) { if (redisDown) throw new Error("Redis is away"); return store.has(k) ? store.get(k) : null; },
        async set(k, v) { if (redisDown) throw new Error("Redis is away"); store.set(k, String(v)); return "OK"; },
        async incrbyfloat(k, v) { if (redisDown) throw new Error("Redis is away"); const n = (Number(store.get(k)) || 0) + Number(v); store.set(k, String(n)); return String(n); },
    },
});
let durableDoc = null;
const durableWrites = [];
mock.module("../src/models/BedrockMonth.js", {
    defaultExport: {
        db: { readyState: 1 },
        updateOne: async (where, change) => { durableWrites.push({ where, change }); return {}; },
        findOne: () => ({ select: () => ({ lean: async () => durableDoc }) }),
    },
});
mock.module("../src/services/cf-neuron-cap.service.js", {
    // (the gate every model without a fetch of its own is sent through: it refuses, but for an address that is not
    // Cloudflare's it passes the request on, as the real one does)
    namedExports: { isCfNeuronCapError: () => false, cfAiFetch: async (url, init) => { if (/aiplatform.googleapis.com/.test(String(url))) return globalThis.fetch(url, init); throw new Error("a Bedrock model must not be sent to the Cloudflare gate"); } },
});

const { toConverseBody, thinkingFields, bedrockToolId, eventStreamMessages, openAiLines, usageFromBedrock, bedrockFetch, bedrockStreamProvider, withoutCacheMarkers, BEDROCK_CHAT_MODELS, BEDROCK_VISION_MODELS, isBedrockModel } = await import("../src/services/bedrock.service.js");
const spend = await import("../src/services/bedrock-spend.service.js");
const { streamChat, noThinkingFor } = await import("../src/services/llm-stream.js");
const { pricesFor } = await import("../src/services/ai-token-pricing.js");

// ── AWS's event stream, written the way AWS writes it ──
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
const event = (type, payload) => frame({ ":event-type": type, ":content-type": "application/json", ":message-type": "event" }, payload);
const bodyOf = (bytes, cuts = []) => {
    const pieces = [];
    let at = 0;
    for (const c of [...cuts, bytes.length]) { if (c > at) pieces.push(bytes.subarray(at, c)); at = Math.max(at, c); }
    return new ReadableStream({ start(controller) { for (const p of pieces) controller.enqueue(new Uint8Array(p)); controller.close(); } });
};
const collect = async (iter) => { const out = []; for await (const x of iter) out.push(x); return out; };
const chunksOf = (lines) => lines.filter((l) => l !== "data: [DONE]\n\n").map((l) => JSON.parse(l.slice(6)));
const textAnswer = (text, usage = { inputTokens: 10, outputTokens: 5, totalTokens: 15 }) => Buffer.concat([
    event("messageStart", { role: "assistant" }),
    event("contentBlockDelta", { contentBlockIndex: 0, delta: { text } }),
    event("contentBlockStop", { contentBlockIndex: 0 }),
    event("messageStop", { stopReason: "end_turn" }),
    event("metadata", { usage }),
]);

// ── The request ──
test("the request: system prompt in front, a later system message as a note, same-role neighbours joined", async () => {
    const body = await toConverseBody({
        max_tokens: 500, temperature: 0.4,
        messages: [
            { role: "system", content: "You are helpful." },
            { role: "system", content: "Today is Saturday." },
            { role: "user", content: "Hello" },
            { role: "user", content: "Are you there?" },
            { role: "assistant", content: "Yes." },
            { role: "system", content: "The user's plan changed." },
            { role: "user", content: "" },
            { role: "user", content: "Good." },
        ],
    });
    assert.deepEqual(body.system, [{ text: "You are helpful." }, { text: "Today is Saturday." }]);
    assert.deepEqual(body.messages.map((m) => m.role), ["user", "assistant", "user"]);
    assert.deepEqual(body.messages[0].content, [{ text: "Hello" }, { text: "Are you there?" }]);
    assert.deepEqual(body.messages[2].content, [{ text: "[System note]\nThe user's plan changed." }, { text: "Good." }]);
    assert.deepEqual(body.inferenceConfig, { maxTokens: 500, temperature: 0.4 });
    assert.equal(body.toolConfig, undefined);
});

test("the request: tool calls and results, in Bedrock's shape and matched", async () => {
    const tools = [{ type: "function", function: { name: "lookup", description: "", parameters: { type: "object", properties: { q: { type: "string" } } } } }];
    const body = await toConverseBody({
        tools,
        messages: [
            { role: "user", content: "Find both." },
            { role: "assistant", content: null, tool_calls: [
                { id: "call_a", type: "function", function: { name: "lookup", arguments: "{\"q\":\"one\"}" } },
                { id: "call_b", type: "function", function: { name: "lookup", arguments: "not json" } },
                { id: "call_c", type: "function", function: { name: "lookup", arguments: "{}" } },
            ] },
            { role: "tool", tool_call_id: "call_a", content: "first" },
            { role: "tool", tool_call_id: "call_b", content: "" },
            { role: "tool", tool_call_id: "call_zzz", content: "from nowhere" },
            { role: "user", content: "And then?" },
        ],
    });
    assert.deepEqual(body.messages.map((m) => m.role), ["user", "assistant", "user"]);
    const [, asked, given] = body.messages;
    assert.deepEqual(asked.content.map((b) => b.toolUse.input), [{ q: "one" }, { input: "not json" }, {}]);
    // (the results first: the one that was missing is made, the one from nowhere is text, then the user's words)
    assert.deepEqual(given.content, [
        { toolResult: { toolUseId: "call_c", content: [{ text: "(no result was kept for this call)" }] } },
        { toolResult: { toolUseId: "call_a", content: [{ text: "first" }] } },
        { toolResult: { toolUseId: "call_b", content: [{ text: "(no output)" }] } },
        { text: "[Result of an earlier tool call]\nfrom nowhere" },
        { text: "And then?" },
    ]);
    assert.deepEqual(body.toolConfig.tools[0].toolSpec, { name: "lookup", description: "lookup", inputSchema: { json: tools[0].function.parameters } });
});

test("the request: a conversation that ends on a tool call, and one with no tools any more", async () => {
    const ends = await toConverseBody({ tools: [{ type: "function", function: { name: "t", parameters: {} } }], messages: [{ role: "assistant", content: "hm", tool_calls: [{ id: "x1", function: { name: "t", arguments: "{}" } }] }] });
    assert.deepEqual(ends.messages.map((m) => m.role), ["user", "assistant", "user"]);
    assert.deepEqual(ends.messages[2].content, [{ toolResult: { toolUseId: "x1", content: [{ text: "(no result was kept for this call)" }] } }]);
    const plain = await toConverseBody({ messages: [{ role: "user", content: "q" }, { role: "assistant", content: "", tool_calls: [{ id: "x1", function: { name: "t", arguments: "{\"a\":1}" } }] }, { role: "tool", tool_call_id: "x1", content: "done" }] });
    assert.equal(plain.toolConfig, undefined);
    assert.deepEqual(plain.messages[1].content, [{ text: "[Earlier tool call: t {\"a\":1}]" }]);
    assert.deepEqual(plain.messages[2].content, [{ text: "[Result of an earlier tool call]\ndone" }]);
});

test("the request: tool ids Bedrock takes, the same new id every time", () => {
    assert.equal(bedrockToolId("tooluse_Ab-12"), "tooluse_Ab-12");
    const odd = bedrockToolId("chatcmpl-tool-9f3a:01.x");
    assert.match(odd, /^[a-zA-Z0-9_-]{1,64}$/);
    assert.equal(odd, bedrockToolId("chatcmpl-tool-9f3a:01.x"));
    assert.notEqual(odd, bedrockToolId("chatcmpl-tool-9f3a:01.y"));
    assert.match(bedrockToolId("x".repeat(200)), /^[a-zA-Z0-9_-]{1,64}$/);
    assert.match(bedrockToolId(""), /^[a-zA-Z0-9_-]{1,64}$/);
    assert.equal(bedrockToolId("FlDtbtSFU", true), "FlDtbtSFU");
    assert.match(bedrockToolId("call_1", true), /^[a-zA-Z0-9]{9}$/);
    assert.equal(bedrockToolId("call_1", true), bedrockToolId("call_1", true));
});

test("the request: pictures go as the picture, the newest 20, and none to a text-only model", async () => {
    const png = "data:image/png;base64,AAAA";
    const one = await toConverseBody({ messages: [{ role: "user", content: [{ type: "text", text: "look" }, { type: "image_url", image_url: { url: png } }, { type: "image_url", image_url: { url: "data:image/bmp;base64,AAAA" } }, { type: "image_url", image_url: { url: "ftp://x/y.png" } }] }] });
    assert.deepEqual(one.messages[0].content[1], { image: { format: "png", source: { bytes: "AAAA" } } });
    assert.match(one.messages[0].content[2].text, /could not be read/);
    assert.match(one.messages[0].content[3].text, /could not be read/);
    const many = await toConverseBody({ messages: [{ role: "user", content: Array.from({ length: 23 }, () => ({ type: "image_url", image_url: { url: png } })) }] });
    const blocks = many.messages[0].content;
    assert.equal(blocks.filter((b) => b.image).length, 20);
    assert.ok(blocks.slice(0, 3).every((b) => /older picture/.test(b.text || "")), "the three oldest are the ones left out");
    const blind = await toConverseBody({ messages: [{ role: "user", content: [{ type: "text", text: "look" }, { type: "image_url", image_url: { url: png } }] }] }, { blind: true });
    assert.equal(blind.messages[0].content.filter((b) => b.image).length, 0);
    assert.match(blind.messages[0].content[1].text, /cannot see pictures/);
});

test("the request: the model's limits (max_tokens, temperature) and its thinking setting", async () => {
    const messages = [{ role: "user", content: "hi" }];
    assert.equal((await toConverseBody({ messages, max_tokens: 200000 }, { maxOutput: 60000 })).inferenceConfig.maxTokens, 60000);
    assert.equal((await toConverseBody({ messages, max_tokens: 800 }, { maxOutput: 60000 })).inferenceConfig.maxTokens, 800);
    assert.equal((await toConverseBody({ messages, max_tokens: 800, temperature: 0.7 }, { noTemperature: true })).inferenceConfig.temperature, undefined);
    assert.equal((await toConverseBody({ messages, temperature: 1.7 })).inferenceConfig.temperature, 1);
    const bare = await toConverseBody({ messages, max_tokens: 800, temperature: 0.7 }, { thinking: thinkingFields("nova", "high") });
    assert.equal(bare.inferenceConfig, undefined, "AWS refuses maxTokens and temperature beside Nova's high");
    assert.deepEqual(bare.additionalModelRequestFields, { reasoningConfig: { type: "enabled", maxReasoningEffort: "high" } });
});

test("the thinking level each model has", () => {
    const f = (style, level) => thinkingFields(style, level).fields;
    assert.deepEqual(["none", "low", "", "high", "xhigh", "max"].map((l) => f("kimi-k3", l)?.reasoning_effort ?? null), ["none", "low", null, "high", "high", "high"]);
    assert.deepEqual(["none", "low", "", "high", "max"].map((l) => f("on-off", l)?.reasoning_effort ?? null), [null, null, null, "high", "high"]);
    assert.deepEqual(["none", "low", "", "high", "max"].map((l) => f("nova", l)?.reasoningConfig?.maxReasoningEffort ?? null), [null, "low", "medium", "high", "high"]);
    assert.equal(thinkingFields("qwen", "high").tail, true);
    assert.equal(thinkingFields("qwen", "").tail, false);
    assert.equal(thinkingFields("nova", "").bare, false);
    assert.deepEqual(thinkingFields(undefined, "max"), { fields: null }, "a model with no thinking level (Ergo 1.0) is sent none");
    // GPT: reasoning.effort, with the summary that makes AWS send the thinking's text; "none" and "max" only where
    // the model takes them
    const gpt = (id, level) => thinkingFields("gpt", level, BEDROCK_CHAT_MODELS.get(id)).fields;
    assert.deepEqual(gpt("gpt-6-luna", ""), { reasoning: { effort: "medium", summary: "auto" } });
    assert.deepEqual(["none", "low", "", "high", "xhigh", "max"].map((l) => gpt("gpt-6-luna", l).reasoning.effort), ["none", "low", "medium", "high", "xhigh", "max"]);
    assert.deepEqual(["none", "low", "max"].map((l) => gpt("gpt-6.2-sol", l).reasoning.effort), ["low", "low", "max"], "GPT-6.2 Sol refuses none");
    assert.deepEqual(["none", "xhigh", "max"].map((l) => gpt("gpt-5.4", l).reasoning.effort), ["none", "xhigh", "xhigh"], "GPT-5.4 refuses max");
    for (const id of ["gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-sol", "gpt-6-astra"]) assert.equal(gpt(id, "none").reasoning.effort, "low");
    // Grok: low, medium and high; it cannot stop thinking
    assert.deepEqual(["none", "low", "", "high", "xhigh", "max"].map((l) => thinkingFields("grok", l).fields.reasoning.effort), ["low", "low", "medium", "high", "high", "high"]);
    // Claude on Bedrock (ready, no row): adaptive thinking, an effort beside it, nothing for a quick round
    assert.deepEqual(thinkingFields("claude", "none"), { fields: null });
    assert.deepEqual(thinkingFields("claude", "").fields, { thinking: { type: "adaptive" } });
    assert.deepEqual(thinkingFields("claude", "max").fields, { thinking: { type: "adaptive" }, output_config: { effort: "high" } });
    assert.deepEqual(thinkingFields("claude", "low").fields, { thinking: { type: "adaptive" }, output_config: { effort: "low" } });
    // (the list itself: each model with a price of its own, every one but Ergo 1.0 reading pictures; Qwen3 VL 235B
    // was taken out on 2026-12-05, owner: "remove all Qwen models"; Grok and GPT came on 2026-12-11, owner: "add now
    // all Grok and GPT models", "not GPT-OSS")
    const GROK_AND_GPT = ["grok-4.7", "grok-4.6", "gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-sol", "gpt-6.1-terra", "gpt-6-astra", "gpt-6-sol", "gpt-6-luna", "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna", "gpt-5.5", "gpt-5.4"];
    assert.deepEqual([...BEDROCK_CHAT_MODELS.keys()], ["kimi-k3", "kimi-k2.5", "nova-2-lite", "ergo-1.0", ...GROK_AND_GPT]);
    assert.deepEqual(BEDROCK_VISION_MODELS, ["kimi-k3", "kimi-k2.5", "nova-2-lite", ...GROK_AND_GPT]);
    assert.ok(![...BEDROCK_CHAT_MODELS.keys()].some((id) => /oss/i.test(id)), "no GPT-OSS");
    // (a model is called by its inference profile, never by the plain id, and AWS refuses a temperature for each)
    for (const id of GROK_AND_GPT) {
        const m = BEDROCK_CHAT_MODELS.get(id);
        assert.match(m.callId, /^(global|us)\.(openai|xai)\./, `${id} is called by an inference profile`);
        assert.equal(m.noTemperature, true);
        // (the ten GPT 6.x and 5.6 models take cache markers; GPT 5.5, GPT 5.4 and Grok refuse one)
        assert.equal(m.cache, /^gpt-(6|5\.6)/.test(id) ? "markers" : undefined, `${id}: its cache markers`);
        assert.equal(m.newestMarker, undefined, `${id}: a round reads the ones before it by itself`);
    }
    assert.equal(BEDROCK_CHAT_MODELS.get("gpt-6.3-astra").callId, "global.openai.gpt-6.3-astra");
    assert.equal(BEDROCK_CHAT_MODELS.get("gpt-6.3-astra").maxOutput, 130000);
    assert.deepEqual(["input", "output", "cacheRead", "cacheWrite"].map((key) => pricesFor("gpt-6.3-astra")[key]), [8, 40, 0.4, 10]);
    assert.equal(BEDROCK_CHAT_MODELS.get("gpt-5.5").callId, "us.openai.gpt-5.5", "the id AWS lists a price for");
    assert.notEqual(pricesFor("qwen3-vl-235b"), pricesFor("@cf/deepseek-ai/deepseek-v4-pro-0813"), "its price row stays for the usage history");
    const main = pricesFor("@cf/deepseek-ai/deepseek-v4-pro-0813");
    for (const id of BEDROCK_CHAT_MODELS.keys()) assert.notEqual(pricesFor(id), main, `${id} has its own price row`);
    assert.ok(isBedrockModel("kimi-k3") && !isBedrockModel("@cf/moonshotai/kimi-k2.6") && !isBedrockModel(undefined));
});

// ── The answer ──
test("the answer: Bedrock's stream becomes the OpenAI stream, however the bytes are cut", async () => {
    const bytes = Buffer.concat([
        event("messageStart", { role: "assistant" }),
        event("contentBlockDelta", { contentBlockIndex: 0, delta: { reasoningContent: { text: "Let me think." } } }),
        event("contentBlockDelta", { contentBlockIndex: 1, delta: { text: "Looking " } }),
        event("contentBlockDelta", { contentBlockIndex: 1, delta: { text: "it up. \u{1F600}" } }),
        event("contentBlockStart", { contentBlockIndex: 2, start: { toolUse: { toolUseId: "tooluse_1", name: "lookup" } } }),
        event("contentBlockDelta", { contentBlockIndex: 2, delta: { toolUse: { input: "{\"q\":" } } }),
        event("contentBlockDelta", { contentBlockIndex: 2, delta: { toolUse: { input: "\"one\"}" } } }),
        event("contentBlockStart", { contentBlockIndex: 3, start: { toolUse: { toolUseId: "tooluse_2", name: "lookup" } } }),
        event("contentBlockDelta", { contentBlockIndex: 3, delta: { toolUse: { input: "{}" } } }),
        event("messageStop", { stopReason: "tool_use" }),
        event("metadata", { usage: { inputTokens: 100, outputTokens: 40, totalTokens: 140 }, metrics: { latencyMs: 5 } }),
    ]);
    const read = async (cuts) => {
        let usage = null;
        const lines = await collect(openAiLines(eventStreamMessages(bodyOf(bytes, cuts)), { model: "kimi-k3", onUsage: (u) => { usage = u; } }));
        assert.equal(lines[lines.length - 1], "data: [DONE]\n\n");
        const chunks = chunksOf(lines);
        const calls = [];
        let text = "", thought = "", finish = null, last = null;
        for (const c of chunks) {
            if (c.usage) last = c.usage;
            const d = c.choices[0]?.delta;
            if (c.choices[0]?.finish_reason) finish = c.choices[0].finish_reason;
            if (!d) continue;
            text += d.content || ""; thought += d.reasoning_content || "";
            for (const tc of d.tool_calls || []) { const call = (calls[tc.index] ??= { id: "", name: "", args: "" }); call.id ||= tc.id || ""; call.name += tc.function?.name || ""; call.args += tc.function?.arguments || ""; }
        }
        return { text, thought, finish, calls, last, usage };
    };
    const whole = await read([]);
    assert.equal(whole.text, "Looking it up. \u{1F600}");
    assert.equal(whole.thought, "Let me think.");
    assert.equal(whole.finish, "tool_calls");
    assert.deepEqual(whole.calls, [{ id: "tooluse_1", name: "lookup", args: "{\"q\":\"one\"}" }, { id: "tooluse_2", name: "lookup", args: "{}" }]);
    assert.deepEqual(whole.last, { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 });
    assert.deepEqual(whole.usage, whole.last);
    // (cut after every single byte, and at a few uneven places)
    assert.deepEqual(await read(Array.from({ length: bytes.length - 1 }, (_, i) => i + 1)), whole);
    assert.deepEqual(await read([3, 11, 12, 13, 97, 98, 400]), whole);
});

test("the answer: a broken stream and a failure inside the stream are errors", async () => {
    const good = textAnswer("hello");
    const bad = Buffer.from(good); bad[9] ^= 0xff; // (the first message's prelude check no longer fits)
    await assert.rejects(collect(eventStreamMessages(bodyOf(bad))), /could not be read/);
    await assert.rejects(collect(eventStreamMessages(bodyOf(good.subarray(0, good.length - 7)))), /ended in the middle/);
    const failing = Buffer.concat([event("messageStart", { role: "assistant" }), frame({ ":exception-type": "throttlingException", ":message-type": "exception" }, { message: "Too many requests" })]);
    await assert.rejects(collect(openAiLines(eventStreamMessages(bodyOf(failing)))), (e) => /throttlingException: Too many requests/.test(e.message) && e.rateLimited === true);
    const model = Buffer.concat([frame({ ":exception-type": "modelStreamErrorException", ":message-type": "exception" }, { message: "The model broke" })]);
    await assert.rejects(collect(openAiLines(eventStreamMessages(bodyOf(model)))), (e) => /modelStreamErrorException/.test(e.message) && !e.rateLimited);
});

test("the answer: the usage as the loop counts it, cache reads inside the input", () => {
    assert.deepEqual(usageFromBedrock({ inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 900, cacheWriteInputTokens: 50 }), { prompt_tokens: 1050, completion_tokens: 20, total_tokens: 1070, cache_read_input_tokens: 900, cache_creation_input_tokens: 50 });
    assert.deepEqual(usageFromBedrock({ inputTokens: 7, outputTokens: 3, cacheReadInputTokens: 0 }), { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 });
});

test("Qwen's thinking: up to a lone </think> it is thinking, after it the answer", async () => {
    const run = async (pieces) => {
        const bytes = Buffer.concat([event("messageStart", { role: "assistant" }), ...pieces.map((text) => event("contentBlockDelta", { contentBlockIndex: 0, delta: { text } })), event("messageStop", { stopReason: "end_turn" })]);
        const chunks = chunksOf(await collect(openAiLines(eventStreamMessages(bodyOf(bytes)), { thinkingTail: true })));
        return { thought: chunks.map((c) => c.choices[0]?.delta?.reasoning_content || "").join(""), text: chunks.map((c) => c.choices[0]?.delta?.content || "").join("") };
    };
    assert.deepEqual(await run(["Okay, 17 minus 8 is 9.", " So 22.\n</think>\n\n22"]), { thought: "Okay, 17 minus 8 is 9. So 22.\n", text: "22" });
    // (the tag in pieces, one letter at a time)
    assert.deepEqual(await run(["So 22.", "<", "/", "t", "h", "i", "n", "k", ">", "\n\n", "The answer", " is 22."]), { thought: "So 22.", text: "The answer is 22." });
    // (a "<" that is not the tag stays in the thinking)
    assert.deepEqual(await run(["a < b and a </t", "able> c</think>ok"]), { thought: "a < b and a </table> c", text: "ok" });
    // (no tag at all: the model did not think; what it wrote is the answer, whole)
    const none = await run(["The answer", " is 22."]);
    assert.equal(none.text, "The answer is 22.");
    // (without the setting nothing is touched)
    const plain = chunksOf(await collect(openAiLines(eventStreamMessages(bodyOf(textAnswer("x</think>y"))))));
    assert.equal(plain.map((c) => c.choices[0]?.delta?.content || "").join(""), "x</think>y");
});

test("Nova's thinking: AWS sends \"[REDACTED].\" in its place, and that is not shown as thinking", async () => {
    const bytes = Buffer.concat([
        event("messageStart", { role: "assistant" }),
        event("contentBlockDelta", { contentBlockIndex: 0, delta: { reasoningContent: { text: "[REDACTED]" } } }),
        event("contentBlockDelta", { contentBlockIndex: 0, delta: { reasoningContent: { text: "." } } }),
        event("contentBlockDelta", { contentBlockIndex: 1, delta: { text: "391" } }),
        event("messageStop", { stopReason: "end_turn" }),
    ]);
    const read = async (opts) => {
        const chunks = chunksOf(await collect(openAiLines(eventStreamMessages(bodyOf(bytes)), opts)));
        return { thought: chunks.map((c) => c.choices[0]?.delta?.reasoning_content || "").join(""), text: chunks.map((c) => c.choices[0]?.delta?.content || "").join("") };
    };
    assert.deepEqual(await read({ hideThinking: true }), { thought: "", text: "391" });
    assert.deepEqual(await read({}), { thought: "[REDACTED].", text: "391" });
    assert.equal(BEDROCK_CHAT_MODELS.get("nova-2-lite").hiddenThinking, true);
    assert.ok([...BEDROCK_CHAT_MODELS].filter(([id]) => id !== "nova-2-lite").every(([, m]) => !m.hiddenThinking));
});

// ── bedrockFetch, the month's count and the limit ──
const realFetch = globalThis.fetch;
let upstream = []; // what Bedrock answers, one entry per request
const sentToBedrock = [];
function standInForBedrock() {
    globalThis.fetch = async (url, init) => {
        sentToBedrock.push({ url: String(url), auth: init.headers.Authorization, body: JSON.parse(init.body) });
        const next = upstream.shift();
        if (!next) throw new Error("no answer prepared");
        if (next.status) return new Response(JSON.stringify({ message: next.message }), { status: next.status });
        // (an answer that is cut: these bytes arrive, then nothing more until the request is stopped)
        if (next.cutAfter) {
            return new Response(new ReadableStream({
                start(controller) {
                    controller.enqueue(new Uint8Array(next.cutAfter));
                    init.signal?.addEventListener("abort", () => controller.error(init.signal.reason || new Error("stopped")), { once: true });
                },
            }), { status: 200 });
        }
        return new Response(bodyOf(next), { status: 200 });
    };
}
const reset = () => { store.clear(); redisDown = false; durableDoc = null; durableWrites.length = 0; upstream = []; sentToBedrock.length = 0; spend.forgetBedrockCounts(); delete process.env.BEDROCK_MONTHLY_USD_CAP; standInForBedrock(); };
const month = spend.utcMonth();
const openAi = (model, extra = {}) => ({ method: "POST", body: JSON.stringify({ model, messages: [{ role: "user", content: "hi" }], max_tokens: 900, temperature: 0.7, stream: true, ...extra }) });

test("bedrockFetch: the request Bedrock gets, the stream the loop gets, the usage counted once", async (t) => {
    t.after(() => { globalThis.fetch = realFetch; });
    reset();
    upstream = [textAnswer("hello", { inputTokens: 1000000, outputTokens: 1000000, totalTokens: 2000000 })];
    const res = await bedrockFetch("ignored", openAi("nova-2-lite", { reasoning_effort: "low" }));
    assert.equal(res.status, 200);
    const said = await res.text();
    assert.match(said, /"content":"hello"/);
    assert.match(said, /data: \[DONE\]\n\n$/);
    assert.equal(sentToBedrock.length, 1);
    assert.equal(sentToBedrock[0].url, "https://bedrock-runtime.us-east-1.amazonaws.com/model/global.amazon.nova-2-lite-v1%3A0/converse-stream");
    assert.equal(sentToBedrock[0].auth, "Bearer test-key");
    assert.deepEqual(sentToBedrock[0].body.additionalModelRequestFields, { reasoningConfig: { type: "enabled", maxReasoningEffort: "low" } });
    assert.deepEqual(sentToBedrock[0].body.inferenceConfig, { maxTokens: 900, temperature: 0.7 });
    await new Promise((r) => setTimeout(r, 20));
    // (a million tokens in and a million out, at Nova 2 Lite's prices: 0.30 + 2.50)
    assert.ok(Math.abs(Number(store.get(`bedrock:usd:${month}`)) - 2.8) < 1e-6, "the month's count has this answer's cost");
    assert.ok(Math.abs((await spend.bedrockSpentUsd(month, { fresh: true })) - 2.8) < 1e-6);
});

test("bedrockFetch: a quick round, a model with no temperature, an unknown model, Bedrock's own refusal", async (t) => {
    t.after(() => { globalThis.fetch = realFetch; });
    reset();
    upstream = [textAnswer("a"), textAnswer("b"), { status: 429, message: "Too many requests, please wait before trying again." }];
    await (await bedrockFetch("", openAi("kimi-k3", { reasoning_effort: "none" }))).text();
    assert.deepEqual(sentToBedrock[0].body.additionalModelRequestFields, { reasoning_effort: "none" });
    assert.deepEqual(sentToBedrock[0].body.inferenceConfig, { maxTokens: 900 }, "AWS refuses a temperature for Kimi K3");
    await (await bedrockFetch("", openAi("kimi-k2.5", { reasoning_effort: "high", chat_template_kwargs: { thinking: false } }))).text();
    assert.equal(sentToBedrock[1].body.additionalModelRequestFields, undefined, "the older no-thinking switch is a quick round too");
    const refused = await bedrockFetch("", openAi("ergo-1.0"));
    assert.equal(refused.status, 429);
    assert.match(await refused.text(), /Too many requests/);
    assert.equal((await bedrockFetch("", openAi("gpt-7"))).status, 404);
    assert.equal(sentToBedrock.length, 3, "an unknown model is never sent");
});

test("the month's count: a round's cost, and the highest of Redis, memory and the database's copy", async () => {
    reset();
    assert.ok(Math.abs(spend.bedrockUsd("kimi-k3", { prompt_tokens: 1000000, completion_tokens: 1000000 }) - 18) < 1e-9);
    // (cache reads at the cache price: 0.30 a million for Kimi K3, inside prompt_tokens)
    assert.ok(Math.abs(spend.bedrockUsd("kimi-k3", { prompt_tokens: 1000000, completion_tokens: 0, cache_read_input_tokens: 1000000 }) - 0.3) < 1e-9);
    assert.equal(spend.bedrockUsd("kimi-k3", null), 0);
    await spend.countBedrockUsage("kimi-k2.5", { prompt_tokens: 1000000, completion_tokens: 0 }, month);
    assert.ok(Math.abs((await spend.bedrockSpentUsd(month, { fresh: true })) - 0.6) < 1e-6);
    assert.equal(durableWrites.length, 1, "the database's copy is written");
    assert.deepEqual(durableWrites[0].where, { month });
    // (Redis lost its count: this process still knows it)
    store.clear();
    assert.ok(Math.abs((await spend.bedrockSpentUsd(month, { fresh: true })) - 0.6) < 1e-6);
    // (a new process, an empty Redis: the database's copy is the count)
    spend.forgetBedrockCounts();
    durableDoc = { usd: 42.5 };
    assert.equal(await spend.bedrockSpentUsd(month, { fresh: true }), 42.5);
    // (Redis away: the count goes on in memory and nothing throws)
    redisDown = true;
    await spend.countBedrockUsage("kimi-k2.5", { prompt_tokens: 1000000, completion_tokens: 0 }, month);
    assert.ok(Math.abs((await spend.bedrockSpentUsd(month, { fresh: true })) - 43.1) < 1e-6);
    // (Redis back with an old count: it is put right at the next count)
    redisDown = false;
    store.set(`bedrock:usd:${month}`, "1");
    await spend.countBedrockUsage("kimi-k2.5", { prompt_tokens: 1000000, completion_tokens: 0 }, month);
    assert.ok(Math.abs(Number(store.get(`bedrock:usd:${month}`)) - 43.7) < 1e-6);
});

test("Grok and GPT: AWS's prices, and a GPT request above 272,000 input tokens at the long rates, that request only", async (t) => {
    t.after(() => { globalThis.fetch = realFetch; });
    reset();
    const M = 1000000;
    assert.ok(Math.abs(spend.bedrockUsd("grok-4.7", { prompt_tokens: 100000, completion_tokens: 100000 }) - 0.8) < 1e-9);
    assert.ok(Math.abs(spend.bedrockUsd("gpt-6-luna", { prompt_tokens: 200000, completion_tokens: 200000 }) - 0.12) < 1e-9);
    assert.ok(Math.abs(spend.bedrockUsd("gpt-6.2-sol", { prompt_tokens: 100000, completion_tokens: 0, cache_read_input_tokens: 100000 }) - 0.01) < 1e-9, "a cache read at its own price");
    assert.ok(Math.abs(spend.bedrockUsd("gpt-6.2-sol", { prompt_tokens: 100000, completion_tokens: 0, cache_creation_input_tokens: 100000 }) - 0.25) < 1e-9, "and a cache write");
    assert.ok(Math.abs(spend.bedrockUsd("gpt-5.4", { prompt_tokens: 100000, completion_tokens: 0, cache_creation_input_tokens: 100000 }) - 0.275) < 1e-9, "no cache write price listed: the input's");
    // (one request of 300,000 tokens: the long rates for all of it, 4 in and 15 out for GPT-6.2 Sol)
    assert.ok(Math.abs(spend.bedrockUsd("gpt-6.2-sol", { prompt_tokens: 300000, completion_tokens: 100000 }) - (0.3 * 4 + 0.1 * 15)) < 1e-9);
    assert.ok(Math.abs(spend.bedrockUsd("grok-4.7", { prompt_tokens: 300000, completion_tokens: 0 }) - 0.6) < 1e-9, "Grok has no long rate");
    // (an answer's total: only its long part at the long rates)
    const total = { prompt_tokens: 400000, completion_tokens: 20000, long: { prompt_tokens: 300000, completion_tokens: 10000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
    assert.ok(Math.abs(spend.bedrockUsd("gpt-6.2-sol", total) - ((100000 * 2 + 10000 * 10 + 300000 * 4 + 10000 * 15) / M)) < 1e-9);
    const { chargeableTokens } = await import("../src/services/ai-token-pricing.js");
    const flat = chargeableTokens({ prompt_tokens: 400000, completion_tokens: 20000 }, "gpt-6.2-sol");
    assert.ok(chargeableTokens(total, "gpt-6.2-sol") > flat, "the person's credits too");
    assert.equal(flat, Math.round(400000 * (2 / 1.32) + 20000 * (10 / 3.96)), "short rounds that add up past the mark are not long");

    // The chat loop: three rounds of one answer, the middle one long. Only it is kept apart.
    const { roundUsage, addLongUsage } = await import("../src/services/llm-stream.js");
    assert.equal(roundUsage({ prompt_tokens: 272000, completion_tokens: 5 }, "gpt-6.2-sol").long, undefined, "at the mark is not above it");
    assert.deepEqual(roundUsage({ prompt_tokens: 272001, completion_tokens: 5, cache_read_input_tokens: 9 }, "gpt-6.2-sol").long, { prompt_tokens: 272001, completion_tokens: 5, cache_read_input_tokens: 9, cache_creation_input_tokens: 0 });
    assert.equal(roundUsage({ prompt_tokens: 900000, completion_tokens: 5 }, "grok-4.7").long, undefined);
    assert.equal(roundUsage({ prompt_tokens: 900000, completion_tokens: 5 }, "kimi-k3").long, undefined);
    const sum = {};
    addLongUsage(sum, roundUsage({ prompt_tokens: 10, completion_tokens: 1 }, "gpt-6.2-sol"));
    assert.equal(sum.long, undefined);
    addLongUsage(sum, roundUsage({ prompt_tokens: 300000, completion_tokens: 7 }, "gpt-6.2-sol"));
    addLongUsage(sum, roundUsage({ prompt_tokens: 300001, completion_tokens: 3 }, "gpt-6.2-sol"));
    assert.deepEqual(sum.long, { prompt_tokens: 600001, completion_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });

    // Through the loop itself: a GPT answer of three rounds, the middle one long
    const toolRound = (id, usage) => Buffer.concat([
        event("messageStart", { role: "assistant" }),
        event("contentBlockStart", { contentBlockIndex: 0, start: { toolUse: { toolUseId: id, name: "lookup" } } }),
        event("contentBlockDelta", { contentBlockIndex: 0, delta: { toolUse: { input: "{}" } } }),
        event("messageStop", { stopReason: "tool_use" }),
        event("metadata", { usage }),
    ]);
    upstream = [
        toolRound("tooluse_1", { inputTokens: 1000, outputTokens: 10, totalTokens: 1010 }),
        toolRound("tooluse_2", { inputTokens: 100, cacheReadInputTokens: 299900, cacheWriteInputTokens: 500, outputTokens: 20, totalTokens: 300520 }),
        textAnswer("done", { inputTokens: 2000, outputTokens: 30, totalTokens: 2030 }),
    ];
    const rounds = [];
    const r = await streamChat({ provider: bedrockStreamProvider("gpt-6.2-sol"), messages: [{ role: "user", content: "go" }], tools: [{ type: "function", function: { name: "lookup", description: "Looks up", parameters: { type: "object", properties: {} } } }], toolHandlers: { lookup: async () => "ok" }, maxTokens: 500, temperature: 0.7, maxToolDepth: 5, timeoutMs: 5000, onRoundUsage: (u) => rounds.push(u) });
    assert.equal(r.answer, "done");
    assert.equal(sentToBedrock[0].url, "https://bedrock-runtime.us-east-1.amazonaws.com/model/global.openai.gpt-6.2-sol/converse-stream");
    assert.deepEqual(sentToBedrock[0].body.additionalModelRequestFields, { reasoning: { effort: "medium", summary: "auto" } });
    assert.equal(sentToBedrock[0].body.inferenceConfig.temperature, undefined, "AWS refuses a temperature for GPT");
    assert.deepEqual(rounds.map((u) => !!u.long), [false, true, false], "the round's own usage says it was long, for the live meter");
    assert.deepEqual(r.usage.long, { prompt_tokens: 300500, completion_tokens: 20, cache_read_input_tokens: 299900, cache_creation_input_tokens: 500 });
    assert.equal(r.usage.prompt_tokens, 303500);
    assert.equal(r.usage.cache_creation_input_tokens, 500);
    // (the month's count, round by round: 1,000 in and 10 out, then the long round at the long rates, then 2,000 and 30)
    await new Promise((res) => setTimeout(res, 20));
    const counted = (1000 * 2 + 10 * 10 + (100 * 4 + 299900 * 0.2 + 500 * 5 + 20 * 15) + 2000 * 2 + 30 * 10) / M;
    assert.ok(Math.abs((await spend.bedrockSpentUsd(month, { fresh: true })) - counted) < 1e-6, "the month's count prices the long round as AWS does");
    assert.ok(Math.abs(spend.bedrockUsd("gpt-6.2-sol", r.usage) - counted) < 1e-9, "and the answer's total says the same");
});

test("the limit: 150 dollars unless set, off means none, and at the limit nothing is sent", async (t) => {
    t.after(() => { globalThis.fetch = realFetch; });
    reset();
    assert.equal(spend.bedrockCapUsd(), 150);
    process.env.BEDROCK_MONTHLY_USD_CAP = "40";
    assert.equal(spend.bedrockCapUsd(), 40);
    process.env.BEDROCK_MONTHLY_USD_CAP = "not a number";
    assert.equal(spend.bedrockCapUsd(), 150);
    process.env.BEDROCK_MONTHLY_USD_CAP = "off";
    assert.equal(spend.bedrockCapUsd(), Infinity);
    delete process.env.BEDROCK_MONTHLY_USD_CAP;

    store.set(`bedrock:usd:${month}`, "149.99");
    assert.equal(await spend.bedrockCapReached(month), false);
    upstream = [textAnswer("under the limit", { inputTokens: 100000, outputTokens: 0, totalTokens: 100000 })];
    await (await bedrockFetch("", openAi("kimi-k2.5"))).text(); // (0.06 dollars: the month is now over 150)
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(await spend.bedrockCapReached(month), true);
    await assert.rejects(bedrockFetch("", openAi("kimi-k2.5")), (e) => spend.isBedrockCapError(e) && e.spendCapped === true);
    assert.equal(sentToBedrock.length, 1, "nothing is sent once the limit is reached");
    // (another month starts at nothing)
    assert.equal(await spend.bedrockCapReached("2099-01"), false);
    process.env.BEDROCK_MONTHLY_USD_CAP = "off";
    assert.equal(await spend.bedrockCapReached(month), false);
});

// ── The prompt cache ──
const CP = { cachePoint: { type: "default" } };
const marksIn = (body) => [...(body.system || []), ...body.messages.flatMap((m) => m.content)].filter((b) => b.cachePoint).length;

test("the cache markers: after the fixed front and after the whole system prompt; none when the model takes none", async () => {
    const fixed = "FIXED RULES. ".repeat(20);
    const personal = "\n--- USER CONTEXT ---\nVerified Name: Asha";
    const req = { system_cache_boundary: fixed.length, messages: [{ role: "system", content: fixed + personal }, { role: "user", content: "hi" }] };
    const marked = await toConverseBody(req, { cacheMarkers: true });
    assert.deepEqual(marked.system, [{ text: fixed }, CP, { text: personal }, CP]);
    assert.deepEqual(marked.messages, [{ role: "user", content: [{ text: "hi" }] }]);
    // (no fixed front given, or one that is not inside the text: the system prompt is one part)
    for (const boundary of [undefined, 0, -5, fixed.length + personal.length, 99999, "x"]) {
        const one = await toConverseBody({ ...req, system_cache_boundary: boundary }, { cacheMarkers: true });
        assert.deepEqual(one.system, [{ text: fixed + personal }, CP], `boundary ${boundary}`);
    }
    // (a second system message stays behind the split one, and the marker is after everything)
    const two = await toConverseBody({ ...req, messages: [req.messages[0], { role: "system", content: "Today is Saturday." }, req.messages[1]] }, { cacheMarkers: true });
    assert.deepEqual(two.system, [{ text: fixed }, CP, { text: personal }, { text: "Today is Saturday." }, CP]);
    // (a model that takes no markers gets the request as before, the boundary ignored)
    const plain = await toConverseBody(req);
    assert.deepEqual(plain.system, [{ text: fixed + personal }]);
    assert.equal(marksIn(plain), 0);
    // (no system prompt: no marker)
    assert.equal(marksIn(await toConverseBody({ messages: [{ role: "user", content: "hi" }] }, { cacheMarkers: true })), 0);
});

test("the cache markers: Nova's one at the end of the newest message a person wrote, never after a tool's result", async () => {
    const tools = [{ type: "function", function: { name: "lookup", parameters: {} } }];
    const first = await toConverseBody({ tools, messages: [{ role: "system", content: "S" }, { role: "user", content: "What is the code?" }] }, { cacheMarkers: true, newestMarker: true });
    assert.deepEqual(first.messages[0].content, [{ text: "What is the code?" }, CP]);
    // (a tool round: the marker stays on the person's message, the tool's result has none)
    const round = await toConverseBody({ tools, messages: [
        { role: "system", content: "S" },
        { role: "user", content: "What is the code?" },
        { role: "assistant", content: "Let me look.", tool_calls: [{ id: "t1", function: { name: "lookup", arguments: "{}" } }] },
        { role: "tool", tool_call_id: "t1", content: "4417" },
    ] }, { cacheMarkers: true, newestMarker: true });
    assert.deepEqual(round.messages[0].content, [{ text: "What is the code?" }, CP]);
    assert.deepEqual(round.messages[2].content, [{ toolResult: { toolUseId: "t1", content: [{ text: "4417" }] } }]);
    assert.equal(marksIn(round), 2, "one after the system prompt, one on the newest message: under Nova's four");
    // (a later turn: only the newest of the person's messages has it)
    const later = await toConverseBody({ messages: [{ role: "system", content: "S" }, { role: "user", content: "one" }, { role: "assistant", content: "ok" }, { role: "user", content: "two" }] }, { cacheMarkers: true, newestMarker: true });
    assert.deepEqual(later.messages.map((m) => m.content.filter((b) => b.cachePoint).length), [0, 0, 1]);
    // (a message that ends in a picture gets none: a marker goes after text)
    const picture = await toConverseBody({ messages: [{ role: "user", content: [{ type: "text", text: "look" }, { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }] }] }, { cacheMarkers: true, newestMarker: true });
    assert.equal(marksIn(picture), 0);
    // (Ergo: system markers only)
    const ergo = await toConverseBody({ messages: [{ role: "system", content: "S" }, { role: "user", content: "hi" }] }, { cacheMarkers: true });
    assert.deepEqual(ergo.messages[0].content, [{ text: "hi" }]);
    // (taking the markers out again)
    const bare = withoutCacheMarkers(round);
    assert.equal(marksIn(bare), 0);
    assert.deepEqual(bare.system, [{ text: "S" }]);
    assert.deepEqual(bare.toolConfig, round.toolConfig);
});

test("the cache: which models get markers, a refused marker is sent again without, the provider carries the fixed front", async (t) => {
    t.after(() => { globalThis.fetch = realFetch; });
    reset();
    const fixed = "FIXED RULES. ".repeat(20);
    const ask = (model) => ({ method: "POST", body: JSON.stringify({ model, system_cache_boundary: fixed.length, max_tokens: 100, stream: true, messages: [{ role: "system", content: fixed + "personal" }, { role: "user", content: "hi" }] }) });
    upstream = [textAnswer("a"), textAnswer("b"), textAnswer("c"), textAnswer("d"), textAnswer("e")];
    for (const model of ["ergo-1.0", "nova-2-lite", "kimi-k3", "kimi-k2.5"]) await (await bedrockFetch("", ask(model))).text();
    assert.deepEqual(sentToBedrock.map((s) => marksIn(s.body)), [2, 3, 0, 0], "Ergo: the system prompt's two; Nova: and the newest message; the others none");
    assert.deepEqual(sentToBedrock[0].body.system, [{ text: fixed }, CP, { text: "personal" }, CP]);
    assert.ok(sentToBedrock.every((s) => !("system_cache_boundary" in s.body)), "the boundary itself is not sent to Bedrock");

    // (Bedrock refuses a marker: the same request goes again without any, and the answer comes)
    sentToBedrock.length = 0;
    upstream = [{ status: 400, message: "There is nothing available to cache. Please remove the invalid cache point and try again." }, textAnswer("answered without the cache")];
    const res = await bedrockFetch("", ask("nova-2-lite"));
    assert.equal(res.status, 200);
    assert.match(await res.text(), /answered without the cache/);
    assert.deepEqual(sentToBedrock.map((s) => marksIn(s.body)), [3, 0]);
    // (any other refusal is not tried again, and one of a model without markers neither)
    sentToBedrock.length = 0;
    upstream = [{ status: 400, message: "The input is too long." }, { status: 400, message: "This model doesn't support the cachePoint field." }];
    assert.equal((await bedrockFetch("", ask("nova-2-lite"))).status, 400);
    assert.equal((await bedrockFetch("", ask("kimi-k3"))).status, 400);
    assert.equal(sentToBedrock.length, 2);

    assert.deepEqual(bedrockStreamProvider("ergo-1.0", { effort: "high", systemBoundary: 1234.9 }).body, { reasoning_effort: "high", system_cache_boundary: 1234 });
    assert.deepEqual(bedrockStreamProvider("ergo-1.0", { systemBoundary: 500 }).body, { system_cache_boundary: 500 });
    assert.equal(bedrockStreamProvider("ergo-1.0", { systemBoundary: 0 }).body, undefined);
});

test("the cache: what was read and written is added up over an answer's rounds, and costs the cache prices", async (t) => {
    t.after(() => { globalThis.fetch = realFetch; });
    reset();
    const toolRound = Buffer.concat([
        event("messageStart", { role: "assistant" }),
        event("contentBlockStart", { contentBlockIndex: 0, start: { toolUse: { toolUseId: "tooluse_1", name: "lookup" } } }),
        event("contentBlockDelta", { contentBlockIndex: 0, delta: { toolUse: { input: "{}" } } }),
        event("messageStop", { stopReason: "tool_use" }),
        event("metadata", { usage: { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 0, cacheWriteInputTokens: 9000, totalTokens: 9030 } }),
    ]);
    upstream = [toolRound, textAnswer("4417", { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 9000, cacheWriteInputTokens: 40, totalTokens: 9055 })];
    const r = await streamChat({ provider: bedrockStreamProvider("ergo-1.0"), messages: [{ role: "system", content: "S" }, { role: "user", content: "the code?" }], tools: [{ type: "function", function: { name: "lookup", description: "Looks up", parameters: { type: "object", properties: {} } } }], toolHandlers: { lookup: async () => "4417" }, maxTokens: 100, maxToolDepth: 3, timeoutMs: 5000 });
    assert.equal(r.answer, "4417");
    assert.equal(r.usage.prompt_tokens, 9010 + 9050);
    assert.equal(r.usage.cache_read_input_tokens, 9000);
    assert.equal(r.usage.cache_creation_input_tokens, 9040);
    // (Ergo 1.0 a million tokens: input 1.00, cache read 0.03, cache write 1.25, output 3.00)
    const usd = spend.bedrockUsd("ergo-1.0", r.usage);
    const expected = (20 * 1 + 9000 * 0.03 + 9040 * 1.25 + 25 * 3) / 1e6;
    assert.ok(Math.abs(usd - expected) < 1e-12, `${usd} vs ${expected}`);
    const { chargeableTokens } = await import("../src/services/ai-token-pricing.js");
    const flat = chargeableTokens({ prompt_tokens: r.usage.prompt_tokens, completion_tokens: r.usage.completion_tokens }, "ergo-1.0");
    assert.ok(chargeableTokens(r.usage, "ergo-1.0") < flat, "an answer that read its cache is charged less than the same tokens uncached");
});

// ── The chat loop ──
const sse = (chunks) => new Response(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n", { status: 200 });
const answerOf = (text) => [{ choices: [{ index: 0, delta: { content: text } }] }, { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }, { choices: [], usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 } }];

test("the chat loop: a Bedrock model at the month's limit moves to the next model at once; with none the answer stops", async (t) => {
    t.after(() => { globalThis.fetch = realFetch; });
    reset();
    store.set(`bedrock:usd:${month}`, "150");
    const asked = [];
    const other = { name: "cloudflare", url: "x", apiKey: "k", model: "@cf/next", timeoutMs: 5000, fetch: async (_u, init) => { asked.push(JSON.parse(init.body).model); return sse(answerOf("from the next model")); } };
    const t0 = Date.now();
    const r = await streamChat({ provider: bedrockStreamProvider("kimi-k3"), fallbackProviders: [bedrockStreamProvider("kimi-k2.5"), other], messages: [{ role: "user", content: "hi" }], tools: [], maxTokens: 100, maxToolDepth: 0, timeoutMs: 5000 });
    assert.equal(r.answer, "from the next model");
    assert.deepEqual(asked, ["@cf/next"]);
    assert.equal(sentToBedrock.length, 0, "no Bedrock model was asked, the second one neither");
    assert.ok(Date.now() - t0 < 2500, "at once: no waiting and no second try on Bedrock");
    await assert.rejects(streamChat({ provider: bedrockStreamProvider("kimi-k3"), messages: [{ role: "user", content: "hi" }], tools: [], maxTokens: 100, maxToolDepth: 0, timeoutMs: 5000 }), (e) => spend.isBedrockCapError(e));
});

test("the chat loop: at the month's limit, a Bedrock model whose next model is Cloudflare's DeepSeek goes on with the same model on Google Cloud", async (t) => {
    const keyWas = process.env.GEMINI_CLOUD_API_KEY;
    t.after(() => { globalThis.fetch = realFetch; if (keyWas === undefined) delete process.env.GEMINI_CLOUD_API_KEY; else process.env.GEMINI_CLOUD_API_KEY = keyWas; });
    reset();
    store.set(`bedrock:usd:${month}`, "150");
    process.env.GEMINI_CLOUD_API_KEY = "test-key";
    const askedGoogle = [];
    globalThis.fetch = async (url, init) => { askedGoogle.push({ url: String(url), body: JSON.parse(init.body), key: init.headers?.["x-goog-api-key"] }); return sse(answerOf("from Google's DeepSeek")); };
    const askedCloudflare = [];
    const skip = new Set(["analyze_image"]);
    const cloudflare = { name: "cloudflare", url: "x", apiKey: "k", model: "@cf/deepseek-ai/deepseek-v4.1-flash-1017", timeoutMs: 5000, excludeTools: skip, fetch: async (_u, init) => { askedCloudflare.push(JSON.parse(init.body).model); return sse(answerOf("from Cloudflare's DeepSeek")); } };
    const args = { messages: [{ role: "user", content: "hi" }], tools: [], maxTokens: 100, maxToolDepth: 0, timeoutMs: 5000 };
    const r = await streamChat({ ...args, provider: bedrockStreamProvider("gpt-6.2-sol", { effort: "xhigh" }), fallbackProviders: [cloudflare] });
    assert.equal(r.answer, "from Google's DeepSeek");
    assert.equal(askedCloudflare.length, 0, "Cloudflare's DeepSeek was not asked");
    assert.equal(sentToBedrock.length, 0, "no Bedrock model was asked");
    assert.equal(askedGoogle.length, 1);
    assert.equal(askedGoogle[0].body.model, "deepseek-ai/deepseek-v4.1-flash-1017-maas");
    assert.equal(askedGoogle[0].body.reasoning_effort, "max", "the level picked, in the words Google's DeepSeek takes");
    assert.equal(askedGoogle[0].key, "test-key");
    assert.equal(r.servedModel, "deepseek-v4.1-flash-1017");
    assert.deepEqual({ model: r.standIn.model, provider: r.standIn.provider, before: r.standIn.before.model }, { model: "deepseek-v4.1-flash-1017", provider: "google-deepseek", before: "gpt-6.2-sol" });
    assert.equal(r.usage.total_tokens, 7, "the answer's tokens are the Google model's own");
    // (without a Google Cloud key the answer moves to Cloudflare's, as before)
    delete process.env.GEMINI_CLOUD_API_KEY;
    const r2 = await streamChat({ ...args, provider: bedrockStreamProvider("gpt-6.2-sol"), fallbackProviders: [cloudflare] });
    assert.equal(r2.answer, "from Cloudflare's DeepSeek");
    assert.equal(r2.standIn, undefined);
});

test("the chat loop: a Bedrock model is asked through its own fetch, with its effort and a quick round's setting", async (t) => {
    t.after(() => { globalThis.fetch = realFetch; });
    reset();
    upstream = [textAnswer("thought about it"), textAnswer("quick")];
    const args = { messages: [{ role: "user", content: "hi" }], tools: [], maxTokens: 100, maxToolDepth: 0, timeoutMs: 5000 };
    const r = await streamChat({ ...args, provider: bedrockStreamProvider("kimi-k3", { effort: "high" }) });
    assert.equal(r.answer, "thought about it");
    assert.deepEqual(r.usage.prompt_tokens, 10);
    assert.deepEqual(sentToBedrock[0].body.additionalModelRequestFields, { reasoning_effort: "high" });
    await streamChat({ ...args, thinking: "none", provider: bedrockStreamProvider("kimi-k3", { effort: "high" }) });
    assert.deepEqual(sentToBedrock[1].body.additionalModelRequestFields, { reasoning_effort: "none" }, "a quick round thinks not at all");
    for (const id of BEDROCK_CHAT_MODELS.keys()) assert.deepEqual(noThinkingFor(id), { reasoning_effort: "none" });
    // (the levels the menu sends; anything else sends no level)
    assert.equal(bedrockStreamProvider("nova-2-lite", { effort: "medium" }).body, undefined);
    assert.deepEqual(bedrockStreamProvider("nova-2-lite", { effort: "xhigh" }).body, { reasoning_effort: "xhigh" });
    assert.equal(bedrockStreamProvider("nova-2-lite").model, "nova-2-lite", "the loop logs and prices Classgrid's own id");
});

test("a Bedrock round stopped in the middle is counted from what was sent and what had arrived", async (t) => {
    t.after(() => { globalThis.fetch = realFetch; });
    reset();
    // (Bedrock reports a round's usage only at its end: a round cut before that left no count, so nothing was charged)
    upstream = [{ cutAfter: Buffer.concat([
        event("messageStart", { role: "assistant" }),
        event("contentBlockDelta", { contentBlockIndex: 0, delta: { text: "The first half of an answer that " } }),
        event("contentBlockDelta", { contentBlockIndex: 0, delta: { text: "is stopped before it ends." } }),
    ]) }];
    const stop = new AbortController();
    setTimeout(() => stop.abort(new Error("Request aborted")), 80);
    const question = "Tell me a long story about a lighthouse keeper. ".repeat(40);
    let caught = null;
    try {
        await streamChat({ provider: bedrockStreamProvider("kimi-k2.5"), messages: [{ role: "system", content: "You are helpful." }, { role: "user", content: question }], tools: [], maxTokens: 500, maxToolDepth: 0, timeoutMs: 5000, signal: stop.signal });
    } catch (e) { caught = e; }
    assert.ok(caught, "the stopped answer ends as an error the chat handles");
    assert.ok(caught.usage.prompt_tokens > question.length / 8, `the input is counted (${caught.usage.prompt_tokens})`);
    assert.ok(caught.usage.completion_tokens >= 5 && caught.usage.completion_tokens < 40, `what had arrived is counted (${caught.usage.completion_tokens})`);
    assert.equal(caught.usage.total_tokens, caught.usage.prompt_tokens + caught.usage.completion_tokens);
    await new Promise((r) => setTimeout(r, 30));
    // (and it is in the month's count, at Kimi K2.5's prices: 0.60 in, 3.00 out a million)
    const expected = (caught.usage.prompt_tokens * 0.6 + caught.usage.completion_tokens * 3) / 1e6;
    assert.ok(Math.abs(Number(store.get(`bedrock:usd:${month}`)) - expected) < 1e-9, "counted in the month's Bedrock spending too");
});
