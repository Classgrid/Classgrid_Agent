// A chat that was started still counts after it is deleted (owner, 2026-12-04). The plan's "Chats every 5 hours" and
// "Chats a week" were counted from the chats that exist, so deleting a chat gave its place back. Now a deleted chat
// leaves a mark (models/UsageMark.js) and the count is the chats that exist plus the marks
// (services/ai-chat.service.js chatsStartedSince, deleteSession, noteChatLeft). Checked here:
//   - the marks themselves: written once per thing, never for a date too old to count, only this call's new ones are
//     reported, counted per person, kind and window; a database that fails is logged, never thrown, when writing
//   - chatsStartedSince: the chats that exist plus the marks of deleted ones, of this email, in the window; marks
//     that cannot be read leave the chats that exist as the count; chats that cannot be read never block either
//   - deleteSession: the count is the same before and after; the mark is written before the row goes; a chat from
//     long ago leaves none; a mark that cannot be written does not stop the delete; a row that cannot be deleted
//     takes its mark back, so the chat is not counted twice
//   - a shared chat that goes to the next person (noteChatLeft): it stays in its starter's count, and when the new
//     owner deletes it later nobody gets a second mark
// The chats (Supabase), the marks (MongoDB) and Redis are stand-ins in memory: nothing real is read or written.
// Run: node --experimental-test-module-mocks --test tests/usage-marks.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;
const ago = (ms) => new Date(Date.now() - ms);

// ── The chats, as the service asks Supabase for them ──
let chats = []; // { id, user_email, created_at }
let events = []; // what happened, in order
let chatsUnreadable = false;
let deleteRefused = false;
const from = (table) => {
    const q = { op: "select", filters: [], head: false, count: false };
    const hit = (r) => q.filters.every((f) => f(r));
    const run = () => {
        if (table === "ai_chat_messages") return { data: null, error: null };
        if (q.op === "delete") {
            if (deleteRefused) return { data: null, error: new Error("the database refused the delete") };
            chats = chats.filter((r) => !hit(r));
            events.push("row deleted");
            return { data: null, error: null };
        }
        if (chatsUnreadable) return { data: null, count: null, error: new Error("database down") };
        const list = chats.filter(hit);
        if (q.single) return list.length ? { data: { ...list[0] }, error: null } : { data: null, error: new Error("no rows") };
        return q.head ? { data: null, count: list.length, error: null } : { data: list.map((r) => ({ ...r })), error: null };
    };
    const chain = {
        select: (_cols, opts = {}) => { q.head = opts.head === true; q.count = opts.count === "exact"; return chain; },
        delete: () => { q.op = "delete"; return chain; },
        eq: (col, v) => { q.filters.push((r) => (col === "session_id" ? true : String(r[col]) === String(v))); return chain; },
        gte: (col, v) => { q.filters.push((r) => new Date(r[col]).getTime() >= new Date(v).getTime()); return chain; },
        single: () => { q.single = true; return chain; },
        then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
    };
    return chain;
};
mock.module("../src/config/supabaseClient.js", { namedExports: { primarySupabaseClient: { from } } });
mock.module("../src/config/logger.js", { defaultExport: { info() {}, warn() {}, error() {} } });
mock.module("../src/config/redis.js", { defaultExport: { del: async () => 1 } });

// ── The marks: the real model file, its collection kept in memory ──
const marksFile = await import("../src/models/UsageMark.js");
const { default: UsageMark, recordUsageMarks, forgetUsageMarks, usageMarksSince, markStillCounts, MARK_KEPT_DAYS } = marksFile;
let marks = []; // { kind, who, at, key }
let marksDown = false;
const down = () => { if (marksDown) throw new Error("mongo is down"); };
const fits = (m, f) => m.kind === f.kind && (f.who === undefined || m.who === f.who) && (!f.at || m.at.getTime() >= f.at.$gte.getTime()) && (!f.key || f.key.$in.includes(m.key));
UsageMark.bulkWrite = async (ops) => {
    down();
    const upsertedIds = {};
    ops.forEach((op, i) => {
        const { filter, update } = op.updateOne;
        if (marks.some((m) => m.kind === filter.kind && m.key === filter.key)) return;
        marks.push({ kind: filter.kind, key: filter.key, ...update.$setOnInsert });
        upsertedIds[i] = `id-${filter.key}`;
        events.push("mark written");
    });
    return { upsertedIds };
};
UsageMark.countDocuments = async (f) => { down(); return marks.filter((m) => fits(m, f)).length; };
UsageMark.findOne = (f) => {
    const q = { sort: () => q, select: () => q, lean: () => q, then: (ok, bad) => Promise.resolve().then(() => { down(); return marks.filter((m) => fits(m, f)).sort((a, b) => a.at - b.at)[0] || null; }).then(ok, bad) };
    return q;
};
UsageMark.deleteMany = async (f) => { down(); const n = marks.length; marks = marks.filter((m) => !fits(m, f)); if (marks.length < n) events.push("mark taken back"); return { deletedCount: n - marks.length }; };

