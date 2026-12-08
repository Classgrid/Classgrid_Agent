// Plans (owner, 2026-11-14): which plan a user is on and what that plan allows. Everything comes from the PlanConfig
// rows the super admin edits; this module only reads them (cached for a few seconds) and applies the switch
// GlobalAiConfig.plans_enabled: while it is off, nothing here changes any limit.
import GlobalAiConfig from "../models/GlobalAiConfig.js";
import PlanConfig, { DEFAULT_PLANS, PLAN_KEYS, ensurePlanRows } from "../models/PlanConfig.js";
import { playRefreshDue } from "./google-play-rules.js";

const CACHE_MS = 15000;
let cache = { at: 0, enabled: false, plans: {} };

/** { enabled, plans: { free, pro, max, enterprise } } (plain objects) */
export async function planTable() {
    if (Date.now() - cache.at < CACHE_MS) return cache;
    try {
        const [config, rows] = await Promise.all([
            GlobalAiConfig.findOne({ key: "singleton" }).select("plans_enabled").lean(),
            PlanConfig.find({}).lean(),
        ]);
        let list = rows;
        if (list.length < PLAN_KEYS.length) { await ensurePlanRows(); list = await PlanConfig.find({}).lean(); }
        const plans = {};
        for (const p of list) plans[p.key] = p;
        for (const d of DEFAULT_PLANS) if (!plans[d.key]) plans[d.key] = d; // (never without a row, even if Mongo hiccups)
        cache = { at: Date.now(), enabled: config?.plans_enabled === true, plans };
    } catch (e) {
        console.warn("[plans] could not read the plan table:", e.message);
        cache = { ...cache, at: Date.now() };
    }
    return cache;
}
export const forgetPlans = () => { cache = { ...cache, at: 0 }; };
export const plansEnabled = async () => (await planTable()).enabled;

/** The plan key a user is on: their plan while it is active and not expired, else "free" */
export function planKeyOf(user) {
    const p = user?.plan;
    if (!p?.id || !PLAN_KEYS.includes(p.id) || p.id === "free") return "free";
    if (p.status && !["active", "past_due"].includes(p.status)) return "free";
    if (p.expires_at && new Date(p.expires_at).getTime() < Date.now()) return "free";
    return p.id;
}

/** The plan row for a user (null while plans are off, and null for Classgrid staff: super admins and @classgrid.in
 * accounts keep the dashboard's global limits, no plan gate applies to them) */
export async function planOf(user) {
    // A plan bought through Google Play whose end has passed or is near: Google is asked about its renewal in the
    // background (at most once per 10 minutes per user); this request is never kept waiting for Google
    if (playRefreshDue(user?.plan)) import("./google-play.service.js").then((m) => m.refreshPlayPlanSoon(user)).catch(() => {});
    const t = await planTable();
    if (!t.enabled) return null;
    if (user?.role === "super_admin" || String(user?.email || "").toLowerCase().endsWith("@classgrid.in")) return null;
    return t.plans[planKeyOf(user)] || t.plans.free || null;
}

/** One limit of the user's plan, or `fallback` while plans are off. -1 means unlimited. */
export async function planLimit(user, field, fallback = undefined) {
    const plan = await planOf(user);
    if (!plan) return fallback;
    const v = plan[field];
    return v === undefined || v === null ? fallback : v;
}

export const isUnlimited = (v) => Number(v) === -1;

// ── Cloud projects: the plan's projects_max (2026-11-21, owner: "fix all") ──
// The plan's number of projects was checked in one place only (POST /api/ide/projects). A folder project that became a
// cloud project ("Also use in the cloud", Mastero) and the projects WhatsApp tasks and calls make were never counted,
// so a person at their limit could still get more. The rule now lives here and every one of those paths asks it.
// What is counted: the person's own projects that are not a folder on their own computer (location is not "local").
// No limit: plans switched off, Classgrid staff (planOf gives no plan row) and a plan with projects_max -1.
// A database error is thrown to the caller, never read as "there is room": nothing is made when the count can't be read.

/** The words of every refusal (the sentence POST /api/ide/projects has always shown) */
export const cloudProjectLimitText = (plan) => `Your ${plan.name} plan allows ${plan.projects_max} project${Number(plan.projects_max) === 1 ? "" : "s"}. Upgrade your plan to make more, or work in a folder on your own computer.`;

