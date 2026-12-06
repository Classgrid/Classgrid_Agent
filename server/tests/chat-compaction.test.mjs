// A chat's compaction (utils/chat-compaction.js; the history window and the mark in services/
// ai-chat-history.service.js). Checked here:
//   - when the desktop app compacts by itself, and when it does not
//   - how many messages a compacted chat sends, and what a compaction freed
//   - the history: a compacted chat gets exactly its last messages, with no step back into the summarised part
//   - the mark: set by a compaction, counted up by every message added after it, also in a chat longer than the 500
//     messages the list holds
// Redis is a stand-in in memory. Run: node --experimental-test-module-mocks --test tests/chat-compaction.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

// ── Redis in memory: the list and hash commands the history uses ──
const lists = new Map();
const hashes = new Map();
const fakeRedis = {
    async llen(key) { return (lists.get(key) || []).length; },
    async lrange(key, start, stop) { const l = lists.get(key) || []; const from = start < 0 ? Math.max(0, l.length + start) : start; const to = stop < 0 ? l.length + stop : stop; return l.slice(from, to + 1); },
    async rpush(key, ...items) { if (!lists.has(key)) lists.set(key, []); lists.get(key).push(...items); return lists.get(key).length; },
    async ltrim(key, start, stop) { const l = lists.get(key) || []; const from = start < 0 ? Math.max(0, l.length + start) : start; const to = stop < 0 ? l.length + stop : stop; lists.set(key, l.slice(from, to + 1)); return "OK"; },
    async expire() { return 1; },
    async exists(key) { return hashes.has(key) || lists.has(key) ? 1 : 0; },
    async hset(key, ...pairs) { if (!hashes.has(key)) hashes.set(key, {}); for (let i = 0; i < pairs.length; i += 2) hashes.get(key)[pairs[i]] = String(pairs[i + 1]); return 1; },
    async hgetall(key) { return { ...(hashes.get(key) || {}) }; },
    async hincrby(key, field, by) { if (!hashes.has(key)) hashes.set(key, {}); const h = hashes.get(key); h[field] = String((Number(h[field]) || 0) + by); return Number(h[field]); },
    pipeline() { return { rpush() {}, ltrim() {}, expire() {}, async exec() { return []; } }; },
};
const src = (p) => new URL(`../src/${p}`, import.meta.url).href;
mock.module(src("config/redis.js"), { defaultExport: fakeRedis });
mock.module(src("services/ai-chat.service.js"), { namedExports: { getSessionMessages: async () => [] } });
mock.module(src("services/ai-chat-grid.service.js"), { namedExports: { senderLabels: async () => null } });

const { needsCompaction, compactedDepth, historyChars, tokensOf, freedTokens, compactedLine, compactionNote, AUTO_COMPACT_CHARS, AUTO_COMPACT_MIN_SINCE, COMPACT_OVERLAP, COMPACTING_LABEL } = await import("../src/utils/chat-compaction.js");
const { getHistory, appendToHistory, getCompaction, setCompaction } = await import("../src/services/ai-chat-history.service.js");

const fill = async (id, n) => { lists.delete(`ai:chat:history:${id}`); for (let i = 1; i <= n; i++) await appendToHistory(id, i % 2 ? "user" : "assistant", `message ${i}`); };

test("the sizes: characters of a history and about how many tokens that is", () => {
    assert.equal(historyChars([{ content: "abcd" }, { content: "ef" }, { content: [{ type: "text", text: "x" }] }]), 4 + 2 + JSON.stringify([{ type: "text", text: "x" }]).length);
    assert.equal(historyChars(null), 0);
    assert.equal(tokensOf(400000), 100000);
    assert.equal(tokensOf(-5), 0);
});

test("the desktop app compacts by itself when the chat it would send is too long", () => {
    const big = AUTO_COMPACT_CHARS + 1;
    assert.equal(needsCompaction({ desktop: true, chars: big, count: 40, since: null, maxDepth: 60 }), true);
    assert.equal(needsCompaction({ desktop: true, chars: AUTO_COMPACT_CHARS, count: 40, since: null, maxDepth: 60 }), false, "not at the limit itself");
    // (the website has its own, smaller history: it is compacted only when asked)
    assert.equal(needsCompaction({ desktop: false, chars: big, count: 40, since: null, maxDepth: 30 }), false);
    // (nothing but the last exchange: there is nothing to compact)
    assert.equal(needsCompaction({ desktop: true, chars: big, count: COMPACT_OVERLAP, since: null, maxDepth: 60 }), false);
});

test("a chat just compacted is not compacted again at once, however long its last answer is", () => {
    const big = AUTO_COMPACT_CHARS * 2;
    for (let since = 0; since < AUTO_COMPACT_MIN_SINCE; since++) assert.equal(needsCompaction({ desktop: true, chars: big, count: 10, since, maxDepth: 60 }), false, `since ${since}`);
    assert.equal(needsCompaction({ desktop: true, chars: big, count: 10, since: AUTO_COMPACT_MIN_SINCE, maxDepth: 60 }), true);
});

