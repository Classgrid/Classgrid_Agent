// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
/*
 * Local runner: a project the user opened from a folder on their own computer (IdeProject.location "local") has
 * its file and terminal tools run by the Classgrid desktop app on that computer, not on our cloud sandbox.
 * The app keeps a socket open with auth.runner = true; it joins the room runner:<userId>. A tool call is sent to
 * that room with an acknowledgement and the app answers with the tool's text.
 */
import crypto from "node:crypto";
import { getIO } from "./socket.service.js";
import { projectForChat } from "./ide-project.service.js";
import redis from "../config/redis.js";
import { JOB_TOOLS, noSuchJobHere, betterJobReply } from "../utils/runner-job-reply.js";
import { appOf, socketApp, jobIdOf, jobStartedIn, pinnedFirst, mayBorrow } from "../utils/runner-pin.js";
import { inHelper, helperScope } from "../utils/step-scope.js";
import { markHelperJob, HELPER_JOB_NOTE } from "../utils/helper-jobs.js";

// ── The app that is chatting runs the step itself (owner's requirement, 2026-11-09) ──────────────────────────
// While an answer streams to the desktop app or Classgrid Code and the app said it can run steps (body.pcTools),
// streamAskAi registers an executor for the user. Every step on the computer is then sent down THAT answer's own
// stream as a `pc_tool_call` event; the app runs it with its runner and posts the reply to POST /api/ai/pc-tool-result.
// No separate socket between the AI and the terminal: the result travels back on the same line the chat uses, to the
// very app the user is typing in (never "the oldest connection"). The socket below stays only as the fallback: turns
// with no app on the stream (wake-ups, WhatsApp tasks), helpers that outlive the answer, and older apps.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// One executor per answer in progress: { userId, sessionId, send(event) => boolean, alive() => boolean }. A step is
// sent to the answer's own app (by chat), so the desktop app, Classgrid Code and the website used at the same time
// each get their own steps (keyed by user alone, a second app's answer took over the first one's steps, 2026-11-10).
const pcExecutors = new Set();
export function registerPcExecutor(exec) {
    exec.userId = String(exec.userId);
    exec.sessionId = exec.sessionId ? String(exec.sessionId) : null;
    pcExecutors.add(exec);
    return () => { pcExecutors.delete(exec); };
}
export function pcExecutorFor(userId, sessionId) {
    const u = String(userId);
    const live = [...pcExecutors].filter((e) => e.userId === u && e.alive());
    if (!live.length) return null;
    if (sessionId) {
        const own = live.find((e) => e.sessionId === String(sessionId));
        if (own) return own;
    }
    // No chat named (a lookup before the answer, a repo sync): only when the user has a single answer running is it
    // clear which app to ask; otherwise the socket path decides
    return live.length === 1 ? live[0] : null;
}
// A step waiting for the app's reply looks for it every 300 ms (the reply may land on another server process). When
// it lands on this one, the step is woken at once: each step on the computer was waiting 150 ms more on average for
// nothing (owner, 2026-12-16: "increase speed"). id -> the call that ends the wait
const pcWaiters = new Map();
const PC_RESULT = (id) => `ai:pctool:res:${id}`;
const PC_OWNER = (id) => `ai:pctool:owner:${id}`;
export const PC_REPLY_CHARS = 300000; // same cap as the runner's own replies (desktop/runner.js REPLY_CHARS)
// How long the server waits for the app's reply: the AI's own timeout_seconds (plus a minute for the app), else the
// tool's usual limit
const pcTimeoutFor = (tool, args) => {
    const chosen = Number(args?.timeout_seconds);
    if (Number.isFinite(chosen) && chosen > 0) return (Math.min(600, Math.max(5, chosen)) + 60) * 1000;
    return timeoutFor(tool, args);
};
async function askViaApp(exec, userId, tool, payload) {
    const id = crypto.randomBytes(12).toString("hex");
    await redis.set(PC_OWNER(id), String(userId), "EX", 3600).catch(() => {});
    const timeoutMs = pcTimeoutFor(tool, payload?.args);
    // (helper: a helper's step, not the main answer's own. The app hands unread messages from other Classgrid
    // sessions to the chat's AI after a step of the main answer only: utils/step-scope.js)
    const sent = exec.send({ type: "pc_tool_call", id, tool, args: payload?.args || {}, root: payload?.root, projectId: payload?.projectId, chat: payload?.chat, ...(exec.checkpoint ? { checkpoint: exec.checkpoint } : {}), ...(inHelper() ? { helper: true } : {}), timeout_ms: timeoutMs });
    if (!sent) return null; // the stream is gone: the caller falls back to the socket
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
        const raw = await redis.get(PC_RESULT(id)).catch(() => null);
        if (raw !== null) {
            redis.del(PC_RESULT(id), PC_OWNER(id)).catch(() => {});
            try { const r = JSON.parse(raw); return r && typeof r.text === "string" ? r : { text: String(raw) }; } catch { return { text: String(raw) }; }
        }
        if (!exec.alive()) return { text: "Error: the Classgrid desktop app didn't answer in time (connection closed after dispatch; outcome unknown). The step was not retried." };
        await new Promise((resolve) => {
            const done = () => { clearTimeout(timer); pcWaiters.delete(id); resolve(); };
            const timer = setTimeout(done, 300);
            pcWaiters.set(id, done);
        });
    }
    return { text: `Error: the Classgrid desktop app didn't answer in time (${Math.round(timeoutMs / 1000)} s). Ask the user to check the app is open.` };
}
/** The app's reply to a pc_tool_call (POST /api/ai/pc-tool-result): kept for the waiting step above */
export async function storePcToolReply(userId, id, reply) {
    if (!/^[0-9a-f]{24}$/.test(String(id || ""))) return "bad_id";
    const owner = await redis.get(PC_OWNER(id)).catch(() => null);
    if (!owner || owner !== String(userId)) return "unknown";
    const obj = reply && typeof reply === "object" ? reply : { text: String(reply ?? "") };
    const text = typeof obj.text === "string" ? obj.text : String(obj.text ?? "");
    const stored = { ...obj, text: text.length > PC_REPLY_CHARS ? `${text.slice(0, PC_REPLY_CHARS)}\n… (cut: the answer was too long; read or search a smaller part)` : text };
    await redis.set(PC_RESULT(id), JSON.stringify(stored), "EX", 3600);
    pcWaiters.get(id)?.(); // (the step waiting on this process reads it now)
    return "ok";
}

