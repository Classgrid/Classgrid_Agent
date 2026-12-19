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
// Who is online: one presence channel for everyone, each person listed under their own id.
// This file holds the connection for the whole life of the page, apart from any screen (context/PresenceContext.tsx
// only reads it), and keeps the person listed through everything that used to drop them without anyone noticing
// (owner, 2026-12-19: "two people are online and the green is missing"):
//  - the "I am here" message can fail or time out on a slow network: it is sent again until the channel says ok;
//  - a person can be joined yet missing from the list: seen at the next check and listed again;
//  - a channel that stays down longer than the library's own retries is thrown away and joined afresh;
//  - after the PC slept or the page was frozen, the old connection is not trusted: a fresh one is made;
//  - coming back to the window, or the network coming back, checks at once in place of waiting.
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

export const PRESENCE_TOPIC = "classgrid-global-presence";

const CHECK_EVERY_MS = 15000;
// (the library tries again by itself after 1, 2, 5 and 10 seconds)
const DOWN_TOO_LONG_MS = 40000;
// (a hidden window's timers run once a minute at the slowest: a longer gap means sleep or a frozen page)
const SLEPT_MS = 90000;
const TRACK_RETRY_MS = [2000, 4000, 8000, 15000, 30000];

type LeftListener = (ids: string[], exact: boolean) => void;

