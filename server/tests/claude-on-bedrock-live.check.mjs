// A LIVE check of Claude on Amazon Bedrock when Anthropic's address does not answer, with the real keys of server/.env
// (small requests, paid from the AWS credit and the Anthropic account: a few cents in all). Not a unit test and not
// picked up by `node --test tests/*.test.mjs`: run it by hand after changing services/claude-on-bedrock.js or how the
// Claude loop sends its requests (services/llm-stream-anthropic.js).
//   node --env-file=.env tests/claude-on-bedrock-live.check.mjs [all] [model id ...]
// ("all": parts 2 to 4 for every model named, not only for the first ones)
// Anthropic's address is made to fail from here (the requests to it are answered 529 on this computer, or its real
// stream is cut), everything else is real: the real Claude loop, the real SDK, the real models on Bedrock.
//   1. every Claude model of the picker, Anthropic failing from the start: a plain answer on Bedrock, what it used and
//      what it cost
//   2. an answer begun at Anthropic, with thinking and a tool call, and Anthropic failing after the tool ran: Bedrock
//      goes on with Anthropic's own thinking blocks and tool call in the conversation
//   3. Anthropic's real stream cut in the middle of an answer: what was shown is kept and Bedrock goes on from it
//   4. on Bedrock from the start: thinking shown, a picture, a PDF, a tool found through tool search (a deferred
//      tool), and the prompt cache: the same long system prompt asked twice (the second reads it), and one answer
//      with a tool on a system prompt never sent before (its first round writes the cache, the round after the tool
//      reads it), with what each cost in the month's count
// The month's count (bedrock-spend.service.js) goes to whatever Redis the environment names; with none it stays in
// this process's memory. Nothing is written to the database (it is not connected here).
import zlib from "node:zlib";

// (Anthropic's address as this check wants it: "down" answers 529 at once, a number cuts the real stream after that
// many bytes, anything else is the real address. Set before the SDK's client is made, which keeps the fetch it finds)
const state = { anthropic: "up", asked: { anthropic: 0, bedrock: 0 } };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
    const address = String(url);
    if (/bedrock-runtime\./.test(address)) state.asked.bedrock++;
    if (!/api\.anthropic\.com/.test(address)) return realFetch(url, init);
    state.asked.anthropic++;
    if (state.anthropic === "down") return new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded (made by the live check)" } }), { status: 529, headers: { "content-type": "application/json", "x-should-retry": "false" } });
    const res = await realFetch(url, init);
    if (typeof state.anthropic !== "number" || !res.ok || !res.body) return res;
    const cutAfter = state.anthropic;
    state.anthropic = "down"; // (and from the cut on, the address does not answer)
    const reader = res.body.getReader();
    let passed = 0;
    return new Response(new ReadableStream({
        async pull(controller) {
            if (passed >= cutAfter) { reader.cancel().catch(() => {}); controller.error(new TypeError("terminated")); return; }
            const { done, value } = await reader.read();
            if (done) { controller.close(); return; }
            passed += value.length;
            controller.enqueue(value);
        },
    }), { status: 200, headers: res.headers });
};

const { claudeOnBedrockReady, forgetAnthropicDown, bedrockClaudeId } = await import("../src/services/claude-on-bedrock.js");
const { bedrockUsd, bedrockSpentUsd, bedrockCapUsd } = await import("../src/services/bedrock-spend.service.js");
const { streamClaudeChat, CLAUDE_CHAT_MODELS } = await import("../src/services/llm-stream-anthropic.js");

// (run without the keys, for example by a test run over every file of this folder: nothing is asked)
if (!claudeOnBedrockReady() || !process.env.ANTHROPIC_API_KEY) {
    console.log("claude-on-bedrock-live.check: no BEDROCK_API_KEY or ANTHROPIC_API_KEY in the environment, nothing asked (run it with --env-file=.env)");
    process.exit(0);
}
const show = (name, value) => console.log(`  ${name.padEnd(34)} ${value}`);
const fail = (name, e) => { console.log(`  ${name.padEnd(34)} FAILED: ${String(e?.message || e).replace(/\s+/g, " ").slice(0, 400)}`); process.exitCode = 1; };
const short = (s, n = 90) => JSON.stringify(String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n));
const used = (u) => `in ${u.input_tokens} cacheRead ${u.cache_read_input_tokens} cacheWrite ${u.cache_creation_input_tokens} out ${u.output_tokens}`;
const must = (name, ok, what) => { if (!ok) { console.log(`  ${name.padEnd(34)} WRONG: ${what}`); process.exitCode = 1; } };

