// The plan's messages a day are only used up by messages that were really taken (owner, 2026-12-08;
// services/daily-messages.service.js, controllers/ai-chat.controller.js streamAskAi). In the chat the day's message
// was taken before checks that could still refuse the message (the plan's new chats used up; Projects switched off;
// the usage check just before the model is asked) and never given back, so refused messages ate the day's number, and
// each Retry ate another.
// Checked here:
//   - a message refused for the plan's new chats costs none of the day's; neither does the same message sent again
//   - a message refused after its place in the day was taken gets the place back; sent again and refused again, none
//   - an accepted message costs exactly one
//   - the give-back: only a message that was really counted (not a plan with no limit, a refused take, a count that
//     couldn't be read), once however often it is asked, never below 0, on the day the message was counted, and it
//     never throws
//   - an answer picked up again after a restart takes no second message and has none to give back
//   - the count's own numbers for the apps: the plan's limit (null when there is none) and the next midnight India time
//   - the order the chat request works in, read from its source: new chats asked, then the day's message taken, then
//     the chat made and the message saved; every later refusal gives the message back
// Redis, the plan table and the count of chats are stand-ins: nothing real is read or saved.
// Run: node --experimental-test-module-mocks --test tests/daily-messages-refused.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// A small Redis: incr is done in one step, as Redis does it. eval stands in for the one script the count uses (the
// give-back: down by one, never below 0, in one step); what the script says is checked below.
const store = new Map();
let away = false;
const scripts = [];
const fakeRedis = {
    status: "ready",
    get: async (k) => { if (away) throw new Error("Redis is away"); return store.has(k) ? String(store.get(k)) : null; },
    incr: async (k) => { const n = (Number(store.get(k)) || 0) + 1; store.set(k, n); return n; },
    decr: async (k) => { const n = (Number(store.get(k)) || 0) - 1; store.set(k, n); return n; },
    eval: async (script, keys, k) => {
        if (away) throw new Error("Redis is away");
        scripts.push({ script, keys, k });
        const n = Number(store.get(k));
        if (store.has(k) && n > 0) { store.set(k, n - 1); return 1; }
        return 0;
    },
    multi() {
        if (away) throw new Error("Redis is away");
        const ops = [];
        const m = { incr: (k) => { ops.push(() => fakeRedis.incr(k)); return m; }, expire: () => { ops.push(async () => 1); return m; }, exec: async () => { const out = []; for (const op of ops) out.push([null, await op()]); return out; } };
        return m;
    },
};
mock.module("../src/config/redis.js", { defaultExport: fakeRedis });

// The plans, and the chats a person has started (services/plan-limits.service.js newChatAllowed reads both)
const PLAN_ROWS = [
    { key: "free", name: "Free", messages_per_day: 3, chats_per_window: 2, chats_per_week: -1, window_reset_value: 5, window_reset_unit: "hour" },
    { key: "pro", name: "Pro", messages_per_day: -1, chats_per_window: -1, chats_per_week: -1, window_reset_value: 5, window_reset_unit: "hour" },
];
mock.module("../src/models/GlobalAiConfig.js", { defaultExport: { findOne: () => ({ select: () => ({ lean: async () => ({ plans_enabled: true }) }) }) } });
mock.module("../src/models/PlanConfig.js", {
    defaultExport: { find: () => ({ lean: async () => PLAN_ROWS }) },
    namedExports: { DEFAULT_PLANS: [], PLAN_KEYS: ["free", "pro", "max", "enterprise"], ensurePlanRows: async () => {} },
});
let chatsStarted = 0;
mock.module("../src/services/ai-chat.service.js", { namedExports: { chatsStartedSince: async () => chatsStarted } });

const { takeDailyMessage, giveBackDailyMessage, messagesToday, dailyMessageLimit, dailyMessagesResetAt, indiaDay } = await import("../src/services/daily-messages.service.js");
const { newChatAllowed, planOf } = await import("../src/services/plan-limits.service.js");

