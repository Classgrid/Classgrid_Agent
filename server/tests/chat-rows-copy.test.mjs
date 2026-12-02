// A chat's saved messages are kept in Redis, so reading a chat no longer downloads the whole chat from the database
// every time (services/ai-chat.service.js getSessionMessages; Supabase's data-out limit, 2026-12-02). The copy must
// never show a chat that differs from the database. Checked here, on stand-ins that note every database request:
//   - the first read downloads the chat; the same read again downloads no message, and gives the same messages
//   - after new messages only the new ones are downloaded, and the read gives the whole chat in order
//   - a message deleted (even when another one is added, so the number is the same): the whole chat is read again
//   - a message changed in place is seen after forgetSessionMessages
//   - two reads at the same time add the new messages to the copy once
//   - Redis not answering, or the switch off: the chat comes straight from the database, as before
//   - an empty chat, and a chat longer than one page of the database (1000 rows)
// Run: node --experimental-test-module-mocks --test tests/chat-rows-copy.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

let rows = []; // the database's messages of the one chat
let requests = []; // { columns, rows: how many came back }
let nextId = 1;
const sorted = () => [...rows].sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id - b.id));
const query = () => {
    const q = { columns: "*", count: false, desc: false, range: null, limit: null };
    const run = () => {
        let list = sorted();
        if (q.desc) list.reverse();
        const total = list.length;
        if (q.range) list = list.slice(q.range[0], q.range[1] + 1);
        if (q.limit !== null) list = list.slice(0, q.limit);
        list = list.slice(0, 1000); // the database's most rows per request
        const data = q.columns === "*" ? list.map((r) => ({ ...r })) : list.map((r) => ({ id: r.id }));
        requests.push({ columns: q.columns, rows: data.length });
        return { data, error: null, ...(q.count ? { count: total } : {}) };
    };
    const chain = {
        select: (columns = "*", opts = {}) => { q.columns = columns; q.count = opts.count === "exact"; return chain; },
        eq: () => chain,
        order: (col, opts = {}) => { if (col === "created_at") q.desc = opts.ascending === false; return chain; },
        range: (from, to) => { q.range = [from, to]; return chain; },
        limit: (n) => { q.limit = n; return chain; },
        then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
    };
    return chain;
};
const store = new Map();
let redisDown = false;
const live = (fn) => async (...a) => { if (redisDown) throw new Error("redis is down"); return fn(...a); };
const redis = {
    lrange: live((k) => [...(store.get(k) || [])]),
    del: live((k) => { store.delete(k); return 1; }),
    expire: live(() => 1),
    eval: live((_script, _n, k, length, _ttl, ...items) => {
        const l = store.get(k) || [];
        if (l.length !== Number(length)) return 0;
        store.set(k, [...l, ...items]);
        return 1;
    }),
    multi: () => {
        const todo = [];
        const c = {
            del: (k) => (todo.push(() => store.delete(k)), c),
            rpush: (k, ...items) => (todo.push(() => store.set(k, [...(store.get(k) || []), ...items])), c),
            expire: () => c,
            exec: live(() => todo.map((f) => [null, f()])),
        };
        return c;
    },
};
mock.module("../src/config/supabaseClient.js", { namedExports: { primarySupabaseClient: { from: query } } });
mock.module("../src/config/logger.js", { defaultExport: { info() {}, warn() {}, error() {} } });
mock.module("../src/config/redis.js", { defaultExport: redis });
const { getSessionMessages, forgetSessionMessages } = await import("../src/services/ai-chat.service.js");

const add = (text, at = null) => { const id = nextId++; rows.push({ id, session_id: "chat", role: id % 2 ? "user" : "assistant", content: text, file_urls: [], created_at: at || `2026-12-02T10:${String(Math.floor(id / 60)).padStart(2, "0")}:${String(id % 60).padStart(2, "0")}Z` }); return id; };
const fresh = (n = 0) => { rows = []; requests = []; nextId = 1; store.clear(); redisDown = false; delete process.env.CHAT_ROWS_CACHE; for (let i = 0; i < n; i++) add(`message ${i + 1}`); };
const downloaded = () => requests.filter((r) => r.columns === "*").reduce((n, r) => n + r.rows, 0);
const texts = (list) => list.map((m) => m.content);

