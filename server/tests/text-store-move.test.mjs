// Text saved inside the database before 2026-12-07 is moved to file storage (services/text-store-move.service.js;
// owner: "take all to R2", old pages and docs too). The two collections and file storage are stand-ins in memory.
//   1. a page's HTML is moved: storage has it letter for letter, the record has its key and no HTML
//   2. the HTML a video was made from is moved
//   3. a live doc's text and versions are moved; the text as it is now and its newest version are one object
//   4. a record somebody changed meanwhile is left alone, and what was put in storage for it is taken out again
//   5. a text that does not read back the same is not moved: the record keeps it
//   6. the whole run: everything is moved in batches, a second run moves nothing, and one bad record does not stop
//      the rest
// Run: node --experimental-test-module-mocks --test tests/text-store-move.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

// ── A collection in memory, with the few query words the service uses ──
const at = (row, path) => path.split(".").reduce((v, k) => (v == null ? undefined : v[k]), row);
function fits(value, cond) {
    if (cond === null || typeof cond !== "object" || Array.isArray(cond)) return cond === undefined ? value == null : String(value) === String(cond) || value === cond;
    return Object.entries(cond).every(([word, want]) => {
        if (word === "$exists") return (value !== undefined) === want;
        if (word === "$type") return want === "string" && typeof value === "string";
        if (word === "$ne") return value !== want;
        if (word === "$nin") return !want.map(String).includes(String(value));
        if (word === "$elemMatch") return Array.isArray(value) && value.some((item) => matches(item, want));
        throw new Error(`the stand-in does not know ${word}`);
    });
}
function matches(row, filter) {
    return Object.entries(filter).every(([path, cond]) => (path === "$or" ? cond.some((f) => matches(row, f)) : fits(at(row, path), cond)));
}
function put(row, path, value) {
    const keys = path.split(".");
    let into = row;
    for (const k of keys.slice(0, -1)) into = into[k] ?? (into[k] = {});
    if (value === undefined) delete into[keys.at(-1)];
    else into[keys.at(-1)] = value;
}
function collection() {
    const rows = [];
    const c = { rows, beforeUpdate: null, options: [] };
    const chain = (get) => { const q = { select: () => q, limit: (n) => { q.n = n; return q; }, lean: () => q, then: (ok, bad) => Promise.resolve().then(() => get(q.n)).then(ok, bad) }; return q; };
    c.model = {
        findById: (id) => chain(() => structuredClone(rows.find((r) => String(r._id) === String(id)) || null)),
        find: (filter) => chain((n) => rows.filter((r) => matches(r, filter)).slice(0, n ?? rows.length).map((r) => ({ _id: r._id }))),
        updateOne: async (filter, update, options) => {
            c.options.push(options);
            if (c.beforeUpdate) { const hook = c.beforeUpdate; c.beforeUpdate = null; hook(); }
            const row = rows.find((r) => matches(r, filter));
            if (!row) return { modifiedCount: 0 };
            for (const [path, value] of Object.entries(update.$set || {})) put(row, path, value);
            for (const path of Object.keys(update.$unset || {})) put(row, path, undefined);
            return { modifiedCount: 1 };
        },
    };
    return c;
}
const pages = collection();
const liveDocs = collection();
mock.module("../src/models/SharePage.js", { defaultExport: pages.model });
mock.module("../src/models/LiveDoc.js", { defaultExport: liveDocs.model });
const { textStoreStandIn } = await import("./text-store-stand-in.mjs");
const store = textStoreStandIn();
mock.module("../src/services/text-store.service.js", { namedExports: store.namedExports });
const { movePageHtml, moveVideoSource, moveDocText, moveAllText } = await import("../src/services/text-store-move.service.js");