const FREE = PLAN_ROWS[0], PRO = PLAN_ROWS[1];
const person = (n, plan = "free") => ({ _id: `user${n}`, role: "user", email: `p${n}@example.com`, plan: { id: plan, status: "active" } });
const reset = () => { store.clear(); scripts.length = 0; away = false; chatsStarted = 0; fakeRedis.status = "ready"; };

// What POST /api/ai/ask does with a typed message, in the order the request works in (streamAskAi; that the request
// really works in this order is read from its source in the last tests):
//   1. a message with no chat yet: the plan's new chats are asked (refused: nothing was taken)
//   2. the day's message is taken (not for an answer picked up again after a restart)
//   3. a refusal that can only come later (the chat's project is switched off, the usage check before the model is
//      asked) gives the message back
async function typedMessage(user, { newChat = false, refusedLater = false, picksUpAnswer = false } = {}) {
    if (newChat) {
        const chat = await newChatAllowed(user, user.email);
        if (!chat.ok) return { refused: chat.refusal.code };
    }
    let giveDayMessageBack = async () => false;
    if (!picksUpAnswer) {
        const plan = await planOf(user);
        const day = plan ? await takeDailyMessage(user._id, plan) : { ok: true };
        giveDayMessageBack = () => giveBackDailyMessage(user._id, day);
        if (!day.ok) return { refused: "messages_cap_reached" };
    }
    if (refusedLater) { await giveDayMessageBack(); return { refused: "later" }; }
    return { answered: true };
}

test("a message refused for the plan's new chats costs none of the day's, and neither does sending it again", async () => {
    reset();
    const user = person(1);
    chatsStarted = 2; // (the Free plan's new chats of this window are used up)
    assert.deepEqual(await typedMessage(user, { newChat: true }), { refused: "chats_cap_reached" });
    assert.equal(await messagesToday(user._id), 0, "refused: none of the day's messages");
    for (let i = 0; i < 5; i++) assert.deepEqual(await typedMessage(user, { newChat: true }), { refused: "chats_cap_reached" });
    assert.equal(await messagesToday(user._id), 0, "sent again five times: still none");
    // (in a chat the person already has, the same message is taken: all three of the day's are still there)
    for (let i = 0; i < 3; i++) assert.deepEqual(await typedMessage(user), { answered: true });
    assert.deepEqual(await typedMessage(user), { refused: "messages_cap_reached" });
});

test("a message refused after its place in the day was taken gets the place back; sent again and refused again, none", async () => {
    reset();
    const user = person(2);
    assert.deepEqual(await typedMessage(user, { refusedLater: true }), { refused: "later" });
    assert.equal(await messagesToday(user._id), 0);
    for (let i = 0; i < 10; i++) await typedMessage(user, { refusedLater: true });
    assert.equal(await messagesToday(user._id), 0, "refused and sent again ten times: none of the day's messages");
    // (and the retry that goes through is the first of the day)
    assert.deepEqual(await typedMessage(user), { answered: true });
    assert.equal(await messagesToday(user._id), 1);
});

test("an accepted message costs exactly one", async () => {
    reset();
    const user = person(3);
    assert.deepEqual(await typedMessage(user, { newChat: true }), { answered: true });
    assert.equal(await messagesToday(user._id), 1);
    assert.deepEqual(await typedMessage(user), { answered: true });
    assert.equal(await messagesToday(user._id), 2);
    // (refused ones in between change nothing)
    await typedMessage(user, { refusedLater: true });
    assert.equal(await messagesToday(user._id), 2);
    assert.deepEqual(await typedMessage(user), { answered: true });
    assert.equal(await messagesToday(user._id), 3);
    assert.deepEqual(await typedMessage(user), { refused: "messages_cap_reached" });
    assert.equal(await messagesToday(user._id), 3, "the refused one is not counted");
});

