/**
 * The live line's voice (useVoiceMode.ts): raw 16-bit mono PCM pieces (the server's `pieces`, pcm_24000) played one
 * right after the other the moment each arrives, so the first words are heard while the rest of the sentence is still
 * being made. hold() pauses where it is (the person began to speak), resume() plays on, stop() drops everything
 * (the person said something). `onPlaying(on)` says when sound starts and when the last piece has been heard.
 */
export type PcmPlayer = {
  /** onStart: called when this piece begins to be heard (the words shown follow the voice). */
  push: (base64: string, sampleRate?: number, onStart?: () => void) => void;
  hold: () => void;
  resume: () => void;
  stop: () => void;
  close: () => void;
  readonly playing: boolean;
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
  };
}
