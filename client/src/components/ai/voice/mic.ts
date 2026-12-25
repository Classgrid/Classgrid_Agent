// The microphone of hands-free voice mode: listens, finds ONE spoken turn and hands it over as a WAV.
// The audio runs at 16 kHz in an AudioWorklet that cuts it into 20 ms frames; SpeechGate decides where the turn
// starts and ends (same rules as the phone app's recorder).

import { SpeechGate, VoiceLevel } from './speechGate';

export type MicTurn = { wav: Blob; ms: number; speechMs: number };
export type MicHandlers = {
  onLevel: (level: number) => void; // 0..1, about every 80 ms while listening; 0 when paused
  onSpeaking: (on: boolean) => void; // true when a turn starts, false when it ends or is dropped
  onTurn: (turn: MicTurn) => void; // one finished turn; the mic has already paused itself
  onError: (message: string) => void; // the mic was lost while open
};
/**
 * stream(fn): every 20 ms frame goes to fn as 16-bit PCM with how loud it is (VoiceLevel), as it is heard, with no turn
 * finding (the live line finds the turns on the server); the level still goes to onLevel. stream(null) ends it. While
 * streaming, listen() finds no turns.
 */
export type Mic = { listen: () => void; pause: () => void; close: () => void; stream: (fn: ((pcm: Int16Array, level: number) => void) | null) => void };

const SAMPLE_RATE = 16000;
const FRAME = 320; // 20 ms
const FRAME_MS = 20;
const PRE_ROLL_FRAMES = 16; // kept from before the first word
const TAIL_FRAMES = 10; // quiet kept after the last word
const LEVEL_EVERY = 4; // a level every 4 frames (80 ms)
const PLACE_KEPT_MS = 180_000; // a heard place is good for the next listening this long
const QUIET_FRAMES = 35; // 0.7 s of quiet ends a turn (was 0.9 s; below about 0.6 s natural pauses inside a sentence are cut)
const MAX_FRAMES = 3000; // a minute at most
const MIN_SPEECH_MS = 240; // less speech than this is not a turn

const WORKLET_SOURCE = `
class FrameCutter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(${FRAME});
    this.fill = 0;
    this.epoch = 0;
    this.port.onmessage = (e) => { this.epoch = e.data; this.fill = 0; };
  }
  process(inputs) {
    const input = inputs[0];
    const ch = input && input[0];
    const n = ch ? ch.length : 128;
    for (let i = 0; i < n; i++) {
      this.buf[this.fill++] = ch ? ch[i] : 0;
      if (this.fill === ${FRAME}) {
        const out = this.buf.slice(0);
        this.port.postMessage({ epoch: this.epoch, frame: out }, [out.buffer]);
        this.fill = 0;
      }
    }
    return true;
  }
}
registerProcessor('classgrid-frame-cutter', FrameCutter);
`;

type FrameMessage = { epoch: number; frame: Float32Array };

function isFrameMessage(data: unknown): data is FrameMessage {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as { epoch?: unknown; frame?: unknown };
  return typeof d.epoch === 'number' && d.frame instanceof Float32Array;
}

function openError(err: unknown): Error {
  const name = err instanceof Error || err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new Error('Classgrid needs the microphone to talk with you. Allow it in Windows Settings > Privacy & security > Microphone.');
  }
  if (name === 'NotFoundError') return new Error('No microphone was found. Connect one and try again.');
  if (name === 'NotReadableError') return new Error('The microphone is in use by another app. Close it and try again.');
  return new Error('The microphone could not start. Try again.');
}

function toInt16(frame: Float32Array): Int16Array {
  const out = new Int16Array(frame.length);
  for (let i = 0; i < frame.length; i++) {
    const s = Math.max(-1, Math.min(1, frame[i] ?? 0));
    out[i] = Math.round(s < 0 ? s * 32768 : s * 32767);
  }
  return out;
}

/** 16-bit mono 16 kHz WAV with a 44-byte header. */
function makeWav(samples: Int16Array): Blob {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const text = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  v.setUint32(4, 36 + dataBytes, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, SAMPLE_RATE, true);
  v.setUint32(28, SAMPLE_RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, samples[i] ?? 0, true);
  return new Blob([buf], { type: 'audio/wav' });
}

// Inside an editor (Classgrid Code, VS Code, Cursor, Antigravity and the others) the panel is given no microphone:
// the editor's Classgrid extension records it with Windows' own recorder and sends the sound here as it is heard
// (16 kHz, 16-bit mono, base64), see micStart in the extension.
type EditorMic = {
  micLiveStart: () => Promise<unknown>;
  micCancel: () => Promise<unknown>;
  onMicPcm: (fn: (data: string) => void) => () => void;
  onMicLiveEnd?: (fn: () => void) => () => void;
};
function editorMic(): EditorMic | null {
  const d = (window as unknown as { classgridDesktop?: Partial<EditorMic> & { inEditor?: boolean } }).classgridDesktop;
  return d?.inEditor && d.micLiveStart && d.micCancel && d.onMicPcm ? (d as EditorMic) : null;
}

