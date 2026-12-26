// The waitlist's let-in key: unique only where there is a key. A person still waiting has none (null), and many
// people wait at the same time, so the index must not compare nulls (it did until 26 Dec 2026: only one person
// could be saved as waiting).
import test from "node:test";
import assert from "node:assert/strict";
import SignupWaitlist from "../src/models/SignupWaitlist.js";

const indexes = SignupWaitlist.schema.indexes();
const onKey = indexes.filter(([keys]) => Object.keys(keys).join() === "invite_hash");

test("the let-in key has one index, unique, and only for a real key", () => {
    assert.equal(onKey.length, 1);
    const [, options] = onKey[0];
    assert.equal(options.unique, true);
    assert.deepEqual(options.partialFilterExpression, { invite_hash: { $type: "string" } });
    assert.ok(!options.sparse, "a sparse index still compares a null that was saved");
});

test("a person still waiting has no key", () => {
    const row = new SignupWaitlist({ email: "a@example.com" });
    assert.equal(row.invite_hash, null);
    assert.equal(row.status, "waiting");
});
