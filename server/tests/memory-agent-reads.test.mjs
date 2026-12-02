// What the chat's memory writer and a saved message ask of the database (services/ai-chat.service.js). After every
// saved message the whole chat was downloaded, every message with all its steps, only to be counted, and every
// saved message came straight back in full: Supabase's notice of 2026-12-02 said the project had sent out 5.62 GB of
// the free plan's 5 GB. Checked here, on a stand-in for the database that notes every request:
//   - a message saved when no memory update is due: one count, no message is downloaded
//   - an update that is due reads only the messages after the last summary, and the summary covers the whole chat
//   - a desktop chat between two 8-message marks reads only the messages after the last summary, to see if it grew big
//   - /compact (force) updates between marks; a chat shorter than 8 messages is only counted
//   - a saved message gets back its id and time, not its text
// Run: node --experimental-test-module-mocks --test tests/memory-agent-reads.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

let rows = []; // the chat's messages
let session = { long_term_memory: "" };
let requests = []; // every request: { table, op, columns, head, range, rows (how many came back) }
let clientApp = "web";
const query = (table) => {
    const q = { table, op: "select", columns: "*", head: false, range: null };
    const run = () => {
        if (q.table === "ai_chat_sessions") {
            if (q.op === "update") { session = { ...session, ...q.values }; requests.push({ ...q, rows: 0 }); return { data: null, error: null }; }
            requests.push({ ...q, rows: 1 });
            return { data: session, error: null };
        }
        if (q.op === "insert") {
            const row = { id: `m${rows.length + 1}`, created_at: "2026-12-02T00:00:00Z", ...q.values };
            rows.push(row);
            requests.push({ ...q, rows: 1 });
            return { data: Object.fromEntries(String(q.columns).split(",").map((c) => c.trim()).filter((c) => c !== "*").map((c) => [c, row[c]])), error: null };
        }
        if (q.head) { requests.push({ ...q, rows: 0 }); return { data: null, count: rows.length, error: null }; }
        const data = q.range ? rows.slice(q.range[0], q.range[1] + 1) : rows.slice();
        requests.push({ ...q, rows: data.length });
        return { data, error: null };
    };
    const chain = {
        select: (columns = "*", opts = {}) => { q.columns = columns; q.head = !!opts.head; return chain; },
        insert: (list) => { q.op = "insert"; q.values = list[0]; return chain; },
        update: (values) => { q.op = "update"; q.values = values; return chain; },
        eq: () => chain,
        order: () => chain,
        range: (from, to) => { q.range = [from, to]; return chain; },
        single: async () => run(),
        then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
    };
    return chain;
};
mock.module("../src/config/supabaseClient.js", { namedExports: { primarySupabaseClient: { from: query } } });
mock.module("../src/config/logger.js", { defaultExport: { info() {}, warn() {}, error() {} } });
mock.module("../src/config/redis.js", { defaultExport: { set: async () => "OK", del: async () => 1, get: async (k) => (String(k).startsWith("chatwake:meta:") ? JSON.stringify({ clientApp }) : null) } });
mock.module("../src/services/ai-chat-grid.service.js", { namedExports: { gridLabelMap: async () => null } });
mock.module("../src/services/cap-fallback.service.js", { namedExports: { claudeWhenCapped: async () => null, claudeSwitches: async () => ({}) } });
let summarized = [];
mock.module("../src/services/llm-stream-anthropic.js", { namedExports: { streamClaudeChat: async ({ messages }) => { summarized.push(messages[1].content); return { answer: "User facts: none. Task state: testing.", usage: { total_tokens: 0 } }; } } });
const { triggerMemoryAgent, saveMessage } = await import("../src/services/ai-chat.service.js");

