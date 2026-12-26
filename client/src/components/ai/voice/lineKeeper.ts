/**
 * A voice talk never leaves voice to voice because its live line is away for a moment (owner, 2026-12-26: "showing
 * aloud is banned, not a single time, not a single case"). Before, a talk whose line dropped (the connection, a
 * server restart, Amazon's hearing, another talk taking the line) went on turn by turn: the words said in that time
 * were answered by the chat and read by the read-aloud player. Now the talk WAITS for its line:
 *
 *  - lineKeeper asks for the line again, at once and then again and again for as long as the talk goes on, one
 *    asking at a time, and stops only at the server's own no that asking again does not change (FINAL_NO);
 *  - AwayKeep keeps the microphone of that time, and the kept sound goes to the new line first, so what was said
 *    while the line was away is answered voice to voice.
 *
 * Nothing here knows the screen or the socket (useVoiceMode.ts gives both): lineKeeper.test.mjs runs every case.
 */

export const BACK_FIRST_MS = 300; // a line that is gone is asked for again at once (the asking itself waits for the connection),
export const BACK_QUICK_MS = 1_000; // ... then this often...
export const BACK_QUICK_FOR_MS = 60_000; // ... for this long, and after that...
export const BACK_EVERY_MS = 3_000; // ... this often, for as long as the talk goes on
export const BACK_SLOW_MS = 15_000; // a line that a newer talk of the person's took over: asked for politely, this often

// The server's own no that asking again does not change: a language the line does not hear, a limit, signed out.
// Every other reason (the server could not be asked, "not_ready", "busy", one this app does not know) is asked again.
export const FINAL_NO = new Set(["language", "unavailable", "signed_out"]);
// A line that ended for one of these is not asked for again: the language, signed out, a blocked account.
export const FINAL_END = new Set(["language", "signed_out", "not_allowed"]);

export type Asked<L> = { line: L | null; no: string };
export type KeeperDeps<L> = {
  /** Asks for a line, once. back: politely (a newer talk of the person's has this talk's line). */
  open: (back: boolean) => Promise<Asked<L>>;
  /** The talk goes on and still has no line. */
  waiting: () => boolean;
  /** A line was had while the talk waits: the talk goes on over it. */
  got: (line: L) => void;
  /** A line came for a talk that no longer waits for one (it ended): it is given back. */
  drop: (line: L) => void;
  /** The server's own no (FINAL_NO): nothing is asked again. */
  final: (reason: string) => void;
};
export type BackHow = { slow?: boolean; back?: boolean };

export function lineKeeper<L>(deps: KeeperDeps<L>) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let loop = 0;
  let opening = false;
  const stop = () => {
    loop += 1;
    if (timer) { clearTimeout(timer); timer = null; }
  };
  /** Asks until the talk has a line. Asked again while it runs: it starts over (at once), never twice at a time. */
  const ask = (how?: BackHow) => {
    stop();
    const mine = loop;
    const began = Date.now();
    let first = !how?.slow;
    const again = () => {
      const wait = first ? BACK_FIRST_MS : how?.slow ? BACK_SLOW_MS : Date.now() - began < BACK_QUICK_FOR_MS ? BACK_QUICK_MS : BACK_EVERY_MS;
      first = false;
      timer = setTimeout(async () => {
        if (loop !== mine || !deps.waiting()) return;
        // (an asking is on its way: its answer comes first)
        if (opening) { again(); return; }
        opening = true;
        let asked: Asked<L>;
        try { asked = await deps.open(!!how?.back); } catch { asked = { line: null, no: "unreachable" }; }
        opening = false;
        if (asked.line) {
          // (also when the asking was started over meanwhile: the line is good, and the newer round ends by itself)
          if (deps.waiting()) deps.got(asked.line); else deps.drop(asked.line);
          return;
        }
        if (loop !== mine) return;
        if (FINAL_NO.has(asked.no)) { if (deps.waiting()) deps.final(asked.no); return; }
        again();
      }, wait);
    };
    again();
  };
  return { ask, stop, get opening() { return opening; } };
}

export const AWAY_KEEP_SAMPLES = 16000 * 30; // what was said in the last 30 s while the line is away
export const AWAY_PIECE_SAMPLES = 16000; // sent in pieces of a second: one message of it all would be over the server's size for a piece
const SOUND_LEVEL = 350; // a frame at least this loud may be the person (the orb moves from 300 up: mic.ts)
const LEAD_FRAMES = 25; // the half second before a sound goes with it: a word's soft start
const TAIL_FRAMES = 75; // a pause in what is said is kept up to this long (1.5 s); longer silence is left out

const joined = (parts: Int16Array[]) => {
  let length = 0;
  for (const part of parts) length += part.length;
  const all = new Int16Array(length);
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
};
const inPieces = (all: Int16Array) => {
  const pieces: Int16Array[] = [];
  for (let p = 0; p < all.length; p += AWAY_PIECE_SAMPLES) pieces.push(all.slice(p, p + AWAY_PIECE_SAMPLES));
  return pieces;
};