/** The refusal a route sends: res.status(r.status).json(r.body). Same status, words and code everywhere. */
export const cloudProjectRefusal = (plan) => ({ status: 403, body: { error: cloudProjectLimitText(plan), code: "plan_limit", plan: plan.key } });

/** The same refusal as one plain sentence for the AI (WhatsApp tasks and calls), so it tells the person */
export const cloudProjectLimitForAi = (room) => {
    const limit = Number(room?.limit);
    return `No new project was made: the person's ${room?.plan?.name || "current"} plan allows ${limit} cloud project${limit === 1 ? "" : "s"} and they already have ${room?.have}. Tell them their plan's project limit is reached.`;
};

/**
 * Is there room for one more cloud project on this person's plan?
 * Returns { ok, limit, have, plan }: limit and have are null when nothing limits the person.
 * made: true asks the question AFTER a project was made or converted: is the person still inside the limit with it?
 */
export async function cloudProjectRoom(user, { made = false } = {}) {
    const plan = await planOf(user);
    if (!plan || isUnlimited(plan.projects_max)) return { ok: true, limit: null, have: null, plan: plan || null };
    if (!user?._id) throw new Error("the account whose projects are counted is not known");
    const limit = Number(plan.projects_max);
    const { default: IdeProject } = await import("../models/IdeProject.js");
    // (read from the main database server, so a project saved a moment ago is always in the count)
    const have = await IdeProject.countDocuments({ owner: user._id, location: { $ne: "local" } }).read("primary");
    // (the same comparison the route always made: at the limit there is no room for one more)
    return { ok: made ? !(have > limit) : !(have >= limit), limit, have, plan };
}

/**
 * Called right after a cloud project was made (or a folder project became one). Two requests sent in the same moment
 * can both pass cloudProjectRoom, because each counted before the other one saved. So the projects are counted once
 * more with the new one in: when the person is now over the limit, `undo` takes this one back and the answer is
 * { ok: false }. Why this never leaves a person over the limit: of the projects that stay, the one saved last counted
 * after all the others were saved, so it saw them all and would have been taken back. (When two arrive together for
 * the last free place, both may be taken back; the person then tries once more.)
 * `undo`: an async function that removes the project just made, or turns the converted one back.
 */
export async function confirmCloudProject(user, undo) {
    let after;
    try {
        after = await cloudProjectRoom(user, { made: true });
    } catch (e) {
        // The count can't be read: the project is not kept (nothing is ever made without the limit being checked)
        await Promise.resolve().then(() => undo()).catch((err) => console.error("[plans] a project made without its count could not be taken back:", err.message));
        throw e;
    }
    if (after.ok) return after;
    await undo();
    return { ...after, have: after.have - 1 };
}

/**
 * Makes one cloud project for this person inside their plan's limit: asks for room, makes it, then counts again
 * (confirmCloudProject). Returns { ok: true, project, ... } or { ok: false, project: null, limit, have, plan }.
 * `fields`: the project's own fields (name, logo); the owner is always this person and it is never a folder project.
 */
export async function makeCloudProject(user, fields = {}) {
    const room = await cloudProjectRoom(user);
    if (!room.ok) return { ...room, project: null };
    const { default: IdeProject } = await import("../models/IdeProject.js");
    const project = await IdeProject.create({ ...fields, owner: user._id, location: "cloud", localPath: null });
    const after = await confirmCloudProject(user, () => IdeProject.deleteOne({ _id: project._id }));
    return { ...after, project: after.ok ? project : null };
}

// ── Pictures and files in one message (owner, 2026-11-19: "6 for Free, 12 for Pro, 15 for Max; not hard-coded, in the
// super admin's plans so we can adjust it") ──
/**
 * How many pictures and files one message may carry: the user's plan's files_per_message (Super Admin > Plans), or
 * null when no number applies. With no plan row (plans switched off, Classgrid staff) no plan limits them, so they
 * get the most any plan allows.
 * No number stands in for the plan's (owner, 2026-12-07: "remove all fallback, it only comes from the plan"): there
 * was a typed 6 here for a plan row with no number of its own and for a plans table that could not be read. A plan
 * with no number now sets no count (null), and every caller treats null as "no count to hold the person to".
 */
