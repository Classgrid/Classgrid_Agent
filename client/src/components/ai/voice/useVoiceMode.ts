import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { fetchWithRescue } from "@/lib/rescue";
import { getSocket } from "@/lib/socketClient";
import { closeReading, getReading, isVoiceReading, startReading, subscribeReading, voiceReadingId } from "../reading";
import type { Mic, MicTurn } from "./mic";
import { getSpeaksAnswers, getVoiceChoice, subscribeVoice, useVoiceChoice } from "./voiceChoice";
import { getSpokenLanguage, subscribeSpokenLanguage } from "./voicePrefs";
import { openLiveVoice, type LiveEvent, type LiveVoice, type LiveWork } from "./liveVoice";
import { createPcmPlayer, type PcmPlayer } from "./pcmPlayer";
import { BargeGate } from "./bargeGate";
import { unlockEditorSound } from "./editorSound";
import { AwayKeep, FINAL_END, FINAL_NO, lineKeeper, pacedOut, type BackHow } from "./lineKeeper";

/**
 * Voice to voice in the desktop app (owner, 2026-12-24), in two lanes of the one open chat:
 *
 *  - the talking lane (the live line, liveVoice.ts): the microphone streams to the server, which hears the words and
 *    the end of each turn (Amazon's Sonic) and answers out loud at once with a fast model. Its words and the person's
 *    show live in the voice area (VoiceControls.tsx), never in the chat. Talking over it stops the voice at once:
 *    while the voice plays, this app sends silence in place of the microphone (which hears the speakers) until the
 *    microphone is louder than that voice explains (bargeGate.ts). Then it pauses the voice; when the sound goes on
 *    with the voice silent it is the person: their words are sent from the first one, and the server says whether
 *    they were words (the voice is dropped) or only a sound (it plays on). When the sound ended with the voice (a
 *    short word, a knock, or the voice itself) the voice plays on and only that moment is sent: the server drops the
 *    voice for a word of the person's in it, never for the voice's own last words.
 *  - the work lane (the chat itself): when the talking model hands work over (`handoff`), it is sent into the open
 *    chat through the panel's normal send (or its queue while the chat is busy), so the model picked in the chat does
 *    it with this computer's files, terminal and approval cards. The line is told how it goes, and when it ends the
 *    talking model gives a short spoken summary. The chat's own answer is never read aloud on top: one voice at a time.
 *
 * A line that is away for a moment (the connection dropped, the server restarts, Amazon's hearing failed, another
 * talk of the person's has it, or it is not there yet when the talk begins) never turns the talk into turn by turn
 * (owner, 2026-12-26: read aloud is never shown in a talk): the talk waits for it, keeps what is said in that time
 * and sends it to the new line first (lineKeeper.ts), and the new line goes on from what the old one knew (the
 * talk's own id, voice-live.service.js). Only when the server itself says the line cannot be had at all (a language
 * Sonic does not hear, the day's voice minutes used up, signed out) does voice mode go on turn by turn: one turn as
 * a WAV -> /api/voice/transcribe -> the panel's own send -> the answer spoken in the talk's own voice (reading.ts
 * voiceReadingId: the same engine, never drawn as the read-aloud player) -> listen again.
 *
 * `step` numbers what voice mode is doing now: anything that finishes late looks at it first.
 */

export type VoicePhase = "off" | "starting" | "listening" | "hearing" | "thinking" | "speaking";
export type VoiceWay = "live" | "turns" | null;

export type VoiceOptions = {
  /** The chat's own answer is running (whoever asked). */
  generating: boolean;
  /** An approval card in the chat waits for the person. */
  waiting: boolean;
  /** The chat's current step, in a few words ("" when none). */
  workStep: string;
  /** The chat's newest real answer, and whether a usage-limit card came after it. */
  answer: { id: string; content: string; quota: boolean } | null;
  /** Changes when another chat is opened: voice mode ends. */
  chat: number;
  /** The open chat's id (null: a new chat with no id yet). Another id: voice mode ends. */
  chatId: string | null;
  /** The chat's newest message id: a spoken line is shown after it (null: before every message). */
  lastId: string | null;
  /**
   * How many of the chat's messages come before a line said now. Kept with the line, for when that message's id is
   * gone (the chat was loaded again and its messages carry their saved ids): voiceLinePlace.ts.
   */
  lastCount: number;
  /** The model picked in the chat (the server decides from it who speaks: voice-desktop.service.js speakerFor). */
  model: string;
  /** The chat takes no messages (it has ended). */
  blocked: boolean;
  /** Turn by turn: the words go out as the person's message. */
  send: (text: string) => void;
  /**
   * The live line handed work over, into the open chat: "now" (nothing runs: sent), "queue" (a new task while the
   * chat works: it waits in the chat's queue until that has finished) or "join" (a change to the running task itself).
   */
  handOff: (text: string, how: "now" | "queue" | "join") => void;
  /** Stops the chat's running answer (its Stop button). */
  stop: () => void;
  /** An answer's markdown as plain words. */
  plain: (markdown: string) => string;
};

/** The microphone's level changes many times a second: only the orb follows it, the chat is not drawn again for it. */
export type LevelStore = { get: () => number; subscribe: (fn: () => void) => () => void; set: (level: number) => void };
const makeLevel = (): LevelStore => {
  let level = 0;
  const fns = new Set<() => void>();
  return {
    get: () => level,
    set: (next) => { if (next !== level) { level = next; fns.forEach((fn) => fn()); } },
    subscribe: (fn) => { fns.add(fn); return () => { fns.delete(fn); }; },
  };
};

/** A spoken line, shown in the chat's flow where it was said (never saved in the chat: it is the voice's own). */
export type VoiceLine = { id: string; who: "you" | "classgrid"; text: string; live: boolean; after: string | null; count: number; at: number };

export type VoiceMode = {
  /** What was said in this talk, both sides, in order. */
  lines: VoiceLine[];
  on: boolean;
  phase: VoicePhase;
  /** live or turn by turn (null while off or starting). */
  way: VoiceWay;
  muted: boolean;
  notice: string;
  level: LevelStore;
  voice: string;
  /** The person's words, live while they speak, then what was heard. */
  heard: string;
  /** What Classgrid says, shown as it is heard (as it is written when the voice is off). */
  said: string;
  start: () => void;
  end: () => void;
  /** The orb: cuts the voice short and listens; while listening, turns the microphone off and on. */
  tap: () => void;
  toggleMute: () => void;
  /** The panel stopped the chat's answer. */
  answerStopped: () => void;
  /**
   * The person sent a message from the chat box during a live talk (typed words, files, an @app, a / command): the
   * talking model is told what was sent, and says so when its answer has finished. `what`: it in a few words.
   */
  typed: (what: string) => void;
};

