// A database that can't be reached must not sign people out (owner, 2026-12-08; middleware/auth.middleware.js
// isAuthenticated). The apps take any 401 as "this sign-in is dead" and throw the sign-in away (the phone clears the
// token, the account and the chats kept for offline). Everything in the middleware shared one catch that answered 401
// "Token invalid", so a few seconds without the database signed people out although their token was fine.
// Checked here:
//   - a token that is bad itself (broken, signed with another secret, expired, not valid yet): 401 "Token invalid",
//     and the database is not even asked; so is a missing token, and a refused sign-in's ticket
//   - a good token while the check can't be made (the database connection fails, the user row's read times out or
//     throws, the "log in as" read throws, anything unexpected): 503 with code SESSION_CHECK_FAILED, in the very words
//     the sign-in check already uses (user-session.service.js sessionCheckAnswer); the request does not go on
//   - a database that DID answer keeps its 401: the user row is gone, the person acted as is gone, the sign-in was
//     logged out; and a token whose id is no id at all (it names nobody)
//   - the normal path still goes on to the route, with the person on the request
//   - the log line is kept
// The database, Redis and the sign-in rows are stand-ins: nothing real is read.
// Run: node --experimental-test-module-mocks --test tests/auth-database-away.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

const SECRET = "test-secret";
process.env.JWT_SECRET = SECRET;

// ── The database ──
let connectFails = null; // an Error: the connection can't be made
let connects = 0;
mock.module("../config/db.js", { defaultExport: async () => { connects++; if (connectFails) throw connectFails; } });

const rows = new Map(); // user id -> row
let userRead = null; // (id) => row | null, or throws: replaces the plain read below
let userReads = 0;
// (a query that can be chained and waited for, like the real one)
const query = (run) => { const q = { select: () => q, maxTimeMS: () => q, lean: () => q, exec: () => run(), then: (ok, bad) => run().then(ok, bad) }; return q; };
mock.module("../src/models/User.js", {
    defaultExport: {
        findById: (id) => query(async () => { userReads++; return userRead ? userRead(id) : (rows.get(String(id)) || null); }),
        hydrate: (row) => ({ ...row }),
        updateOne: async () => ({}),
    },
});
mock.module("../src/models/SystemSettings.js", { defaultExport: { findOne: () => query(async () => null) } });
mock.module("../src/models/Organization.js", { defaultExport: { findById: () => query(async () => ({ status: "active" })) } });

// ── The sign-in rows and Redis (the real service, on stand-ins) ──
const { setSessionDeps, sessionCheckAnswer } = await import("../src/services/user-session.service.js");
const kept = new Map();
const fakeRedis = {
    status: "ready",
    get: async (k) => (kept.has(k) ? kept.get(k) : null),
    set: async (k, v, ...args) => { if (args.includes("NX") && kept.has(k)) return null; kept.set(k, v); return "OK"; },
    del: async (k) => (kept.delete(k) ? 1 : 0),
};
setSessionDeps({
    redis: fakeRedis, secret: () => SECRET, now: () => Date.now(), deviceLimit: async () => null,
    store: { find: async () => null, seen: async () => {}, setInfo: async () => {}, byLegacy: async () => null },
});

const { isAuthenticated, forgetAuthUser } = await import("../src/middleware/auth.middleware.js");

// What the session check answers when it couldn't be made: the one wording, taken from where it is written
const NOT_CHECKED = sessionCheckAnswer("error");

const ID = (n) => String(n).padStart(24, "0");
const person = (n, more = {}) => ({ _id: ID(n), email: `p${n}@example.com`, role: "user", status: "active", organization_id: null, metadata: { whatsappSkipped: true }, ...more });
// A sign-in token as the server signs it: the person's id, and the sign-in's sid (marked "ok" in Redis)
const tokenOf = (n, more = {}, opts = { expiresIn: "1h" }) => {
    kept.set(`usess:sid-${n}`, "ok");
    return jwt.sign({ id: ID(n), role: "user", sid: `sid-${n}`, ...more }, SECRET, opts);
};

