// The conversation a Claude model gets, with the markers of the tool groups a chat loaded part-way
// (services/llm-stream-anthropic.js toClaudeMessages; utils/tool-markers.js). Checked here:
//   - a conversation with no markers is what it was before
//   - a marker is a system message after its user message: its head text, a tool_addition block for each of its
//     tools that is deferred in the request, then its tail text (the rules)
//   - the API wants a system message to be followed by an assistant message or to end the conversation: after two
//     user messages in a row the marker waits for the assistant message; with the newest message it ends the list
//   - the marker between the last two user messages carries a cache point on its first text (a cache point looks
//     back 20 blocks, and every tool_addition block counts); older markers and a marker at the end carry none
//   - a marker in the middle is the same bytes at the same place on the next message (what the cache compares)
//   - the conversation never carries more than two cache points of its own, and never one on its very last block
//     (the API refuses a request whose last block has a one-hour point next to the automatic five-minute one)
// Run: node --experimental-test-module-mocks --test tests/claude-tool-markers.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

mock.module("../src/services/cf-neuron-cap.service.js", { namedExports: { cfAiFetch: async () => { throw new Error("not used"); }, isCfNeuronCapError: () => false } });
const { toClaudeMessages } = await import("../src/services/llm-stream-anthropic.js");

const H1 = { type: "ephemeral", ttl: "1h" };
const add = (name) => ({ type: "tool_addition", tool: { type: "tool_reference", name } });
const sys = { role: "system", content: "SYSTEM PROMPT" };
const blocksOf = (m) => (Array.isArray(m.content) ? m.content : [{ type: "text", text: m.content }]);
const points = (list) => list.reduce((n, m) => n + blocksOf(m).filter((b) => b.cache_control).length, 0);
const lastBlock = (list) => blocksOf(list[list.length - 1]).slice(-1)[0];
// what the model reads, without the cache points (they are not part of what the cache compares)
const plain = (list) => list.flatMap((m) => blocksOf(m).map(({ cache_control, ...b }) => `${m.role}:${JSON.stringify(b)}`));

test("no markers: the conversation is what it was", () => {
    const u0 = { role: "user", content: "hello" }, a1 = { role: "assistant", content: "hi" }, u2 = { role: "user", content: "more", perMessageNote: "[time]" };
    const out = toClaudeMessages([sys, u0, a1, u2], []);
    assert.deepEqual(out, [
        { role: "user", content: "hello" },
        { role: "assistant", content: "hi" },
        { role: "user", content: [{ type: "text", text: "more", cache_control: H1 }, { type: "text", text: "[time]" }] },
    ]);
    assert.deepEqual(toClaudeMessages([sys, u0, a1, { ...u2 }], [], new Map(), new Set()), out);
});

test("a chat's first message: the marker ends the conversation, with no cache point of its own", () => {
    const u0 = { role: "user", content: "make a pdf", perMessageNote: "[time]" };
    const out = toClaudeMessages([sys, u0], [], new Map([[u0, { head: "LOADED", tools: ["generate_pdf", "get_timezone_time", "edit_pdf"], tail: "RULES" }]]), new Set(["generate_pdf", "edit_pdf"]));
    assert.deepEqual(out, [
        { role: "user", content: [{ type: "text", text: "make a pdf", cache_control: H1 }, { type: "text", text: "[time]" }] },
        // (get_timezone_time is loaded in the front of the request: only deferred tools are switched on)
        { role: "system", content: [{ type: "text", text: "LOADED" }, add("generate_pdf"), add("edit_pdf"), { type: "text", text: "RULES" }] },
    ]);
    assert.equal(lastBlock(out).cache_control, undefined);
});

test("a group that joins later sits in front of the last answer, with a cache point on its first text", () => {
    const u0 = { role: "user", content: "hello" }, a1 = { role: "assistant", content: "hi" };
    const note = { role: "system", content: "[SYSTEM NOTE - YOUR BACKGROUND TOOL MEMORY FOR THIS TURN: ...]" };
    const u2 = { role: "user", content: "make a pdf", perMessageNote: "[time 1]" };
    const marker = { head: "LOADED", tools: ["generate_pdf"], tail: "RULES" };
    const turn1 = toClaudeMessages([sys, u0, a1, note, u2], [], new Map([[u0, marker]]), new Set(["generate_pdf"]));
    assert.deepEqual(turn1, [
        { role: "user", content: "hello" },
        { role: "system", content: [{ type: "text", text: "LOADED", cache_control: H1 }, add("generate_pdf"), { type: "text", text: "RULES" }] },
        { role: "assistant", content: "hi" },
        { role: "user", content: [{ type: "text", text: note.content }, { type: "text", text: "make a pdf", cache_control: H1 }, { type: "text", text: "[time 1]" }] },
    ]);
    assert.equal(points(turn1), 2);
    // the next message: everything up to and including "make a pdf" is the same, so it is read from the cache
    const h0 = { role: "user", content: "hello" }, h1 = { role: "assistant", content: "hi" }, h2 = { role: "user", content: "make a pdf" }, h3 = { role: "assistant", content: "done" };
    const u4 = { role: "user", content: "thanks", perMessageNote: "[time 2]" };
    const turn2 = toClaudeMessages([sys, h0, h1, { ...note }, h2, h3, u4], [], new Map([[h0, marker]]), new Set(["generate_pdf"]));
    const first = plain(turn1), second = plain(turn2);
    const cached = first.indexOf(`user:${JSON.stringify({ type: "text", text: "make a pdf" })}`) + 1;
    assert.equal(cached, 7);
    assert.deepEqual(second.slice(0, cached), first.slice(0, cached));
    // (the marker is no longer between the last two user messages: only the newest message carries a point)
    assert.equal(points(turn2), 1);
});