export const LOCAL_TOOLS = new Set([
    "list_project_files", "view_project_file", "search_project", "find_project_files", "write_project_file", "edit_project_file",
    "execute_terminal_command", "start_background_command", "check_background_command", "stop_background_command",
    "run_code", // Python / JavaScript / shell code runs in the project folder on their computer too
    "push_project_to_github", // git commit and push in the folder, with the user's own GitHub login
    "editor_context", // what the user is doing in the built-in editor (file, cursor, errors, terminal commands)
    "wait_until", // wait until a server is up, a page answers or a file appears
    "notebook_edit", // change one cell of a Jupyter notebook
    "send_background_input", // type into a running background command
]);

/** The chat's project when it is a folder on the user's computer, else null (in its own copy when the chat moved there) */
export async function localProjectFor(sessionId) {
    if (!sessionId) return null;
    const project = await projectForChat(sessionId).catch(() => null);
    return project?.location === "local" ? inChatWorktree(project, sessionId) : null;
}

// The main chat working in its own copy of a folder project (git worktree, on its own branch): use_worktree.
// While it is set, all the chat's project tools run in that copy; the user's main folder is left alone.
const WORKTREE = (sessionId) => `chatworktree:${sessionId}`;
export async function chatWorktree(sessionId) {
    if (!sessionId) return null;
    try { return JSON.parse((await redis.get(WORKTREE(sessionId))) || "null"); } catch { return null; }
}
export async function setChatWorktree(sessionId, wt) {
    if (wt) await redis.set(WORKTREE(sessionId), JSON.stringify(wt), "EX", 60 * 24 * 3600);
    else await redis.del(WORKTREE(sessionId));
}
export async function inChatWorktree(project, sessionId) {
    const wt = project?.location === "local" ? await chatWorktree(sessionId).catch(() => null) : null;
    return wt ? { owner: project.owner, _id: project._id, name: project.name, location: "local", localPath: wt.dir, mainPath: project.localPath, worktree: wt } : project;
}

const runnerRoom = (userId) => `runner:${userId}`;

/** Called for every socket: desktop app runners join their user's runner room */
export function registerRunnerSocket(socket) {
    if (socket.handshake?.auth?.runner && socket.userId) {
        socket.join(runnerRoom(String(socket.userId)));
        // A background command finished on the user's computer: its chat is woken with the result
        const userId = String(socket.userId);
        // (the app that reports a command's end is the one that has it: said again here, so the chat's check goes to it)
        socket.on("local-job-done", (d) => { noteJobOwner(userId, d?.jobId, d?.appId); import("./chat-wake.service.js").then((m) => m.onLocalJobDone(userId, d)).catch(() => {}); });
        // Remote PC: which computer this is, and how long it has been connected (remote-device.service.js)
        import("./remote-device.service.js").then((m) => {
            m.runnerConnected(socket).catch((e) => console.warn("[Remote PC] connection not noted:", e?.message));
            socket.on("disconnect", () => { m.runnerDisconnected(socket).catch((e) => console.warn("[Remote PC] disconnection not noted:", e?.message)); });
        }).catch(() => {});
        // The Classgrid app's window closed (it runs on in the tray) or opened again: the phone's dot is yellow or green.
        // Listened to at once: the app says it right after it connects, and that came before the listener above (added once
        // remote-device.service.js has loaded), so it was lost and the connection's first word (the window as it was when the
        // app first connected, closed while the app started) stood: "App closed, still working" with the app open
        // (owner's phone, 2026-11-18, after a server restart). A word said here wins over that first one.
        socket.data = socket.data || {};
        socket.on("runner-state", (d) => {
            if (!d || typeof d.windowOpen !== "boolean") return;
            socket.data.windowStateSaid = true;
            import("./remote-device.service.js").then((m) => m.runnerState(socket, d)).catch(() => {});
        });
        console.log(`[Local runner] desktop app connected for user ${socket.userId}`);
    }
}

/**
 * The user's runner connections now, on every server process: [{ id, sid, data, handshake }] (data.remoteDevice: the
 * computer it said it is, remote-device.service.js). The other processes answer through the Redis adapter, at most 4 s.
 */
export async function runnerSockets(userId) {
    const io = getIO();
    const room = runnerRoom(String(userId));
    const local = await io.local.in(room).fetchSockets().catch(() => []);
    const anywhere = await Promise.race([io.in(room).fetchSockets(), new Promise((r) => setTimeout(() => r(null), 4000))]).catch(() => null);
    return Array.isArray(anywhere) ? anywhere : local;
}

// Commands may run for a while; file tools are quick
// (editor_context is asked before every answer, only for extra context: a desktop app that doesn't answer, e.g. while it
// updates, held each message 60 s before the AI started; 3 s, then the answer goes on without it)
// (a file sent from the computer straight to Classgrid's storage, read_local_file with upload: a big sound file on a slow connection)
const timeoutFor = (tool, args = null) => (tool === "editor_context" ? 3000 : tool === "computer" ? 2 * 60 * 1000 : tool === "execute_terminal_command" || tool === "run_code" || tool === "push_project_to_github" || tool === "clone_repo" || tool === "sync_repo" || tool === "check_background_command" || tool === "wait_until" || args?.upload ? 11 * 60 * 1000 : tool === "browser" ? 2 * 60 * 1000 : 60 * 1000);

