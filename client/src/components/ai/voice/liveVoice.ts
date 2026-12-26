import { getSocket } from "@/lib/socketClient";
import { RESCUE_SOCKET_PATH } from "@/lib/rescue";
import { voiceLog } from "./editorSound";

/**
 * The live voice line in the desktop app (the phone's lib/voice/liveVoice.ts; server: services/voice-live.service.js
 * with `desktop: true`, services/voice-desktop.service.js). The microphone goes to the server as it is heard, over the
 * app's own socket; the server hears the words and the end of each turn itself (Amazon's Sonic), a fast model answers
 * out loud at once, and work for this computer is handed to the open chat (`handoff`).
 *
 * Offered only for a language Sonic hears; for any other no, and when the line ends in the middle of a talk, voice
 * mode waits for a line and asks again (useVoiceMode.ts, lineKeeper.ts): it never goes turn by turn for a line that
 * is only away for a moment (owner, 2026-12-26).
 *
 * A line that is open is checked every few seconds (owner's log, 2026-12-25: his network dropped for a moment, the
 * connection died without a word, and both sides held it for open for 15 minutes, because the connection's own check
 * waits a day: socket.service.js pingTimeout). A line that does not answer is closed here and the connection is
 * opened again, so the talk has a new line in seconds.
 */

export type LiveWork = { state: "idle" | "running" | "waiting" | "done" | "failed" | "stopped"; step?: string; request?: string; result?: string };
export type LiveChoices = { sessionId?: string | null; model?: string; voice?: string; language?: string; speak?: boolean; muted?: boolean; work?: LiveWork | null };

export type LiveEvent =
  | { type: "partial"; text: string }
  // (hold: only from a server asked without `ownHold`; this app pauses its own voice, see hold() below)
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
  /** sure: this sound must arrive (the person's first word, kept while the voice played), so it is not dropped when the line is busy. */
  audio: (pcm: Int16Array, sure?: boolean) => void;
  set: (choices: LiveChoices) => void;
  barge: () => void;
  /**
   * This app paused its voice because the person began to speak over it (bargeGate.ts); the numbers are for the
   * server's log. The server answers "interrupt" (they said something) or "resume" (there were no words in it).
   */
  hold: (heard: { mic: number; far: number; share: number; room: number; top: number }) => void;
  /**
   * This app paused its voice for a sound that ended with the voice (a short word of the person's, a knock, or the
   * voice itself) and plays on. The moment it kept is sent next, to be heard; `said`: the last words of the voice
   * that were heard, which are not the person's when they are all that is found in it.
   */
  short: (said: string, numbers: { share: number; room: number; top: number }) => void;
  /** How the gate stood after an answer's voice (for the server's log only). */
  gate: (numbers: { share: number; room: number; top: number }) => void;
  /** The work handed to the chat has news (done, failed, stopped, waiting for an approval). */
  /** typed: it is the answer to a message the person sent from the chat box during the talk (told with `typed()`). */
  note: (kind: "done" | "failed" | "stopped" | "approval", text?: string, typed?: boolean) => void;
  /** The person sent a message from the chat box during the talk: the end of its answer will be told. */
  typed: () => void;
  close: () => void;
};

const OPEN_WAIT_MS = 6000;
const CONNECT_WAIT_MS = 4000;
const CHECK_EVERY_MS = 3000; // an open line is asked "are you there?" this often...
const CHECK_WAIT_MS = 3000; // ... and has this long to answer;
const CHECK_MISSES = 2; // this many in a row with no answer: the connection is dead
// (a server that does not answer that question yet: the connection's own beat comes every 25 s, so none for this long is a dead one)
const BEAT_QUIET_MS = 40_000;
const apiBase = () => import.meta.env.VITE_API_URL || "https://api.classgrid.in";

