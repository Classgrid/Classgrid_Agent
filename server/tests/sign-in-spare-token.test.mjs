// A dead token saved in the browser must not hide the good sign-in in the cookie (owner, 2026-12-25;
// utils/request-tokens.js, middleware/auth.middleware.js isAuthenticated).
// The website sends two tokens: the one it saved (the Bearer header) and the login cookie every site under classgrid.in
// shares. Only the header's was read, so a saved token whose sign-in had ended answered "not signed in" on every visit
// although the cookie was fine. The super admin's account could not get out of it (the chat's login page refuses that
// account), and a page shared with it never opened.
// Checked here:
//   - the order the tokens are tried in, and the token the request is signed in with
//   - the header's token dead by itself (broken, run out, its sign-in logged out, issued before a password change, a
//     person who is gone, a device ticket, an id that is no id): the request goes on with the cookie's person, and the
//     request says which token it is signed in with
//   - a header's token that is fine is used as before, whatever the cookie holds (a dead one, another person's)
//   - both dead: 401, as before; a cookie whose own sign-in was logged out lets nobody in
//   - a refusal about the account (not active) and a check that couldn't be made never fall to the cookie
// The database, Redis and the sign-in rows are stand-ins: nothing real is read.
// Run: node --experimental-test-module-mocks --test tests/sign-in-spare-token.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

const SECRET = "test-secret";
process.env.JWT_SECRET = SECRET;

// ── The database ──
let connectFails = null;
mock.module("../config/db.js", { defaultExport: async () => { if (connectFails) throw connectFails; } });

const rows = new Map(); // user id -> row
const query = (run) => { const q = { select: () => q, maxTimeMS: () => q, lean: () => q, exec: () => run(), then: (ok, bad) => run().then(ok, bad) }; return q; };
mock.module("../src/models/User.js", {
    defaultExport: {
        findById: (id) => query(async () => rows.get(String(id)) || null),
        hydrate: (row) => ({ ...row }),
        updateOne: async () => ({}),
    },
});
mock.module("../src/models/SystemSettings.js", { defaultExport: { findOne: () => query(async () => null) } });
mock.module("../src/models/Organization.js", { defaultExport: { findById: () => query(async () => ({ status: "active" })) } });

// ── The sign-in rows and Redis (the real service, on stand-ins) ──
const { setSessionDeps, sessionCheckAnswer, DEVICE_TICKET_PURPOSE } = await import("../src/services/user-session.service.js");
const kept = new Map();
let redisFails = false;
const fakeRedis = {
    status: "ready",
    get: async (k) => { if (redisFails) throw new Error("redis away"); return kept.has(k) ? kept.get(k) : null; },
    set: async (k, v, ...args) => { if (args.includes("NX") && kept.has(k)) return null; kept.set(k, v); return "OK"; },
    del: async (k) => (kept.delete(k) ? 1 : 0),
};
let storeFails = false;
setSessionDeps({
    redis: fakeRedis, secret: () => SECRET, now: () => Date.now(), deviceLimit: async () => null,
    store: { find: async () => { if (storeFails) throw new Error("rows away"); return null; }, seen: async () => {}, setInfo: async () => {}, byLegacy: async () => null },
});

const { isAuthenticated, forgetAuthUser } = await import("../src/middleware/auth.middleware.js");
const { requestTokens, signedInToken } = await import("../src/utils/request-tokens.js");

const NOT_CHECKED = sessionCheckAnswer("error");
const ID = (n) => String(n).padStart(24, "0");
const person = (n, more = {}) => ({ _id: ID(n), email: `p${n}@example.com`, role: "user", status: "active", organization_id: null, metadata: { whatsappSkipped: true }, ...more });
// A sign-in token as the server signs it. sid: its sign-in's name (marked "ok" in Redis)
const tokenOf = (n, { sid = `sid-${n}`, ...more } = {}, opts = { expiresIn: "1h" }) => {
    kept.set(`usess:${sid}`, "ok");
    return jwt.sign({ id: ID(n), role: "user", sid, ...more }, SECRET, opts);
};
const ranOut = (n) => jwt.sign({ id: ID(n), role: "user", sid: `old-${n}`, iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 }, SECRET);