const { chatsStartedSince, deleteSession, noteChatLeft, forgetSession } = await import("../src/services/ai-chat.service.js");

const ME = "asha@example.com", OTHER = "ravi@example.com";
let nextId = 1;
const chat = (email, at) => { const row = { id: `chat-${nextId++}`, user_email: email, created_at: new Date(at).toISOString() }; chats.push(row); return row; };
const reset = () => { for (const c of chats) forgetSession(c.id); chats = []; marks = []; events = []; chatsUnreadable = false; deleteRefused = false; marksDown = false; };
const fiveHours = () => chatsStartedSince(ME, Date.now() - 5 * HOUR);
const week = () => chatsStartedSince(ME, Date.now() - 7 * DAY);

test("marks: written once per thing, never for a date too old to count, and only the new ones are reported", async (t) => {
    reset();
    t.mock.method(console, "error", () => {});
    const at = ago(HOUR);
    assert.deepEqual(await recordUsageMarks([{ kind: "chat", who: ME, at, key: "c1" }, { kind: "upload", who: "u1", at, key: "f1" }]), ["c1", "f1"]);
    assert.deepEqual(await recordUsageMarks([{ kind: "chat", who: OTHER, at: new Date(), key: "c1" }, { kind: "chat", who: ME, at, key: "c2" }]), ["c2"], "a mark already there is not this call's");
    assert.equal(marks.find((m) => m.key === "c1").who, ME, "and it stays as it was written");
    // (a chat and a file may share an id: they are different things)
    assert.deepEqual(await recordUsageMarks([{ kind: "upload", who: "u1", at, key: "c1" }]), ["c1"]);
    assert.equal(marks.length, 4);

    assert.equal(markStillCounts(ago((MARK_KEPT_DAYS - 1) * DAY)), true);
    assert.equal(markStillCounts(ago((MARK_KEPT_DAYS + 1) * DAY)), false);
    assert.equal(markStillCounts(null), false);
    assert.deepEqual(await recordUsageMarks([
        { kind: "chat", who: ME, at: ago(36 * DAY), key: "old" }, { kind: "chat", who: "", at, key: "nobody" },
        { kind: "chat", who: ME, at, key: "" }, { kind: "something else", who: ME, at, key: "x" }, null,
    ]), []);
    assert.equal(marks.length, 4, "nothing was written for them");

    marksDown = true;
    assert.deepEqual(await recordUsageMarks([{ kind: "chat", who: ME, at, key: "c9" }]), [], "a database that fails is not thrown");
    await forgetUsageMarks("chat", ["c1"]); // (nor here)
    await assert.rejects(() => usageMarksSince("chat", ME, ago(DAY)), /mongo is down/, "a count that cannot be read is the caller's to judge");
    marksDown = false;
});

test("marks: counted per person, kind and window, with the oldest one's time when asked", async () => {
    reset();
    await recordUsageMarks([
        { kind: "upload", who: "u1", at: ago(4 * HOUR), key: "f1" }, { kind: "upload", who: "u1", at: ago(HOUR), key: "f2" },
        { kind: "upload", who: "u1", at: ago(9 * HOUR), key: "f3" }, { kind: "upload", who: "u2", at: ago(HOUR), key: "f4" },
        { kind: "chat", who: "u1", at: ago(HOUR), key: "c1" },
    ]);
    const got = await usageMarksSince("upload", "u1", ago(5 * HOUR), { oldest: true });
    assert.equal(got.count, 2);
    assert.equal(got.oldest, marks.find((m) => m.key === "f1").at.getTime());
    assert.deepEqual(await usageMarksSince("upload", "u1", ago(5 * HOUR)), { count: 2, oldest: null });
    assert.deepEqual(await usageMarksSince("upload", "nobody", ago(5 * HOUR), { oldest: true }), { count: 0, oldest: null });
    await forgetUsageMarks("upload", ["f1", "f2"]);
    assert.equal((await usageMarksSince("upload", "u1", ago(DAY))).count, 1);
    assert.equal((await usageMarksSince("chat", "u1", ago(DAY))).count, 1, "another kind's marks are untouched");
});

