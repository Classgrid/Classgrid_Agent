// The real size of a file attached in the chat, and the mark a deleted upload leaves (owner, 2026-12-04;
// controllers/ai-library.controller.js checkRealSizes and deleteFromLibrary). The chat's attach button uploads
// straight to storage, so "largest file you can upload" was only ever checked against the size the app stated, and
// the Library kept that stated size. Deleting an uploaded file gave back its place in "files you can upload".
// Checked here:
//   - the first time a message carries the file, storage is asked its real size: the same as stated = nothing
//     changes; another size = the Library row (and the old counter) get the real one; it is asked once only
//   - really bigger than the plan's largest upload: the object and the Library row are deleted and the message is
//     refused with the upload check's sentence (413, code "plan_limit"); the other files of the message are still
//     looked at; the file that was never allowed leaves no upload mark
//   - storage not answering: the message goes through and the file is asked about again next time
//   - only the sender's own chat-attach files are asked about (not a Library page upload, a file the AI made, another
//     person's file or an outside link); a link with a query on it is the same file
//   - no plan row (Classgrid staff): never refused, the size is still set right
//   - deleting an uploaded file writes its upload mark (dated when it was uploaded) before its record goes; a file
//     the AI made leaves none; a record that cannot be deleted takes the mark back
// The Library, the marks, R2 and the plan table are stand-ins in memory: nothing real is read, asked or deleted.
// Run: node --experimental-test-module-mocks --test tests/real-size-check.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const A = "aaaaaaaaaaaaaaaaaaaaaaaa", B = "bbbbbbbbbbbbbbbbbbbbbbbb";
const MB = 1024 * 1024, HOUR = 60 * 60 * 1000;
const BASE = "https://files.example";

// ── The plan table ──
const PLAN_ROWS = [{ key: "free", name: "Free", upload_max_mb: 30, uploads_per_window: 30, library_storage_mb: 600 }];
mock.module("../src/models/GlobalAiConfig.js", { defaultExport: { findOne: () => ({ select: () => ({ lean: async () => ({ plans_enabled: true }) }) }) } });
mock.module("../src/models/PlanConfig.js", {
    defaultExport: { find: () => ({ lean: async () => PLAN_ROWS }) },
    namedExports: { DEFAULT_PLANS: [], PLAN_KEYS: ["free"], ensurePlanRows: async () => {} },
});

// ── The Library's records ──
let rows = [];
let events = [];
let deleteFails = false;
const same = (a, b) => String(a ?? null) === String(b ?? null);
const matches = (row, filter = {}) => Object.entries(filter).every(([field, want]) => {
    const have = row[field];
    if (want instanceof RegExp) return want.test(String(have ?? ""));
    if (want && typeof want === "object" && !(want instanceof Date)) {
        if ("$in" in want) return want.$in.some((w) => same(have, w));
        if ("$gte" in want || "$lte" in want) return (!("$gte" in want) || have >= want.$gte) && (!("$lte" in want) || have <= want.$lte);
        return true;
    }
    return same(have, want);
});
const found = (value) => { const q = { select: () => q, lean: () => q, sort: () => q, limit: () => q, then: (ok, bad) => Promise.resolve().then(value).then(ok, bad) }; return q; };
mock.module("../src/models/AiLibraryFile.js", {
    defaultExport: {
        find: (filter) => found(() => rows.filter((r) => matches(r, filter)).map((r) => ({ ...r }))),
        findOne: (filter) => found(() => { const row = rows.find((r) => matches(r, filter)); return row ? { ...row } : null; }),
        deleteOne: async (filter) => {
            if (deleteFails) throw new Error("the database refused the delete");
            const n = rows.length; rows = rows.filter((r) => !matches(r, filter));
            if (rows.length < n) events.push("record deleted");
            return { deletedCount: n - rows.length };
        },
        updateOne: async (filter, update) => { const row = rows.find((r) => matches(r, filter)); if (row) Object.assign(row, update.$set); return { modifiedCount: row ? 1 : 0 }; },
        aggregate: async () => [],
    },
});
mock.module("../src/models/AiLibraryAlbum.js", { defaultExport: { updateMany: async () => ({}) } });
mock.module("../src/models/AiLibraryFolder.js", { defaultExport: {} });
const counter = []; // changes to the old per-user counter
mock.module("../src/models/UserStorageQuota.js", { defaultExport: { findOne: async () => null, updateOne: async (_filter, update) => { counter.push(update.$inc.used_bytes); return {}; } } });
mock.module("../src/services/share-page.service.js", { namedExports: { dropLibraryShares: async () => {} } });
const told = [];
mock.module("../src/services/socket.service.js", { namedExports: { getIO: () => ({ to: (room) => ({ emit: (name) => told.push([String(room), name]) }) }) } });
mock.module("../src/config/s3Client.js", { namedExports: { AI_FILES_BUCKET: "test-ai-files", deleteFromS3: async () => true } });

