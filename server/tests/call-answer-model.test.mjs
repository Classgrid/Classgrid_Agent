// Which model answers a WhatsApp call (owner, 2026-12-04): a call was answered by Claude whatever the plan's weekly
// Claude credits said, also on a plan with 0 (no Claude at all). Now the call asks the plan's Claude rules the way
// voice mode asks them of a picked model, through the same function (services/voice-model.service.js):
//   - plans off or a staff account, and a plan with Claude credits left in the week: Claude answers
//   - the week's Claude credits used up: Claude paid from the person's credits when they have some, else the stand-in
//   - a plan with no Claude (0 credits a week), or one that does not list the call's model: the stand-in
//   - the call is never refused for its model
//   - in the middle of a call: what charging a Claude answer gave back says when the stand-in takes over
//   - voice mode's "credits pay" decision is the same rule (claudeOnCredits)
// Nothing is read from a database: the plan rows, the week's counts and the credits are stand-ins.
// Run: node --test tests/call-answer-model.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { callAnswerModel, claudeOnCredits, claudeRanOutOnCall, voiceModelRefusal } from "../src/services/voice-model.service.js";

const CLAUDE = "claude-haiku-5-5";
const STAND_IN = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";
const models = ["auto", STAND_IN, CLAUDE];
const free = { key: "free", name: "Free", models_allowed: models, claude_credits_per_week: 0, fable_share_percent: 0 };
const pro = { key: "pro", name: "Pro", models_allowed: models, claude_credits_per_week: 1000, fable_share_percent: 20 };
const noLimit = { ...pro, claude_credits_per_week: -1 };
const ask = (more) => callAnswerModel({ claudeModel: CLAUDE, standInModel: STAND_IN, ...more });
const someCredits = { total: 500, gifted: 500, bought: 0, source: "promotion" };
const noCredits = { total: 0, gifted: 0, bought: 0, source: null };

test("Claude credits left in the week: Claude answers the call, on the plan", () => {
    assert.deepEqual(ask({ plan: pro, counters: { claude_week_used: 10, fable_week_used: 0 } }), { model: CLAUDE, claude: true, why: null });
    assert.deepEqual(ask({ plan: pro, counters: { claude_week_used: 999, fable_week_used: 0 } }), { model: CLAUDE, claude: true, why: null });
});

test("the week's Claude credits used up and no credits: the stand-in answers, the call is not refused", () => {
    const used = { claude_week_used: 1000, fable_week_used: 0 };
    assert.deepEqual(ask({ plan: pro, counters: used }), { model: STAND_IN, claude: false, why: "claude_cap_reached" });
    assert.deepEqual(ask({ plan: pro, counters: used, credits: noCredits }), { model: STAND_IN, claude: false, why: "claude_cap_reached" });
    assert.deepEqual(ask({ plan: pro, counters: { claude_week_used: 5000, fable_week_used: 0 }, credits: null }).model, STAND_IN);
});

test("the week's Claude credits used up and the person has credits: Claude answers, the credits pay", () => {
    assert.deepEqual(ask({ plan: pro, counters: { claude_week_used: 1000, fable_week_used: 0 }, credits: someCredits }), { model: CLAUDE, claude: true, why: "credits" });
});

test("a plan with no Claude (0 credits a week): the stand-in, also for a person with credits", () => {
    assert.deepEqual(ask({ plan: free }), { model: STAND_IN, claude: false, why: "model_locked" });
    assert.deepEqual(ask({ plan: free, credits: someCredits }), { model: STAND_IN, claude: false, why: "model_locked" });
});

test("a plan that does not list the call's Claude model: the stand-in", () => {
    const withoutHaiku = { ...pro, models_allowed: ["auto", STAND_IN, "claude-sonnet-5-5"] };
    assert.deepEqual(ask({ plan: withoutHaiku, counters: { claude_week_used: 0, fable_week_used: 0 } }), { model: STAND_IN, claude: false, why: "model_locked" });
    // (a plan that lists nothing allows every model)
    assert.equal(ask({ plan: { ...pro, models_allowed: [] }, counters: { claude_week_used: 0, fable_week_used: 0 } }).model, CLAUDE);
});

test("plans off or a staff account (no plan row), and a plan with unlimited Claude: Claude, as before", () => {
    assert.deepEqual(ask({ plan: null }), { model: CLAUDE, claude: true, why: null });
    assert.deepEqual(ask({ plan: noLimit, counters: { claude_week_used: 99999999, fable_week_used: 0 } }), { model: CLAUDE, claude: true, why: null });
});

test("a week's count that could not be read never takes Claude away", () => {
    assert.deepEqual(ask({ plan: pro, counters: null }), { model: CLAUDE, claude: true, why: null });
});

test("the call's answer is the picked model's rule in voice mode: where that refuses, the stand-in answers", () => {
    const cases = [
        { plan: free }, { plan: pro, counters: { claude_week_used: 10, fable_week_used: 0 } },
        { plan: pro, counters: { claude_week_used: 1000, fable_week_used: 0 } }, { plan: null }, { plan: noLimit },
    ];
    for (const c of cases) {
        const refused = voiceModelRefusal({ model: CLAUDE, isClaude: true, ...c });
        assert.equal(ask(c).model, refused ? STAND_IN : CLAUDE);
    }
});

test("credits pay only for a used-up week, and only when there are some", () => {
    const capReached = { status: 402, code: "claude_cap_reached" };
    assert.equal(claudeOnCredits(capReached, someCredits), true);
    assert.equal(claudeOnCredits(capReached, noCredits), false);
    assert.equal(claudeOnCredits(capReached, null), false, "credits that could not be read pay nothing");
    assert.equal(claudeOnCredits(capReached, { total: 500, source: null }), false);
    assert.equal(claudeOnCredits({ status: 402, code: "model_locked" }, someCredits), false, "a model the plan does not have stays locked");
    assert.equal(claudeOnCredits(null, someCredits), false);
});

test("in the middle of a call: the stand-in takes over once a Claude answer was paid by neither the Claude credits nor the person's credits", () => {
    // (the shapes ai-credits.service.js chargeClaudeOnPlan gives back)
    assert.equal(claudeRanOutOnCall({ success: true, type: "claude_plan", onPlan: 300, onPlanOnly: 0, uncharged: 0 }), false, "all of it on the Claude credits");
    assert.equal(claudeRanOutOnCall({ success: true, type: "claude_plan", onPlan: 100, onPlanOnly: 0, uncharged: 0, spilledTo: "promotion", spilledTokens: 200 }), false, "the rest paid from the credits: Claude goes on");
    assert.equal(claudeRanOutOnCall({ success: true, type: "claude_plan", onPlan: 100, onPlanOnly: 200, uncharged: 0 }), true, "the rest left on the session and the week alone");
    assert.equal(claudeRanOutOnCall({ success: true, type: "claude_plan", onPlan: 0, onPlanOnly: 0, uncharged: 300 }), true, "nothing could pay it");
    assert.equal(claudeRanOutOnCall({ success: true, type: "claude_plan", onPlan: 100, onPlanOnly: 0, uncharged: 50, spilledTo: "personal", spilledTokens: 200 }), true, "the credits ran out too");
    assert.equal(claudeRanOutOnCall({ success: false, type: "claude_plan", onPlan: 0, onPlanOnly: 0, uncharged: 300 }), false, "a charge that failed changes nothing");
    assert.equal(claudeRanOutOnCall(null), false);
    assert.equal(claudeRanOutOnCall(undefined), false);
});
