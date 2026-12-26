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
import crypto from "crypto";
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
        if (n <= win.max) return { ok: true, giveBack: () => { redis.decr(windowKey(win.start)).catch(() => {}).finally(launchChanged); } };
        await redis.decr(windowKey(win.start)).catch(() => {});
        return { ok: false };
    } catch {
        const made = await accountsMadeBetween(win.start, Math.min(Date.now(), win.end)).catch(() => 0);
        return made < win.max ? { ok: true, giveBack: () => {} } : { ok: false };
    }
}

const normEmail = (e) => String(e || "").trim().toLowerCase();

/** Tells the open Launch pages (socket room "superadmin:launch") that their numbers changed; never throws */
export function launchChanged() {
    import("./socket.service.js")
        .then(({ getIO }) => { try { getIO().to("superadmin:launch").emit("launch_updated"); } catch { /* no socket server (tests, scripts) */ } })
        .catch(() => {});
}

/** The words a person turned away sees (the apps show `error`; `code` tells them to show the waitlist screen) */
export function waitlistBody(email) {
    const text = "We're full right now. You're on the waitlist, and we'll email you as soon as you can sign up.";
    return { success: false, code: "signup_waitlist", waitlisted: true, email: normEmail(email), error: text, message: text };
}

/** Puts the person on the waitlist (again: their tries go up) */
async function addToWaitlist(email, name, via) {
    const e = normEmail(email);
    if (!e) return;
    const r = await SignupWaitlist.updateOne(
        { email: e },
        { $setOnInsert: { email: e, name: String(name || "").slice(0, 120), via: String(via || "").slice(0, 20), status: "waiting" }, $inc: { tries: 1 } },
        { upsert: true },
    ).catch((err) => { console.error("[signup-gate] waitlist:", err?.message || err); return null; });
    // (the first time only: the email says why the account could not be made and what happens next)
    if (r?.upsertedCount) waitlistEmail({ email: e, name }).catch((err) => console.error("[signup-gate] waitlist email:", err?.message || err));
    launchChanged();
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
    // (an account made: its waitlist row is done, and the open Launch pages show the new count)
    const joined = () => {
        if (e) SignupWaitlist.updateOne({ email: e }, { $set: { status: "joined", joined_at: new Date() } }).catch(() => {});
        launchChanged();
    };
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
    const next = await SignupWaitlist.find({ status: "waiting" }).sort({ createdAt: 1 }).limit(count).select("_id email name createdAt").lean();
    return letInRows(next);
}

/**
 * Lets in the people picked on the Launch page (their waitlist ids; owner, 2026-11-30: "I should be able to select"):
 * only those still waiting, each emailed. Answers how many were let in.
 */
export async function letInPeople(ids) {
    const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter((id) => /^[0-9a-f]{24}$/i.test(id)).slice(0, 1000);
    if (!list.length) return 0;
    const rows = await SignupWaitlist.find({ _id: { $in: list }, status: "waiting" }).sort({ createdAt: 1 }).select("_id email name createdAt").lean();
    return letInRows(rows);
}

/**
 * Declines the people picked on the Launch page: marks them declined and emails them. Answers how many were declined.
 */
export async function declinePeople(ids) {
    const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter((id) => /^[0-9a-f]{24}$/i.test(id)).slice(0, 1000);
    if (!list.length) return 0;
    const rows = await SignupWaitlist.find({ _id: { $in: list }, status: "waiting" }).select("_id email name").lean();
    if (!rows.length) return 0;
    
    let moved = 0;
    for (const r of rows) {
        const done = await SignupWaitlist.updateOne({ _id: r._id, status: "waiting" }, { $set: { status: "declined" } });
        if (!done.modifiedCount) continue;
        moved++;
        declineEmail(r).catch((err) => console.error("[signup-gate] decline email:", err?.message || err));
    }
    launchChanged();
    return moved;
}

async function letInRows(next) {
    if (!next.length) return 0;
    const now = new Date();
    let moved = 0;
    for (const r of next) {
        // Each person gets their own link: it proves the email (they gave its code when they tried), so the sign-up
        // goes on from the password, with their name already in
        const invite = crypto.randomBytes(24).toString("base64url");
        const done = await SignupWaitlist.updateOne(
            { _id: r._id, status: "waiting" },
            { $set: { status: "let_in", let_in_at: now, invite_hash: hashInvite(invite), invite_expires_at: new Date(now.getTime() + INVITE_DAYS * 86400e3) } },
        );
        if (!done.modifiedCount) continue;
        moved++;
        letInEmail({ ...r, invite }).then(() => SignupWaitlist.updateOne({ _id: r._id }, { $set: { emailed_at: new Date() } })).catch((err) => console.error("[signup-gate] let-in email:", err?.message || err));
    }
    launchChanged();
    return moved;
}

