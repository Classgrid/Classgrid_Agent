// The plan's upload limits where they did not hold (owner, 2026-12-04; services/plan-limits.service.js). Checked here:
//   - messageFiles: every file a message carries is counted, from body.attachments and body.fileUrls together, the
//     same file once (only attachments were counted, so files named in fileUrls were never limited)
//   - "files you can upload" in the plan's window (checkUploadAllowed): the Library's uploaded files plus the upload
//     marks: a file deleted since still counts, and so does a file that never gets a Library row (a picture sent
//     inside the chat request, a file sent on WhatsApp: countUploads). Files made by the AI, other people's files and
//     anything older than the window do not count. The refusal's sentence is the one uploads have always shown, with
//     the time the window ends
//   - the window stays where it began (owner, 2026-12-08): it starts with the first upload, and when it ends every
//     upload in it comes back together (it was the last 5 hours from now: one place back at a time, for hours)
//   - several pictures in one message (files: n): all of them must fit; with some room left the sentence says how many
//   - a file that is not put in the Library (inLibrary: false) is not refused for a full Library; one that is, is
//   - uploadsLeft: the room left in the window, null when nothing limits the person
//   - no plan row (plans off, Classgrid staff), and counts that cannot be read: never refused
//   - realSizeDecision: what follows once storage says a file's real size
// The plan table, the Library and the marks are stand-ins in memory: nothing real is read or written.
// Run: node --experimental-test-module-mocks --test tests/upload-limits.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const MB = 1024 * 1024, HOUR = 60 * 60 * 1000, MIN = 60 * 1000;
const ago = (ms) => new Date(Date.now() - ms);

const PLAN_ROWS = [
    { key: "free", name: "Free", uploads_per_window: 3, upload_max_mb: 30, library_storage_mb: 600, window_reset_value: 5, window_reset_unit: "hour" },
    { key: "pro", name: "Pro", uploads_per_window: 1, upload_max_mb: 150, library_storage_mb: -1, window_reset_value: 1, window_reset_unit: "hour" },
    { key: "max", name: "Max", uploads_per_window: -1, upload_max_mb: -1, library_storage_mb: -1, window_reset_value: 5, window_reset_unit: "hour" },
    { key: "enterprise", name: "Enterprise", uploads_per_window: 0, upload_max_mb: 10, library_storage_mb: 600, window_reset_value: 5, window_reset_unit: "hour" },
];
let plansOn = true;
mock.module("../src/models/GlobalAiConfig.js", { defaultExport: { findOne: () => ({ select: () => ({ lean: async () => ({ plans_enabled: plansOn }) }) }) } });
mock.module("../src/models/PlanConfig.js", {
    defaultExport: { find: () => ({ lean: async () => PLAN_ROWS }) },
    namedExports: { DEFAULT_PLANS: [], PLAN_KEYS: ["free", "pro", "max", "enterprise"], ensurePlanRows: async () => {} },
});

// ── The Library's files ──
const A = "aaaaaaaaaaaaaaaaaaaaaaaa", B = "bbbbbbbbbbbbbbbbbbbbbbbb";
let files = []; // { _id, user_id, source, created_at, size_bytes }
let libraryDown = false;
const inWindow = (f, filter) => String(f.user_id) === String(filter.user_id) && (!filter.source || f.source === filter.source) && (!filter.created_at || f.created_at >= filter.created_at.$gte);
mock.module("../src/models/AiLibraryFile.js", {
    defaultExport: {
        find: (filter) => {
            const list = () => files.filter((f) => inWindow(f, filter)).sort((a, b) => a.created_at - b.created_at);
            let most = Infinity;
            // (a query that can be waited for, with .catch like the real one)
            const run = () => Promise.resolve().then(() => { if (libraryDown) throw new Error("database down"); return list().slice(0, most); });
            const q = { sort: () => q, limit: (n) => { most = n; return q; }, select: () => q, lean: () => q, then: (ok, bad) => run().then(ok, bad), catch: (bad) => run().catch(bad) };
            return q;
        },
        countDocuments: async (filter) => { if (libraryDown) throw new Error("database down"); return files.filter((f) => inWindow(f, filter)).length; },
        aggregate: async (stages) => {
            if (libraryDown) throw new Error("database down");
            const mine = files.filter((f) => String(f.user_id) === String(stages[0].$match.user_id));
            return mine.length ? [{ _id: null, bytes: mine.reduce((n, f) => n + (f.size_bytes || 0), 0) }] : [];
        },
    },
});