test("an answer picked up again after a restart takes no second message and gives none back", async () => {
    reset();
    const user = person(4);
    assert.deepEqual(await typedMessage(user), { answered: true }); // (first sent: counted)
    assert.deepEqual(await typedMessage(user, { picksUpAnswer: true }), { answered: true }); // (picked up again)
    assert.equal(await messagesToday(user._id), 1, "one message, counted once");
    // (picked up again and refused there: the message of the first send is not taken off)
    assert.deepEqual(await typedMessage(user, { picksUpAnswer: true, refusedLater: true }), { refused: "later" });
    assert.equal(await messagesToday(user._id), 1);
});

test("the give-back is applied once, however often it is asked", async () => {
    reset();
    const first = await takeDailyMessage("u5", FREE);
    const second = await takeDailyMessage("u5", FREE);
    assert.deepEqual(first, { ok: true, taken: true, day: indiaDay() });
    assert.equal(await messagesToday("u5"), 2);
    assert.equal(await giveBackDailyMessage("u5", first), true);
    assert.equal(await giveBackDailyMessage("u5", first), false, "the second call does nothing");
    assert.equal(await giveBackDailyMessage("u5", first), false);
    assert.equal(await messagesToday("u5"), 1, "the other message stays counted");
    // (asked twice at the same moment: once)
    const both = await Promise.all([giveBackDailyMessage("u5", second), giveBackDailyMessage("u5", second)]);
    assert.deepEqual(both.sort(), [false, true]);
    assert.equal(await messagesToday("u5"), 0);
});

test("the give-back never takes the count below 0", async () => {
    reset();
    const taken = await takeDailyMessage("u6", FREE);
    store.clear(); // (the count is gone: the day's key ran out, or Redis was emptied)
    assert.equal(await giveBackDailyMessage("u6", taken), false);
    assert.equal(await messagesToday("u6"), 0);
    assert.equal(store.size, 0, "no count was made by giving back");
    // (a count already at 0 stays there)
    const again = await takeDailyMessage("u6", FREE);
    store.set(`msgday:u6:${indiaDay()}`, 0);
    assert.equal(await giveBackDailyMessage("u6", again), false);
    assert.equal(store.get(`msgday:u6:${indiaDay()}`), 0);
    // The one step in Redis says so itself: read the count, and only above 0 take one off
    assert.equal(scripts.length, 2);
    assert.match(scripts[0].script, /redis\.call\('GET', KEYS\[1\]\)/);
    assert.match(scripts[0].script, /if n and n > 0 then redis\.call\('DECR', KEYS\[1\]\) return 1 else return 0 end/);
    assert.equal(scripts[0].keys, 1);
    assert.equal(scripts[0].k, `msgday:u6:${indiaDay()}`);
});

test("only a message that was really counted is given back", async () => {
    reset();
    // (someone else's real messages of the day must never be taken off by a give-back for nothing)
    await takeDailyMessage("u7", FREE);
    await takeDailyMessage("u7", FREE);
    // a plan with no limit, and no plan row: nothing was counted
    const noLimit = await takeDailyMessage("u7", PRO);
    assert.deepEqual(noLimit, { ok: true });
    assert.equal(await giveBackDailyMessage("u7", noLimit), false);
    assert.equal(await giveBackDailyMessage("u7", { ok: true }), false);
    // a refused take (the day's are used up): it was never counted
    await takeDailyMessage("u7", FREE);
    const refused = await takeDailyMessage("u7", FREE);
    assert.deepEqual(refused, { ok: false, limit: 3 });
    assert.equal(await giveBackDailyMessage("u7", refused), false);
    // a count that couldn't be read: the message was let through uncounted
    away = true;
    const unread = await takeDailyMessage("u7", FREE);
    away = false;
    assert.deepEqual(unread, { ok: true });
    assert.equal(await giveBackDailyMessage("u7", unread), false);
    // nothing at all, and nobody
    assert.equal(await giveBackDailyMessage("u7", null), false);
    assert.equal(await giveBackDailyMessage("u7", undefined), false);
    assert.equal(await giveBackDailyMessage(null, { ok: true, taken: true, day: indiaDay() }), false);
    assert.equal(await messagesToday("u7"), 3, "the three real messages are all still counted");
    assert.equal(scripts.length, 0, "Redis was not asked for any of them");
});

