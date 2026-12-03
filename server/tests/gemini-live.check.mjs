// A LIVE check of the Gemini stand-in paths, with the real Google Cloud key of server/.env (a few small requests,
// paid from the Google Cloud credit). Not a unit test and not picked up by `node --test tests/*.test.mjs`: run it by
// hand after changing how Classgrid talks to Gemini.
//   node --env-file=.env tests/gemini-live.check.mjs [picture.png]
// What it asks, each once:
//   1. one plain request (cap-fallback.service.js geminiAnswers: the task checker's way)
//   2. a picture read (geminiSeesImage: the picture reader's way), when a picture's path is given
//   3. the chat loop on a Gemini model with no tools (the summary's way: services/llm-stream.js streamChat)
//   4. the chat loop taking a conversation over in the middle: a tool call another model made, its result, and
//      Gemini goes on from there (the stand-in's way; Google refuses this without the taken-over signature)
//   5. a spoken answer's request (voice-stream.js messages for Gemini, read back as a voice turn reads them)
import fs from "node:fs";
import { geminiAnswers, geminiSeesImage, GEMINI_SMALL, GEMINI_FLASH, GEMINI_HARD } from "../src/services/cap-fallback.service.js";
import { geminiStreamProvider, signTakenOverCalls } from "../src/services/gemini.service.js";
import { streamChat, noThinkingFor } from "../src/services/llm-stream.js";
import { toOpenAiMessages, toOpenAiTool, readOpenAiStream, fromOpenAiAnswer } from "../src/services/voice-stream.js";

// (run without the key, for example by a test run over every file of this folder: nothing is asked)
if (!String(process.env.GEMINI_CLOUD_API_KEY || "").trim()) {
    console.log("gemini-live.check: no GEMINI_CLOUD_API_KEY in the environment, nothing asked (run it with --env-file=.env)");
    process.exit(0);
}
const show = (name, value) => console.log(`${name.padEnd(34)} ${value}`);
const fail = (name, e) => { console.log(`${name.padEnd(34)} FAILED: ${String(e?.message || e).slice(0, 300)}`); process.exitCode = 1; };

try {
    const r = await geminiAnswers(GEMINI_SMALL, [{ role: "system", content: "Answer with one word." }, { role: "user", content: "Is water wet? yes or no" }], { maxTokens: 200, temperature: 0 });
    show(`1. one request (${GEMINI_SMALL})`, `"${r.answer}" | tokens ${r.usage.prompt_tokens}+${r.usage.completion_tokens}`);
} catch (e) { fail("1. one request", e); }

if (process.argv[2]) {
    try {
        const r = await geminiSeesImage(GEMINI_SMALL, fs.readFileSync(process.argv[2]), "What is in this picture? One short sentence.");
        show(`2. picture (${GEMINI_SMALL})`, `"${r.answer.slice(0, 110)}" | tokens ${r.usage.total_tokens}`);
    } catch (e) { fail("2. picture", e); }
}

try {
    const input = "PREVIOUS MEMORY:\n(empty)\n\nNEW MESSAGES (1 to 4):\n\n[1] USER: My name is Asha and my favourite number is 42. Please remember it.\n\n[2] ASSISTANT: Noted, Asha: 42.\n\n[3] USER: Make a file notes.txt on my Desktop with the word hello.\n\n[4] ASSISTANT: Done: C:\\Users\\asha\\Desktop\\notes.txt holds the word hello.";
    const r = await streamChat({
        provider: geminiStreamProvider(GEMINI_FLASH),
        messages: [{ role: "system", content: "You keep the long-term memory of one chat. Output exactly two Markdown sections: '## User facts' and '## Task state'. Write only what the messages say." }, { role: "user", content: input }],
        tools: [], maxTokens: 3000, maxToolDepth: 0, timeoutMs: 90000,
    });
    show(`3. chat loop, no tools (${GEMINI_FLASH})`, `${String(r.answer || "").replace(/\s+/g, " ").slice(0, 150)} | tokens ${r.usage.prompt_tokens}+${r.usage.completion_tokens}=${r.usage.total_tokens}`);
} catch (e) { fail("3. chat loop, no tools", e); }

for (const model of [GEMINI_HARD, GEMINI_FLASH]) {
    try {
        const tools = [{ type: "function", function: { name: "lookup", description: "Looks up a fact", parameters: { type: "object", properties: { q: { type: "string" } }, required: ["q"] } } }];
        let ran = 0;
        // (the first two messages after the question are what another model did before Gemini took over)
        const taken = signTakenOverCalls([
            { role: "system", content: "You are a helpful assistant. Use the lookup tool for facts you do not have; call it once per fact." },
            { role: "user", content: "Look up the capital of Wakanda and the name of its ruler, then tell me both." },
            { role: "assistant", content: "Let me look.", tool_calls: [{ id: "call_a1", type: "function", function: { name: "lookup", arguments: "{\"q\":\"capital of Wakanda\"}" } }] },
            { role: "tool", tool_call_id: "call_a1", content: "Birnin Zana" },
        ]);
        const r = await streamChat({
            provider: geminiStreamProvider(model), messages: taken, tools, maxTokens: 2000, maxToolDepth: 4, timeoutMs: 90000,
            toolHandlers: { lookup: async () => { ran++; return "T'Challa"; } },
        });
        show(`4. taken over in the middle (${model})`, `${String(r.answer || "").replace(/\s+/g, " ").slice(0, 120)} | its own tool calls: ${ran} | tokens ${r.usage.total_tokens}`);
    } catch (e) { fail(`4. taken over in the middle (${model})`, e); }
}

try {
    const provider = geminiStreamProvider(GEMINI_FLASH);
    const tools = [{ name: "weather", description: "The weather in a city", input_schema: { type: "object", properties: { city: { type: "string" } }, required: ["city"] } }];
    const call = [
        { role: "user", content: "What's the weather in Pune?" },
        { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "weather", input: { city: "Pune" } }] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "31 degrees, sunny" }] },
    ];
    const sentences = [];
    const res = await fetch(provider.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...provider.headers },
        body: JSON.stringify({ model: provider.model, max_tokens: 2048, stream: true, stream_options: { include_usage: true }, ...noThinkingFor(provider.model), messages: toOpenAiMessages("You are on a voice call. Answer in one short sentence.", call, { gemini: true }), tools: tools.map(toOpenAiTool), tool_choice: "auto" }),
        signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const read = await readOpenAiStream(res, (s) => sentences.push(s));
    const content = fromOpenAiAnswer(read.choice.message);
    show(`5. spoken answer (${GEMINI_FLASH})`, `${sentences.length} sentence(s): "${sentences.join(" ").slice(0, 100)}" | blocks ${content.map((b) => b.type).join(",")} | usage ${JSON.stringify(read.usage).slice(0, 120)}`);
} catch (e) { fail("5. spoken answer", e); }

process.exit(process.exitCode || 0);
