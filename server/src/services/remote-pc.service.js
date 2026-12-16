import { withCleanTitles } from "../utils/chat-title.js";
// Remote PC (owner, 2026-11-18; plan: C:\CLASSGRIDPLATFORM\plans\remote-control.md): a chat on the person's computer
// (the desktop app, Classgrid Code, the VS Code extension) is followed and answered from the phone, like Claude Code's
// Remote Control. "/remote" in that chat turns it on (ai-chat.controller.js, before the model is called).
//
// The work stays on the computer: the AI runs on our server as always, and its steps on the computer go to the app's
// runner socket (local-runner.service.js), the way a woken chat's steps do (chat-wake.service.js).
//
//   - Live: every event of an answer in a remote chat (the computer's own answer, through the durable turn's mirror,
//     and a message sent from the phone, through runAgentTask's events) goes to the person's sockets as
//     "remote:live" { sessionId, event }, and is kept in Redis while the answer runs, so a phone that opens the chat
//     in the middle gets what it missed (liveEvents). "remote:turn" { sessionId, phase: start|end, question, from }
//     marks an answer's start and end.
//   - A message from the phone (sendFromPhone) runs the chat the way the computer runs it (its app and mode), with
//     the permission mode the phone picked (Turbo included: owner, 2026-11-18). The computer's app shows it live
//     through the woken-chat events it already listens to (chat:woke / chat:woke-live), so the desktop app needs no
//     new version to show it.
//   - Questions ("may I run this?") go to the phone with the other live events; it answers them with
//     POST /api/ai/permission/:id like the computer does (the first answer wins).
import crypto from "node:crypto";
import redis from "../config/redis.js";
import RemoteChat, { RemoteDevice } from "../models/RemoteChat.js";
import User from "../models/User.js";
import { getIO } from "./socket.service.js";
import { primarySupabaseClient } from "../config/supabaseClient.js";

const LIVE = (sessionId) => `remote:live:${sessionId}`;
const ON_SET = (userId) => `remote:on:${userId}`;
const STOP = (sessionId) => `remote:stop:${sessionId}`;
const RUNNING = (sessionId) => `remote:running:${sessionId}`;
const TURN_OF = (sessionId) => `remote:turn:${sessionId}`;
// A turn's own key (owner's phone voice in a Remote PC chat, 2026-12-16): every answer in a remote chat has one, so
// the phone can tell its own message's answer from any other answer in the chat. A message from the phone brings its
// key itself (clientTurnId, made on the phone for that one message); any other answer gets one made here.
//   SENT       a phone message with this key was taken: the same message arriving again (the phone's request tried a
//              second time on the rescue server, its first answer lost on the way) is not run twice
//   CANCELLED  the phone stopped the message with this key: it is not started if it arrives after the Stop
//   ENDED      the last answer that ended in the chat, with its key, for a phone that missed the end (locked, no line)
const SENT = (sessionId, key) => `remote:sent:${sessionId}:${key}`;
const CANCELLED = (sessionId, key) => `remote:cancelled:${sessionId}:${key}`;
const ENDED = (sessionId) => `remote:ended:${sessionId}`;
const TURN_KEY_KEPT_S = 10 * 60;
const TURN_KEY = /^[A-Za-z0-9_-]{8,64}$/;
/** A turn key the phone sent, or null when it sent none or one that is not a key. */
export const cleanTurnKey = (v) => (typeof v === "string" && TURN_KEY.test(v) ? v : null);
const LIVE_KEEP = 5000; // events kept for a phone that opens the chat mid-answer
const LIVE_TTL_S = 6 * 60 * 60;
const CHAT_ID = /^[0-9a-f-]{36}$/i;
const PERMISSION_MODES = new Set(["review", "default", "auto", "turbo"]);

