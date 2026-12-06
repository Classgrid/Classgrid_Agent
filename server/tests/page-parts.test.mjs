// A long page is published in parts (services/page-parts.service.js). Storage and the publisher are stand-ins.
//   - a page sent whole is published as before, with nothing kept
//   - a 1,000-line page sent in three parts is joined exactly and published once, with its last part
//   - the title, who may see it and the page it replaces may come with any part
//   - a page sent whole that ends before </html> is not published: the model is told to send it in parts
//   - a last part that does not finish the page keeps the draft, so only the missing end is sent
//   - a draft belongs to the person who started it; an unknown or old draft says so; too big is refused
//   - parts are joined on line ends
import test from "node:test";
import assert from "node:assert/strict";
import { publishPageInParts, looksCutOff, joinParts, SEND_IN_PARTS, MAX_PARTS, DRAFT_TTL_SECONDS } from "../src/services/page-parts.service.js";

const NIKHIL = { _id: "aaaaaaaaaaaaaaaaaaaaaaaa" };
const ASHA = { _id: "bbbbbbbbbbbbbbbbbbbbbbbb" };
function world() {
    const kept = new Map();
    const published = [];
    const redis = {
        async get(k) { return kept.has(k) ? kept.get(k).value : null; },
        async set(k, v, ex, ttl) { kept.set(k, { value: v, ex, ttl }); return "OK"; },
        async del(k) { return kept.delete(k) ? 1 : 0; },
    };
    const publish = async (user, args) => { published.push({ user: String(user._id), ...args }); return `Published "${args.title}" (version 1, private). page_id: p1\nLink: https://chat.classgrid.in/p/p1\nPut this link in your reply.`; };
    return { kept, published, redis, publish, run: (user, args) => publishPageInParts(user, args, { redis, publish }) };
}
const draftIdIn = (text) => /draft_id "([a-f0-9]+)"/.exec(text)?.[1];
// A real-looking page of exactly `lines` lines
const page = (lines) => ["<!DOCTYPE html>", "<html>", "<head><title>Nova</title></head>", "<body>", ...Array.from({ length: lines - 6 }, (_, i) => `  <p class="row">Row ${i + 1}: ${"value ".repeat(5)}</p>`), "</body>", "</html>"].join("\n");

test("a page sent whole is published as before, with nothing kept", async () => {
    const w = world();
    const out = await w.run(NIKHIL, { title: "Small", html: page(40) });
    assert.match(out, /^Published "Small"/);
    assert.equal(w.published.length, 1);
    assert.equal(w.published[0].html, page(40));
    assert.equal(w.kept.size, 0);
});

