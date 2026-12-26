/*
 * ─────────────────────────────────────────────────────────
 * 🚨 ERP SHUT DOWN 🚨
 * The Classgrid ERP is shut down and will never work or be worked on again.
 * The org admin dashboard and every dashboard other than chat.classgrid.in and the
 * super admin dashboard are banned, and so is all ERP backend code.
 * Any issue or bug in the ERP or the org admin dashboard is banned too: do not look
 * for it, report it or fix it.
 * Do not build, fix, test or talk about ERP features. Only chat.classgrid.in and the
 * super admin dashboard are live.
 * ─────────────────────────────────────────────────────────
 */
// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
/*
 * =========================================================================================
 * 🚨 CRITICAL AI & SYSTEM RULE 🚨
 * NO FRONTEND GITHUB ACTIONS: NEVER create yaml files that build/deploy the frontend to EC2.
 * The frontend is hosted 100% on Vercel. EC2 is only for the backend.
 * =========================================================================================
 */

/*
 * =========================================================================================
 * STRICT SECURITY POLICY:
 * NO ONE CAN EVER CHANGE THE ORGANIZATION TYPE FROM THE FRONTEND OR BACKEND.
 * NEVER ADD A DROPDOWN OR OPTION TO CHANGE IT ANYWHERE IN THE CODEBASE.
 * NO MEANS NO. THIS IS A FIXED PLATFORM RULE.
 * =========================================================================================
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 CRITICAL AI AND SYSTEM RULES 🚨
 * 1. NEVER DELETE ANY ENVIRONMENT VARIABLES.
 * 2. LOCALHOST TESTING IS STRICTLY BANNED. NO AI WILL EVER TRY TO WORK LOCALLY.
 * 3. THIS REPO IS PRODUCTION-FIRST. DO NOT TOUCH OR REMOVE KEYS.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 NAMING CONVENTION RULE 🚨
 * 1. "CLASSGRID PLATFORM" is strictly the REPO NAME.
 * 2. chat.classgrid.in (Classgrid AI) is the actual PRODUCT. The ERP is shut down.
 * 3. NEVER use "Classgrid Platform" anywhere in the frontend UI or user-facing text.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 HOSTING & ARCHITECTURE RULE 🚨
 * 1. BACKEND IS HOSTED ON AWS EC2 AT API.CLASSGRID.IN
 * 2. FRONTEND IS HOSTED ON VERCEL
 * ─────────────────────────────────────────────────────────
 */

/**
 * Socket.io Client Provider
 * 
 * Connects to the backend Socket.io server for:
 * - Classroom chat (legacy)
 * - Typing indicators
 * - Video/voice call signaling
 * - Canteen KDS
 * - Admission broadcasts
 * 
 * - Thread-based DM/group chat (replaces Supabase Realtime)
 * This Socket.io connection handles everything else.
 */
import { io, Socket } from "socket.io-client";
import { RESCUE_SOCKET_PATH, isMainDown, markMainDown, markMainUp } from "./rescue";

const BACKEND_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "" : "https://api.classgrid.in");

let socket: Socket | null = null;