// A command still running in the background: the AI is told it will be woken with the result (chat-wake.service.js
// onLocalJobDone), so it ends its answer instead of calling check_background_command again and again, up to 2 minutes
// each (a slow download held answers 3-35 minutes that way; 2026-11-05). The desktop app's own text said to wait.
const WAKE_NOTE = (id) => `It keeps running in the background as job_id ${id}. Don't wait for it and don't check it again and again: you are woken automatically with its result and exit code when it finishes. Tell the user briefly that it is running and end your answer now (or go on with other work that doesn't need its result). Only use check_background_command for its output so far if the user asks, and stop_background_command to stop it.`;
function withWakeNote(reply) {
    if (typeof reply?.text !== "string") return reply;
    // A helper's own command: the job is remembered as that helper's, so its result goes to the helper when it ends
    // and the chat is not woken for it (utils/helper-jobs.js)
    const helper = helperScope.getStore()?.helper;
    const note = (id) => {
        if (helper == null) return WAKE_NOTE(id);
        markHelperJob(id, helper);
        return HELPER_JOB_NOTE(id);
    };
    const text = reply.text
        .replace(/so it keeps running in the background as job_id (\S+?)\. Wait for it to finish with check_background_command \([^)]*\), or stop it with stop_background_command\./, (_m, id) => `so: ${note(id)}`)
        .replace(/^Started in the background on the user's computer\. job_id: (\S+?)\. Check it with check_background_command\.$/, (_m, id) => `Started on the user's computer. ${note(id)}`);
    return text === reply.text ? reply : { ...reply, text };
}

// Two Classgrid sessions working on the same file (owner, 2026-11-23: "if both are used at the same time, does one
// stop and message the other?"). The app already refuses an edit of a file that was changed on disk after the AI last
// read it (desktop/runner.js changedSinceSeen), for every model, so nothing is written over unseen work. But its
// answer says only "the user or another program edited it": the AI read the file again and edited on, and two
// sessions took turns on one file without a word to each other. The answer now also tells the AI to look for another
// session and message it first. Added here, on the way back from the app, so it reaches every model at the moment
// the edit is refused and needs no app release. The server cannot see which sessions are open on the computer, so
// the AI lists them itself. Not for a helper's step: a helper has no session tools.
const CHANGED_ON_DISK = /was changed on disk after you last read it/;
export const OTHER_SESSION_NOTE = "\n\nAnother Classgrid session on this computer may be the one that changed it. Before you edit this file again, call list_classgrid_sessions. If another session is open on this folder, message it with message_classgrid_session: say which file you are changing and what you are changing in it, and agree which of you edits it, so you do not undo each other's work. If no other session is running, the person changed it: read it again and go on.";
function withOtherSessionNote(reply) {
    if (typeof reply?.text !== "string" || !CHANGED_ON_DISK.test(reply.text) || reply.text.includes(OTHER_SESSION_NOTE) || inHelper()) return reply;
    return { ...reply, text: reply.text + OTHER_SESSION_NOTE };
}

// An answer with no app on its stream that works in a folder on the computer (a message sent from the phone into a
// Remote PC chat, owner 2026-11-18) still has its checkpoint: every step it sends over the socket carries it, so the
// app keeps the answer's before-copies and its Review lists it (on the phone and in the app). sessionId -> checkpoint
const socketCheckpoints = new Map();
/** The answer's checkpoint for its socket steps; returns the call that takes it away when the answer ends. */
export function setSocketCheckpoint(sessionId, checkpoint) {
    const key = String(sessionId);
    socketCheckpoints.set(key, String(checkpoint));
    return () => { if (socketCheckpoints.get(key) === String(checkpoint)) socketCheckpoints.delete(key); };
}
export const socketCheckpointFor = (sessionId) => (sessionId ? socketCheckpoints.get(String(sessionId)) || null : null);

// ── A chat's steps go to the app the chat is open in (owner, 2026-12-25; utils/runner-pin.js) ────────────────────
// With two or three Classgrid apps open on one account (the desktop app, its test copy, the editor extension), a step
// with no app on its stream (a woken chat, a helper after the answer, a step in the seconds a stream drops) went to
// the oldest connection, whichever app that was: a background command was started in one app and checked in another
// ("Error: no background command job22-tox5"), a file was read by an app too old to read it. The app a chat is open
// in is now remembered from its own answers' steps, and the app that started each background command from the reply
// that started it; steps with no app on their stream ask that app first.
const CHAT_APP = (chat) => `runnerchat:${chat}`;
const JOB_APP = (userId, job) => `runnerjob:${userId}:${job}`;
const CHAT_PIN_S = 30 * 24 * 3600;
const JOB_PIN_S = 7 * 24 * 3600;
// What this server process knows about a chat's or a background command's app: key -> { app, at, saved, ttl }.
//  - `at`: when it was last read or written here. After PIN_TIMES.readMs Redis is asked again, so a change made by
//    another server process is followed within seconds, and nothing is believed here for ever.
//  - `saved`: when it last reached Redis. 0: the write failed, so what is known here stands (a Redis outage loses no
//    owner) and is written again at the next step. A pin that stays the same is written again every
//    PIN_TIMES.writeMs, which also moves its expiry on (a command running for weeks keeps its owner while it is used).
//  - At most PINS_MAX are kept, whichever way they came in; the oldest goes first.
export const PIN_TIMES = { readMs: 15 * 1000, writeMs: 60 * 60 * 1000, redisMs: 1500 }; // (only changed by the tests)
const PINS_MAX = 5000;
const pins = new Map();
function keepPin(key, entry) {
    pins.delete(key);
    if (pins.size >= PINS_MAX) pins.delete(pins.keys().next().value);
    pins.set(key, entry);
    return entry;
}
function writePin(key, entry) {
    entry.saved = Date.now();
    Promise.resolve().then(() => (entry.app ? redis.set(key, entry.app, "EX", entry.ttl) : redis.del(key))).catch(() => { entry.saved = 0; });
}
function setPin(key, app, ttl) {
    const now = Date.now();
    const e = pins.get(key);
    if (e && e.app === app && e.saved && now - e.saved < PIN_TIMES.writeMs) { e.at = now; return; }
    writePin(key, keepPin(key, { app, at: now, saved: 0, ttl }));
}
async function pinOf(key, ttl) {
    const now = Date.now();
    const e = pins.get(key);
    if (e && !e.saved) { writePin(key, e); return e.app; }
    if (e && now - e.at < PIN_TIMES.readMs) return e.app;
    let stored;
    // (Redis is away, or connected but not answering: what is known here stands. Without the time limit a Redis that
    // stopped answering held every step on the computer, for the apps from before this too.)
    try { stored = await Promise.race([redis.get(key), new Promise((_, no) => setTimeout(() => no(new Error("redis timeout")), PIN_TIMES.redisMs))]); } catch { return e ? e.app : null; }
    const app = appOf({ appId: stored });
    keepPin(key, { app, at: now, saved: e && e.app === app ? e.saved : now, ttl });
    return app;
}
const chatAppOf = async (chat) => (chat ? pinOf(CHAT_APP(chat), CHAT_PIN_S) : null);
// (app null: the chat's own answer was run by an app that says no id, an older one. The chat is open there now, so
// it is no longer sent to the app it was open in before.)
const noteChatApp = (chat, app) => writePin(CHAT_APP(chat), keepPin(CHAT_APP(chat), { app, at: Date.now(), saved: 0, ttl: CHAT_PIN_S }));
/** The app that has this background command: said by the step that started it, and again when the app reports its end */
export function noteJobOwner(userId, job, app) {
    const id = jobIdOf(String(job ?? ""));
    const owner = appOf({ appId: app });
    if (userId && id && owner) setPin(JOB_APP(String(userId), id), owner, JOB_PIN_S);
}
function noteJobApp(userId, tool, reply) {
    noteJobOwner(userId, jobStartedIn(tool, reply), appOf(reply));
    return reply;
}
const jobAppOf = async (userId, tool, args) => {
    const id = JOB_TOOLS.has(String(tool)) ? jobIdOf(String(args?.job_id ?? "")) : null;
    return id ? pinOf(JOB_APP(String(userId), id), JOB_PIN_S) : null;
};
// A background command's own app that isn't connected at this moment (the server restarted a moment ago and another
// app connected again first, its connection dropped, or nothing is connected at all): the step waits for it instead
// of taking another app's "no background command" as the answer. `forMs` and `everyMs` are only changed by the tests.
export const JOB_APP_WAIT = { forMs: 30 * 1000, everyMs: 2000 };
// A step about a background command whose app is known goes to that app alone, on whichever server process it is
// connected to: never to the person's other apps (they don't have it) and never to all of them at once. While its
// app isn't connected, only its connection is looked for (nothing is sent to anyone), under one deadline; the step
// is sent once, when the app is there.
async function askJobApp(userId, tool, payload, app) {
    const until = Date.now() + JOB_APP_WAIT.forMs;
    while (Date.now() < until) {
        const reply = await askRunnerOnce(userId, tool, payload, app, true, until);
        if (reply) return reply;
        const remaining = until - Date.now();
        if (remaining <= 0) break;
        await wait(Math.min(remaining, JOB_APP_WAIT.everyMs));
    }
    return { text: `Error: background command ${payload?.args?.job_id} was started in another Classgrid app on this computer, and that app isn't connected right now (it was closed or restarted, or its connection dropped), so its output can't be read. Tell the user that, and run the command again if its result is needed.` };
}
// (an answer the app itself gave, not the server's own "didn't answer in time")
const fromTheApp = (reply) => typeof reply?.text === "string" && !/didn't answer in time/.test(reply.text);

// Sends one tool call to the user's desktop app. Returns its whole answer ({ text, ... }), or null when the app isn't open.
async function askRunner(userId, tool, payload) {
    const quiet = withQuietProgress(tool, payload);
    const chat = payload?.chat ? String(payload.chat) : null;
    // The app this step belongs to, when known: the one that started the background command it is about, else the
    // one its chat is open in
    const jobApp = await jobAppOf(userId, tool, payload?.args);
    const wanted = jobApp || await chatAppOf(chat);
    // The app that is chatting runs it (see pcExecutors above); the socket only when there is no such app
    let exec = pcExecutorFor(userId, chat);
    const own = !!(exec && chat && exec.sessionId === chat); // the chat's own answer, not another chat's
    // (another chat's answer, the only one running: its app runs this chat's step only when it is this step's app)
    if (exec && !own && chat && exec.sessionId && !mayBorrow(exec.appId, wanted)) exec = null;
    // (a background command's step goes down an answer's stream only when that answer's app is the one that has it)
    if (exec && jobApp && exec.appId !== jobApp) exec = null;
    // (the answer's checkpoint goes along on the socket too, so the app keeps its before-copies for the Review tab)
    const checkpoint = exec?.checkpoint || socketCheckpointFor(chat);
    const overSocket = checkpoint ? { ...quiet, checkpoint } : quiet;
    const done = (reply) => withOtherSessionNote(withWakeNote(noteJobApp(userId, tool, reply)));
    let reply = null;
    if (exec) {
        reply = await askViaApp(exec, userId, tool, quiet);
        const app = appOf(reply);
        if (app) exec.appId = app;
        if (own && fromTheApp(reply)) noteChatApp(chat, app); // the chat's own answer: this is its app (none: an older app)
    }
    if (jobApp) {
        if (!reply) reply = await askJobApp(userId, tool, overSocket, jobApp);
        // (its app answered about it: the command is still that app's, and its pin's expiry moves on)
        if (fromTheApp(reply) && !noSuchJobHere(tool, reply)) noteJobOwner(userId, payload?.args?.job_id, jobApp);
        return done(reply);
    }
    // A background job nothing is known about (started by an older app) is kept by the app that started it: when the
    // chatting app doesn't have it, the person's other Classgrid apps are asked too, and its own answer stands only
    // when none of them has the job either
    if (reply && noSuchJobHere(tool, reply)) reply = betterJobReply(tool, reply, await askRunnerOnce(userId, tool, overSocket, wanted).catch(() => null));
    if (!reply) reply = await askRunnerOnce(userId, tool, overSocket, wanted);
    return done(reply);
}
// Windows PowerShell draws a progress bar for every piece of a download (Invoke-WebRequest, Expand-Archive...), even in a
// hidden window, which makes them many times slower: it is switched off for the AI's PowerShell commands
function withQuietProgress(tool, payload) {
    const a = payload?.args;
    if (!["execute_terminal_command", "start_background_command"].includes(tool) || !a?.command) return payload;
    if (["bash", "sh", "git-bash", "cmd"].includes(String(a.shell || "powershell").toLowerCase())) return payload;
    return { ...payload, args: { ...a, command: `$ProgressPreference='SilentlyContinue'; ${a.command}` } };
}
// A runner connection whose line silently died (the user's internet dropped, the PC slept) stays in the room until the
// socket's ping timeout, which is 24 hours here (socket.service.js), and it is asked first, being the oldest: every
// step on the computer then waited the whole tool timeout on it (browser 2 min, a command 11 min) before the live app
// was asked, so a chat "never came back" (2026-11-09: three dead connections ahead of the app, 4 minutes per browser
// step, 33 minutes per command). Before a step, every connection is asked at once for a quick answer, and the ones
// that don't answer are dropped and disconnected, so only live ones are asked.
//
// A connection that answered a moment ago and misses one quick check is busy, not dead: the app was doing a step that
// keeps it from answering for some seconds (a search through a big folder without ripgrep reads every file in one go).
// On 2026-11-21 five helpers searched the owner's project at once, another helper's quick check got no answer within
// 4 seconds, and the server cut the app's only connection: every helper then failed with "the Classgrid desktop app
// isn't open there" (three times that morning, 40 to 75 seconds after helpers started, with no server restart near).
// So a connection is dropped only when it has answered nothing for BUSY_GRACE_MS; until then it is kept and asked.
//
// A connection that answered within the last minute is not asked the quick question at all (owner, 2026-12-16:
// "increase speed"): the quick check went before EVERY step and took about 0.36 s each time (the server's own timing
// lines), and inside BUSY_GRACE_MS its answer changes nothing, as a connection that misses it there is kept anyway.
const PROBE_MS = 4000;
export const BUSY_GRACE_MS = 3 * 60 * 1000;
export const FRESH_MS = 60 * 1000;
const answeredNow = (s) => { try { if (s.data) s.data.lastAnswerAt = Date.now(); } catch { /* a connection on another process */ } };
// (which app the connection is, learnt from its reply: utils/runner-pin.js)
const heardFrom = (s, reply) => {
    const app = appOf(reply);
    if (!app) return;
    try { if (s.data) s.data.appId = app; } catch { /* a connection on another process */ }
};
const lastHeardFrom = (s) => Math.max(Number(s.data?.lastAnswerAt) || 0, Number(s.handshake?.issued) || 0);
/** True when the connection is asked the quick question before a step: it has answered nothing for FRESH_MS. */
export const needsQuickCheck = (s, now = Date.now()) => now - lastHeardFrom(s) >= FRESH_MS;
export async function liveSockets(here) {
    const checked = await Promise.all(here.map(async (s) => {
        if (!needsQuickCheck(s)) return s;
        try {
            await s.timeout(PROBE_MS).emitWithAck("local-tool", { tool: "ping", args: {} }); // any answer counts, even "can't run"
            answeredNow(s);
            return s;
        } catch {
            if (Date.now() - lastHeardFrom(s) < BUSY_GRACE_MS) return s; // busy with a step: still the app
            try { s.disconnect(true); } catch { /* already gone */ }
            return null;
        }
    }));
    return checked.filter(Boolean);
}

// A connection that can't do a step says so, and the next one is asked. The editor extension before 0.1.16 (still the
// one on the VS Code Marketplace, 2026-11-18) runs runner.js outside the Classgrid app without that check, so its
// computer step fails with Electron's screen missing instead: "Cannot read properties of undefined (reading
// 'getPrimaryDisplay')" (the owner's desktop app chat, 2026-11-18 12:58 IST, with VS Code open next to the app). That
// answer means the same thing.
const CANT_RUN_HERE = /can't run on this computer|wasn't opened in the Classgrid app|reading '(getPrimaryDisplay|getSources)'/;
// The next connection is asked when this one can't do the step, or says the background job isn't one of its own
// (each Classgrid app keeps the jobs it started: utils/runner-job-reply.js)
const askNextApp = (tool, reply) => typeof reply?.text === "string" && (CANT_RUN_HERE.test(reply.text) || noSuchJobHere(tool, reply));
// One connection is asked: on this server process directly; on another process through its own room (its id), so
// no other connection gets the step
async function askOne(io, s, away, payload, ms) {
    if (!away) return s.timeout(ms).emitWithAck("local-tool", payload);
    const replies = await io.to(s.id).timeout(ms).emitWithAck("local-tool", payload);
    return Array.isArray(replies) ? replies[0] ?? null : null;
}
// The connections on other server processes that answer the quick question (all of them when none does: busy, not gone)
async function liveAway(io, away) {
    const ok = await Promise.all(away.map((s) => askOne(io, s, true, { tool: "ping", args: {} }, PROBE_MS).then((r) => !!r, () => false)));
    const live = away.filter((_s, i) => ok[i]);
    return live.length ? live : away;
}
// (wanted: the app this step belongs to, asked first. only: no other app is asked, and the answer is null when
// that app isn't connected anywhere.)
// A step is always sent to ONE connection at a time, and to the next only when that one says it can't do it: before
// 2026-12-25 a step for a person connected only to another server process went to all their apps at once (a command
// then ran in each of them), and an app connected to another process was never asked while any app was connected here.
async function askRunnerOnce(userId, tool, payload, wanted = null, only = false, until = Infinity) {
    const io = getIO();
    const room = runnerRoom(String(userId));
    const isOwn = (s) => socketApp(s) === wanted;
    try {
        // The app's socket on this server process: ask it directly (no Redis round trip)
        // (oldest connection first, as before 2026-11-04: newest first sent Studio's browser steps to Classgrid Code's
        // connection whenever it was opened after the app; owner asked to undo only that change, 2026-11-05)
        const all = await io.local.in(room).fetchSockets();
        const here = all.length ? await liveSockets(all) : all;
        // The other server processes are looked at (through the Redis adapter, a few seconds at most) only when no live
        // connection is here, or the step's own app isn't among them. With connections here, only the step's own app
        // is taken from elsewhere: the rest goes as before.
        let away = [];
        if (!here.length || (wanted && !here.some(isOwn))) {
            const mine = new Set(all.map((s) => s.id));
            const anywhere = await Promise.race([io.in(room).fetchSockets(), new Promise((r) => setTimeout(() => r([]), 4000))]).catch(() => []);
            away = (Array.isArray(anywhere) ? anywhere : []).filter((s) => !mine.has(s.id)).sort((a, b) => (Number(a.handshake?.issued) || 0) - (Number(b.handshake?.issued) || 0));
            if (here.length || only) away = away.filter(isOwn);
            if (away.length) away = await liveAway(io, away);
        }
        const isAway = new Set(away);
        // (the step's own app first, when it is known and connected: utils/runner-pin.js)
        let sockets = pinnedFirst([...here, ...away], wanted);
        if (only) {
            const owner = sockets.find(isOwn);
            if (!owner || Date.now() >= until) return null;
            return await askOne(io, owner, isAway.has(owner), payload, timeoutFor(tool, payload?.args))
                ?? { text: "Error: the Classgrid desktop app didn't answer in time (outcome unknown). The step was not retried." };
        }
        if (!sockets.length) return null; // nothing live is connected (or not the app this step is for): the app isn't really open
        // (only the editor state goes to all of them, being read-only: the first answer is used; to the chat's own
        // app alone when that one is connected, so the chat sees its own editor and not another app's)
        if (tool === "editor_context" && !sockets.some((s) => wanted && isOwn(s)) && here.length > 1) {
            const own = wanted ? here.filter(isOwn) : [];
            const reply = await Promise.any((own.length ? own : here).map((s) => s.timeout(timeoutFor(tool, payload?.args)).emitWithAck("local-tool", payload))).catch(() => null);
            return typeof reply?.text === "string" ? reply : null;
        }
        // A connection that can't do this step (Classgrid Code's has no browser, only the desktop app's has) says so at
        // once, and the next one is asked: the newest connection was Classgrid Code's whenever it was open, so the AI's
        // browser fell back to an empty cloud browser instead of the Studio browser on screen (2026-11-05)
        // A connection that doesn't answer at all (Classgrid Code left open after the app was closed: every step of the
        // chat and its helpers timed out on it, 2026-11-08) is skipped, and the next one is asked
        const ms = timeoutFor(tool, payload?.args);
        let reply = null;
        let lastError = null;
        for (const s of sockets) {
            const elsewhere = isAway.has(s);
            try {
                reply = await askOne(io, s, elsewhere, payload, ms);
                if (elsewhere && typeof reply?.text !== "string") { reply = null; continue; } // (it went away just now: nobody got the step)
                if (!elsewhere) answeredNow(s);
                heardFrom(s, reply);
            } catch (err) {
                lastError = err;
                reply = null;
                if (!elsewhere) { try { s.disconnect(true); } catch { /* already gone */ } } // it answered the probe but not the step: not asked again
                continue;
            }
            if (!askNextApp(tool, reply)) break;
        }
        if (typeof reply?.text !== "string" && lastError) throw lastError;
        return typeof reply?.text === "string" ? reply : null;
    } catch (err) {
        return { text: `Error: the Classgrid desktop app didn't answer in time (${err.message}). Ask the user to check the app is open.` };
    }
}

