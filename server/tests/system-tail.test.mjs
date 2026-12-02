// The personal part of the system prompt stays as a chat first had it while the model's prompt cache can still hold
// the chat, and what changed since goes with the message (utils/system-tail.js). Checked here:
//   - the first message of a chat, a moved history window, another model, or more than 50 minutes: the text of now
//   - a changed line in a chat still in the cache: the chat's first text is sent, with a note of what changed
//   - a line added, a line taken out; a change too big for a note takes the text of now
//   - the place of the window is not known: nothing is kept
// Run: node --test tests/system-tail.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { pickTail, tailChange, TAIL_KEEP_MS } from "../src/utils/system-tail.js";

const T0 = 1_800_000_000_000;
const OLD = "--- USER CONTEXT ---\nName: Asha\n<memory_notes>\n- likes short answers\n</memory_notes>\nWHERE: desktop app";
const NEW = "--- USER CONTEXT ---\nName: Asha\n<memory_notes>\n- likes short answers\n- project deadline is Friday\n</memory_notes>\nWHERE: desktop app";

test("a chat's first message keeps the text of now", () => {
    const got = pickTail({ kept: null, fresh: OLD, windowAt: 0, model: "claude-opus-5-5", nowMs: T0 });
    assert.deepEqual(got, { text: OLD, note: "", keep: { text: OLD, windowAt: 0, at: T0, model: "claude-opus-5-5" } });
});

test("a line added in the middle of a chat: the first text is sent and the new line goes with the message", () => {
    const kept = { text: OLD, windowAt: 0, at: T0, model: "claude-opus-5-5" };
    const got = pickTail({ kept, fresh: NEW, windowAt: 0, model: "claude-opus-5-5", nowMs: T0 + 60000 });
    assert.equal(got.text, OLD);
    assert.match(got.note, /YOUR INSTRUCTIONS CHANGED/);
    assert.match(got.note, /This was added:\n- project deadline is Friday$/);
    assert.deepEqual(got.keep, { ...kept, at: T0 + 60000 });
});

test("a changed line and a line taken out", () => {
    assert.deepEqual(tailChange("a\nName: Asha\nz", "a\nName: Asha K\nz"), { was: "Name: Asha", now: "Name: Asha K" });
    const kept = { text: NEW, windowAt: 8, at: T0, model: "claude-sonnet-5-5" };
    const got = pickTail({ kept, fresh: OLD, windowAt: 8, model: "claude-sonnet-5-5", nowMs: T0 + 1000 });
    assert.equal(got.text, NEW);
    assert.match(got.note, /out of date, do not go by it any more:\n- project deadline is Friday\nNothing replaces it: it was taken out\.$/);
});

test("the window moved, another model, or the chat was left too long: the text of now", () => {
    const kept = { text: OLD, windowAt: 0, at: T0, model: "claude-opus-5-5" };
    for (const now of [
        { windowAt: 16, model: "claude-opus-5-5", nowMs: T0 + 1000 },
        { windowAt: 0, model: "claude-sonnet-5-5", nowMs: T0 + 1000 },
        { windowAt: 0, model: "claude-opus-5-5", nowMs: T0 + TAIL_KEEP_MS + 1 },
    ]) {
        const got = pickTail({ kept, fresh: NEW, ...now });
        assert.equal(got.text, NEW);
        assert.equal(got.note, "");
        assert.equal(got.keep.text, NEW);
    }
});

test("nothing changed: the same text, and the time it was last used moves on", () => {
    const kept = { text: OLD, windowAt: 0, at: T0, model: "claude-opus-5-5" };
    const got = pickTail({ kept, fresh: OLD, windowAt: 0, model: "claude-opus-5-5", nowMs: T0 + 5000 });
    assert.deepEqual(got, { text: OLD, note: "", keep: { ...kept, at: T0 + 5000 } });
});

test("a change too big for a note takes the text of now; an unknown window keeps nothing", () => {
    const big = `--- USER CONTEXT ---\n${"a new long note line\n".repeat(400)}WHERE: desktop app`;
    assert.equal(tailChange(OLD, big), null);
    const kept = { text: OLD, windowAt: 0, at: T0, model: "claude-opus-5-5" };
    const got = pickTail({ kept, fresh: big, windowAt: 0, model: "claude-opus-5-5", nowMs: T0 + 1000 });
    assert.equal(got.text, big);
    assert.equal(got.note, "");
    assert.deepEqual(pickTail({ kept, fresh: NEW, windowAt: null, model: "claude-opus-5-5", nowMs: T0 }), { text: NEW, note: "", keep: null });
});