export async function filesPerMessage(user) {
    const valueOf = (p) => { const n = Math.floor(Number(p?.files_per_message)); return Number.isFinite(n) && n > 0 ? n : null; };
    const plan = await planOf(user);
    if (plan) return valueOf(plan);
    const all = Object.values((await planTable()).plans || {}).map(valueOf).filter(Boolean);
    return all.length ? Math.max(...all) : null;
}
/**
 * Every picture and file one message carries: { count, urls } (owner, 2026-12-04). A request names its files in
 * body.attachments ([{ url, name }]), in body.fileUrls (plain links), or in both; only attachments were counted, so a
 * request that sent its files as fileUrls carried as many as it liked. Both lists are counted together and a file
 * named in both (the same link) is one file. An attachment with no link is still a file. `urls`: the links, once each.
 */
export function messageFiles(body) {
    const urls = new Set();
    let unnamed = 0;
    for (const a of Array.isArray(body?.attachments) ? body.attachments : []) {
        const url = typeof a === "string" ? a.trim() : typeof a?.url === "string" ? a.url.trim() : "";
        if (url) urls.add(url);
        else if (a) unnamed += 1;
    }
    for (const u of Array.isArray(body?.fileUrls) ? body.fileUrls : []) {
        if (typeof u === "string" && u.trim()) urls.add(u.trim());
    }
    return { count: urls.size + unnamed, urls: [...urls] };
}

// ── New chats (the plan's chats_per_window and chats_per_week; a chat itself has no message limit) ──
// One rule for every place a chat is made (owner, 2026-12-04): a typed message that starts a chat, a picture made
// with no chat open, voice mode. It was written out in the chat controller and again in voice mode, and "@Create
// image" with no chat made one with no check at all. What is counted is chatsStartedSince (ai-chat.service.js): the
// person's chats made in the window, deleted ones included. No plan row (plans off, Classgrid staff): no limit.
const CHAT_WINDOW_UNIT_MS = { second: 1000, minute: 60000, hour: 3600000, day: 86400000, week: 604800000, month: 2592000000 };
/**
 * May this person start one more chat? { ok: true }, or { ok: false, refusal: { error, code: "chats_cap_reached",
 * plan } }: the refusal is sent as it is, in the caller's own response format. A count that cannot be read never
 * blocks a chat.
 */
export async function newChatAllowed(user, email) {
    const plan = await planOf(user).catch(() => null);
    if (!plan) return { ok: true };
    const perWindow = Number(plan.chats_per_window), perWeek = Number(plan.chats_per_week);
    const windowMs = Math.max(1000, (Number(plan.window_reset_value) || 5) * (CHAT_WINDOW_UNIT_MS[plan.window_reset_unit] || 3600000));
    const started = async (sinceMs) => {
        try {
            const { chatsStartedSince } = await import("./ai-chat.service.js");
            return await chatsStartedSince(email, sinceMs);
        } catch (e) {
            console.error("[plans] the chats started could not be counted:", e?.message || e);
            return 0;
        }
    };
    const [inWindow, inWeek] = await Promise.all([
        perWindow >= 0 ? started(Date.now() - windowMs) : 0,
        perWeek >= 0 ? started(Date.now() - 7 * 86400000) : 0,
    ]);
    const hit = (perWindow >= 0 && inWindow >= perWindow) ? { n: perWindow, when: `${plan.window_reset_value} ${plan.window_reset_unit}${plan.window_reset_value === 1 ? "" : "s"}` } : (perWeek >= 0 && inWeek >= perWeek) ? { n: perWeek, when: "week" } : null;
    if (!hit) return { ok: true };
    return { ok: false, refusal: { error: `You've started all ${hit.n} new chats your ${plan.name} plan allows per ${hit.when}. Keep going in one of your chats (a chat has no limit), or upgrade your plan.`, code: "chats_cap_reached", plan: plan.key } };
}