// ── R2: what is really stored, by key ──
let stored = new Map(); // key -> bytes
let asked = []; // every size asked
let storageDown = false;
let existsAsked = []; // every "is it there?" asked
const r2Deleted = [];
mock.module("../src/config/r2Client.js", {
    namedExports: {
        uploadBufferToR2: async () => "",
        deleteFromR2: async (key) => { r2Deleted.push(key); stored.delete(key); return true; },
        r2ObjectSize: async (key) => {
            asked.push(key);
            if (storageDown) throw new Error("storage did not answer");
            if (!stored.has(key)) throw new Error("NotFound");
            return stored.get(key);
        },
        r2ObjectExists: async (key) => {
            existsAsked.push(key);
            if (storageDown) return null;
            return stored.has(key);
        },
    },
});

// ── The marks: the real model file, its collection kept in memory ──
const { default: UsageMark } = await import("../src/models/UsageMark.js");
let marks = [];
UsageMark.bulkWrite = async (ops) => {
    const upsertedIds = {};
    ops.forEach((op, i) => {
        const { filter, update } = op.updateOne;
        if (marks.some((m) => m.kind === filter.kind && m.key === filter.key)) return;
        marks.push({ kind: filter.kind, key: filter.key, ...update.$setOnInsert });
        upsertedIds[i] = i;
        events.push("mark written");
    });
    return { upsertedIds };
};
UsageMark.find = (f) => found(() => marks.filter((m) => m.kind === f.kind && m.who === f.who && f.key.$in.includes(m.key)).map((m) => ({ ...m })));
UsageMark.deleteMany = async (f) => { const n = marks.length; marks = marks.filter((m) => !(m.kind === f.kind && f.key.$in.includes(m.key))); if (marks.length < n) events.push("mark taken back"); return {}; };

const { checkRealSizes, deleteFromLibrary, uploadNotSent, dropUploadsThatNeverArrived } = await import("../src/controllers/ai-library.controller.js");

const person = (more = {}) => ({ _id: A, role: "user", email: "someone@example.com", plan: { id: "free", status: "active" }, ...more });
const link = (key) => `${BASE}/${key}`;
/** A file attached in the chat: its Library row with the size the app stated, and what is really in storage */
function attached(name, statedBytes, realBytes, more = {}) {
    const key = `ai-chat-uploads/1764800000000-${name}`;
    const row = { _id: `row-${name}`, user_id: A, source: "uploaded", file_key: key, cdn_url: link(key), size_bytes: statedBytes, size_checked_at: null, created_at: new Date(Date.now() - HOUR), ...more };
    rows.push(row);
    if (realBytes !== null) stored.set(key, realBytes);
    return row;
}
const reset = () => { rows = []; events = []; marks = []; stored = new Map(); asked = []; existsAsked = []; storageDown = false; deleteFails = false; r2Deleted.length = 0; counter.length = 0; told.length = 0; };
const row = (name) => rows.find((r) => r._id === `row-${name}`);
const reply = () => ({ code: 0, body: null, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });

test("the stated size was the real one: nothing changes, and the file is asked about once only", async () => {
    reset();
    const a = attached("a.png", 2 * MB, 2 * MB);
    assert.deepEqual(await checkRealSizes(person(), [a.cdn_url]), { ok: true });
    assert.deepEqual(asked, [a.file_key]);
    assert.equal(row("a.png").size_bytes, 2 * MB);
    assert.ok(row("a.png").size_checked_at instanceof Date, "the row says its size was read");
    assert.deepEqual(counter, []);
    // Every later message that carries it: storage is not asked again
    await checkRealSizes(person(), [a.cdn_url]);
    await checkRealSizes(person(), [a.cdn_url]);
    assert.equal(asked.length, 1);
});