// ── The marks: the real model file, its collection kept in memory ──
const { default: UsageMark } = await import("../src/models/UsageMark.js");
let marks = [];
let marksDown = false;
const fits = (m, f) => m.kind === f.kind && m.who === f.who && m.at.getTime() >= f.at.$gte.getTime();
UsageMark.bulkWrite = async (ops) => {
    if (marksDown) throw new Error("mongo is down");
    const upsertedIds = {};
    ops.forEach((op, i) => {
        const { filter, update } = op.updateOne;
        if (marks.some((m) => m.kind === filter.kind && m.key === filter.key)) return;
        marks.push({ kind: filter.kind, key: filter.key, ...update.$setOnInsert });
        upsertedIds[i] = i;
    });
    return { upsertedIds };
};
UsageMark.countDocuments = async (f) => { if (marksDown) throw new Error("mongo is down"); return marks.filter((m) => fits(m, f)).length; };
// (where each person's running upload window began: the "upload_window" marks, kept apart from the upload marks)
let windows = new Map();
UsageMark.findOne = (f) => {
    const found = () => (f.kind === "upload_window" ? windows.get(f.key) || null : marks.filter((m) => fits(m, f)).sort((a, b) => a.at - b.at)[0] || null);
    const q = { sort: () => q, select: () => q, lean: () => q, then: (ok, bad) => Promise.resolve().then(() => { if (marksDown) throw new Error("mongo is down"); return found(); }).then(ok, bad) };
    return q;
};
UsageMark.updateOne = async (f, update) => {
    if (marksDown) throw new Error("mongo is down");
    assert.equal(f.kind, "upload_window", "only the window's start is written this way");
    windows.set(f.key, { kind: f.kind, key: f.key, ...update.$set });
    return { acknowledged: true };
};

// The Library's own check for attached files that never reached storage (controllers/ai-library.controller.js): here
// it takes away the files named in neverArrived, and keeps who it was asked about and since when
let neverArrived = [];
let dropAsked = [];
mock.module("../src/controllers/ai-library.controller.js", {
    namedExports: {
        dropUploadsThatNeverArrived: async (userId, since) => {
            dropAsked.push([String(userId), new Date(since).getTime()]);
            const n = files.length;
            files = files.filter((f) => !neverArrived.includes(f._id));
            return n - files.length;
        },
    },
});

const { messageFiles, filesPerMessage, checkUploadAllowed, uploadsLeft, countUploads, resetUploadWindow, realSizeDecision, forgetPlans } = await import("../src/services/plan-limits.service.js");

const person = (plan = "free", more = {}) => ({ _id: A, role: "user", email: "someone@example.com", plan: { id: plan, status: "active" }, ...more });
let nextId = 1;
const upload = (at, more = {}) => { const f = { _id: `file-${nextId++}`, user_id: A, source: "uploaded", created_at: new Date(at), size_bytes: MB, ...more }; files.push(f); return f; };
const mark = (at, key = `gone-${nextId++}`, who = A) => marks.push({ kind: "upload", who, at: new Date(at), key });
const reset = () => { files = []; marks = []; windows = new Map(); neverArrived = []; dropAsked = []; libraryDown = false; marksDown = false; plansOn = true; forgetPlans(); };
/** Where this person's running window began, as the service kept it (ms), or null */
const windowStart = (who = A) => windows.get(`upload-window:${who}`)?.at?.getTime() ?? null;
// (reason: which limit refused: the file's size, the window's count, or the Library's room)
const reasonOf = (error) => (/bigger than/.test(error) ? "file_size" : /Library is full/.test(error) ? "library_full" : "upload_window");
const refusal = (error, plan = "free") => ({ ok: false, status: 413, error, code: "plan_limit", reason: reasonOf(error), plan });