// ── Uploads (owner, 2026-11-14: the plan's upload limits are enforced) ──
// Every upload (the chat's attach button and the Library page) asks this first. Plans off, or Classgrid staff: no limit.
// Checks, in order: the largest file (upload_max_mb), the files uploaded in the plan's session window
// (uploads_per_window: the Library's uploaded files and the upload marks, see uploadsInWindow below) and the Library's
// storage (library_storage_mb, every file in the Library, uploaded or made by the AI, as Settings > Usage counts it).
// -1 = unlimited, 0 = not included.
const UNIT_MS = { minute: 60 * 1000, hour: 60 * 60 * 1000, day: 24 * 60 * 60 * 1000, week: 7 * 24 * 60 * 60 * 1000, month: 30 * 24 * 60 * 60 * 1000 };
const mbText = (mb) => (mb >= 1024 ? `${Math.round((mb / 1024) * 10) / 10} GB` : `${Math.round(mb)} MB`);
function untilText(ms) {
    const m = Math.max(1, Math.round(ms / 60000));
    if (m < 60) return `in ${m} min`;
    const h = Math.floor(m / 60);
    return h < 48 ? `in ${h} h ${m % 60} min` : `in ${Math.round(h / 24)} days`;
}
// ── The Library's storage, as every screen shows it (owner, 2026-11-19: "every plan shows the same 600 MB") ──
// One answer for the Library page, Settings > Storage and the phone app: used = every file in the Library (uploaded or
// made by the AI, the same sum the upload check and Settings > Usage use), max = the user's plan (library_storage_mb).
// Plans off: the old per-user row (600 MB unless the super admin changed it). Classgrid staff, or a plan with -1:
// unlimited (max_bytes is then 1 TB, so older phone apps that need a number above 0 still show something sensible).
const UNLIMITED_BYTES = 1024 * 1024 * 1024 * 1024;
export async function libraryStorageFor(user) {
    const { default: AiLibraryFile } = await import("../models/AiLibraryFile.js");
    const userId = user?._id;
    const rows = userId
        ? await AiLibraryFile.aggregate([{ $match: { user_id: userId } }, { $group: { _id: "$source", bytes: { $sum: "$size_bytes" }, count: { $sum: 1 } } }]).catch(() => [])
        : [];
    // (a file with no source is an upload: the model's default)
    const sum = (keep) => rows.filter(keep).reduce((a, r) => ({ bytes: a.bytes + (r.bytes || 0), count: a.count + (r.count || 0) }), { bytes: 0, count: 0 });
    const generated = sum((r) => r._id === "generated");
    const uploaded = sum((r) => r._id !== "generated");
    const usedBytes = uploaded.bytes + generated.bytes;

    const [plan, enabled] = await Promise.all([planOf(user).catch(() => null), plansEnabled().catch(() => false)]);
    let maxBytes;
    let unlimited = false;
    if (plan) {
        const capMb = Number(plan.library_storage_mb);
        if (isUnlimited(capMb)) unlimited = true;
        else maxBytes = Math.max(0, Number.isFinite(capMb) ? capMb : 600) * 1024 * 1024;
    } else if (enabled) {
        unlimited = true; // (plans on, no plan row: Classgrid staff, no plan gate applies to them)
    } else {
        const { default: UserStorageQuota } = await import("../models/UserStorageQuota.js");
        const row = userId ? await UserStorageQuota.findOne({ user_id: userId }).select("max_bytes").lean().catch(() => null) : null;
        maxBytes = Number(row?.max_bytes) > 0 ? Number(row.max_bytes) : 629145600;
    }
    if (unlimited) maxBytes = UNLIMITED_BYTES;
    return {
        used_bytes: usedBytes,
        max_bytes: maxBytes,
        percentage: unlimited || !maxBytes ? 0 : Math.min(100, (usedBytes / maxBytes) * 100),
        unlimited,
        plan: plan ? { key: plan.key, name: plan.name } : null,
        uploaded,
        generated,
    };
}

/**
 * Room in the plan's Library storage for a file the AI made (an upload from the app is checked by checkUploadAllowed).
 * These files were added with no check, so the AI answered "added to the user's AI Library" for a full Library.
 * { ok: true } or { ok: false, planName, used, cap } (used and cap as text, "590 MB"). No plan row, or a plan with
 * no storage limit: always room.
 */
export async function libraryRoomFor(user, sizeBytes = 0) {
    const s = await libraryStorageFor(user).catch(() => null);
    if (!s || s.unlimited || !s.plan) return { ok: true };
    const size = Math.max(0, Number(sizeBytes) || 0);
    if (s.used_bytes + size <= s.max_bytes) return { ok: true };
    return { ok: false, planName: s.plan.name, used: mbText(s.used_bytes / (1024 * 1024)), cap: mbText(s.max_bytes / (1024 * 1024)) };
}