test("a 1,000-line page sent in three parts is joined exactly and published once", async () => {
    const w = world();
    const whole = page(1000);
    const lines = whole.split("\n");
    const parts = [lines.slice(0, 350).join("\n"), lines.slice(350, 700).join("\n"), lines.slice(700).join("\n")];

    const first = await w.run(NIKHIL, { title: "Nova dashboard", html: parts[0], more: true });
    assert.match(first, /^Part 1 kept \(/);
    assert.match(first, /Nothing is published yet\./);
    const id = draftIdIn(first);
    assert.ok(id, "the result gives the draft_id");
    assert.equal(w.published.length, 0);
    assert.equal([...w.kept.values()][0].ttl, DRAFT_TTL_SECONDS);

    const second = await w.run(NIKHIL, { draft_id: id, html: parts[1], more: true });
    assert.match(second, /^Part 2 kept \(/);
    assert.equal(draftIdIn(second), id);
    assert.equal(w.published.length, 0);

    const last = await w.run(NIKHIL, { draft_id: id, html: parts[2] });
    assert.match(last, /^Published "Nova dashboard"/);
    assert.match(last, /sent in 3 parts and joined/);
    assert.equal(w.published.length, 1);
    assert.equal(w.published[0].html, whole, "the published page is the page, character for character");
    assert.equal(w.published[0].html.split("\n").length, 1000);
    assert.equal(w.published[0].title, "Nova dashboard");
    assert.equal(w.kept.size, 0, "the draft is gone once its page is published");
});

test("more as the word true works, and the title, visibility and page_id may come with any part", async () => {
    const w = world();
    const lines = page(100).split("\n");
    const first = await w.run(NIKHIL, { title: "First name", html: lines.slice(0, 50).join("\n"), more: "true" });
    const id = draftIdIn(first);
    await w.run(NIKHIL, { draft_id: id, title: "Final name", visibility: "link", page_id: "p9", html: lines.slice(50).join("\n") });
    assert.equal(w.published.length, 1);
    assert.equal(w.published[0].title, "Final name");
    assert.equal(w.published[0].visibility, "link");
    assert.equal(w.published[0].page_id, "p9");
    assert.equal(w.published[0].html, page(100));
});

test("a page sent whole that ends before </html> is not published: the model is told to send it in parts", async () => {
    const w = world();
    const cut = page(900).split("\n").slice(0, 640).join("\n"); // what a call cut at the length limit leaves
    const out = await w.run(NIKHIL, { title: "Nova", html: cut });
    assert.match(out, /^FAILED to publish the page: its HTML ends before <\/html>/);
    assert.ok(out.includes(SEND_IN_PARTS));
    assert.equal(w.published.length, 0);
    // (a piece of HTML that is not a whole document is not judged: it is published as before)
    await w.run(NIKHIL, { title: "Snippet", html: "<div><h1>Hello</h1></div>" });
    assert.equal(w.published.length, 1);
});

test("a last part that does not finish the page keeps the draft, so only the missing end is sent", async () => {
    const w = world();
    const lines = page(300).split("\n");
    const id = draftIdIn(await w.run(NIKHIL, { title: "Nova", html: lines.slice(0, 150).join("\n"), more: true }));
    const notDone = await w.run(NIKHIL, { draft_id: id, html: lines.slice(150, 280).join("\n") });
    assert.match(notDone, /^Part 2 kept/);
    assert.match(notDone, /still ends before <\/html>/);
    assert.equal(w.published.length, 0);
    const done = await w.run(NIKHIL, { draft_id: id, html: lines.slice(280).join("\n") });
    assert.match(done, /^Published "Nova"/);
    assert.equal(w.published[0].html, page(300));
});

test("a draft is its owner's only, an unknown one says so, and a part needs html", async () => {
    const w = world();
    const id = draftIdIn(await w.run(NIKHIL, { title: "Mine", html: "<!DOCTYPE html>\n<html>\n<body>", more: true }));
    const other = await w.run(ASHA, { draft_id: id, html: "</body>\n</html>" });
    assert.match(other, /^FAILED to publish the page: draft [a-f0-9]+ was not found/);
    assert.equal(w.published.length, 0);
    assert.match(await w.run(NIKHIL, { draft_id: "ffffffff", html: "x" }), /was not found \(a draft is kept for one hour/);
    assert.match(await w.run(NIKHIL, { draft_id: "../../x", html: "x" }), /is not a draft_id/);
    assert.match(await w.run(NIKHIL, { title: "T", html: "   ", more: true }), /this part has no html/);
    assert.match(await w.run({}, { title: "T", html: "<p>x</p>", more: true }), /no signed-in user/);
    // (the owner can still finish it)
    assert.match(await w.run(NIKHIL, { draft_id: id, html: "</body>\n</html>" }), /^Published "Mine"/);
});

test("more parts than allowed are refused and the draft is thrown away", async () => {
    const w = world();
    let id = draftIdIn(await w.run(NIKHIL, { title: "Big", html: "<p>1</p>", more: true }));
    let out = "";
    for (let n = 2; n <= MAX_PARTS + 1; n++) out = await w.run(NIKHIL, { draft_id: id, html: `<p>${n}</p>`, more: true });
    assert.match(out, /^FAILED to publish the page: it is too big/);
    assert.equal(w.kept.size, 0);
    assert.equal(w.published.length, 0);
});

test("what counts as cut off, and how parts are joined", () => {
    assert.equal(looksCutOff("<!DOCTYPE html><html><body><p>cut"), true);
    assert.equal(looksCutOff("<html lang=\"en\"><body>x</body></html>"), false);
    assert.equal(looksCutOff("<div>just a piece</div>"), false);
    assert.equal(looksCutOff(""), false);
    assert.equal(joinParts(["a", "b"]), "a\nb");
    assert.equal(joinParts(["a\n", "b"]), "a\nb");
    assert.equal(joinParts(["a"]), "a");
    assert.equal(joinParts([]), "");
});