test("a desktop picture inside the request: one file of the message, and its real size for the upload check", async () => {
    const { takeInlineImages, inlineImageBytes } = await import("../src/utils/inline-images.js");
    const bytes = Buffer.alloc(3001, 7);
    const dataUrl = `data:image/png;base64,${bytes.toString("base64")}`;
    const kept = "https://files.example/ai-chat-uploads/1-a.png";
    const body = { attachments: [{ url: dataUrl, name: "photo.png" }, { url: kept, name: "a.png" }], fileUrls: [kept] };
    const pictures = takeInlineImages(body, { allowed: true });
    assert.equal(pictures.length, 1);
    assert.equal(inlineImageBytes(pictures[0]), 3001);
    assert.equal(inlineImageBytes({}), 0);
    assert.equal(inlineImageBytes(null), 0);
    // (its placeholder is now in both lists: still two files in all)
    assert.equal(messageFiles(body).count, 2);
    // From the website the picture is not taken at all: it is not a file of the message, and nothing is counted
    const web = { attachments: [{ url: dataUrl, name: "photo.png" }], fileUrls: [dataUrl] };
    assert.deepEqual(takeInlineImages(web, { allowed: false }), []);
    assert.equal(messageFiles(web).count, 0);
});

test("messageFiles: attachments and fileUrls are counted together, the same file once", () => {
    const a = "https://files.example/ai-chat-uploads/1-a.png", b = "https://files.example/ai-chat-uploads/2-b.pdf", c = "https://files.example/ai-chat-uploads/3-c.png";
    // The website: each file in both lists
    assert.deepEqual(messageFiles({ attachments: [{ url: a, name: "a.png" }, { url: b, name: "b.pdf" }], fileUrls: [a, b] }), { count: 2, urls: [a, b] });
    // Files named only in fileUrls (they were not counted at all)
    assert.equal(messageFiles({ fileUrls: [a, b, c] }).count, 3);
    assert.equal(messageFiles({ attachments: [], fileUrls: [a, b, c] }).count, 3);
    // Some in one list, some in the other, one in both
    assert.deepEqual(messageFiles({ attachments: [{ url: a }, { url: b }], fileUrls: [b, c] }), { count: 3, urls: [a, b, c] });
    // The same link twice in one list, or with spaces around it, is one file
    assert.equal(messageFiles({ attachments: [{ url: a }, { url: ` ${a} ` }], fileUrls: [a, a] }).count, 1);
    // A desktop picture: its placeholder is in both lists after utils/inline-images.js took the picture out
    const placeholder = "desktop-image:0123456789abcdef/photo.png (sent from the desktop app, not stored)";
    assert.equal(messageFiles({ attachments: [{ url: placeholder, name: "photo.png" }], fileUrls: [placeholder] }).count, 1);
    // An attachment with no link is still a file; what is not a file is not counted
    assert.deepEqual(messageFiles({ attachments: [{ name: "no link" }, { url: "" }, null, { url: a }], fileUrls: [null, 7, "", "  ", a] }), { count: 3, urls: [a] });
    assert.deepEqual(messageFiles({}), { count: 0, urls: [] });
    assert.deepEqual(messageFiles(null), { count: 0, urls: [] });
    assert.deepEqual(messageFiles({ attachments: "x", fileUrls: {} }), { count: 0, urls: [] });
});