export function createOnlinePresence(
  getClient: () => SupabaseClient | null,
  win: Pick<Window, "addEventListener" | "removeEventListener"> | null = typeof window === "undefined" ? null : window,
  doc: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState"> | null = typeof document === "undefined" ? null : document
) {
  let userId: string | null = null;
  let channel: RealtimeChannel | null = null;
  let online: Set<string> = new Set();
  // The next list is the first one after joining: who left while this page was not connected left at a time
  // nobody here saw
  let firstList = false;
  let downSince = 0;
  let lastCheck = 0;
  let trackRun = 0;
  let trackTimer: ReturnType<typeof setTimeout> | null = null;
  let checkTimer: ReturnType<typeof setInterval> | null = null;
  let soonTimer: ReturnType<typeof setTimeout> | null = null;
  let restarting = false;
  const listeners = new Set<() => void>();
  const leftListeners = new Set<LeftListener>();

  const stateOf = (c: RealtimeChannel | null) => (c ? String((c as unknown as { state?: string }).state || "") : "");

  function publish(next: Set<string>, exact: boolean) {
    const left = [...online].filter((id) => !next.has(id));
    if (left.length || next.size !== online.size) {
      online = next;
      listeners.forEach((l) => l());
    }
    if (left.length) leftListeners.forEach((l) => l(left, exact));
  }

  function stopTrack() {
    trackRun += 1;
    if (trackTimer) clearTimeout(trackTimer);
    trackTimer = null;
  }

  // "I am here", sent until the channel answers ok
  function track(mine: RealtimeChannel) {
    stopTrack();
    const run = trackRun;
    const send = async (attempt: number) => {
      if (run !== trackRun || channel !== mine || !userId) return;
      let result = "error";
      try { result = await mine.track({ onlineAt: new Date().toISOString() }); } catch { result = "error"; }
      if (run !== trackRun || channel !== mine || result === "ok") return;
      trackTimer = setTimeout(() => send(attempt + 1), TRACK_RETRY_MS[Math.min(attempt, TRACK_RETRY_MS.length - 1)]);
    };
    send(0);
  }

  function join() {
    const sb = getClient();
    if (!sb || !userId || channel) return;
    const mine = sb.channel(PRESENCE_TOPIC, { config: { presence: { key: userId } } });
    // The library hands back a channel of the same name that is still on its way out: joining that one does
    // nothing. It is removed, and the next check joins a fresh one.
    if (stateOf(mine) !== "closed") {
      sb.removeChannel(mine).catch(() => {}).finally(() => soon(500));
      return;
    }
    channel = mine;
    downSince = Date.now();
    mine.on("presence", { event: "sync" }, () => {
      if (channel !== mine) return;
      const exact = !firstList;
      firstList = false;
      const next = new Set(Object.keys(mine.presenceState()));
      publish(next, exact);
    });
    mine.subscribe((status) => {
      if (channel !== mine) return;
      if (status === "SUBSCRIBED") {
        firstList = true;
        downSince = 0;
        track(mine);
      } else if (!downSince) {
        downSince = Date.now();
      }
    });
  }

  async function leave() {
    const old = channel;
    channel = null;
    stopTrack();
    const sb = getClient();
    if (old && sb) {
      try { await sb.removeChannel(old); } catch { /* already gone */ }
    }
  }

  async function restart() {
    if (restarting) return;
    restarting = true;
    try {
      // (removing the only channel also closes the socket: one that looks open but is dead, as after sleep, would
      // hold the new join until its own timeout)
      await leave();
      // Not connected: nobody is known to be online. The list comes back with the fresh join.
      publish(new Set(), false);
      // The socket takes a moment to finish closing, and a join asked for in that moment opens no new one
      // (seen on the live channel: the join then waited for ever)
      await new Promise((done) => setTimeout(done, 500));
    } finally {
      restarting = false;
    }
    if (userId && !channel) join();
  }

  // A channel waiting to join with no socket open or opening: nothing would ever open one
  function openSocket() {
    const realtime = getClient()?.realtime as unknown as { isConnected?: () => boolean; isConnecting?: () => boolean; isDisconnecting?: () => boolean; connect?: () => void } | undefined;
    try {
      if (realtime && !realtime.isConnected?.() && !realtime.isConnecting?.() && !realtime.isDisconnecting?.()) realtime.connect?.();
    } catch { /* the next check tries again */ }
  }

  function check() {
    if (!userId || restarting) return;
    const now = Date.now();
    const slept = lastCheck > 0 && now - lastCheck > SLEPT_MS;
    lastCheck = now;
    if (!channel) { join(); return; }
    if (slept) { restart(); return; }
    if (stateOf(channel) === "joined") {
      downSince = 0;
      const listed = Object.prototype.hasOwnProperty.call(channel.presenceState(), userId);
      if (!listed && !trackTimer) track(channel);
      return;
    }
    if (!downSince) downSince = now;
    if (now - downSince > DOWN_TOO_LONG_MS) restart();
    else openSocket();
  }

  function soon(ms = 1000) {
    if (soonTimer) clearTimeout(soonTimer);
    soonTimer = setTimeout(() => { soonTimer = null; check(); }, ms);
  }
  const onBack = () => soon();
  const onVisible = () => { if (!doc || doc.visibilityState === "visible") soon(); };

  function start(id: string) {
    if (!id || id === userId) return;
    const hadUser = !!userId;
    userId = id;
    lastCheck = Date.now();
    if (hadUser) restart(); else join();
    if (!checkTimer) {
      checkTimer = setInterval(check, CHECK_EVERY_MS);
      win?.addEventListener("online", onBack);
      win?.addEventListener("focus", onBack);
      win?.addEventListener("pageshow", onBack);
      doc?.addEventListener("visibilitychange", onVisible);
    }
  }

  function stop() {
    if (!userId) return;
    userId = null;
    if (checkTimer) clearInterval(checkTimer);
    checkTimer = null;
    if (soonTimer) clearTimeout(soonTimer);
    soonTimer = null;
    win?.removeEventListener("online", onBack);
    win?.removeEventListener("focus", onBack);
    win?.removeEventListener("pageshow", onBack);
    doc?.removeEventListener("visibilitychange", onVisible);
    leave();
    if (online.size) {
      online = new Set();
      listeners.forEach((l) => l());
    }
  }

  return {
    start,
    stop,
    check,
    /** The ids online now. A new Set each time it changes. */
    getOnline: () => online,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** People who went offline. exact = seen at the moment it happened (false: found gone after this page reconnected). */
    onLeft(listener: LeftListener) {
      leftListeners.add(listener);
      return () => { leftListeners.delete(listener); };
    },
  };
}

export type OnlinePresence = ReturnType<typeof createOnlinePresence>;
