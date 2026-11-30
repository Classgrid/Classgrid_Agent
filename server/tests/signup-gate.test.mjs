// The launch's sign-up limits (services/signup-gate.service.js; owner, 2026-11-30): pause, the window's number with
// 100+ sign-ups at the same moment, the waitlist and letting people in, and the Free plan's messages a day. Redis,
// the accounts, the settings and the waitlist are stand-ins, so nothing is saved and no email is sent.
// Run: node --experimental-test-module-mocks --test tests/signup-gate.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

// ── Stand-ins ──
// A small Redis: get/set/incr/decr/expire on one map; incr is done in one step, as Redis does it
const store = new Map();
const fakeRedis = {
    status: "ready",
    get: async (k) => (store.has(k) ? String(store.get(k)) : null),
    set: async (k, v, ...rest) => { if (rest.includes("NX") && store.has(k)) return null; store.set(k, Number(v)); return "OK"; },
    incr: async (k) => { const n = (Number(store.get(k)) || 0) + 1; store.set(k, n); return n; },
    decr: async (k) => { const n = (Number(store.get(k)) || 0) - 1; store.set(k, n); return n; },
    multi() {
        const ops = [];
        const m = { incr: (k) => { ops.push(() => fakeRedis.incr(k)); return m; }, expire: () => { ops.push(async () => 1); return m; }, exec: async () => { const out = []; for (const op of ops) out.push([null, await op()]); return out; } };
        return m;
    },
};
mock.module("../src/config/redis.js", { defaultExport: fakeRedis });

let settingsRow = null;
const lean = (v) => ({ lean: async () => v, select() { return this; } });
mock.module("../src/models/LaunchSettings.js", { defaultExport: { findOne: () => lean(settingsRow) } });

let accountsInWindow = 0;
mock.module("../src/models/User.js", { defaultExport: { countDocuments: async () => accountsInWindow } });

