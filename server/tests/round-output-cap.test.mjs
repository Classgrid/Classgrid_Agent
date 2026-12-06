// How much one round of an answer may write (services/answer-meter.js ROUND_OUTPUT_CAP; owner, 2026-12-06: "make our
// limit 2500 only then", about 2,500 lines in one step where it was 600 to 800).
//   - the cap is 32,000 tokens, and a round is never given less than the first round's room
//   - what a round gets, as the request works it out: the cap when there is no limit or plenty left, what is left
//     when that is less, and the first round's room when almost nothing is left
import test from "node:test";
import assert from "node:assert/strict";
import { ROUND_OUTPUT_CAP, FIRST_ROUND_OUTPUT } from "../src/services/answer-meter.js";

// (the line the request uses for it, ai-chat.controller.js)
const roundRoom = (left) => (left === undefined ? ROUND_OUTPUT_CAP : Math.max(FIRST_ROUND_OUTPUT, Math.min(ROUND_OUTPUT_CAP, left)));

test("one round may write 32,000 tokens, about four times what it could", () => {
    assert.equal(ROUND_OUTPUT_CAP, 32000);
    assert.equal(FIRST_ROUND_OUTPUT, 8192);
    assert.ok(ROUND_OUTPUT_CAP > FIRST_ROUND_OUTPUT * 3);
});

test("what a round gets: the cap, what is left when that is less, and never under the first round's room", () => {
    assert.equal(roundRoom(undefined), 32000, "no limit on the person");
    assert.equal(roundRoom(5_000_000), 32000, "plenty left");
    assert.equal(roundRoom(20_000), 20_000, "less than the cap left: what is left");
    assert.equal(roundRoom(3_000), 8192, "almost nothing left: the first round is still a normal round");
    assert.equal(roundRoom(0), 8192);
});