type Sock = NonNullable<ReturnType<typeof getSocket>>;
type Engine = { on?: (name: string, fn: () => void) => void; off?: (name: string, fn: () => void) => void; close?: () => void };
const engineOf = (socket: Sock) => (socket.io as unknown as { engine?: Engine }).engine;
/** The connection says it is connected and is not: it is closed, and the app's socket opens a new one by itself. */
const openAgain = (socket: Sock) => { try { engineOf(socket)?.close?.(); } catch { /* it is gone already */ } };
// The line that is open on this app's socket now. The server keeps one talk for a socket, so a newer line's start
// ends an older one's talk there: that older line is closed here without a "stop", which would end the newer talk.
let newest: { shut: () => void } | null = null;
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

/**
 * Opens the line, or null when this talk goes on turn by turn. onClosed(reason) once if the line ends by itself.
 * onNo(reason) when it is not opened: the server's own reason ("language", "unavailable", "signed_out": final for the
 * talk; "not_ready": only at this moment), or "unreachable" when the server could not be asked or did not answer (it
 * is restarting), or "busy" (asked with `back` while a newer talk of the person's has the line). The last three are
 * worth asking again (useVoiceMode.ts FINAL_NO).
 */
export async function openLiveVoice(choices: LiveChoices, onEvent: (e: LiveEvent) => void, onClosed: (reason: string) => void, onNo?: (reason: string) => void, back = false, talk = ""): Promise<LiveVoice | null> {
  // (inside an editor each reason is written to the editor's log: voiceLog)
  const no = (why: string, reason = "unreachable") => { voiceLog(`live line not opened: ${why}`); try { onNo?.(reason); } catch { /* the screen's trouble */ } return null; };
  const socket = getSocket();
  if (!socket) return no("no socket");
  // (Not refused because some other request marked the main server as down for its 30 seconds: a failed read-aloud
  // or a slow page did that while this socket was connected to the main server the whole time, and the line could
  // not come back. The two lines below say where the socket really is, and the ticket is asked of the main server.)
  if (!(await connected(socket)) || !socket.id) return no("the socket is not connected");
  if (String((socket.io as unknown as { opts?: { path?: string } })?.opts?.path || "") === RESCUE_SOCKET_PATH) return no("the socket is on the rescue server"); // (the rescue server holds no live talk)
  let ticket = "";
  const askedOn = socket.id;
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), OPEN_WAIT_MS);
  try {
    const token = localStorage.getItem("token");
    const res = await fetch(`${apiBase()}/api/ai/voice/live`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      // (back: this talk's line was taken over by a newer talk of the person's; it is given back only once that one is over)
      body: JSON.stringify({ socketId: socket.id, language: choices.language || "", ...(back ? { back: true } : {}) }),
      signal: abort.signal,
    });
    if (!res.ok) return no(`the server answered ${res.status}`, res.status === 401 || res.status === 403 ? "signed_out" : "unreachable");
    const body = await res.json();
    // (an answer with no reason in it is not the server's own "unavailable", which is final for the talk: asked again)
    if (!body?.live || typeof body.ticket !== "string") return no(`the server said no (${String(body?.reason || "no reason")})`, String(body?.reason || "unreachable"));
    ticket = body.ticket;
  } catch (e) {
    return no(`the request failed (${e instanceof Error ? e.name + ": " + e.message : e})`);
  } finally {
    window.clearTimeout(timer);
  }
  // (the ticket is for the connection it was asked on: one made meanwhile needs its own)
  if (!socket.connected || socket.id !== askedOn) return no("the socket dropped before the start");
  const ack = await new Promise<{ ok?: boolean; code?: string; ping?: boolean } | null>((resolve) => {
    try {
      // desktop: the talking lane; voiceAudio "mp3": each sentence's voice as one compressed file, an eighth of the
      // raw sound's size (owner's test, 2026-12-25 3 am: the raw sound needs 64 KB a second and the line from the
      // server to his computer carried 60 to 80, so the player ran empty about once a second and the voice was
      // heard in bits; the phone app asks for the same, for the same reason). pieces: a server that does not know
      // "mp3" sends the raw sound in pieces, which is played as before. ownHold: this app keeps its own voice out
      // of the microphone it sends and pauses that voice itself when the person speaks over it (bargeGate.ts), so
      // the server guesses neither
      // talk: this talk's own id, the same for every line of it: the server goes on from what the line before knew
      socket.timeout(OPEN_WAIT_MS).emit("voice:start", { ticket, desktop: true, pieces: true, voiceAudio: "mp3", ownHold: true, ...(talk ? { talk } : {}), ...clean(choices) }, (err: unknown, answer: { ok?: boolean; code?: string; ping?: boolean }) => resolve(err ? null : answer));
    } catch { resolve(null); }
  });
  if (!ack) {
    // The ticket was given (the server is there) and this connection, which says it is connected, carried no answer:
    // it is dead (the computer slept, the network changed). Opened again, so the next asking has a living one.
    if (socket.connected && socket.id === askedOn) openAgain(socket);
    return no("voice:start got no answer");
  }
  if (!ack.ok) return no(`voice:start was not accepted (${JSON.stringify(ack).slice(0, 200)})`, ack.code === "language" ? "language" : "unreachable");
  voiceLog("live line opened");

  let open = true;
  let checkTimer = 0;
  const engine = engineOf(socket);
  let beatAt = Date.now();
  const onBeat = () => { beatAt = Date.now(); };
  const shut = (reason: string | null) => {
    if (!open) return;
    open = false;
    window.clearInterval(checkTimer);
    engine?.off?.("packet", onBeat);
    socket.off("voice:event", onLine);
    socket.off("disconnect", onGone);
    if (newest === me) newest = null;
    if (reason) { try { onClosed(reason); } catch { /* the screen's trouble never breaks the line */ } }
  };
  const me = { shut: () => shut(null) };
  newest?.shut();
  newest = me;
  // Is the line still there? (see the top of this file)
  let misses = 0;
  // (kept sound goes out as fast as the server takes it, and the question waits behind it in the same connection: on
  // a slow upload its answer comes late for that reason alone, and closing the connection then would lose the words)
  let sureAt = 0;
  const dead = (why: string) => {
    if (!open) return;
    voiceLog(`live line lost: ${why}`);
    shut("disconnected");
    openAgain(socket);
  };
  engine?.on?.("packet", onBeat);
  checkTimer = window.setInterval(() => {
    if (!open) return;
    if (ack.ping === true) {
      try {
        socket.timeout(CHECK_WAIT_MS).emit("voice:ping", (err: unknown) => {
          if (!open) return;
          if (!err) { misses = 0; return; }
          if (Date.now() - sureAt < CHECK_EVERY_MS + CHECK_WAIT_MS) return;
          misses += 1;
          if (misses >= CHECK_MISSES) dead("it did not answer");
        });
      } catch { /* the next check says */ }
    } else if (Date.now() - beatAt > BEAT_QUIET_MS) dead("nothing came from the server");
  }, CHECK_EVERY_MS);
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
    audio: (pcm, sure) => {
      if (!open || !pcm.length) return;
      const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 4096) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096) as unknown as number[]);
      // (a volatile piece is thrown away while another is on its way out: several in one moment would lose all but one)
      if (sure) sureAt = Date.now();
      (sure ? socket : socket.volatile).emit("voice:audio", btoa(binary));
    },
    set: (next) => { if (open) socket.emit("voice:set", clean(next)); },
    barge: () => { if (open) socket.emit("voice:barge"); },
    hold: (heard) => { if (open) socket.emit("voice:hold", heard); },
    short: (said, numbers) => { if (open) socket.emit("voice:short", { said: said.slice(-400), ...numbers }); },
    gate: (numbers) => { if (open) socket.emit("voice:gate", numbers); },
    note: (kind, text, typed) => { if (open) socket.emit("voice:note", { kind, ...(text ? { text: text.slice(0, 1500) } : {}), ...(typed ? { typed: true } : {}) }); },
    typed: () => { if (open) socket.emit("voice:typed"); },
    close: () => { if (!open) return; socket.emit("voice:stop"); shut(null); },
  };
}
