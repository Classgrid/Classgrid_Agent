// A published page's HTML is kept in file storage, not in the database (owner, 2026-12-07: "if one person makes 50
// then the full database is full", "take all to R2"). Checked on real SharePage documents; the database calls and
// file storage are stand-ins in memory, so nothing is saved anywhere.
//   1. a new page: its HTML goes to storage, the record keeps the key and the size, never the HTML
//   2. a new version: a new object in storage, the record points to it, the HTML of the version before is deleted;
//      a page from before (HTML in its record) loses it from the record with its next version
//   3. storage does not answer, or the record can't be saved: nothing is published and nothing is left behind
//   4. read_page reads the HTML from storage (and from the record of a page not moved yet), in parts when long
//   5. the routes: opening a page sends its HTML and never the key; deleting a page deletes its HTML from storage;
//      a copy has its own HTML in storage
// Run: node --experimental-test-module-mocks --test tests/page-html-storage.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const OWNER = { _id: "aaaaaaaaaaaaaaaaaaaaaaaa", name: "Nikhil", email: "nikhil@x.in" };
const ASHA = { _id: "bbbbbbbbbbbbbbbbbbbbbbbb", name: "Asha", email: "asha@x.in" };
const query = (rows) => {
    const q = { select: () => q, lean: () => q, catch: (bad) => Promise.resolve(rows).catch(bad), then: (ok, bad) => Promise.resolve(rows).then(ok, bad) };
    return q;
};
mock.module("../src/models/User.js", {
    defaultExport: { find: () => query([]), findOne: () => query(null), findById: (id) => query([OWNER, ASHA].find((u) => u._id === String(id)) || null) },
});
const realEmails = await import("../src/services/live-doc-emails.js");
mock.module("../src/services/live-doc-emails.js", { namedExports: { ...realEmails, sendDocEmail: async () => {} } });
mock.module("../src/config/redis.js", { defaultExport: { set: async () => "OK", hdel: async () => 1, multi: () => { throw new Error("no redis here"); } } });
let signedIn = null;
mock.module("../src/middleware/auth.middleware.js", { namedExports: { isAuthenticated: (req, res, next) => { req.user = signedIn; next(); } } });
const { textStoreStandIn } = await import("./text-store-stand-in.mjs");
const store = textStoreStandIn();
mock.module("../src/services/text-store.service.js", { namedExports: store.namedExports });

const { default: SharePage } = await import("../src/models/SharePage.js");
const service = await import("../src/services/share-page.service.js");
const { default: router } = await import("../src/routes/share-page.routes.js");

// The database, stood in for: the records are real SharePage documents kept in `stored`
function standIn(stored = {}) {
    const real = { findById: SharePage.findById, findOneAndUpdate: SharePage.findOneAndUpdate, create: SharePage.create, deleteOne: SharePage.deleteOne, updateOne: SharePage.updateOne };
    const db = { stored, updates: [], failing: null };
    const q = (doc) => { const p = Promise.resolve(doc); p.select = () => p; p.lean = () => p; return p; };
    SharePage.findById = (id) => q(stored[String(id)] || null);
    SharePage.findOneAndUpdate = (filter, update, options) => {
        db.updates.push({ filter, update, options });
        if (db.failing === "update") return q(Promise.reject(new Error("the database does not answer")));
        const doc = stored[String(filter._id)];
        if (!doc) return q(null);
        const before = { _id: doc._id, title: doc.title, visibility: doc.visibility, versions: doc.versions, htmlKey: doc.htmlKey };
        for (const [k, v] of Object.entries(update.$set || {})) doc[k] = v;
        for (const k of Object.keys(update.$unset || {})) doc[k] = undefined;
        for (const [k, v] of Object.entries(update.$inc || {})) doc[k] = (doc[k] || 0) + v;
        return q(before);
    };
    SharePage.create = async (fields) => {
        if (db.failing === "create") throw new Error("the database does not answer");
        const doc = new SharePage(fields);
        const bad = doc.validateSync();
        if (bad) throw bad;
        stored[String(doc._id)] = doc;
        return doc;
    };
    SharePage.deleteOne = async ({ _id }) => { const had = !!stored[String(_id)]; delete stored[String(_id)]; return { deletedCount: had ? 1 : 0 }; };
    SharePage.updateOne = async () => ({ modifiedCount: 1, matchedCount: 1 });
    db.restore = () => Object.assign(SharePage, real);
    db.only = () => Object.values(stored)[0];
    return db;
}
const HTML = "<!DOCTYPE html>\n<html><body><h1>Sales this month</h1></body></html>\n";
const idIn = (reply) => /page_id: ([0-9a-f]{24})/.exec(reply)?.[1];

