// Which app sent a request (src/utils/client-app.js): the website (a Classgrid site in a browser, the website run
// on a developer's computer, the phone app) or the desktop app (everything else). The lists of chats and projects
// are split by it, so a wrong answer hides a chat from the place it was started in.
// Run: node --test tests/client-app.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { isWebsite, isWebsiteOrigin, isPhoneApp } from "../src/utils/client-app.js";

const from = (origin, extra = {}) => ({ headers: { ...(origin ? { origin } : {}), ...extra } });

test("Classgrid's own sites are the website", () => {
    for (const o of ["https://classgrid.in", "https://chat.classgrid.in", "https://superadmin.classgrid.in", "https://chat.classgrid.in/"]) assert.equal(isWebsite(from(o)), true, o);
});

test("the website run on a developer's computer is the website; the desktop app's own pages are not", () => {
    for (const o of ["http://localhost:5180", "http://localhost:5173", "http://127.0.0.1:5180"]) assert.equal(isWebsite(from(o)), true, o);
    // (the desktop app's screens: its own port, or the test app's; no origin at all from its main process)
    for (const o of ["http://localhost:47821", "http://localhost:47900", "http://localhost:3000", "", "https://example.com"]) assert.equal(isWebsite(from(o)), false, o || "(no origin)");
});

test("a local address is never one of Classgrid's sites for a password reset link", () => {
    for (const o of ["http://localhost:5180", "http://localhost:5173", "http://127.0.0.1:5180"]) assert.equal(isWebsiteOrigin(o), false, o);
});

test("the phone app counts as the website", () => {
    assert.equal(isPhoneApp(from("", { "x-platform-app": "android" })), true);
    assert.equal(isWebsite(from("", { "x-platform-app": "ios" })), true);
});