/** Whether the user's desktop app is connected right now (on any server process) */
export async function runnerOnline(userId) {
    try {
        const io = getIO();
        const room = runnerRoom(String(userId));
        if ((await io.local.in(room).fetchSockets()).length) return true;
        const anywhere = await Promise.race([io.in(room).fetchSockets(), new Promise((r) => setTimeout(() => r([]), 4000))]).catch(() => []);
        return anywhere.length > 0;
    } catch {
        return false;
    }
}

// The app's connection can be away for some seconds while the app is open: the server it was connected to restarted
// for a new version (the app connects again by itself), or the computer's internet dropped for a moment. An AI step
// sent in those seconds used to fail at once with "the Classgrid desktop app isn't open there", in the middle of an
// answer with the app open on the screen (owner, 2026-11-21: a helper's command failed that way 10 seconds after a
// new server version went live: "I don't want this issue"). Such a step now waits for the app to be back, up to a
// minute, and is then sent. `everyMs` and `forMs` are only changed by the tests.
export const APP_BACK_WAIT = { forMs: 60 * 1000, everyMs: 2000 };
async function askWhenAppIsBack(userId, tool, payload) {
    const until = Date.now() + APP_BACK_WAIT.forMs;
    while (Date.now() < until) {
        await wait(APP_BACK_WAIT.everyMs);
        if (!(await runnerOnline(userId))) continue;
        const reply = await askRunner(userId, tool, payload);
        if (reply) {
            console.log(`[local-runner] the desktop app was away for a moment and is back: ${tool} went through after ${Math.round((Date.now() - (until - APP_BACK_WAIT.forMs)) / 1000)} s`);
            return reply;
        }
    }
    return null;
}