// (owner, 2026-12-07: a typed 6 stood in when the plan's number could not be found; now no number does)
test("files in one message: the plan's own number, and no number when the plan has none", async () => {
    reset();
    assert.equal(await filesPerMessage(person()), null, "a plan row with no number of its own: no number, never a typed one");
    const rows = PLAN_ROWS.map((p) => ({ ...p }));
    try {
        Object.assign(PLAN_ROWS[0], { files_per_message: 6 });
        Object.assign(PLAN_ROWS[1], { files_per_message: 12 });
        forgetPlans();
        assert.equal(await filesPerMessage(person()), 6);
        assert.equal(await filesPerMessage(person("pro")), 12);
        assert.equal(await filesPerMessage(person("max")), null, "Max has no number here: none is made up for it");
        // No plan row (plans off, Classgrid staff): the most any plan allows
        assert.equal(await filesPerMessage(person("free", { email: "someone@classgrid.in" })), 12);
        plansOn = false; forgetPlans();
        assert.equal(await filesPerMessage(person()), 12);
    } finally {
        PLAN_ROWS.forEach((p, i) => { for (const k of Object.keys(p)) delete p[k]; Object.assign(p, rows[i]); });
        reset();
    }
    // (no plan row and no plan with a number at all: no number)
    plansOn = false; forgetPlans();
    assert.equal(await filesPerMessage(person()), null);
    reset();
});

test("the window counts the Library's uploaded files", async () => {
    reset();
    upload(ago(HOUR)); upload(ago(2 * HOUR));
    upload(ago(6 * HOUR)); // older than the window
    upload(ago(HOUR), { source: "generated" }); // made by the AI
    upload(ago(HOUR), { user_id: B }); // somebody else's
    assert.deepEqual(await checkUploadAllowed(person(), MB), { ok: true }, "2 of 3 used");
    assert.equal(await uploadsLeft(person()), 1);
    upload(ago(10 * MIN));
    assert.deepEqual(await checkUploadAllowed(person(), MB), refusal("You can upload 3 files every 5 hours on your Free plan. You can upload again in 3 h 0 min, or upgrade your plan for more."));
    assert.equal(await uploadsLeft(person()), 0);
});

// (owner, 2026-12-08: on Max, at 500 files, "You can upload again in 5 min" stayed for hours: the window was "the last
// 5 hours from now", so one place came free each time the single oldest upload left it)
test("the window stays where it began: every upload in it comes back together when it ends", async () => {
    reset();
    // A person who uploaded before the window's start was kept: it begins with their earliest upload of the last 5 hours
    const first = upload(ago(4 * HOUR + 55 * MIN)); upload(ago(4 * HOUR + 50 * MIN)); upload(ago(10 * MIN));
    assert.deepEqual(await checkUploadAllowed(person(), MB), refusal("You can upload 3 files every 5 hours on your Free plan. You can upload again in 5 min, or upgrade your plan for more."));
    assert.equal(windowStart(), first.created_at.getTime(), "the start is kept");
    // The window has ended (it began 5 hours and a minute ago). Two of its three uploads are less than 5 hours old:
    // counted back from now they would still hold two places. All three are back.
    windows.get(`upload-window:${A}`).at = ago(5 * HOUR + MIN);
    assert.equal(await uploadsLeft(person()), 3, "all three places, not one");
    assert.deepEqual(await checkUploadAllowed(person(), MB, { files: 3, inLibrary: false }), { ok: true });
    // The next window begins with the first upload made after that, and counts only from there
    const next = upload(ago(MIN));
    assert.equal(await uploadsLeft(person()), 2);
    assert.equal(windowStart(), next.created_at.getTime());
    upload(new Date()); upload(new Date());
    assert.deepEqual(await checkUploadAllowed(person(), MB), refusal("You can upload 3 files every 5 hours on your Free plan. You can upload again in 4 h 59 min, or upgrade your plan for more."));
    // While a window runs its start does not move: an upload deleted and marked, or a later check, changes nothing
    assert.equal(windowStart(), next.created_at.getTime());
    // Another person's window is their own
    upload(ago(HOUR), { user_id: B });
    assert.equal(await uploadsLeft(person("free", { _id: B })), 2);
    assert.equal(windowStart(B) !== windowStart(A), true);
});