// ── The let-in link (owner, 2026-11-30) ──
// https://chat.classgrid.in/join/<key>: the website, or the Classgrid phone app when it is installed (an Android App
// Link). Opening it proves the email, as its code did when the person first tried, so the sign-up goes on from the
// password with the name already in. It works only while the person is let in (not after the account is made) and
// for INVITE_DAYS days.
const INVITE_DAYS = 14;
const hashInvite = (key) => crypto.createHash("sha256").update(String(key)).digest("hex");
export const inviteLink = (key) => `https://chat.classgrid.in/join/${encodeURIComponent(key)}`;

/** The waitlist row a let-in link belongs to, or null when the link is wrong, used or ran out */
export async function findInvite(key) {
    const k = String(key || "").trim();
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(k)) return null;
    return SignupWaitlist.findOne({ invite_hash: hashInvite(k), status: "let_in", invite_expires_at: { $gt: new Date() } }).select("email name via").lean();
}

// ── The two waitlist emails (owner, 2026-11-30: an email must say WHY the person could not sign up, and what happens next) ──
const SIGNUP_LINK = "https://chat.classgrid.in/login";
const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "";
const indiaDate = (d) => new Date(d || Date.now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
const button = (href, label) => `<p style="margin:28px 0"><a href="${href}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#111111;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px">${label}</a></p>`;
const box = (inner) => `<div style="margin:0 0 20px;padding:16px 18px;border-radius:12px;background:#f5f5f5;border:1px solid #e5e5e5">${inner}</div>`;

/** Sent when a person is first turned away: the account could not be made yet, why, and what happens next */
async function waitlistEmail({ email, name }) {
    const [{ sendEmail }, { baseTemplate }] = await Promise.all([import("./aws-ses.service.js"), import("./email-templates.service.js")]);
    const first = firstName(name);
    const hello = first ? `Hi ${escHtml(first)},` : "Hi,";
    const e = escHtml(email);
    await sendEmail({
        fromName: "Classgrid",
        fromEmail: "hello@classgrid.in",
        to: email,
        subject: "You're on the Classgrid waitlist",
        html: baseTemplate({
            title: "You're on the waitlist",
            content:
                `<h2 style="font-size:20px">You're on the waitlist</h2>` +
                `<p>${hello}</p>` +
                `<p>You just tried to make a Classgrid account, but we couldn't create it yet.</p>` +
                box(`<p style="margin:0 0 6px"><strong>Why</strong></p><p style="margin:0">Classgrid is launching, and many people are signing up at the same time. To keep Classgrid AI fast and reliable for everyone, we're letting new accounts in a few at a time. Right now all the places for new accounts are taken.</p>`) +
                `<p style="margin:0 0 6px"><strong>What happens next</strong></p>` +
                `<ul><li>Your place in line is saved for <strong>${e}</strong>. You don't need to try again.</li>` +
                `<li>As soon as there's room for you, we'll email you here with a link to sign up.</li>` +
                `<li>Then you sign up with this same email address and start right away.</li></ul>` +
                `<p><strong>Already have a Classgrid account?</strong> This doesn't affect you. You can <a href="${SIGNUP_LINK}">sign in</a> as usual.</p>` +
                `<p>Thanks for your patience,<br>The Classgrid team</p>`,
        }),
        text: `${first ? `Hi ${first},` : "Hi,"}\n\nYou just tried to make a Classgrid account, but we couldn't create it yet.\n\nWhy: Classgrid is launching, and many people are signing up at the same time. To keep Classgrid AI fast and reliable for everyone, we're letting new accounts in a few at a time. Right now all the places for new accounts are taken.\n\nWhat happens next:\n- Your place in line is saved for ${email}. You don't need to try again.\n- As soon as there's room for you, we'll email you here with a link to sign up.\n- Then you sign up with this same email address and start right away.\n\nAlready have a Classgrid account? This doesn't affect you. You can sign in as usual: ${SIGNUP_LINK}\n\nThanks for your patience,\nThe Classgrid team`,
    });
}

/** Sent when the person is let in: why they were waiting, that their place is ready, and their own sign-up link */
async function letInEmail({ email, name, createdAt, invite }) {
    const [{ sendEmail }, { baseTemplate }] = await Promise.all([import("./aws-ses.service.js"), import("./email-templates.service.js")]);
    const first = firstName(name);
    const hello = first ? `Hi ${escHtml(first)},` : "Hi,";
    const e = escHtml(email);
    const tried = indiaDate(createdAt);
    const link = invite ? inviteLink(invite) : SIGNUP_LINK;
    await sendEmail({
        fromName: "Classgrid",
        fromEmail: "hello@classgrid.in",
        to: email,
        subject: "You're in: you can now make your Classgrid account",
        html: baseTemplate({
            title: "You're off the waitlist",
            content:
                `<h2 style="font-size:20px">Your place is ready</h2>` +
                `<p>${hello}</p>` +
                `<p>Good news: there's now room for you on Classgrid, and you can make your account.</p>` +
                box(`<p style="margin:0 0 6px"><strong>Why you're getting this email</strong></p><p style="margin:0">On ${escHtml(tried)}, you tried to sign up for Classgrid. Because of our launch, all the places for new accounts were taken at that moment, so we put you on the waitlist. Your turn has now come.</p>`) +
                `<p style="margin:0 0 6px"><strong>How to sign up</strong></p>` +
                (invite
                    ? `<ul><li>Tap <strong>Make my account</strong> below. Your email (<strong>${e}</strong>) is already confirmed and your name is already filled in, so there's no new code to enter.</li>` +
                      `<li>Choose a password and add your WhatsApp number, age and role, and you're in.</li>` +
                      `<li>On a phone with the Classgrid app, the button opens the app. This link is only for you and works for ${INVITE_DAYS} days.</li></ul>`
                    : `<ul><li>Open Classgrid and sign up with <strong>${e}</strong>. Google, GitHub or an email code all work, as long as it's this email address.</li>` +
                      `<li>Your place is kept for this address, so it works even if sign-ups fill up again for others.</li></ul>`) +
                button(link, "Make my account") +
                `<p>Welcome to Classgrid,<br>The Classgrid team</p>`,
        }),
        text: `${first ? `Hi ${first},` : "Hi,"}\n\nGood news: there's now room for you on Classgrid, and you can make your account.\n\nWhy you're getting this email: On ${tried}, you tried to sign up for Classgrid. Because of our launch, all the places for new accounts were taken at that moment, so we put you on the waitlist. Your turn has now come.\n\nHow to sign up:\n${invite ? `- Open the link below. Your email (${email}) is already confirmed and your name is already filled in, so there's no new code to enter.\n- Choose a password and add your WhatsApp number, age and role, and you're in.\n- On a phone with the Classgrid app, the link opens the app. It is only for you and works for ${INVITE_DAYS} days.` : `- Open Classgrid and sign up with ${email}. Google, GitHub or an email code all work, as long as it's this email address.\n- Your place is kept for this address, so it works even if sign-ups fill up again for others.`}\n\nMake my account: ${link}\n\nWelcome to Classgrid,\nThe Classgrid team`,
    });
}
/** Sent when a person is declined from the waitlist */
async function declineEmail({ email, name }) {
    const [{ sendEmail }, { baseTemplate }] = await Promise.all([import("./aws-ses.service.js"), import("./email-templates.service.js")]);
    const first = firstName(name);
    const hello = first ? `Hi ${escHtml(first)},` : "Hi,";
    await sendEmail({
        fromName: "Classgrid",
        fromEmail: "hello@classgrid.in",
        to: email,
        subject: "Update on your Classgrid waitlist status",
        html: baseTemplate({
            title: "Waitlist Update",
            content:
                `<h2 style="font-size:20px">Update on your waitlist status</h2>` +
                `<p>${hello}</p>` +
                `<p>Thank you for your interest in Classgrid. We are currently experiencing high demand and are strictly limiting new accounts to ensure a fast and reliable experience for our active users.</p>` +
                `<p>Unfortunately, we are unable to offer you an account at this time, and we have removed your email from the waitlist.</p>` +
                `<p>We appreciate your understanding.</p>` +
                `<p>Best regards,<br>The Classgrid team</p>`,
        }),
        text: `${first ? `Hi ${first},` : "Hi,"}\n\nThank you for your interest in Classgrid. We are currently experiencing high demand and are strictly limiting new accounts to ensure a fast and reliable experience for our active users.\n\nUnfortunately, we are unable to offer you an account at this time, and we have removed your email from the waitlist.\n\nWe appreciate your understanding.\n\nBest regards,\nThe Classgrid team`,
    });
}

/** For a test send from a script (both emails, to one address) */
export const waitlistEmails = { waitlistEmail, letInEmail, declineEmail };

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