/**
 * Runs one tool in the user's desktop app for this local project. Returns the tool's text. A step of an answer (`chat`
 * given) waits up to a minute for an app whose connection is away for a moment (askWhenAppIsBack); a button in the
 * app or on the website (no chat) and the editor's state read before every answer get their answer at once.
 */
export async function callLocal(project, tool, args = {}, chat = null) {
    const payload = { tool, args: args || {}, projectId: String(project._id), root: project.localPath, ...(chat ? { chat: String(chat) } : {}) };
    let reply = await askRunner(project.owner, tool, payload);
    if (!reply && chat && tool !== "editor_context") reply = await askWhenAppIsBack(project.owner, tool, payload);
    return reply ? reply.text : "Error: this project is a folder on the user's computer, and the Classgrid desktop app isn't open there. Ask the user to open the Classgrid app on that computer, then try again.";
}

/** Runs one tool in the user's desktop app, not tied to a project (the terminal in a chat, the browser). Returns its answer, or null when the app isn't open. */
export function callRunner(userId, tool, args = {}, chat = null) {
    return askRunner(userId, tool, { tool, args: args || {}, ...(chat ? { chat: String(chat) } : {}) });
}

/** The AI using any app on the user's computer: a screen picture after each step (uploaded, so the chat step and models
 * that can't see pictures get a link). Returns { text, images } or an error text. */
