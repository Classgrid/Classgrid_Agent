// The launch's sign-up limits (owner, 2026-11-30, for the January launch; Super Admin > Launch):
//   - Pause new sign-ups: nobody new can make an account.
//   - A window (start, end, number): at most that many new accounts between start and end.
// Only NEW accounts are checked: a person who already has an account always signs in, on any device.
// A person turned away goes on the waitlist and is told so; "Let the next N in" lets the oldest ones through (each is
// emailed), and a person let in passes even while sign-ups are paused or the window is full.
//
// The window is counted in Redis with one INCR per new account: INCR is atomic, so 100 sign-ups in the same second
// get 100 different numbers and only the first `max` keep theirs (the rest give theirs back with DECR and are turned
// away). The count starts from the accounts really made in the window (MongoDB) the first time it is read, and when
// Redis can't be reached the count is read from MongoDB instead, so a Redis failure never lets the window overflow
// by more than the sign-ups of that same moment.
import redis from "../config/redis.js";
import LaunchSettings from "../models/LaunchSettings.js";
import SignupWaitlist from "../models/SignupWaitlist.js";

const CACHE_MS = 5000;
let cache = { at: 0, value: null };

/** The launch settings (a plain object), read again at most every few seconds */
export async function launchSettings() {
    if (cache.value && Date.now() - cache.at < CACHE_MS) return cache.value;
    const row = await LaunchSettings.findOne({ key: "launch" }).lean().catch(() => null);
    const value = {
        signups_paused: !!row?.signups_paused,
        window_start: row?.window_start || null,
        window_end: row?.window_end || null,
        window_max: Math.max(0, Math.floor(Number(row?.window_max) || 0)),
        claude_credit_usd: Number.isFinite(Number(row?.claude_credit_usd)) ? Number(row.claude_credit_usd) : 500,
        updated_by: row?.updated_by || "",
        updatedAt: row?.updatedAt || null,
    };
    cache = { at: Date.now(), value };
    return value;
}
export const forgetLaunchSettings = () => { cache = { at: 0, value: null }; };

/** The window as it is now: { active, start, end, max } (active: now is between start and end and it has a number) */
export function windowOf(s, now = Date.now()) {
    const start = s.window_start ? new Date(s.window_start).getTime() : null;
    const end = s.window_end ? new Date(s.window_end).getTime() : null;
    const active = !!(start && end && s.window_max > 0 && now >= start && now < end);
    return { active, start, end, max: s.window_max, upcoming: !!(start && end && s.window_max > 0 && now < start) };
}

const windowKey = (start) => `signup:window:${start}`;

/** How many new accounts were made between start and end (MongoDB: the real accounts) */
async function accountsMadeBetween(start, end) {
    const { default: User } = await import("../models/User.js");
    return User.countDocuments({ createdAt: { $gte: new Date(start), $lt: new Date(end) } });
}

/** The window's count now (Redis, seeded from MongoDB the first time) */
export async function windowCount(win) {
    if (!win.start || !win.end) return 0;
    try {
        if (redis.status && redis.status !== "ready") throw new Error("redis not ready");
        const key = windowKey(win.start);
        const have = await redis.get(key);
        if (have !== null) return Number(have) || 0;
        const made = await accountsMadeBetween(win.start, Math.min(Date.now(), win.end));
        const ttl = Math.max(60, Math.ceil((win.end - Date.now()) / 1000) + 7 * 86400);
        await redis.set(key, String(made), "EX", ttl, "NX");
        return Number(await redis.get(key)) || made;
    } catch {
        return accountsMadeBetween(win.start, Math.min(Date.now(), win.end)).catch(() => 0);
    }
}

/** Takes one place in the window: true when there was room (atomic), false when it is full */
async function takePlace(win) {
    try {
        if (redis.status && redis.status !== "ready") throw new Error("redis not ready");
        await windowCount(win); // (seeds the count from MongoDB the first time)
        const n = await redis.incr(windowKey(win.start));
        if (n <= win.max) return { ok: true, giveBack: () => redis.decr(windowKey(win.start)).catch(() => {}) };
        await redis.decr(windowKey(win.start)).catch(() => {});
        return { ok: false };
    } catch {
        const made = await accountsMadeBetween(win.start, Math.min(Date.now(), win.end)).catch(() => 0);
        return made < win.max ? { ok: true, giveBack: () => {} } : { ok: false };
    }
}

const normEmail = (e) => String(e || "").trim().toLowerCase();

/** The words a person turned away sees (the apps show `error`; `code` tells them to show the waitlist screen) */
export function waitlistBody(email) {
    const text = "We're full right now. You're on the waitlist, and we'll email you as soon as you can sign up.";
    return { success: false, code: "signup_waitlist", waitlisted: true, email: normEmail(email), error: text, message: text };
}

/** Puts the person on the waitlist (again: their tries go up) */
async function addToWaitlist(email, name, via) {
    const e = normEmail(email);
    if (!e) return;
    await SignupWaitlist.updateOne(
        { email: e },
        { $setOnInsert: { email: e, name: String(name || "").slice(0, 120), via: String(via || "").slice(0, 20), status: "waiting" }, $inc: { tries: 1 } },
        { upsert: true },
    ).catch((err) => console.error("[signup-gate] waitlist:", err?.message || err));
}

/**
 * The check before a NEW account is made. Answers { ok: true, done(), giveBack() } when it may be made (call done()
 * once the account is saved, giveBack() when making it failed), or { ok: false, body } when the person is turned
 * away (they are put on the waitlist; send `body` with status 423).
 */