// One request through the middleware, with the header's token and the cookie's
async function ask({ header, cookie } = {}) {
    const req = { headers: header ? { authorization: `Bearer ${header}` } : {}, cookies: cookie ? { token: cookie } : {}, originalUrl: "/api/pages/abc" };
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
    connectFails = null; redisFails = false; storeFails = false; rows.clear();
    for (let n = 1; n <= 40; n++) forgetAuthUser(ID(n));
    return t.mock.method(console, "error", () => {});
};

test("the tokens a request carries: the header's first, then the cookie's when it is another one", () => {
    const req = (authorization, cookies = {}) => ({ headers: authorization === undefined ? {} : { authorization }, cookies });
    assert.deepEqual(requestTokens(req("Bearer aaa", { token: "bbb" })), ["aaa", "bbb"]);
    assert.deepEqual(requestTokens(req("Bearer aaa", { token: "aaa" })), ["aaa"], "the same token is tried once");
    assert.deepEqual(requestTokens(req("Bearer aaa")), ["aaa"]);
    assert.deepEqual(requestTokens(req(undefined, { token: "bbb" })), ["bbb"]);
    assert.deepEqual(requestTokens(req(undefined, { jwt: "ccc" })), ["ccc"], "the older cookie name");
    assert.deepEqual(requestTokens(req(undefined, { token: "bbb", jwt: "ccc" })), ["bbb"]);
    assert.deepEqual(requestTokens(req("Basic abc", { token: "bbb" })), ["bbb"], "another kind of header is no login token");
    assert.deepEqual(requestTokens(req(undefined)), []);
    assert.deepEqual(requestTokens({}), []);
    // (what a browser sends when it saved nothing)
    for (const empty of ["Bearer null", "Bearer undefined", "Bearer ", "Bearer"]) {
        assert.deepEqual(requestTokens(req(empty, { token: "bbb" })), ["bbb"], empty);
        assert.deepEqual(requestTokens(req(empty)), [], empty);
    }
    assert.deepEqual(requestTokens(req("Bearer aaa", { token: "null" })), ["aaa"]);
});

test("the token a request is signed in with: the one the middleware let in, else the first it carries", () => {
    assert.equal(signedInToken({ authToken: "ccc", headers: { authorization: "Bearer aaa" }, cookies: { token: "bbb" } }), "ccc");
    assert.equal(signedInToken({ headers: { authorization: "Bearer aaa" }, cookies: { token: "bbb" } }), "aaa");
    assert.equal(signedInToken({ headers: {}, cookies: { token: "bbb" } }), "bbb");
    assert.equal(signedInToken({ headers: {}, cookies: {} }), "");
});

test("a saved token that is dead by itself: the cookie's sign-in is used", async (t) => {
    fresh(t);
    rows.set(ID(1), person(1));
    rows.set(ID(2), person(2, { role: "super_admin" }));
    rows.set(ID(3), person(3, { passwordChangedAt: new Date() }));
    kept.set("usess:gone-1", "revoked");
    const dead = {
        broken: "not-a-token",
        "signed with another secret": jwt.sign({ id: ID(1), role: "user" }, "someone-else's-secret", { expiresIn: "1h" }),
        "run out": ranOut(1),
        "its sign-in was logged out": (() => { const tk = tokenOf(1, { sid: "gone-1" }); kept.set("usess:gone-1", "revoked"); return tk; })(),
        "issued before the password changed": (() => {
            kept.set("usess:sid-3", "ok");
            return jwt.sign({ id: ID(3), role: "user", sid: "sid-3", iat: Math.floor(Date.now() / 1000) - 600, exp: Math.floor(Date.now() / 1000) + 3600 }, SECRET);
        })(),
        "a person who is gone": tokenOf(30),
        "a device ticket": jwt.sign({ id: ID(1), purpose: DEVICE_TICKET_PURPOSE }, SECRET, { expiresIn: "10m" }),
        "an id that is no id": tokenOf(1, { sid: "sid-noid", id: "not-an-id" }),
    };
    for (const [name, header] of Object.entries(dead)) {
        // (alone, each of them is the 401 it always was)
        const alone = await ask({ header });
        assert.equal(alone.status, 401, `${name}, alone`);
        assert.equal(alone.went, 0, `${name}, alone`);

        const cookie = tokenOf(2, { role: "super_admin" });
        const r = await ask({ header, cookie });
        assert.equal(r.status, null, `${name}: no refusal`);
        assert.equal(r.went, 1, `${name}: the request goes on once`);
        assert.equal(String(r.req.user._id), ID(2), `${name}: as the cookie's person`);
        assert.equal(r.req.user.role, "super_admin", name);
        assert.equal(r.req.authSid, "sid-2", `${name}: on the cookie's sign-in`);
        assert.equal(r.req.authToken, cookie, `${name}: the request says which token it runs on`);
        assert.equal(signedInToken(r.req), cookie, name);
    }
});

