// The plan's messages a day hold in voice mode too (owner, 2026-12-04): POST /api/ai/ask counted them, the voice
// turn did not, so a person at the day's number could go on by talking. A voice turn now takes one message from the
// same count a typed message does (services/daily-messages.service.js takeDailyMessage) and is refused in the same
// words (services/voice-model.service.js dailyMessageRefusal).
// Checked here:
//   - typed messages and voice turns add to one count, and the one past the plan's number is refused
//   - the refusal a voice turn gets: 429 messages_cap_reached, the plan's name and number, the plan's key
//   - a plan with no number (-1), and no plan row (plans off, a staff account): nothing is counted or refused
//   - a plan with 0 messages a day: refused without counting
//   - a count that can't be read never blocks
// Redis is a stand-in: nothing is saved. Run: node --experimental-test-module-mocks --test tests/voice-day-messages.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

// A small Redis: incr is done in one step, as Redis does it
const store = new Map();
let away = false;
const fakeRedis = {
    status: "ready",
    get: async (k) => (store.has(k) ? String(store.get(k)) : null),
    incr: async (k) => { const n = (Number(store.get(k)) || 0) + 1; store.set(k, n); return n; },
    decr: async (k) => { const n = (Number(store.get(k)) || 0) - 1; store.set(k, n); return n; },
    multi() {
        if (away) throw new Error("Redis is away");
        const ops = [];
        const m = { incr: (k) => { ops.push(() => fakeRedis.incr(k)); return m; }, expire: () => { ops.push(async () => 1); return m; }, exec: async () => { const out = []; for (const op of ops) out.push([null, await op()]); return out; } };
        return m;
    },
};
mock.module("../src/config/redis.js", { defaultExport: fakeRedis });

const { takeDailyMessage, messagesToday } = await import("../src/services/daily-messages.service.js");
const { dailyMessageRefusal } = await import("../src/services/voice-model.service.js");

const FREE = { key: "free", name: "Free", messages_per_day: 3 };
const PRO = { key: "pro", name: "Pro", messages_per_day: -1 };
// What each side does with the person's plan row: POST /api/ai/ask takes a message for a typed one, the voice turn
// takes one and turns the answer into its refusal
const typed = (userId, plan) => takeDailyMessage(userId, plan);
const voiceTurn = async (userId, plan) => (plan ? dailyMessageRefusal(await takeDailyMessage(userId, plan), plan) : null);

test("typed messages and voice turns add to one count; the one past the plan's number is refused", async () => {
    store.clear();
    // (a take that was counted also says so, for giveBackDailyMessage: { ok: true, taken: true, day })
    assert.equal((await typed("u1", FREE)).ok, true);
    assert.equal(await voiceTurn("u1", FREE), null);
    assert.equal(await messagesToday("u1"), 2, "the voice turn is in the day's count");
    assert.equal((await typed("u1", FREE)).ok, true);
    const refused = await voiceTurn("u1", FREE);
    assert.deepEqual(refused, {
        status: 429, code: "messages_cap_reached", plan: "free",
        message: "You've sent all 3 messages your Free plan allows today. They come back at midnight (India time), or upgrade your plan for more.",
    });
    assert.equal(await messagesToday("u1"), 3, "a refused turn is not counted");
    assert.deepEqual(await typed("u1", FREE), { ok: false, limit: 3 }, "and the typed message after it is refused too");
});

test("three voice turns use the day up for a typed message as well; another person is not touched", async () => {
    store.clear();
    for (let i = 0; i < 3; i++) assert.equal(await voiceTurn("u2", FREE), null);
    assert.deepEqual(await typed("u2", FREE), { ok: false, limit: 3 });
    assert.equal((await voiceTurn("u2", FREE)).code, "messages_cap_reached");
    assert.equal(await voiceTurn("u3", FREE), null);
});

test("a plan with no number, and no plan row: nothing is counted and nothing refused", async () => {
    store.clear();
    for (let i = 0; i < 10; i++) assert.equal(await voiceTurn("u4", PRO), null);
    assert.equal(await messagesToday("u4"), 0);
    for (let i = 0; i < 10; i++) assert.equal(await voiceTurn("u5", null), null);
    assert.equal(await messagesToday("u5"), 0);
});

test("a plan with 0 messages a day: refused without counting", async () => {
    store.clear();
    const refused = await voiceTurn("u6", { key: "free", name: "Free", messages_per_day: 0 });
    assert.equal(refused.status, 429);
    assert.equal(refused.code, "messages_cap_reached");
    assert.equal(await messagesToday("u6"), 0);
});

test("a count that can't be read never blocks", async () => {
    store.clear();
    away = true;
    try {
        for (let i = 0; i < 5; i++) assert.equal(await voiceTurn("u7", FREE), null);
    } finally {
        away = false;
    }
});

test("the refusal is made only from a refused take", () => {
    assert.equal(dailyMessageRefusal({ ok: true }, FREE), null);
    assert.equal(dailyMessageRefusal(null, FREE), null);
    assert.equal(dailyMessageRefusal(undefined, FREE), null);
    assert.equal(dailyMessageRefusal({ ok: false, limit: 3 }, null), null);
    assert.equal(dailyMessageRefusal({ ok: false, limit: 3 }, FREE).plan, "free");
});
