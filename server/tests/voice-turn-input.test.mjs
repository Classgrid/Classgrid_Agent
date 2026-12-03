// One voice-mode turn charges its voice input once (owner, 2026-12-04). A turn sent as sound counts its seconds in two
// parts (the words when heard, the rest of the turn when it is over), and each part charged at least one minute:
// past the day's minutes one short turn paid the price of two minutes.
// Checked here (services/voice-input-limit.service.js voiceTurnInput, extraVoiceMinutes, countVoiceInput):
//   - past the day's minutes, a short turn in two parts is charged one minute, once
//   - a longer turn is charged every started minute of its whole length, not of each part
//   - the day's count gets every part, the moment it is known, charged or not
//   - a turn refused after its sound was heard is charged for what was heard, once
//   - inside the day's minutes, and for a turn sent as text, nothing is charged
//   - settling twice charges once
//   - a voice note (one part) is charged as before
// The day's count and the charge are stand-ins: nothing is read from or written to a database.
// Run: node --experimental-test-module-mocks --test tests/voice-turn-input.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

let counted = []; // { userId, kind, seconds }
let charged = []; // { kind, minutes, price }
mock.module("../src/services/plan-limits.service.js", { namedExports: { planOf: async () => null } });
mock.module("../src/services/plan-usage.service.js", {
    namedExports: {
        usedToday: async () => 0,
        addToday: async (userId, kind, seconds) => { counted.push({ userId, kind, seconds }); },
        nextDayText: () => "tomorrow",
    },
});
mock.module("../src/services/extra-usage.service.js", {
    namedExports: {
        canPayExtra: async () => ({ allowed: false, price: 0 }),
        chargeExtra: async (_user, kind, minutes, price) => { charged.push({ kind, minutes, price }); return minutes * price; },
        extraOfferText: () => "",
    },
});
mock.module("../src/services/ai-credits.service.js", { namedExports: { deductTokens: async () => ({ success: true }) } });
mock.module("../src/config/redis.js", { defaultExport: { get: async () => null, set: async () => "OK" } });

const { voiceTurnInput, extraVoiceMinutes, countVoiceInput } = await import("../src/services/voice-input-limit.service.js");

const user = { _id: "aaaaaaaaaaaaaaaaaaaaaaaa", email: "a@x.in" };
const PAST = { allowed: true, extra: true, price: 250 }; // the day's minutes are used up: credits pay
const INSIDE = { allowed: true }; // minutes left today
const reset = () => { counted = []; charged = []; };
const daySeconds = () => counted.reduce((n, c) => n + c.seconds, 0);

test("every started minute, at least one", () => {
    assert.equal(extraVoiceMinutes(0), 1);
    assert.equal(extraVoiceMinutes(4), 1);
    assert.equal(extraVoiceMinutes(60), 1);
    assert.equal(extraVoiceMinutes(60.2), 2);
    assert.equal(extraVoiceMinutes(125), 3);
});

test("past the day's minutes, a short turn in two parts is charged one minute, once (it was two)", () => {
    reset();
    const turn = voiceTurnInput(user);
    turn.check(PAST);
    turn.count(4); // the words, when heard
    turn.count(9.5); // the quiet time before, the answer and its reading, when the turn is over
    assert.deepEqual(charged, [], "nothing is charged before the turn is over");
    assert.equal(turn.settle(), 1);
    assert.deepEqual(charged, [{ kind: "voiceinput", minutes: 1, price: 250 }]);
    // what the two calls of countVoiceInput charged before: one minute each
    reset();
    countVoiceInput(user, PAST, 4);
    countVoiceInput(user, PAST, 9.5);
    assert.equal(charged.reduce((n, c) => n + c.minutes, 0), 2);
});

test("a longer turn pays every started minute of its whole length, not of each part", () => {
    reset();
    const turn = voiceTurnInput(user);
    turn.check(PAST);
    turn.count(50);
    turn.count(40); // 90 s in all: 2 minutes
    assert.equal(turn.settle(), 2);
    reset();
    const long = voiceTurnInput(user);
    long.check(PAST);
    long.count(70);
    long.count(70); // 140 s in all: 3 minutes (charged part by part it was 2 + 2)
    assert.equal(long.settle(), 3);
    assert.deepEqual(charged, [{ kind: "voiceinput", minutes: 3, price: 250 }]);
});

test("the day's count gets every part the moment it is known, charged or not", () => {
    reset();
    const turn = voiceTurnInput(user);
    turn.check(INSIDE);
    turn.count(4);
    assert.deepEqual(counted, [{ userId: String(user._id), kind: "voiceinput", seconds: 4 }]);
    turn.count(9.5);
    assert.equal(daySeconds(), 13.5);
    turn.settle();
    assert.equal(daySeconds(), 13.5, "settling adds nothing to the day");
    // the same seconds two calls of countVoiceInput counted before
    reset();
    countVoiceInput(user, INSIDE, 4);
    countVoiceInput(user, INSIDE, 9.5);
    assert.equal(daySeconds(), 13.5);
});

test("a turn refused after its sound was heard is charged for what was heard, once", () => {
    reset();
    const turn = voiceTurnInput(user);
    turn.check(PAST);
    turn.count(3); // heard, then refused (nothing said, the model is locked, the chat has ended): no second part
    assert.equal(turn.settle(), 1);
    assert.deepEqual(charged, [{ kind: "voiceinput", minutes: 1, price: 250 }]);
    assert.equal(daySeconds(), 3);
});

test("inside the day's minutes nothing is charged; a turn refused before anything was heard costs nothing", () => {
    reset();
    const inside = voiceTurnInput(user);
    inside.check(INSIDE);
    inside.count(4);
    inside.count(9.5);
    assert.equal(inside.settle(), 0);
    const early = voiceTurnInput(user);
    early.check(PAST);
    assert.equal(early.settle(), 0, "no seconds: no minute");
    assert.deepEqual(charged, []);
});

test("a turn sent as text has no check: its time counts on the day and nothing is charged, as before", () => {
    reset();
    const turn = voiceTurnInput(user);
    turn.count(12);
    assert.equal(turn.settle(), 0);
    assert.deepEqual(charged, []);
    assert.equal(daySeconds(), 12);
});

test("settling twice charges once; parts of no length are not counted; no account, nothing happens", () => {
    reset();
    const turn = voiceTurnInput(user);
    turn.check(PAST);
    turn.count(0);
    turn.count(-3);
    turn.count(Number.NaN);
    turn.count(20);
    assert.equal(turn.settle(), 1);
    assert.equal(turn.settle(), 0);
    assert.equal(charged.length, 1);
    assert.equal(counted.length, 1);
    reset();
    const nobody = voiceTurnInput(undefined);
    nobody.check(PAST);
    nobody.count(20);
    assert.equal(nobody.settle(), 0);
    assert.deepEqual(counted, []);
    assert.deepEqual(charged, []);
});

test("a voice note (one part, countVoiceInput) is charged as before", () => {
    reset();
    countVoiceInput(user, PAST, 61);
    assert.deepEqual(charged, [{ kind: "voiceinput", minutes: 2, price: 250 }]);
    assert.deepEqual(counted, [{ userId: String(user._id), kind: "voiceinput", seconds: 61 }]);
    reset();
    countVoiceInput(user, INSIDE, 61);
    assert.deepEqual(charged, []);
});