// The rescue server is only for while the main one is away. A connection that ended up on it (two failed connects in
// a row: the main server restarting for a deploy, or this computer's own network dropping) stayed on it for as long
// as the page was open, and the rescue server holds no live voice line: every voice talk after that went turn by
// turn with the read-aloud player until the app was reloaded (owner, 2026-12-26: "it was working, my network went,
// then it shows that aloud on every message"). So while the connection is on the rescue server the main one is asked
// at once and then every two seconds, and once it answers the connection moves back to it. (Every 8 seconds with the
// first asking after 8: a voice talk waited 10 to 17 seconds for its line after a blip of the network; 2026-12-26.)
const MAIN_CHECK_MS = 2000;
// (a main server that answers its health route while this connection cannot reach it, as behind some proxies: after
// three moves back in a minute that did not hold, it is asked only this often)
const MAIN_CHECK_SLOW_MS = 8000;
let movedBack: number[] = [];
let mainCheck: ReturnType<typeof setInterval> | null = null;
const stopMainCheck = () => {
  if (mainCheck) { clearInterval(mainCheck); mainCheck = null; }
};
/** True when the main server itself answers (its health route; a server that is away gives 502 or nothing). */
async function mainAnswers(): Promise<boolean> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/health`, { method: "GET", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(5000) });
    return res.ok;
  } catch {
    return false;
  }
}
function backToMainWhenUp(s: Socket) {
  if (mainCheck) return;
  let asking = false;
  movedBack = movedBack.filter((at) => Date.now() - at < 60_000);
  const flapping = movedBack.length >= 3;
  const check = async () => {
    if (socket !== s || s.io.opts.path !== RESCUE_SOCKET_PATH) { stopMainCheck(); return; }
    // (not connected: it is still looking for a server, and connect_error tries both in turn)
    if (!s.connected || asking) return;
    asking = true;
    const up = await mainAnswers();
    asking = false;
    if (!up || socket !== s || !s.connected || s.io.opts.path !== RESCUE_SOCKET_PATH) return;
    stopMainCheck();
    // (it answered: not held as down for the rest of its 30 seconds, which kept the live voice line from opening)
    markMainUp();
    movedBack.push(Date.now());
    console.warn("🔁 Socket.io going back to the main server");
    s.io.opts.path = "/socket.io";
    s.disconnect();
    s.connect();
  };
  mainCheck = setInterval(check, flapping ? MAIN_CHECK_SLOW_MS : MAIN_CHECK_MS);
  if (!flapping) void check();
}

/**
 * Initialize Socket.io connection with JWT auth.
 * Call this after user login with a valid JWT token.
 */
export function connectSocket(token: string): Socket {
  if (socket?.connected) return socket;

  socket = io(BACKEND_URL, {
    ...(isMainDown() ? { path: RESCUE_SOCKET_PATH } : {}),
    // The newest sign-in token at every connection attempt (/api/auth/me renews it): with the first token kept, a
    // page left open longer than that token's life could never connect again after a drop, so it got no live
    // messages and its person's "Last seen" was never written
    auth: (cb) => { lastToken = localStorage.getItem("token") || token; cb({ token: lastToken }); },
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: Infinity,   // NEVER give up reconnecting
    reconnectionDelay: 1000,
    // (3 s, was 5 s: a voice talk waits for this connection after every drop; owner, 2026-12-26. The 20 seconds one
    // attempt may take stay: a slow network needs them, and the talk waits for its line however long it takes)
    reconnectionDelayMax: 3000,
    timeout: 20000,
  });

  socket.on("connect", () => {
    console.log("🔌 Socket.io connected:", socket?.id);
  });

  let failedConnects = 0;
  socket.on("connect", () => {
    failedConnects = 0;
    // (connected to the rescue server: back to the main one as soon as it answers; see backToMainWhenUp)
    const s = socket;
    if (s && s.io.opts.path === RESCUE_SOCKET_PATH) backToMainWhenUp(s);
    else { stopMainCheck(); markMainUp(); } // (connected to the main server: it is up)
  });
  socket.on("connect_error", (err) => {
    console.warn("🔴 Socket.io connection error:", err.message);
    // The server refused the token: the library stops trying by itself. Connect again once a newer token is there.
    if (/Authentication error/i.test(err.message || "")) { connectWithNewToken(); return; }
    failedConnects += 1;
    if (failedConnects >= 2 && socket) {
      failedConnects = 0;
      const usingRescue = socket.io.opts.path === RESCUE_SOCKET_PATH;
      if (!usingRescue) markMainDown();
      socket.io.opts.path = usingRescue ? "/socket.io" : RESCUE_SOCKET_PATH;
      console.warn(`🔁 Socket.io switching to ${usingRescue ? "main" : "rescue"} server`);
    }
  });

  socket.on("disconnect", (reason) => {
    console.warn("🔌 Socket.io disconnected:", reason);
    // Closed by the server: the library does not come back by itself from this one
    if (reason === "io server disconnect") setTimeout(() => { if (socket && !socket.connected && !socket.active) socket.connect(); }, 1000);
  });

  return socket;
}

// The token of the last connection attempt, and the wait for a newer one after the server refused it
let lastToken = "";
let newTokenTimer: ReturnType<typeof setInterval> | null = null;
function connectWithNewToken() {
  if (newTokenTimer) return;
  const refused = lastToken;
  newTokenTimer = setInterval(() => {
    const now = localStorage.getItem("token") || "";
    if (!socket || socket.connected || !now) { clearInterval(newTokenTimer!); newTokenTimer = null; return; }
    if (now === refused) return;
    clearInterval(newTokenTimer!);
    newTokenTimer = null;
    socket.connect();
  }, 30000);
}

/**
 * Get the current socket instance.
 * Returns null if not connected.
 */
export function getSocket(): Socket | null {
  if (!socket) {
    const token = localStorage.getItem("token");
    if (token) {
      return connectSocket(token);
    }
  }
  return socket;
}

/**
 * Disconnect the socket (call on logout).
 */
export function disconnectSocket() {
  stopMainCheck();
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

/**
 * Emit a typing indicator.
 */
export function emitTyping(classroomId: string | null, targetId: string | null, isTyping: boolean, userName: string) {
  socket?.emit("typing", { classroomId, targetId, isTyping, userName });
}

/**
 * Join a classroom chat room.
 */
export function joinClassroom(classroomId: string) {
  socket?.emit("join_classroom", classroomId);
}

/**
 * Leave a classroom chat room.
 */
export function leaveClassroom(classroomId: string) {
  socket?.emit("leave_classroom", classroomId);
}

/**
 * Join org support room.
 */
export function joinOrgSupport() {
  socket?.emit("join_org_support");
}

/**
 * Join a specific support thread room.
 */
export function joinSupportThread(threadId: string) {
  socket?.emit("join_support_thread", threadId);
}

/**
 * Join superadmin support room.
 */
export function joinSuperadminSupport() {
  socket?.emit("join_superadmin_support");
}

/**
 * Join superadmin storage room.
 */
export function joinSuperadminStorage() {
  socket?.emit("join_superadmin_storage");
}

/**
 * Leave superadmin storage room.
 */
export function leaveSuperadminStorage() {
  socket?.emit("leave_superadmin_storage");
}

/**
 * Initiate a video/voice call.
 */
export function initiateCall(targetId: string, channelName: string, type: "video" | "voice", callerName: string) {
  socket?.emit("initiate_call", { targetId, channelName, type, callerName });
}

/**
 * Answer a call.
 */
export function answerCall(targetId: string, accepted: boolean) {
  socket?.emit("answer_call", { targetId, accepted });
}

/**
 * End a call.
 */
export function endCall(targetId: string) {
  socket?.emit("end_call", { targetId });
}

// ── Thread Chat (Native WebSocket) ──

/**
 * Join a thread chat room for real-time messages.
 */
export function joinThread(threadId: string) {
  socket?.emit("join_thread", threadId);
}

/**
 * Leave a thread chat room.
 */
export function leaveThread(threadId: string) {
  socket?.emit("leave_thread", threadId);
}

/**
 * Join the user's personal channel for sidebar updates.
 */
export function joinUserChannel(userId: string) {
  socket?.emit("join_user_channel", userId);
}

/**
 * Emit typing indicator for thread chat.
 */
export function emitThreadTyping(threadId: string, isTyping: boolean, activityType: 'typing' | 'recording' | 'uploading' | null = 'typing') {
  socket?.emit("thread_typing", { threadId, isTyping, activityType });
}

export function joinAiUsageDashboard() {
  socket?.emit("join_ai_usage_dashboard");
}

export function leaveAiUsageDashboard() {
  socket?.emit("leave_ai_usage_dashboard");
}

// Super Admin > Launch: the server sends "launch_updated" to this room whenever the page's numbers change
export function joinSuperadminLaunch() {
  socket?.emit("join_superadmin_launch");
}

export function leaveSuperadminLaunch() {
  socket?.emit("leave_superadmin_launch");
}

export default {
  connectSocket,
  getSocket,
  disconnectSocket,
  emitTyping,
  joinClassroom,
  leaveClassroom,
  joinOrgSupport,
  joinSupportThread,
  joinSuperadminSupport,
  joinSuperadminStorage,
  leaveSuperadminStorage,
  initiateCall,
  answerCall,
  endCall,
  joinThread,
  leaveThread,
  joinUserChannel,
  emitThreadTyping,
  joinAiUsageDashboard,
  leaveAiUsageDashboard,
  joinSuperadminLaunch,
  leaveSuperadminLaunch,
};