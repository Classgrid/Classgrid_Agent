import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { fetchWithRescue } from "@/lib/rescue";
import { closeReading, getReading, selectionReadingId, startReading, subscribeReading } from "../reading";
import type { Mic, MicTurn } from "./mic";
import { getSpeaksAnswers, getVoiceChoice, subscribeVoice, useVoiceChoice } from "./voiceChoice";
import { getSpokenLanguage, subscribeSpokenLanguage } from "./voicePrefs";
import { openLiveVoice, type LiveEvent, type LiveVoice, type LiveWork } from "./liveVoice";
import { createPcmPlayer, type PcmPlayer } from "./pcmPlayer";
import { BargeGate } from "./bargeGate";
import { unlockEditorSound } from "./editorSound";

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
 * When the live line cannot be had (a language Sonic does not hear, the server refuses, the line drops), voice mode
 * goes on turn by turn without ending: one turn as a WAV -> /api/voice/transcribe -> the panel's own send -> the
 * answer read aloud (reading.ts) -> listen again. That way the chat's own answer is the spoken one.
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
const BACK_FIRST_MS = 300; // a live line that is gone is asked for again at once (the asking waits for the connection),
const BACK_EVERY_MS = 3_000; // ... then this often...
const BACK_FOR_MS = 3 * 60_000; // ... for this long, and after that...
const BACK_SLOW_MS = 15_000; // ... this often, for as long as the talk goes on
// The server's own no that asking again does not change: a language the line does not hear, a limit, signed out.
// Every other reason (the server could not be asked, "not_ready", one this app does not know) is asked again.
const FINAL_NO = new Set(["language", "unavailable", "signed_out"]);
// A line that ended for one of these is not asked for again: the language, signed out, a blocked account.
const FINAL_END = new Set(["language", "signed_out", "not_allowed"]);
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
    const result = await startReading(text, selectionReadingId(answer.id, "voice mode"));
    if (step.current !== my) return;
    ownReading.current = false;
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
  const pack = useCallback((frame: Int16Array) => {
    if (!live.current?.open) return;
    let at = 0;
    while (at < frame.length) {
      const take = Math.min(frame.length - at, PIECE_SAMPLES - pcmFill.current);
      pcm.current.set(frame.subarray(at, at + take), pcmFill.current);
      pcmFill.current += take;
      at += take;
      if (pcmFill.current === PIECE_SAMPLES) { live.current.audio(pcm.current.slice()); pcmFill.current = 0; }
    }
  }, []);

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
    live.current?.audio(all, true);
  }, []);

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

  // The live line dropped with the connection (the server restarted): it is opened again by itself, see comeBack
  const backTimer = useRef(0);
  const comeBackRef = useRef<(how?: { slow?: boolean; back?: boolean }) => void>(() => undefined);
  const lastNo = useRef(""); // why the line was last not opened (liveVoice.ts onNo)
  /** The live line is gone (or was never had): voice mode goes on turn by turn. */
  const toTurns = useCallback((why: string) => {
    live.current = null;
    // (the line that was told of a chat-box message is gone: a new line is never asked to say that answer's end)
    typedMsg.current = null;
    endHold();
    player.current?.stop();
    if (phaseRef.current === "off") return;
    if (DEV) console.info("[voice] turn by turn:", why);
    setWayBoth("turns");
    mic.current?.stream(null);
    listen();
    // Asked for again, whatever ended it (owner, 2026-12-26: "at not a single case it should happen now again"):
    // the connection dropped, an older server ended it because nobody spoke, the hearing failed (slowly, Amazon
    // needs a moment), a newer talk of the person's took it over (slowly, and it is given back only once that talk
    // is over: `back`). Never: see FINAL_END.
    if (FINAL_END.has(why)) return;
    comeBackRef.current(why === "replaced" ? { slow: true, back: true } : why === "hearing_failed" ? { slow: true } : undefined);
  }, [endHold, listen, setWayBoth]);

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

  const openLine = useCallback(async (my: number, back = false) => {
    const line = await openLiveVoice(
      { sessionId: opts.current.chatId, model: opts.current.model, voice: getVoiceChoice(), language: getSpokenLanguage(), speak: getSpeaksAnswers(), muted: mutedRef.current, work: workOf(opts.current) },
      (e) => { if (step.current >= my) onLive(e); },
      (reason) => { if (live.current) toTurns(reason); },
      (reason) => { lastNo.current = reason; },
      back,
    );
    return line;
  }, [onLive, toTurns]);

  /** The talk goes on over this live line: its voice is played here and the microphone is sent to it. */
  const goLive = useCallback((line: LiveVoice, opened: Mic) => {
    live.current = line;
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

  // The live line dropped with the connection (owner, 2026-12-25: the server restarted in the middle of a talk and
  // the rest of the talk was the read-aloud player). While the talk goes on turn by turn the line is asked for again
  // every few seconds, only between turns (never while words are heard, an answer is written or read), and the talk
  // goes back to it.
  // Owner, 2026-12-25: a talk begun while the server was restarting never had the line and stayed on the read-aloud
  // player to its end, and so did a talk whose server stayed away longer than three minutes. So the line is asked
  // for as long as the talk goes on (every few seconds at first, then more slowly), also for a talk that began
  // without it. It stops when the server itself says no (a limit, the language, signed out): asking again changes
  // nothing there (FINAL_NO).
  const comeBack = useCallback((how?: { slow?: boolean; back?: boolean }) => {
    window.clearTimeout(backTimer.current);
    const quickUntil = how?.slow ? 0 : Date.now() + BACK_FOR_MS;
    let first = !how?.slow;
    const again = () => {
      const wait = first ? BACK_FIRST_MS : Date.now() < quickUntil ? BACK_EVERY_MS : BACK_SLOW_MS;
      first = false;
      backTimer.current = window.setTimeout(async () => {
        if (phaseRef.current === "off" || wayRef.current !== "turns") return;
        if (phaseRef.current !== "listening" || opts.current.generating || readingNow()) { again(); return; }
        const my = step.current;
        lastNo.current = "";
        const line = await openLine(my, !!how?.back).catch(() => null);
        if (!line) { if (FINAL_NO.has(lastNo.current)) return; again(); return; }
        const opened = mic.current;
        // (the person began to speak, or the talk ended, while the line was opening: this line is not used)
        if (step.current !== my || phaseRef.current !== "listening" || wayRef.current !== "turns" || !opened) { line.close(); again(); return; }
        step.current += 1; // (a turn-by-turn listen that was about to start does not)
        // (a new line counts its turns from the start)
        turnNow.current = 0;
        dropBefore.current = 0;
        turnEnded.current = true;
        turnText.current = "";
        if (DEV) console.info("[voice] the live line is back");
        goLive(line, opened);
      }, wait);
    };
    again();
  }, [goLive, openLine]);
  comeBackRef.current = comeBack;

  const end = useCallback(() => {
    if (phaseRef.current === "off") return;
    window.clearTimeout(backTimer.current);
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
      const [opened, line] = await Promise.all([
        openMic({
          onLevel: (v) => levels.set(mutedRef.current ? 0 : v),
          onSpeaking: (on) => { if (on) setNotice(""); },
          onTurn: (turn) => { void heardTurn(turn); },
          onError: (message) => { end(); toast.error(message); },
        }),
        openLine(my).catch(() => null),
      ]);
      if (step.current !== my) { opened.close(); line?.close(); return; }
      mic.current = opened;
      if (line) {
        goLive(line, opened);
      } else {
        setWayBoth("turns");
        listen();
        // (the server could not be asked, as while it restarts, or said "not now": the line is asked for again, see comeBack)
        if (!FINAL_NO.has(lastNo.current)) comeBackRef.current();
      }
    } catch (e) {
      if (step.current !== my) return;
      go("off");
      setWayBoth(null);
      toast.error(e instanceof Error ? e.message : "The microphone could not start. Try again.");
    }
  }, [end, endHold, go, goLive, heardTurn, hush, levels, listen, openLine, setMute, setWayBoth, showSaid]);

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
        live.current?.note(opts.current.answer?.quota ? "failed" : kind, summaryOf());
      } else if (typedMsg.current?.began) {
        // (the answer to what the person sent from the chat box: said like work that was handed over)
        const t = typedMsg.current;
        typedMsg.current = null;
        live.current?.note(opts.current.answer?.quota ? "failed" : t.stopped ? "stopped" : "done", summaryOf(), true);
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
  }, [generating, go, hush, levels, readAnswer]);
  useEffect(() => {
    if (wayRef.current !== "live") return;
    live.current?.set({ work: workNow() });
    if (waiting && handed.current.active) live.current?.note("approval");
  }, [waiting, workStep, workNow]);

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
    const languageOff = subscribeSpokenLanguage(() => { live.current?.set({ language: getSpokenLanguage() }); });
    return () => { voiceOff(); languageOff(); };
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
    if (wayRef.current !== "live" || !live.current?.open) return;
    const now = phaseRef.current;
    if (now === "off" || now === "starting") return;
    // (a message that joins work the talking model handed over is part of that work: its end is told as the work's)
    if (handed.current.active) return;
    // (one at a time: a second message before the first one's answer ended is told with it)
    const before = typedMsg.current;
    if (!before) live.current.typed();
    typedMsg.current = { what: what.replace(/\s+/g, " ").trim().slice(0, 480), at: Date.now(), stopped: false, began: !!before?.began || opts.current.generating };
    live.current.set({ work: workNow() });
  }, [workNow]);

  return { lines, on: phase !== "off", phase, way, muted, notice, level: levels, voice, heard, said, start, end, tap, toggleMute, answerStopped, typed };
}