export async function useComputer(userId, args = {}, chat = null) {
    const reply = await callRunner(userId, "computer", args, chat);
    if (!reply) return "The Classgrid desktop app isn't open on the user's computer. Tell the user to open it, then try again.";
    if (CANT_RUN_HERE.test(reply.text)) return "Error: other apps on the computer can be used only from the Classgrid desktop app. The user is in Classgrid Code or the editor extension (which have no screen tools, by design), or their Classgrid desktop app is an older version that can't do this. Ask them to open the latest Classgrid desktop app, then try again.";
    const image = reply.computer?.image;
    if (!image) return reply.text;
    let link = "";
    try {
        const { uploadBufferToR2 } = await import("../config/r2Client.js");
        link = await uploadBufferToR2(Buffer.from(image, "base64"), "screen.jpg", "image/jpeg");
    } catch (e) {
        console.warn(`[computer] could not upload the screen picture: ${e.message}`);
    }
    return { text: `${reply.text}${link ? ` Screenshot link: ${link}` : ""}`, images: [{ data: image }] };
}

export const COMPUTER_TERMINAL_TOOLS = new Set(["execute_terminal_command", "start_background_command", "check_background_command", "stop_background_command", "wait_until", "send_background_input"]);
// Project Mode's file tools, used on files anywhere on the computer in those chats (full paths)
export const COMPUTER_FILE_TOOLS = { write_project_file: "computer_write", edit_project_file: "computer_edit", search_project: "computer_search", find_project_files: "computer_list", list_project_files: "computer_list", notebook_edit: "computer_edit" };

