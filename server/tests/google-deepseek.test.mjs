// DeepSeek V4.1 Flash on Google Cloud (owner, 2026-12-05: "DeepSeek Flash: when the 10 thousand Neurons are ended,
// transfer it to GCP DeepSeek, keep the same model", and of Google's two DeepSeek models: "add both").
// Checked here (services/google-deepseek.service.js, services/llm-stream.js moveToSameOnGoogle,
// services/cap-fallback.service.js):
//   - the provider: Google's address on "global", the key as x-goog-api-key, Google's own name for each model, and
//     the thinking level always sent (Google's DeepSeek does not think when none is sent; Cloudflare's thinks at high)
//   - Cloudflare's cap refuses the first round: the same model on Google Cloud answers, with the same tools and the
//     same thinking level, and no Gemini or Claude model is asked. The result says so in the shape of every stand-in.
//   - refused in the middle, after a tool ran: Google's DeepSeek goes on with the conversation (the call and its
//     result); each part is counted under its own name
//   - what Google read from its prompt cache is counted as cache reads (it bills them at its cache price)
//   - a quick round on Google's DeepSeek does not think (the same switch as on Cloudflare)
//   - a Cloudflare model Google Cloud does not serve: Gemini goes on, as before
//   - the same model turned off in the Model manager: Gemini goes on
//   - Google's DeepSeek fails twice: Gemini goes on, and the three models are three parts, each with its own usage
//   - ...and when Gemini can't be used, Claude finishes: its `before` is Google's part, which carries Cloudflare's
//   - one of the two picked by name is an answer of its own: no stand-in in the result
//   - a single request (voice, a call, the task checker) asks the same model first: sameModelOnGoogle,
//     sameModelWhenCapped
// Cloudflare, Google and Claude are stand-ins here: nothing is sent anywhere. (A try that failed waits 3 seconds
// before the next one, so the file takes about 10 seconds.)
// Run: node --experimental-test-module-mocks --test tests/google-deepseek.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_CLOUD_API_KEY = "test-key";
process.env.GEMINI_CLOUD_PROJECT = "123";

class CapError extends Error { constructor() { super("Cloudflare AI is paused for today"); this.name = "CfNeuronCapError"; this.code = "cf_neuron_cap"; } }
// What each side answers, one entry per request: Cloudflare "refuse" or the chunks of a round; Google "fail" or chunks
let cloudflare = [];
let google = [];
let cap = { enabled: false, cap: 9500, used: 0 };
const sent = [];
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
mock.module("../src/services/cf-neuron-cap.service.js", {
    namedExports: {
        isCfNeuronCapError: (e) => !!e && e.code === "cf_neuron_cap",
        capSettings: async () => ({ enabled: cap.enabled, cap: cap.cap }),
        spokenForToday: async () => cap.used,
        // (the real one checks the cap for a Cloudflare address and lets every other address straight through)
        cfAiFetch: async (url, init) => {
            const onGoogle = String(url).includes("aiplatform.googleapis.com");
            const next = (onGoogle ? google : cloudflare).shift();
            if (!onGoogle && (!next || next === "refuse")) throw new CapError();
            if (!next || next === "fail") throw new Error("HTTP 500: upstream error");
            sent.push({ where: onGoogle ? "google" : "cloudflare", url: String(url), headers: init.headers, ...JSON.parse(init.body) });
            return new Response(sse(next), { status: 200, headers: { "content-type": "text/event-stream" } });
        },
    },
});

let off = [];
mock.module("../src/services/model-access.service.js", { namedExports: { disabledModels: async () => off } });

let claudeCalls = [];
mock.module("../src/services/llm-stream-anthropic.js", {
    namedExports: {
        makeToolImageCollector: () => null,
        toClaudeConversation: (messages) => [{ role: "user", content: [{ type: "text", text: `converted ${messages.length} messages` }], from: messages.map((m) => m.role) }],
        streamClaudeChat: async (args) => { claudeCalls.push(args); return { answer: "Done by Claude.", usage: { prompt_tokens: 900, completion_tokens: 50, total_tokens: 950 }, toolsRun: 0, servedModel: "claude-haiku-5-5" }; },
    },
});

