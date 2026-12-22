// Settings → General → Input box → Queued messages, kept with the account (owner, 2026-12-22: "send immediately is
// not saved for good ... save it to the database ... the same on web").
import test from "node:test";
import assert from "node:assert/strict";
import { FOLLOW_UP_MODES, followUpChoice, savedFollowUp } from "../src/utils/follow-up-mode.js";

test("the two choices are queue and now", () => {
    assert.deepEqual(FOLLOW_UP_MODES, ["queue", "now"]);
});

test("a choice is kept as it is, anything else is not a choice", () => {
    assert.equal(followUpChoice("now"), "now");
    assert.equal(followUpChoice("queue"), "queue");
    for (const other of [undefined, null, "", "NOW", "immediately", true, 1, {}, ["now"]]) {
        assert.equal(followUpChoice(other), null);
    }
});

test("an account that never picked one has no saved choice", () => {
    assert.equal(savedFollowUp(null), null);
    assert.equal(savedFollowUp({}), null);
    assert.equal(savedFollowUp({ input_settings: {} }), null);
});

test("the account's saved choice is read back", () => {
    assert.equal(savedFollowUp({ input_settings: { follow_up: "now" } }), "now");
    assert.equal(savedFollowUp({ input_settings: { follow_up: "queue" } }), "queue");
    assert.equal(savedFollowUp({ input_settings: { follow_up: "later" } }), null);
});
