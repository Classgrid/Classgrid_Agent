// The website's sign-in lasts a year; the desktop app, the editors and the super admin dashboard keep their own times
import test from "node:test";
import assert from "node:assert/strict";
import { fromWebsite, signInLifetime, signInCookieMs } from "../src/utils/sign-in-lifetime.js";

const DAY_MS = 24 * 60 * 60 * 1000;

test("a request from the chat website is the website", () => {
    assert.equal(fromWebsite({ origin: "https://chat.classgrid.in" }), true);
    assert.equal(fromWebsite({ origin: "https://classgrid.in" }), true);
    assert.equal(fromWebsite({ origin: "https://app.classgrid.in" }), true);
});

test("with no Origin the page's own address (Referer) says it", () => {
    assert.equal(fromWebsite({ referer: "https://chat.classgrid.in/login?next=%2Fp%2Fabc" }), true);
    assert.equal(fromWebsite({ origin: "", referer: "https://chat.classgrid.in/" }), true);
});

test("the desktop app, an editor, another site and no address at all are not the website", () => {
    assert.equal(fromWebsite({ origin: "http://localhost:47821" }), false);
    assert.equal(fromWebsite({ origin: "vscode-webview://abc" }), false);
    assert.equal(fromWebsite({ origin: "https://evil.example" }), false);
    assert.equal(fromWebsite({ origin: "https://classgrid.in.evil.example" }), false);
    assert.equal(fromWebsite({ origin: "https://notclassgrid.in" }), false);
    assert.equal(fromWebsite({}), false);
    assert.equal(fromWebsite(), false);
});

test("the super admin dashboard keeps its own time", () => {
    assert.equal(fromWebsite({ origin: "https://superadmin.classgrid.in" }), false);
    assert.equal(fromWebsite({ oauthState: { host: "superadmin.classgrid.in" } }), false);
});

test("a Google or GitHub sign-in is read from its own state, never from the address it comes back from", () => {
    assert.equal(fromWebsite({ referer: "https://accounts.google.com/", oauthState: { host: "chat.classgrid.in" } }), true);
    assert.equal(fromWebsite({ origin: "https://chat.classgrid.in", oauthState: { host: "localhost" } }), false);
    assert.equal(fromWebsite({ oauthState: { host: "chat.classgrid.in", desktop: true } }), false);
    assert.equal(fromWebsite({ oauthState: { host: "" } }), false);
    assert.equal(fromWebsite({ oauthState: {} }), false);
});

test("the website and the phone app: a year, whatever Remember Me says", () => {
    assert.equal(signInLifetime({ website: true }), "365d");
    assert.equal(signInLifetime({ website: true, rememberMe: true }), "365d");
    assert.equal(signInLifetime({ mobileApp: true }), "365d");
});

test("everything else as before: Remember Me 7 days, else 24 hours", () => {
    assert.equal(signInLifetime({ rememberMe: true }), "7d");
    assert.equal(signInLifetime({}), "24h");
    assert.equal(signInLifetime(), "24h");
});

test("the cookie lasts as long as the token", () => {
    assert.equal(signInCookieMs({ website: true }), 365 * DAY_MS);
    assert.equal(signInCookieMs({ mobileApp: true }), 365 * DAY_MS);
    assert.equal(signInCookieMs({ rememberMe: true }), 7 * DAY_MS);
    assert.equal(signInCookieMs({}), DAY_MS);
});