const waitlist = [];
const findRow = (f) => waitlist.find((r) => r.email === f.email && (!f.status || r.status === f.status));
mock.module("../src/models/SignupWaitlist.js", {
    defaultExport: {
        findOne: (f) => lean((f.invite_hash
            ? waitlist.find((r) => r.invite_hash === f.invite_hash && r.status === f.status && r.invite_expires_at > f.invite_expires_at.$gt)
            : findRow(f)) || null),
        updateOne: async (f, u) => {
            let row = waitlist.find((r) => (f._id ? r._id === f._id : r.email === f.email) && (!f.status || r.status === f.status));
            let upserted = 0;
            if (!row && u.$setOnInsert) { row = { _id: (waitlist.length + 1).toString(16).padStart(24, "0"), tries: 0, createdAt: new Date(Date.now() + waitlist.length), ...u.$setOnInsert }; waitlist.push(row); upserted = 1; }
            if (row && u.$inc) for (const [k, v] of Object.entries(u.$inc)) row[k] = (row[k] || 0) + v;
            if (row && u.$set) Object.assign(row, u.$set);
            return { matchedCount: row ? 1 : 0, modifiedCount: row && !upserted ? 1 : 0, upsertedCount: upserted };
        },
        find: (f) => {
            const rows = waitlist.filter((r) => (!f.status || r.status === f.status) && (!f._id?.$in || f._id.$in.includes(r._id))).sort((a, b) => a.createdAt - b.createdAt);
            const q = { sort: () => q, limit: (n) => { q._n = n; return q; }, select: () => q, lean: async () => rows.slice(0, q._n ?? rows.length) };
            return q;
        },
        updateMany: async (f, u) => { for (const r of waitlist) if (f._id.$in.includes(r._id) && r.status === f.status) Object.assign(r, u.$set); return {}; },
        countDocuments: async (f) => waitlist.filter((r) => r.status === f.status).length,
    },
});
const emails = [];
const sent = [];
mock.module("../src/services/aws-ses.service.js", { namedExports: { sendEmail: async (m) => { sent.push(m); if (/You're in/.test(m.subject)) emails.push(m.to); } } });
mock.module("../src/services/email-templates.service.js", { namedExports: { baseTemplate: ({ content }) => content } });

const gate = await import("../src/services/signup-gate.service.js");
const daily = await import("../src/services/daily-messages.service.js");

const setSettings = (row) => { settingsRow = row; gate.forgetLaunchSettings(); };
const reset = () => { store.clear(); waitlist.length = 0; emails.length = 0; accountsInWindow = 0; };

test("no limits: every new account may be made", async () => {
    reset();
    setSettings(null);
    const r = await gate.gateNewAccount({ email: "a@x.in" });
    assert.equal(r.ok, true);
});

test("paused: a new account is turned away and put on the waitlist", async () => {
    reset();
    setSettings({ signups_paused: true });
    const r = await gate.gateNewAccount({ email: "New@X.in", name: "New", via: "google" });
    assert.equal(r.ok, false);
    assert.equal(r.body.code, "signup_waitlist");
    assert.equal(waitlist.length, 1);
    assert.equal(waitlist[0].email, "new@x.in");
    // trying again does not add a second row; the tries go up
    await gate.gateNewAccount({ email: "new@x.in" });
    assert.equal(waitlist.length, 1);
    assert.equal(waitlist[0].tries, 2);
});

test("window: 150 sign-ups at the same moment, only the number set get in", async () => {
    reset();
    accountsInWindow = 10; // already made in the window before the count started
    setSettings({ window_start: new Date(Date.now() - 60000), window_end: new Date(Date.now() + 3600000), window_max: 50 });
    const results = await Promise.all(Array.from({ length: 150 }, (_, i) => gate.gateNewAccount({ email: `p${i}@x.in` })));
    const inCount = results.filter((r) => r.ok).length;
    assert.equal(inCount, 40, "50 in the window, 10 already made");
    assert.equal(waitlist.length, 110);
    const ov = await gate.windowCount(gate.windowOf(await gate.launchSettings()));
    assert.equal(ov, 50);
});

test("window: a failed account gives its place back", async () => {
    reset();
    setSettings({ window_start: new Date(Date.now() - 60000), window_end: new Date(Date.now() + 3600000), window_max: 1 });
    const first = await gate.gateNewAccount({ email: "one@x.in" });
    assert.equal(first.ok, true);
    await first.giveBack();
    const second = await gate.gateNewAccount({ email: "two@x.in" });
    assert.equal(second.ok, true);
});

test("window not started or over: no limit", async () => {
    reset();
    setSettings({ window_start: new Date(Date.now() + 3600000), window_end: new Date(Date.now() + 7200000), window_max: 1 });
    assert.equal((await gate.gateNewAccount({ email: "a@x.in" })).ok, true);
    assert.equal((await gate.gateNewAccount({ email: "b@x.in" })).ok, true);
});

test("let the next N in: the oldest go first, are emailed, and pass while paused", async () => {
    reset();
    setSettings({ signups_paused: true });
    for (const e of ["a@x.in", "b@x.in", "c@x.in"]) await gate.gateNewAccount({ email: e });
    const n = await gate.letNextIn(2);
    assert.equal(n, 2);
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(emails.sort(), ["a@x.in", "b@x.in"]);
    const a = await gate.gateNewAccount({ email: "a@x.in" });
    assert.equal(a.ok, true);
    a.done();
    assert.equal(waitlist.find((r) => r.email === "a@x.in").status, "joined");
    assert.equal((await gate.gateNewAccount({ email: "c@x.in" })).ok, false);
});

test("waitlist emails: why on the first turn-away only; the let-in email carries a link that works until signed up", async () => {
    reset();
    sent.length = 0;
    setSettings({ signups_paused: true });
    await gate.gateNewAccount({ email: "d@x.in", name: "Dev Rao" });
    await gate.gateNewAccount({ email: "d@x.in", name: "Dev Rao" });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(sent.filter((m) => m.subject === "You're on the Classgrid waitlist").length, 1);
    await gate.letNextIn(1);
    await new Promise((r) => setTimeout(r, 10));
    const letIn = sent.find((m) => /You're in/.test(m.subject));
    const key = /chat\.classgrid\.in\/join\/([A-Za-z0-9_-]+)/.exec(letIn.text)?.[1];
    assert.ok(key, "the let-in email has the link");
    const row = await gate.findInvite(key);
    assert.equal(row?.email, "d@x.in");
    assert.equal(await gate.findInvite("x".repeat(32)), null);
    const made = await gate.gateNewAccount({ email: "d@x.in" });
    assert.equal(made.ok, true);
    made.done();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(await gate.findInvite(key), null, "used once the account is made");
});

test("let in the people picked: only those, only while waiting, each emailed once", async () => {
    reset();
    setSettings({ signups_paused: true });
    for (const e of ["a@x.in", "b@x.in", "c@x.in"]) await gate.gateNewAccount({ email: e });
    const idOf = (e) => waitlist.find((r) => r.email === e)._id;
    const n = await gate.letInPeople([idOf("c@x.in"), idOf("a@x.in"), "not-an-id"]);
    assert.equal(n, 2);
    assert.equal(waitlist.find((r) => r.email === "b@x.in").status, "waiting");
    assert.equal(waitlist.find((r) => r.email === "a@x.in").status, "let_in");
    assert.equal(waitlist.find((r) => r.email === "c@x.in").status, "let_in");
    // (picking them again lets nobody in twice)
    assert.equal(await gate.letInPeople([idOf("a@x.in")]), 0);
    assert.equal(await gate.letInPeople([]), 0);
});

test("messages a day: the number set, then refused; no limit when -1", async () => {
    reset();
    const plan = { messages_per_day: 3 };
    const got = [];
    for (let i = 0; i < 5; i++) got.push((await daily.takeDailyMessage("u1", plan)).ok);
    assert.deepEqual(got, [true, true, true, false, false]);
    assert.equal(await daily.messagesToday("u1"), 3);
    assert.equal((await daily.takeDailyMessage("u2", { messages_per_day: -1 })).ok, true);
});

test("messages a day: at the same moment the number still holds", async () => {
    reset();
    const results = await Promise.all(Array.from({ length: 40 }, () => daily.takeDailyMessage("u3", { messages_per_day: 25 })));
    assert.equal(results.filter((r) => r.ok).length, 25);
});