const { streamChat } = await import("../src/services/llm-stream.js");
const { GOOGLE_DEEPSEEK_MODELS, isGoogleDeepseekModel, googleDeepseekFor, googleDeepseekStreamProvider, googleDeepseekEnabled, CLOUDFLARE_DEEPSEEK, pickedDeepseek } = await import("../src/services/google-deepseek.service.js");
const { usageParts, standInProvider, standInBeforeTokens, sameModelOnGoogle, sameModelWhenCapped, forgetCapState } = await import("../src/services/cap-fallback.service.js");
const { chargeableTokens, pricesFor } = await import("../src/services/ai-token-pricing.js");

const CF = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";
const SAME = "deepseek-v4.1-flash-1017";
// (a Cloudflare model with no twin on Google Cloud: the picture reader behind analyze_image)
const GEMMA = "@cf/meta/llama-3.2-11b-vision-instruct";
// (a Cloudflare provider as the chat makes it: the native address, and the Effort's level in its body)
const cfProvider = (model = CF, reasoningEffort) => ({ name: "cloudflare", url: `https://api.cloudflare.com/client/v4/accounts/acc/ai/run/${model}`, apiKey: "k", model, ...(reasoningEffort ? { body: { reasoning_effort: reasoningEffort } } : {}) });
const tools = [{ type: "function", function: { name: "lookup", description: "look something up", parameters: { type: "object", properties: { q: { type: "string" } } } } }];
const messages = [{ role: "system", content: "You are the assistant." }, { role: "user", content: "Find x and tell me." }];
const toolRound = (q, total, extra = {}) => [
    { choices: [{ delta: { content: "Let me look. ", tool_calls: [{ index: 0, id: `call_${q}`, function: { name: "lookup", arguments: JSON.stringify({ q }) } }] } }] },
    { choices: [{ delta: {}, finish_reason: "tool_calls" }], usage: { prompt_tokens: total - 10, completion_tokens: 10, total_tokens: total, ...extra } },
];
const answer = (text, total, extra = {}) => [
    { choices: [{ delta: { content: text } }] },
    { choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: total - 10, completion_tokens: 10, total_tokens: total, ...extra } },
];
let geminiAsked = 0;
const gemini = (model = "gemini-4-hydrogen") => async () => { geminiAsked++; return model ? { model } : null; };
const claude = async () => ({ model: "claude-haiku-5-5" });
const start = ({ cf = [], g = [] } = {}) => { cloudflare = cf; google = g; sent.length = 0; claudeCalls = []; off = []; geminiAsked = 0; cap = { enabled: false, cap: 9500, used: 0 }; forgetCapState(); };

test("the two models, and which Cloudflare model each is the same as", () => {
    assert.deepEqual([...GOOGLE_DEEPSEEK_MODELS.keys()], ["deepseek-v4.1-flash-1017", "deepseek-v4.1-flash"]);
    assert.equal(CLOUDFLARE_DEEPSEEK, CF);
    assert.equal(googleDeepseekFor(CF), SAME, "Cloudflare's DeepSeek V4.1 Flash is the 1017 one");
    assert.equal(googleDeepseekFor(GEMMA), null);
    assert.equal(googleDeepseekFor(undefined), null);
    assert.ok(isGoogleDeepseekModel("deepseek-v4.1-flash") && isGoogleDeepseekModel(SAME));
    assert.ok(!isGoogleDeepseekModel(CF) && !isGoogleDeepseekModel("gemini-4-hydrogen"));
    assert.equal(googleDeepseekEnabled(), true);
    // (no name says where a model runs, and none is the name the picker has for Cloudflare's)
    for (const m of GOOGLE_DEEPSEEK_MODELS.values()) { assert.doesNotMatch(m.name, /google|cloud/i); assert.notEqual(m.name, "DeepSeek V4.1 Flash"); }
});

