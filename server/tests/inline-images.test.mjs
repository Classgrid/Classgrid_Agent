// Desktop app and extension pictures sent inside the chat request (utils/inline-images.js). How many one message may
// carry is the plan's files_per_message (the chat controller checks it next); a fixed 6 here dropped the 7th to 15th
// picture on Max without a word (owner, 2026-11-27: "I sent all 15, it only got 6").
// A picture too big to be handed to a model (over 3.75 MB, the model helpers' size) is never left out without a word
// (owner, 2026-12-08): a fixed 5 MB here dropped it, and one between 3.75 MB and 5 MB was skipped by the model
// helpers. It keeps its placeholder, is marked tooBig, is not given to a model, and the AI is told its name and size.
// Run: node --test tests/inline-images.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { takeInlineImages, withInlineImages, tooBigPicturesNote, inlineImageBytes, INLINE_IMAGE_PREFIX, MAX_MODEL_IMAGE_BYTES } from "../src/utils/inline-images.js";

const pic = (i) => `data:image/png;base64,${Buffer.from(`picture ${i}`).toString("base64")}`;
const picOf = (bytes, fill = 7) => `data:image/png;base64,${Buffer.alloc(bytes, fill).toString("base64")}`;
const MB = 1024 * 1024;

test("all 15 pictures of a message are kept, each as its placeholder", () => {
    const body = { attachments: Array.from({ length: 15 }, (_, i) => ({ url: pic(i), name: `s${i}.png`, mimeType: "image/png" })) };
    const images = takeInlineImages(body, { allowed: true });
    assert.equal(images.length, 15);
    assert.equal(body.attachments.length, 15, "none dropped from the message");
    assert.ok(body.attachments.every((a) => a.url.startsWith(INLINE_IMAGE_PREFIX)));
    assert.equal(body.fileUrls.length, 15);
});

test("a website request still keeps no inline picture", () => {
    const body = { attachments: [{ url: pic(1), name: "a.png" }] };
    assert.deepEqual(takeInlineImages(body, { allowed: false }), []);
    assert.equal(body.attachments.length, 0);
});

test("the size a model is handed is the model helpers' 3.75 MB", () => {
    assert.equal(MAX_MODEL_IMAGE_BYTES, Math.floor(3.75 * MB));
});

test("a picture a model can be handed is not marked, and nothing is said about it", () => {
    const body = { attachments: [{ url: picOf(MAX_MODEL_IMAGE_BYTES), name: "fits.png" }] };
    const images = takeInlineImages(body, { allowed: true });
    assert.equal(images.length, 1);
    assert.equal(inlineImageBytes(images[0]), MAX_MODEL_IMAGE_BYTES);
    assert.equal("tooBig" in images[0], false);
    assert.equal(withInlineImages(body.attachments, images).length, 1);
    assert.equal(tooBigPicturesNote(images), "");
    assert.equal(tooBigPicturesNote([]), "");
    assert.equal(tooBigPicturesNote(null), "");
});

test("a picture between 3.75 MB and 5 MB is kept, marked too big, not given to a model, and the AI is told", () => {
    const body = { attachments: [{ url: picOf(4 * MB), name: "scan.png" }, { url: pic(1), name: "small.png" }] };
    const images = takeInlineImages(body, { allowed: true });
    assert.equal(images.length, 2, "both are pictures of the message");
    assert.equal(body.attachments.length, 2, "none dropped from the message");
    assert.ok(body.attachments.every((a) => a.url.startsWith(INLINE_IMAGE_PREFIX)), "no base64 left in the message");
    assert.equal(body.fileUrls.length, 2);
    const [big, small] = images;
    assert.equal(big.tooBig, true);
    assert.equal(small.tooBig, undefined);
    // Only the small one goes to a model
    const forModel = withInlineImages(body.attachments, images);
    assert.deepEqual(forModel.map((a) => a.name), ["small.png"]);
    // The AI reads the big one's name and size, and what to tell the person
    const note = tooBigPicturesNote(images);
    assert.match(note, /^\n\(This picture was too big to be read/);
    assert.match(note, /scan\.png \(4\.0 MB\)/);
    assert.match(note, /up to 3\.75 MB/);
    assert.match(note, /Tell the user/);
    assert.doesNotMatch(note, /small\.png/);
    assert.doesNotMatch(note, /base64/);
});

test("a picture over the old 5 MB is not dropped any more: its size is there for the plan's upload check", () => {
    const body = { attachments: [{ url: picOf(6 * MB), name: "photo.png" }, { url: picOf(7 * MB, 9), name: "poster.png" }] };
    const images = takeInlineImages(body, { allowed: true });
    assert.equal(images.length, 2);
    assert.equal(body.attachments.length, 2);
    assert.ok(images.every((i) => i.tooBig === true));
    // (what the chat controller asks the plan about: the largest picture's real size)
    assert.equal(Math.max(...images.map(inlineImageBytes)), 7 * MB);
    assert.deepEqual(withInlineImages(body.attachments, images), [], "no model is handed either");
    const note = tooBigPicturesNote(images);
    assert.match(note, /^\n\(These pictures were too big to be read/);
    assert.match(note, /photo\.png \(6\.0 MB\), poster\.png \(7\.0 MB\)/);
});

test("what is not a picture is still left out", () => {
    const body = { attachments: [{ url: `data:application/pdf;base64,${Buffer.from("x").toString("base64")}`, name: "a.pdf" }, { url: pic(2), name: "b.png" }] };
    const images = takeInlineImages(body, { allowed: true });
    assert.equal(images.length, 1);
    assert.deepEqual(body.attachments.map((a) => a.name), ["b.png"]);
});