test("the give-back never throws, and a give-back Redis couldn't make is not tried a second time", async () => {
    reset();
    const taken = await takeDailyMessage("u8", FREE);
    away = true;
    assert.equal(await giveBackDailyMessage("u8", taken), false);
    away = false;
    assert.equal(await giveBackDailyMessage("u8", taken), false);
    assert.equal(await messagesToday("u8"), 1);
    // (Redis not connected: not waited for)
    const other = await takeDailyMessage("u8", FREE);
    fakeRedis.status = "reconnecting";
    assert.equal(await giveBackDailyMessage("u8", other), false);
    fakeRedis.status = "ready";
    assert.equal(await messagesToday("u8"), 2);
});

test("a message is given back on the day it was counted, never taken off the next day's count", async (t) => {
    reset();
    // 11:59 pm India time on 2026-12-08, then 12:01 am on 2026-12-09
    const beforeMidnight = Date.UTC(2026, 11, 8, 18, 29, 0);
    t.mock.timers.enable({ apis: ["Date"], now: beforeMidnight });
    const late = await takeDailyMessage("u9", FREE);
    assert.equal(late.day, "2026-12-08");
    t.mock.timers.setTime(beforeMidnight + 2 * 60 * 1000);
    assert.equal(indiaDay(), "2026-12-09");
    await takeDailyMessage("u9", FREE); // (the new day's first message)
    assert.equal(await giveBackDailyMessage("u9", late), true);
    assert.equal(store.get("msgday:u9:2026-12-08"), 0, "taken off the day it was counted on");
    assert.equal(await messagesToday("u9"), 1, "the new day's message stays counted");
});

test("the plan's limit as the count reads it: a number, or null when the plan has none", () => {
    assert.equal(dailyMessageLimit(FREE), 3);
    assert.equal(dailyMessageLimit({ messages_per_day: 0 }), 0, "0 is a limit: no messages at all");
    assert.equal(dailyMessageLimit(PRO), null, "-1 is no limit");
    assert.equal(dailyMessageLimit(null), null, "no plan row (plans off, a staff account)");
    assert.equal(dailyMessageLimit(undefined), null);
    assert.equal(dailyMessageLimit({ key: "max" }), null, "a plan row without the number");
    assert.equal(dailyMessageLimit({ messages_per_day: "abc" }), null);
});

test("the taker goes by the same limit: where it says null nothing is counted, where it says a number that number holds", async () => {
    reset();
    for (const plan of [PRO, null, { key: "max" }]) {
        assert.equal(dailyMessageLimit(plan), null);
        for (let i = 0; i < 5; i++) assert.deepEqual(await takeDailyMessage("u10", plan), { ok: true });
    }
    assert.equal(await messagesToday("u10"), 0);
    assert.deepEqual(await takeDailyMessage("u10", { messages_per_day: 0 }), { ok: false, limit: 0 });
    const got = [];
    for (let i = 0; i < 5; i++) got.push((await takeDailyMessage("u10", FREE)).ok);
    assert.deepEqual(got, [true, true, true, false, false]);
    assert.equal(await messagesToday("u10"), dailyMessageLimit(FREE));
});

