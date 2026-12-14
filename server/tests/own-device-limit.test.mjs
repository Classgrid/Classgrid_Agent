// An account's own number of signed-in devices (User.deviceLimitOverride), in place of its plan's
import test from "node:test";
import assert from "node:assert/strict";
import { ownDeviceMax } from "../src/services/user-session.service.js";

test("an account with its own number: that number", () => {
    assert.equal(ownDeviceMax({ deviceLimitOverride: 20000 }), 20000);
    assert.equal(ownDeviceMax({ deviceLimitOverride: "50" }), 50);
    assert.equal(ownDeviceMax({ deviceLimitOverride: 7.9 }), 7);
});

test("no number of its own: null, so the plan's number applies", () => {
    assert.equal(ownDeviceMax({ deviceLimitOverride: null }), null);
    assert.equal(ownDeviceMax({}), null);
    assert.equal(ownDeviceMax(null), null);
    assert.equal(ownDeviceMax({ deviceLimitOverride: "" }), null);
});

test("zero, a negative number or a word is not a limit: null", () => {
    assert.equal(ownDeviceMax({ deviceLimitOverride: 0 }), null);
    assert.equal(ownDeviceMax({ deviceLimitOverride: -1 }), null);
    assert.equal(ownDeviceMax({ deviceLimitOverride: "many" }), null);
});
