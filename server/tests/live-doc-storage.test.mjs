// A live doc's text and its old versions are kept in file storage, not in the database (owner, 2026-12-07: "take
// all to R2"). Checked on real LiveDoc documents; the database calls and file storage are stand-ins in memory.
//   1. a new doc: its text goes to storage; the record keeps the key, and its first version is the same object
//   2. saving new text: a new object, a new version, the record points to it; the same text again saves nothing
//   3. only 20 versions are kept: the ones that fall off are deleted from storage
//   4. a doc from before (text in its record) reads as before, and its next save moves its text to storage
//   5. storage or the database does not answer: nothing changes and nothing is left behind
//   6. what the screens are sent: the text, never a key; a version's text; the doc's file to download
//   7. deleting a doc deletes its text and versions from storage; a copy has its own text
//   8. the AI's tools (create_doc, read_doc, edit_doc) work on the text in storage
// Run: node --experimental-test-module-mocks --test tests/live-doc-storage.test.mjs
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
const { textStoreStandIn } = await import("./text-store-stand-in.mjs");
const store = textStoreStandIn();
mock.module("../src/services/text-store.service.js", { namedExports: store.namedExports });

const { default: LiveDoc } = await import("../src/models/LiveDoc.js");
const docs = await import("../src/services/live-doc.service.js");
const share = await import("../src/services/live-doc-share.service.js");
const { buildLiveDocHandlers } = await import("../src/services/live-doc-tools.js");
const controller = await import("../src/controllers/live-doc.controller.js");

// ── The database, stood in for: `db` holds each doc as it was last saved; a doc in hand is a real LiveDoc ──
const db = new Map();
const saves = []; // what each save wrote: { $set, $unset }
let databaseDown = false;
function loaded(plain) {
    const doc = LiveDoc.hydrate(plain);
    doc.save = async function () {
        if (databaseDown) throw new Error("the database does not answer");
        saves.push(this.getChanges());
        db.set(String(this._id), this.toObject());
        return this;
    };
    doc.deleteOne = async function () { db.delete(String(this._id)); };
    return doc;
}
LiveDoc.create = async (fields) => {
    if (databaseDown) throw new Error("the database does not answer");
    const made = new LiveDoc(fields);
    const bad = made.validateSync();
    if (bad) throw bad;
    db.set(String(made._id), made.toObject());
    return loaded(made.toObject());
};
LiveDoc.findById = (id) => Promise.resolve(db.has(String(id)) ? loaded(db.get(String(id))) : null);
// (the doc as the next request would load it)
const again = (doc) => loaded(db.get(String(doc._id)));
const objectsOf = (doc) => [...store.kept.keys()].filter((key) => key.startsWith(`doc-text/${doc._id}/`));

test("1. a new doc: its text goes to file storage; the record keeps the key, and its first version is the same object", async () => {
    const doc = await docs.createDoc({ user: OWNER, title: "  Plan  ", markdown: "# Plan\r\n\r\nFirst line." });
    const text = "# Plan\n\nFirst line.";
    assert.ok(doc.textKey.startsWith(`doc-text/${doc._id}/`));
    assert.equal(store.kept.get(doc.textKey), text);
    assert.equal(doc.textBytes, Buffer.byteLength(text, "utf8"));
    // (what is saved in the database: no text at all, in the doc or in its version)
    const saved = db.get(String(doc._id));
    assert.equal("markdown" in saved, false);
    assert.deepEqual(saved.versions.map((v) => [v.key, v.bytes, v.by, "markdown" in v]), [[doc.textKey, doc.textBytes, "ai", false]]);
    assert.equal(JSON.stringify(saved).includes("First line"), false);
    assert.deepEqual([saved.title, saved.rev, saved.lastBy, saved.ownerName], ["Plan", 1, "ai", "Nikhil"]);
    assert.deepEqual(objectsOf(doc), [doc.textKey], "the text as it is now and its first version are one object");
    // (the text is read from storage once for a doc in hand, however often it is asked for)
    const gets = store.gets;
    assert.equal(await docs.docText(doc), text);
    assert.equal(store.gets, gets, "the doc that was just made already has it");
    const reloaded = again(doc);
    assert.deepEqual([await docs.docText(reloaded), await docs.docText(reloaded), await docs.docText(reloaded)], [text, text, text]);
    assert.equal(store.gets, gets + 1);
    // (too big is refused before anything is put in storage)
    const before = store.kept.size;
    await assert.rejects(docs.createDoc({ user: OWNER, title: "Big", markdown: "x".repeat(1024 * 1024 + 1) }), /too big/);
    assert.equal(store.kept.size, before);
});