const TRANSCRIBE_MS = 30_000;
const NOT_SENT_MS = 5_000;
const PIECE_SAMPLES = 1600; // 100 ms at 16 kHz
const FRAME_S = 0.02;
const KEPT_FRAMES = 20; // the microphone's last 0.4 s while the voice plays: the person's first word is in it (the gate takes a quarter second to know)
const KEPT_CHECKING = 60; // ... and all of the moment in which a pause is being checked
const TAIL_S = 0.1; // a stopped voice is still heard this long (the room, the microphone's own delay), and the sound card's delay more
const HOLD_LOST_MS = 10_000; // the server never said what a pause was for (it does within 8 s): the voice plays on
const SILENCE = new Int16Array(320); // one 20 ms frame of nothing
const DEV = import.meta.env.DEV;

const apiBase = () => import.meta.env.VITE_API_URL || "https://api.classgrid.in";
const authHeader = (): Record<string, string> => {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/** A refusal that speaking again will not change (the day's minutes are used up): the microphone goes off. */
class VoiceLimit extends Error {}

/** One spoken turn's words; "" when there were none (a cough, a door, "[music]"). */
async function wordsOf(turn: MicTurn, abort: AbortController): Promise<string> {
  let late = false;
  const timer = window.setTimeout(() => { late = true; abort.abort(); }, TRANSCRIBE_MS);
  try {
    const form = new FormData();
    form.append("audio", new window.File([turn.wav], "voice.wav", { type: "audio/wav" }));
    // ("Language you speak": the server passes it on only when it is one it knows; see voice.routes.js)
    const language = getSpokenLanguage();
    if (language) form.append("language", language);
    const res = await fetchWithRescue(`${apiBase()}/api/voice/transcribe`, { method: "POST", body: form, credentials: "include", headers: authHeader(), signal: abort.signal });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 429 && body?.code === "voice_input_cap_reached") throw new VoiceLimit(String(body.error || "Today's voice minutes are used up."));
      if (res.status === 401) throw new VoiceLimit("You're signed out on this device. Sign in again to talk.");
      throw new Error("Your words could not be heard just now. Say it again.");
    }
    const text = String(body?.text || "").replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    return /[\p{L}\p{N}]/u.test(text) ? text : "";
  } catch (e) {
    if (late) throw new Error("That took too long. Say it again.");
    if (e instanceof TypeError) throw new Error("No connection. Check your internet and say it again.");
    throw e;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Something is being read aloud right now (not paused, not heard to its end). */
const readingNow = () => {
  const r = getReading();
  return !!r && (r.phase === "loading" || r.phase === "playing");
};

const workOf = (o: VoiceOptions): LiveWork => (o.waiting ? { state: "waiting" } : o.generating ? { state: "running", ...(o.workStep ? { step: o.workStep } : {}) } : { state: "idle" });

export function useVoiceMode(options: VoiceOptions): VoiceMode {
  const opts = useRef(options);
  opts.current = options;

  const [phase, setPhase] = useState<VoicePhase>("off");
  const phaseRef = useRef<VoicePhase>("off");
  const [way, setWay] = useState<VoiceWay>(null);
  const wayRef = useRef<VoiceWay>(null);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const [notice, setNotice] = useState("");
  const [heard, setHeard] = useState("");
  const [said, setSaid] = useState("");
  const [lines, setLines] = useState<VoiceLine[]>([]);
  const youLine = useRef<string | null>(null);
  const sayLine = useRef<{ id: string; turn: number } | null>(null);
  const lineSeq = useRef(0);
  const putLine = useCallback((id: string | null, who: VoiceLine["who"], text: string, live: boolean): string => {
    const mine = id ?? `voice-${Date.now().toString(36)}-${++lineSeq.current}`;
    setLines((all) => {
      const at = id ? all.findIndex((l) => l.id === id) : -1;
      if (at >= 0) { const next = all.slice(); next[at] = { ...all[at]!, text, live }; return next; }
      return [...all.slice(-299), { id: mine, who, text, live, after: opts.current.lastId, count: opts.current.lastCount, at: Date.now() }];
    });
    return mine;
  }, []);
  /** The person's words: live while they speak (final: what was heard). */
  const youAt = useRef(0);
  const youSaid = useCallback((text: string, final: boolean) => {
    if (!text.trim()) return;
    // Words shown live that the server then dropped (the answer's own voice heard back, a sound with no words, a turn
    // stopped before it began) never get their final text, so their bubble stayed open and the next thing said was
    // written into that old bubble. A live bubble not heard from for a while is taken away; new words get a new one.
    const stale = youLine.current;
    if (stale && !final && Date.now() - youAt.current > 5000) {
      youLine.current = null;
      setLines((all) => all.filter((l) => l.id !== stale));
    }
    youAt.current = Date.now();
    const id = putLine(youLine.current, "you", text, !final);
    youLine.current = final ? null : id;
  }, [putLine]);
  const dropYou = useCallback(() => {
    const id = youLine.current;
    youLine.current = null;
    if (id) setLines((all) => all.filter((l) => l.id !== id));
  }, []);
  const clearLines = useCallback(() => { youLine.current = null; sayLine.current = null; setLines([]); }, []);
  // (the saved voice is read on the website too, for Read aloud; never in Classgrid Code, which reads nothing aloud)
  const { voice } = useVoiceChoice(import.meta.env.VITE_EDITOR !== "1");
  const level = useRef<LevelStore | null>(null);
  if (!level.current) level.current = makeLevel();
  const levels = level.current;

  const mic = useRef<Mic | null>(null);
  const step = useRef(0);
  const words = useRef<AbortController | null>(null);
  // Turn by turn
  const ownReading = useRef(false);
  const begun = useRef(false);
  const skip = useRef(false);
  const lastRead = useRef<string | null>(null);
  // The live line
  const live = useRef<LiveVoice | null>(null);
  const player = useRef<PcmPlayer | null>(null);
  const turnNow = useRef(0); // the newest turn whose events are taken
  const dropBefore = useRef(0); // turns up to this one were cut: their late events are ignored
  const turnText = useRef(""); // all the words of the turn being said
  const shownText = useRef(""); // the part of it that has been heard
  const turnEnded = useRef(true);
  const seen = useRef(new Set<string>()); // hand-off and stop ids acted on
  const handed = useRef({ active: false, queued: 0, stopped: false });
  // (a message the person sent from the chat box during the live talk, until its answer's end is told)
  // (began: its answer has started; one whose answer never starts, a send that failed, is dropped)
  const typedMsg = useRef<{ what: string; at: number; stopped: boolean; began: boolean } | null>(null);
  const workNow = useCallback((): LiveWork => {
    const work = workOf(opts.current);
    const t = typedMsg.current;
    return t && !handed.current.active && work.state !== "idle" ? { ...work, request: t.what } : work;
  }, []);
  const timing = useRef<{ heard: number; text: number; sound: number }>({ heard: 0, text: 0, sound: 0 });
  const pcm = useRef<Int16Array>(new Int16Array(PIECE_SAMPLES));
  const pcmFill = useRef(0);
  // The answer's own voice is kept out of what the microphone sends (bargeGate.ts)
  const gate = useRef<BargeGate | null>(null);
  const kept = useRef<{ pcm: Int16Array; level: number }[]>([]); // the microphone's last moment while the voice plays: heard here, not sent
  const checking = useRef(false); // this app paused the voice: was it the person, or the voice itself? (the gate says)
  const checkFar = useRef(0);
  const airLeft = useRef(0); // frames in which a voice that has just ended is still heard
  const holding = useRef(false); // ... it was the person, and the server was told: it says whether there were words
  const holdTimer = useRef(0);
  // The live line is away for a moment: the talk waits for it (lineKeeper.ts), never turn by turn
  const away = useRef(false);
  const awayHow = useRef<BackHow | undefined>(undefined); // (how it is asked for: politely when a newer talk took it)
  const awayKeep = useRef(new AwayKeep()); // what is said in that time: it goes to the new line first
  const drain = useRef<ReturnType<typeof pacedOut> | null>(null); // ... ahead of the microphone, at the pace the server takes
  const talkId = useRef(""); // this talk's own id, the same for every line of it
  const talkNo = useRef(0); // (counts the talks: what finishes late for a talk that is over looks at it)
  const closedWhy = useRef(new WeakMap<LiveVoice, string>()); // a line that ended before the talk took it
  // (work of the chat that ended in that time: the new line is told)
  const awayNotes = useRef<{ kind: "done" | "failed" | "stopped" | "approval"; text?: string; typed?: boolean }[]>([]);
  // The talk's first asking for a line is on its way (start): nothing else asks meanwhile. Two askings for one talk
  // open two lines one after the other, the second ends the first on the server, and the talk was left holding the
  // dead one with nobody asking.
  const firstAsk = useRef(false);
  const typedOwed = useRef(false); // (a message sent from the chat box in that time: the new line is told of it first)

  const go = useCallback((next: VoicePhase) => { phaseRef.current = next; setPhase(next); }, []);
  const setWayBoth = useCallback((next: VoiceWay) => { wayRef.current = next; setWay(next); }, []);
  const setMute = useCallback((on: boolean) => { mutedRef.current = on; setMuted(on); }, []);

  /** Silence voice mode's own voice (the answer read aloud, or the live line's). */
  const hush = useCallback(() => {
    ownReading.current = false;
    closeReading();
    // (a pause of this app's own ends with the voice, and the microphone kept under that voice is never sent)
    checking.current = false;
    holding.current = false;
    kept.current = [];
    airLeft.current = 0;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = 0;
    player.current?.stop();
  }, []);

  // ── Turn by turn ──
  const listen = useCallback(() => {
    if (phaseRef.current === "off") return;
    const my = ++step.current;
    if (wayRef.current === "live") { go(player.current?.playing ? "speaking" : "listening"); return; }
    if (opts.current.generating) { begun.current = true; go("thinking"); return; }
    if (readingNow()) { go("speaking"); return; }
    go("listening");
    if (mutedRef.current) return;
    // (a moment for the speakers to fall silent, so the end of the voice is not taken for the person)
    window.setTimeout(() => { if (step.current === my && phaseRef.current === "listening" && !mutedRef.current && wayRef.current === "turns") mic.current?.listen(); }, 250);
  }, [go]);

  const readAnswer = useCallback(async () => {
    begun.current = false;
    const stopped = skip.current;
    skip.current = false;
    const answer = opts.current.answer;
    if (stopped || !answer || answer.id === lastRead.current) { listen(); return; }
    lastRead.current = answer.id;
    // (a usage-limit card after a real answer: the answer is still read, then the microphone goes off)
    const quota = () => { if (answer.quota) { setNotice("Your AI usage is used up for now. The chat shows when it refills."); setMute(true); } };
    const text = getSpeaksAnswers() ? opts.current.plain(answer.content.replace(/```[\s\S]*?(```|$)/g, " ")).trim() : "";
    if (!/[\p{L}\p{N}]/u.test(text)) { quota(); listen(); return; }
    const my = ++step.current;
    go("speaking");
    ownReading.current = true;
    const result = await startReading(text, voiceReadingId(answer.id));
    if (step.current !== my) return;
    ownReading.current = false;
    // (heard to its end: nothing of it stays behind; a reading the person started meanwhile is theirs and stays)
    if (isVoiceReading(getReading()?.messageId)) closeReading();
    if (!result.ok && !result.stopped) setNotice(result.message);
    quota();
    listen();
  }, [go, listen, setMute]);

  const heardTurn = useCallback(async (turn: MicTurn) => {
    if (phaseRef.current !== "listening" || mutedRef.current || wayRef.current !== "turns") return;
    const my = ++step.current;
    levels.set(0);
    go("hearing");
    setHeard("");
    const abort = new AbortController();
    words.current = abort;
    let text: string;
    try {
      text = await wordsOf(turn, abort);
    } catch (e) {
      if (step.current !== my) return;
      setNotice(e instanceof Error ? e.message : "Your words could not be heard just now. Say it again.");
      if (e instanceof VoiceLimit) setMute(true);
      listen();
      return;
    }
    // (switched off while the words were being heard: dropped, never sent)
    if (step.current !== my || mutedRef.current) return;
    if (!text) { listen(); return; }
    setNotice("");
    setHeard(text);
    begun.current = false;
    skip.current = false;
    go("thinking");
    opts.current.send(text);
    window.setTimeout(() => {
      if (step.current !== my || phaseRef.current !== "thinking" || begun.current) return;
      setNotice("That did not reach the chat. Say it again.");
      listen();
    }, NOT_SENT_MS);
  }, [go, levels, listen, setMute]);

  // ── The live line ──
  /** Sound for the line: behind what was kept while the line was away, as long as that is still going out. */
  const out = useCallback((pcm: Int16Array, sure?: boolean) => {
    const d = drain.current;
    if (d?.active) d.add(pcm);
    else live.current?.audio(pcm, sure);
  }, []);
  const pack = useCallback((frame: Int16Array) => {
    if (!live.current?.open) return;
    let at = 0;
    while (at < frame.length) {
      const take = Math.min(frame.length - at, PIECE_SAMPLES - pcmFill.current);
      pcm.current.set(frame.subarray(at, at + take), pcmFill.current);
      pcmFill.current += take;
      at += take;
      if (pcmFill.current === PIECE_SAMPLES) { out(pcm.current.slice()); pcmFill.current = 0; }
    }
  }, [out]);

  /** This app's pause of the voice is over: it was told what it was, or the voice was stopped. */
  const endHold = useCallback(() => {
    checking.current = false;
    holding.current = false;
    kept.current = [];
    // (the person is being heard, or the voice was stopped for them: the microphone goes out from now on)
    airLeft.current = 0;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = 0;
  }, []);

  /** The kept microphone (from frame `from` on) goes out whole, in the order it was heard. */
  const sendKept = useCallback((from = 0) => {
    const frames = kept.current.slice(from);
    kept.current = [];
    let length = 0;
    for (const k of frames) length += k.pcm.length;
    if (!length) return;
    const all = new Int16Array(length);
    let at = 0;
    for (const k of frames) { all.set(k.pcm, at); at += k.pcm.length; }
    // (silence that was still waiting to go out would land after these words, in the middle of what is said)
    pcmFill.current = 0;
    out(all, true);
  }, [out]);

  /** One 20 ms frame of the microphone, with how loud it is. */
  const sendPiece = useCallback((frame: Int16Array, level: number) => {
    const line = live.current;
    const voice = player.current;
    const g = gate.current;
    if (mutedRef.current || !line?.open) {
      // (the microphone is off: a pause that was being checked was for nothing of the person's, the voice plays on)
      if (checking.current) { endHold(); voice?.resume(); }
      pcmFill.current = 0;
      kept.current = [];
      // (the line is away: what the person says now is kept for it)
      if (away.current && !mutedRef.current) awayKeep.current.add(frame, level);
      return;
    }
    // The voice is paused for the person and the server knows: the microphone goes out as it is
    if (holding.current) { g?.heard(level); pack(frame); return; }
    if (checking.current && voice && g) {
      // The voice was paused a moment ago. Sound that goes on now, with the voice silent, is the person
      kept.current.push({ pcm: frame, level });
      if (kept.current.length > KEPT_CHECKING) kept.current.shift();
      const person = g.heard(level);
      if (person === null) { pack(SILENCE); return; }
      checking.current = false;
      if (!person) {
        // It ended with the voice: a short word of theirs, a knock, or the voice itself. The voice plays on, and the
        // server hears that one moment: a word of the person's in it drops the voice ("interrupt")
        voice.resume();
        airLeft.current = 0;
        line.short(shownText.current, g.numbers());
        if (DEV) console.info("[voice] a short sound under the voice: it plays on, the server hears that moment");
        sendKept();
        return;
      }
      // Their words go out from the first one. The server says "interrupt" (words: the voice is dropped) or "resume"
      // (only a sound: it plays on)
      holding.current = true;
      line.hold({ mic: Math.round(level), far: Math.round(checkFar.current), ...g.numbers() });
      window.clearTimeout(holdTimer.current);
      holdTimer.current = window.setTimeout(() => { if (holding.current) { endHold(); player.current?.resume(); } }, HOLD_LOST_MS);
      if (DEV) console.info(`[voice] the person spoke over the voice (microphone ${Math.round(level)}, voice ${Math.round(checkFar.current)})`);
      sendKept();
      return;
    }
    // Classgrid's voice is in the air while it plays, and a moment longer: the sound card's delay and the room
    const tail = voice && g ? g.tail(Math.ceil((voice.latency + TAIL_S) / FRAME_S)) : 0;
    const sounding = !!voice && !!g && voice.audible;
    if (sounding) airLeft.current = tail;
    else if (airLeft.current > 0) airLeft.current -= 1;
    if (!voice || !g || !(sounding || airLeft.current > 0)) {
      // None of it is in the air: the microphone goes out as it is. A word that was just beginning under the voice's
      // last moment (when silence went out in its place) goes out from its start.
      if (g && g.rising > 0 && kept.current.length) sendKept(Math.max(0, kept.current.length - g.rising));
      kept.current = [];
      g?.quiet(level);
      pack(frame);
      return;
    }
    // The microphone hears that voice: silence goes out in its place, so the server never takes it for the person.
    // What the microphone really heard is kept a moment.
    kept.current.push({ pcm: frame, level });
    if (kept.current.length > KEPT_FRAMES) kept.current.shift();
    pack(SILENCE);
    const far = voice.farLevel();
    if (!g.feed(level, far)) return;
    // Louder than the voice explains: it may be the person. The voice is paused at once; the next frames say
    checking.current = true;
    checkFar.current = far;
    voice.hold();
    g.paused(sounding ? tail : airLeft.current);
  }, [endHold, pack, sendKept]);

  const comeBackRef = useRef<(how?: BackHow) => void>(() => undefined);
  const lastNo = useRef(""); // why the line was last not opened (liveVoice.ts onNo)

  const putSaid = useCallback((text: string) => {
    shownText.current = text;
    setSaid(text);
    if (!text.trim()) return;
    const turn = turnNow.current;
    const id = putLine(sayLine.current?.turn === turn ? sayLine.current.id : null, "classgrid", text, false);
    sayLine.current = { id, turn };
  }, [putLine]);
  // A sentence is written word by word while its sound plays (owner, 2026-12-25: a whole sentence appearing at once
  // did not look like typing). `full`: the text once the sentence is all written.
  const typing = useRef<{ timer: number; full: string } | null>(null);
  const stopTyping = useCallback((finish: boolean) => {
    const t = typing.current;
    if (!t) return;
    window.clearInterval(t.timer);
    typing.current = null;
    if (finish) putSaid(t.full);
  }, [putSaid]);
  const showSaid = useCallback((text: string) => {
    stopTyping(false);
    putSaid(text);
  }, [putSaid, stopTyping]);
  /** `seconds`: how long the sentence's sound is (0 when not known: an ordinary speaking pace). */
  const typeSaid = useCallback((sentence: string, turn: number, seconds: number) => {
    stopTyping(true); // (the sentence before it, if its last words were still to come)
    if (shownText.current.includes(sentence)) return;
    const base = shownText.current ? `${shownText.current} ` : "";
    const parts = sentence.split(/\s+/).filter(Boolean);
    if (parts.length < 2) { putSaid(`${base}${sentence}`); return; }
    const each = Math.min(450, Math.max(70, ((seconds > 0 ? seconds * 0.9 : parts.length * 0.33) * 1000) / parts.length));
    let shown = 1;
    putSaid(`${base}${parts[0]}`);
    const timer = window.setInterval(() => {
      if (turn < turnNow.current || turn <= dropBefore.current || phaseRef.current === "off") { stopTyping(false); return; }
      // (the voice is paused: the words wait with it)
      const p = player.current;
      if (p && p.playing && !p.audible) return;
      shown += 1;
      if (shown >= parts.length) { stopTyping(true); return; }
      putSaid(`${base}${parts.slice(0, shown).join(" ")}`);
    }, each);
    typing.current = { timer, full: `${base}${sentence}` };
  }, [putSaid, stopTyping]);

  /** The server's own no (FINAL_NO, FINAL_END): this talk has no live line, and goes on turn by turn. */
  const noLine = useCallback(() => {
    away.current = false;
    drain.current?.stop();
    drain.current = null;
    awayKeep.current.clear();
    awayNotes.current = [];
    if (phaseRef.current === "off") return;
    setWayBoth("turns");
    mic.current?.stream(null);
    listen();
  }, [listen, setWayBoth]);

  /** The talk has no line at this moment and waits for it: the microphone goes on, kept for the line. */
  const waitForLine = useCallback((opened: Mic, how?: BackHow) => {
    away.current = true;
    awayHow.current = how;
    awayKeep.current.clear();
    setWayBoth("live");
    opened.stream(sendPiece);
    go("listening");
  }, [go, sendPiece, setWayBoth]);

  /**
   * The live line is gone: the connection dropped, the server restarted, Amazon's hearing failed, another talk of the
   * person's took it. The talk stays voice to voice and waits for its line, which is asked for again at once
   * (owner, 2026-12-26: "at not a single case it should happen now again", "showing aloud is banned"). Before, the
   * talk went on turn by turn here, and what was said until the line was back was read by the read-aloud player.
   */
  const lineGone = useCallback((why: string) => {
    live.current = null;
    // (what was kept for it and had not gone out yet is the person's: it waits for the next line)
    const unsent = drain.current?.stop() ?? [];
    drain.current = null;
    endHold();
    player.current?.stop();
    if (phaseRef.current === "off") return;
    // (what was being said shows as far as it was heard; nothing more of that turn comes)
    stopTyping(true);
    dropBefore.current = turnNow.current;
    turnEnded.current = true;
    turnText.current = "";
    if (FINAL_END.has(why)) {
      if (DEV) console.info("[voice] turn by turn:", why);
      noLine();
      return;
    }
    if (DEV) console.info("[voice] the live line is away:", why);
    const opened = mic.current;
    if (!opened) return;
    // (a newer talk of the person's took it: asked for politely and slowly, it is given back once a line is free)
    const how = why === "replaced" ? { slow: true, back: true } : undefined;
    waitForLine(opened, how);
    if (!mutedRef.current) awayKeep.current.putBack(unsent);
    comeBackRef.current(how);
  }, [endHold, noLine, stopTyping, waitForLine]);

  const onLive = useCallback((e: LiveEvent) => {
    if (phaseRef.current === "off") return;
    const turn = "turn" in e && typeof e.turn === "number" ? e.turn : 0;
    if (turn && turn <= dropBefore.current) return; // (a turn that was talked over: nothing more of it)
    switch (e.type) {
      case "partial":
        if (mutedRef.current) return;
        setHeard(e.text);
        youSaid(e.text, false);
        if (phaseRef.current === "listening") go("hearing");
        return;
      case "hold": player.current?.hold(); return;
      case "resume":
        // (a pause of this app's own that is still being checked is the gate's to end, not the server's)
        if (checking.current) return;
        // (there were no words in what this app paused for: the voice plays on, and is not paused again for a moment)
        if (holding.current) { endHold(); gate.current?.settle(); }
        player.current?.resume();
        return;
      case "interrupt":
        // (the person said something: only the voice stops; the chat's work goes on. The microphone is still open and
        //  streaming, so voice mode goes back to listening at once, or the orb would stay on "Speaking" for ever)
        dropBefore.current = turnNow.current;
        endHold();
        // (the person's words were in what was sent: none of it was the voice itself)
        gate.current?.person();
        player.current?.stop();
        stopTyping(false);
        turnText.current = "";
        shownText.current = "";
        sayLine.current = null;
        if (phaseRef.current === "speaking" || phaseRef.current === "thinking") listen();
        return;
      case "heard":
        if (turn > turnNow.current) { turnNow.current = turn; turnText.current = ""; showSaid(""); turnEnded.current = false; }
        setHeard(e.text);
        youSaid(e.text, true);
        timing.current = { heard: performance.now(), text: 0, sound: 0 };
        go("thinking");
        return;
      case "text":
        if (turn > turnNow.current) { turnNow.current = turn; turnText.current = ""; showSaid(""); turnEnded.current = false; }
        if (DEV && !timing.current.text && timing.current.heard) timing.current.text = performance.now();
        turnText.current += e.delta;
        // (no voice: the words show as they come)
        if (!getSpeaksAnswers()) showSaid(turnText.current);
        return;
      case "audio": {
        // (sound of a turn whose words have not come yet: it is still that turn, so a stop drops the rest of it)
        if (turn > turnNow.current) { turnNow.current = turn; turnText.current = ""; showSaid(""); turnEnded.current = false; }
        if (!getSpeaksAnswers()) return;
        const sentence = typeof (e as { text?: unknown }).text === "string" ? String((e as { text?: string }).text) : "";
        const reveal = (seconds = 0) => {
          if (turn < turnNow.current || turn <= dropBefore.current) return;
          // (a compressed sentence is one file, so its length is the sentence's; a raw piece is only its first part)
          if (sentence) typeSaid(sentence, turn, e.encoding === "mp3" ? seconds : 0);
        };
        if (e.failed || !e.data) { reveal(); return; }
        player.current?.push(e.data, e.sampleRate || 24000, (e.part ?? 0) === 0 ? reveal : undefined, e.encoding);
        return;
      }
      case "handoff": {
        if (!e.id || seen.current.has(e.id)) return;
        seen.current.add(e.id);
        // (only for the chat this talk is in)
        if ((e.chat || "") !== (opts.current.chatId || "")) return;
        const text = String(e.request || "").trim();
        if (!text) return;
        // (one task at a time: a new task while the chat works waits for it; only a change to it joins it)
        const how = e.joins && opts.current.generating ? "join" : e.queued || opts.current.generating ? "queue" : "now";
        if (how === "queue") handed.current.queued += 1; else if (how === "now") handed.current.active = true;
        opts.current.handOff(text, how);
        return;
      }
      case "stop_work":
        if (!e.id || seen.current.has(e.id)) return;
        seen.current.add(e.id);
        if ((e.chat || "") !== (opts.current.chatId || "")) return;
        // (the panel's stop tells answerStopped, which marks the answer that is really running)
        opts.current.stop();
        return;
      case "notice":
        if (e.message) setNotice(e.message);
        return;
      case "error":
        if (e.code === "voice_input_cap_reached") setMute(true);
        if (e.message || e.error) setNotice(String(e.message || e.error));
        if (!player.current?.playing) go("listening");
        return;
      case "end":
        if (turn === turnNow.current) {
          turnEnded.current = true;
          if (!player.current?.playing) { if (turnText.current) showSaid(turnText.current); go("listening"); }
        }
        return;
      default:
    }
  }, [endHold, go, listen, setMute, showSaid, stopTyping, typeSaid, youSaid]);

  // One asking for a line at a time: a second "voice:start" on this connection ends the first one's talk on the
  // server, and closing either line here would then end the other's talk too.
  const asking = useRef<Promise<unknown> | null>(null);
  const openLine = useCallback(async (my: number, back = false) => {
    while (asking.current) await asking.current.catch(() => undefined);
    let got: LiveVoice | null = null;
    let early = ""; // (it ended in the instant it was opened)
    const mine = openLiveVoice(
      { sessionId: opts.current.chatId, model: opts.current.model, voice: getVoiceChoice(), language: getSpokenLanguage(), speak: getSpeaksAnswers(), muted: mutedRef.current, work: workOf(opts.current) },
      (e) => { if (step.current >= my) onLive(e); },
      (reason) => { if (got && live.current === got) lineGone(reason); else if (got) closedWhy.current.set(got, reason); else early = reason; },
      (reason) => { lastNo.current = reason; },
      back,
      talkId.current,
    );
    asking.current = mine;
    try { got = await mine; } finally { if (asking.current === mine) asking.current = null; }
    if (got && early) closedWhy.current.set(got, early);
    return got;
  }, [lineGone, onLive]);

  /** The talk goes on over this live line: its voice is played here and the microphone is sent to it. */
  const goLive = useCallback((line: LiveVoice, opened: Mic) => {
    live.current = line;
    // (a talk that was turn by turn until now, after a language change: its own voice ends here)
    if (ownReading.current) { ownReading.current = false; if (isVoiceReading(getReading()?.messageId)) closeReading(); }
    if (!player.current) {
      player.current = createPcmPlayer(
        (on) => {
          if (phaseRef.current === "off") return;
          if (on) go("speaking");
          else {
            // (the voice is over: the rest of the words show, and the next words are listened for)
            if (turnEnded.current && turnText.current) showSaid(turnText.current);
            if (phaseRef.current === "speaking") go(turnEnded.current ? "listening" : "thinking");
            // (for the server's log: how the microphone stood against this voice)
            if (gate.current) live.current?.gate(gate.current.numbers());
          }
        },
        () => {
          if (!DEV || !timing.current.heard || timing.current.sound) return;
          timing.current.sound = performance.now();
          const t = timing.current;
          console.info(`[voice] words heard -> first text ${t.text ? Math.round(t.text - t.heard) : "-"} ms, -> first sound ${Math.round(t.sound - t.heard)} ms`);
        },
      );
    }
    setWayBoth("live");
    // (the microphone stays open while Classgrid speaks, with echo cancellation: talking over it works)
    opened.stream(sendPiece);
    go("listening");
  }, [go, sendPiece, setWayBoth, showSaid]);

  /** The line is had again (or for the first time, for a talk that began without it): the talk goes on over it. */
  const backLive = useCallback((line: LiveVoice) => {
    const opened = mic.current;
    if (!opened) { line.close(); return; }
    if (!line.open) {
      // (it ended before the talk could take it: the server's own end is final, anything else is asked for again)
      if (FINAL_END.has(closedWhy.current.get(line) || "")) noLineRef.current();
      else comeBackRef.current(awayHow.current);
      return;
    }
    step.current += 1;
    // (a new line counts its turns from the start)
    turnNow.current = 0;
    dropBefore.current = 0;
    turnEnded.current = true;
    turnText.current = "";
    away.current = false;
    if (DEV) console.info("[voice] the live line is back");
    goLive(line, opened);
    // The line was asked for with what stood at that moment, and the asking may have waited seconds for the
    // connection: the microphone switched off meanwhile, the chat's work ended, another model or language was
    // picked. It is told how things stand now.
    line.set({ sessionId: opts.current.chatId, model: opts.current.model, voice: getVoiceChoice(), language: getSpokenLanguage(), speak: getSpeaksAnswers(), muted: mutedRef.current, work: workNow() });
    // What was said while it was away goes first, so it is answered voice to voice; then what the chat's work did
    // in that time is told (after the person's own words, never over them)
    pcmFill.current = 0;
    const pieces = mutedRef.current ? [] : awayKeep.current.take();
    awayKeep.current.clear();
    if (typedOwed.current) { typedOwed.current = false; line.typed(); }
    const tellNow = () => {
      if (live.current !== line || !line.open) return;
      for (const told of awayNotes.current.splice(0)) line.note(told.kind, told.text, told.typed);
    };
    if (!pieces.length) { tellNow(); return; }
    const d = pacedOut((pcm) => { if (live.current === line) line.audio(pcm, true); });
    drain.current = d;
    d.start(pieces, tellNow);
  }, [goLive, workNow]);

  // The line is asked for again for as long as the talk goes on and has none (lineKeeper.ts): at once, then every
  // second, then every few seconds, whatever the chat is doing meanwhile. Owner, 2026-12-25 and 26: the server
  // restarted in the middle of a talk and the rest of the talk was the read-aloud player; a talk begun while the
  // server was restarting never had the line; "not a single case". It stops only at the server's own no (FINAL_NO).
  const keeper = useRef<ReturnType<typeof lineKeeper<LiveVoice>> | null>(null);
  const backLiveRef = useRef(backLive);
  backLiveRef.current = backLive;
  const openLineRef = useRef(openLine);
  openLineRef.current = openLine;
  const noLineRef = useRef(noLine);
  noLineRef.current = noLine;
  const waitForLineRef = useRef(waitForLine);
  waitForLineRef.current = waitForLine;
  const comeBack = useCallback((how?: BackHow) => {
    if (!keeper.current) {
      keeper.current = lineKeeper<LiveVoice>({
        open: async (back) => {
          lastNo.current = "";
          const talk = talkNo.current;
          const line = await openLineRef.current(step.current, back).catch(() => null);
          // (the talk it was asked for ended meanwhile, and another may have begun: this line carries the old
          // talk's id and is not the new talk's)
          if (line && talkNo.current !== talk) { line.close(); return { line: null, no: "unreachable" }; }
          return { line, no: lastNo.current || "unreachable" };
        },
        waiting: () => phaseRef.current !== "off" && away.current && !firstAsk.current,
        got: (line) => backLiveRef.current(line),
        drop: (line) => line.close(),
        final: () => noLineRef.current(),
      });
    }
    keeper.current.ask(how);
  }, []);
  comeBackRef.current = comeBack;

  /** The chat's work has news for the talking model; while the line is away the newest is kept for it. */
  const tell = useCallback((kind: "done" | "failed" | "stopped" | "approval", text?: string, typed?: boolean) => {
    const line = live.current;
    if (line?.open) line.note(kind, text, typed);
    else if (away.current) awayNotes.current = [...awayNotes.current, { kind, text, typed }].slice(-4);
  }, []);

  const end = useCallback(() => {
    if (phaseRef.current === "off") return;
    keeper.current?.stop();
    talkNo.current += 1;
    away.current = false;
    drain.current?.stop();
    drain.current = null;
    awayKeep.current.clear();
    awayNotes.current = [];
    typedOwed.current = false;
    firstAsk.current = false;
    step.current += 1;
    go("off");
    setWayBoth(null);
    words.current?.abort();
    words.current = null;
    hush();
    endHold();
    kept.current = [];
    gate.current = null;
    live.current?.close();
    live.current = null;
    player.current?.close();
    player.current = null;
    mic.current?.close();
    mic.current = null;
    levels.set(0);
    begun.current = false;
    skip.current = false;
    handed.current = { active: false, queued: 0, stopped: false };
    typedMsg.current = null;
    setMute(false);
    setNotice("");
    setHeard("");
    stopTyping(false);
    shownText.current = "";
    setSaid("");
    // (the spoken lines stay in the chat's flow until another chat is opened)
    youLine.current = null;
    sayLine.current = null;
  }, [endHold, go, hush, levels, setMute, setWayBoth, stopTyping]);

  const start = useCallback(async () => {
    if (phaseRef.current !== "off") return;
    // (inside an editor: sound is started here, in the click, or the editor refuses it later)
    unlockEditorSound();
    const my = ++step.current;
    const talk = ++talkNo.current;
    talkId.current = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `talk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    lastNo.current = "";
    hush();
    setNotice("");
    setMute(false);
    setHeard("");
    showSaid("");
    turnNow.current = 0;
    dropBefore.current = 0;
    seen.current.clear();
    endHold();
    kept.current = [];
    gate.current = new BargeGate();
    // (an answer that is already on the screen is not read out: only what comes from now on)
    lastRead.current = opts.current.generating ? null : opts.current.answer?.id ?? null;
    go("starting");
    try {
      const { openMic } = await import("./mic");
      // The microphone and the line open together: the line is ready before the first word
      firstAsk.current = true;
      const asked = openLine(my).catch(() => null).finally(() => { if (talkNo.current === talk) firstAsk.current = false; });
      let opened: Mic;
      try {
        opened = await openMic({
          onLevel: (v) => levels.set(mutedRef.current ? 0 : v),
          onSpeaking: (on) => { if (on) setNotice(""); },
          onTurn: (turn) => { void heardTurn(turn); },
          onError: (message) => { end(); toast.error(message); },
        });
      } catch (e) {
        // (no microphone, no talk: the line that was asked for is given back, or the server kept its talk open)
        void asked.then((line) => line?.close());
        throw e;
      }
      if (step.current !== my) { opened.close(); void asked.then((line) => line?.close()); return; }
      mic.current = opened;
      // The talk begins the moment the microphone is open, and takes its line when it comes: what is said before
      // that is kept for it. (Waiting for the line here held the talk on "starting" for up to 16 seconds while the
      // server was restarting, and a line that ended while the microphone was opening left a talk that heard nothing.)
      waitForLine(opened);
      const line = await asked;
      if (talkNo.current !== talk || phaseRef.current === "off") { line?.close(); return; }
      if (!away.current || live.current) { if (line && live.current !== line) line.close(); return; }
      if (line?.open) backLive(line);
      else if (line ? FINAL_END.has(closedWhy.current.get(line) || "") : FINAL_NO.has(lastNo.current)) noLine(); // (the server's own no: this talk has no live line)
      else comeBackRef.current(); // (the server could not be asked, as while it restarts, or said "not now")
    } catch (e) {
      if (step.current !== my) return;
      go("off");
      setWayBoth(null);
      toast.error(e instanceof Error ? e.message : "The microphone could not start. Try again.");
    }
  }, [backLive, end, endHold, go, heardTurn, hush, levels, noLine, openLine, setMute, setWayBoth, showSaid, waitForLine]);

  // ── The chat's own answer ──
  // Turn by turn: it began (the microphone waits) and it finished (it is read). Live: the line is told how the work
  // goes, and when work it handed over ends, the talking model says so (never the chat's answer itself).
  const generating = options.generating;
  const waiting = options.waiting;
  const workStep = options.workStep;
  useEffect(() => {
    const now = phaseRef.current;
    if (now === "off" || now === "starting") return;
    if (wayRef.current === "live") {
      if (generating) {
        if (!handed.current.active && handed.current.queued > 0) { handed.current.queued -= 1; handed.current.active = true; }
        const t = typedMsg.current;
        if (t && !t.began) { if (Date.now() - t.at < 3 * 60 * 1000) t.began = true; else typedMsg.current = null; }
        live.current?.set({ work: workNow() });
        return;
      }
      live.current?.set({ work: workNow() });
      const summaryOf = () => {
        const answer = opts.current.answer;
        return answer && !answer.quota ? opts.current.plain(answer.content.replace(/```[\s\S]*?(```|$)/g, " ")).slice(0, 1500) : answer?.quota ? "The user's AI usage ran out before the work was finished." : "";
      };
      if (handed.current.active) {
        handed.current.active = false;
        const kind = handed.current.stopped ? "stopped" : "done";
        handed.current.stopped = false;
        tell(opts.current.answer?.quota ? "failed" : kind, summaryOf());
      } else if (typedMsg.current?.began) {
        // (the answer to what the person sent from the chat box: said like work that was handed over)
        const t = typedMsg.current;
        typedMsg.current = null;
        tell(opts.current.answer?.quota ? "failed" : t.stopped ? "stopped" : "done", summaryOf(), true);
      }
      return;
    }
    if (generating) {
      begun.current = true;
      skip.current = false;
      if (now !== "thinking") {
        step.current += 1;
        words.current?.abort();
        hush();
        mic.current?.pause();
        levels.set(0);
        go("thinking");
      }
      return;
    }
    if (now !== "thinking" || !begun.current) return;
    const timer = window.setTimeout(() => {
      if (phaseRef.current === "thinking" && !opts.current.generating) void readAnswer();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [generating, go, hush, levels, readAnswer, tell, workNow]);
  useEffect(() => {
    if (wayRef.current !== "live") return;
    live.current?.set({ work: workNow() });
    if (waiting && handed.current.active) tell("approval");
  }, [waiting, workStep, workNow, tell]);

  // Turn by turn: another reading (the speaker button under an answer) starts while listening: the microphone waits
  useEffect(() => subscribeReading(() => {
    const now = phaseRef.current;
    if (now === "off" || now === "starting" || wayRef.current !== "turns") return;
    if (ownReading.current) {
      // (nothing can pause voice mode's own reading but the browser refusing to play it: do not wait for ever)
      if (getReading()?.phase === "paused") {
        setNotice("The voice could not play. The answer is in the chat.");
        window.setTimeout(closeReading, 0);
      }
      return;
    }
    if (readingNow()) {
      if (now === "listening") {
        step.current += 1;
        mic.current?.pause();
        levels.set(0);
        go("speaking");
      }
    } else if (now === "speaking") {
      listen();
    }
  }), [go, levels, listen]);

  // A voice or a language picked in Settings, or the voice switched off there, applies to the running talk
  useEffect(() => {
    const voiceOff = subscribeVoice(() => { live.current?.set({ voice: getVoiceChoice(), speak: getSpeaksAnswers() }); });
    const languageOff = subscribeSpokenLanguage(() => {
      if (live.current?.open) { live.current.set({ language: getSpokenLanguage() }); return; }
      // (a talk that had no line because of its language: asked for again in the language picked now)
      const now = phaseRef.current;
      const opened = mic.current;
      if (now === "off" || now === "starting" || wayRef.current !== "turns" || !opened) return;
      step.current += 1;
      words.current?.abort();
      hush();
      waitForLineRef.current(opened);
      comeBackRef.current();
    });
    return () => { voiceOff(); languageOff(); };
  }, [hush]);

  // The connection is back, or the computer is online again: the line is asked for now, not at the next round
  useEffect(() => {
    const kick = () => { if (phaseRef.current !== "off" && away.current && !firstAsk.current) comeBackRef.current(awayHow.current); };
    const socket = getSocket();
    socket?.on("connect", kick);
    window.addEventListener("online", kick);
    return () => { socket?.off("connect", kick); window.removeEventListener("online", kick); };
  }, []);

  // Another chat was opened, or this one ended. (A new chat getting its first id is the same chat.)
  const chat = options.chat;
  const startedIn = useRef(chat);
  useEffect(() => {
    if (startedIn.current !== chat) { startedIn.current = chat; end(); clearLines(); }
  }, [chat, end, clearLines]);
  // (the picked model changed during a talk: the server decides again who speaks)
  const model = options.model;
  useEffect(() => { live.current?.set({ model }); }, [model]);
  const chatId = options.chatId;
  const chatBefore = useRef(chatId);
  useEffect(() => {
    const before = chatBefore.current;
    chatBefore.current = chatId;
    if (before && before !== chatId) { end(); clearLines(); return; }
    if (chatId && chatId !== before) live.current?.set({ sessionId: chatId });
  }, [chatId, end, clearLines]);
  const blocked = options.blocked;
  useEffect(() => { if (blocked) end(); }, [blocked, end]);
  useEffect(() => () => end(), [end]);

  /** The microphone off and on, in every phase: off sends nothing and drops words still being heard. */
  const toggleMute = useCallback(() => {
    const on = !mutedRef.current;
    setMute(on);
    setHeard("");
    if (on) dropYou(); // (words still being heard are not the person's message)
    if (wayRef.current === "live") {
      live.current?.set({ muted: on });
      pcmFill.current = 0;
      // (nothing said with the microphone off is kept for a line that is away, and what was still going out is dropped)
      if (on) {
        awayKeep.current.clear();
        const going = drain.current;
        drain.current = null;
        if (going) {
          going.stop();
          // (work of the chat that ended while the line was away was to be told after that sound: it is told now)
          const line = live.current;
          if (line?.open) for (const told of awayNotes.current.splice(0)) line.note(told.kind, told.text, told.typed);
        }
      }
      levels.set(0);
      if (on && phaseRef.current === "hearing") go("listening");
      return;
    }
    if (on) {
      // (words still being turned into text are dropped)
      if (phaseRef.current === "hearing") { step.current += 1; words.current?.abort(); go("listening"); }
      mic.current?.pause();
      levels.set(0);
    } else {
      setNotice("");
      if (phaseRef.current === "listening") listen();
    }
  }, [dropYou, go, levels, listen, setMute]);

  const tap = useCallback(() => {
    const now = phaseRef.current;
    if (wayRef.current === "live") {
      if (now === "speaking" || now === "thinking") {
        // (only the voice: the chat's work goes on)
        dropBefore.current = turnNow.current;
        endHold();
        live.current?.barge();
        player.current?.stop();
        go("listening");
      } else toggleMute();
      return;
    }
    if (now === "speaking") {
      step.current += 1;
      hush();
      listen();
    } else if (now === "hearing") {
      step.current += 1;
      words.current?.abort();
      listen();
    } else if (now === "thinking") {
      if (opts.current.generating) { skip.current = true; opts.current.stop(); }
    } else if (now === "listening") {
      toggleMute();
    }
  }, [endHold, go, hush, listen, toggleMute]);

  const answerStopped = useCallback(() => {
    if (phaseRef.current === "thinking" && wayRef.current === "turns") skip.current = true;
    if (handed.current.active) handed.current.stopped = true;
    else if (typedMsg.current) typedMsg.current.stopped = true;
  }, []);

  const typed = useCallback((what: string) => {
    // (also while the talk waits for its line: the line that comes is told, so the answer's end is still said)
    if (wayRef.current !== "live" || !(live.current?.open || away.current)) return;
    const now = phaseRef.current;
    if (now === "off" || now === "starting") return;
    // (a message that joins work the talking model handed over is part of that work: its end is told as the work's)
    if (handed.current.active) return;
    // (one at a time: a second message before the first one's answer ended is told with it)
    const before = typedMsg.current;
    if (!before) { if (live.current?.open) live.current.typed(); else typedOwed.current = true; }
    typedMsg.current = { what: what.replace(/\s+/g, " ").trim().slice(0, 480), at: Date.now(), stopped: false, began: !!before?.began || opts.current.generating };
    live.current?.set({ work: workNow() });
  }, [workNow]);

  return { lines, on: phase !== "off", phase, way, muted, notice, level: levels, voice, heard, said, start, end, tap, toggleMute, answerStopped, typed };
}
