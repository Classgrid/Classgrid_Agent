// A Gemini round Google never starts answering (owner, 2026-12-04: Gemini 4 Hydrogen showed "Thinking 71s" with not
// one byte from Google in 90 seconds; the same message on Gemini 3.8 Flash ran its first tool 4 seconds later).
// Checked here (services/llm-stream.js: provider.silenceMs in streamOneRound, moveToSilentStandIn in the loop):
//   - a round with no byte within the provider's silenceMs is given up and asked again on the same model
//   - silent twice: Gemini 3.8 Flash goes on with the answer, with the same thinking level, and the result says so
//     in the shape of every stand-in, so each part is counted at its own model's rate
//   - Google answered the request but sent no data: it counts as silent too
//   - a round that has started answering is never cut by the watch, however long its next bytes take
//   - Gemini 3.8 Flash turned off in the Model manager: no move to it; the Claude stand-in finishes as before
//   - an answer already on Gemini 3.8 Flash is not moved to itself
//   - the real provider has the watch: 30 seconds, 60 for Gemini 3.1 Pro
// Google and Claude are stand-ins here: nothing is sent anywhere. (A try that failed waits 3 seconds before the
// next one, so the file takes about 15 seconds.)
// Run: node --experimental-test-module-mocks --test tests/gemini-silence.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_CLOUD_API_KEY = "test-key";

let script = []; // what Google does, one entry per request: "silent", "headers-only", { slow: chunks, gapMs } or chunks
const sent = [];
const untilAborted = (signal) => new Promise((_, reject) => {
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
});
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("");
mock.module("../src/services/cf-neuron-cap.service.js", {
    namedExports: {
        isCfNeuronCapError: () => false,
        capSettings: async () => ({ enabled: false, cap: 9500 }),
        spokenForToday: async () => 0,
        cfAiFetch: async (url, init) => {
            const next = script.shift();
            sent.push({ url, ...JSON.parse(init.body) });
            if (!next || next === "silent") return untilAborted(init.signal);
            const enc = new TextEncoder();
            if (next === "headers-only") {
                return new Response(new ReadableStream({ pull: (controller) => untilAborted(init.signal).catch((e) => controller.error(e)) }), { status: 200 });
            }
            if (next.slow) {
                let i = 0;
                return new Response(new ReadableStream({
                    async pull(controller) {
                        if (i >= next.slow.length) { controller.enqueue(enc.encode("data: [DONE]\n\n")); return controller.close(); }
                        if (i > 0) await new Promise((r) => setTimeout(r, next.gapMs));
                        controller.enqueue(enc.encode(sse([next.slow[i++]])));
                    },
                }), { status: 200 });
            }
            return new Response(sse(next) + "data: [DONE]\n\n", { status: 200, headers: { "content-type": "text/event-stream" } });
        },
    },
});

let off = [];
mock.module("../src/services/model-access.service.js", { namedExports: { disabledModels: async () => off } });

let claudeCalls = [];
mock.module("../src/services/llm-stream-anthropic.js", {
    namedExports: {
        makeToolImageCollector: () => null,
        toClaudeConversation: (messages) => [{ role: "user", content: [{ type: "text", text: `converted ${messages.length} messages` }] }],
        streamClaudeChat: async (args) => { claudeCalls.push(args); return { answer: "Done by Claude.", usage: { prompt_tokens: 900, completion_tokens: 50, total_tokens: 950 }, toolsRun: 0, servedModel: "claude-haiku-5-5" }; },
    },
});

const { streamChat } = await import("../src/services/llm-stream.js");
const { geminiStreamProvider, GEMINI_SILENT_STAND_IN } = await import("../src/services/gemini.service.js");
const { usageParts } = await import("../src/services/cap-fallback.service.js");

// (the real provider, with a watch of 60 ms in place of its 30 seconds)
const gemini = (model, effort) => ({ ...geminiStreamProvider(model, { effort }), silenceMs: 60 });
const messages = [{ role: "system", content: "You are the assistant." }, { role: "user", content: "download this repo" }];
const tools = [{ type: "function", function: { name: "run", description: "run a command", parameters: { type: "object", properties: { command: { type: "string" } } } } }];
const answer = (text, total = 120) => [
    { choices: [{ delta: { content: text } }] },
    { choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: total - 20, completion_tokens: 20, total_tokens: total } },
];
const start = (s) => { script = s; sent.length = 0; claudeCalls = []; off = []; };

test("the real provider has the watch: 30 seconds, 60 for Gemini 3.1 Pro", () => {
    assert.equal(geminiStreamProvider("gemini-4-hydrogen").silenceMs, 30000);
    assert.equal(geminiStreamProvider("gemini-3.8-flash").silenceMs, 30000);
    assert.equal(geminiStreamProvider("gemini-3.1-pro-preview").silenceMs, 60000);
    assert.equal(GEMINI_SILENT_STAND_IN, "gemini-3.8-flash");
});

test("silent once: the round is asked again on the same model, which answers", async () => {
    start(["silent", answer("Cloned.")]);
    const r = await streamChat({ provider: gemini("gemini-4-hydrogen"), messages, tools, maxTokens: 1000 });
    assert.equal(r.answer, "Cloned.");
    assert.deepEqual(sent.map((s) => s.model), ["google/gemini-4-hydrogen", "google/gemini-4-hydrogen"]);
    assert.equal(r.standIn, undefined, "no other model took over");
});