/** The terminal tools in a desktop app chat that isn't a project: the command runs on the user's own computer (asks first). */
export async function runOnComputer(userId, tool, args = {}, chat = null) {
    const reply = await callRunner(userId, tool, args, chat);
    if (!reply) return "The Classgrid desktop app isn't open on the user's computer, so the command didn't run. Tell the user to open the Classgrid desktop app, then try again.";
    if (/can't run on this computer|wasn't opened in the Classgrid app/.test(reply.text)) return "Error: the user's Classgrid desktop app is an older version that can't do this on their computer. Ask them to update the app (or reinstall it from classgrid.in), then try again.";
    return reply.text;
}

const LOCAL_FILE_TEXT_CHARS = 290000; // one read of a document's text (PDF, Word, Excel, PowerPoint): just under the chat loop's FILE_READ_CHARS, so its first line fits too (18,000 until 2026-12-16)

// The whole file the app sends in pieces (the socket takes at most 1 MB per message): { buf }, or an error text
// (chat: the chat the file is read for, passed to the app with every piece like the first request)
async function gatherFile(userId, file, chat = null) {
    const parts = [Buffer.from(file.data, "base64")];
    for (let n = 1; n < Number(file.chunks || 1); n++) {
        const next = await callRunner(userId, "read_local_file", { path: file.path, chunk: n }, chat);
        if (!next) return "The Classgrid desktop app isn't open on the user's computer any more. Tell the user to open it, then try again.";
        if (typeof next.file?.data !== "string" || next.file.chunk !== n || next.file.bytes !== file.bytes) return next.text?.startsWith("Error") ? next.text : `Error: ${file.path} changed while it was being read. Try again.`;
        parts.push(Buffer.from(next.file.data, "base64"));
    }
    return { buf: Buffer.concat(parts) };
}

// A sound file (or a video's sound) from the user's computer, put on Classgrid's storage: { link }, or an error text.
// The app sends it there itself in one request (to a signed link made here) instead of through this server in 512 KB
// pieces, one round trip each (a 10-minute video's sound was 38 of them, 2026-11-09). An older app, or a send that
// failed, still comes in pieces.
async function soundToStorage(userId, file, name, mime, chat = null) {
    const { getPresignedUploadUrl, uploadBufferToR2 } = await import("../config/r2Client.js");
    try {
        const { uploadUrl, publicUrl } = await getPresignedUploadUrl(name, mime, 15 * 60);
        // (chunk 1: an older app that doesn't know "upload" answers with one small piece instead of reading it all again)
        const sent = await callRunner(userId, "read_local_file", { path: file.path, chunk: 1, upload: { url: uploadUrl, mime } }, chat);
        if (sent?.uploaded?.bytes === file.bytes) return { link: publicUrl };
        if (sent?.text) console.warn(`[read_local_file] the app didn't send the sound to storage itself: ${String(sent.text).slice(0, 200)}`);
    } catch (e) {
        console.warn(`[read_local_file] could not have the app send the sound to storage: ${e.message}`);
    }
    const got = await gatherFile(userId, file, chat);
    if (typeof got === "string") return got;
    return { link: await uploadBufferToR2(got.buf, name, mime) };
}

// Sound on Classgrid's storage, turned into words like any audio (transcribe_audio)
async function soundToText(link) {
    try {
        const { handleToolCall } = await import("../mcp/tools.js");
        const said = String((await handleToolCall("transcribe_audio", { fileUrl: link }))?.content?.[0]?.text || "").trim();
        if (!said || /^Error/i.test(said)) return ` Its sound couldn't be turned into words${said ? ` (${said.replace(/^Error:\s*/i, "").slice(0, 200)})` : ""}. The sound file is here: ${link}`;
        return ` Words heard in its sound (speech to text, may have small mistakes; songs come out as their lyrics):
${said}
(The sound file: ${link})`;
    } catch (e) {
        console.warn(`[read_local_file] could not turn the sound into words: ${e.message}`);
        return " Its sound couldn't be turned into words this time.";
    }
}

/**
 * read_local_file: any file or folder on the user's computer, read by their Classgrid desktop app (the chat asks the
 * user first on the permission card). Pictures come back as images the AI looks at itself (as view_image), documents
 * (PDF, Word, Excel, PowerPoint) as their text, other files as text.
 */
