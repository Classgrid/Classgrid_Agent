// A profile's "Last seen" in Grids chat: the later of the last closed connection and the last sign-in
import test from "node:test";
import assert from "node:assert/strict";
import { lastSeenOf, leftAt, dueToNote, NOTE_EVERY_MS } from "../src/utils/last-seen.js";

test("a person who signed in days ago and left a minute ago: the time they left", () => {
    const user = { lastLoginAt: new Date("2026-12-12T15:29:00Z"), lastSeen: new Date("2026-12-14T17:13:00Z") };
    assert.equal(lastSeenOf(user), "2026-12-14T17:13:00.000Z");
});

test("a sign-in newer than the last closed connection: the sign-in", () => {
    const user = { lastLoginAt: "2026-12-14T07:36:00Z", lastSeen: "2026-12-10T09:00:00Z" };
    assert.equal(lastSeenOf(user), "2026-12-14T07:36:00.000Z");
});

test("only one of the two is known", () => {
    assert.equal(lastSeenOf({ lastLoginAt: "2026-12-01T00:00:00Z", lastSeen: null }), "2026-12-01T00:00:00.000Z");
    assert.equal(lastSeenOf({ lastSeen: "2026-12-02T00:00:00Z" }), "2026-12-02T00:00:00.000Z");
});

test("neither is known, or the person is missing: null", () => {
    assert.equal(lastSeenOf({ lastLoginAt: null, lastSeen: null }), null);
    assert.equal(lastSeenOf({}), null);
    assert.equal(lastSeenOf(null), null);
});

test("a time that is not a date is left out", () => {
    assert.equal(lastSeenOf({ lastLoginAt: "not a date", lastSeen: "2026-12-02T00:00:00Z" }), "2026-12-02T00:00:00.000Z");
});

test("a connection that closed while it was alive: the person left now", () => {
    const now = Date.parse("2026-12-19T10:00:00Z");
    assert.equal(leftAt(now - 20000, now).toISOString(), "2026-12-19T10:00:00.000Z");
});

test("a connection found dead hours later: the person left at its last answered ping", () => {
    const now = Date.parse("2026-12-19T10:00:00Z");
    const lastBeat = Date.parse("2026-12-19T03:12:00Z");
    assert.equal(leftAt(lastBeat, now).toISOString(), "2026-12-19T03:12:00.000Z");
});

test("no ping known: now", () => {
    const now = Date.parse("2026-12-19T10:00:00Z");
    assert.equal(leftAt(undefined, now).toISOString(), "2026-12-19T10:00:00.000Z");
});

test("a person's use is noted once every 5 minutes, each person by themselves", () => {
    const kept = new Map();
    const t = Date.parse("2026-12-19T10:00:00Z");
    assert.equal(dueToNote("a", t, kept), true);
    assert.equal(dueToNote("a", t + 60000, kept), false);
    assert.equal(dueToNote("b", t + 60000, kept), true);
    assert.equal(dueToNote("a", t + NOTE_EVERY_MS, kept), true);
    assert.equal(dueToNote("", t, kept), false);
});
