// The plan's number of new chats, as one rule for every place a chat is made (owner, 2026-12-04;
// services/plan-limits.service.js newChatAllowed). It was written out in the chat controller and again in voice mode,
// and a picture made with no chat open ("@Create image") made its chat with no check at all. Checked here:
//   - under both numbers: a chat may be started; what is counted is asked over the plan's window and over 7 days
//   - at the window's number, or the week's: refused with code "chats_cap_reached", the plan's key and the sentence
//     the chat has always shown, word for word ("per 5 hours", "per 1 hour", "per week"); the window is named first
//     when both are reached
//   - -1 (no limit): never refused, and that number is not even counted; 0: no new chat at all
//   - no plan row (plans switched off, a super admin, an @classgrid.in account): never refused, nothing counted
//   - a count that cannot be read never blocks a chat
// The plan table and the count of chats are stand-ins: nothing real is read.
// Run: node --experimental-test-module-mocks --test tests/new-chat-check.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const PLAN_ROWS = [
    { key: "free", name: "Free", chats_per_window: 40, chats_per_week: 150, window_reset_value: 5, window_reset_unit: "hour" },
    { key: "pro", name: "Pro", chats_per_window: 2000, chats_per_week: -1, window_reset_value: 1, window_reset_unit: "hour" },
    { key: "max", name: "Max", chats_per_window: -1, chats_per_week: -1, window_reset_value: 5, window_reset_unit: "hour" },
    { key: "enterprise", name: "Enterprise", chats_per_window: 0, chats_per_week: 6000, window_reset_value: 2, window_reset_unit: "day" },
];
let plansOn = true;
mock.module("../src/models/GlobalAiConfig.js", { defaultExport: { findOne: () => ({ select: () => ({ lean: async () => ({ plans_enabled: plansOn }) }) }) } });
mock.module("../src/models/PlanConfig.js", {
    defaultExport: { find: () => ({ lean: async () => PLAN_ROWS }) },
    namedExports: { DEFAULT_PLANS: [], PLAN_KEYS: ["free", "pro", "max", "enterprise"], ensurePlanRows: async () => {} },
});

// The chats started (ai-chat.service.js chatsStartedSince): a number for the plan's window, one for the week
const HOUR = 60 * 60 * 1000;
let inWindow = 0, inWeek = 0, countBroken = false;
const asked = []; // { email, hoursBack }
mock.module("../src/services/ai-chat.service.js", {
    namedExports: {
        chatsStartedSince: async (email, sinceMs) => {
            const hoursBack = Math.round((Date.now() - sinceMs) / HOUR);
            asked.push({ email, hoursBack });
            if (countBroken) throw new Error("database down");
            return hoursBack === 168 ? inWeek : inWindow;
        },
    },
});

const { newChatAllowed, forgetPlans } = await import("../src/services/plan-limits.service.js");

const EMAIL = "someone@example.com";
const person = (plan, more = {}) => ({ _id: "aaaaaaaaaaaaaaaaaaaaaaaa", role: "user", email: EMAIL, plan: { id: plan, status: "active" }, ...more });
const set = (w, k) => { inWindow = w; inWeek = k; asked.length = 0; countBroken = false; plansOn = true; forgetPlans(); };
const sentence = (n, plan, when) => `You've started all ${n} new chats your ${plan} plan allows per ${when}. Keep going in one of your chats (a chat has no limit), or upgrade your plan.`;

test("under both numbers: a chat may be started, counted over the plan's window and over 7 days", async () => {
    set(39, 149);
    assert.deepEqual(await newChatAllowed(person("free"), EMAIL), { ok: true });
    assert.deepEqual(asked.sort((a, b) => a.hoursBack - b.hoursBack), [{ email: EMAIL, hoursBack: 5 }, { email: EMAIL, hoursBack: 168 }]);
    set(0, 0);
    assert.deepEqual(await newChatAllowed(person("free"), EMAIL), { ok: true });
});

test("at the window's number: refused, in the words the chat has always shown", async () => {
    set(40, 60);
    assert.deepEqual(await newChatAllowed(person("free"), EMAIL), { ok: false, refusal: { error: sentence(40, "Free", "5 hours"), code: "chats_cap_reached", plan: "free" } });
    set(41, 60);
    assert.equal((await newChatAllowed(person("free"), EMAIL)).ok, false, "over it (a chat deleted and counted still) too");
    // (a window of 1 is "1 hour", not "1 hours")
    set(2000, 0);
    assert.equal((await newChatAllowed(person("pro"), EMAIL)).refusal.error, sentence(2000, "Pro", "1 hour"));
});

test("at the week's number: refused per week; with both reached the window is the one named", async () => {
    set(10, 150);
    assert.deepEqual(await newChatAllowed(person("free"), EMAIL), { ok: false, refusal: { error: sentence(150, "Free", "week"), code: "chats_cap_reached", plan: "free" } });
    set(40, 150);
    assert.equal((await newChatAllowed(person("free"), EMAIL)).refusal.error, sentence(40, "Free", "5 hours"));
});

test("-1 is no limit and is not counted; 0 is no new chat at all", async () => {
    set(99999, 99999);
    assert.deepEqual(await newChatAllowed(person("max"), EMAIL), { ok: true });
    assert.deepEqual(asked, [], "nothing was counted for a plan with no limits");
    set(1999, 99999);
    assert.deepEqual(await newChatAllowed(person("pro"), EMAIL), { ok: true }, "the week has no limit on Pro");
    assert.deepEqual(asked, [{ email: EMAIL, hoursBack: 1 }], "only the window was counted");
    set(0, 0);
    const none = await newChatAllowed(person("enterprise"), EMAIL);
    assert.equal(none.refusal.error, sentence(0, "Enterprise", "2 days"));
    assert.deepEqual(asked.map((a) => a.hoursBack).sort((a, b) => a - b), [48, 168], "the window is the plan's own: 2 days");
});

test("no plan row: plans switched off, a super admin, an @classgrid.in account are never refused", async () => {
    set(99999, 99999);
    assert.deepEqual(await newChatAllowed(person("free", { role: "super_admin" }), EMAIL), { ok: true });
    assert.deepEqual(await newChatAllowed(person("free", { email: "nikhil@classgrid.in" }), "nikhil@classgrid.in"), { ok: true });
    plansOn = false; forgetPlans();
    assert.deepEqual(await newChatAllowed(person("free"), EMAIL), { ok: true });
    assert.deepEqual(asked, [], "and nothing is counted for them");
    plansOn = true; forgetPlans();
    // (a plan that ended is the Free plan again)
    assert.equal((await newChatAllowed(person("max", { plan: { id: "max", status: "active", expires_at: new Date(Date.now() - HOUR) } }), EMAIL)).refusal.plan, "free");
});

test("a count that cannot be read never blocks a chat", async (t) => {
    set(99999, 99999);
    t.mock.method(console, "error", () => {});
    countBroken = true;
    assert.deepEqual(await newChatAllowed(person("free"), EMAIL), { ok: true });
});