test("an older marker carries no cache point; a marker at the end carries none either", () => {
    const u0 = { role: "user", content: "make a pdf" }, a1 = { role: "assistant", content: "done" };
    const u2 = { role: "user", content: "ok" }, a3 = { role: "assistant", content: "yes" };
    const u4 = { role: "user", content: "now a picture", perMessageNote: "[time]" };
    const markers = new Map([[u0, { head: "PDF TOOLS", tools: ["generate_pdf"], tail: "PDF RULES" }], [u4, { head: "PICTURE TOOLS", tools: ["generate_image"], tail: "PICTURE RULES" }]]);
    const out = toClaudeMessages([sys, u0, a1, u2, a3, u4], [{ type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } }], markers, new Set(["generate_pdf", "generate_image"]));
    assert.deepEqual(out, [
        { role: "user", content: "make a pdf" },
        { role: "system", content: [{ type: "text", text: "PDF TOOLS" }, add("generate_pdf"), { type: "text", text: "PDF RULES" }] },
        { role: "assistant", content: "done" },
        { role: "user", content: "ok" },
        { role: "assistant", content: "yes" },
        { role: "user", content: [{ type: "text", text: "now a picture", cache_control: H1 }, { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } }, { type: "text", text: "[time]" }] },
        { role: "system", content: [{ type: "text", text: "PICTURE TOOLS" }, add("generate_image"), { type: "text", text: "PICTURE RULES" }] },
    ]);
    assert.equal(points(out), 1);
    assert.equal(lastBlock(out).cache_control, undefined);
});

test("two user messages in a row: the markers wait for the assistant message, in order", () => {
    const u0 = { role: "user", content: "make a pdf" }, u1 = { role: "user", content: "and a picture" }, a2 = { role: "assistant", content: "both done" };
    const u3 = { role: "user", content: "good", perMessageNote: "[time]" };
    const markers = new Map([[u0, { head: "PDF TOOLS", tools: ["generate_pdf"], tail: "PDF RULES" }], [u1, { head: "PICTURE TOOLS", tools: ["generate_image"], tail: "PICTURE RULES" }]]);
    const out = toClaudeMessages([sys, u0, u1, a2, u3], [], markers, new Set(["generate_pdf", "generate_image"]));
    assert.deepEqual(out.slice(0, 4), [
        { role: "user", content: "make a pdf" },
        { role: "user", content: "and a picture" },
        { role: "system", content: [{ type: "text", text: "PDF TOOLS", cache_control: H1 }, add("generate_pdf"), { type: "text", text: "PDF RULES" }, { type: "text", text: "PICTURE TOOLS" }, add("generate_image"), { type: "text", text: "PICTURE RULES" }] },
        { role: "assistant", content: "both done" },
    ]);
    assert.equal(points(out), 2);
    // every system message is followed by an assistant message or ends the list
    out.forEach((m, k) => { if (m.role === "system") assert.ok(k === out.length - 1 || out[k + 1].role === "assistant"); });
});

test("a leading assistant message is still left out, and the marker of an empty user message is not lost", () => {
    const a0 = { role: "assistant", content: "older answer" }, u1 = { role: "user", content: "   " }, u2 = { role: "user", content: "go on" }, a3 = { role: "assistant", content: "ok" };
    const u4 = { role: "user", content: "next" };
    const out = toClaudeMessages([sys, a0, u1, u2, a3, u4], [], new Map([[u1, { head: "RULES", tools: [], tail: "" }]]), new Set());
    assert.deepEqual(out, [
        { role: "user", content: "go on" },
        { role: "system", content: [{ type: "text", text: "RULES", cache_control: H1 }] },
        { role: "assistant", content: "ok" },
        { role: "user", content: "next" },
    ]);
});
