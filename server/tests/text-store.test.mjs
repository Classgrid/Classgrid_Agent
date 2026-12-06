// Big text is kept in file storage, not in the database (services/text-store.service.js; owner, 2026-12-07: "take
// all to R2"). Storage itself is a stand-in in memory here, so nothing leaves the test.
//   - a text put in storage comes back the same, letter for letter, in any language
//   - its key says what it is and whose, and ends in 32 random letters; every put is a new object
//   - it is stored as plain text, never as a web page
//   - only our own keys are ever read or deleted: any other key in storage is refused without asking storage
//   - deleting never throws; putting and reading say so when storage does not answer
// Run: node --experimental-test-module-mocks --test tests/text-store.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const objects = new Map();
const sent = [];
let down = false;
const r2Client = {
    async send(command) {
        const name = command.constructor.name;
        const { Bucket, Key, Body, ContentType } = command.input;
        sent.push({ name, Bucket, Key, ContentType });
        if (down) throw new Error("storage does not answer");
        if (name === "PutObjectCommand") { objects.set(Key, Buffer.from(Body)); return {}; }
        if (name === "GetObjectCommand") {
            if (!objects.has(Key)) throw Object.assign(new Error("The specified key does not exist."), { name: "NoSuchKey" });
            const bytes = objects.get(Key);
            return { Body: { transformToString: async (encoding) => bytes.toString(encoding) } };
        }
        if (name === "DeleteObjectCommand") { objects.delete(Key); return {}; }
        throw new Error(`unexpected command ${name}`);
    },
};
mock.module("../src/config/r2Client.js", { namedExports: { r2Client, R2_BUCKET_NAME: "test-bucket" } });
const { putText, getText, dropText, isTextKey, textBytes } = await import("../src/services/text-store.service.js");

const PAGE = "aaaaaaaaaaaaaaaaaaaaaaaa";
const DOC = "BBBBBBBBBBBBBBBBBBBBBBBB";

test("a text put in storage comes back the same, and its key says what it is and whose", async () => {
    const html = "<!DOCTYPE html>\n<html><body><h1>नमस्ते 👋</h1></body></html>\n";
    const kept = await putText("page", PAGE, html);
    assert.match(kept.key, new RegExp(`^page-html/${PAGE}/[a-z0-9]+-[a-f0-9]{32}\\.html$`));
    assert.equal(kept.bytes, Buffer.byteLength(html, "utf8"));
    assert.ok(kept.bytes > html.length, "the size is in bytes, not letters");
    assert.equal(await getText(kept.key), html);
    assert.equal(isTextKey(kept.key), true);
    // (as plain text, in our bucket: a browser given the object would show it, never run it as a page)
    assert.deepEqual(sent[0], { name: "PutObjectCommand", Bucket: "test-bucket", Key: kept.key, ContentType: "text/plain; charset=utf-8" });

    const source = await putText("video", PAGE, "<p>scene</p>");
    assert.match(source.key, new RegExp(`^video-source/${PAGE}/[a-z0-9]+-[a-f0-9]{32}\\.html$`));
    const text = await putText("doc", DOC, "# Plan");
    assert.match(text.key, /^doc-text\/b{24}\/[a-z0-9]+-[a-f0-9]{32}\.md$/, "the id is written in small letters");
    assert.equal(await getText(text.key), "# Plan");
    // (an empty text is a text too)
    const empty = await putText("doc", DOC, "");
    assert.deepEqual([empty.bytes, await getText(empty.key)], [0, ""]);
    assert.equal(textBytes("नम"), 6);
});

test("every put is a new object: the one before is never written over", async () => {
    const first = await putText("page", PAGE, "version 1");
    const second = await putText("page", PAGE, "version 2");
    assert.notEqual(first.key, second.key);
    assert.deepEqual([await getText(first.key), await getText(second.key)], ["version 1", "version 2"]);
});

test("only our own keys are read or deleted; any other key in storage is refused without asking storage", async () => {
    objects.set("assets/photo.png", Buffer.from("a picture"));
    objects.set(`${PAGE}/profile.jpg`, Buffer.from("a profile photo"));
    const others = ["assets/photo.png", `${PAGE}/profile.jpg`, `page-html/${PAGE}/../../assets/photo.png`, `page-html/${PAGE}/abc.html`, "", null, undefined, 7,
        `page-html/${PAGE}/mx1-${"a".repeat(32)}.html/more`, `/page-html/${PAGE}/mx1-${"a".repeat(32)}.html`];
    const before = sent.length;
    for (const key of others) {
        assert.equal(isTextKey(key), false, String(key));
        await assert.rejects(getText(key), /not the key of a stored text/);
    }
    assert.equal(await dropText(others), 0);
    assert.equal(await dropText(), 0);
    assert.equal(sent.length, before, "storage was never asked");
    assert.equal(objects.has("assets/photo.png"), true);
    assert.equal(objects.has(`${PAGE}/profile.jpg`), true);
});

test("deleting takes a list or single keys, each once, and answers how many went", async () => {
    const a = await putText("doc", DOC, "a");
    const b = await putText("doc", DOC, "b");
    const c = await putText("doc", DOC, "c");
    assert.equal(await dropText([a.key, b.key, a.key], undefined, "assets/photo.png"), 2);
    assert.deepEqual([objects.has(a.key), objects.has(b.key), objects.has(c.key)], [false, false, true]);
    assert.equal(await dropText(c.key), 1);
    await assert.rejects(getText(c.key), /does not exist/);
});

test("when storage does not answer: putting and reading say so, deleting never throws", async () => {
    const kept = await putText("page", PAGE, "still here");
    const count = objects.size;
    down = true;
    try {
        await assert.rejects(putText("page", PAGE, "new"), /storage does not answer/);
        await assert.rejects(getText(kept.key), /storage does not answer/);
        assert.equal(await dropText(kept.key), 0);
    } finally {
        down = false;
    }
    assert.equal(objects.size, count, "nothing was added or lost");
    assert.equal(await getText(kept.key), "still here");
});

test("a text needs a kind we know and the id of its page or doc", async () => {
    await assert.rejects(putText("song", PAGE, "x"), /unknown kind/);
    await assert.rejects(putText("page", "../etc", "x"), /needs the id/);
    await assert.rejects(putText("page", "", "x"), /needs the id/);
    await assert.rejects(putText("page", undefined, "x"), /needs the id/);
});