test("1. a new page: its HTML goes to file storage, the record keeps the key and the size, never the HTML", async () => {
    const db = standIn();
    try {
        const reply = await service.runPublishPage(OWNER, { title: "Sales this month", html: HTML });
        assert.match(reply, /^Published "Sales this month" \(version 1, private\)\. page_id: [0-9a-f]{24}\nLink: https:\/\/chat\.classgrid\.in\/p\/[0-9a-f]{24}\nPut this link in your reply\.$/);
        const page = db.only();
        assert.equal(String(page._id), idIn(reply));
        assert.ok(page.htmlKey.startsWith(`page-html/${page._id}/`));
        assert.equal(page.htmlBytes, Buffer.byteLength(HTML, "utf8"));
        assert.equal(store.kept.get(page.htmlKey), HTML);
        // (what is saved in the database: no HTML at all)
        const saved = page.toObject();
        assert.equal("html" in saved, false);
        assert.equal(JSON.stringify(saved).includes("Sales this month</h1>"), false);
        assert.deepEqual([saved.title, saved.visibility, saved.versions, String(saved.owner)], ["Sales this month", "private", 1, OWNER._id]);
        // (a page with no HTML at all is still refused, as before)
        assert.equal(await service.runPublishPage(OWNER, { title: "Empty", html: "  " }), "FAILED to publish the page: The page has no HTML.");
        assert.equal(Object.keys(db.stored).length, 1);
    } finally {
        db.restore();
    }
});