test("another size than the app stated, inside the plan: the Library keeps the real one", async () => {
    reset();
    const small = attached("stated-small.pdf", 1 * MB, 25 * MB);
    const big = attached("stated-big.pdf", 20 * MB, 3 * MB);
    assert.deepEqual(await checkRealSizes(person(), [small.cdn_url, big.cdn_url]), { ok: true });
    assert.equal(row("stated-small.pdf").size_bytes, 25 * MB);
    assert.equal(row("stated-big.pdf").size_bytes, 3 * MB);
    assert.deepEqual(counter, [24 * MB, -17 * MB], "the old per-user counter follows");
    assert.deepEqual(told, [[A, "ai_library_updated"]], "the Library page is told once");
    assert.equal(rows.every((r) => r.size_checked_at instanceof Date), true);
    assert.deepEqual(r2Deleted, []);
});

test("really bigger than the plan's largest upload: the object and its row go, the message is refused", async () => {
    reset();
    const lied = attached("movie.mp4", 5 * MB, 900 * MB);
    const fine = attached("notes.pdf", 1 * MB, 2 * MB);
    const check = await checkRealSizes(person(), [lied.cdn_url, fine.cdn_url]);
    assert.deepEqual(check, { ok: false, status: 413, error: "This file is bigger than the 30 MB per upload of your Free plan. Upgrade your plan, or pick a smaller file.", code: "plan_limit", reason: "file_size", plan: "free" });
    assert.deepEqual(r2Deleted, [lied.file_key], "the object is deleted from storage");
    assert.equal(row("movie.mp4"), undefined, "and its Library row");
    assert.equal(row("notes.pdf").size_bytes, 2 * MB, "the other file of the message is still set right");
    assert.deepEqual(marks, [], "a file that was never allowed leaves no upload mark");
    // The same message again without it goes through
    assert.deepEqual(await checkRealSizes(person(), [fine.cdn_url]), { ok: true });
    // Exactly the plan's largest is allowed
    const edge = attached("edge.bin", 1, 30 * MB);
    assert.deepEqual(await checkRealSizes(person(), [edge.cdn_url]), { ok: true });
    assert.equal(row("edge.bin").size_bytes, 30 * MB);
});

test("storage does not answer, or has no such object: the message goes through and it is asked again next time", async () => {
    reset();
    const a = attached("a.png", 2 * MB, 900 * MB);
    storageDown = true;
    assert.deepEqual(await checkRealSizes(person(), [a.cdn_url]), { ok: true });
    assert.equal(row("a.png").size_checked_at, null);
    assert.equal(row("a.png").size_bytes, 2 * MB);
    const missing = attached("never-put.png", 2 * MB, null);
    storageDown = false;
    asked = [];
    assert.deepEqual(await checkRealSizes(person(), [missing.cdn_url]), { ok: true });
    assert.equal(row("never-put.png").size_checked_at, null);
    // Storage is back: the file that was let through is found out
    assert.equal((await checkRealSizes(person(), [a.cdn_url])).ok, false);
    assert.deepEqual(asked, [missing.file_key, a.file_key]);
});

test("only the sender's own chat-attach files are asked about", async () => {
    reset();
    attached("theirs.png", 1 * MB, 900 * MB, { user_id: B });
    const page = { _id: "row-page", user_id: A, source: "uploaded", file_key: `ai-library/${A}/photo.png`, cdn_url: link(`ai-library/${A}/photo.png`), size_bytes: 1, size_checked_at: null };
    const made = { _id: "row-made", user_id: A, source: "generated", file_key: "ai-generated/1-report.pdf", cdn_url: link("ai-generated/1-report.pdf"), size_bytes: 1, size_checked_at: null };
    rows.push(page, made);
    const urls = [row("theirs.png").cdn_url, page.cdn_url, made.cdn_url, "https://example.com/ai-chat-uploads/elsewhere.png", "https://example.com/some.pdf",
        `${BASE}/ai-chat-uploads/${A}/0123-mastero.png`, "desktop-image:0123456789abcdef/photo.png (sent from the desktop app, not stored)", "not a link", null];
    assert.deepEqual(await checkRealSizes(person(), urls), { ok: true });
    assert.deepEqual(asked, [], "storage was asked about none of them");
    assert.equal(rows.length, 3);
    assert.deepEqual(await checkRealSizes(person(), []), { ok: true });
    assert.deepEqual(await checkRealSizes({ email: "nobody" }, [row("theirs.png").cdn_url]), { ok: true });
    // The file's link with a query or fragment on it is the same file
    const mine = attached("mine.png", 1 * MB, 4 * MB);
    assert.deepEqual(await checkRealSizes(person(), [`${mine.cdn_url}?v=2#top`, mine.cdn_url]), { ok: true });
    assert.deepEqual(asked, [mine.file_key], "asked once though it was named twice");
    assert.equal(row("mine.png").size_bytes, 4 * MB);
});