test("the first read downloads the chat; the next read downloads no message", async () => {
    fresh(6);
    const first = await getSessionMessages("chat");
    assert.deepEqual(first, sorted());
    assert.equal(downloaded(), 6);
    requests = [];
    const second = await getSessionMessages("chat");
    assert.deepEqual(second, sorted());
    assert.equal(downloaded(), 0);
    assert.deepEqual(requests, [{ columns: "id", rows: 1 }]); // (one small question: how many, and which is the last)
});

test("after new messages only the new ones are downloaded", async () => {
    fresh(6);
    await getSessionMessages("chat");
    add("a new question"); add("a new answer");
    requests = [];
    const got = await getSessionMessages("chat");
    assert.deepEqual(got, sorted());
    assert.equal(got.length, 8);
    assert.equal(downloaded(), 2);
    requests = [];
    assert.deepEqual(await getSessionMessages("chat"), sorted());
    assert.equal(downloaded(), 0);
});

test("a deleted message is never shown, also when another message was added since", async () => {
    fresh(6);
    await getSessionMessages("chat");
    rows = rows.filter((r) => r.id !== 3); // deleted somewhere else
    assert.deepEqual(texts(await getSessionMessages("chat")), ["message 1", "message 2", "message 4", "message 5", "message 6"]);
    // deleted and one added: the number of messages is the same as the copy's
    rows = rows.filter((r) => r.id !== 5);
    add("added later");
    assert.deepEqual(texts(await getSessionMessages("chat")), ["message 1", "message 2", "message 4", "message 6", "added later"]);
    // the last one deleted and two added: more messages, but the copy's last one is gone
    rows = rows.filter((r) => r.content !== "added later");
    add("x"); add("y");
    assert.deepEqual(texts(await getSessionMessages("chat")), ["message 1", "message 2", "message 4", "message 6", "x", "y"]);
    assert.deepEqual(await getSessionMessages("chat"), sorted());
});

test("a message changed in place is seen after forgetSessionMessages", async () => {
    fresh(4);
    await getSessionMessages("chat");
    rows.find((r) => r.id === 2).file_urls = ["https://cdn.classgrid.in/picture.png"];
    await forgetSessionMessages("chat");
    const got = await getSessionMessages("chat");
    assert.deepEqual(got.find((m) => m.id === 2).file_urls, ["https://cdn.classgrid.in/picture.png"]);
});

test("two reads at the same time add the new messages to the copy once", async () => {
    fresh(4);
    await getSessionMessages("chat");
    add("new 1"); add("new 2");
    const [a, b] = await Promise.all([getSessionMessages("chat"), getSessionMessages("chat")]);
    assert.deepEqual(a, sorted());
    assert.deepEqual(b, sorted());
    assert.equal(store.get("ai:chat:rows:chat").length, 6);
    assert.deepEqual(await getSessionMessages("chat"), sorted());
});

test("Redis not answering, or the switch off: the chat comes straight from the database", async () => {
    fresh(5);
    redisDown = true;
    assert.deepEqual(await getSessionMessages("chat"), sorted());
    redisDown = false;
    process.env.CHAT_ROWS_CACHE = "off";
    requests = [];
    assert.deepEqual(await getSessionMessages("chat"), sorted());
    assert.equal(downloaded(), 5);
    assert.equal(store.size, 0);
});

test("an empty chat, and a chat longer than one page of the database", async () => {
    fresh(0);
    assert.deepEqual(await getSessionMessages("chat"), []);
    fresh(2300);
    const all = await getSessionMessages("chat");
    assert.equal(all.length, 2300);
    assert.deepEqual(all, sorted());
    requests = [];
    assert.equal((await getSessionMessages("chat")).length, 2300);
    assert.equal(downloaded(), 0);
    // more new messages than one request can bring: the whole chat again, still complete and in order
    for (let i = 0; i < 1200; i++) add(`late ${i}`);
    const grown = await getSessionMessages("chat");
    assert.equal(grown.length, 3500);
    assert.deepEqual(grown, sorted());
});

test("messages saved in the same second keep one order", async () => {
    fresh(0);
    add("first", "2026-12-02T10:00:00Z"); add("second", "2026-12-02T10:00:00Z");
    await getSessionMessages("chat");
    add("third", "2026-12-02T10:00:00Z"); add("fourth", "2026-12-02T10:00:01Z");
    assert.deepEqual(texts(await getSessionMessages("chat")), ["first", "second", "third", "fourth"]);
});
