// The PNG check of the artifact image copy (imageClipboard.ts).
// Run: node --test client/src/features/share-pages/imageClipboard.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { COPY_TIMEOUT_MS, IMAGE_CLIPBOARD_SCRIPT, MAX_CLIPBOARD_IMAGE, MAX_CLIPBOARD_SIDE, pngSize, readClipboardImage } from "./imageClipboard.ts";

/** A PNG header: signature, IHDR of 13 bytes, the width and height, then some filler. */
function png(width, height, extra = 40) {
  const bytes = new Uint8Array(33 + extra);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  bytes.set([0, 0, 0, 13], 8);
  bytes.set([73, 72, 68, 82], 12);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  bytes[24] = 8; // bit depth
  bytes[25] = 6; // colour type
  return bytes;
}
const buffer = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

test("a real PNG's size is read from its IHDR", () => {
  assert.deepEqual(pngSize(png(1200, 630)), { width: 1200, height: 630 });
  assert.deepEqual(pngSize(png(1, 1)), { width: 1, height: 1 });
  assert.deepEqual(pngSize(png(MAX_CLIPBOARD_SIDE, MAX_CLIPBOARD_SIDE)), { width: MAX_CLIPBOARD_SIDE, height: MAX_CLIPBOARD_SIDE });
});

test("not a PNG, or a broken one, is refused", () => {
  assert.equal(pngSize(new Uint8Array(0)), null);
  assert.equal(pngSize(png(10, 10).slice(0, 20)), null);
  const jpeg = png(10, 10);
  jpeg[0] = 255;
  assert.equal(pngSize(jpeg), null);
  const notIhdr = png(10, 10);
  notIhdr[12] = 74; // 'I' -> 'J'
  assert.equal(pngSize(notIhdr), null);
  const wrongLength = png(10, 10);
  wrongLength[11] = 12;
  assert.equal(pngSize(wrongLength), null);
  assert.equal(pngSize(png(0, 10)), null);
  assert.equal(pngSize(png(10, 0)), null);
  assert.equal(pngSize(png(MAX_CLIPBOARD_SIDE + 1, 10)), null);
  assert.equal(pngSize(png(10, MAX_CLIPBOARD_SIDE + 1)), null);
});

test("a copy request from the page is checked whole", () => {
  const ok = readClipboardImage({ __cg: "copy-png", id: 3, buffer: buffer(png(800, 600)) });
  assert.ok(ok);
  assert.equal(ok.id, 3);
  assert.equal(ok.width, 800);
  assert.equal(ok.height, 600);
  assert.equal(ok.blob.type, "image/png");
  assert.equal(ok.blob.size, 33 + 40);
});

test("anything else is not a copy request", () => {
  const good = buffer(png(10, 10));
  assert.equal(readClipboardImage(null), null);
  assert.equal(readClipboardImage("copy-png"), null);
  assert.equal(readClipboardImage({ __cg: "copy-png", id: 1 }), null);
  assert.equal(readClipboardImage({ __cg: "copy-png", id: 1, buffer: new Uint8Array(40) }), null);
  assert.equal(readClipboardImage({ __cg: "copy-png", id: 1, buffer: "x" }), null);
  assert.equal(readClipboardImage({ __cg: "other", id: 1, buffer: good }), null);
  assert.equal(readClipboardImage({ __cg: "copy-png", id: 0, buffer: good }), null);
  assert.equal(readClipboardImage({ __cg: "copy-png", id: -2, buffer: good }), null);
  assert.equal(readClipboardImage({ __cg: "copy-png", id: 1.5, buffer: good }), null);
  assert.equal(readClipboardImage({ __cg: "copy-png", id: "1", buffer: good }), null);
  // a PNG that is not a PNG
  assert.equal(readClipboardImage({ __cg: "copy-png", id: 1, buffer: buffer(new Uint8Array(64)) }), null);
  // too big
  const huge = new Uint8Array(MAX_CLIPBOARD_IMAGE + 1);
  huge.set(png(10, 10));
  assert.equal(readClipboardImage({ __cg: "copy-png", id: 1, buffer: buffer(huge) }), null);
});

