// A shared link opened signed out is opened after the sign-in (afterSignIn.ts).
// Run: node --test client/src/lib/afterSignIn.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { isSharedLinkPath, rememberAfterSignIn, peekAfterSignIn, clearAfterSignIn } from "./afterSignIn.ts";

// (this tab's storage, as the browser has it)
const store = new Map();
globalThis.sessionStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
};

test("a published page and a doc are shared links, with their query", () => {
  assert.equal(isSharedLinkPath("/p/6761a0c2f4e1b2a3c4d5e6f7"), true);
  assert.equal(isSharedLinkPath("/p/abc_DEF-123?share=requests"), true);
  assert.equal(isSharedLinkPath("/docs/6761a0c2f4e1b2a3c4d5e6f7"), true);
  assert.equal(isSharedLinkPath("/docs/abc#part"), true);
});

test("any other page, another site and a broken value are not", () => {
  for (const value of ["/", "/login", "/c/studio", "/c/studio/abc", "/p", "/p/", "/docs", "/settings",
    "//evil.example/p/abc", "https://evil.example/p/abc", "/p/abc/../../login", "/p/abc\\evil", "p/abc",
    "javascript:alert(1)", "", null, undefined, 5, {}]) {
    assert.equal(isSharedLinkPath(value), false, String(value));
  }
  assert.equal(isSharedLinkPath(`/p/${"a".repeat(3000)}`), false);
});

test("a remembered link is given back until it is cleared", () => {
  store.clear();
  rememberAfterSignIn("/p/abc?share=requests", 1000);
  assert.equal(peekAfterSignIn(2000), "/p/abc?share=requests");
  assert.equal(peekAfterSignIn(3000), "/p/abc?share=requests");
  clearAfterSignIn();
  assert.equal(peekAfterSignIn(4000), null);
});

test("a page that is not a shared link is never remembered", () => {
  store.clear();
  rememberAfterSignIn("/c/studio/abc", 1000);
  rememberAfterSignIn("https://evil.example/p/abc", 1000);
  assert.equal(store.size, 0);
  assert.equal(peekAfterSignIn(2000), null);
});

test("a link asked for more than an hour ago is not opened", () => {
  store.clear();
  rememberAfterSignIn("/docs/abc", 0);
  assert.equal(peekAfterSignIn(60 * 60 * 1000), "/docs/abc");
  assert.equal(peekAfterSignIn(60 * 60 * 1000 + 1), null);
});

test("something else saved under the name is not opened", () => {
  store.clear();
  store.set("cg_after_sign_in", JSON.stringify({ path: "//evil.example", at: 1000 }));
  assert.equal(peekAfterSignIn(2000), null);
  store.set("cg_after_sign_in", "not json");
  assert.equal(peekAfterSignIn(2000), null);
});

test("storage that is blocked breaks nothing", () => {
  globalThis.sessionStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  rememberAfterSignIn("/p/abc", 1000);
  assert.equal(peekAfterSignIn(2000), null);
  clearAfterSignIn();
});