test("silent twice: Gemini 3.8 Flash goes on with the answer, with the same thinking level, counted at its own rate", async () => {
    start(["silent", "silent", answer("Cloned by Flash.", 150)]);
    const statuses = [];
    const r = await streamChat({ provider: gemini("gemini-4-hydrogen", "high"), messages, tools, maxTokens: 1000, onStatus: (s) => statuses.push(s) });
    assert.equal(r.answer, "Cloned by Flash.");
    assert.deepEqual(sent.map((s) => s.model), ["google/gemini-4-hydrogen", "google/gemini-4-hydrogen", "google/gemini-3.8-flash"]);
    assert.equal(sent[2].extra_body.google.thinking_config.thinking_level, "high", "the Effort picked goes along");
    assert.ok(sent[2].url.includes("aiplatform.googleapis.com"), "Google's own address");
    assert.equal(r.servedModel, "gemini-3.8-flash");
    assert.equal(r.standIn.model, "gemini-3.8-flash");
    assert.equal(r.standIn.provider, "gemini");
    assert.equal(r.standIn.before.model, "gemini-4-hydrogen");
    assert.equal(r.standIn.before.usage.total_tokens, 0, "the silent rounds used nothing");
    assert.deepEqual(usageParts(r, "gemini-4-hydrogen").map((p) => [p.model, p.usage.total_tokens]), [["gemini-3.8-flash", 150]]);
    assert.equal(claudeCalls.length, 0);
    assert.ok(statuses.length >= 1, "the person saw that the model was asked again");
});

test("Google answered the request but sent no data: it counts as silent too", async () => {
    start(["headers-only", "headers-only", answer("Done.")]);
    const r = await streamChat({ provider: gemini("gemini-4-hydrogen"), messages, tools, maxTokens: 1000 });
    assert.equal(r.answer, "Done.");
    assert.equal(sent[2].model, "google/gemini-3.8-flash");
});

test("a round that has started answering is never cut by the watch", async () => {
    // (the first bytes come at once, the rest after four times the watch)
    start([{ slow: answer("Thought for a long time, then answered."), gapMs: 240 }]);
    const r = await streamChat({ provider: gemini("gemini-4-hydrogen"), messages, tools, maxTokens: 1000 });
    assert.equal(r.answer, "Thought for a long time, then answered.");
    assert.equal(sent.length, 1);
});

test("silent after a tool ran: Gemini 3.8 Flash gets the conversation with the other model's call and its signature", async () => {
    const toolRound = [
        { choices: [{ delta: { tool_calls: [{ index: 0, id: "call_a", function: { name: "run", arguments: "{\"command\":\"git clone x\"}" }, extra_content: { google: { thought_signature: "sig-from-hydrogen" } } }] } }] },
        { choices: [{ delta: {}, finish_reason: "tool_calls" }], usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 } },
    ];
    start([toolRound, "silent", "silent", answer("The repo is downloaded.", 200)]);
    let ran = 0;
    const r = await streamChat({ provider: gemini("gemini-4-hydrogen"), messages, tools, maxTokens: 1000, maxToolDepth: 10, toolHandlers: { run: async () => { ran++; return "Cloning into 'x'... done."; } } });
    assert.equal(ran, 1, "the tool ran once");
    assert.equal(r.answer, "The repo is downloaded.");
    const flash = sent[3];
    assert.equal(flash.model, "google/gemini-3.8-flash");
    const call = flash.messages.find((m) => m.role === "assistant" && m.tool_calls)?.tool_calls[0];
    assert.equal(call.extra_content.google.thought_signature, "sig-from-hydrogen", "the call goes as the first model made it");
    assert.ok(flash.messages.some((m) => m.role === "tool" && /Cloning into/.test(m.content)), "with the tool's result");
    assert.deepEqual(usageParts(r, "gemini-4-hydrogen").map((p) => [p.model, p.usage.total_tokens]), [["gemini-4-hydrogen", 110], ["gemini-3.8-flash", 200]]);
});

test("Gemini 3.8 Flash turned off in the Model manager: no move to it, the Claude stand-in finishes as before", async () => {
    start(["silent", "silent"]);
    off = ["gemini-3.8-flash"];
    const r = await streamChat({ provider: gemini("gemini-4-hydrogen"), messages, tools, maxTokens: 1000, capStandIn: async () => ({ model: "claude-haiku-5-5" }) });
    assert.deepEqual(sent.map((s) => s.model), ["google/gemini-4-hydrogen", "google/gemini-4-hydrogen"]);
    assert.equal(claudeCalls.length, 1);
    assert.equal(r.answer, "Done by Claude.");
});

test("an answer already on Gemini 3.8 Flash is not moved to itself: the Claude stand-in finishes as before", async () => {
    start(["silent", "silent"]);
    const r = await streamChat({ provider: gemini("gemini-3.8-flash"), messages, tools, maxTokens: 1000, capStandIn: async () => ({ model: "claude-haiku-5-5" }) });
    assert.deepEqual(sent.map((s) => s.model), ["google/gemini-3.8-flash", "google/gemini-3.8-flash"]);
    assert.equal(claudeCalls.length, 1);
    assert.equal(r.answer, "Done by Claude.");
});