/** Which of the plan's upload limits refused an upload (the refusal's `reason`; checkUploadAllowed below) */
export const UPLOAD_REASON = { size: "file_size", window: "upload_window", library: "library_full" };
/** The plan's largest file in bytes, or null when the plan does not limit it */
function uploadMaxBytes(plan) {
    const maxMb = Number(plan?.upload_max_mb);
    return !plan || isUnlimited(maxMb) || !Number.isFinite(maxMb) || maxMb < 0 ? null : maxMb * 1024 * 1024;
}
/** The refusal of a file bigger than the plan's largest upload (the same words wherever the size is found out) */
const uploadTooLargeText = (plan) => `This file is bigger than the ${plan.upload_max_mb} MB per upload of your ${plan.name} plan. Upgrade your plan, or pick a smaller file.`;

// What "files uploaded in the plan's session window" counts (owner, 2026-12-04). It was the Library's uploaded files
// alone, so deleting a file gave its place back, and a file that never gets a Library row was never counted: a
// picture the desktop app or Classgrid Code sends inside the chat request (utils/inline-images.js), a file sent on
// WhatsApp (whatsapp-inbox.service.js). Now: the Library's uploaded files made in the window, plus the upload marks
// in it (models/UsageMark.js: one for each uploaded file deleted since, dated when it was uploaded, and one for each
// of those files without a row, dated when it arrived).
//
// The window itself (owner, 2026-12-08). It was "the last 5 hours counted back from this moment", which moves all the
// time: at the limit one place came free each time the single oldest upload left it, so a person on Max (500 files)
// read "You can upload again in 5 min" for hours and got one file through at a time. Now the window stays where it
// began: it starts with the person's first upload, lasts the plan's window (window_reset_value/unit), and when it ends
// EVERY upload in it comes back together. The next window starts with the first upload made after that. Where the
// running window began is kept in one UsageMark per person (kind "upload_window", never counted as an upload).
/**
 * { limit, used, oldest, windowMs } for this plan's uploads_per_window, or null when the plan does not limit uploads.
 * oldest: the time (ms) the running window began, so "oldest + windowMs" is when all the uploads come back (null: no
 * window is running, nothing is used). A count that cannot be read is 0 (a check that fails never blocks an upload).
 */
async function uploadsInWindow(plan, userId) {
    const limit = Number(plan?.uploads_per_window);
    if (!plan || !userId || isUnlimited(limit) || !Number.isFinite(limit) || limit < 0) return null;
    const windowMs = Math.max(1, Number(plan.window_reset_value) || 5) * (UNIT_MS[plan.window_reset_unit] || UNIT_MS.hour);
    const now = Date.now();
    const { default: AiLibraryFile } = await import("../models/AiLibraryFile.js");
    const rowsFrom = (since) => ({ user_id: userId, source: "uploaded", created_at: { $gte: since } });
    const marksFrom = (since) => import("../models/UsageMark.js").then((m) => m.usageMarksSince("upload", String(userId), since, { oldest: true }))
        .catch((e) => { console.error("[plans] the upload marks could not be read:", e?.message || e); return { count: 0, oldest: null }; });
    // Where the running window began (kept from the check that started it)
    const windowKey = `upload-window:${userId}`;
    let start = null;
    try {
        const { default: UsageMark } = await import("../models/UsageMark.js");
        const kept = await UsageMark.findOne({ kind: "upload_window", key: windowKey }).select("at").lean();
        if (kept?.at) start = new Date(kept.at).getTime();
    } catch { /* it could not be read: worked out below from the uploads themselves */ }
    if (!(Number.isFinite(start) && start <= now && now < start + windowMs)) {
        // No window is running. The next one begins with the first upload made after the last window ended. With no
        // kept window (a person who uploaded before this was kept): with their earliest upload of the last window's
        // length, so what they have used comes back together at one time, never one file at a time.
        const lastEnded = Number.isFinite(start) && start <= now ? start + windowMs : 0;
        const from = new Date(Math.max(lastEnded, now - windowMs));
        const [first, marks] = await Promise.all([
            AiLibraryFile.find(rowsFrom(from)).sort({ created_at: 1 }).limit(1).select("created_at").lean().catch(() => []),
            marksFrom(from),
        ]);
        const times = [first[0]?.created_at ? new Date(first[0].created_at).getTime() : null, marks.oldest].filter((t) => Number.isFinite(t));
        // (nothing uploaded since the last window ended: nothing is used, and no window runs until the next upload)
        if (!times.length) return { limit, used: 0, oldest: null, windowMs };
        start = Math.min(...times);
        try {
            const { default: UsageMark } = await import("../models/UsageMark.js");
            await UsageMark.updateOne({ kind: "upload_window", key: windowKey }, { $set: { who: String(userId), at: new Date(start) } }, { upsert: true });
        } catch (e) {
            // (two checks at the same moment both keeping the same start: the second one finds it already kept)
            if (e?.code !== 11000) console.error("[plans] the upload window's start could not be kept:", e?.message || e);
        }
    }
    const since = new Date(start);
    const [rows, marks] = await Promise.all([AiLibraryFile.countDocuments(rowsFrom(since)).catch(() => 0), marksFrom(since)]);
    return { limit, used: (rows || 0) + (marks.count || 0), oldest: start, windowMs };
}

