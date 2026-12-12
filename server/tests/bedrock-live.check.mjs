// A LIVE check of the models on Amazon Bedrock, with the real key of server/.env (a few small requests, paid from the
// AWS credit: a few cents in all). Not a unit test and not picked up by `node --test tests/*.test.mjs`: run it by hand
// after changing how Classgrid talks to Bedrock (services/bedrock.service.js).
//   node --env-file=.env tests/bedrock-live.check.mjs [model id ...]
// For each model, through the real chat loop (services/llm-stream.js streamChat), each once:
//   1. a plain answer, with the usage the loop counted and what it cost at AWS's prices
//   2. a picture (left half red, right half blue), or for a text-only model that the picture is left out with a note
//   3. a tool call and its result, twice in a row, the loop running the tool
//   4. a conversation another model started: its tool call (an id in another model's shape) and result, then this
//      model goes on (what happens when a person changes the model in the middle of a chat)
//   5. each thinking level the model has: how long it thought, and that the thinking is not in the answer
//   6. the prompt cache, with a long system prompt (a fixed front and a personal part) and a per-message note on the
//      newest message only, as the chat sends them: a first message, the same chat's second message, and another
//      person's first message. What each read from and wrote to the cache, and what it cost against no cache.
// The month's count (bedrock-spend.service.js) goes to whatever Redis the environment names; with none it stays in
// this process's memory. Nothing is written to the database (it is not connected here).
import zlib from "node:zlib";
import { BEDROCK_CHAT_MODELS, bedrockStreamProvider, bedrockEnabled } from "../src/services/bedrock.service.js";
import { bedrockUsd, bedrockSpentUsd } from "../src/services/bedrock-spend.service.js";
import { streamChat } from "../src/services/llm-stream.js";

// (run without the key, for example by a test run over every file of this folder: nothing is asked)
if (!bedrockEnabled()) {
    console.log("bedrock-live.check: no BEDROCK_API_KEY in the environment, nothing asked (run it with --env-file=.env)");
    process.exit(0);
}
const show = (name, value) => console.log(`  ${name.padEnd(30)} ${value}`);
const fail = (name, e) => { console.log(`  ${name.padEnd(30)} FAILED: ${String(e?.message || e).replace(/\s+/g, " ").slice(0, 300)}`); process.exitCode = 1; };
const short = (s, n = 90) => JSON.stringify(String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n));
const tokens = (u) => `${u?.prompt_tokens || 0}+${u?.completion_tokens || 0}`;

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
const PNG = picture();
const LOOKUP = [{ type: "function", function: { name: "lookup", description: "Looks up a fact", parameters: { type: "object", properties: { q: { type: "string" } }, required: ["q"] } } }];
const PUZZLE = "A farmer has 17 sheep. All but 9 run away, then he buys twice as many as he has left, then sells 5. How many sheep does he have? Give only the number.";
// (the Effort levels each model has, as the model menu offers them: client ModelPicker.tsx `efforts`)
const LEVELS = { "kimi-k3": ["low", undefined, "high"], "qwen3-vl-235b": [undefined, "high"], "kimi-k2.5": [undefined, "high"], "nova-2-lite": ["low", undefined, "high"], "ergo-1.0": [undefined],
    // (Grok and GPT, 2026-12-11: GPT has every level, but GPT 5.5 and 5.4 have no Max; Grok has Low, Medium and High)
    "grok-4.7": ["low", undefined, "high"], "grok-4.6": ["low", undefined, "high"],
    ...Object.fromEntries(["gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-sol", "gpt-6.1-terra", "gpt-6-astra", "gpt-6-sol", "gpt-6-luna", "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna"].map((id) => [id, ["low", undefined, "high", "xhigh", "max"]])),
    "gpt-5.5": ["low", undefined, "high", "xhigh"], "gpt-5.4": ["low", undefined, "high", "xhigh"] };

