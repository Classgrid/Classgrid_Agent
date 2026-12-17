// An account's own number of pictures a period (User.imageLimitOverride), in place of its plan's
import test from "node:test";
import assert from "node:assert/strict";
import { ownImageLimit, resolveFeatureLimit } from "../src/services/ai-feature-limits.js";

test("an account with its own number: that number", () => {
    assert.equal(ownImageLimit({ imageLimitOverride: 100 }), 100);
    assert.equal(ownImageLimit({ imageLimitOverride: "50" }), 50);
    assert.equal(ownImageLimit({ imageLimitOverride: 7.9 }), 7);
});

test("no number of its own: null, so the plan's number applies", () => {
    assert.equal(ownImageLimit({ imageLimitOverride: null }), null);
    assert.equal(ownImageLimit({}), null);
    assert.equal(ownImageLimit(null), null);
    assert.equal(ownImageLimit({ imageLimitOverride: "" }), null);
});

test("zero, a negative number or a word is not a limit: null", () => {
    assert.equal(ownImageLimit({ imageLimitOverride: 0 }), null);
    assert.equal(ownImageLimit({ imageLimitOverride: -1 }), null);
    assert.equal(ownImageLimit({ imageLimitOverride: "many" }), null);
});

test("the number the picture check uses: the account's own first, else the plan's", () => {
    const pro = { images_per_period: 10 };
    const limitFor = (user) => ownImageLimit(user) ?? resolveFeatureLimit("image", null, null, null, pro);
    assert.equal(limitFor({ imageLimitOverride: 100 }), 100);
    assert.equal(limitFor({ imageLimitOverride: null }), 10);
    assert.equal(limitFor({}), 10);
});
