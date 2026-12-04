// The plan card lines that are no longer shown (models/PlanConfig.js RETIRED_CARD_LINES): gone from the first fill, and
// changed in the live rows only where a line still reads exactly as it was filled.
//   node --test tests/retired-card-lines.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PLANS, RETIRED_CARD_LINES, retireCardLines } from "../src/models/PlanConfig.js";

// A stand-in for the plan rows that answers updateOne the way the database does for this one kind of change: a row
// whose list has the old line gets that one line replaced.
const rows = (start) => {
    const table = structuredClone(start);
    return {
        table,
        updateOne: async (filter, update) => {
            const row = table.find((r) => r.key === filter.key && r.features_text.includes(filter.features_text));
            if (!row) return { modifiedCount: 0 };
            row.features_text[row.features_text.indexOf(filter.features_text)] = update.$set["features_text.$"];
            return { modifiedCount: 1 };
        },
    };
};

test("the first fill of the plans promises no context window on any card", () => {
    for (const plan of DEFAULT_PLANS) {
        for (const line of plan.features_text || []) assert.doesNotMatch(line, /context window/i, `${plan.key}: "${line}"`);
    }
    for (const line of RETIRED_CARD_LINES) assert.ok(!DEFAULT_PLANS.find((p) => p.key === line.key).features_text.includes(line.was));
});

test("the live rows: the two old lines are replaced, every other line and plan stays as it is", async () => {
    const live = rows([
        { key: "free", features_text: ["40 new chats every 5 hours", "3 cloud projects"] },
        { key: "pro", features_text: ["2,000 new chats", "128K context window, deep thinking", "25 cloud projects"] },
        { key: "max", features_text: ["Unlimited chats", "400K context window, priority at peak"] },
    ]);
    assert.equal(await retireCardLines(live), 2);
    assert.deepEqual(live.table, [
        { key: "free", features_text: ["40 new chats every 5 hours", "3 cloud projects"] },
        { key: "pro", features_text: ["2,000 new chats", "Deep thinking", "25 cloud projects"] },
        { key: "max", features_text: ["Unlimited chats", "Priority at peak"] },
    ]);
    // (run again, as at every server start: nothing is left to change)
    assert.equal(await retireCardLines(live), 0);
});

test("a line the super admin has rewritten is theirs: it is not touched, and the same words on another plan are not either", async () => {
    const live = rows([
        { key: "pro", features_text: ["128K context window and deep thinking (new words)"] },
        { key: "max", features_text: ["128K context window, deep thinking"] }, // (Pro's old line, but on Max)
    ]);
    assert.equal(await retireCardLines(live), 0);
    assert.deepEqual(live.table.map((r) => r.features_text[0]), ["128K context window and deep thinking (new words)", "128K context window, deep thinking"]);
});