export async function readLocalFile(userId, args = {}, { seesImages = false, chat = null } = {}) {
    const given = String(args?.path || "").trim();
    if (!given) return "Error: path is empty. Give the full path of the file, like C:\\Users\\name\\Downloads\\photo.png";
    const notOpen = "The Classgrid desktop app isn't open on the user's computer, so files there can't be read right now. Tell the user to open the Classgrid desktop app, then try again.";
    const first = await callRunner(userId, "read_local_file", { path: given, start_line: args?.start_line, end_line: args?.end_line, start_page: args?.start_page }, chat);
    if (!first) return notOpen;
    if (/read_local_file can't run on this computer/.test(first.text)) return "Error: the user's Classgrid desktop app is an older version that can't read files on their computer. Ask them to update the app (or reinstall it from classgrid.in), then try again.";
    // A scanned PDF whose pages the app already made into pictures on the computer (only the pictures came here)
    if (Array.isArray(first.images) && first.images.length && first.pdfPages) {
        let linkText = "";
        try {
            const { uploadBufferToR2 } = await import("../config/r2Client.js");
            const links = await Promise.all(first.images.map((b64, n) => uploadBufferToR2(Buffer.from(b64, "base64"), `local-pdf-page-${first.pdfPages.first + n}.jpg`, "image/jpeg")));
            linkText = ` If no pictures are shown to you below, read each page with view_image, its link as url (ask it to write out all the text and tables on the page): ${links.map((l, n) => `page ${first.pdfPages.first + n}: ${l}`).join(", ")}`;
        } catch (e) {
            console.warn(`[read_local_file] could not upload the PDF's pages for analyze_image: ${e.message}`);
        }
        return { text: `${first.text}${linkText}`, images: first.images.map((data) => ({ data })) };
    }
    // A video: pictures from across it, taken by the app (one by one, and all on one sheet for analyze_image), and
    // the words in its sound
    if (first.video && Array.isArray(first.video.frames)) {
        let link = "";
        try {
            const { uploadBufferToR2 } = await import("../config/r2Client.js");
            if (first.video.sheet) link = await uploadBufferToR2(Buffer.from(first.video.sheet, "base64"), "local-video-frames.jpg", "image/jpeg");
        } catch (e) {
            console.warn(`[read_local_file] could not upload the video's frames for analyze_image: ${e.message}`);
        }
        let heard = "";
        if (first.file?.kind === "audio") {
            const sound = await soundToStorage(userId, first.file, "local-video-sound.wav", "audio/wav", chat);
            heard = typeof sound === "string" ? ` Its sound couldn't be fetched (${sound.replace(/^Error: /, "")}).` : await soundToText(sound.link);
        }
        const frames = first.video.frames;
        const shown = first.video.sheet ? [first.video.sheet, ...frames] : frames;
        const order = first.video.sheet ? " The first picture is a sheet with all of them, in order, left to right, top to bottom; then each one bigger, in order." : "";
        return { text: `${first.text}${order}${link ? ` If no pictures are shown to you below, use view_image with this link as url (all the pictures on one sheet, in order, left to right, top to bottom): ${link}` : ""}${heard}`, images: shown.map((data) => ({ data })) };
    }
    const file = first.file;
    if (!file || typeof file.data !== "string") return first.text;

    const sizeOf = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} bytes`);
    if (file.kind === "audio") {
        const sound = await soundToStorage(userId, file, file.name || "local-audio", file.mime, chat);
        if (typeof sound === "string") return sound;
        return `Audio ${file.path} (${sizeOf(file.bytes)}).${await soundToText(sound.link)}`;
    }

    const got = await gatherFile(userId, file, chat);
    if (typeof got === "string") return got;
    const { buf } = got;
    const size = sizeOf(buf.length);

    if (file.kind === "image") {
        // A model that can't see pictures uses view_image (or analyze_image, Ergo's own) on a Classgrid link, like an uploaded picture. A model that
        // sees pictures gets the picture itself below, so it doesn't wait for that upload (2026-11-09).
        let link = "";
        if (!seesImages) {
            try {
                const { uploadBufferToR2 } = await import("../config/r2Client.js");
                link = await uploadBufferToR2(buf, file.mime === "image/jpeg" ? "local-file.jpg" : `local-file${String(file.name).match(/\.(png|gif|webp)$/i)?.[0] || ".png"}`, file.mime);
            } catch (e) {
                console.warn(`[read_local_file] could not upload the picture for analyze_image: ${e.message}`);
            }
        }
        const text = `Picture ${file.path} (${size}${buf.length !== file.size ? ", made smaller to show it" : ""}) is attached below. Look at it yourself; describe only what you actually see.${link ? ` If no picture is shown to you below, use view_image with this link as url: ${link}` : ""}`;
        return { text, images: [{ data: buf.toString("base64") }] };
    }

    const { extractDocumentText, DocumentReadError } = await import("./document-text.service.js");
    try {
        const doc = await extractDocumentText(buf, { fileName: file.name, contentType: file.mime });
        const lines = String(doc.text || "").split("\n");
        const start = Math.min(lines.length, Math.max(1, Number(args?.start_line) || 1));
        const last = Math.min(lines.length, Number(args?.end_line) || lines.length);
        const out = [];
        let chars = 0;
        for (let n = start; n <= last && (!out.length || chars + lines[n - 1].length <= LOCAL_FILE_TEXT_CHARS); n++) {
            out.push(lines[n - 1].slice(0, LOCAL_FILE_TEXT_CHARS));
            chars += lines[n - 1].length + 1;
        }
        const end = start + out.length - 1;
        const more = end < lines.length ? ` To read more, call read_local_file again with start_line ${end + 1}.` : "";
        return `${file.path} (${doc.kind}${doc.detail ? `, ${doc.detail}` : ""}, lines ${start}-${end} of ${lines.length} of its text).${more}\n${out.join("\n")}`;
    } catch (e) {
        if (!(e instanceof DocumentReadError)) return `Error: ${file.path} could not be read (${e.message}).`;
        // A scanned PDF has no text: its pages are shown as pictures instead
        if (file.mime === "application/pdf") {
            try {
                const { pdfPageImages } = await import("./llm-stream-anthropic.js");
                // Up to 20 pages in one step; start_page reads the next ones
                const { images, pages, first } = await pdfPageImages(buf, 20, args?.start_page);
                if (images.length) {
                    // A model that can't see pictures reads each page with analyze_image on its Classgrid link
                    let links = [];
                    try {
                        const { uploadBufferToR2 } = await import("../config/r2Client.js");
                        links = await Promise.all(images.map((jpg, n) => uploadBufferToR2(jpg, `local-pdf-page-${first + n}.jpg`, "image/jpeg")));
                    } catch (err) {
                        console.warn(`[read_local_file] could not upload the PDF's pages for analyze_image: ${err.message}`);
                    }
                    const last = first + images.length - 1;
                    const linkText = links.length ? ` If no pictures are shown to you below, read each page with view_image, its link as url (ask it to write out all the text and tables on the page): ${links.map((l, n) => `page ${first + n}: ${l}`).join(", ")}` : "";
                    const more = last < pages ? ` To see pages ${last + 1}-${Math.min(pages, last + 20)}, call read_local_file again with start_page: ${last + 1}. Don't use the terminal for this PDF.` : "";
                    return { text: `${file.path} is a scanned PDF with no text inside (${pages} page${pages === 1 ? "" : "s"}). ${images.length === pages ? `Its ${pages === 1 ? "page is" : `${pages} pages are`}` : `Pages ${first}-${last} of ${pages} are`} attached below as ${images.length === 1 ? "a picture; read it" : "pictures; read them"} yourself.${more}${linkText}`, images: images.map((jpg) => ({ data: jpg.toString("base64") })) };
                }
            } catch (err) {
                console.warn(`[read_local_file] could not draw the PDF's pages: ${err.message}`);
            }
        }
        // (the document reader's hints are for a link, not for a file on the computer: left out)
        return `Error: ${file.path}: ${e.message.replace(/ (To read it, turn its pages into pictures|Look at an image with the view_image tool).*$/, "")}`;
    }
}
