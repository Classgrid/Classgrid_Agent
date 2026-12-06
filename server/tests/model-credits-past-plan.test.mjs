// A gift made for one model (super admin > Grant Credits > a model, 2026-12-06) must pay for that model everywhere the
// person's credits pay, not only in hasEnoughTokens. Two places were missing it:
//   1. creditsAvailable: the check used when the plan's weekly Claude credits are used up. An Opus-only gift was not
//      counted, so the person was told "You've used this week's Claude credits" while their Opus gift sat unused.
//   2. chargeClaudeOnPlan: the plan's room running out in the middle of an answer. The rest of the answer was paid from
//      the general gifted/bought credits only, and the model's own gift was skipped.
// Checked here:
//   - creditsAvailable counts a model's own gift (with the model, and every model's gift without one)
//   - a paused, revoked or expired model gift counts as 0
//   - chargeClaudeOnPlan past the plan's room takes the model's own gift first, then the general credits
//   - a model gift that covers the whole rest leaves the general credits alone
//   - a model gift for another model is not used
// The account, the settings and Redis are stand-ins: nothing is read from or written to a database.
// Run: node --experimental-test-module-mocks --test tests/model-credits-past-plan.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const DAY = 86400000;
let account = null;
let plan = null;
let rows = [];
const config = { global_ai_blocked: false, free_limit_per_computer: false, global_user_weekly_limit: 100000, global_token_reset_value: 5, global_token_reset_unit: "hour" };
const chain = (value) => { const q = { select: () => q, lean: () => q, then: (ok, bad) => Promise.resolve(typeof value === "function" ? value() : value).then(ok, bad), catch: () => q }; return q; };

// Writes an $inc into the stand-in account, following "ai_tokens.a.b" paths
const applyInc = (inc) => {
    for (const [path, by] of Object.entries(inc || {})) {
        const parts = path.replace("ai_tokens.", "").split(".");
        let at = account.ai_tokens;
        for (const p of parts.slice(0, -1)) at = at[p] = at[p] || {};
        const last = parts[parts.length - 1];
        at[last] = (at[last] || 0) + by;
    }
};
const readPath = (path) => path.replace("ai_tokens.", "").split(".").reduce((at, p) => (at == null ? at : at[p]), account.ai_tokens);

mock.module("../src/models/User.js", {
    defaultExport: {
        findById: () => chain(() => account),
        findByIdAndUpdate: (_id, update) => { applyInc(update?.$inc); return chain(() => account); },
        updateOne: (_id, update) => { applyInc(update?.$inc); return chain({}); },
        findOneAndUpdate: (filter, update) => {
            const guardKey = Object.keys(filter).find((k) => k.startsWith("ai_tokens."));
            if (guardKey && (readPath(guardKey) || 0) < filter[guardKey].$gte) return chain(null);
            applyInc(update.$inc);
            return chain(() => account);
        },
    },
});
mock.module("../src/models/AiCreditSpend.js", { defaultExport: { create: async (row) => { rows.push(row); return row; } } });
mock.module("../src/models/Organization.js", { defaultExport: { findById: () => chain(null) } });
mock.module("../src/models/GlobalAiConfig.js", { defaultExport: { findOne: () => chain(() => config) } });
mock.module("../src/services/email-queue.service.js", { namedExports: { enqueueEmail: async () => {}, enqueueBulkEmails: async () => {} } });
mock.module("../src/services/plan-limits.service.js", { namedExports: { planOf: async () => plan, isUnlimited: (v) => v === -1 || v === null } });
mock.module("../src/config/redis.js", { defaultExport: { get: async () => null, set: async () => null, hgetall: async () => null } });
mock.module("../src/services/socket.service.js", { namedExports: { getIO: () => ({ to: () => ({ emit: () => {} }) }) } });

const { creditsAvailable, chargeClaudeOnPlan } = await import("../src/services/ai-credits.service.js");

const USER = "aaaaaaaaaaaaaaaaaaaaaaaa";
const now = Date.now();
const settle = () => new Promise((ok) => setImmediate(ok));
const modelGift = (balance, { paused = false, revoked = false, endDays = 30 } = {}) => ({
    balance, total_granted: balance, start_date: new Date(now - DAY), end_date: new Date(now + endDays * DAY), paused, revoked,
});
const setAccount = (tokens) => { account = { _id: USER, status: "active", plan: "pro", ai_tokens: { ...tokens } }; rows = []; };
// A Pro plan whose weekly Claude credits are already used up (the plan's room is gone)
const usedUpPlan = () => ({ key: "pro", name: "Pro", claude_credits_per_week: 1000000, fable_share_percent: 20, models_allowed: [] });
const usedUpCounters = () => ({ claude_week_used: 1000000, fable_week_used: 200000, week_used: 1000000 });