// (owner, 2026-12-08: at the upload limit on Max, Reset Limit gave the AI usage back and the uploads stayed used up)
test("Reset Limit gives the uploads back: a fresh window begins, and what was uploaded before is not counted", async () => {
    reset();
    upload(ago(3 * HOUR)); upload(ago(2 * HOUR)); mark(ago(HOUR));
    assert.equal(await uploadsLeft(person()), 0, "used up");
    assert.equal(await resetUploadWindow(A), true);
    assert.equal(await uploadsLeft(person()), 3, "all of them are back");
    assert.deepEqual(await checkUploadAllowed(person(), MB, { files: 3, inLibrary: false }), { ok: true });
    assert.equal(files.length, 2, "no file is deleted");
    // What is uploaded after the reset counts as always
    upload(new Date());
    assert.equal(await uploadsLeft(person()), 2);
    // A person with no kept window yet (they uploaded before the window's start was kept) gets theirs back too
    reset();
    upload(ago(HOUR)); upload(ago(HOUR)); upload(ago(HOUR));
    assert.equal(await resetUploadWindow(A), true);
    assert.equal(await uploadsLeft(person()), 3);
    // Only that person's
    upload(ago(HOUR), { user_id: B }); upload(ago(HOUR), { user_id: B }); upload(ago(HOUR), { user_id: B });
    assert.equal(await uploadsLeft(person("free", { _id: B })), 0);
    assert.equal(await resetUploadWindow(null), false);
});

// (owner, 2026-12-08: a file whose sending broke on the way still used one of the plan's uploads)
test("before the window refuses, the attached files that never reached storage are taken away and it is counted again", async () => {
    reset();
    const first = upload(ago(3 * HOUR)); const lost = upload(ago(2 * HOUR));
    // With room left nothing is asked
    assert.deepEqual(await checkUploadAllowed(person(), MB), { ok: true });
    assert.deepEqual(dropAsked, []);
    upload(ago(2 * HOUR));
    // Used up, and every file really arrived: refused as before
    assert.equal((await checkUploadAllowed(person(), MB)).ok, false);
    assert.deepEqual(dropAsked, [[A, first.created_at.getTime()]], "asked about this person's window");
    // Used up, and one of the three never arrived: it is not an upload, so there is room for one
    neverArrived = [lost._id];
    assert.deepEqual(await checkUploadAllowed(person(), MB), { ok: true });
    assert.equal(await uploadsLeft(person()), 1);
    // ...but not for two
    assert.deepEqual(await checkUploadAllowed(person(), MB, { files: 2, inLibrary: false }), refusal("You can upload 3 files every 5 hours on your Free plan, and 1 more right now. Send fewer files, or upgrade your plan for more."));
});

test("a deleted file still counts: the mark it left is in the count, and in the time the sentence gives", async () => {
    reset();
    const first = upload(ago(4 * HOUR)); upload(ago(2 * HOUR)); upload(ago(HOUR));
    assert.equal((await checkUploadAllowed(person(), MB)).ok, false);
    // The first one is deleted (ai-library.controller.js writes its mark, dated when it was uploaded)
    files = files.filter((f) => f._id !== first._id);
    mark(first.created_at, first._id);
    assert.deepEqual(await checkUploadAllowed(person(), MB), refusal("You can upload 3 files every 5 hours on your Free plan. You can upload again in 1 h 0 min, or upgrade your plan for more."), "its place is not given back");
    assert.equal(await uploadsLeft(person()), 0);
    // Every file deleted: still at the limit
    marks = []; for (const f of files) mark(f.created_at, f._id); mark(first.created_at, first._id);
    files = [];
    assert.equal((await checkUploadAllowed(person(), MB)).ok, false);
    // Marks of another person, of another kind or from before the window do not count
    marks = [];
    mark(ago(HOUR), "theirs", B); mark(ago(6 * HOUR), "old");
    marks.push({ kind: "chat", who: A, at: ago(HOUR), key: "a chat" });
    assert.deepEqual(await checkUploadAllowed(person(), MB), { ok: true });
    assert.equal(await uploadsLeft(person()), 3);
});