test("no plan row (Classgrid staff): never refused, the size is still set right", async () => {
    reset();
    const a = attached("huge.zip", 1 * MB, 900 * MB);
    assert.deepEqual(await checkRealSizes(person({ email: "nikhil@classgrid.in" }), [a.cdn_url]), { ok: true });
    assert.equal(row("huge.zip").size_bytes, 900 * MB);
    assert.deepEqual(r2Deleted, []);
});

test("deleting an uploaded file writes its upload mark before its record goes; an AI-made file leaves none", async (t) => {
    reset();
    const a = attached("a.png", 2 * MB, 2 * MB);
    let res = reply();
    await deleteFromLibrary({ user: person(), params: { id: a._id } }, res);
    assert.equal(res.body.success, true);
    assert.equal(row("a.png"), undefined);
    assert.deepEqual(events, ["mark written", "record deleted"]);
    assert.deepEqual(marks.map((m) => [m.kind, m.who, m.key, m.at.getTime()]), [["upload", A, a._id, a.created_at.getTime()]], "dated when it was uploaded, under the account's id");

    // A file the AI made, deleted from the Trash: it was never counted as an upload
    rows.push({ _id: "row-made", user_id: A, source: "generated", file_key: "ai-generated/1-report.pdf", deleted_at: new Date(), created_at: new Date() });
    res = reply();
    await deleteFromLibrary({ user: person(), params: { id: "row-made" } }, res);
    assert.equal(res.body.success, true);
    assert.equal(marks.length, 1);
    // An upload from before any window that counts leaves none either
    const old = attached("old.png", 1, 1, { created_at: new Date(Date.now() - 40 * 24 * HOUR) });
    await deleteFromLibrary({ user: person(), params: { id: old._id } }, reply());
    assert.equal(marks.length, 1);

    // A record that cannot be deleted: the mark is taken back, so the file is not counted twice
    t.mock.method(console, "error", () => {});
    const b = attached("b.png", 2 * MB, 2 * MB);
    events = [];
    deleteFails = true;
    res = reply();
    await deleteFromLibrary({ user: person(), params: { id: b._id } }, res);
    assert.equal(res.code, 500);
    assert.deepEqual(events, ["mark written", "mark taken back"]);
    assert.equal(marks.some((m) => m.key === b._id), false);
    assert.ok(row("b.png"), "the file is still in the Library");
});

// (owner, 2026-12-08: a file whose sending broke on the way still used one of the plan's uploads)
test("the app says an upload did not go through: a file that never reached storage loses its row uncounted", async () => {
    reset();
    const lost = attached("lost.jpg", 2 * MB, null, { created_at: new Date() });
    let res = reply();
    await uploadNotSent({ user: person(), body: { url: lost.cdn_url } }, res);
    assert.deepEqual([res.code, res.body], [200, { ok: true, counted: false }]);
    assert.equal(row("lost.jpg"), undefined, "its Library row is gone");
    assert.deepEqual(marks.map((m) => [m.kind, m.key]), [["upload_gone", lost.file_key]], "no upload mark: it is not counted");
    assert.deepEqual(told, [[A, "ai_library_updated"]]);
    // Said again, or for a file that is not theirs or not an attached file: nothing happens
    res = reply();
    await uploadNotSent({ user: person(), body: { url: lost.cdn_url } }, res);
    assert.deepEqual(res.body, { ok: true, counted: false });
    attached("theirs.jpg", MB, null, { user_id: B });
    res = reply();
    await uploadNotSent({ user: person(), body: { url: row("theirs.jpg").cdn_url } }, res);
    assert.equal(row("theirs.jpg") !== undefined, true, "somebody else's row is never touched");
    res = reply();
    await uploadNotSent({ user: person(), body: { url: link(`ai-library/${A}/photo.png`) } }, res);
    assert.equal(res.code, 400);
    res = reply();
    await uploadNotSent({ user: person(), body: {} }, res);
    assert.equal(res.code, 400);
});

