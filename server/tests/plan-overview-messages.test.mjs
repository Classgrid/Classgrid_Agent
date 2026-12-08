// The plan overview carries the plan's messages a day (owner, 2026-12-08; controllers/ai-plan-overview.controller.js).
// The apps read GET /api/ai/plan/overview for the Plan and Usage pages. The plan's own list of limits had no
// messages_per_day, so the phone's Plan page always showed "No limit", and nothing said how many of the day's
// messages were used. Checked here:
//   - plan.limits.messages_per_day: the plan's number as it is saved, like the plan's other numbers (-1 for no limit)
//   - messages_today at the top level of the answer, beside the other keys: { used, limit, resets_at }
//       used:      today's messages taken, read from the count itself (a message given back is not in it)
//       limit:     the plan's messages a day; null when the plan has no such limit (-1, or no plan row: plans off)
//       resets_at: the next midnight India time, as an ISO time
//   - a count that can't be read shows 0 and never breaks the overview
//   - the endpoint answers with the same object
// The count is the real one (services/daily-messages.service.js) on a stand-in Redis; the database, the plan table
// and the other usage counts are stand-ins: nothing real is read.
// Run: node --experimental-test-module-mocks --test tests/plan-overview-messages.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

// ── Redis, for the day's count ──
const store = new Map();
let away = false;
const fakeRedis = {
    status: "ready",
    get: async (k) => { if (away) throw new Error("Redis is away"); return store.has(k) ? String(store.get(k)) : null; },
    incr: async (k) => { const n = (Number(store.get(k)) || 0) + 1; store.set(k, n); return n; },
    decr: async (k) => { const n = (Number(store.get(k)) || 0) - 1; store.set(k, n); return n; },
    // (the give-back's one step: down by one, never below 0)
    eval: async (script, keys, k) => { const n = Number(store.get(k)); if (store.has(k) && n > 0) { store.set(k, n - 1); return 1; } return 0; },
    multi() {
        const ops = [];
        const m = { incr: (k) => { ops.push(() => fakeRedis.incr(k)); return m; }, expire: () => { ops.push(async () => 1); return m; }, exec: async () => { const out = []; for (const op of ops) out.push([null, await op()]); return out; } };
        return m;
    },
};
mock.module("../src/config/redis.js", { defaultExport: fakeRedis });

// ── The people and their plans ──
const PLANS = {
    free: { key: "free", name: "Free", messages_per_day: 25, chats_per_window: 40, chats_per_week: 150, window_reset_value: 5, window_reset_unit: "hour", tokens_per_week: 100000, models_allowed: ["auto"] },
    pro: { key: "pro", name: "Pro", messages_per_day: -1, chats_per_window: -1, chats_per_week: -1, window_reset_value: 5, window_reset_unit: "hour", tokens_per_week: 900000, models_allowed: ["auto"] },
    none: { key: "free", name: "Free", messages_per_day: 0, chats_per_window: 40, chats_per_week: 150, window_reset_value: 5, window_reset_unit: "hour", models_allowed: ["auto"] },
};
const ID = (n) => String(n).padStart(24, "0");
const people = new Map([
    [ID(1), { _id: ID(1), email: "one@example.com", role: "user", plan: { id: "free", status: "active" } }],
    [ID(2), { _id: ID(2), email: "two@example.com", role: "user", plan: { id: "pro", status: "active" } }],
    [ID(3), { _id: ID(3), email: "three@example.com", role: "user", plan: { id: "none", status: "active" } }],
    [ID(4), { _id: ID(4), email: "four@example.com", role: "user" }],
]);
let plansOn = true;
const planFor = (user) => (plansOn ? PLANS[user?.plan?.id] || null : null);

