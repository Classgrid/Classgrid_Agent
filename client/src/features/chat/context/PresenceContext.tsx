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

import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PropsWithChildren } from "react";
import { createClient } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useChatBlocks } from "../hooks/useChatBlocks";
import { createOnlinePresence } from "../lib/onlinePresence";

const SUPABASE_CHAT_URL =
  import.meta.env.VITE_SUPABASE_CHAT_URL ||
  import.meta.env.VITE_SUPABASE_URL ||
  "https://bumxgscngzjadyozdpce.supabase.co";

// Online is for the website and the desktop app only. Classgrid Code and the extension never join, whatever their
// build was given: a person working in them does not count as online (owner, 2026-12-19).
const SUPABASE_CHAT_KEY =
  import.meta.env.VITE_EDITOR === "1"
    ? ""
    : import.meta.env.VITE_SUPABASE_CHAT_KEY ||
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      "";

let _presenceSb: ReturnType<typeof createClient> | null = null;

// The connection stays alive by a heartbeat every 25 seconds. Measured on the live channel (2026-12-19): one a
// minute still keeps a person listed, and a later one drops them (the server closes the connection at about 66
// seconds). A browser slows a hidden tab's timers to once a minute, which leaves almost no room, so the heartbeat
// runs in a Web Worker, whose timers are not slowed. (The desktop app's hidden window kept its heartbeat through
// a 9-minute test without the worker; the worker is the safe side there.) The library has no way back if the
// worker cannot start, so whether one starts here is tried first.
let workerHeartbeat: boolean | null = null;
function tryWorker(done: () => void) {
  const end = (ok: boolean, clean?: () => void) => {
    if (workerHeartbeat !== null) return;
    workerHeartbeat = ok;
    try { clean?.(); } catch { /* nothing to clean */ }
    done();
  };
  try {
    const url = URL.createObjectURL(new Blob(["postMessage(1)"], { type: "application/javascript" }));
    const worker = new Worker(url);
    const clean = () => { worker.terminate(); URL.revokeObjectURL(url); };
    worker.onmessage = () => end(true, clean);
    worker.onerror = () => end(false, clean);
    setTimeout(() => end(false, clean), 3000);
  } catch {
    end(false);
  }
}

function getPresenceSupabase() {
  if (!_presenceSb && workerHeartbeat !== null && SUPABASE_CHAT_URL && SUPABASE_CHAT_KEY) {
    _presenceSb = createClient(SUPABASE_CHAT_URL, SUPABASE_CHAT_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, storageKey: 'presence-sb-key' },
      realtime: { worker: workerHeartbeat },
    });
  }
  return _presenceSb;
}

// One connection for the page's whole life, whatever screen is open (lib/onlinePresence.ts)
const presence = createOnlinePresence(getPresenceSupabase);
if (SUPABASE_CHAT_KEY && typeof window !== "undefined") tryWorker(() => presence.check());

interface PresenceContextValue {
  onlineUsers: Set<string>;
}

const PresenceContext = createContext<PresenceContextValue>({
  onlineUsers: new Set(),
});

export function useOnlineUsers() {
  return useContext(PresenceContext).onlineUsers;
}

/** People who went offline, as it happens. exact = seen at that moment (false: found gone after this page reconnected). */
export function usePresenceLeft(onLeft: (ids: string[], exact: boolean) => void) {
  const onLeftRef = useRef(onLeft);
  onLeftRef.current = onLeft;
  useEffect(() => presence.onLeft((ids, exact) => onLeftRef.current(ids, exact)), []);
}

// The id in the sign-in token kept by this browser, for a page that never asks the server who is signed in
// (a shared chat, a page opened by a link). null when there is none or it has ended.
function tokenUserId(): string | null {
  try {
    const token = localStorage.getItem("token");
    if (!token) return null;
    const payload = JSON.parse(atob((token.split(".")[1] || "").replace(/-/g, "+").replace(/_/g, "/")));
    if (!payload?.id || (payload.exp && payload.exp * 1000 < Date.now())) return null;
    return String(payload.id);
  } catch { return null; }
}

/**
 * Who is signed in on this page: the answer of /api/auth/me once a screen has asked for it (kept by react-query
 * under "current-user"; null there means signed out), else the sign-in token's id. Every page of Classgrid counts,
 * not only the ones behind the sign-in check (owner, 2026-12-19: "all pages").
 */
function useSignedInIds() {
  const queryClient = useQueryClient();
  const known = useSyncExternalStore(
    (onChange) => queryClient.getQueryCache().subscribe(onChange),
    () => {
      const user = queryClient.getQueryData<{ _id?: string; id?: string } | null>(["current-user"]);
      return user === undefined ? undefined : user ? String(user._id || user.id || "") || null : null;
    }
  );
  const [fromToken, setFromToken] = useState<string | null>(() => tokenUserId());
  useEffect(() => {
    const read = () => setFromToken(tokenUserId());
    const timer = setInterval(read, 5000);
    window.addEventListener("storage", read);
    return () => { clearInterval(timer); window.removeEventListener("storage", read); };
  }, []);
  // (checkedId: the server has confirmed this sign-in on this page, so the server may be asked for more)
  return { userId: known === undefined ? fromToken : known, checkedId: known || null };
}

export function PresenceProvider({ children }: PropsWithChildren) {
  const { userId, checkedId } = useSignedInIds();

  useEffect(() => {
    if (userId && SUPABASE_CHAT_KEY) presence.start(userId);
    else presence.stop();
  }, [userId]);

  const onlineUsers = useSyncExternalStore(presence.subscribe, presence.getOnline);

  // Blocking: nobody on either side of a block sees the other online, on any screen (chat, profiles, dots).
  // useChatBlocks keeps the block list live over the user's WebSocket channel.
  // (a build that never joins has nobody online to hide: it asks for no block list)
  const { hiddenIds } = useChatBlocks(SUPABASE_CHAT_KEY ? checkedId : null);
  const visibleOnlineUsers = useMemo(
    () => (hiddenIds.size ? new Set([...onlineUsers].filter((id) => !hiddenIds.has(id))) : onlineUsers),
    [onlineUsers, hiddenIds]
  );

  return (
    <PresenceContext.Provider value={{ onlineUsers: visibleOnlineUsers }}>
      {children}
    </PresenceContext.Provider>
  );
}