export async function gateNewAccount({ email, name = "", via = "" } = {}) {
    const e = normEmail(email);
    const s = await launchSettings();
    const letIn = e ? await SignupWaitlist.findOne({ email: e, status: "let_in" }).select("_id").lean().catch(() => null) : null;
    const joined = () => { if (e) SignupWaitlist.updateOne({ email: e }, { $set: { status: "joined", joined_at: new Date() } }).catch(() => {}); };
    // (let in from the waitlist: past the pause and the window, not counted in it)
    if (letIn) return { ok: true, done: joined, giveBack: () => {} };
    if (s.signups_paused) { await addToWaitlist(e, name, via); return { ok: false, body: waitlistBody(e) }; }
    const win = windowOf(s);
    if (!win.active) return { ok: true, done: joined, giveBack: () => {} };
    const place = await takePlace(win);
    if (!place.ok) { await addToWaitlist(e, name, via); return { ok: false, body: waitlistBody(e) }; }
    return { ok: true, done: joined, giveBack: place.giveBack };
}

/** Express: sends the turn-away answer */
export function sendWaitlisted(res, body) {
    if (res.headersSent) return;
    res.status(423).json(body);
}

// ── Super Admin ──

/** Lets the oldest `n` people waiting in: they can sign up now, and each is emailed. Answers how many were let in. */
export async function letNextIn(n) {
    const count = Math.max(1, Math.min(1000, Math.floor(Number(n) || 0)));
    const next = await SignupWaitlist.find({ status: "waiting" }).sort({ createdAt: 1 }).limit(count).select("_id email name").lean();
    if (!next.length) return 0;
    const now = new Date();
    await SignupWaitlist.updateMany({ _id: { $in: next.map((r) => r._id) }, status: "waiting" }, { $set: { status: "let_in", let_in_at: now } });
    for (const r of next) {
        letInEmail(r).then(() => SignupWaitlist.updateOne({ _id: r._id }, { $set: { emailed_at: new Date() } })).catch((err) => console.error("[signup-gate] let-in email:", err?.message || err));
    }
    return next.length;
}

async function letInEmail({ email, name }) {
    const [{ sendEmail }, { baseTemplate }] = await Promise.all([import("./aws-ses.service.js"), import("./email-templates.service.js")]);
    const hello = String(name || "").trim() ? `Hi ${String(name).trim().split(/\s+/)[0]},` : "Hi,";
    const link = "https://chat.classgrid.in/login";
    await sendEmail({
        fromName: "Classgrid",
        fromEmail: "hello@classgrid.in",
        to: email,
        subject: "You're in: your Classgrid account is ready to make",
        html: baseTemplate({
            title: "You're off the waitlist",
            content: `<p>${hello}</p><p>Thanks for waiting. You can now sign up for Classgrid with this email address.</p><p><a href="${link}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#111;color:#fff;text-decoration:none;font-weight:600">Sign up now</a></p>`,
        }),
        text: `${hello}\n\nThanks for waiting. You can now sign up for Classgrid with this email address: ${link}`,
    });
}

/** The Launch page's numbers: the window now, the waitlist, and the month's Claude spend */
export async function launchOverview() {
    const s = await launchSettings();
    const win = windowOf(s);
    const [used, waiting, letIn, joinedCount, list, spend] = await Promise.all([
        win.start && win.end ? windowCount(win) : Promise.resolve(0),
        SignupWaitlist.countDocuments({ status: "waiting" }),
        SignupWaitlist.countDocuments({ status: "let_in" }),
        SignupWaitlist.countDocuments({ status: "joined" }),
        SignupWaitlist.find({}).sort({ status: 1, createdAt: 1 }).limit(500).select("email name via status tries createdAt let_in_at emailed_at joined_at").lean(),
        claudeSpendThisMonth().catch(() => null),
    ]);
    return {
        settings: s,
        window: { ...win, used, left: win.end ? Math.max(0, win.end - Date.now()) : 0 },
        waitlist: { waiting, letIn, joined: joinedCount, people: list },
        claude: spend ? { ...spend, creditUsd: s.claude_credit_usd } : null,
    };
}

/**
 * The month's Claude spend in USD, from our own usage log (every Claude request the server makes is logged with its
 * tokens) and the price table (services/ai-token-pricing.js): { usd, byModel: [{ model, usd, requests }], since }.
 * It is our own count, so it can differ a little from Anthropic's bill.
 */
export async function claudeSpendThisMonth() {
    const [{ default: AiUsageLog }, { pricesFor }] = await Promise.all([import("../models/AiUsageLog.js"), import("./ai-token-pricing.js")]);
    const now = new Date();
    const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const rows = await AiUsageLog.aggregate([
        { $match: { provider: "anthropic", createdAt: { $gte: since } } },
        {
            $group: {
                _id: "$model",
                requests: { $sum: 1 },
                prompt: { $sum: "$promptTokens" },
                output: { $sum: "$completionTokens" },
                cacheRead: { $sum: { $ifNull: ["$metadata.cacheReadTokens", 0] } },
                cacheWrite: { $sum: { $ifNull: ["$metadata.cacheWriteTokens", 0] } },
            },
        },
    ]);
    const byModel = rows.map((r) => {
        const p = pricesFor(r._id) || {};
        const input = Number(p.input) || 0;
        const uncached = Math.max(0, r.prompt - r.cacheRead - r.cacheWrite);
        const usd = (uncached * input + r.output * (Number(p.output) || 0) + r.cacheRead * (p.cacheRead ?? input) + r.cacheWrite * (p.cacheWrite ?? input)) / 1e6;
        return { model: r._id, requests: r.requests, usd: Math.round(usd * 100) / 100 };
    }).sort((a, b) => b.usd - a.usd);
    return { usd: Math.round(byModel.reduce((n, m) => n + m.usd, 0) * 100) / 100, byModel, since };
}