test("a compacted chat is compacted again when more messages came since its summary than the history holds", () => {
    assert.equal(needsCompaction({ desktop: true, chars: 1000, count: 60, since: 58, maxDepth: 60 }), false, "58 since + the exchange before = 60: still fits");
    assert.equal(needsCompaction({ desktop: true, chars: 1000, count: 61, since: 59, maxDepth: 60 }), true);
});

test("how many messages a compacted chat sends: the ones since its summary and the exchange before it", () => {
    assert.equal(compactedDepth(0), 2);
    assert.equal(compactedDepth(2), 4);
    assert.equal(compactedDepth(58), 60);
    assert.equal(compactedDepth(undefined), 2);
});

test("what a compaction freed, and how it is said", () => {
    const n = freedTokens(600000, 40000);
    assert.deepEqual(n, { before: 150000, after: 10000, freed: 140000 });
    assert.deepEqual(freedTokens(1000, 4000), { before: 250, after: 1000, freed: 0 }, "never a negative number");
    assert.equal(compactedLine(n), "Compacted the chat: about 1,40,000 tokens freed.");
    assert.match(COMPACTING_LABEL, /^Compacting /);
    // (/compact: added to the command's own line; by itself: a note of its own that asks for one line to the user)
    assert.match(compactionNote(n, { asked: true }), /from about 1,50,000 to about 10,000 tokens: about 1,40,000 tokens were freed\. Say that to the user in your first line/);
    const own = compactionNote(n, { asked: false });
    assert.match(own, /--- CHAT COMPACTED ---/);
    assert.match(own, /Compacted the chat: about 1,40,000 tokens freed\./);
    assert.match(own, /recall_chat/);
});

test("the history of a chat that is not compacted steps back to an anchored start; a compacted one gets exactly its last messages", async () => {
    await fill("chat-a", 50);
    // (not compacted, desktop: the start moves only every 16 messages, so 20 asked gives the last 20 to 35)
    const usual = await getHistory("chat-a", 20, { desktop: true });
    assert.equal(usual[0].content, "message 17", "50 - 20 = 30, stepped back to 16");
    assert.equal(usual.at(-1).content, "message 50");
    // (compacted: the exchange before the summary and nothing older)
    const exact = await getHistory("chat-a", 2, { desktop: true, exact: true });
    assert.deepEqual(exact.map((m) => m.content), ["message 49", "message 50"]);
    const four = await getHistory("chat-a", 4, { desktop: true, exact: true });
    assert.deepEqual(four.map((m) => m.content), ["message 47", "message 48", "message 49", "message 50"]);
});

test("the mark: none before a compaction, set by one, counted up by every message added after it", async () => {
    await fill("chat-b", 10);
    assert.equal(await getCompaction("chat-b"), null);
    assert.deepEqual(await setCompaction("chat-b", 10), { covered: 10, since: 0 });
    assert.deepEqual(await getCompaction("chat-b"), { covered: 10, since: 0 });
    await appendToHistory("chat-b", "user", "message 11");
    await appendToHistory("chat-b", "assistant", "message 12");
    assert.deepEqual(await getCompaction("chat-b"), { covered: 10, since: 2 });
    // (what is sent next: the two since, and the exchange before the summary)
    const sent = await getHistory("chat-b", compactedDepth(2), { desktop: true, exact: true });
    assert.deepEqual(sent.map((m) => m.content), ["message 9", "message 10", "message 11", "message 12"]);
    // (the window starts at the same message on the next turn too: the model's prompt cache keeps it)
    await appendToHistory("chat-b", "user", "message 13");
    await appendToHistory("chat-b", "assistant", "message 14");
    const next = await getHistory("chat-b", compactedDepth((await getCompaction("chat-b")).since), { desktop: true, exact: true });
    assert.equal(next[0].content, "message 9");
    assert.equal(next.length, 6);
    // (a chat that was never compacted is not counted)
    await fill("chat-c", 4);
    assert.equal(await getCompaction("chat-c"), null);
    // (a new compaction starts the count again)
    assert.deepEqual(await setCompaction("chat-b", 14), { covered: 14, since: 0 });
    assert.deepEqual(await getCompaction("chat-b"), { covered: 14, since: 0 });
});

test("a chat longer than the 500 messages the list holds: the count since the summary still grows", async () => {
    await fill("chat-d", 520);
    assert.equal((await fakeRedis.llen("ai:chat:history:chat-d")), 500, "the list holds the last 500");
    await setCompaction("chat-d", 520);
    for (let i = 521; i <= 526; i++) await appendToHistory("chat-d", i % 2 ? "user" : "assistant", `message ${i}`);
    assert.equal((await fakeRedis.llen("ai:chat:history:chat-d")), 500, "still 500: its length says nothing about the six new messages");
    assert.deepEqual(await getCompaction("chat-d"), { covered: 520, since: 6 });
    const sent = await getHistory("chat-d", compactedDepth(6), { desktop: true, exact: true });
    assert.deepEqual(sent.map((m) => m.content), ["message 519", "message 520", "message 521", "message 522", "message 523", "message 524", "message 525", "message 526"]);
});