test("the page's script keeps the native clipboard methods and only takes one PNG", () => {
  // the wrapper is put on the existing clipboard object, never a new one, and read/readText/writeText are untouched
  assert.match(IMAGE_CLIPBOARD_SCRIPT, /var nativeWrite=clip&&typeof clip\.write==='function'\?clip\.write:null;/);
  assert.match(IMAGE_CLIPBOARD_SCRIPT, /Object\.defineProperty\(clip,'write'/);
  assert.doesNotMatch(IMAGE_CLIPBOARD_SCRIPT, /readText|read:|clipboard-read/);
  // anything that is not exactly one PNG goes to the browser's own write
  assert.match(IMAGE_CLIPBOARD_SCRIPT, /if\(nativeWrite\)return Promise\.resolve\(nativeWrite\.call\(clip,items\)\)/);
  // the explicit way is its own function
  assert.match(IMAGE_CLIPBOARD_SCRIPT, /window\.classgrid\.copyImage=function\(blob\)/);
  // one request at a time, matched by id, and the same 45 s as the host
  assert.match(IMAGE_CLIPBOARD_SCRIPT, /if\(pending\)return reject\(new Error\('A copy is already in progress\.'\)\)/);
  assert.match(IMAGE_CLIPBOARD_SCRIPT, /if\(!pending\|\|pending\.id!==id\)return;/);
  assert.match(IMAGE_CLIPBOARD_SCRIPT, /45000/);
  assert.equal(COPY_TIMEOUT_MS, 45000);
  assert.match(IMAGE_CLIPBOARD_SCRIPT, /16777216/);
  assert.equal(MAX_CLIPBOARD_IMAGE, 16 * 1024 * 1024);
  // no clipboard read delegation anywhere in the script
  assert.doesNotMatch(IMAGE_CLIPBOARD_SCRIPT, /navigator\.clipboard\.read\b/);
});

/** The page's script run against a fake page: a native clipboard, a parent that records messages. */
function page() {
  const sent = [];
  const listeners = [];
  const nativeWrite = function (items) { return Promise.resolve("native:" + items.length); };
  const clipboard = { write: nativeWrite, read: () => Promise.resolve([]), readText: () => Promise.resolve(""), writeText: () => Promise.resolve() };
  const sandbox = {
    navigator: { clipboard, userActivation: { isActive: true } },
    window: {},
    parent: { postMessage: (m, origin, transfer) => sent.push({ m, origin, transfer }) },
    addEventListener: (name, fn) => listeners.push({ name, fn }),
    setTimeout, clearTimeout, Promise, Blob, Error, Object, Array, String, console,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(IMAGE_CLIPBOARD_SCRIPT, sandbox);
  const answer = (id, ok, error) => listeners.filter((l) => l.name === "message").forEach((l) => l.fn({ source: sandbox.parent, data: { __cg: "copy-png-result", id, ok, error } }));
  return { sandbox, clipboard, nativeWrite, sent, answer };
}
const pngBlob = (bytes = png(4, 4)) => new Blob([bytes], { type: "image/png" });

test("the native clipboard object and its other methods are kept as they were", async () => {
  const p = page();
  assert.equal(p.sandbox.navigator.clipboard, p.clipboard);
  assert.equal(typeof p.clipboard.read, "function");
  assert.equal(typeof p.clipboard.readText, "function");
  assert.equal(typeof p.clipboard.writeText, "function");
  assert.equal(await p.clipboard.writeText(), undefined); // the native one, untouched
  assert.notEqual(p.clipboard.write, p.nativeWrite); // wrapped, not replaced by a new object
});

test("only exactly one PNG is taken; anything else goes to the browser's own write", async () => {
  const p = page();
  const text = { types: ["text/plain"], getType: () => Promise.resolve(new Blob(["hi"], { type: "text/plain" })) };
  assert.equal(await p.clipboard.write([text]), "native:1");
  assert.equal(p.sent.length, 0);
  const two = { types: ["image/png", "text/plain"], getType: () => Promise.resolve(pngBlob()) };
  assert.equal(await p.clipboard.write([two]), "native:1");
  assert.equal(p.sent.length, 0);
  // and the explicit way refuses them instead of guessing
  await assert.rejects(() => p.sandbox.classgrid.copyImage(new Blob(["x"], { type: "image/jpeg" })), /Only one PNG/);
});

test("one PNG is asked of the host, matched by id, one at a time", async () => {
  const p = page();
  const item = { types: ["image/png"], getType: () => Promise.resolve(pngBlob()) };
  const first = p.clipboard.write([item]);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(p.sent.length, 1);
  assert.equal(p.sent[0].m.__cg, "copy-png");
  assert.equal(p.sent[0].origin, "*");
  assert.equal(p.sent[0].transfer.length, 1);
  // a second copy while the first waits is refused, not queued
  await assert.rejects(() => p.clipboard.write([item]), /already in progress/);
  assert.equal(p.sent.length, 1);
  // an answer for another id settles nothing
  p.answer(p.sent[0].m.id + 1, true);
  // the right id settles it
  p.answer(p.sent[0].m.id, true);
  await first;
  // and the explicit way works on its own afterwards
  const second = p.sandbox.classgrid.copyImage(pngBlob());
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(p.sent.length, 2);
  p.answer(p.sent[1].m.id, false, "Clipboard permission denied.");
  await assert.rejects(() => second, /Clipboard permission denied/);
});

test("a copy with no click behind it, or a PNG over 16 MB, is refused before it is sent", async () => {
  const p = page();
  p.sandbox.navigator.userActivation.isActive = false;
  await assert.rejects(() => p.sandbox.classgrid.copyImage(pngBlob()), /Click Copy image/);
  p.sandbox.navigator.userActivation.isActive = true;
  const big = new Blob([new Uint8Array(MAX_CLIPBOARD_IMAGE + 1)], { type: "image/png" });
  await assert.rejects(() => p.sandbox.classgrid.copyImage(big), /at most 16 MB/);
  assert.equal(p.sent.length, 0);
});