test("a saved token that is fine is used as before, whatever the cookie holds", async (t) => {
    fresh(t);
    rows.set(ID(4), person(4));
    rows.set(ID(5), person(5));
    const header = tokenOf(4);
    for (const [name, cookie] of Object.entries({ "another person's": tokenOf(5), "a dead one": ranOut(5), broken: "x.y.z", none: undefined })) {
        const r = await ask({ header, cookie });
        assert.equal(r.went, 1, name);
        assert.equal(String(r.req.user._id), ID(4), name);
        assert.equal(r.req.authSid, "sid-4", name);
        assert.equal(r.req.authToken, header, name);
    }
});

test("the cookie alone works as before", async (t) => {
    fresh(t);
    rows.set(ID(6), person(6));
    const cookie = tokenOf(6);
    const r = await ask({ cookie });
    assert.equal(r.went, 1);
    assert.equal(String(r.req.user._id), ID(6));
    assert.equal(r.req.authToken, cookie);
});

test("both dead: 401, and a cookie whose own sign-in was logged out lets nobody in", async (t) => {
    fresh(t);
    rows.set(ID(7), person(7));
    rows.set(ID(8), person(8));
    const loggedOut = tokenOf(8, { sid: "gone-8" });
    kept.set("usess:gone-8", "revoked");
    for (const [name, pair] of Object.entries({
        "run out, run out": { header: ranOut(7), cookie: ranOut(8) },
        "run out, logged out": { header: ranOut(7), cookie: loggedOut },
        "broken, broken": { header: "nope", cookie: "nope-too" },
        "logged out, logged out": { header: loggedOut, cookie: tokenOf(8, { sid: "gone-8-b" }) },
    })) {
        kept.set("usess:gone-8-b", "revoked");
        const r = await ask(pair);
        assert.equal(r.status, 401, name);
        assert.deepEqual(r.body, { message: "Token invalid" }, name);
        assert.equal(r.went, 0, name);
        assert.equal(r.req.user, undefined, name);
    }
    // (no token at all)
    const none = await ask({});
    assert.equal(none.status, 401);
    assert.deepEqual(none.body, { message: "Not authenticated" });
});

test("a refusal about the account never falls to the cookie", async (t) => {
    fresh(t);
    rows.set(ID(9), person(9, { status: "blocked" }));
    rows.set(ID(10), person(10));
    const r = await ask({ header: tokenOf(9), cookie: tokenOf(10) });
    assert.equal(r.status, 403);
    assert.equal(r.body.code, "USER_INACTIVE");
    assert.equal(r.went, 0);
});

test("a check that couldn't be made never falls to the cookie: 503, the person stays signed in", async (t) => {
    fresh(t);
    rows.set(ID(11), person(11));
    rows.set(ID(12), person(12));
    connectFails = new Error("connect ETIMEDOUT");
    const away = await ask({ header: tokenOf(11), cookie: tokenOf(12) });
    assert.equal(away.status, NOT_CHECKED.status);
    assert.deepEqual(away.body, NOT_CHECKED.body);
    assert.equal(away.went, 0);

    // (the sign-in's own check can't be made: Redis and the rows are both away)
    connectFails = null;
    const header = tokenOf(11, { sid: "unknown-11" });
    kept.delete("usess:unknown-11");
    redisFails = true; storeFails = true;
    const r = await ask({ header, cookie: tokenOf(12) });
    assert.equal(r.status, NOT_CHECKED.status);
    assert.equal(r.went, 0);
});

test("the dead token is tried once and the cookie once: the log has one line for the broken one", async (t) => {
    const logged = fresh(t);
    rows.set(ID(13), person(13));
    const r = await ask({ header: "not-a-token", cookie: tokenOf(13) });
    assert.equal(r.went, 1);
    const lines = logged.mock.calls.filter((c) => c.arguments[0] === "Auth Middleware Error:");
    assert.equal(lines.length, 1);
});