mock.module("../src/models/User.js", { defaultExport: { findById: (id) => ({ lean: async () => people.get(String(id)) || null }) } });
mock.module("../src/models/Organization.js", { defaultExport: { findById: () => ({ select: () => ({ lean: async () => null }) }) } });
mock.module("../src/models/GlobalAiConfig.js", { defaultExport: { findOne: () => ({ lean: async () => ({ credits_per_inr: 3000 }) }) } });
mock.module("../src/models/AiLibraryFile.js", { defaultExport: { aggregate: async () => [] } });
mock.module("../src/models/IdeProject.js", { defaultExport: { countDocuments: async () => 0 } });
mock.module("../src/models/AiUsageLog.js", { defaultExport: {} });
mock.module("../src/models/AiCreditSpend.js", { defaultExport: {} });
mock.module("../src/services/plan-limits.service.js", {
    namedExports: { planOf: async (user) => planFor(user), planKeyOf: (user) => planFor(user)?.key || "free", plansEnabled: async () => plansOn, filesPerMessage: async () => 5 },
});
mock.module("../src/services/model-access.service.js", { namedExports: { shownPlanModels: (models) => models } });
mock.module("../src/services/ai-credits.service.js", {
    namedExports: {
        freeWindow: async () => ({ limit: 50000, periodMs: 5 * 3600000, weekCap: 100000 }),
        weekCounters: async () => ({ week_used: 0, claude_week_used: 0, fable_week_used: 0, weekEnd: new Date(Date.now() + 86400000).toISOString() }),
        tokenWindowEnd: () => Date.now() + 3600000,
    },
});
mock.module("../src/services/ai-feature-limits.js", {
    namedExports: { resolveFeatureLimit: () => 0, resolveResetPeriod: () => ({ label: "every 7 days" }), checkWhatsappLimit: async () => null, formatPeriodLength: () => "5 hours" },
});
mock.module("../src/services/plan-usage.service.js", { namedExports: { usedToday: async () => 0, dayKey: () => "2026-12-08" } });
mock.module("../src/services/ai-chat.service.js", { namedExports: { chatsStartedSince: async () => 0, getUserGeneratedImages: async () => [] } });
mock.module("../src/services/cloud-computer-limit.service.js", { namedExports: { cloudHoursUsed: async () => 0 } });
mock.module("../src/services/google-play.service.js", { namedExports: { refreshPlayPlan: async () => null } });

const { takeDailyMessage, giveBackDailyMessage, dailyMessagesResetAt } = await import("../src/services/daily-messages.service.js");
const { planOverviewFor, getPlanOverview } = await import("../src/controllers/ai-plan-overview.controller.js");

const reset = () => { store.clear(); away = false; plansOn = true; };

test("the plan's own list of limits carries messages_per_day, like the plan's other numbers", async () => {
    reset();
    const free = await planOverviewFor(ID(1));
    assert.equal(free.plan.limits.messages_per_day, 25);
    assert.equal(free.plan.limits.chats_per_window, 40, "beside the numbers that were there already");
    assert.equal((await planOverviewFor(ID(2))).plan.limits.messages_per_day, -1, "a plan with no limit says -1, as its other numbers do");
    assert.equal((await planOverviewFor(ID(3))).plan.limits.messages_per_day, 0);
});

test("messages_today is at the top level of the overview, beside the other keys", async () => {
    reset();
    const overview = await planOverviewFor(ID(1));
    for (const key of ["enabled", "plan", "files_per_message", "balance", "usage", "messages_today"]) assert.ok(Object.hasOwn(overview, key), key);
    assert.deepEqual(Object.keys(overview.messages_today), ["used", "limit", "resets_at"]);
    assert.equal(Object.hasOwn(overview.usage, "messages_today"), false, "not inside usage");
});