// The events of an answer the phone shows: everything the computer's chat shows of it (the words, the thinking, every
// step with what it read, wrote and ran, helpers, the plan, the web pages it cited, questions, pictures, the end).
// Only what drives the computer's own loop (turn_info, round_end, tool_done, pc_tool_call, local_loop) stays there.
const LIVE_TYPES = new Set([
    "token", "thought", "status", "tool_start", "tool_result", "tool_stage", "generated_image", "answer", "error",
    "permission_request", "permission_resolved", "helper_progress", "plan_step_update", "chat_ended", "limit_ended",
    "sources", "checkpoint", "file_update", "title_updated",
]);
// A step's result as the phone gets it: a command's whole output up to this (the computer's chat shows it all; a
// longer one is cut, as the events are also kept in Redis for a phone that opens the chat later)
export const LIVE_RESULT_CHARS = 20000;
// A file a phone message sends along (the same shape the chat sends to the AI: streamAskAi's body.attachments).
// How many: the plan's files in one message (plan-limits.service.js filesPerMessage; sendFromPhone asks it). This is
// only the most kept where the plan is not asked (a turn the computer itself started, already taken by the chat).
const MAX_ATTACHMENTS = 50;

const emit = (userId, name, data) => { try { getIO().to(String(userId)).emit(name, data); } catch { /* no socket server */ } };

/** The event as the phone gets it: a step's result is cut at LIVE_RESULT_CHARS. */
export function liveEventOf(event) {
    if (!event || !LIVE_TYPES.has(event.type)) return null;
    if (event.type === "tool_result") {
        // (a result that is an object, a tool's own card data, goes as it is; text is cut)
        const r = event.result;
        return typeof r === "string" || r === undefined || r === null ? { ...event, result: String(r ?? "").slice(0, LIVE_RESULT_CHARS) } : event;
    }
    return event;
}