// One request through the middleware: what it answered, and whether it went on to the route
async function ask(token, { cookie = false } = {}) {
    const req = { headers: cookie || !token ? {} : { authorization: `Bearer ${token}` }, cookies: cookie ? { token } : {}, originalUrl: "/api/ai/plan/overview" };
    const res = {
        statusCode: null, body: null, headers: {},
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
        setHeader(k, v) { this.headers[k] = v; },
    };
    let went = 0;
    await isAuthenticated(req, res, () => { went++; });
    return { status: res.statusCode, body: res.body, went, req };
}

const fresh = (t) => {
    connectFails = null; userRead = null; connects = 0; userReads = 0; rows.clear();
    for (let n = 1; n <= 30; n++) forgetAuthUser(ID(n));
    return t.mock.method(console, "error", () => {});
};

test("a token that is bad itself is a 401, and the database is not asked", async (t) => {
    fresh(t);
    rows.set(ID(1), person(1));
    const cases = {
        broken: "not-a-token",
        "signed with another secret": jwt.sign({ id: ID(1), role: "user" }, "someone-else's-secret", { expiresIn: "1h" }),
        expired: jwt.sign({ id: ID(1), role: "user", iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 }, SECRET),
        "not valid yet": jwt.sign({ id: ID(1), role: "user" }, SECRET, { notBefore: "1h", expiresIn: "2h" }),
    };
    for (const [what, token] of Object.entries(cases)) {
        const got = await ask(token);
        assert.equal(got.status, 401, what);
        assert.deepEqual(got.body, { message: "Token invalid" }, what);
        assert.equal(got.went, 0, what);
    }
    assert.equal(connects, 0, "the token is checked before the database is touched");
    assert.equal(userReads, 0);
});

test("a bad token stays a 401 while the database is away too", async (t) => {
    fresh(t);
    connectFails = new Error("connect ECONNREFUSED");
    userRead = () => { throw new Error("database down"); };
    const expired = jwt.sign({ id: ID(2), role: "user", iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 }, SECRET);
    assert.equal((await ask(expired)).status, 401);
    assert.equal((await ask("garbage")).status, 401);
});

test("no token, and a refused sign-in's ticket: 401 as before", async (t) => {
    fresh(t);
    const none = await ask(null);
    assert.equal(none.status, 401);
    assert.deepEqual(none.body, { message: "Not authenticated" });
    const ticket = await ask(jwt.sign({ purpose: "device_limit", uid: ID(3) }, SECRET, { expiresIn: "10m" }));
    assert.equal(ticket.status, 401);
    assert.deepEqual(ticket.body, { message: "Token invalid" });
    assert.equal(connects, 0);
});

test("a good token while the database can't be connected: 503 SESSION_CHECK_FAILED, never a 401", async (t) => {
    fresh(t);
    rows.set(ID(4), person(4));
    connectFails = new Error("connect ETIMEDOUT");
    const got = await ask(tokenOf(4));
    assert.equal(got.status, 503);
    assert.equal(got.body.code, "SESSION_CHECK_FAILED");
    assert.deepEqual(got.body, NOT_CHECKED.body, "the session check's own words, not a second wording");
    assert.deepEqual(got.body, { message: "Couldn't check your sign-in. Try again in a moment.", code: "SESSION_CHECK_FAILED" });
    assert.equal(got.went, 0, "the request does not go on");
    // (the same from the cookie the website sends)
    assert.equal((await ask(tokenOf(4), { cookie: true })).status, 503);
});