let n = 0;
const newId = () => (++n).toString(16).padStart(24, "a");
const reset = () => { pages.rows.length = 0; liveDocs.rows.length = 0; store.kept.clear(); store.failing = null; pages.options.length = 0; liveDocs.options.length = 0; };
const page = (more = {}) => { const row = { _id: newId(), owner: "o1", title: "Page", kind: "page", html: "<p>page</p>", versions: 1, updatedAt: "2026-11-01", ...more }; pages.rows.push(row); return row; };
const video = (more = {}) => { const row = { _id: newId(), owner: "o1", title: "Video", kind: "video", versions: 1, video: { url: "https://cdn/x.mp4", sourceHtml: "<p>scene</p>" }, ...more }; pages.rows.push(row); return row; };
const liveDoc = (more = {}) => {
    const row = { _id: newId(), owner: "o1", title: "Doc", markdown: "text 3", rev: 3, __v: 2, versions: [{ _id: "v1", markdown: "text 1", at: "d1", by: "ai" }, { _id: "v2", markdown: "text 2", at: "d2", by: "user" }, { _id: "v3", markdown: "text 3", at: "d3", by: "user" }], ...more };
    liveDocs.rows.push(row);
    return row;
};
const silent = { log: () => {}, pause: async () => {} };

test("1. a page's HTML is moved: storage has it letter for letter, the record has its key and no HTML", async () => {
    reset();
    const html = `<!DOCTYPE html><html><body>${"<p>नमस्ते row</p>\n".repeat(500)}</body></html>`;
    const row = page({ html });
    assert.equal(await movePageHtml(row._id), true);
    assert.equal("html" in row, false);
    assert.ok(row.htmlKey.startsWith(`page-html/${row._id}/`));
    assert.equal(store.kept.get(row.htmlKey), html);
    assert.equal(row.htmlBytes, Buffer.byteLength(html, "utf8"));
    // (moving it is not a change of the page: its "updated" time, its version and everything else stay)
    assert.deepEqual([row.updatedAt, row.versions, row.title], ["2026-11-01", 1, "Page"]);
    assert.deepEqual(pages.options, [{ timestamps: false }]);
    // (a second time there is nothing to move)
    assert.equal(await movePageHtml(row._id), false);
    assert.equal(store.kept.size, 1);
    // (a video and a shared file have no HTML of their own: nothing is moved)
    assert.equal(await movePageHtml(video()._id), false);
    assert.equal(await movePageHtml("nobody"), false);
});

test("2. the HTML a video was made from is moved", async () => {
    reset();
    const row = video();
    assert.equal(await moveVideoSource(row._id), true);
    assert.equal(row.video.sourceHtml, "");
    assert.ok(row.video.sourceKey.startsWith(`video-source/${row._id}/`));
    assert.equal(store.kept.get(row.video.sourceKey), "<p>scene</p>");
    assert.equal(row.video.url, "https://cdn/x.mp4");
    assert.equal(await moveVideoSource(row._id), false);
    // (a video whose HTML was never kept has nothing to move)
    assert.equal(await moveVideoSource(video({ video: { url: "u", sourceHtml: "" } })._id), false);
    assert.equal(store.kept.size, 1);
});