test("the count goes back to 0 at the next midnight India time", () => {
    // 3:10 pm India time on 2026-12-08
    const afternoon = Date.UTC(2026, 11, 8, 9, 40, 0);
    assert.equal(dailyMessagesResetAt(afternoon).toISOString(), "2026-12-08T18:30:00.000Z");
    // one second before midnight India time, and midnight itself (the new day's count ends a day later)
    assert.equal(dailyMessagesResetAt(Date.UTC(2026, 11, 8, 18, 29, 59)).toISOString(), "2026-12-08T18:30:00.000Z");
    assert.equal(dailyMessagesResetAt(Date.UTC(2026, 11, 8, 18, 30, 0)).toISOString(), "2026-12-09T18:30:00.000Z");
    // (the end of a month and of a year)
    assert.equal(dailyMessagesResetAt(Date.UTC(2026, 11, 31, 12, 0, 0)).toISOString(), "2026-12-31T18:30:00.000Z");
    assert.equal(dailyMessagesResetAt(Date.UTC(2026, 11, 31, 20, 0, 0)).toISOString(), "2027-01-01T18:30:00.000Z");
    // It is the end of the very day the count is kept under
    for (const now of [afternoon, Date.UTC(2026, 11, 8, 18, 29, 59), Date.UTC(2026, 11, 8, 18, 30, 0)]) {
        const end = dailyMessagesResetAt(now).getTime();
        assert.equal(indiaDay(end - 1), indiaDay(now), "the last moment before it is still the same day");
        assert.notEqual(indiaDay(end), indiaDay(now), "and at it the day is a new one");
    }
});

// ── The order the chat request works in, read from its source ──
const controller = readFileSync(new URL("../src/controllers/ai-chat.controller.js", import.meta.url), "utf8");
const ask = controller.slice(controller.indexOf("export const streamAskAi = async (req, res) => {"), controller.indexOf("export const getChatHelpers"));
const at = (text) => { const i = ask.indexOf(text); assert.notEqual(i, -1, `not found in streamAskAi: ${text}`); assert.equal(ask.indexOf(text, i + 1), -1, `found twice in streamAskAi: ${text}`); return i; };

test("the chat request: the plan's new chats are asked before the day's message is taken, and both before anything is kept", () => {
    const chatsAsked = at("await newChatAllowed(req.user, userEmail)");
    const taken = at("await takeDailyMessage(req.user._id, dayPlan)");
    const chatMade = at("await createSession(userEmail, initialTitle, hideFromUser)");
    const messageSaved = at('saveMessage(sessionId, "user", body.question');
    assert.ok(chatsAsked < taken, "new chats first: a message refused for them costs none of the day's");
    assert.ok(taken < chatMade, "the day's message before the chat is made");
    assert.ok(chatMade < messageSaved);
});

test("the chat request: an answer picked up again after a restart takes no message of the day", () => {
    at('const picksUpAnswer = !!durableTurn && typeof body.resumeTurn === "string" && !!body.resumeTurn;');
    // (the take's own condition ends with it, and the resume itself goes by the same word)
    assert.match(ask, /!body\.question\.trim\(\)\.startsWith\("\[SYSTEM:"\) && !picksUpAnswer\) \{\r?\n\s+const dayPlan = await planOf\(req\.user\)/);
    assert.ok(at("if (picksUpAnswer) {") > at("await takeDailyMessage(req.user._id, dayPlan)"));
});

test("the chat request: every refusal after the take gives the day's message back", () => {
    const taken = at("await takeDailyMessage(req.user._id, dayPlan)");
    at("giveDayMessageBack = () => giveBackDailyMessage(req.user._id, day);");
    // The refusals that can only come once the chat's project and the model are known
    const refusals = [
        'code: "feature_off", feature: "projects" })}', // Projects are switched off
        "you don't have enough left for this message", // a model on paid credits only, with none left
        "Blocked before the model call", // the usage limit, asked just before the model
        "so this message was not answered", // the usage check itself failed
    ];
    for (const text of refusals) {
        const i = at(text);
        assert.ok(i > taken, text);
        const before = ask.slice(i - 400, i);
        assert.ok(before.includes("await giveDayMessageBack();"), `given back before: ${text}`);
        // (and nothing is answered or left in between)
        assert.equal(before.slice(before.lastIndexOf("await giveDayMessageBack();")).includes("return;"), false, text);
    }
    assert.equal(ask.split("await giveDayMessageBack()").length - 1, refusals.length, "one give-back for each of them");
});