/** The files a phone message sends along: [{ url, name, mimeType }] (web links only, at most `most`), else [] */
export function cleanAttachments(list, most = MAX_ATTACHMENTS) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const a of list) {
        const url = typeof a?.url === "string" ? a.url.trim() : "";
        if (!/^https:\/\/\S+$/i.test(url) || url.length > 4000) continue;
        out.push({
            url,
            name: (typeof a.name === "string" && a.name.trim() ? a.name.trim() : url.split(/[?#]/)[0].split("/").pop() || "file").slice(0, 200),
            mimeType: typeof a.mimeType === "string" && a.mimeType ? a.mimeType.slice(0, 120) : "application/octet-stream",
        });
        if (out.length >= most) break;
    }
    return out;
}

/** Whether this chat is a Remote PC chat that is on (cached per person in Redis; MongoDB holds it). */
export async function remoteChatOn(userId, sessionId) {
    if (!userId || !CHAT_ID.test(String(sessionId || ""))) return false;
    const cached = await redis.sismember(ON_SET(userId), String(sessionId)).catch(() => null);
    if (cached === 1) return true;
    const exists = await redis.exists(ON_SET(userId)).catch(() => 0);
    if (exists) return false;
    // (no cache yet: built from MongoDB once)
    const on = await RemoteChat.find({ userId, on: true }).select("sessionId").lean().catch(() => null);
    if (!on) return false;
    const ids = on.map((r) => r.sessionId);
    const m = redis.multi().del(ON_SET(userId));
    if (ids.length) m.sadd(ON_SET(userId), ...ids);
    else m.sadd(ON_SET(userId), "-"); // (an empty set can't be kept: "-" marks "none")
    await m.expire(ON_SET(userId), 24 * 60 * 60).exec().catch(() => {});
    return ids.includes(String(sessionId));
}

/** This computer allows Remote PC (its app's switch; no switch saved = allowed). */
export async function deviceAllowed(userId, deviceId) {
    if (!deviceId) return true;
    const row = await RemoteDevice.findOne({ userId, deviceId: String(deviceId) }).select("allowed").lean().catch(() => null);
    return row?.allowed !== false;
}

/** A computer's Remote PC settings, as its app shows them: { allowed, defaultMode } (on and Default until saved). */
export async function deviceSettings(userId, deviceId) {
    const row = await RemoteDevice.findOne({ userId, deviceId: String(deviceId) }).select("allowed defaultMode").lean().catch(() => null);
    return { allowed: row?.allowed !== false, defaultMode: row?.defaultMode || "default" };
}

/** The computer's app saved its Remote PC settings: its switch (allowed) and the phone's starting mode. */
export async function setDeviceAllowed(userId, deviceId, allowed, defaultMode = undefined) {
    const set = {};
    if (typeof allowed === "boolean") set.allowed = allowed;
    if (PERMISSION_MODES.has(defaultMode)) set.defaultMode = defaultMode;
    if (!Object.keys(set).length) return;
    await RemoteDevice.updateOne({ userId, deviceId: String(deviceId) }, { $set: set }, { upsert: true });
    emit(userId, "remote:chats", { deviceId: String(deviceId), ...set });
}

/** Turns Remote PC on or off for a chat. Returns the chat's record. */
export async function setRemoteChat({ userId, sessionId, on, deviceId = null, deviceName = null, deviceKind = null, clientApp = "desktop", appMode = null }) {
    // (turned on again while it is on: it keeps the time it was turned on)
    const before = on ? await RemoteChat.findOne({ userId, sessionId: String(sessionId), on: true }).lean().catch(() => null) : null;
    const row = await RemoteChat.findOneAndUpdate(
        { userId, sessionId: String(sessionId) },
        { $set: { on: !!on, ...(on ? { deviceId, deviceName, deviceKind, clientApp: clientApp || "desktop", appMode, ...(before ? {} : { turnedOnAt: new Date() }) } : {}) } },
        { upsert: true, new: true },
    ).lean();
    await redis.del(ON_SET(userId)).catch(() => {});
    emit(userId, "remote:chats", { sessionId: String(sessionId), on: !!on });
    return row;
}

/** The person's Remote PC chats for the phone: title, computer, online, answering now. */
export async function listRemoteChats(user) {
    const rows = await RemoteChat.find({ userId: user._id, on: true }).sort({ updatedAt: -1 }).limit(100).lean();
    if (!rows.length) return [];
    const ids = rows.map((r) => r.sessionId);
    const { data } = await primarySupabaseClient.from("ai_chat_sessions").select("id, title, created_at").in("id", ids).eq("user_email", user.email);
    const byId = new Map(withCleanTitles(data).map((c) => [c.id, c]));
    const { deviceStatus } = await import("./remote-device.service.js");
    const { chatAnswering } = await import("./chat-wake.service.js");
    // Each chat's own computer and app (a connection that did not say its computer counts for any of them):
    // "connected", "background" (the Classgrid app's window is closed, it runs in the tray) or "offline"
    const stateOf = new Map();
    const keyOf = (r) => `${r.deviceId || ""}|${r.deviceKind || ""}`;
    for (const r of rows) {
        if (stateOf.has(keyOf(r))) continue;
        const st = await deviceStatus(String(user._id), r.deviceId || null, r.deviceKind || null).catch(() => null);
        stateOf.set(keyOf(r), st?.state || "offline");
    }
    const devices = await RemoteDevice.find({ userId: user._id }).select("deviceId allowed defaultMode").lean().catch(() => []);
    const deviceOf = new Map((devices || []).map((d) => [d.deviceId, d]));
    return Promise.all(rows.filter((r) => byId.has(r.sessionId)).map(async (r) => ({
        sessionId: r.sessionId,
        title: byId.get(r.sessionId)?.title || "New chat",
        deviceName: r.deviceName || "Your computer",
        deviceId: r.deviceId || null,
        online: stateOf.get(keyOf(r)) !== "offline",
        state: stateOf.get(keyOf(r)) || "offline",
        allowed: deviceOf.get(r.deviceId)?.allowed !== false,
        defaultMode: deviceOf.get(r.deviceId)?.defaultMode || "default",
        answering: await chatAnswering(String(user._id), r.sessionId).catch(() => false),
        updatedAt: r.updatedAt,
    })));
}

/**
 * An answer started in a remote chat: what the phone has of the last one is cleared, and the phone is told.
 * turnId: the computer's own answer (its durable turn), which the phone's Stop ends.
 */
export async function remoteTurnStarted(userId, sessionId, { question = "", from = "computer", turnId = null, attachments = [], key = null } = {}) {
    const files = cleanAttachments(attachments);
    // key: this answer's own (the phone's for its message, else made here); it comes again with the answer's end
    const turn = { question: String(question || "").slice(0, 20000), from, turnId, key: cleanTurnKey(key) || crypto.randomUUID(), ...(files.length ? { attachments: files } : {}) };
    const m = redis.multi().del(LIVE(sessionId)).set(TURN_OF(sessionId), JSON.stringify(turn), "EX", LIVE_TTL_S);
    await m.exec().catch(() => {});
    emit(userId, "remote:turn", { sessionId, phase: "start", ...turn });
}

/**
 * The answer ended: the phone reads the saved chat again. Its live events are kept a little while for a late phone,
 * with which answer it was (ENDED), and the end names it (key, turnId), so a phone waiting for another answer does
 * not take this end for its own.
 */
export async function remoteTurnEnded(userId, sessionId) {
    let turn = null;
    try { turn = JSON.parse((await redis.get(TURN_OF(sessionId)).catch(() => null)) || "null"); } catch { turn = null; }
    const ended = turn ? { key: turn.key || null, turnId: turn.turnId || null, from: turn.from || null, question: turn.question || "", endedAt: Date.now() } : null;
    const m = redis.multi().expire(LIVE(sessionId), TURN_KEY_KEPT_S).del(TURN_OF(sessionId));
    if (ended) m.set(ENDED(sessionId), JSON.stringify(ended), "EX", TURN_KEY_KEPT_S);
    await m.exec().catch(() => {});
    emit(userId, "remote:turn", { sessionId, phase: "end", ...(ended ? { key: ended.key, turnId: ended.turnId } : {}) });
}

/**
 * One event of an answer in a remote chat: to the phone, and kept for a phone that opens the chat later.
 * computerOnStream: the computer's app is on the answer's stream (someone may be at the computer). A question asked
 * while it is not ("may I run this?", from a message sent from the phone, or with the computer's app gone) also goes
 * to the phone as a push, "Your computer needs your OK" (owner, 2026-11-18; Claude Code sends none while the person
 * is at the computer either).
 */
export function mirrorRemoteEvent(userId, sessionId, event, { computerOnStream = false } = {}) {
    const ev = liveEventOf(event);
    if (!ev || !userId || !sessionId) return;
    emit(userId, "remote:live", { sessionId, event: ev });
    redis.multi().rpush(LIVE(sessionId), JSON.stringify(ev)).ltrim(LIVE(sessionId), -LIVE_KEEP, -1).expire(LIVE(sessionId), LIVE_TTL_S).exec().catch(() => {});
    if (ev.type === "permission_request" && !computerOnStream) {
        import("./user-push.service.js")
            .then((m) => m.pushRemoteQuestion({ userId, sessionId, title: ev.title, detail: ev.detail }))
            .catch(() => {});
    }
}

/**
 * The answer running now in a remote chat, for a phone that opens it in the middle: { running, question, from,
 * turnId, key, events } (running false and no events when none runs).
 * endedKey: the phone waits for the answer with this key and may have missed its end. When no answer runs and the
 * last one that ended is that one, it comes as `ended` { key, turnId, from, question, endedAt, events } (its events
 * are kept TURN_KEY_KEPT_S after the end, until the next answer starts).
 */
export async function liveState(sessionId, { endedKey = null } = {}) {
    const [raw, turn, last] = await Promise.all([
        redis.lrange(LIVE(sessionId), 0, -1).catch(() => []),
        redis.get(TURN_OF(sessionId)).catch(() => null),
        endedKey ? redis.get(ENDED(sessionId)).catch(() => null) : null,
    ]);
    let t = null;
    try { t = turn ? JSON.parse(turn) : null; } catch { t = null; }
    let e = null;
    try { e = !t && last ? JSON.parse(last) : null; } catch { e = null; }
    if (e && e.key !== endedKey) e = null;
    const events = [];
    for (const s of t || e ? raw || [] : []) { try { events.push(JSON.parse(s)); } catch { /* skip */ } }
    return {
        running: !!t, question: t?.question || "", from: t?.from || null, turnId: t?.turnId || null, key: t?.key || null,
        ...(t?.attachments?.length ? { attachments: t.attachments } : {}),
        events: t ? events : [],
        ...(e ? { ended: { ...e, events } } : {}),
    };
}

/**
 * A message from the phone into a remote chat. Runs it on our server the way the computer runs the chat (its app,
 * its mode, the phone's permission mode), its steps on the computer through the app's runner socket. Returns
 * { ok } at once, or { error, code } when it can't run now: not a remote chat, the computer is offline, or the chat is
 * answering already.
 */
export async function sendFromPhone(user, sessionId, { question, permissionMode, selectedModel, effort, attachments, command, isEdit = false, clientTurnId = null } = {}, { stopWaitMs = 6000 } = {}) {
    const userId = String(user._id);
    const text = String(question || "").trim();
    // The message's own key from the phone (see SENT above). The same message a second time is answered as taken and
    // not run again; one the phone already stopped is not started. A message that is refused below gives its key
    // back (refuse), so the phone's next try of it is looked at afresh.
    const key = cleanTurnKey(clientTurnId);
    if (key) {
        if (await redis.exists(CANCELLED(sessionId, key)).catch(() => 0)) return { error: "Stopped.", code: "cancelled" };
        const first = await redis.set(SENT(sessionId, key), "1", "EX", TURN_KEY_KEPT_S, "NX").catch(() => "OK");
        if (!first) return { ok: true, key, duplicate: true };
    }
    const refuse = async (out) => { if (key) await redis.del(SENT(sessionId, key)).catch(() => {}); return out; };
    // (the plan's files in one message: it was a fixed 10, so files 11 to 15 of a Max message were dropped silently.
    // More than the plan allows is refused with the chat's own sentence, never cut without a word.)
    const { filesPerMessage, planOf } = await import("./plan-limits.service.js");
    const mostFiles = await filesPerMessage(user).catch(() => null);
    const sentFiles = cleanAttachments(attachments);
    if (mostFiles && sentFiles.length > mostFiles) {
        const planRow = await planOf(user).catch(() => null);
        return refuse({ error: `You can attach up to ${mostFiles} pictures or files in one message${planRow ? ` on your ${planRow.name} plan` : ""}. Send the rest in another message.`, code: "files_per_message" });
    }
    const files = sentFiles;
    if (!text && !files.length) return refuse({ error: "Write a message first.", code: "empty" });
    const row = await RemoteChat.findOne({ userId: user._id, sessionId: String(sessionId), on: true }).lean();
    if (!row) return refuse({ error: "Remote PC is off for this chat. Type /remote in it on your computer.", code: "not_remote" });
    if (!(await deviceAllowed(user._id, row.deviceId))) return refuse({ error: "Remote PC is turned off on that computer (Settings, General, Remote PC in the Classgrid app there).", code: "not_allowed" });
    // (that chat's own computer: another computer of the person being on doesn't make this one reachable)
    const { deviceOnline } = await import("./remote-device.service.js");
    if (!(await deviceOnline(userId, row.deviceId || null, row.deviceKind || null))) return refuse({ error: "Your computer is offline. Open Classgrid on it and try again.", code: "offline" });
    const { chatAnswering } = await import("./chat-wake.service.js");
    // An answer that was just stopped is still ending (it saves what it wrote, up to a few seconds): the message waits
    // for it instead of being refused as busy (the owner's phone, 2026-11-18 09:24 IST: Stop, then a message a second
    // later, was refused with "This chat is answering right now")
    if (await chatAnswering(userId, sessionId)) await stoppedAnswerEnded(userId, sessionId, stopWaitMs);
    if (await chatAnswering(userId, sessionId)) return refuse({ error: "This chat is answering right now. Wait for it to finish, or stop it.", code: "busy" });
    // (the run's mark holds the message's key until its answer has started, so a Stop meant for this message finds it)
    const took = await redis.set(RUNNING(sessionId), key || "1", "EX", 6 * 60 * 60, "NX").catch(() => null);
    if (!took) return refuse({ error: "This chat is answering right now. Wait for it to finish, or stop it.", code: "busy" });
    await redis.del(STOP(sessionId)).catch(() => {});
    runFromPhone(user, row, text, { permissionMode, selectedModel, effort, attachments: files, command, isEdit: isEdit === true, key })
        .catch((e) => console.error("[Remote PC] a message from the phone failed:", e?.message || e))
        .finally(() => redis.del(RUNNING(sessionId)).catch(() => {}));
    return key ? { ok: true, key } : { ok: true };
}

// Waits (up to waitMs) for an answer that Stop ended to finish ending (it saves what it wrote, up to 3 seconds). Returns
// at once when the answer running was not stopped (its run key is that answer's own id, not Stop's "stopped-" mark, and
// no Stop of the phone's own run is pending). Once it has ended, Stop's mark is taken away: it was only there to stop
// that answer, and it held the chat as "answering" for its 8 seconds.
async function stoppedAnswerEnded(userId, sessionId, waitMs) {
    const runKey = `chat:run:${userId}:${sessionId}`;
    const mark = String((await redis.get(runKey).catch(() => null)) || "");
    const phoneStopped = (await redis.exists(STOP(sessionId)).catch(() => 0)) === 1;
    if (!mark.startsWith("stopped-") && !phoneStopped) return;
    const working = async () => (await redis.hexists(`ai:working:${userId}`, String(sessionId)).catch(() => 0)) === 1
        || (await redis.exists(RUNNING(sessionId)).catch(() => 0)) === 1;
    const until = Date.now() + waitMs;
    while (Date.now() < until && (await working())) await new Promise((r) => setTimeout(r, 250));
    if (await working()) return;
    if (mark.startsWith("stopped-") && (await redis.get(runKey).catch(() => null)) === mark) await redis.del(runKey).catch(() => {});
}

async function runFromPhone(user, row, question, { permissionMode, selectedModel, effort, attachments = [], command, isEdit = false, key = null } = {}) {
    const userId = String(user._id);
    const sessionId = row.sessionId;
    // (the phone stopped this very message while it was on its way: it is not started)
    if (key && (await redis.exists(CANCELLED(sessionId, key)).catch(() => 0))) return;
    // The chat's own model and effort when the phone picked none (how the computer last used it: chatwake meta)
    let meta = {};
    try { meta = JSON.parse((await redis.get(`chatwake:meta:${sessionId}`)) || "{}"); } catch { /* none */ }
    const stop = new AbortController();
    const stopCheck = setInterval(async () => {
        if (await redis.exists(STOP(sessionId)).catch(() => 0)) stop.abort();
    }, 1000);
    stopCheck.unref?.();
    await remoteTurnStarted(userId, sessionId, { question, from: "phone", attachments, key });
    // The computer's app shows it like a woken chat: the start, the live answer, then the saved chat at the end
    // (with the question, so the computer's chat shows it at once above the answer; an app from before shows it at the end)
    emit(userId, "chat:woke", { sessionId, phase: "start", question, ...(attachments.length ? { attachments } : {}) });
    // The model picked on the phone is the chat's model on the computer too (owner, 2026-11-18: "select the model on the
    // phone, and it is shared with the computer"): the computer's open chat sets its picker to it (AskAiPanel)
    if (selectedModel) emit(userId, "remote:model", { sessionId, selectedModel, effort: effort || null });
    const fullUser = await User.findById(user._id).select("-password -verificationToken");
    try {
        const clientApp = row.clientApp || meta.clientApp || "desktop";
        // The chat's project, worked on in the chat's own computer's copy, as for a message typed there (see chatProjectId)
        const projectId = await chatProjectId(sessionId);
        const { runAgentTask } = await import("./whatsapp-call.service.js");
        await runAgentTask(fullUser || user, question, projectId, null, sessionId, null, {
            clientApp,
            // The tools are picked by the message and the chat's recent ones, as for a message typed on the computer, not
            // all of them at once (runAgentTask's default, for WhatsApp tasks): the same tools and rules give the same
            // prompt, which the model's prompt cache serves again (owner, 2026-11-18: every phone message was a full miss)
            allTools: false,
            ...(row.appMode || meta.appMode ? { appMode: row.appMode || meta.appMode } : {}),
            permissionMode: PERMISSION_MODES.has(permissionMode) ? permissionMode : (meta.permissionMode || "default"),
            ...(selectedModel || meta.selectedModel ? { selectedModel: selectedModel || meta.selectedModel } : {}),
            ...(effort || meta.effort ? { effort: effort || meta.effort } : {}),
            // the chat's computer: its folder project and its copy of a cloud project are used, as when typed there
            ...(row.deviceId ? { deviceId: row.deviceId } : {}),
            // a photo or file sent from the phone reaches the AI like one attached on the computer
            ...(attachments.length ? { attachments, fileUrls: attachments.map((a) => a.url) } : {}),
            // (the chat checks it is one of its "/" commands for this mode, as for the computer's own box)
            ...(command ? { command } : {}),
            // (an edited question sent again: the chat adds its edit note, as for the phone's and the website's chats)
            ...(isEdit ? { isEdit: true } : {}),
            remoteFrom: "phone",
            // the answer's checkpoint on the computer (the app keeps its before-copies under it): Review and Undo of
            // what it changed there, on the phone and in the app, as for an answer typed on the computer
            localCheckpoint: String(Date.now()),
        }, stop.signal, (data) => {
            mirrorRemoteEvent(userId, sessionId, data);
            if (["token", "thought", "tool_start", "tool_result", "tool_stage", "status"].includes(data?.type)) {
                const event = data.type === "tool_result" ? { ...data, result: String(data.result ?? "").slice(0, 4000) } : data;
                emit(userId, "chat:woke-live", { sessionId, event });
            }
        });
    } finally {
        clearInterval(stopCheck);
        await redis.del(STOP(sessionId)).catch(() => {});
        emit(userId, "chat:woke", { sessionId, phase: "end" });
        await remoteTurnEnded(userId, sessionId);
    }
}

/**
 * The chat's project (the one on the computer's screen, else the one the chat belongs to), named with a message sent
 * from the phone like the computer's app names it with each message (body.projectId, with the chat's computer as
 * body.deviceId): the answer then works in that computer's copy of it and links the chat to it there
 * (linkChatToProject), exactly as for a message typed on the computer. null when the chat has no project.
 * A phone message named no project before (the phone has no project picker), so it ran as "Studio with No project":
 * its link to the project on screen and to the computer's copy was taken away (forgetChatScreenProject), and a project
 * in both places ran in its CLOUD copy: the cloud rules and tools, file tools and terminal commands sent to the cloud
 * sandbox, no computer tool, and 20 s at every message opening the sandbox for the cloud copy's editor notes (the
 * owner's chat d85e65e3, 2026-11-18: "bb" from the phone took 22.6 s and missed the prompt cache; "on pc open Spotify"
 * ran its PowerShell in the sandbox, "Timed out while waiting for handshake"; "hey see my project" read the project
 * from GitHub after its file tools timed out on the sandbox).
 */
export async function chatProjectId(sessionId) {
    try {
        const { projectForChat } = await import("./ide-project.service.js");
        const project = await projectForChat(String(sessionId));
        return project?._id ? String(project._id) : null;
    } catch (e) {
        console.warn("[Remote PC] the chat's project could not be looked up:", e?.message || e);
        return null;
    }
}

// The memory the person saved in their other Classgrid accounts on the computer (body.computerMemory, sent by the
// desktop app with every message), as the computer's last message in a Remote PC chat sent it, for the messages sent
// from the phone into that chat
const COMPUTER_MEMORY = (sessionId) => `remote:compmem:${sessionId}`;
const COMPUTER_MEMORY_CHARS = 300000;
/**
 * The other accounts' memory for this message (streamAskAi's <memory_from_other_accounts>): what the desktop app sent
 * with it, or, for a message sent from the phone into a Remote PC chat, what the computer sent with its last message in
 * that chat. Without it the phone's messages had less memory than the computer's and a different prompt (no prompt
 * cache). remoteChat: the chat is a Remote PC chat (only those are kept).
 */
export async function computerMemoryFor(body, { remoteChat = false, sessionId = null } = {}) {
    if (body?.clientApp !== "desktop") return [];
    const key = remoteChat && sessionId ? COMPUTER_MEMORY(String(sessionId)) : null;
    if (body.remoteFrom === "phone") {
        if (!key) return [];
        try {
            const kept = JSON.parse((await redis.get(key)) || "[]");
            return Array.isArray(kept) ? kept.slice(0, 5) : [];
        } catch {
            return [];
        }
    }
    const list = Array.isArray(body.computerMemory) ? body.computerMemory.slice(0, 5) : [];
    if (key) {
        // (none sent: the computer has no other account's memory now, so none is kept either)
        const text = JSON.stringify(list);
        if (list.length && text.length <= COMPUTER_MEMORY_CHARS) redis.set(key, text, "EX", 30 * 24 * 60 * 60).catch(() => {});
        else redis.del(key).catch(() => {});
    }
    return list;
}

/**
 * Stop from the phone: a message the phone sent (its run checks every second), or the computer's own answer (its
 * durable turn, stopped like the phone's Stop of its own answer: durable-turn.service.js stopTurn). Returns
 * { ok, turnId } (turnId: the computer's answer the caller stops).
 * key: Stop of one message only, the phone's own with this key (a spoken turn). That message is not started if it has
 * not arrived yet, and the answer running is stopped only when it is that message's: another answer in the chat
 * (the computer's own, a typed message's) goes on, and { ok, stopped: false } comes back.
 */
export async function stopRemote(userId, sessionId, { key = null } = {}) {
    const mine = cleanTurnKey(key);
    if (mine) {
        await redis.set(CANCELLED(sessionId, mine), "1", "EX", TURN_KEY_KEPT_S).catch(() => {});
        const [holder, live] = await Promise.all([redis.get(RUNNING(sessionId)).catch(() => null), liveState(sessionId)]);
        if (holder !== mine && live.key !== mine) return { ok: true, stopped: false, turnId: null };
    }
    await redis.set(STOP(sessionId), "1", "EX", 60).catch(() => {});
    // The answer itself stops on the server too, the way a newer message stops an older one (streamAskAi checks the
    // chat's run key every 3 seconds and ends, saving what it wrote with "(Stopped.)"). Ending only the phone's run was
    // not enough: the answer went on to the end and saved the whole of it (found testing Stop on the phone,
    // 2026-11-18). Short-lived, so the next message is not taken for a running one.
    const runKey = `chat:run:${userId}:${sessionId}`;
    if (await redis.exists(runKey).catch(() => 0)) await redis.set(runKey, `stopped-${Date.now()}`, "EX", 8).catch(() => {});
    const { turnId } = await liveState(sessionId);
    return { ok: true, turnId };
}

/**
 * The phone's Details of a Remote PC chat (GET /api/remote/chats/:id/details): the computer, whether it is connected,
 * since when and for how long in all, the project (folder) the chat works in on it, the chat's mode and app, and when
 * Remote PC was turned on. null when Remote PC is off for the chat.
 */
export async function remoteChatDetails(user, sessionId) {
    const userId = String(user._id);
    const row = await RemoteChat.findOne({ userId: user._id, sessionId: String(sessionId), on: true }).lean();
    if (!row) return null;
    const { deviceConnection } = await import("./remote-device.service.js");
    const [conn, project, meta] = await Promise.all([
        deviceConnection(userId, row.deviceId || null, { kind: row.deviceKind || null }).catch(() => ({ online: false, state: "offline", connectedSince: null, totalConnectedMs: 0 })),
        chatProject(sessionId),
        // the model and effort the chat last ran with (on the computer or from the phone): the phone's picker shows it
        redis.get(`chatwake:meta:${sessionId}`).then((v) => JSON.parse(v || "{}")).catch(() => ({})),
    ]);
    const turnedOn = row.turnedOnAt || row.createdAt || null;
    return {
        deviceId: row.deviceId || null,
        deviceName: row.deviceName || "Your computer",
        deviceKind: row.deviceKind || (!row.deviceName || /^Classgrid desktop app/.test(String(row.deviceName)) ? "desktop" : "editor"),
        online: conn.online,
        state: conn.state || (conn.online ? "connected" : "offline"),
        connectedSince: conn.connectedSince,
        totalConnectedMs: conn.totalConnectedMs,
        project,
        mode: row.appMode || "agent",
        clientApp: row.clientApp || "desktop",
        turnedOnAt: turnedOn ? new Date(turnedOn).toISOString() : null,
        selectedModel: typeof meta?.selectedModel === "string" ? meta.selectedModel : null,
        effort: meta?.effort === "low" || meta?.effort === "high" ? meta.effort : null,
    };
}

// The project the chat works in: { name, path } (path: its folder on the computer; null for a project on our servers)
async function chatProject(sessionId) {
    try {
        const { projectForChat } = await import("./ide-project.service.js");
        const p = await projectForChat(String(sessionId));
        if (!p) return null;
        return { name: p.name || null, path: p.location === "local" ? p.localPath || null : null };
    } catch {
        return null;
    }
}