test("creditsAvailable counts a gift made for the model", async () => {
    setAccount({ model_credits: { "claude-opus-5-5": modelGift(40000) } });
    const c = await creditsAvailable(USER, { modelId: "claude-opus-5-5" });
    assert.equal(c.model, 40000);
    assert.equal(c.total, 40000);
    assert.equal(c.source, "model_promotion");
});

test("creditsAvailable without a model counts every model's own gift", async () => {
    setAccount({ model_credits: { "claude-opus-5-5": modelGift(40000), "claude-sonnet-5-5": modelGift(10000) } });
    const c = await creditsAvailable(USER);
    assert.equal(c.model, 50000);
    assert.equal(c.total, 50000);
});

test("a paused, revoked or expired model gift counts as 0", async () => {
    setAccount({ model_credits: { "claude-opus-5-5": modelGift(40000, { paused: true }) } });
    assert.equal((await creditsAvailable(USER, { modelId: "claude-opus-5-5" })).total, 0);
    setAccount({ model_credits: { "claude-opus-5-5": modelGift(40000, { revoked: true }) } });
    assert.equal((await creditsAvailable(USER, { modelId: "claude-opus-5-5" })).total, 0);
    setAccount({ model_credits: { "claude-opus-5-5": modelGift(40000, { endDays: -1 }) } });
    assert.equal((await creditsAvailable(USER, { modelId: "claude-opus-5-5" })).total, 0);
});

test("past the plan's room, the model's own gift pays first and the general credits are left alone", async () => {
    setAccount({
        used_this_week: 1000000, week_used: 1000000, ...usedUpCounters(),
        promotion_credits_balance: 50000, promotion_credits_start_date: new Date(now - 10 * DAY), promotion_credits_end_date: new Date(now + 30 * DAY),
        model_credits: { "claude-opus-5-5": modelGift(40000) },
    });
    plan = usedUpPlan();
    const r = await chargeClaudeOnPlan(USER, null, 5000, { label: { model: "claude-opus-5-5", what: "Chat" }, modelId: "claude-opus-5-5" });
    await settle();
    assert.equal(r.spilledTo, "model_promotion");
    assert.equal(r.spilledTokens, 5000);
    assert.equal(account.ai_tokens.model_credits["claude-opus-5-5"].balance, 35000);
    assert.equal(account.ai_tokens.promotion_credits_balance, 50000);
});

test("a model gift that runs out mid-charge spills into the general gifted credits", async () => {
    setAccount({
        used_this_week: 1000000, week_used: 1000000, ...usedUpCounters(),
        promotion_credits_balance: 50000, promotion_credits_start_date: new Date(now - 10 * DAY), promotion_credits_end_date: new Date(now + 30 * DAY),
        model_credits: { "claude-opus-5-5": modelGift(3000) },
    });
    plan = usedUpPlan();
    const r = await chargeClaudeOnPlan(USER, null, 5000, { label: { model: "claude-opus-5-5", what: "Chat" }, modelId: "claude-opus-5-5" });
    await settle();
    assert.equal(account.ai_tokens.model_credits["claude-opus-5-5"].balance, 0);
    assert.equal(account.ai_tokens.promotion_credits_balance, 48000);
    assert.equal(r.spilledTo, "promotion");
    assert.equal(r.spilledTokens, 2000);
});

test("a gift for another model is not used by this one", async () => {
    setAccount({
        used_this_week: 1000000, week_used: 1000000, ...usedUpCounters(),
        promotion_credits_balance: 50000, promotion_credits_start_date: new Date(now - 10 * DAY), promotion_credits_end_date: new Date(now + 30 * DAY),
        model_credits: { "claude-sonnet-5-5": modelGift(40000) },
    });
    plan = usedUpPlan();
    const r = await chargeClaudeOnPlan(USER, null, 5000, { label: { model: "claude-opus-5-5", what: "Chat" }, modelId: "claude-opus-5-5" });
    await settle();
    assert.equal(account.ai_tokens.model_credits["claude-sonnet-5-5"].balance, 40000);
    assert.equal(account.ai_tokens.promotion_credits_balance, 45000);
    assert.equal(r.spilledTo, "promotion");
});
