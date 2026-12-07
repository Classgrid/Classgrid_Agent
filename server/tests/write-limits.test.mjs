// What the AI is told about how much it can write in one step (services/write-limits.js; owner, 2026-12-07: "add a
// rule into the system prompt: 1200 for an artifact and 2500 on the computer, tell what the limit is for a cloud
// project too; when it is not possible make it into parts, don't keep writing or loop; add it so it is safe").
//   1. the rule in the system prompt says the real numbers: the ones the server enforces, read from where they live
//   2. a tool call cut off at the step limit is answered with what to do now, for each kind of call
//   3. in the chat loop (every model but Claude): the cut-off call is not run, the model is told how to send it so
//      that it fits, and a call whose input is simply wrong is told that, as before
// The model is a stand-in that plays a script, so no AI model is asked.
// Run: node --experimental-test-module-mocks --test tests/write-limits.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_CLOUD_API_KEY = "test-key";
let script = []; // what the model answers, one entry per request
const sent = [];
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("");
mock.module("../src/services/cf-neuron-cap.service.js", {
    namedExports: {
        isCfNeuronCapError: () => false,
        capSettings: async () => ({ enabled: false, cap: 9500 }),
        spokenForToday: async () => 0,
        cfAiFetch: async (url, init) => {
            sent.push(JSON.parse(init.body));
            return new Response(sse(script.shift()) + "data: [DONE]\n\n", { status: 200, headers: { "content-type": "text/event-stream" } });
        },
    },
});
mock.module("../src/services/model-access.service.js", { namedExports: { disabledModels: async () => [] } });

const { WRITE_LIMITS_PROMPT, cutOffAdvice, PIECE_LINES } = await import("../src/services/write-limits.js");
const { ROUND_OUTPUT_CAP, ROUND_OUTPUT_LINES } = await import("../src/services/answer-meter.js");
const { PART_LINES, MAX_PARTS, SEND_IN_PARTS } = await import("../src/services/page-parts.service.js");
const { PAGE_HTML_MAX_BYTES } = await import("../src/services/share-page.helpers.js");
const { streamChat } = await import("../src/services/llm-stream.js");
const { geminiStreamProvider } = await import("../src/services/gemini.service.js");