/**
 * How many more files this person may upload in the plan's session window right now: a number (0 = none), or null
 * when nothing limits them (no plan row, or a plan with no upload limit). For a caller that must decide without
 * waiting (a message sent while an answer works); every other caller asks checkUploadAllowed.
 */
export async function uploadsLeft(user) {
    const plan = await planOf(user).catch(() => null);
    const counted = await uploadsInWindow(plan, user?._id);
    return counted ? Math.max(0, counted.limit - counted.used) : null;
}

/**
 * Gives a person all their uploads back now (a super admin's "Reset Limit"; owner, 2026-12-08: the reset set the AI
 * usage back to 0 and left the plan's uploads used up, so a person at the upload limit stayed locked out until their
 * window ended). A fresh window begins at this moment, so nothing uploaded before it is counted any more. Nothing is
 * deleted: the files and their marks stay as they are. Resolves true when it was kept. Never throws.
 */
export async function resetUploadWindow(userId, at = new Date()) {
    if (!userId) return false;
    try {
        const { default: UsageMark } = await import("../models/UsageMark.js");
        await UsageMark.updateOne({ kind: "upload_window", key: `upload-window:${userId}` }, { $set: { who: String(userId), at: new Date(at) } }, { upsert: true });
        return true;
    } catch (e) {
        console.error("[plans] the uploads could not be given back:", e?.message || e);
        return false;
    }
}

/**
 * Writes down files that count as uploads but get no Library row (a picture sent inside the chat request, a file sent
 * on WhatsApp), so the window's count includes them. `keys`: one name per file, the same name for the same file (a
 * file written down twice is counted once). Never throws.
 */
export async function countUploads(userId, keys, at = new Date()) {
    if (!userId || !keys?.length) return;
    try {
        const { recordUsageMarks } = await import("../models/UsageMark.js");
        await recordUsageMarks(keys.map((key) => ({ kind: "upload", who: String(userId), at, key })));
    } catch (e) {
        console.error("[plans] uploads could not be counted:", e?.message || e);
    }
}

/**
 * What to do with a file attached in the chat once storage says how big it really is (owner, 2026-12-04). The chat's
 * attach button uploads straight to storage, so POST /api/ai/upload only ever saw the size the app stated: the
 * plan's largest file was checked against that, and the Library kept it as the file's size. The real size is read
 * once, the first time a message carries the file (ai-library.controller.js checkRealSizes), and this decides:
 *   { action: "unknown" }             storage did not answer: nothing changes, and it is asked again next time
 *   { action: "refuse", error }       bigger than the plan's largest upload: the file and its Library row go
 *   { action: "resize", size }        another size than the one kept: the Library row gets the real one
 *   { action: "keep" }                the size kept is the real one
 * `plan`: the person's plan row, or null (plans off, Classgrid staff: no largest file, the size is still set right).
 */
export function realSizeDecision(plan, storedBytes, realBytes) {
    const real = realBytes === null || realBytes === undefined ? NaN : Number(realBytes);
    if (!Number.isFinite(real) || real < 0) return { action: "unknown" };
    const max = uploadMaxBytes(plan);
    if (max !== null && real > max) return { action: "refuse", error: uploadTooLargeText(plan) };
    if (real !== (Number(storedBytes) || 0)) return { action: "resize", size: real };
    return { action: "keep" };
}

