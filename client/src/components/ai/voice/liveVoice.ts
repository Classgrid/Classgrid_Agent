import { getSocket } from "@/lib/socketClient";
import { RESCUE_SOCKET_PATH, isMainDown } from "@/lib/rescue";

/**
 * The live voice line in the desktop app (the phone's lib/voice/liveVoice.ts; server: services/voice-live.service.js
 * with `desktop: true`, services/voice-desktop.service.js). The microphone goes to the server as it is heard, over the
 * app's own socket; the server hears the words and the end of each turn itself (Amazon's Sonic), a fast model answers
 * out loud at once, and work for this computer is handed to the open chat (`handoff`).
 *
 * Offered only for a language Sonic hears and while the server can hear live at all; otherwise openLiveVoice gives
 * null and voice mode goes on turn by turn (useVoiceMode.ts). The same when the line ends in the middle of a talk.
 */

export type LiveWork = { state: "idle" | "running" | "waiting" | "done" | "failed" | "stopped"; step?: string; request?: string; result?: string };
export type LiveChoices = { sessionId?: string | null; model?: string; voice?: string; language?: string; speak?: boolean; muted?: boolean; work?: LiveWork | null };

export type LiveEvent =
  | { type: "partial"; text: string }
  | { type: "hold" } | { type: "resume" } | { type: "interrupt" }
  | { type: "heard"; text: string; turn: number }
  | { type: "text"; delta: string; turn: number }
  | { type: "audio"; data: string; sampleRate?: number; index?: number; part?: number; failed?: boolean; encoding?: string; turn: number }
  | { type: "handoff"; id: string; request: string; chat: string; queued?: boolean; joins?: boolean; turn: number }
  | { type: "stop_work"; id: string; chat: string; turn: number }
  | { type: "notice"; code?: string; message?: string; turn: number }
  | { type: "tool"; name: string; status: string; turn: number }
  | { type: "done"; turn: number }
  | { type: "error"; message?: string; error?: string; code?: string; status?: number; turn: number }
  | { type: "end"; turn: number };

export type LiveVoice = {
  readonly open: boolean;
  /** 16 kHz 16-bit mono PCM, about 100 ms a piece. */
  audio: (pcm: Int16Array) => void;
  set: (choices: LiveChoices) => void;
  barge: () => void;
  /** The work handed to the chat has news (done, failed, stopped, waiting for an approval). */
  note: (kind: "done" | "failed" | "stopped" | "approval", text?: string) => void;
  close: () => void;
};

const OPEN_WAIT_MS = 6000;
const CONNECT_WAIT_MS = 4000;
const apiBase = () => import.meta.env.VITE_API_URL || "https://api.classgrid.in";

type Sock = NonNullable<ReturnType<typeof getSocket>>;
const connected = (socket: Sock) => new Promise<boolean>((resolve) => {
  if (socket.connected) { resolve(true); return; }
  const done = (ok: boolean) => { window.clearTimeout(timer); socket.off("connect", onConnect); resolve(ok); };
  const onConnect = () => done(true);
  const timer = window.setTimeout(() => done(false), CONNECT_WAIT_MS);
  socket.on("connect", onConnect);
});

const clean = (c: LiveChoices) => ({
  ...(c.sessionId ? { sessionId: String(c.sessionId) } : {}),
  ...(typeof c.model === "string" ? { model: c.model } : {}),
  ...(c.voice ? { voice: c.voice } : {}),
  ...(typeof c.language === "string" ? { language: c.language } : {}),
  ...(typeof c.speak === "boolean" ? { speak: c.speak } : {}),
  ...(typeof c.muted === "boolean" ? { muted: c.muted } : {}),
  ...(c.work !== undefined ? { work: c.work } : {}),
});

/** Opens the line, or null when this talk goes on turn by turn. onClosed(reason) once if the line ends by itself. */
export async function openLiveVoice(choices: LiveChoices, onEvent: (e: LiveEvent) => void, onClosed: (reason: string) => void): Promise<LiveVoice | null> {
  const socket = getSocket();
  if (!socket || isMainDown() || !(await connected(socket)) || !socket.id) return null;
  if (String((socket.io as unknown as { opts?: { path?: string } })?.opts?.path || "") === RESCUE_SOCKET_PATH) return null; // (the rescue server holds no live talk)
  let ticket = "";
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), OPEN_WAIT_MS);
  try {
    const token = localStorage.getItem("token");
    const res = await fetch(`${apiBase()}/api/ai/voice/live`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ socketId: socket.id, language: choices.language || "" }),
      signal: abort.signal,
    });
    if (!res.ok) return null;
    const body = await res.json();
    if (!body?.live || typeof body.ticket !== "string") return null;
    ticket = body.ticket;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
  if (!socket.connected) return null;
  const ack = await new Promise<{ ok?: boolean } | null>((resolve) => {
    try {
      // desktop: the talking lane; pieces: the voice as raw sound in pieces, played as they come (a computer's line
      // carries the raw sound in time)
      socket.timeout(OPEN_WAIT_MS).emit("voice:start", { ticket, desktop: true, pieces: true, ...clean(choices) }, (err: unknown, answer: { ok?: boolean }) => resolve(err ? null : answer));
    } catch { resolve(null); }
  });
  if (!ack?.ok) return null;

  let open = true;
  const shut = (reason: string | null) => {
    if (!open) return;
    open = false;
    socket.off("voice:event", onLine);
    socket.off("disconnect", onGone);
    if (reason) { try { onClosed(reason); } catch { /* the screen's trouble never breaks the line */ } }
  };
  const onLine = (event: unknown) => {
    const e = event as { type?: unknown; reason?: unknown } | null;
    if (!open || !e || typeof e.type !== "string") return;
    if (e.type === "live_ended") { shut(String(e.reason || "ended")); return; }
    try { onEvent(e as LiveEvent); } catch (err) { console.error("[voice] event:", err); }
  };
  const onGone = () => shut("disconnected");
  socket.on("voice:event", onLine);
  socket.on("disconnect", onGone);

  return {
    get open() { return open; },
    // (a piece that cannot go out now is dropped, never kept: old sound is of no use)
    // Sent as base64, the same shape the phone sends: the server reads a string or a Buffer, and a raw ArrayBuffer
    // was counted as 0 bytes and thrown away, so Sonic heard nothing and timed out (found 2026-12-24).
    audio: (pcm) => {
      if (!open || !pcm.length) return;
      const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 4096) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096) as unknown as number[]);
      socket.volatile.emit("voice:audio", btoa(binary));
    },
    set: (next) => { if (open) socket.emit("voice:set", clean(next)); },
    barge: () => { if (open) socket.emit("voice:barge"); },
    note: (kind, text) => { if (open) socket.emit("voice:note", { kind, ...(text ? { text: text.slice(0, 1500) } : {}) }); },
    close: () => { if (!open) return; socket.emit("voice:stop"); shut(null); },
  };
}