test("3. a live doc's text and versions are moved; the text as it is now and its newest version are one object", async () => {
    reset();
    const row = liveDoc();
    assert.equal(await moveDocText(row._id), true);
    assert.equal("markdown" in row, false);
    assert.deepEqual(row.versions.map((v) => [v._id, v.at, v.by, "markdown" in v, store.kept.get(v.key), v.bytes]),
        [["v1", "d1", "ai", false, "text 1", 6], ["v2", "d2", "user", false, "text 2", 6], ["v3", "d3", "user", false, "text 3", 6]]);
    assert.equal(row.textKey, row.versions[2].key);
    assert.deepEqual([store.kept.get(row.textKey), row.textBytes], ["text 3", 6]);
    assert.equal(store.kept.size, 3, "three versions, three objects: the text now is the newest of them");
    assert.deepEqual([row.rev, row.__v, row.title], [3, 2, "Doc"]);
    assert.deepEqual(liveDocs.options, [{ timestamps: false }]);
    assert.equal(await moveDocText(row._id), false);

    // (a doc whose text is not its newest version, with an empty version and no versions at all)
    const odd = liveDoc({ markdown: "edited since", versions: [{ _id: "v1", markdown: "", at: "d1", by: "ai" }, { _id: "v2", markdown: "text 2", at: "d2", by: "user" }] });
    assert.equal(await moveDocText(odd._id), true);
    assert.equal(store.kept.get(odd.textKey), "edited since");
    assert.notEqual(odd.textKey, odd.versions[1].key);
    assert.deepEqual(odd.versions[0], { _id: "v1", markdown: "", at: "d1", by: "ai" }, "an empty version has nothing to move");
    const bare = liveDoc({ markdown: "", versions: [] });
    assert.equal(await moveDocText(bare._id), true);
    assert.deepEqual([store.kept.get(bare.textKey), bare.textBytes, "markdown" in bare], ["", 0, false]);

    // (a doc saved by the new code since: its text is in storage already, only its old versions are moved)
    const half = liveDoc({ markdown: undefined, textKey: "doc-text/kept", textBytes: 8, versions: [{ _id: "v1", markdown: "old one", at: "d1", by: "ai" }, { _id: "v2", key: "doc-text/kept", bytes: 8, at: "d2", by: "user" }] });
    delete half.markdown;
    assert.equal(await moveDocText(half._id), true);
    assert.equal(half.textKey, "doc-text/kept");
    assert.equal(store.kept.get(half.versions[0].key), "old one");
    assert.deepEqual(half.versions[1], { _id: "v2", key: "doc-text/kept", bytes: 8, at: "d2", by: "user" });
});

test("4. a record somebody changed meanwhile is left alone, and what was put in storage for it is taken out again", async () => {
    reset();
    // (the page got a new version between the read and the write)
    const p = page();
    pages.beforeUpdate = () => { p.versions = 2; p.html = "<p>newer</p>"; };
    assert.equal(await movePageHtml(p._id), false);
    assert.deepEqual([p.html, p.htmlKey], ["<p>newer</p>", undefined]);
    assert.equal(store.kept.size, 0);
    // (the new code published it meanwhile: it already has a key)
    const q = page();
    pages.beforeUpdate = () => { delete q.html; q.htmlKey = "page-html/new"; };
    assert.equal(await movePageHtml(q._id), false);
    assert.equal(q.htmlKey, "page-html/new");
    // (a video remade meanwhile)
    const v = video();
    pages.beforeUpdate = () => { v.versions = 2; };
    assert.equal(await moveVideoSource(v._id), false);
    assert.equal(v.video.sourceHtml, "<p>scene</p>");
    // (a doc edited meanwhile, and a doc commented on meanwhile)
    const d = liveDoc();
    liveDocs.beforeUpdate = () => { d.rev = 4; d.markdown = "text 4"; };
    assert.equal(await moveDocText(d._id), false);
    assert.deepEqual([d.markdown, d.textKey, d.versions[0].markdown], ["text 4", undefined, "text 1"]);
    const e = liveDoc();
    liveDocs.beforeUpdate = () => { e.__v = 3; };
    assert.equal(await moveDocText(e._id), false);
    assert.equal(e.markdown, "text 3");
    assert.equal(store.kept.size, 0, "nothing was left behind in storage");
    // (each of them is moved the next time)
    assert.deepEqual([await movePageHtml(p._id), await moveVideoSource(v._id), await moveDocText(d._id), await moveDocText(e._id)], [true, true, true, true]);
    assert.equal(store.kept.get(p.htmlKey), "<p>newer</p>");
    assert.equal(store.kept.get(d.textKey), "text 4");
});

test("5. a text that does not read back the same is not moved: the record keeps it", async () => {
    reset();
    const p = page();
    const d = liveDoc();
    // (the text can't be read back from storage)
    store.failing = "get";
    await assert.rejects(movePageHtml(p._id), /read back from storage is not the text/);
    await assert.rejects(moveDocText(d._id), /read back from storage is not the text/);
    store.failing = null;
    assert.deepEqual([p.html, p.htmlKey, d.markdown, d.textKey], ["<p>page</p>", undefined, "text 3", undefined]);
    assert.equal(store.kept.size, 0);
    // (storage does not take it at all)
    store.failing = "put";
    await assert.rejects(movePageHtml(p._id), /storage does not answer/);
    store.failing = null;
    assert.equal(p.html, "<p>page</p>");
    // (a record from long ago with no version number is moved too)
    const ancient = page({ versions: undefined });
    delete ancient.versions;
    const oldDoc = liveDoc({ rev: undefined, __v: undefined });
    delete oldDoc.rev;
    delete oldDoc.__v;
    assert.deepEqual([await movePageHtml(ancient._id), await moveDocText(oldDoc._id)], [true, true]);
    assert.equal(store.kept.get(oldDoc.textKey), "text 3");
});