test("chatsStartedSince: the chats that exist plus the marks of the deleted ones, of this person, in the window", async (t) => {
    reset();
    chat(ME, ago(HOUR)); chat(ME, ago(2 * HOUR)); chat(ME, ago(2 * DAY)); chat(ME, ago(9 * DAY)); chat(OTHER, ago(HOUR));
    await recordUsageMarks([
        { kind: "chat", who: ME, at: ago(3 * HOUR), key: "gone-1" }, { kind: "chat", who: ME, at: ago(3 * DAY), key: "gone-2" },
        { kind: "chat", who: ME, at: ago(10 * DAY), key: "gone-3" }, { kind: "chat", who: OTHER, at: ago(HOUR), key: "gone-4" },
        { kind: "upload", who: ME, at: ago(HOUR), key: "a file" },
    ]);
    assert.equal(await fiveHours(), 3, "2 chats and 1 deleted chat in the last 5 hours");
    assert.equal(await week(), 5, "3 chats and 2 deleted chats in the last 7 days");
    assert.equal(await chatsStartedSince(OTHER, Date.now() - 5 * HOUR), 2);

    t.mock.method(console, "error", () => {});
    marksDown = true;
    assert.equal(await fiveHours(), 2, "marks that cannot be read: the chats that exist are the count");
    marksDown = false; chatsUnreadable = true;
    assert.equal(await fiveHours(), 1, "chats that cannot be read: never an error, never a block");
    marksDown = true;
    assert.equal(await fiveHours(), 0);
});

test("deleteSession: a deleted chat still counts, and its mark is written before its row goes", async () => {
    reset();
    const a = chat(ME, ago(HOUR)); chat(ME, ago(2 * HOUR)); const old = chat(ME, ago(40 * DAY));
    assert.equal(await fiveHours(), 2);
    assert.equal(await deleteSession(a.id), true);
    assert.equal(chats.some((c) => c.id === a.id), false, "the chat is gone");
    assert.equal(await fiveHours(), 2, "and still counts in the window");
    assert.equal(await week(), 2);
    assert.deepEqual(events, ["mark written", "row deleted"]);
    assert.deepEqual(marks.map((m) => [m.kind, m.who, m.key, m.at.toISOString()]), [["chat", ME, a.id, a.created_at]], "dated when the chat was started");

    // A chat from long ago can be in no window: it leaves no mark
    events = [];
    await deleteSession(old.id);
    assert.deepEqual(events, ["row deleted"]);
    assert.equal(marks.length, 1);
    // A chat that is not there (deleted twice): nothing to mark, nothing thrown
    await deleteSession(a.id);
    assert.equal(marks.length, 1);
    assert.equal(await deleteSession(""), null);
});

test("deleteSession: a mark that cannot be written never stops the delete; a row that cannot be deleted takes its mark back", async (t) => {
    reset();
    t.mock.method(console, "error", () => {});
    const a = chat(ME, ago(HOUR)); const b = chat(ME, ago(2 * HOUR));
    marksDown = true;
    assert.equal(await deleteSession(a.id), true, "the chat is deleted all the same");
    assert.equal(chats.length, 1);
    marksDown = false;
    assert.equal(await fiveHours(), 1, "(that one place is given back: nothing was there to count it)");

    events = [];
    deleteRefused = true;
    await assert.rejects(() => deleteSession(b.id), /refused the delete/);
    assert.deepEqual(events, ["mark written", "mark taken back"]);
    assert.equal(chats.length, 1, "the chat is still there");
    assert.equal(await fiveHours(), 1, "and is counted once, not twice");
    deleteRefused = false;
    await deleteSession(b.id);
    assert.equal(await fiveHours(), 1);
});

test("a shared chat that goes to the next person stays in its starter's count", async () => {
    reset();
    const shared = chat(ME, ago(HOUR));
    // (the chat controller: leaveSharedChat answered "transferred", the row as it was before is handed over)
    assert.deepEqual(await noteChatLeft({ ...shared }), [shared.id]);
    chats.find((c) => c.id === shared.id).user_email = OTHER;
    forgetSession(shared.id);
    assert.equal(await fiveHours(), 1, "the person who started it");
    assert.equal(await chatsStartedSince(OTHER, Date.now() - 5 * HOUR), 1, "the person who has it now (the row itself)");

    // The new owner deletes it: the starter's mark is not written again, moved or taken back
    await deleteSession(shared.id);
    assert.equal(marks.length, 1);
    assert.equal(marks[0].who, ME);
    assert.equal(await fiveHours(), 1);
    assert.equal(await chatsStartedSince(OTHER, Date.now() - 5 * HOUR), 0);

    // A row with nothing to go by leaves no mark and throws nothing
    assert.deepEqual(await noteChatLeft(null), []);
    assert.deepEqual(await noteChatLeft({ id: "x", user_email: ME }), []);

    // A delete that fails after the starter's mark was already there does not take that mark away
    const again = chat(ME, ago(HOUR));
    await noteChatLeft({ ...again });
    chats.find((c) => c.id === again.id).user_email = OTHER;
    forgetSession(again.id);
    deleteRefused = true;
    await assert.rejects(() => deleteSession(again.id));
    assert.equal(marks.some((m) => m.key === again.id && m.who === ME), true);
});