test("one DeepSeek V4.1 Flash is picked: a pick of either Google Cloud id is that one", () => {
    assert.equal(pickedDeepseek("deepseek-v4.1-flash-1017"), CF);
    assert.equal(pickedDeepseek("deepseek-v4.1-flash"), CF);
    // (every other pick is itself)
    for (const other of [CF, "auto", "gemini-4-hydrogen", "claude-haiku-5-5", "", undefined]) assert.equal(pickedDeepseek(other), other);
});

test("the provider: Google's address on global, the key as x-goog-api-key, the thinking level always sent", () => {
    const p = googleDeepseekStreamProvider(SAME);
    assert.equal(p.name, "google-deepseek");
    assert.equal(p.id, SAME, "Classgrid's id, the name the price list has");
    assert.equal(p.model, "deepseek-ai/deepseek-v4.1-flash-1017-maas");
    assert.equal(p.url, "https://aiplatform.googleapis.com/v1/projects/123/locations/global/endpoints/openapi/chat/completions");
    assert.equal(p.apiKey, "", "no Bearer token: Google refuses its key as one");
    assert.deepEqual(p.headers, { "x-goog-api-key": "test-key" });
    assert.equal(googleDeepseekStreamProvider("deepseek-v4.1-flash").model, "deepseek-ai/deepseek-v4.1-flash-maas");
    const level = (effort) => googleDeepseekStreamProvider(SAME, { effort }).body.reasoning_effort;
    assert.deepEqual([undefined, "low", "medium", "high", "xhigh", "max"].map(level), ["high", "low", "high", "high", "max", "max"]);
    assert.equal(googleDeepseekStreamProvider(SAME, { reasoningEffort: "low" }).body.reasoning_effort, "low");
});

test("the prices: the 1017 one costs what Cloudflare's does, and both have rows of their own", () => {
    assert.deepEqual({ ...pricesFor(SAME) }, { ...pricesFor(CF) });
    assert.deepEqual({ ...pricesFor("deepseek-v4.1-flash") }, { input: 0.3, output: 1.2, cacheRead: 0.03 });
    const usage = { prompt_tokens: 9009, completion_tokens: 2, total_tokens: 9011 };
    assert.ok(chargeableTokens({ ...usage, cache_read_input_tokens: 8960 }, SAME) < chargeableTokens(usage, SAME) / 20, "a cache read is charged at Google's cache price");
});

test("refused at the first round: the same model on Google Cloud answers, and no Gemini or Claude model is asked", async () => {
    start({ cf: ["refuse"], g: [answer("Paris.", 110, { prompt_tokens_details: { cached_tokens: 80 } })] });
    const rounds = [];
    const r = await streamChat({ provider: cfProvider(CF, "max"), messages, tools, maxTokens: 1000, onRoundUsage: (u) => rounds.push(u.total_tokens), geminiStandIn: gemini(), capStandIn: claude });
    assert.equal(r.answer, "Paris.");
    assert.equal(sent.length, 1, "nothing went to Cloudflare");
    assert.equal(sent[0].where, "google");
    assert.equal(sent[0].model, "deepseek-ai/deepseek-v4.1-flash-1017-maas", "the same model");
    assert.equal(sent[0].headers["x-goog-api-key"], "test-key");
    assert.equal(sent[0].headers.Authorization, undefined);
    assert.equal(sent[0].reasoning_effort, "max", "the Effort picked goes along");
    assert.deepEqual(sent[0].tools.map((t) => t.function.name), ["lookup"], "the same tools");
    assert.deepEqual(sent[0].messages.map((m) => m.role), ["system", "user"]);
    assert.equal(geminiAsked, 0);
    assert.equal(claudeCalls.length, 0);
    assert.equal(r.servedModel, SAME);
    assert.deepEqual({ model: r.standIn.model, provider: r.standIn.provider, before: r.standIn.before.model, beforeUsed: r.standIn.before.usage.total_tokens }, { model: SAME, provider: "google-deepseek", before: CF, beforeUsed: 0 });
    assert.equal(standInProvider(r.standIn), "google", "the usage log's name for whose model it is");
    assert.equal(r.usage.total_tokens, 110);
    assert.equal(r.usage.cache_read_input_tokens, 80, "what Google read from its cache is counted as cache reads");
    assert.deepEqual(rounds, [110], "the live token check went on counting (the same model at the same price)");
    assert.deepEqual(usageParts(r, CF).map((p) => [p.model, p.usage.total_tokens]), [[SAME, 110]]);
});