test("used is today's messages taken, limit the plan's number, resets_at the next midnight India time", async (t) => {
    reset();
    // 3:10 pm India time on 2026-12-08
    t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 8, 9, 40, 0) });
    assert.deepEqual((await planOverviewFor(ID(1))).messages_today, { used: 0, limit: 25, resets_at: "2026-12-08T18:30:00.000Z" });
    const taken = [];
    for (let i = 0; i < 4; i++) taken.push(await takeDailyMessage(ID(1), PLANS.free));
    assert.deepEqual((await planOverviewFor(ID(1))).messages_today, { used: 4, limit: 25, resets_at: "2026-12-08T18:30:00.000Z" });
    // (a message the server refused and gave back is not in the count the apps show)
    await giveBackDailyMessage(ID(1), taken[3]);
    assert.equal((await planOverviewFor(ID(1))).messages_today.used, 3);
    // (another person's messages are their own)
    assert.equal((await planOverviewFor(ID(3))).messages_today.used, 0);
    // After midnight India time the count is a new one, and it ends a day later
    t.mock.timers.setTime(Date.UTC(2026, 11, 8, 18, 31, 0));
    assert.deepEqual((await planOverviewFor(ID(1))).messages_today, { used: 0, limit: 25, resets_at: "2026-12-09T18:30:00.000Z" });
});

test("used at the plan's number: the day's messages are all taken", async () => {
    reset();
    for (let i = 0; i < 30; i++) await takeDailyMessage(ID(1), PLANS.free);
    const { used, limit } = (await planOverviewFor(ID(1))).messages_today;
    assert.equal(used, 25, "the refused ones past the number are not counted");
    assert.equal(limit, 25);
});

test("limit is null when the plan has no such limit", async () => {
    reset();
    // a plan with -1 (nothing is counted for it either)
    for (let i = 0; i < 5; i++) await takeDailyMessage(ID(2), PLANS.pro);
    const pro = (await planOverviewFor(ID(2))).messages_today;
    assert.equal(pro.limit, null);
    assert.equal(pro.used, 0);
    assert.equal(pro.resets_at, dailyMessagesResetAt().toISOString());
    // plans switched off: no plan row at all
    plansOn = false;
    const off = await planOverviewFor(ID(1));
    assert.equal(off.plan.limits, null);
    assert.equal(off.messages_today.limit, null);
    plansOn = true;
    // a person whose plan row can't be found
    assert.equal((await planOverviewFor(ID(4))).messages_today.limit, null);
});

test("a plan with 0 messages a day: the limit is 0, not null", async () => {
    reset();
    assert.deepEqual((await planOverviewFor(ID(3))).messages_today, { used: 0, limit: 0, resets_at: dailyMessagesResetAt().toISOString() });
});

test("a count that can't be read shows 0 and never breaks the overview", async () => {
    reset();
    await takeDailyMessage(ID(1), PLANS.free);
    away = true;
    const overview = await planOverviewFor(ID(1));
    assert.equal(overview.messages_today.used, 0);
    assert.equal(overview.messages_today.limit, 25);
    assert.equal(overview.plan.limits.messages_per_day, 25);
});

test("the endpoint answers with it, as the apps read it", async () => {
    reset();
    await takeDailyMessage(ID(1), PLANS.free);
    await takeDailyMessage(ID(1), PLANS.free);
    let sent = null, status = 200;
    const res = { status(code) { status = code; return this; }, json(body) { sent = body; return this; } };
    await getPlanOverview({ user: { _id: ID(1) } }, res);
    assert.equal(status, 200);
    const overview = JSON.parse(JSON.stringify(sent)); // (as it goes over the wire)
    assert.equal(overview.messages_today.used, 2);
    assert.equal(overview.messages_today.limit, 25);
    assert.equal(typeof overview.messages_today.resets_at, "string");
    assert.equal(new Date(overview.messages_today.resets_at).toISOString(), overview.messages_today.resets_at, "an ISO time");
    assert.ok(new Date(overview.messages_today.resets_at).getTime() > Date.now());
    assert.equal(overview.plan.limits.messages_per_day, 25);
    // (no limit goes over the wire as null)
    await getPlanOverview({ user: { _id: ID(2) } }, res);
    assert.equal(JSON.parse(JSON.stringify(sent)).messages_today.limit, null);
    // (nobody: 404 as before)
    await getPlanOverview({ user: { _id: ID(9) } }, res);
    assert.equal(status, 404);
});