const fill = (n, size = 40) => { rows = Array.from({ length: n }, (_, i) => ({ id: `m${i + 1}`, role: i % 2 === 0 ? "user" : "assistant", content: `message ${i + 1} ${"x".repeat(size)}`, created_at: `2026-12-02T00:00:${String(i).padStart(2, "0")}Z`, sender_email: null })); };
const start = ({ n, memory = "", app = "web", size }) => { fill(n, size); session = { long_term_memory: memory }; clientApp = app; requests = []; summarized = []; };
const downloaded = () => requests.filter((r) => r.table === "ai_chat_messages" && r.op === "select" && !r.head).reduce((n, r) => n + r.rows, 0);

test("no update due: the messages are counted, none is downloaded", async () => {
    start({ n: 13, memory: "[Summary of messages 1-8]\nold" });
    assert.equal(await triggerMemoryAgent("chat"), false);
    assert.deepEqual(requests.map((r) => [r.table, r.head]), [["ai_chat_messages", true]]);
    assert.equal(downloaded(), 0);
});

test("a chat shorter than 8 messages is only counted", async () => {
    start({ n: 5 });
    assert.equal(await triggerMemoryAgent("chat", { force: true }), false);
    assert.equal(downloaded(), 0);
});

test("an update that is due reads only the messages after the last summary", async () => {
    start({ n: 16, memory: "[Summary of messages 1-8]\nold" });
    assert.equal(await triggerMemoryAgent("chat"), true);
    const reads = requests.filter((r) => r.table === "ai_chat_messages" && !r.head);
    assert.deepEqual(reads.map((r) => r.range), [[8, 15]]);
    assert.equal(downloaded(), 8);
    assert.match(summarized[0], /NEW MESSAGES \(9 to 16\):/);
    assert.match(summarized[0], /\[9\] USER: message 9 /);
    assert.match(summarized[0], /\[16\] ASSISTANT: message 16 /);
    assert.doesNotMatch(summarized[0], /message 8 /);
    assert.equal(session.long_term_memory, "[Summary of messages 1-16]\nUser facts: none. Task state: testing.");
});

test("the first summary of a chat reads all its 8 messages", async () => {
    start({ n: 8 });
    assert.equal(await triggerMemoryAgent("chat"), true);
    assert.equal(downloaded(), 8);
    assert.equal(session.long_term_memory, "[Summary of messages 1-8]\nUser facts: none. Task state: testing.");
});

test("a desktop chat between two marks reads only what came after the last summary", async () => {
    start({ n: 21, memory: "[Summary of messages 1-16]\nold", app: "desktop" });
    assert.equal(await triggerMemoryAgent("chat"), false); // (5 short messages: not big yet)
    assert.deepEqual(requests.filter((r) => r.table === "ai_chat_messages" && !r.head).map((r) => r.range), [[16, 20]]);
    assert.equal(downloaded(), 5);
    // grown big since the summary: updated now, and the messages are read once, not twice
    start({ n: 19, memory: "[Summary of messages 1-16]\nold", app: "desktop", size: 12000 });
    assert.equal(await triggerMemoryAgent("chat"), true);
    assert.equal(downloaded(), 3);
    assert.equal(session.long_term_memory, "[Summary of messages 1-19]\nUser facts: none. Task state: testing.");
});

test("/compact updates between marks", async () => {
    start({ n: 11, memory: "[Summary of messages 1-8]\nold" });
    assert.equal(await triggerMemoryAgent("chat", { force: true }), true);
    assert.equal(downloaded(), 3);
    assert.equal(session.long_term_memory, "[Summary of messages 1-11]\nUser facts: none. Task state: testing.");
});

test("a saved message gets back its id and time, not its text", async () => {
    start({ n: 2 });
    const saved = await saveMessage("chat", "assistant", "a very long answer ".repeat(1000), []);
    assert.deepEqual(saved, { id: "m3", created_at: "2026-12-02T00:00:00Z" });
    assert.equal(requests.find((r) => r.op === "insert").columns, "id, created_at");
    await new Promise((ok) => setTimeout(ok, 20)); // (the memory writer it starts: a count, nothing more)
    assert.equal(downloaded(), 0);
});