/**
 * May this person upload now? { ok: true } or { ok: false, status: 413, error, code: "plan_limit", reason, plan }.
 * reason (owner, 2026-12-07: "upload limit must be followed in all places as per plan"): which of the plan's upload
 * limits refused, so every app can act the same way on it:
 *   "file_size"      this one file is bigger than the plan's largest upload: the other files picked with it still go
 *   "upload_window"  the plan's files per session window are used up: nothing more goes until a place comes free
 *   "library_full"   the plan's Library storage has no room for it: a smaller file may still fit
 * All three had only the code "plan_limit", so an app could not tell them apart: the Library page went on sending
 * every file of a batch in full after the window was used up, each refused in turn.
 * sizeBytes: the file's size (of several files, the largest).
 * files: how many files are being uploaded at once (the pictures inside one chat message); 1 for a single upload.
 * inLibrary: false for a file that is not put in the Library (a picture inside the chat request, a file sent on
 * WhatsApp): its size and the window's count are checked, the Library's storage is not, since it takes no room there.
 */
export async function checkUploadAllowed(user, sizeBytes, { files = 1, inLibrary = true } = {}) {
    const plan = await planOf(user).catch(() => null);
    if (!plan) return { ok: true };
    const size = Math.max(0, Number(sizeBytes) || 0);
    const refuse = (error, reason) => ({ ok: false, status: 413, error, code: "plan_limit", reason, plan: plan.key });
    // 1. One file's size
    const maxBytes = uploadMaxBytes(plan);
    if (maxBytes !== null && size > maxBytes) return refuse(uploadTooLargeText(plan), UPLOAD_REASON.size);
    const userId = user?._id;
    if (!userId) return { ok: true };
    // 2. Files uploaded in the plan's session window (uploadsInWindow above: what is counted)
    let counted = await uploadsInWindow(plan, userId);
    const asked = Math.max(1, Math.floor(Number(files)) || 1);
    // Before the window refuses: attached files that never reached storage are not uploads (owner, 2026-12-08: a file
    // whose sending broke on the way still used one of the plan's places). The ones nobody settled yet are taken away
    // uncounted (controllers/ai-library.controller.js dropUploadsThatNeverArrived), and the window is counted again.
    if (counted && counted.limit > 0 && counted.used + asked > counted.limit && counted.oldest) {
        const dropped = await import("../controllers/ai-library.controller.js").then((m) => m.dropUploadsThatNeverArrived(userId, new Date(counted.oldest))).catch(() => 0);
        if (dropped) counted = (await uploadsInWindow(plan, userId)) || counted;
    }
    if (counted) {
        const perWindow = counted.limit;
        if (counted.used + asked > perWindow) {
            if (perWindow === 0) return refuse(`Uploading files is not part of your ${plan.name} plan. Upgrade your plan to upload files.`, UPLOAD_REASON.window);
            const period = `${Number(plan.window_reset_value) || 5} ${plan.window_reset_unit || "hour"}${(Number(plan.window_reset_value) || 5) === 1 ? "" : "s"}`;
            // (several files at once that do not all fit, with places still free: the sentence says how many fit now)
            const left = Math.floor(perWindow - counted.used);
            if (asked > 1 && left >= 1) return refuse(`You can upload ${perWindow} file${perWindow === 1 ? "" : "s"} every ${period} on your ${plan.name} plan, and ${left} more right now. Send fewer files, or upgrade your plan for more.`, UPLOAD_REASON.window);
            const oldest = counted.oldest ?? Date.now();
            return refuse(`You can upload ${perWindow} file${perWindow === 1 ? "" : "s"} every ${period} on your ${plan.name} plan. You can upload again ${untilText(oldest + counted.windowMs - Date.now())}, or upgrade your plan for more.`, UPLOAD_REASON.window);
        }
    }
    if (!inLibrary) return { ok: true };
    const { default: AiLibraryFile } = await import("../models/AiLibraryFile.js");
    // 3. The Library's storage
    const capMb = Number(plan.library_storage_mb);
    if (!isUnlimited(capMb) && Number.isFinite(capMb) && capMb >= 0) {
        const [row] = await AiLibraryFile.aggregate([{ $match: { user_id: userId } }, { $group: { _id: null, bytes: { $sum: "$size_bytes" } } }]).catch(() => []);
        const usedBytes = row?.bytes || 0;
        if (usedBytes + size > capMb * 1024 * 1024) {
            return refuse(`Your Library is full: ${mbText(usedBytes / (1024 * 1024))} of ${mbText(capMb)} on your ${plan.name} plan. Delete files in the Library, or upgrade your plan for more space.`, UPLOAD_REASON.library);
        }
    }
    return { ok: true };
}