// A 128 x 128 PNG: the left half red, the right half blue
function picture() {
    const W = 128, raw = Buffer.alloc((W * 3 + 1) * W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const p = y * (W * 3 + 1) + 1 + x * 3; if (x < W / 2) raw[p] = 220; else raw[p + 2] = 220; }
    const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc = (b) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
    const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(W, 4); head[8] = 8; head[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]).toString("base64");
}
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 52>>stream\nBT /F1 18 Tf 20 80 Td (The code word is MANGO.) Tj ET\nendstream\nendobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF").toString("base64");
const tool = (name, description) => ({ type: "function", function: { name, description, parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"] } } });
const PUZZLE = "Work out carefully which is larger: 17 to the power 5, or 13 to the power 6. Then call get_weather with city 'Pune' if the first is larger, or 'Nashik' if the second is. After its result, answer in one line: the larger number and the weather.";

const ask = async (args) => {
    const t0 = Date.now();
    let text = "", thought = "", first = 0;
    const before = { ...state.asked };
    const r = await streamClaudeChat({ maxTokens: 8192, timeoutMs: 120000, onToken: (t) => { first ||= Date.now() - t0; text += t; }, onThought: (t) => { thought += t; }, ...args });
    return { ...r, text, thought, ms: Date.now() - t0, first, toAnthropic: state.asked.anthropic - before.anthropic, toBedrock: state.asked.bedrock - before.bedrock };
};
const quiet = async (fn) => { const warn = console.warn, log = console.log; const lines = []; console.warn = (...a) => lines.push(a.join(" ")); console.log = (...a) => lines.push(a.join(" ")); try { return { out: await fn(), lines }; } finally { console.warn = warn; console.log = log; } };
const run = async (name, fn) => { try { const { out, lines } = await quiet(fn); return { out, lines }; } catch (e) { fail(name, e); return null; } };
const reset = (anthropic) => { state.anthropic = anthropic; forgetAnthropicDown(); };

const everyModel = process.argv.slice(2).includes("all");
const asked = process.argv.slice(2).filter((a) => a !== "all");
const models = asked.length ? asked : [...CLAUDE_CHAT_MODELS];
let spent = 0;
const startedAt = await bedrockSpentUsd(undefined, { fresh: true });
console.log(`The month's Bedrock count before: $${startedAt.toFixed(2)} of $${bedrockCapUsd()}`);

console.log("\n# 1. Anthropic failing from the start: every model answers on Bedrock");
for (const model of models) {
    reset("down");
    const got = await run(model, () => ask({ model, messages: [{ role: "system", content: "Answer in one short line." }, { role: "user", content: "Which planet is called the red planet?" }] }));
    if (!got) continue;
    const r = got.out;
    const usd = bedrockUsd(model, r.usage); spent += usd;
    show(model, `${short(r.answer, 60)}  ${r.ms} ms (first word ${r.first} ms)  ${used(r.usage)}  $${usd.toFixed(5)}  via=${r.usage.via}  -> ${bedrockClaudeId(model)}`);
    must(model, r.usage.via === "bedrock" && r.toBedrock >= 1 && /mars/i.test(r.answer || ""), `via=${r.usage.via}, asked Bedrock ${r.toBedrock} times, answer ${short(r.answer)}`);
    must(model, r.servedModel === model, `the model that answered is ${r.servedModel}`);
}

const deep = everyModel ? models : models.filter((m) => ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6", "claude-fable-5-2"].includes(m));
const few = everyModel ? deep : deep.slice(0, 2);
console.log("\n# 2. begun at Anthropic (thinking + a tool call), Anthropic failing after the tool ran: Bedrock goes on");
for (const model of deep) {
    reset("up");
    let ran = 0;
    const got = await run(model, () => ask({
        model, effort: "high", tools: [tool("get_weather", "Returns the weather of a city.")], loadedToolNames: new Set(["get_weather"]),
        toolHandlers: { get_weather: async ({ city }) => { ran++; state.anthropic = "down"; return `Sunny, 29 C in ${city}.`; } },
        messages: [{ role: "system", content: "You are careful. Think before you act." }, { role: "user", content: PUZZLE }],
    }));
    if (!got) continue;
    const r = got.out;
    spent += bedrockUsd(model, r.usage) / 2; // (about half of it was Anthropic's)
    show(model, `${short(r.answer, 80)}  tool ran ${ran}x  thought ${r.thought.length} chars  Anthropic asked ${r.toAnthropic}x, Bedrock ${r.toBedrock}x  ${r.ms} ms`);
    must(model, ran === 1 && r.usage.via === "bedrock" && r.toAnthropic >= 2 && r.toBedrock >= 1 && /4,?826,?809|13\s*(\^|to the power( of)?)\s*6|13⁶/i.test(r.answer || "") && /sunny|29/i.test(r.answer || ""), `ran=${ran} via=${r.usage.via} answer ${short(r.answer, 200)}`);
}

console.log("\n# 3. Anthropic's real stream cut in the middle of an answer: Bedrock goes on from what was shown");
for (const model of few) {
    reset(1500);
    const got = await run(model, () => ask({ model, effort: "low", messages: [{ role: "system", content: "Write plainly." }, { role: "user", content: "Write the numbers from one to sixty as words, separated by commas, in order, with nothing else." }] }));
    if (!got) continue;
    const r = got.out;
    spent += bedrockUsd(model, r.usage) / 2;
    const words = String(r.answer || "").toLowerCase();
    show(model, `${short(r.answer, 70)} ... ${short(words.slice(-60), 60)}  Anthropic asked ${r.toAnthropic}x, Bedrock ${r.toBedrock}x  ${r.ms} ms`);
    must(model, r.usage.via === "bedrock" && r.toBedrock >= 1 && /\bone\b/.test(words) && /\bsixty\b/.test(words) && /\bthirty\b/.test(words), `via=${r.usage.via}, answer ${short(r.answer, 300)}`);
    show("  (the loop's own line)", short(got.lines.find((l) => /goes on on Amazon Bedrock/.test(l)) || "none", 200));
}

console.log("\n# 4. on Bedrock from the start: thinking, a picture, a PDF, tool search, the prompt cache");
for (const model of few) {
    console.log(`  ## ${model}`);
    reset("down");
    let got = await run("thinking", () => ask({ model, effort: "high", messages: [{ role: "user", content: "A farmer has 17 sheep. All but 9 run away, then he buys twice as many as he has left, then sells 5. How many sheep does he have? Think it through, then give only the number." }] }));
    if (got) { const r = got.out; spent += bedrockUsd(model, r.usage); show("thinking (effort high)", `${short(r.answer, 30)}  thought ${r.thought.length} chars: ${short(r.thought, 70)}  ${r.ms} ms`); must("thinking", /\b22\b/.test(r.answer || ""), `answer ${short(r.answer)}`); }

    reset("down");
    got = await run("picture", () => ask({ model, messages: [{ role: "user", content: "x" }], resumeProvider: "claude", resumeConversation: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: picture() } }, { type: "text", text: "Which colour is the left half of this picture and which the right half? Answer as: left X, right Y." }] }] }));
    if (got) { const r = got.out; spent += bedrockUsd(model, r.usage); show("picture", `${short(r.answer, 60)}  ${r.ms} ms`); must("picture", /left\W+red/i.test(r.answer || "") && /right\W+blue/i.test(r.answer || ""), `answer ${short(r.answer)}`); }

    reset("down");
    got = await run("PDF", () => ask({ model, messages: [{ role: "user", content: "x" }], resumeProvider: "claude", resumeConversation: [{ role: "user", content: [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: PDF }, title: "note.pdf" }, { type: "text", text: "What is the code word in the PDF? One word." }] }] }));
    if (got) { const r = got.out; spent += bedrockUsd(model, r.usage); show("PDF", `${short(r.answer, 40)}  ${r.ms} ms`); must("PDF", /mango/i.test(r.answer || ""), `answer ${short(r.answer)}`); }

    reset("down");
    let found = "";
    got = await run("tool search", () => ask({
        model, tools: [tool("get_time", "Returns the local time of a city."), tool("get_population", "Returns how many people live in a city."), tool("get_rain_forecast", "Returns today's rain forecast of a city."), tool("get_air_quality", "Returns the air quality index of a city.")],
        loadedToolNames: new Set(["get_time"]),
        toolHandlers: { get_time: async () => "10:00", get_population: async () => "7 million", get_rain_forecast: async ({ city }) => { found = city; return "Light rain in the evening, 24 C."; }, get_air_quality: async () => "AQI 80" },
        messages: [{ role: "user", content: "Tell me today's rain forecast for Pune. Search your tools for one that gives a forecast and use it, then answer in one line." }],
    }));
    if (got) { const r = got.out; spent += bedrockUsd(model, r.usage); show("tool search (a deferred tool)", `${short(r.answer, 70)}  the tool ran for ${found || "nobody"}  ${r.ms} ms`); must("tool search", /pune/i.test(found) && /rain/i.test(r.answer || ""), `ran for ${found}, answer ${short(r.answer)}`); }

    const system = `You are a careful helper for the people of one office. ${"Keep every answer short and plain, and never guess a number. ".repeat(500)}`;
    const reads = [];
    for (const q of ["Say only: first.", "Say only: second."]) {
        reset("down");
        got = await run("cache", () => ask({ model, systemCacheBoundary: system.length, messages: [{ role: "system", content: system }, { role: "user", content: q }] }));
        if (got) { const r = got.out; spent += bedrockUsd(model, r.usage); reads.push(r.usage); }
    }
    if (reads.length === 2) {
        show("prompt cache, first message", used(reads[0]));
        show("prompt cache, second message", used(reads[1]));
        must("cache", reads[1].cache_read_input_tokens > 1000, `the second message read ${reads[1].cache_read_input_tokens} from the cache`);
        show("  (the count of each)", `first $${bedrockUsd(model, reads[0]).toFixed(5)}, second $${bedrockUsd(model, reads[1]).toFixed(5)}`);
    }

    // (a system prompt no request has carried before: the first round writes it, the round after the tool reads it)
    reset("down");
    const newSystem = `Run ${Date.now()} ${Math.random().toString(36).slice(2)}. You are a careful helper. ${"Keep every answer short and plain, and never guess a number. ".repeat(500)}`;
    got = await run("cache in one answer", () => ask({
        model, systemCacheBoundary: newSystem.length, tools: [tool("get_weather", "Returns the weather of a city.")], loadedToolNames: new Set(["get_weather"]),
        toolHandlers: { get_weather: async ({ city }) => `Sunny, 29 C in ${city}.` },
        messages: [{ role: "system", content: newSystem }, { role: "user", content: "Call get_weather for Pune, then tell me the weather in one line." }],
    }));
    if (got) {
        const r = got.out; spent += bedrockUsd(model, r.usage);
        show("prompt cache inside one answer", `${used(r.usage)}  $${bedrockUsd(model, r.usage).toFixed(5)}`);
        must("cache in one answer", r.usage.cache_creation_input_tokens > 1000 && r.usage.cache_read_input_tokens > 1000 && /sunny|29/i.test(r.answer || ""), `wrote ${r.usage.cache_creation_input_tokens}, read ${r.usage.cache_read_input_tokens}, answer ${short(r.answer)}`);
    }
}

const endedAt = await bedrockSpentUsd(undefined, { fresh: true });
console.log(`\nAsked Anthropic ${state.asked.anthropic} times and Bedrock ${state.asked.bedrock} times. About $${spent.toFixed(4)} at the models' prices; the month's Bedrock count grew by $${(endedAt - startedAt).toFixed(4)} (now $${endedAt.toFixed(2)}).`);
console.log(process.exitCode ? "SOMETHING FAILED (see above)" : "ALL PASSED");
process.exit(process.exitCode || 0);
