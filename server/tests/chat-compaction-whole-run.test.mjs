// A whole compaction, played from start to end on a long desktop chat, with no AI model and no real chat (owner,
// 2026-12-06: "test it that it works fully, just don't use my real tokens"). Storage is a stand-in in memory and the
// summary's writer is a stand-in that writes a fixed text; everything else is the server's own code: the history
// (services/ai-chat-history.service.js) and the compaction's rules (utils/chat-compaction.js).
//
// The run:
//   1. a long chat is too heavy, so the desktop app compacts it by itself
//   2. after it, only the last exchange is sent word for word, and the tokens freed are the measured difference
//   3. nothing was deleted: every message is still stored and an old one can still be read
//   4. the chat goes on: every new message is sent in full, the window starts at the same message, none is skipped
//   5. it is not compacted again at once, and it is when it grows heavy again
//   6. a chat on the website is never compacted by itself
// Run: node --experimental-test-module-mocks --test tests/chat-compaction-whole-run.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

// ── storage in memory: the list and hash commands the history uses ──
const lists = new Map();
const hashes = new Map();
const range = (l, start, stop) => { const from = start < 0 ? Math.max(0, l.length + start) : start; const to = stop < 0 ? l.length + stop : stop; return l.slice(from, to + 1); };
const fakeRedis = {
    async llen(key) { return (lists.get(key) || []).length; },
    async lrange(key, start, stop) { return range(lists.get(key) || [], start, stop); },
    async rpush(key, ...items) { if (!lists.has(key)) lists.set(key, []); lists.get(key).push(...items); return lists.get(key).length; },
    async ltrim(key, start, stop) { lists.set(key, range(lists.get(key) || [], start, stop)); return "OK"; },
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

const { needsCompaction, compactedDepth, historyChars, tokensOf, freedTokens, compactedLine, AUTO_COMPACT_CHARS, AUTO_COMPACT_MIN_SINCE, COMPACT_OVERLAP } = await import("../src/utils/chat-compaction.js");
const { getHistory, getHistoryCount, appendToHistory, getCompaction, setCompaction } = await import("../src/services/ai-chat-history.service.js");

const DESKTOP_DEPTH = 60; // the most messages the desktop app's history holds
const CHAT = "long-desktop-chat";
// (a question, then a long answer of real-looking work: about 16,000 characters each, so 24 of them are over the limit)
const question = (n) => `Question ${n}: please change part ${n} of the project and tell me what you did.`;
const answer = (n) => `Answer ${n}: ${`I changed file-${n}.ts, ran the tests and they pass. `.repeat(320)}`;
const say = async (n) => { await appendToHistory(CHAT, "user", question(n)); await appendToHistory(CHAT, "assistant", answer(n)); };

// What the server sends with the next message: a compacted chat gets exactly the messages since its summary and the
// exchange before it; any other chat gets the usual history (the choice the request makes, ai-chat.controller.js)
async function sentNow({ desktop = true } = {}) {
    const mark = await getCompaction(CHAT);
    const compacted = !!mark && compactedDepth(mark.since) <= DESKTOP_DEPTH;
    const messages = compacted
        ? await getHistory(CHAT, compactedDepth(mark.since), { desktop, exact: true })
        : await getHistory(CHAT, DESKTOP_DEPTH, { desktop });
    return { mark, compacted, messages, chars: historyChars(messages) };
}
// The compaction itself, with the summary's writer replaced by a fixed text (no model is asked)
const summaries = [];
async function compact() {
    const before = await sentNow();
    const total = await getHistoryCount(CHAT);
    summaries.push(`[Summary of messages 1-${total}] The user asked for ${total / 2} changes to the project; each was made and its tests pass.`);
    await setCompaction(CHAT, total);
    const after = await sentNow();
    return { before, after, numbers: freedTokens(before.chars, after.chars), total };
}

test("a long desktop chat is compacted, keeps working, and nothing is lost", async (t) => {
    for (let n = 1; n <= 24; n++) await say(n); // 48 messages
    let first;

    await t.test("1. the chat is too heavy, so the desktop app compacts it by itself", async () => {
        const now = await sentNow();
        assert.equal(now.compacted, false);
        assert.ok(now.chars > AUTO_COMPACT_CHARS, `the chat sent is ${now.chars} characters, over the ${AUTO_COMPACT_CHARS} limit`);
        assert.equal(needsCompaction({ desktop: true, chars: now.chars, count: now.messages.length, since: null, maxDepth: DESKTOP_DEPTH }), true);
    });

    await t.test("2. after it, only the last exchange is sent word for word, and the tokens freed are the measured difference", async () => {
        first = await compact();
        assert.deepEqual(first.after.mark, { covered: 48, since: 0 });
        assert.deepEqual(first.after.messages.map((m) => m.content), [question(24), answer(24)], "the last exchange, exactly as it was written");
        assert.equal(first.after.messages.length, COMPACT_OVERLAP);
        // (the numbers: before and after are measured, and what is freed is their difference)
        assert.equal(first.numbers.before, tokensOf(first.before.chars));
        assert.equal(first.numbers.after, tokensOf(first.after.chars));
        assert.equal(first.numbers.freed, first.numbers.before - first.numbers.after);
        assert.ok(first.numbers.after < first.numbers.before / 10, `sent ${first.numbers.after} tokens, down from ${first.numbers.before}`);
        assert.match(compactedLine(first.numbers), /^Compacted the chat: about [\d,]+ tokens freed\.$/);
        // (the summary covers everything that is no longer sent)
        assert.match(summaries.at(-1), /^\[Summary of messages 1-48\]/);
    });

    await t.test("3. nothing was deleted: every message is still stored, and an old one can still be read", async () => {
        assert.equal(await getHistoryCount(CHAT), 48);
        const all = await getHistory(CHAT, 500, { desktop: true, exact: true });
        assert.equal(all.length, 48);
        assert.equal(all[0].content, question(1), "the very first message is still there, word for word");
        assert.equal(all[5].content, answer(3));
    });

    await t.test("4. the chat goes on: every new message is sent in full, from the same starting message", async () => {
        await say(25);
        let now = await sentNow();
        assert.deepEqual(now.mark, { covered: 48, since: 2 });
        assert.deepEqual(now.messages.map((m) => m.content), [question(24), answer(24), question(25), answer(25)]);
        await say(26);
        now = await sentNow();
        assert.deepEqual(now.mark, { covered: 48, since: 4 });
        assert.deepEqual(now.messages.map((m) => m.content), [question(24), answer(24), question(25), answer(25), question(26), answer(26)]);
        assert.equal(now.messages[0].content, question(24), "the window still starts at the same message");
        // (still far lighter than before the compaction)
        assert.ok(now.chars < first.before.chars / 5);
    });

    await t.test("5. it is not compacted again at once, and it is when it grows heavy again", async () => {
        // (right after a compaction, one very long answer does not start another one)
        assert.equal(needsCompaction({ desktop: true, chars: AUTO_COMPACT_CHARS * 2, count: 4, since: AUTO_COMPACT_MIN_SINCE - 2, maxDepth: DESKTOP_DEPTH }), false);
        // (the chat as it is now: light, so no compaction)
        let now = await sentNow();
        assert.equal(needsCompaction({ desktop: true, chars: now.chars, count: now.messages.length, since: now.mark.since, maxDepth: DESKTOP_DEPTH }), false);
        // (it grows: many more long exchanges)
        for (let n = 27; n <= 50; n++) await say(n);
        now = await sentNow();
        assert.equal(now.mark.since, 52);
        assert.equal(now.messages.length, 54, "every message since the summary, and the exchange before it");
        assert.ok(now.chars > AUTO_COMPACT_CHARS);
        assert.equal(needsCompaction({ desktop: true, chars: now.chars, count: now.messages.length, since: now.mark.since, maxDepth: DESKTOP_DEPTH }), true);
        const second = await compact();
        assert.deepEqual(second.after.mark, { covered: 100, since: 0 });
        assert.deepEqual(second.after.messages.map((m) => m.content), [question(50), answer(50)]);
        assert.ok(second.numbers.freed > 0);
        assert.match(summaries.at(-1), /^\[Summary of messages 1-100\]/);
        assert.equal(await getHistoryCount(CHAT), 100, "still every message stored");
    });

    await t.test("6. a chat on the website is never compacted by itself", () => {
        assert.equal(needsCompaction({ desktop: false, chars: AUTO_COMPACT_CHARS * 3, count: 60, since: null, maxDepth: 30 }), false);
    });

    t.diagnostic(`first compaction: about ${first.numbers.before.toLocaleString("en-IN")} tokens sent before, ${first.numbers.after.toLocaleString("en-IN")} after, ${first.numbers.freed.toLocaleString("en-IN")} freed`);
});