test("a file with no Library row is counted once it is written down (a picture in the chat request, a WhatsApp file)", async () => {
    reset();
    upload(ago(HOUR));
    await countUploads(A, ["inline:1", "inline:2"]);
    assert.equal(marks.length, 2);
    assert.equal(marks.every((m) => m.kind === "upload" && m.who === A && Date.now() - m.at.getTime() < MIN), true, "dated now, under the account's id");
    assert.equal(await uploadsLeft(person()), 0);
    assert.equal((await checkUploadAllowed(person(), MB, { inLibrary: false })).ok, false);
    // The same file written down again (a WhatsApp file saved a second time) is counted once
    reset();
    await countUploads(A, ["whatsapp:7001"]);
    await countUploads(A, ["whatsapp:7001"]);
    assert.equal(await uploadsLeft(person()), 2);
    // Nobody to count for, or nothing to count: nothing written, nothing thrown
    await countUploads(null, ["x"]);
    await countUploads(A, []);
    assert.equal(marks.length, 1);
});

test("several pictures in one message must all fit; with some room left the sentence says how many", async () => {
    reset();
    upload(ago(HOUR));
    assert.deepEqual(await checkUploadAllowed(person(), MB, { files: 2, inLibrary: false }), { ok: true }, "1 used, 2 more fit");
    assert.deepEqual(await checkUploadAllowed(person(), MB, { files: 3, inLibrary: false }),
        refusal("You can upload 3 files every 5 hours on your Free plan, and 2 more right now. Send fewer files, or upgrade your plan for more."));
    await countUploads(A, ["inline:1", "inline:2"]);
    assert.deepEqual(await checkUploadAllowed(person(), MB, { files: 2, inLibrary: false }),
        refusal("You can upload 3 files every 5 hours on your Free plan. You can upload again in 4 h 0 min, or upgrade your plan for more."));
    // A plan of one file an hour, and a plan with no uploads at all
    reset();
    assert.deepEqual(await checkUploadAllowed(person("pro"), MB), { ok: true });
    upload(ago(30 * MIN));
    assert.deepEqual(await checkUploadAllowed(person("pro"), MB), refusal("You can upload 1 file every 1 hour on your Pro plan. You can upload again in 30 min, or upgrade your plan for more.", "pro"));
    assert.deepEqual(await checkUploadAllowed(person("enterprise"), MB), refusal("Uploading files is not part of your Enterprise plan. Upgrade your plan to upload files.", "enterprise"));
    assert.equal(await uploadsLeft(person("enterprise")), 0);
});

test("the largest file is asked first; the Library's storage only for a file that goes into the Library", async () => {
    reset();
    const tooBig = refusal("This file is bigger than the 30 MB per upload of your Free plan. Upgrade your plan, or pick a smaller file.");
    assert.deepEqual(await checkUploadAllowed(person(), 31 * MB), tooBig);
    assert.deepEqual(await checkUploadAllowed(person(), 31 * MB, { inLibrary: false }), tooBig, "a WhatsApp file or a picture in the request too");
    assert.deepEqual(await checkUploadAllowed(person(), 30 * MB), { ok: true }, "exactly the largest is allowed");
    // A full Library (590 of 600 MB, uploaded long ago)
    upload(ago(30 * 24 * HOUR), { size_bytes: 590 * MB });
    assert.deepEqual(await checkUploadAllowed(person(), 20 * MB), refusal("Your Library is full: 590 MB of 600 MB on your Free plan. Delete files in the Library, or upgrade your plan for more space."));
    assert.deepEqual(await checkUploadAllowed(person(), 20 * MB, { inLibrary: false }), { ok: true }, "it takes no room there");
});