test("no thinking level was sent to Cloudflare: Google's is sent 'high', the level Cloudflare's thinks at by itself", async () => {
    start({ cf: ["refuse"], g: [answer("ok", 50)] });
    await streamChat({ provider: cfProvider(CF), messages, tools, maxTokens: 1000 });
    assert.equal(sent[0].reasoning_effort, "high");
    assert.equal(sent[0].chat_template_kwargs, undefined);
});

test("a quick round on Google's DeepSeek does not think: the same switch as on Cloudflare", async () => {
    start({ cf: ["refuse"], g: [answer("ok", 50)] });
    await streamChat({ provider: cfProvider(CF, "high"), messages, tools, maxTokens: 1000, thinking: "none" });
    assert.equal(sent[0].reasoning_effort, "none");
    assert.deepEqual(sent[0].chat_template_kwargs, { thinking: false });
});

test("refused in the middle, after a tool ran: Google's DeepSeek goes on with the conversation; each part under its own name", async () => {
    start({ cf: [toolRound("x", 110), "refuse"], g: [answer("Found x.", 300)] });
    let ran = 0;
    const r = await streamChat({ provider: cfProvider(), messages, tools, maxTokens: 1000, maxToolDepth: 10, toolHandlers: { lookup: async (a) => { ran++; return `found ${a.q}`; } }, geminiStandIn: gemini(), capStandIn: claude });
    assert.equal(r.answer, "Found x.");
    assert.equal(ran, 1);
    assert.deepEqual(sent.map((s) => s.where), ["cloudflare", "google"]);
    assert.deepEqual(sent[1].messages.map((m) => m.role), ["system", "user", "assistant", "tool"], "the call and its result go along");
    assert.equal(sent[1].messages[2].tool_calls[0].id, "call_x");
    assert.equal(r.toolsRun, 1);
    assert.equal(r.usage.total_tokens, 300, "the answer's usage is Google's rounds");
    assert.equal(r.standIn.before.usage.total_tokens, 110, "and Cloudflare's are kept apart");
    assert.deepEqual(usageParts(r, CF).map((p) => [p.model, p.usage.total_tokens]), [[CF, 110], [SAME, 300]]);
    assert.equal(standInBeforeTokens(r.standIn), 110);
    assert.equal(geminiAsked, 0);
});

test("a Cloudflare model Google Cloud does not serve: Gemini goes on, as before", async () => {
    start({ cf: ["refuse"], g: [answer("By Gemini.", 90)] });
    const r = await streamChat({ provider: cfProvider(GEMMA), messages, tools, maxTokens: 1000, geminiStandIn: gemini(), capStandIn: claude });
    assert.equal(sent[0].model, "google/gemini-4-hydrogen");
    assert.equal(r.standIn.provider, "gemini");
    assert.equal(r.standIn.before.model, GEMMA);
    assert.equal(r.standIn.before.before, undefined);
});

test("the same model turned off in the Model manager: Gemini goes on", async () => {
    start({ cf: ["refuse"], g: [answer("By Gemini.", 90)] });
    off = [SAME];
    const r = await streamChat({ provider: cfProvider(), messages, tools, maxTokens: 1000, geminiStandIn: gemini(), capStandIn: claude });
    assert.equal(sent[0].model, "google/gemini-4-hydrogen");
    assert.equal(r.servedModel, "gemini-4-hydrogen");
});