test("2. a new version: a new object in storage, the record points to it, the HTML of the version before is deleted", async () => {
    const db = standIn();
    const before = store.kept.size;
    try {
        const id = idIn(await service.runPublishPage(OWNER, { title: "Plan", html: "<p>version 1</p>" }));
        const first = db.stored[id].htmlKey;
        const reply = await service.runPublishPage(OWNER, { title: "", html: "<p>version 2</p>", page_id: id, visibility: "link" });
        assert.equal(reply, `Published "Plan" (version 2, anyone signed in with the link can open it). page_id: ${id}\nLink: https://chat.classgrid.in/p/${id}\nPut this link in your reply.`);
        const page = db.stored[id];
        assert.notEqual(page.htmlKey, first);
        assert.equal(store.kept.get(page.htmlKey), "<p>version 2</p>");
        assert.equal(store.kept.has(first), false, "the HTML of the version before is gone from storage");
        assert.deepEqual([page.versions, page.htmlBytes, page.visibility], [2, 16, "link"]);
        // (the record as it was before is asked for, so the old key is known; the HTML field is taken out of it)
        assert.deepEqual(db.updates[0].options, { new: false });
        assert.deepEqual(db.updates[0].update.$unset, { html: "" });
        assert.deepEqual(db.updates[0].update.$inc, { versions: 1 });
        // (a new name with a version)
        assert.match(await service.runPublishPage(OWNER, { title: "Plan B", html: "<p>version 3</p>", page_id: `https://chat.classgrid.in/p/${id}` }), /^Published "Plan B" \(version 3, anyone signed in/);
        assert.equal(store.kept.size, before + 1, "one page, one object, however many versions it had");
        // (someone else can't change it, and nothing is put in storage for them)
        assert.equal(await service.runPublishPage(ASHA, { title: "x", html: "<p>hers</p>", page_id: id }), "FAILED to publish the page: only the person who owns this page can change it.");
        assert.equal(store.kept.size, before + 1);
    } finally {
        db.restore();
    }
});

test("2b. a page from before (HTML in its record) is opened as before, and its next version moves it to storage", async () => {
    const old = new SharePage({ owner: OWNER._id, title: "Old page", html: "<p>kept in the record</p>" });
    assert.equal(old.validateSync(), undefined);
    const db = standIn({ [old._id]: old });
    const before = store.kept.size;
    try {
        assert.equal(await service.htmlOf(old), "<p>kept in the record</p>");
        assert.match(await service.runReadPage(OWNER, { page_id: String(old._id) }), /HTML \(25 characters\):\n<p>kept in the record<\/p>$/);
        await service.runPublishPage(OWNER, { title: "", html: "<p>now in storage</p>", page_id: String(old._id) });
        assert.equal(old.html, undefined);
        assert.equal(store.kept.get(old.htmlKey), "<p>now in storage</p>");
        assert.equal(store.kept.size, before + 1);
        assert.equal(await service.htmlOf(old), "<p>now in storage</p>");
    } finally {
        db.restore();
    }
});

test("3. storage does not answer, or the record can't be saved: nothing is published and nothing is left behind", async () => {
    const db = standIn();
    const FAILED = "FAILED to publish the page: it could not be saved just now. Nothing was published. Call publish_page again with the same page.";
    try {
        const id = idIn(await service.runPublishPage(OWNER, { title: "Plan", html: "<p>version 1</p>" }));
        const key = db.stored[id].htmlKey;
        const count = store.kept.size;
        // (storage is down)
        store.failing = "put";
        assert.equal(await service.runPublishPage(OWNER, { title: "New", html: "<p>new</p>" }), FAILED);
        assert.equal(await service.runPublishPage(OWNER, { title: "", html: "<p>version 2</p>", page_id: id }), FAILED);
        store.failing = null;
        assert.equal(Object.keys(db.stored).length, 1, "no page was made");
        assert.deepEqual([db.stored[id].htmlKey, db.stored[id].versions], [key, 1], "the page is as it was");
        assert.equal(store.kept.get(key), "<p>version 1</p>");
        // (the database is down: the HTML already put in storage is taken out again)
        db.failing = "create";
        assert.equal(await service.runPublishPage(OWNER, { title: "New", html: "<p>new</p>" }), FAILED);
        db.failing = "update";
        await assert.rejects(service.runPublishPage(OWNER, { title: "", html: "<p>version 2</p>", page_id: id }), /the database does not answer/);
        db.failing = null;
        assert.equal(store.kept.size, count, "nothing was left behind in storage");
        assert.equal(store.kept.get(key), "<p>version 1</p>");
        // (and it works again once both answer)
        assert.match(await service.runPublishPage(OWNER, { title: "", html: "<p>version 2</p>", page_id: id }), /version 2/);
    } finally {
        store.failing = null;
        db.restore();
    }
});

test("4. read_page reads the HTML from storage, in parts when the page is long", async () => {
    const db = standIn();
    try {
        const long = `<!DOCTYPE html><html><body>${"<p>row</p>".repeat(20000)}</body></html>`; // 200,041 letters
        const id = idIn(await service.runPublishPage(OWNER, { title: "Long", html: long }));
        const first = await service.runReadPage(OWNER, { page_id: id });
        assert.match(first, new RegExp(`^Page "Long" \\(version 1, page_id: ${id}\\)\\. Link: https://chat\\.classgrid\\.in/p/${id}\nHTML characters 0-90000 of ${long.length} \\(more: call read_page again with start 90000\\):\n`));
        const body = (reply) => reply.slice(reply.indexOf(":\n") + 2);
        const second = await service.runReadPage(OWNER, { page_id: id, start: 90000 });
        const third = await service.runReadPage(OWNER, { page_id: id, start: 180000 });
        assert.match(third, /\(the end\):\n/);
        assert.equal(body(first) + body(second) + body(third), long, "the parts together are the page, letter for letter");
        // (a page that is not shared with the person is not read, and storage is not asked)
        const gets = store.gets;
        assert.equal(await service.runReadPage(ASHA, { page_id: id }), "FAILED: this page is not shared with the user.");
        assert.equal(store.gets, gets);
    } finally {
        db.restore();
    }
});

// One request through the /api/pages router, as Express would send it; answers { status, body }
function call(method, url, { user = OWNER, body = {} } = {}) {
    signedIn = user;
    return new Promise((resolve, reject) => {
        const [path, search = ""] = url.split("?");
        const req = { method, url, originalUrl: url, path, headers: {}, body, query: Object.fromEntries(new URLSearchParams(search)), params: {} };
        const res = {
            statusCode: 200, headersSent: false,
            status(code) { this.statusCode = code; return this; },
            json(data) { this.headersSent = true; resolve({ status: this.statusCode, body: data }); return this; },
            setHeader() {}, getHeader() {},
        };
        router.handle(req, res, (err) => (err ? reject(err) : resolve({ status: 404, body: null })));
    });
}

test("5. the routes: opening a page sends its HTML and never the key; a page not moved yet opens as before", async () => {
    const old = new SharePage({ owner: OWNER._id, title: "Old page", html: "<p>kept in the record</p>" });
    const db = standIn({ [old._id]: old });
    try {
        const id = idIn(await service.runPublishPage(OWNER, { title: "Sales", html: HTML, visibility: "link" }));
        const opened = await call("GET", `/${id}`);
        assert.equal(opened.status, 200);
        assert.deepEqual([opened.body.page.html, opened.body.page.title, opened.body.page.kind, opened.body.isOwner], [HTML, "Sales", "page", true]);
        // (the key in storage is never sent to an app: not to the owner, not to someone who opens the link)
        const asAsha = await call("GET", `/${id}`, { user: ASHA });
        assert.equal(asAsha.body.page.html, HTML);
        for (const answer of [opened, asAsha]) {
            assert.equal(JSON.stringify(answer.body).includes("page-html/"), false);
            assert.equal("htmlKey" in answer.body.page, false);
        }
        // (a page from before, with the HTML in its record)
        assert.equal((await call("GET", `/${old._id}`)).body.page.html, "<p>kept in the record</p>");
        // (storage does not answer: the page says so, in words, and nothing else is sent)
        store.failing = "get";
        const failed = await call("GET", `/${id}`);
        store.failing = null;
        assert.deepEqual([failed.status, failed.body], [502, { message: "The page could not be loaded just now. Please try again." }]);
        // (a private page is still private: its HTML is not read for someone who can't open it)
        const mine = idIn(await service.runPublishPage(OWNER, { title: "Private", html: "<p>secret</p>" }));
        const gets = store.gets;
        const refused = await call("GET", `/${mine}`, { user: ASHA });
        assert.equal(refused.status, 403);
        assert.equal(JSON.stringify(refused.body).includes("secret"), false);
        assert.equal(store.gets, gets);
    } finally {
        store.failing = null;
        db.restore();
    }
});

test("5b. deleting a page deletes its HTML from storage; a copy has its own HTML there", async () => {
    const db = standIn();
    try {
        const id = idIn(await service.runPublishPage(OWNER, { title: "Sales", html: HTML, visibility: "link" }));
        const key = db.stored[id].htmlKey;
        // (Asha's copy)
        const copied = await call("POST", `/${id}/duplicate`, { user: ASHA });
        assert.deepEqual([copied.status, copied.body.title], [200, "Copy of Sales"]);
        const copy = db.stored[copied.body.id];
        assert.deepEqual([String(copy.owner), copy.visibility, copy.html], [ASHA._id, "private", undefined]);
        assert.notEqual(copy.htmlKey, key);
        assert.ok(copy.htmlKey.startsWith(`page-html/${copy._id}/`));
        assert.equal(store.kept.get(copy.htmlKey), HTML);
        // (only the owner deletes; the page's own HTML goes, the copy's stays)
        assert.equal((await call("DELETE", `/${id}`, { user: ASHA })).status, 403);
        assert.equal(store.kept.has(key), true);
        assert.deepEqual((await call("DELETE", `/${id}`)).body, { ok: true });
        assert.equal(db.stored[id], undefined);
        assert.equal(store.kept.has(key), false);
        assert.equal(store.kept.get(copy.htmlKey), HTML);
        assert.equal((await call("GET", `/${copied.body.id}`, { user: ASHA })).body.page.html, HTML);
    } finally {
        db.restore();
    }
});