test("said not sent, but storage has the file: it stays and counts; storage not answering changes nothing", async () => {
    reset();
    const there = attached("there.jpg", 2 * MB, 2 * MB, { created_at: new Date() });
    let res = reply();
    await uploadNotSent({ user: person(), body: { fileKey: there.file_key } }, res);
    assert.deepEqual(res.body, { ok: true, counted: true });
    assert.ok(row("there.jpg").arrived_at instanceof Date, "the row says storage has it");
    assert.deepEqual(marks, []);
    const unknown = attached("unknown.jpg", MB, null, { created_at: new Date() });
    storageDown = true;
    res = reply();
    await uploadNotSent({ user: person(), body: { url: unknown.cdn_url } }, res);
    assert.deepEqual(res.body, { ok: true, counted: true });
    assert.equal(row("unknown.jpg") !== undefined, true, "a file is never taken away on a guess");
    assert.deepEqual(r2Deleted, []);
});

test("an app that never said so: the files that can no longer be on their way are asked about, the rest are left", async () => {
    reset();
    const since = new Date(Date.now() - 4 * HOUR);
    const ghost = attached("ghost.jpg", MB, null, { created_at: new Date(Date.now() - 2 * HOUR) });
    const real = attached("real.jpg", MB, MB, { created_at: new Date(Date.now() - 2 * HOUR) });
    attached("going.mp4", MB, null, { created_at: new Date(Date.now() - 10 * 60 * 1000) }); // may still be on its way
    attached("before-the-window.jpg", MB, null, { created_at: new Date(Date.now() - 6 * HOUR) });
    attached("sent-in-a-message.jpg", MB, MB, { created_at: new Date(Date.now() - 2 * HOUR), size_checked_at: new Date() });
    attached("theirs.jpg", MB, null, { user_id: B, created_at: new Date(Date.now() - 2 * HOUR) });
    assert.equal(await dropUploadsThatNeverArrived(A, since), 1);
    assert.deepEqual([...existsAsked].sort(), [ghost.file_key, real.file_key].sort(), "only the unsettled ones of this window that are due");
    assert.equal(row("ghost.jpg"), undefined);
    assert.ok(row("real.jpg").arrived_at instanceof Date);
    assert.equal(["going.mp4", "before-the-window.jpg", "sent-in-a-message.jpg", "theirs.jpg"].every((name) => row(name) !== undefined), true, "the others are left alone");
    // The next time: the one that arrived is not asked about again
    existsAsked = [];
    assert.equal(await dropUploadsThatNeverArrived(A, since), 0);
    assert.deepEqual(existsAsked, []);
    // Storage down: nothing is taken away
    attached("ghost-2.jpg", MB, null, { created_at: new Date(Date.now() - 2 * HOUR) });
    storageDown = true;
    assert.equal(await dropUploadsThatNeverArrived(A, since), 0);
    assert.equal(row("ghost-2.jpg") !== undefined, true);
    assert.equal(await dropUploadsThatNeverArrived(null, since), 0);
});

test("said not sent and then sent after all: the first message that carries the file counts it as the upload it was", async () => {
    reset();
    const late = attached("late.jpg", MB, null, { created_at: new Date(Date.now() - HOUR) });
    await uploadNotSent({ user: person(), body: { url: late.cdn_url } }, reply());
    assert.deepEqual(marks.map((m) => m.kind), ["upload_gone"]);
    // A message carries it while storage still has nothing: nothing is counted
    assert.deepEqual(await checkRealSizes(person(), [late.cdn_url]), { ok: true });
    assert.deepEqual(marks.map((m) => m.kind), ["upload_gone"]);
    // The link was used after all
    stored.set(late.file_key, MB);
    assert.deepEqual(await checkRealSizes(person(), [late.cdn_url]), { ok: true });
    assert.deepEqual(marks.map((m) => [m.kind, m.who, m.key, m.at.getTime()]), [["upload", A, `late:${late.file_key}`, late.created_at.getTime()]], "counted, dated when it was asked for");
    // Once only
    await checkRealSizes(person(), [late.cdn_url]);
    assert.equal(marks.length, 1);
});