export async function openMic(handlers: MicHandlers): Promise<Mic> {
  const editor = editorMic();
  let editorOff: Array<() => void> = [];
  let editorOn = false;
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let node: AudioWorkletNode | null = null;
  let mute: GainNode | null = null;

  let closed = false;
  let failed = false;
  let listening = false;
  let epoch = 0; // bumped at every listen/pause so frames from before are ignored

  // Per listening
  let gate: SpeechGate | null = null;
  let meter = new VoiceLevel();
  let preRoll: Int16Array[] = [];
  let spoken: Int16Array[] = [];
  let sinceLevel = 0;
  let peak = 0;
  let lastPlace: number[] | null = null;
  let lastPlaceAt = 0;

  const release = (): void => {
    for (const off of editorOff) { try { off(); } catch { /* already off */ } }
    editorOff = [];
    if (editor && editorOn) { editorOn = false; editor.micCancel().catch(() => undefined); }
    if (stream) {
      for (const t of stream.getTracks()) {
        t.onended = null;
        try {
          t.stop();
        } catch {
          // already stopped
        }
      }
    }
    if (node) {
      node.port.onmessage = null;
      node.onprocessorerror = null;
      try {
        node.disconnect();
      } catch {
        // already disconnected
      }
    }
    try {
      source?.disconnect();
    } catch {
      // already disconnected
    }
    try {
      mute?.disconnect();
    } catch {
      // already disconnected
    }
    if (ctx) {
      ctx.onstatechange = null;
      ctx.close().catch(() => undefined);
    }
    stream = null;
    ctx = null;
    source = null;
    node = null;
    mute = null;
  };

  try {
    if (editor) {
      await editor.micLiveStart();
      editorOn = true;
    } else {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (err) {
      throw openError(err);
    }
    ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    if (ctx.state === 'suspended') await ctx.resume();

    const url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'application/javascript' }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }

    source = ctx.createMediaStreamSource(stream);
    node = new AudioWorkletNode(ctx, 'classgrid-frame-cutter', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
      outputChannelCount: [1],
    });
    // The node is kept running by sending it through a muted gain to the output: nothing is audible.
    mute = ctx.createGain();
    mute.gain.value = 0;
    source.connect(node);
    node.connect(mute);
    mute.connect(ctx.destination);
    }
  } catch (err) {
    release();
    throw err instanceof Error && isOurMessage(err.message) ? err : new Error('The microphone could not start. Try again.');
  }

  const maybeCtx = ctx as AudioContext | null;
  const maybeNode = node as AudioWorkletNode | null;
  const maybeStream = stream as MediaStream | null;
  if (!editor && (!maybeCtx || !maybeNode || !maybeStream)) {
    release();
    throw new Error('The microphone could not start. Try again.');
  }
  // (null inside an editor: the sound comes from the editor, not from the page)
  const activeCtx: AudioContext | null = editor ? null : maybeCtx;
  const activeNode: AudioWorkletNode | null = editor ? null : maybeNode;
  const activeStream: MediaStream | null = editor ? null : maybeStream;
  // The editor's sound is cut into the same 20 ms frames here
  let edBuf = new Float32Array(FRAME);
  let edFill = 0;
  /** Frames from before this number are dropped (a new listening, or a pause). */
  const tellEpoch = (n: number): void => {
    if (activeNode) activeNode.port.postMessage(n);
    else edFill = 0;
  };
  const wake = (): void => {
    if (activeCtx && activeCtx.state === 'suspended') activeCtx.resume().catch(() => undefined);
  };

  const lose = (message: string): void => {
    if (closed || failed) return;
    failed = true;
    if (listening) pause();
    handlers.onError(message);
  };

  const startGate = (known: number[] | undefined): void => {
    gate = new SpeechGate(QUIET_FRAMES, MAX_FRAMES, known);
    meter = new VoiceLevel();
    preRoll = [];
    spoken = [];
    sinceLevel = 0;
    peak = 0;
  };

  const rememberPlace = (): void => {
    if (gate) {
      lastPlace = gate.place();
      lastPlaceAt = Date.now();
    }
  };

  const endTurn = (g: SpeechGate): void => {
    // The quiet at the end is cut down to a short tail
    const cutFrames = Math.max(0, g.quietRun - TAIL_FRAMES);
    const keepFrames = Math.max(0, spoken.length - cutFrames);
    const all = new Int16Array(keepFrames * FRAME);
    for (let i = 0; i < keepFrames; i++) all.set(spoken[i] ?? new Int16Array(0), i * FRAME);
    const speechMs = g.speechFrames * FRAME_MS;
    const ms = Math.floor((all.length * 1000) / SAMPLE_RATE);
    rememberPlace();
    spoken = [];
    preRoll = [];
    gate = null;
    listening = false;
    epoch += 1;
    tellEpoch(epoch);
    handlers.onSpeaking(false);
    handlers.onLevel(0);
    if (speechMs < MIN_SPEECH_MS) {
      // Too short to be speech: dropped silently, listening goes on with a fresh gate
      listen(lastPlace ?? undefined);
      return;
    }
    handlers.onTurn({ wav: makeWav(all), ms, speechMs });
  };

  const onFrame = (frame: Float32Array): void => {
    const g = gate;
    if (!listening || !g) return;
    const samples = toInt16(frame);
    const level = meter.of(samples);

    // How loud, for the screen (0..1 on a curve that makes normal speech fill most of it)
    peak = Math.max(peak, level);
    sinceLevel += 1;
    if (sinceLevel >= LEVEL_EVERY) {
      const shown = Math.min(1, Math.sqrt(Math.max(0, peak - g.floor) / 6000));
      handlers.onLevel(g.speaking || shown > 0.08 ? shown : 0);
      sinceLevel = 0;
      peak = 0;
    }

    const step = g.feed(level);
    if (step === 'waiting') {
      preRoll.push(samples);
      if (preRoll.length > PRE_ROLL_FRAMES) preRoll.shift();
    } else if (step === 'started') {
      // the third of a second before the first word is kept, then this frame
      spoken = [...preRoll, samples];
      preRoll = [];
      handlers.onSpeaking(true);
    } else {
      spoken.push(samples);
      if (step === 'ended') endTurn(g);
    }
  };

  function listen(known?: number[]): void {
    if (closed || failed) return;
    if (listening && known === undefined) return; // already listening
    wake();
    const place = known ?? (lastPlace && Date.now() - lastPlaceAt < PLACE_KEPT_MS ? lastPlace : undefined);
    epoch += 1;
    tellEpoch(epoch);
    startGate(place);
    listening = true;
  }

  function pause(): void {
    if (!listening) return;
    const wasSpeaking = gate?.speaking === true;
    rememberPlace();
    listening = false;
    gate = null;
    spoken = [];
    preRoll = [];
    epoch += 1;
    if (!closed) tellEpoch(epoch);
    if (wasSpeaking) handlers.onSpeaking(false);
    handlers.onLevel(0);
  }

  // The live line: every frame as it is heard (its level for the orb on a fixed floor: the server finds the speech)
  let streamTo: ((pcm: Int16Array, level: number) => void) | null = null;
  let streamPeak = 0;
  let streamCount = 0;
  const streamFrame = (frame: Float32Array): void => {
    const samples = toInt16(frame);
    const level = meter.of(samples);
    streamPeak = Math.max(streamPeak, level);
    if (++streamCount >= LEVEL_EVERY) {
      const shown = Math.min(1, Math.sqrt(Math.max(0, streamPeak - 300) / 6000));
      handlers.onLevel(shown > 0.08 ? shown : 0);
      streamCount = 0;
      streamPeak = 0;
    }
    streamTo?.(samples, level);
  };

  const take = (frame: Float32Array, frameEpoch: number): void => {
    if (closed) return;
    if (streamTo) { streamFrame(frame); return; }
    if (frameEpoch !== epoch) return; // a frame from before the last listen or pause
    onFrame(frame);
  };
  if (editor) {
    editorOff.push(editor.onMicPcm((data) => {
      if (closed || typeof data !== 'string' || !data) return;
      let raw = '';
      try { raw = atob(data); } catch { return; }
      for (let i = 0; i + 1 < raw.length; i += 2) {
        let s = raw.charCodeAt(i) | (raw.charCodeAt(i + 1) << 8);
        if (s >= 32768) s -= 65536;
        edBuf[edFill++] = s < 0 ? s / 32768 : s / 32767;
        if (edFill === FRAME) {
          const full = edBuf;
          edBuf = new Float32Array(FRAME);
          edFill = 0;
          take(full, epoch);
        }
      }
    }));
    // (the editor's recorder ended by itself, or the mic button took the microphone)
    if (editor.onMicLiveEnd) editorOff.push(editor.onMicLiveEnd(() => { editorOn = false; lose('The microphone stopped. Connect it and try again.'); }));
  }
  if (activeNode && activeCtx && activeStream) {
    activeNode.port.onmessage = (e: MessageEvent<unknown>): void => {
      if (!isFrameMessage(e.data)) return;
      take(e.data.frame, e.data.epoch);
    };
    activeNode.onprocessorerror = (): void => lose('The microphone stopped. Connect it and try again.');
    for (const t of activeStream.getTracks()) {
      t.onended = (): void => lose('The microphone stopped. Connect it and try again.');
    }
    activeCtx.onstatechange = (): void => {
      if (activeCtx.state === 'closed') lose('The microphone stopped. Connect it and try again.');
    };
  }

  return {
    listen: () => listen(),
    pause,
    stream: (fn) => {
      if (closed || failed) return;
      if (fn) { pause(); wake(); meter = new VoiceLevel(); }
      streamTo = fn;
      streamPeak = 0;
      streamCount = 0;
      if (!fn) handlers.onLevel(0);
    },
    close: () => {
      if (closed) return;
      closed = true;
      streamTo = null;
      listening = false;
      gate = null;
      spoken = [];
      preRoll = [];
      release();
    },
  };
}

function isOurMessage(message: string): boolean {
  return (
    message.startsWith('Classgrid needs the microphone') ||
    message.startsWith('No microphone was found') ||
    message.startsWith('The microphone is in use')
  );
}
