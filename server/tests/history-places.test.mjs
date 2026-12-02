// A message's place in a chat never changes (services/ai-chat-history.service.js): the window the model gets and
// the markers of a chat's tool groups (utils/tool-markers.js) are counted in places, so the model's prompt cache
// keeps matching from message to message. Checked here, on a small stand-in for Redis:
//   - getHistory tells the caller each message's place, the place of the first message returned and of the next one
//   - the window starts at a fixed step and stays where it is while messages are added
//   - past 500 messages the list drops its oldest ones: the places go on counting, and the window does not slide by
//     one message on every message (it did, and the model read the whole chat again every time)
//   - a chat loaded again from the database gets its places back
// Run: node --experimental-test-module-mocks --test tests/history-places.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
const list = (k) => { if (!store.has(k)) store.set(k, []); return store.get(k); };
const trim = (k, from) => { const l = list(k); if (from < 0) l.splice(0, Math.max(0, l.length + from)); };
const chain = () => {
    const todo = [];
    const c = {
        rpush: (k, v) => (todo.push(() => list(k).push(v)), c),
        ltrim: (k, from) => (todo.push(() => trim(k, from)), c),
        incrby: (k, n) => (todo.push(() => store.set(k, String(Number(store.get(k) || 0) + n))), c),
        expire: () => c,
        set: (k, v) => (todo.push(() => store.set(k, String(v))), c),
        del: (k) => (todo.push(() => store.delete(k)), c),
        exec: async () => todo.map((f) => [null, f()]),
    };
    return c;
};
const redis = {
    llen: async (k) => (Array.isArray(store.get(k)) ? store.get(k).length : 0),
    lrange: async (k, from) => list(k).slice(from),
    rpush: async (k, v) => list(k).push(v),
    ltrim: async (k, from) => trim(k, from),
    expire: async () => 1,
    get: async (k) => (typeof store.get(k) === "string" ? store.get(k) : null),
    del: async (...keys) => keys.forEach((k) => store.delete(k)),
    multi: chain,
    pipeline: chain,
};
let dbMessages = [];
mock.module("../src/config/redis.js", { defaultExport: redis });
mock.module("../src/services/ai-chat.service.js", { namedExports: { getSessionMessages: async () => dbMessages, getSessionMessageCount: async () => dbMessages.length } });
mock.module("../src/services/ai-chat-grid.service.js", { namedExports: { senderLabels: async () => null } });
const { getHistory, appendToHistory, warmCache, invalidateHistoryCache } = await import("../src/services/ai-chat-history.service.js");

const say = async (id, n) => appendToHistory(id, n % 2 === 0 ? "user" : "assistant", `m${n}`);

test("each message's place, the window's first place and the next place", async () => {
    store.clear();
    for (let n = 0; n < 6; n++) await say("c1", n);
    const info = {};
    const got = await getHistory("c1", 12, { info });
    assert.deepEqual(got.map((m) => m.content), ["m0", "m1", "m2", "m3", "m4", "m5"]);
    assert.deepEqual(got.map((m) => info.placeOf.get(m)), [0, 1, 2, 3, 4, 5]);
    assert.equal(info.start, 0);
    assert.equal(info.next, 6);
});

test("the window starts at a fixed step and stays there while the chat grows", async () => {
    store.clear();
    const firstSeen = [];
    for (let n = 0; n < 40; n++) {
        await say("c2", n);
        if (n % 2 === 0) { const info = {}; await getHistory("c2", 12, { info }); firstSeen.push(info.start); }
    }
    // (12 to 19 messages are sent: the start moves 8 at a time, never by one message a turn)
    assert.deepEqual([...new Set(firstSeen)], [0, 8, 16, 24]);
});

test("past 500 messages the places go on counting and the window does not slide", async () => {
    store.clear();
    for (let n = 0; n < 500; n++) await say("c3", n);
    const starts = [];
    for (let n = 500; n < 516; n++) {
        await say("c3", n);
        const info = {};
        const got = await getHistory("c3", 12, { info });
        starts.push(info.start);
        assert.equal(info.next, n + 1);
        assert.equal(got[0].content, `m${info.start}`);
        assert.equal(info.placeOf.get(got[got.length - 1]), n);
    }
    assert.equal(store.get("ai:chat:history:c3").length, 500);
    // (it moved by one message on every message before: 16 different starts here)
    assert.deepEqual([...new Set(starts)], [488, 496, 504]);
});

test("a chat loaded again from the database gets its places back, and a short chat has none to count", async () => {
    store.clear();
    dbMessages = Array.from({ length: 520 }, (_, n) => ({ role: n % 2 === 0 ? "user" : "assistant", content: `m${n}` }));
    const info = {};
    const got = await getHistory("c4", 12, { info });
    assert.equal(info.next, 520);
    assert.equal(got[got.length - 1].content, "m519");
    assert.equal(info.placeOf.get(got[got.length - 1]), 519);
    await invalidateHistoryCache("c4");
    dbMessages = [{ role: "user", content: "m0" }, { role: "assistant", content: "m1" }];
    await warmCache("c4");
    const short = {};
    await getHistory("c4", 12, { info: short });
    assert.equal(short.start, 0);
    assert.equal(short.next, 2);
});
