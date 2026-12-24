/**
 * The live line's voice (useVoiceMode.ts): raw 16-bit mono PCM pieces (the server's `pieces`, pcm_24000) played one
 * right after the other the moment each arrives, so the first words are heard while the rest of the sentence is still
 * being made. hold() pauses where it is (the person began to speak), resume() plays on, stop() drops everything
 * (the person said something). `onPlaying(on)` says when sound starts and when the last piece has been heard.
 *
 * farLevel() is how loud the voice coming out of the speakers is right now: the microphone hears that voice too, and
 * bargeGate.ts needs it to tell the person from it.
 */
export type PcmPlayer = {
  /** onStart: called when this piece begins to be heard (the words shown follow the voice). */
  push: (base64: string, sampleRate?: number, onStart?: () => void) => void;
  hold: () => void;
  resume: () => void;
  stop: () => void;
  close: () => void;
  readonly playing: boolean;
  /** Sound is coming out now (playing and not paused). */
  readonly audible: boolean;
  /**
   * The loudest the played voice has been in the last half second (16-bit scale, 20 ms at a time); 0 when none was.
   * Half a second back, because the microphone hears it late: the sound card, the room, the microphone's own work.
   */
  farLevel: () => number;
  /** Seconds between giving sound to the speakers and hearing it (as the sound card says; 0 when it does not). */
  readonly latency: number;
};

const FAR_STEP_S = 0.02;
const FAR_BACK_S = 0.5;
type Played = { at: number; end: number; levels: Float32Array };

/** How loud each 20 ms of a piece is. */
const levelsOf = (pcm: Int16Array, sampleRate: number): Float32Array => {
  const step = Math.max(1, Math.round(sampleRate * FAR_STEP_S));
  const out = new Float32Array(Math.ceil(pcm.length / step));
  for (let i = 0; i < out.length; i++) {
    const from = i * step;
    const to = Math.min(pcm.length, from + step);
    let sum = 0;
    for (let k = from; k < to; k++) { const x = pcm[k] ?? 0; sum += x * x; }
    out[i] = Math.sqrt(sum / Math.max(1, to - from));
  }
  return out;
};

const fromBase64 = (data: string): Int16Array => {
  const raw = atob(data);
  const bytes = new Uint8Array(raw.length - (raw.length % 2));
  for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Int16Array(bytes.buffer);
};

export function createPcmPlayer(onPlaying: (on: boolean) => void, onFirstSound?: () => void): PcmPlayer {
  let ctx: AudioContext | null = null;
  let nextAt = 0;
  let sources = new Set<AudioBufferSourceNode>();
  let on = false;
  let held = false;
  let firstTold = false;
  let timers = new Set<number>();
  let played: Played[] = []; // the pieces given to the speakers, by the audio clock's time
  const say = (now: boolean) => { if (on !== now) { on = now; onPlaying(now); } };
  const context = () => {
    if (!ctx || ctx.state === "closed") {
      ctx = new AudioContext();
      nextAt = 0;
      // (made while the voice is paused for the person: it stays silent until resume() or stop())
      if (held) void ctx.suspend().catch(() => undefined);
    }
    return ctx;
  };
  return {
    push(base64, sampleRate = 24000, onStart) {
      if (!base64) return;
      const pcm = fromBase64(base64);
      if (!pcm.length) return;
      const c = context();
      if (c.state === "suspended" && !held) void c.resume().catch(() => undefined);
      const buffer = c.createBuffer(1, pcm.length, sampleRate);
      const ch = buffer.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) ch[i] = (pcm[i] ?? 0) / 32768;
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.connect(c.destination);
      const at = Math.max(c.currentTime + 0.02, nextAt);
      src.start(at);
      nextAt = at + buffer.duration;
      played.push({ at, end: nextAt, levels: levelsOf(pcm, sampleRate) });
      sources.add(src);
      if (onStart) {
        const t = window.setTimeout(() => { timers.delete(t); onStart(); }, Math.max(0, (at - c.currentTime) * 1000));
        timers.add(t);
      }
      if (!firstTold) { firstTold = true; onFirstSound?.(); }
      say(true);
      src.onended = () => {
        sources.delete(src);
        if (!sources.size) { say(false); firstTold = false; }
      };
    },
    hold() { held = true; void ctx?.suspend().catch(() => undefined); },
    resume() { held = false; void ctx?.resume().catch(() => undefined); },
    stop() {
      held = false;
      const old = sources;
      sources = new Set();
      old.forEach((s) => { s.onended = null; try { s.stop(); } catch { /* not started */ } });
      timers.forEach((t) => window.clearTimeout(t));
      timers = new Set();
      nextAt = 0;
      played = [];
      firstTold = false;
      void ctx?.resume().catch(() => undefined);
      say(false);
    },
    close() {
      this.stop();
      void ctx?.close().catch(() => undefined);
      ctx = null;
    },
    get playing() { return on; },
    get audible() { return on && !held; },
    get latency() { return ctx ? Math.min(0.3, Math.max(0, (ctx.outputLatency || 0) + (ctx.baseLatency || 0))) : 0; },
    farLevel() {
      if (!ctx || !played.length) return 0;
      // (the audio clock stands still while the voice is paused, so a paused voice is not forgotten)
      const now = ctx.currentTime;
      const from = now - FAR_BACK_S - (ctx.outputLatency || 0);
      if ((played[0]?.end ?? 0) < from) played = played.filter((p) => p.end >= from);
      let max = 0;
      for (const p of played) {
        if (p.at > now) break;
        const first = Math.max(0, Math.floor((from - p.at) / FAR_STEP_S));
        const last = Math.min(p.levels.length - 1, Math.floor((now - p.at) / FAR_STEP_S));
        for (let i = first; i <= last; i++) max = Math.max(max, p.levels[i] ?? 0);
      }
      return max;
    },
  };
}