test("6. the whole run: everything is moved in batches, a second run moves nothing, and one bad record does not stop the rest", async () => {
    reset();
    for (let i = 0; i < 23; i++) page({ html: `<p>page ${i}</p>` });
    for (let i = 0; i < 3; i++) video({ video: { url: "u", sourceHtml: `<p>video ${i}</p>` } });
    for (let i = 0; i < 12; i++) liveDoc();
    page({ html: undefined, htmlKey: "page-html/already", kind: "page" }); // (published by the new code: left alone)
    delete pages.rows.at(-1).html;
    const logs = [];
    let asked = 0;
    const out = await moveAllText({ keepGoing: async () => { asked += 1; return true; }, pause: async () => {}, log: (line) => logs.push(line) });
    assert.deepEqual(out, { moved: { "page HTML": 23, "video source HTML": 3, "live doc text": 12 }, left: 0 });
    assert.ok(asked >= 3 + 2 + 2, "it asks whether to go on before every batch");
    assert.equal(pages.rows.filter((r) => typeof r.html === "string").length, 0, "no page has HTML in its record");
    assert.equal(pages.rows.filter((r) => r.video?.sourceHtml).length, 0);
    assert.equal(liveDocs.rows.filter((r) => "markdown" in r || r.versions.some((v) => "markdown" in v)).length, 0, "no doc has text in its record");
    assert.equal(store.kept.size, 23 + 3 + 12 * 3);
    assert.equal(store.kept.get(pages.rows[7].htmlKey), "<p>page 7</p>");
    assert.deepEqual(logs, ["[text move] page HTML: 23 moved to storage, 0 left for the next time", "[text move] video source HTML: 3 moved to storage, 0 left for the next time", "[text move] live doc text: 12 moved to storage, 0 left for the next time"]);
    // (again: nothing left to move, nothing put in storage)
    const puts = store.puts;
    assert.deepEqual(await moveAllText(silent), { moved: { "page HTML": 0, "video source HTML": 0, "live doc text": 0 }, left: 0 });
    assert.equal(store.puts, puts);

    // (a record that can't be moved is left with its text, and the others are still moved)
    reset();
    page({ html: "<p>a</p>" });
    const bad = page({ html: "<p>b</p>" });
    page({ html: "<p>c</p>" });
    // (only this one page can't be read)
    const realFindById = pages.model.findById;
    pages.model.findById = (id) => (String(id) === String(bad._id) ? { select: () => ({ lean: async () => { throw new Error("this record can't be read"); } }) } : realFindById(id));
    const errors = [];
    const realError = console.error;
    console.error = (...a) => errors.push(a.join(" "));
    let second;
    try { second = await moveAllText(silent); } finally { console.error = realError; pages.model.findById = realFindById; }
    assert.deepEqual(second, { moved: { "page HTML": 2, "video source HTML": 0, "live doc text": 0 }, left: 1 });
    assert.equal(bad.html, "<p>b</p>");
    assert.equal(errors.length, 1);
    assert.match(errors[0], /page HTML of .* was not moved: this record can't be read/);
    // (and it is moved the next time)
    assert.deepEqual((await moveAllText(silent)).moved["page HTML"], 1);

    // (told to stop: it stops before the next batch)
    reset();
    for (let i = 0; i < 25; i++) page();
    let batches = 0;
    const stopped = await moveAllText({ ...silent, keepGoing: async () => (batches++ < 1) });
    assert.deepEqual([stopped.stopped, stopped.moved["page HTML"]], [true, 10]);
});