/**
 * The microphone of the time the live line is away: only what was said (each sound with the half second before it
 * and a pause of up to a second and a half after it), never the silence of a long wait, which would only hold the
 * new line up.
 */
export class AwayKeep {
  private kept: Int16Array[] = [];
  private samples = 0;
  private lead: Int16Array[] = []; // the quiet just heard, for the start of the next word
  private quiet = 0; // quiet frames kept since the last sound
  private spoke = false;
  /** How much is kept, in samples (16 kHz). */
  get size() { return this.samples; }
  private push(pcm: Int16Array) {
    this.kept.push(pcm);
    this.samples += pcm.length;
    // (more than fits: the oldest goes first)
    while (this.samples > AWAY_KEEP_SAMPLES && this.kept.length > 1) this.samples -= this.kept.shift()!.length;
  }
  add(pcm: Int16Array, level: number) {
    if (level >= SOUND_LEVEL) {
      for (const before of this.lead) this.push(before);
      this.lead = [];
      this.push(pcm);
      this.quiet = 0;
      this.spoke = true;
    } else if (this.spoke && this.quiet < TAIL_FRAMES) {
      this.push(pcm);
      this.quiet += 1;
    } else {
      this.lead.push(pcm);
      if (this.lead.length > LEAD_FRAMES) this.lead.shift();
    }
  }
  clear() { this.kept = []; this.samples = 0; this.lead = []; this.quiet = 0; this.spoke = false; }
  /** Sound that was on its way to a line that dropped: it was the person's, so it goes back in front, whole. */
  putBack(pieces: Int16Array[]) {
    if (!pieces.length) return;
    const after = this.kept;
    this.kept = [];
    this.samples = 0;
    for (const piece of [...pieces, ...after]) this.push(piece);
    this.spoke = true;
  }
  /** What was kept, in pieces to send in order; nothing when nothing was said. The keep is empty afterwards. */
  take(): Int16Array[] {
    const all = joined(this.kept);
    this.clear();
    return inPieces(all);
  }
}

export const PACE_MS = 400; // one piece of a second this often: two and a half times as fast as it was said
const PACE_MOST = 3; // a timer that came late sends what the time allows, this many pieces at most (three seconds of sound: under the server's four a second)
const PACE_LAST_SAMPLES = 8000; // what is left is less than this (half a second): it goes out at once and the microphone goes direct again

/**
 * Sound that was kept goes to the new line ahead of the microphone, in order, and no faster than the server takes it
 * (voice-live.service.js: a piece of at most 64 KB, at most four seconds of sound a second; more is thrown away
 * without a word). While it goes out, what the microphone hears waits behind it (`add`) and follows in the same way,
 * until the line has caught up; then `active` is false and the microphone is sent as it is heard.
 */
export function pacedOut(send: (pcm: Int16Array) => void) {
  let queue: Int16Array[] = [];
  let behind: Int16Array[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let active = false;
  let done: (() => void) | null = null;
  let lastAt = 0;
  const finish = () => {
    active = false;
    const told = done;
    done = null;
    told?.();
  };
  const next = () => {
    timer = null;
    // (a page that is not in front gets its timers once a second: one piece each time would never catch up with the
    // microphone, which adds a second every second)
    const now = Date.now();
    let due = lastAt ? Math.min(PACE_MOST, Math.max(1, Math.floor((now - lastAt) / PACE_MS))) : 1;
    lastAt = now;
    while (due-- > 0) {
      if (!queue.length && behind.length) {
        const all = joined(behind);
        behind = [];
        // (caught up: the little that was heard meanwhile goes now, and nothing waits any more)
        if (all.length <= PACE_LAST_SAMPLES) { send(all); finish(); return; }
        queue = inPieces(all);
      }
      const piece = queue.shift();
      if (!piece) { finish(); return; }
      send(piece);
    }
    timer = setTimeout(next, PACE_MS);
  };
  return {
    get active() { return active; },
    /** Sends `pieces` (each at most a second), then what was added meanwhile; `onDone` once the line has caught up. */
    start(pieces: Int16Array[], onDone?: () => void) {
      if (timer) { clearTimeout(timer); timer = null; }
      queue = pieces.slice();
      behind = [];
      done = onDone ?? null;
      active = true;
      lastAt = 0;
      next();
    },
    /** The microphone, while kept sound is still going out: it follows that sound. */
    add(pcm: Int16Array) { if (active) behind.push(pcm); },
    /** The line is gone or the talk is over: what was not sent yet is given back, in order. */
    stop(): Int16Array[] {
      if (timer) { clearTimeout(timer); timer = null; }
      const rest = [...queue, ...(behind.length ? inPieces(joined(behind)) : [])];
      queue = [];
      behind = [];
      active = false;
      done = null;
      return rest;
    },
  };
}