test("1. the rule in the system prompt says the real numbers, for a file anywhere and for an artifact", () => {
    assert.deepEqual([ROUND_OUTPUT_LINES, PART_LINES, MAX_PARTS, PAGE_HTML_MAX_BYTES], [2500, 1200, 20, 8 * 1024 * 1024]);
    assert.ok(ROUND_OUTPUT_LINES * 12.8 <= ROUND_OUTPUT_CAP, "what the AI is told fits in what one step may write");
    assert.match(WRITE_LIMITS_PROMPT, /^\n\nHOW MUCH YOU CAN WRITE IN ONE STEP:\n1\. /);
    // (a file: the same limit in a cloud project, on the computer and in the Sandbox; it is the most, not a must)
    assert.match(WRITE_LIMITS_PROMPT, /One step \(one tool call, or one reply\) holds at most about 2,500 lines of code or text\. It is the same in a cloud project, on the user's computer and in the Sandbox\. Writing less is always fine\./);
    // (an artifact)
    assert.match(WRITE_LIMITS_PROMPT, /An artifact \(publish_page\) takes at most about 1,200 lines in one call\. A longer artifact is sent in parts: .*\(at most 20 parts, 8 MB in all\)\./);
    // (longer than that: pieces, never the same call again)
    assert.match(WRITE_LIMITS_PROMPT, /A file longer than about 2,500 lines is written in pieces: create it with its first piece/);
    assert.match(WRITE_LIMITS_PROMPT, /add a piece with edit_project_file/);
    assert.match(WRITE_LIMITS_PROMPT, /A call that was cut off was too long, and nothing of it was saved\. Never send the same call again and never keep trying it: send it in smaller parts or pieces/);
    assert.equal((WRITE_LIMITS_PROMPT.match(/^\d\. /gm) || []).length, 4);
    assert.ok(WRITE_LIMITS_PROMPT.length < 1700, "short: it is sent with every chat");
    for (const old of ["4,000", "15 MB", "64,000"]) assert.equal(WRITE_LIMITS_PROMPT.includes(old), false, old);
});

test("2. a tool call cut off at the step limit is answered with what to do now", () => {
    const page = cutOffAdvice("publish_page");
    assert.ok(page.startsWith("Error: this publish_page call was cut off before its input was complete, so nothing was published. Do not send the same call again. "));
    assert.ok(page.endsWith(SEND_IN_PARTS));
    assert.match(page, /the first part \(up to about 1,200 lines/);

    const file = cutOffAdvice("write_project_file");
    assert.match(file, /^Error: this write_project_file call was cut off before its input was complete, so nothing was written\. The file is too long for one call\. Do not send the same call again\. Write it in pieces of at most about 1,000 lines: create the file with its first piece/);
    assert.match(file, /then add each next piece to its end with edit_project_file/);
    assert.ok(PIECE_LINES < ROUND_OUTPUT_LINES / 2, "the pieces after a cut-off are well under the limit");

    assert.match(cutOffAdvice("edit_project_file"), /so nothing was changed\. Do not send the same call again\. Make the change in several smaller calls, each with at most about 1,000 lines of new text\.$/);
    assert.match(cutOffAdvice("run_code"), /so nothing was run\. Do not send the same call again\. Send shorter code: a long file is written over several calls/);
    assert.equal(cutOffAdvice("make_office_file"), "Error: this make_office_file call was cut off before its input was complete, so it did not run. Do not send the same call again. Send it with shorter input, or split the work over several calls.");
    for (const name of ["publish_page", "write_project_file", "edit_project_file", "run_code", "anything", ""]) assert.ok(cutOffAdvice(name).includes("Do not send the same call again."), name);
});

// ── 3. the chat loop ──
const messages = [{ role: "system", content: "You are the assistant." }, { role: "user", content: "write the big file" }];
const tool = (name, properties) => ({ type: "function", function: { name, description: name, parameters: { type: "object", properties } } });
const tools = [tool("write_project_file", { path: { type: "string" }, content: { type: "string" } }), tool("edit_project_file", { path: { type: "string" } }), tool("publish_page", { title: { type: "string" }, html: { type: "string" } })];
const callRound = (name, args, finish) => [
    { choices: [{ delta: { tool_calls: [{ index: 0, id: `call_${name}`, function: { name, arguments: args } }] } }] },
    { choices: [{ delta: {}, finish_reason: finish }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } },
];
const answer = (text) => [
    { choices: [{ delta: { content: text } }] },
    { choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 200, completion_tokens: 20, total_tokens: 220 } },
];
const provider = () => ({ ...geminiStreamProvider("gemini-3.8-flash"), silenceMs: 5000 });
const toolAnswers = (request) => request.messages.filter((m) => m.role === "tool").map((m) => m.content);

test("3. a file write cut off at the limit is not run, and the model is told to write it in pieces; then it does", async () => {
    // (the call's input stops in the middle of the file: the round ended at its length limit)
    const cut = "{\"path\":\"C:\\\\Users\\\\me\\\\big.js\",\"content\":\"line 1\\nline 2\\nline 3";
    const first = JSON.stringify({ path: "C:\\Users\\me\\big.js", content: "line 1\nline 2\n" });
    const next = JSON.stringify({ path: "C:\\Users\\me\\big.js" });
    script = [callRound("write_project_file", cut, "length"), callRound("write_project_file", first, "tool_calls"), callRound("edit_project_file", next, "tool_calls"), answer("The file is written, in two pieces.")];
    sent.length = 0;
    const ran = [];
    const r = await streamChat({
        provider: provider(), messages, tools, maxTokens: 32000, maxToolDepth: 10,
        toolHandlers: {
            write_project_file: async (args) => { ran.push(["write", args.content]); return "Created big.js (3 lines, +3 -0)."; },
            edit_project_file: async () => { ran.push(["edit"]); return "Edited big.js."; },
        },
    });
    assert.equal(r.answer, "The file is written, in two pieces.");
    assert.deepEqual(ran, [["write", "line 1\nline 2\n"], ["edit"]], "the cut-off call never ran; the pieces did");
    // (what the model was told after the cut-off call)
    assert.deepEqual(toolAnswers(sent[1]), [cutOffAdvice("write_project_file")]);
    assert.equal(sent.length, 4, "one cut-off call, then the work: no loop");
});

test("3b. a page cut off at the limit: the model is told to send it in parts", async () => {
    script = [callRound("publish_page", "{\"title\":\"Nova\",\"html\":\"<!DOCTYPE html><html><body><p>row", "length"), answer("I will send it in parts.")];
    sent.length = 0;
    let published = 0;
    await streamChat({ provider: provider(), messages, tools, maxTokens: 32000, maxToolDepth: 10, toolHandlers: { publish_page: async () => { published += 1; return "Published"; } } });
    assert.equal(published, 0);
    assert.deepEqual(toolAnswers(sent[1]), [cutOffAdvice("publish_page")]);
});

test("3c. a call whose input is simply wrong (not cut off) is told that, as before", async () => {
    script = [callRound("write_project_file", "{\"path\": oops}", "tool_calls"), answer("Sorry, sending it again properly.")];
    sent.length = 0;
    let ran = 0;
    await streamChat({ provider: provider(), messages, tools, maxTokens: 32000, maxToolDepth: 10, toolHandlers: { write_project_file: async () => { ran += 1; return "Created"; } } });
    assert.equal(ran, 0);
    assert.deepEqual(toolAnswers(sent[1]), ["Error: Invalid JSON arguments."]);
});