const asked = process.argv.slice(2);
const models = asked.length ? asked : [...BEDROCK_CHAT_MODELS.keys()];
let spent = 0;
for (const model of models) {
    const entry = BEDROCK_CHAT_MODELS.get(model);
    if (!entry) { console.log(`\n# ${model}: not a Bedrock model of Classgrid's`); process.exitCode = 1; continue; }
    console.log(`\n# ${entry.name} (${model} -> ${entry.callId})`);
    const ask = async (args) => {
        const t0 = Date.now();
        let first = 0, thought = "";
        const r = await streamChat({ provider: bedrockStreamProvider(model, { effort: args.effort }), tools: [], maxTokens: 4000, maxToolDepth: 0, timeoutMs: 180000, ...args,
            onToken: () => { first ||= Date.now() - t0; }, onThought: (p) => { first ||= Date.now() - t0; thought += p; } });
        spent += bedrockUsd(model, r.usage);
        return { ...r, ms: Date.now() - t0, first, thought };
    };

    try {
        const r = await ask({ messages: [{ role: "system", content: "Answer in one short sentence." }, { role: "user", content: "What is the capital of France?" }] });
        show("1. plain answer", `${short(r.answer)} | first sign ${r.first} ms, done ${r.ms} ms | tokens ${tokens(r.usage)} | $${bedrockUsd(model, r.usage).toFixed(6)}`);
    } catch (e) { fail("1. plain answer", e); }

    try {
        const r = await ask({ seesImages: !entry.blind, messages: [{ role: "user", content: [{ type: "text", text: "What colour is the left half of this picture, and the right half? One short line. If you see no picture, say so." }, { type: "image_url", image_url: { url: `data:image/png;base64,${PNG}` } }] }] });
        const sees = /red/i.test(r.answer) && /blue/i.test(r.answer);
        show(`2. picture${entry.blind ? " (text-only model)" : ""}`, `${short(r.answer)} | tokens ${tokens(r.usage)}`);
        if (!entry.blind && !sees) fail("2. picture", "the answer does not name red and blue");
        if (entry.blind && sees) fail("2. picture", "a text-only model named the colours");
    } catch (e) { fail("2. picture", e); }

    try {
        let ran = 0;
        const r = await ask({ tools: LOOKUP, maxToolDepth: 6, messages: [{ role: "system", content: "Use the lookup tool for facts you do not have; call it once per fact." }, { role: "user", content: "Look up the opening time of the Tamarind Lane library, then look up the name of its librarian, then tell me both." }],
            // (facts no model can know by itself: only the tool has them)
            toolHandlers: { lookup: async ({ q }) => { ran++; return /librarian|name|who/i.test(String(q)) ? "Asha Kulkarni" : "7:35 in the morning"; } } });
        show("3. tool calls", `${short(r.answer)} | tool ran ${ran}x | tokens ${tokens(r.usage)}`);
        if (ran < 1 || !/7:35/.test(r.answer)) fail("3. tool calls", `the tool ran ${ran} times and the answer has ${/7:35/.test(r.answer) ? "" : "not "}the fact`);
    } catch (e) { fail("3. tool calls", e); }

    try {
        let ran = 0;
        const r = await ask({ tools: LOOKUP, maxToolDepth: 4, toolHandlers: { lookup: async () => { ran++; return "Asha Kulkarni"; } }, messages: [
            { role: "system", content: "Use the lookup tool for facts you do not have; call it once per fact." },
            { role: "user", content: "Look up the opening time of the Tamarind Lane library and the name of its librarian, then tell me both." },
            // (what another model did before this one: an id no Bedrock model would make)
            { role: "assistant", content: "Let me look.", tool_calls: [{ id: "chatcmpl-tool-9f3a:01.x", type: "function", function: { name: "lookup", arguments: "{\"q\":\"opening time of the Tamarind Lane library\"}" } }] },
            { role: "tool", tool_call_id: "chatcmpl-tool-9f3a:01.x", content: "7:35 in the morning" },
        ] });
        show("4. taken over in the middle", `${short(r.answer)} | its own tool calls: ${ran} | tokens ${tokens(r.usage)}`);
        if (!/7:35/.test(r.answer)) fail("4. taken over in the middle", "the answer lost the earlier tool's result");
    } catch (e) { fail("4. taken over in the middle", e); }

    for (const effort of LEVELS[model] || [undefined]) {
        const name = `5. effort ${effort || "medium (the usual)"}`;
        try {
            const r = await ask({ effort, thinking: "all", messages: [{ role: "user", content: PUZZLE }] });
            show(name, `${short(r.answer, 40)} | thinking ${r.thought.length} chars | done ${r.ms} ms | tokens ${tokens(r.usage)}`);
            if (/<\/?think>/.test(r.answer)) fail(name, "the thinking tag is in the answer");
        } catch (e) { fail(name, e); }
    }
}
if (process.env.BEDROCK_CHECK_CACHE !== "off") {
    console.log("\n# The prompt cache (read / written, of the input)");
    const stamp = Date.now();
    const fixed = Array.from({ length: 150 }, (_, i) => `Rule ${i + 1} (${stamp}): answer clearly, keep to what the user asked, use a tool only when it is needed, never invent facts, and check your work before you answer.`).join("\n");
    const personal = (who) => `\n--- USER CONTEXT ---\nVerified Name: ${who}. ${`A saved note about ${who}. `.repeat(60)}`;
    const note = (n) => `\n\n[Notes from Classgrid for this message. They are not from the user.]\nThe time is 10:4${n} am.\n[End of the notes. The user's message is above.]`;
    for (const model of models) {
        const entry = BEDROCK_CHAT_MODELS.get(model);
        if (!entry) continue;
        const ask = async (who, messages) => {
            const r = await streamChat({ provider: bedrockStreamProvider(model, { systemBoundary: fixed.length }), messages: [{ role: "system", content: fixed + personal(who) }, ...messages], tools: [], maxTokens: 300, maxToolDepth: 0, timeoutMs: 120000 });
            const u = r.usage;
            const flat = bedrockUsd(model, { prompt_tokens: u.prompt_tokens, completion_tokens: u.completion_tokens });
            spent += bedrockUsd(model, u);
            return `${String(u.cache_read_input_tokens || 0).padStart(6)} / ${String(u.cache_creation_input_tokens || 0).padStart(6)} of ${String(u.prompt_tokens).padStart(6)} | $${bedrockUsd(model, u).toFixed(5)} (no cache: $${flat.toFixed(5)})`;
        };
        try {
            console.log(`  ${entry.name}`);
            console.log(`    first message              ${await ask("Asha", [{ role: "user", content: "Say hi in three words." + note(1) }])}`);
            // (a moment for the cache to be readable everywhere)
            await new Promise((res) => setTimeout(res, 3000));
            console.log(`    the chat's second message  ${await ask("Asha", [{ role: "user", content: "Say hi in three words." }, { role: "assistant", content: "Hi there, friend." }, { role: "user", content: "Now say bye in two words." + note(2) }])}`);
            await new Promise((res) => setTimeout(res, 3000));
            console.log(`    another person's first     ${await ask("Ravi", [{ role: "user", content: "Say hi in three words." + note(3) }])}`);
        } catch (e) { fail(`6. cache (${model})`, e); }
    }
}
console.log(`\nThis run cost about $${spent.toFixed(4)} at AWS's prices. The month's count now: $${(await bedrockSpentUsd(undefined, { fresh: true })).toFixed(4)}`);
process.exit(process.exitCode || 0);