test("2. saving new text: a new object and a new version, and the record points to it; the same text saves nothing", async () => {
    const doc = again(await docs.createDoc({ user: OWNER, title: "Plan", markdown: "version 1" }));
    const first = doc.textKey;
    saves.length = 0;
    await docs.saveDoc(doc, { markdown: "version 2", by: "user" });
    assert.notEqual(doc.textKey, first);
    assert.deepEqual([store.kept.get(first), store.kept.get(doc.textKey)], ["version 1", "version 2"], "the version before is still there to go back to");
    assert.deepEqual(doc.versions.map((v) => [v.key, v.by]), [[first, "ai"], [doc.textKey, "user"]]);
    assert.deepEqual([doc.rev, doc.lastBy, doc.textBytes], [2, "user", 9]);
    // (what the save wrote: keys and sizes, never the text)
    assert.equal(saves.length, 1);
    assert.equal(JSON.stringify(saves[0]).includes("version 2"), false);
    assert.equal(saves[0].$set.textKey, doc.textKey);
    assert.equal("markdown" in (saves[0].$set || {}), false);
    assert.equal(await docs.docText(again(doc)), "version 2");

    // (the same text again, with Windows line ends: nothing is put in storage and no version is added)
    const count = store.kept.size;
    const same = again(doc);
    await docs.saveDoc(same, { markdown: "version 2", by: "user" });
    await docs.saveDoc(same, { title: "Plan B" });
    assert.equal(store.kept.size, count);
    assert.deepEqual([same.versions.length, same.rev, same.title, same.textKey], [2, 2, "Plan B", doc.textKey]);
});

test("3. only 20 versions are kept: the ones that fall off are deleted from storage", async () => {
    let doc = again(await docs.createDoc({ user: OWNER, title: "Long work", markdown: "text 1" }));
    const firstKeys = [doc.textKey];
    for (let n = 2; n <= 25; n++) {
        await docs.saveDoc(doc, { markdown: `text ${n}`, by: "user" });
        if (n <= 5) firstKeys.push(doc.textKey);
        doc = again(doc);
    }
    assert.equal(doc.versions.length, 20);
    assert.equal(objectsOf(doc).length, 20, "storage holds exactly the versions that are kept");
    assert.deepEqual(firstKeys.map((key) => store.kept.has(key)), [false, false, false, false, false], "versions 1 to 5 fell off and were deleted");
    assert.deepEqual([await docs.versionText(doc.versions[0]), await docs.versionText(doc.versions[19]), await docs.docText(doc)], ["text 6", "text 25", "text 25"]);
    assert.equal(doc.versions[19].key, doc.textKey);
    assert.equal(doc.rev, 25);
});

test("4. a doc from before (text in its record) reads as before, and its next save moves its text to storage", async () => {
    const old = new LiveDoc({ owner: OWNER._id, ownerName: "Nikhil", title: "Old doc", markdown: "old text", versions: [{ markdown: "older text", by: "ai" }, { markdown: "old text", by: "user" }], rev: 2 });
    db.set(String(old._id), old.toObject());
    const doc = again(old);
    const gets = store.gets;
    assert.equal(await docs.docText(doc), "old text");
    assert.deepEqual([await docs.versionText(doc.versions[0]), await docs.versionText(doc.versions[1])], ["older text", "old text"]);
    assert.equal((await share.docFor(doc, OWNER)).markdown, "old text");
    assert.equal(store.gets, gets, "nothing of it is in storage yet");

    saves.length = 0;
    await docs.saveDoc(doc, { markdown: "new text", by: "user" });
    assert.equal(store.kept.get(doc.textKey), "new text");
    assert.deepEqual(saves[0].$unset, { markdown: 1 }, "the text is taken out of the record");
    const saved = db.get(String(doc._id));
    assert.equal("markdown" in saved, false);
    // (its old versions keep their text until they fall off or are moved; the new one is in storage)
    assert.deepEqual(saved.versions.map((v) => [v.markdown, !!v.key]), [["older text", false], ["old text", false], [undefined, true]]);
    const next = again(doc);
    assert.deepEqual([await docs.docText(next), await docs.versionText(next.versions[1]), await docs.versionText(next.versions[2])], ["new text", "old text", "new text"]);
});