test("a good token while the user row's read fails or times out: 503 SESSION_CHECK_FAILED", async (t) => {
    fresh(t);
    for (const [n, failure] of [
        [5, new Error("operation exceeded time limit")],
        [6, new Error("Operation `users.findOne()` buffering timed out after 10000ms")],
        [7, Object.assign(new Error("connection pool cleared"), { name: "MongoNetworkError" })],
    ]) {
        userRead = () => { throw failure; };
        const got = await ask(tokenOf(n));
        assert.equal(got.status, 503, failure.message);
        assert.deepEqual(got.body, NOT_CHECKED.body, failure.message);
        assert.equal(got.went, 0);
    }
    // The database is back: the same person's next request goes through (a failed read is not kept)
    userRead = null;
    rows.set(ID(5), person(5));
    const back = await ask(tokenOf(5));
    assert.equal(back.status, null);
    assert.equal(back.went, 1);
});

test("support's \"log in as\" token while its read fails: 503 SESSION_CHECK_FAILED", async (t) => {
    fresh(t);
    userRead = () => { throw new Error("database down"); };
    const got = await ask(jwt.sign({ id: ID(8), actingAs: ID(9), role: "super_admin", impersonation: true }, SECRET, { expiresIn: "1h" }));
    assert.equal(got.status, 503);
    assert.deepEqual(got.body, NOT_CHECKED.body);
    assert.equal(got.went, 0);
});

test("anything unexpected after a good token: 503, not a 401", async (t) => {
    fresh(t);
    userRead = () => { throw new TypeError("Cannot read properties of undefined"); };
    const got = await ask(tokenOf(10));
    assert.equal(got.status, 503);
    assert.equal(got.body.code, "SESSION_CHECK_FAILED");
});

test("a database that answered \"no such user\" is still a 401", async (t) => {
    fresh(t);
    const gone = await ask(tokenOf(11)); // (no row for this id)
    assert.equal(gone.status, 401);
    assert.deepEqual(gone.body, { message: "User no longer exists" });
    assert.equal(gone.went, 0);
    assert.equal(userReads, 1, "the database was asked and answered");
    const actedAsGone = await ask(jwt.sign({ id: ID(12), actingAs: ID(13), role: "super_admin", impersonation: true }, SECRET, { expiresIn: "1h" }));
    assert.equal(actedAsGone.status, 401);
    assert.deepEqual(actedAsGone.body, { message: "Impersonated user no longer exists" });
});

test("a sign-in that was logged out is still a 401", async (t) => {
    fresh(t);
    rows.set(ID(14), person(14));
    const token = tokenOf(14);
    kept.set("usess:sid-14", "revoked");
    const got = await ask(token);
    assert.equal(got.status, 401);
    assert.deepEqual(got.body, { message: "Token invalid" });
});

test("a token whose id is no id at all names nobody: 401", async (t) => {
    fresh(t);
    // (what the real read does with such an id: it refuses it itself, before the database is asked)
    userRead = (id) => { throw new mongoose.Error.CastError("ObjectId", id, "_id"); };
    const got = await ask(jwt.sign({ id: "abc", role: "user" }, SECRET, { expiresIn: "1h" }));
    assert.equal(got.status, 401);
    assert.deepEqual(got.body, { message: "Token invalid" });
});

test("the normal path goes on to the route with the person on the request", async (t) => {
    fresh(t);
    rows.set(ID(15), person(15));
    const got = await ask(tokenOf(15, { organizationId: "org-1" }));
    assert.equal(got.status, null, "nothing was answered by the middleware");
    assert.equal(got.went, 1, "next() was called once");
    assert.equal(got.req.user._id, ID(15));
    assert.equal(got.req.user.email, "p15@example.com");
    assert.equal(got.req.isImpersonating, false);
    assert.equal(got.req.authSid, "sid-15");
    assert.equal(got.req.effectiveOrganizationId, "org-1");
    assert.equal(connects, 1);
});

test("the log line is kept for both kinds of failure", async (t) => {
    const logged = fresh(t);
    await ask("garbage");
    assert.equal(logged.mock.calls.at(-1).arguments[0], "Auth Middleware Error:");
    connectFails = new Error("connect ETIMEDOUT");
    await ask(tokenOf(16));
    assert.deepEqual(logged.mock.calls.at(-1).arguments, ["Auth Middleware Error:", "connect ETIMEDOUT"]);
});