test("Google's DeepSeek fails twice: Gemini goes on, and the three models are three parts, each with its own usage", async () => {
    start({ cf: [toolRound("x", 110), "refuse"], g: [toolRound("y", 200, { prompt_tokens_details: { cached_tokens: 50 } }), "fail", "fail", answer("By Gemini.", 150)] });
    const r = await streamChat({ provider: cfProvider(), messages, tools, maxTokens: 1000, maxToolDepth: 10, toolHandlers: { lookup: async (a) => `found ${a.q}` }, geminiStandIn: gemini(), capStandIn: claude });
    assert.equal(r.answer, "By Gemini.");
    assert.deepEqual(sent.map((s) => s.model), [CF, "deepseek-ai/deepseek-v4.1-flash-1017-maas", "google/gemini-4-hydrogen"]);
    assert.equal(r.servedModel, "gemini-4-hydrogen");
    assert.equal(r.standIn.provider, "gemini");
    assert.deepEqual([r.standIn.before.model, r.standIn.before.usage.total_tokens], [SAME, 200]);
    assert.equal(r.standIn.before.usage.cache_read_input_tokens, 50, "Google's DeepSeek's own cache reads stay with its part");
    assert.deepEqual([r.standIn.before.before.model, r.standIn.before.before.usage.total_tokens], [CF, 110]);
    assert.equal(r.usage.total_tokens, 150, "the answer's usage is Gemini's rounds only");
    assert.ok(!(r.usage.cache_read_input_tokens > 0), "and none of the earlier model's cache reads");
    assert.deepEqual(usageParts(r, CF).map((p) => [p.model, p.usage.total_tokens]), [[CF, 110], [SAME, 200], ["gemini-4-hydrogen", 150]]);
    assert.equal(standInBeforeTokens(r.standIn), 310);
    assert.equal(claudeCalls.length, 0);
});

test("...and when Gemini can't be used, Claude finishes: its `before` is Google's part, which carries Cloudflare's", async () => {
    start({ cf: [toolRound("x", 110), "refuse"], g: [toolRound("y", 200), "fail", "fail"] });
    const r = await streamChat({ provider: cfProvider(), messages, tools, maxTokens: 1000, maxToolDepth: 10, toolHandlers: { lookup: async (a) => `found ${a.q}` }, geminiStandIn: gemini(null), capStandIn: claude });
    assert.equal(r.answer, "Done by Claude.");
    assert.equal(claudeCalls.length, 1);
    assert.equal(r.standIn.model, "claude-haiku-5-5");
    assert.deepEqual([r.standIn.before.model, r.standIn.before.usage.total_tokens], [SAME, 200]);
    assert.deepEqual([r.standIn.before.before.model, r.standIn.before.before.usage.total_tokens], [CF, 110]);
    assert.deepEqual(usageParts(r, CF).map((p) => [p.model, p.usage.total_tokens]), [[CF, 110], [SAME, 200], ["claude-haiku-5-5", 950]]);
    assert.equal(standInProvider(r.standIn), "anthropic");
});

test("one of the two picked by name is an answer of its own: no stand-in in the result, and it is never asked of Cloudflare", async () => {
    start({ g: [answer("Hello.", 70, { prompt_tokens_details: { cached_tokens: 40 } })] });
    const r = await streamChat({ provider: googleDeepseekStreamProvider("deepseek-v4.1-flash", { effort: "low" }), messages, tools, maxTokens: 1000, geminiStandIn: gemini(), capStandIn: claude });
    assert.equal(r.answer, "Hello.");
    assert.equal(r.standIn, undefined);
    assert.equal(sent[0].model, "deepseek-ai/deepseek-v4.1-flash-maas");
    assert.equal(sent[0].reasoning_effort, "low");
    assert.equal(r.usage.cache_read_input_tokens, 40);
});

test("a single request asks the same model first: only for the model Google serves, never one that is turned off", async () => {
    start();
    assert.equal(sameModelOnGoogle(CF), SAME);
    assert.equal(sameModelOnGoogle(CF, { disabled: [SAME] }), null);
    assert.equal(sameModelOnGoogle(GEMMA), null);
    assert.equal(await sameModelWhenCapped(CF), null, "the cap switch is off: Cloudflare is used as usual");
    cap = { enabled: true, cap: 9500, used: 100 }; forgetCapState();
    assert.equal(await sameModelWhenCapped(CF), null, "the day is not used up");
    cap = { enabled: true, cap: 9500, used: 9500 }; forgetCapState();
    assert.equal(await sameModelWhenCapped(CF), SAME, "the day is used up: the same model on Google Cloud");
    assert.equal(await sameModelWhenCapped(GEMMA), null);
});