test("never refused: no plan row, a plan with no limits, and counts that cannot be read", async (t) => {
    reset();
    for (let i = 0; i < 9; i++) upload(ago(HOUR), { size_bytes: 500 * MB });
    assert.deepEqual(await checkUploadAllowed(person("max"), 900 * MB), { ok: true });
    assert.equal(await uploadsLeft(person("max")), null);
    assert.deepEqual(await checkUploadAllowed(person("free", { role: "super_admin" }), 900 * MB), { ok: true });
    assert.equal(await uploadsLeft(person("free", { email: "nikhil@classgrid.in" })), null);
    plansOn = false; forgetPlans();
    assert.deepEqual(await checkUploadAllowed(person(), 900 * MB), { ok: true });
    assert.equal(await uploadsLeft(person()), null);
    plansOn = true; forgetPlans();

    t.mock.method(console, "error", () => {});
    reset();
    upload(ago(HOUR)); upload(ago(HOUR)); mark(ago(HOUR));
    assert.equal((await checkUploadAllowed(person(), MB)).ok, false, "(3 counted: 2 files and 1 mark)");
    marksDown = true;
    assert.deepEqual(await checkUploadAllowed(person(), MB), { ok: true }, "marks that cannot be read: the Library's files are the count");
    await countUploads(A, ["inline:9"]); // (and a mark that cannot be written is not thrown)
    libraryDown = true;
    assert.deepEqual(await checkUploadAllowed(person(), MB), { ok: true });
    assert.equal(await uploadsLeft(person()), 3);
});

test("realSizeDecision: what follows once storage says how big an attached file really is", () => {
    const free = PLAN_ROWS[0], max = PLAN_ROWS[2];
    // Storage did not answer: nothing changes (and it is asked again next time)
    for (const real of [null, undefined, NaN, -1, "nothing"]) assert.deepEqual(realSizeDecision(free, 5 * MB, real), { action: "unknown" });
    // The stated size was the real one
    assert.deepEqual(realSizeDecision(free, 5 * MB, 5 * MB), { action: "keep" });
    // Another size, inside the plan: the Library row gets the real one (bigger or smaller)
    assert.deepEqual(realSizeDecision(free, 1 * MB, 29 * MB), { action: "resize", size: 29 * MB });
    assert.deepEqual(realSizeDecision(free, 29 * MB, 1024), { action: "resize", size: 1024 });
    assert.deepEqual(realSizeDecision(free, 0, 0), { action: "keep" });
    assert.deepEqual(realSizeDecision(free, undefined, 7), { action: "resize", size: 7 });
    assert.deepEqual(realSizeDecision(free, 30 * MB, 30 * MB), { action: "keep" }, "exactly the plan's largest is allowed");
    // Really bigger than the plan's largest upload, whatever the app stated: refused in the upload check's words
    const tooBig = { action: "refuse", error: "This file is bigger than the 30 MB per upload of your Free plan. Upgrade your plan, or pick a smaller file." };
    assert.deepEqual(realSizeDecision(free, 1 * MB, 30 * MB + 1), tooBig);
    assert.deepEqual(realSizeDecision(free, 4000 * MB, 4000 * MB), tooBig);
    // No largest file: a plan with -1, or no plan row (plans off, Classgrid staff). The size is still set right
    assert.deepEqual(realSizeDecision(max, 1 * MB, 4000 * MB), { action: "resize", size: 4000 * MB });
    assert.deepEqual(realSizeDecision(null, 1 * MB, 4000 * MB), { action: "resize", size: 4000 * MB });
    assert.deepEqual(realSizeDecision(null, 9, 9), { action: "keep" });
});