test("5. storage or the database does not answer: nothing changes and nothing is left behind", async () => {
    const doc = again(await docs.createDoc({ user: OWNER, title: "Plan", markdown: "safe text" }));
    const key = doc.textKey;
    const count = store.kept.size;
    saves.length = 0;
    // (storage is down: the save is refused before the record is touched)
    store.failing = "put";
    await assert.rejects(docs.saveDoc(again(doc), { markdown: "lost?" }), /storage does not answer/);
    await assert.rejects(docs.createDoc({ user: OWNER, title: "New", markdown: "x" }), /storage does not answer/);
    store.failing = null;
    assert.equal(saves.length, 0);
    // (the database is down: the text already put in storage is taken out again)
    databaseDown = true;
    await assert.rejects(docs.saveDoc(again(doc), { markdown: "lost?" }), /the database does not answer/);
    await assert.rejects(docs.createDoc({ user: OWNER, title: "New", markdown: "x" }), /the database does not answer/);
    databaseDown = false;
    assert.equal(store.kept.size, count, "nothing was left behind in storage");
    const now = again(doc);
    assert.deepEqual([now.textKey, now.versions.length, await docs.docText(now)], [key, 1, "safe text"]);
    // (the text can't be read from storage: the person is told in words, and a save does not write over the doc)
    store.failing = "get";
    const realError = console.error;
    console.error = () => {};
    try {
        await assert.rejects(docs.docText(again(doc)), /^Error: The doc's text could not be loaded just now\. Please try again\.$/);
        await assert.rejects(docs.versionText(again(doc).versions[0]), /could not be loaded just now/);
        await assert.rejects(share.docFor(again(doc), OWNER), /could not be loaded just now/);
        assert.match(await buildLiveDocHandlers({ user: OWNER }).read_doc({ doc_id: String(doc._id) }), /^Error: could not read the doc: The doc's text could not be loaded just now/);
        await assert.rejects(docs.saveDoc(again(doc), { markdown: "written blind" }), /could not be loaded just now/);
    } finally {
        console.error = realError;
        store.failing = null;
    }
    assert.equal(store.kept.size, count);
    assert.equal(await docs.docText(again(doc)), "safe text");
});

// One request to a controller function; answers { status, body } or, for a file, { headers, sent }
function ask(handler, { params, user = OWNER, query: q = {}, body = {} }) {
    return new Promise((resolve) => {
        const headers = {};
        const res = {
            statusCode: 200, headersSent: false,
            status(code) { this.statusCode = code; return this; },
            json(data) { this.headersSent = true; resolve({ status: this.statusCode, body: data }); return this; },
            setHeader(name, value) { headers[name] = value; },
            send(data) { this.headersSent = true; resolve({ status: this.statusCode, headers, sent: data }); return this; },
        };
        handler({ params, user, query: q, body }, res);
    });
}

test("6. what the screens are sent: the text, never a key; a version's text; the doc's file to download", async () => {
    const made = await docs.createDoc({ user: OWNER, title: "Plan", markdown: "# Plan\n\nversion 1" });
    await docs.saveDoc(again(made), { markdown: "# Plan\n\nversion 2", by: "user" });
    const doc = again(made);
    const sent = await share.docFor(doc, OWNER, { views: 3 });
    assert.deepEqual([sent.markdown, sent.title, sent.rev, sent.views], ["# Plan\n\nversion 2", "Plan", 2, 3]);
    assert.deepEqual(sent.versions.map((v) => Object.keys(v).sort()), [["at", "by", "id"], ["at", "by", "id"]]);
    assert.equal(JSON.stringify(sent).includes("doc-text/"), false, "no key in storage is ever sent to an app");

    const id = String(doc._id);
    // (saving from the page: the answer has the new text; a save on old text is refused as before)
    const put = await ask(controller.updateDoc, { params: { id }, body: { markdown: "# Plan\n\nversion 3", rev: 2 } });
    assert.deepEqual([put.status, put.body.doc.markdown, put.body.doc.rev], [200, "# Plan\n\nversion 3", 3]);
    assert.equal((await ask(controller.updateDoc, { params: { id }, body: { markdown: "late", rev: 2 } })).status, 409);
    // (an old version, to look at or to bring back)
    const first = String(again(doc).versions[0]._id);
    const version = await ask(controller.getVersion, { params: { id, vid: first } });
    assert.deepEqual([version.status, version.body.version.markdown, version.body.version.by], [200, "# Plan\n\nversion 1", "ai"]);
    assert.equal(JSON.stringify(version.body).includes("doc-text/"), false);
    // (the doc as a file)
    const file = await ask(controller.exportDoc, { params: { id }, query: { format: "md" } });
    assert.equal(file.sent.toString("utf8"), "# Plan\n\nversion 3");
    const page = await ask(controller.exportDoc, { params: { id }, query: { format: "html" } });
    assert.match(page.sent.toString("utf8"), /<h1>Plan<\/h1>\s*<p>version 3<\/p>/);
    // (someone it is not shared with gets none of it, and storage is not asked)
    const gets = store.gets;
    const refused = await ask(controller.getDoc, { params: { id }, user: ASHA });
    assert.equal(refused.status, 403);
    assert.equal(JSON.stringify(refused.body).includes("version"), false);
    assert.equal(store.gets, gets);
});

test("7. deleting a doc deletes its text and versions from storage; a copy has its own text", async () => {
    const made = await docs.createDoc({ user: OWNER, title: "Plan", markdown: "version 1" });
    await docs.saveDoc(again(made), { markdown: "version 2" });
    await docs.saveDoc(again(made), { markdown: "version 3" });
    const doc = again(made);
    doc.visibility = "link";
    assert.equal(objectsOf(doc).length, 3);
    // (Asha's copy: the text as it is now, as her own object)
    const copy = await share.duplicateDoc(doc, ASHA);
    assert.deepEqual([copy.title, String(copy.owner), copy.versions.length], ["Copy of Plan", ASHA._id, 1]);
    assert.notEqual(copy.textKey, doc.textKey);
    assert.ok(copy.textKey.startsWith(`doc-text/${copy._id}/`));
    assert.equal(store.kept.get(copy.textKey), "version 3");
    // (the doc is deleted through its route: all three of its objects go, the copy's stays)
    const gone = await ask(controller.deleteDoc, { params: { id: String(doc._id) } });
    assert.deepEqual(gone.body, { success: true });
    assert.equal(db.has(String(doc._id)), false);
    assert.equal(objectsOf(doc).length, 0);
    assert.equal(await docs.docText(again(copy)), "version 3");
    assert.deepEqual(docs.textKeysOf({ textKey: "a", versions: [{ key: "a" }, { key: "b" }, { markdown: "inline" }] }), ["a", "b"]);
});

test("8. the AI's tools work on the text in storage: create_doc, read_doc, edit_doc", async () => {
    const tools = buildLiveDocHandlers({ user: OWNER });
    const made = await tools.create_doc({ title: "Trip", markdown: "# Trip\n\nDay 1: Pune\nDay 2: Goa" });
    const id = /doc_id ([0-9a-f]{24})/.exec(made)?.[1];
    assert.match(made, /^Created "Trip" \(doc_id [0-9a-f]{24}\)\. Link: https:\/\/chat\.classgrid\.in\/docs\//);
    const read = await tools.read_doc({ doc_id: id });
    assert.match(read, /Lines 1-4 of 4:\n1\t# Trip\n2\t\n3\tDay 1: Pune\n4\tDay 2: Goa\n/);
    // (an exact edit is made against the text in storage, and saved as a new version there)
    assert.match(await tools.edit_doc({ doc_id: id, edits: [{ old_text: "Day 2: Goa", new_text: "Day 2: Hampi" }] }), /^Edited "Trip" \(1 change, version saved\)/);
    const doc = await LiveDoc.findById(id);
    assert.equal(await docs.docText(doc), "# Trip\n\nDay 1: Pune\nDay 2: Hampi");
    assert.deepEqual(await Promise.all(doc.versions.map((v) => docs.versionText(v))), ["# Trip\n\nDay 1: Pune\nDay 2: Goa", "# Trip\n\nDay 1: Pune\nDay 2: Hampi"]);
    // (an edit that does not match changes nothing, in the record or in storage)
    const count = store.kept.size;
    assert.match(await tools.edit_doc({ doc_id: id, edits: [{ old_text: "Day 9", new_text: "x" }] }), /old_text was not found/);
    assert.equal(store.kept.size, count);
    assert.match(await tools.read_doc({ doc_id: `https://chat.classgrid.in/docs/${id}` }), /4\tDay 2: Hampi/);
});
