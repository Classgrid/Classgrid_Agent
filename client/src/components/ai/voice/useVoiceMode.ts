import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { fetchWithRescue } from "@/lib/rescue";
import { closeReading, getReading, selectionReadingId, startReading, subscribeReading } from "../reading";
import type { Mic, MicTurn } from "./mic";
import { getSpeaksAnswers, getVoiceChoice, subscribeVoice, useVoiceChoice } from "./voiceChoice";
import { getSpokenLanguage, subscribeSpokenLanguage } from "./voicePrefs";
import { openLiveVoice, type LiveEvent, type LiveVoice, type LiveWork } from "./liveVoice";
import { createPcmPlayer, type PcmPlayer } from "./pcmPlayer";

/**
 * Voice to voice in the desktop app (owner, 2026-12-24), in two lanes of the one open chat:
 *
 *  - the talking lane (the live line, liveVoice.ts): the microphone streams to the server, which hears the words and
 *    the end of each turn (Amazon's Sonic) and answers out loud at once with a fast model. Its words and the person's
 *    show live in the voice area (VoiceControls.tsx), never in the chat. Talking over it stops the voice at once.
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
export type VoiceLine = { id: string; who: "you" | "classgrid"; text: string; live: boolean; after: string | null; at: number };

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
};

const TRANSCRIBE_MS = 30_000;
const NOT_SENT_MS = 5_000;
const PIECE_SAMPLES = 1600; // 100 ms at 16 kHz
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
      return [...all.slice(-299), { id: mine, who, text, live, after: opts.current.lastId, at: Date.now() }];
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
  const timing = useRef<{ heard: number; text: number; sound: number }>({ heard: 0, text: 0, sound: 0 });
  const pcm = useRef<Int16Array>(new Int16Array(PIECE_SAMPLES));
  const pcmFill = useRef(0);

  const go = useCallback((next: VoicePhase) => { phaseRef.current = next; setPhase(next); }, []);
  const setWayBoth = useCallback((next: VoiceWay) => { wayRef.current = next; setWay(next); }, []);
  const setMute = useCallback((on: boolean) => { mutedRef.current = on; setMuted(on); }, []);

  /** Silence voice mode's own voice (the answer read aloud, or the live line's). */
  const hush = useCallback(() => {
    ownReading.current = false;
    closeReading();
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
  const sendPiece = useCallback((frame: Int16Array) => {
    if (mutedRef.current || !live.current?.open) { pcmFill.current = 0; return; }
    let at = 0;
    while (at < frame.length) {
      const take = Math.min(frame.length - at, PIECE_SAMPLES - pcmFill.current);
      pcm.current.set(frame.subarray(at, at + take), pcmFill.current);
      pcmFill.current += take;
      at += take;
      if (pcmFill.current === PIECE_SAMPLES) { live.current.audio(pcm.current.slice()); pcmFill.current = 0; }
    }
  }, []);

  /** The live line is gone (or was never had): voice mode goes on turn by turn. */
  const toTurns = useCallback((why: string) => {
    live.current = null;
    player.current?.stop();
    if (phaseRef.current === "off") return;
    if (DEV) console.info("[voice] turn by turn:", why);
    setWayBoth("turns");
    mic.current?.stream(null);
    listen();
  }, [listen, setWayBoth]);

  const showSaid = useCallback((text: string) => {
    shownText.current = text;
    setSaid(text);
    if (!text.trim()) return;
    const turn = turnNow.current;
    const id = putLine(sayLine.current?.turn === turn ? sayLine.current.id : null, "classgrid", text, false);
    sayLine.current = { id, turn };
  }, [putLine]);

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
      case "resume": player.current?.resume(); return;
      case "interrupt":
        // (the person said something: only the voice stops; the chat's work goes on. The microphone is still open and
        //  streaming, so voice mode goes back to listening at once, or the orb would stay on "Speaking" for ever)
        dropBefore.current = turnNow.current;
        player.current?.stop();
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
        const reveal = () => {
          if (turn < turnNow.current || turn <= dropBefore.current) return;
          if (sentence && !shownText.current.includes(sentence)) showSaid(`${shownText.current}${shownText.current ? " " : ""}${sentence}`);
        };
        if (e.failed || !e.data) { reveal(); return; }
        player.current?.push(e.data, e.sampleRate || 24000, (e.part ?? 0) === 0 ? reveal : undefined);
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
        handed.current.stopped = true;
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
  }, [go, setMute, showSaid, youSaid]);

  const openLine = useCallback(async (my: number) => {
    const line = await openLiveVoice(
      { sessionId: opts.current.chatId, model: opts.current.model, voice: getVoiceChoice(), language: getSpokenLanguage(), speak: getSpeaksAnswers(), muted: mutedRef.current, work: workOf(opts.current) },
      (e) => { if (step.current >= my) onLive(e); },
      (reason) => { if (live.current) toTurns(reason); },
    );
    return line;
  }, [onLive, toTurns]);

  const end = useCallback(() => {
    if (phaseRef.current === "off") return;
    step.current += 1;
    go("off");
    setWayBoth(null);
    words.current?.abort();
    words.current = null;
    hush();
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
    setMute(false);
    setNotice("");
    setHeard("");
    shownText.current = "";
    setSaid("");
    // (the spoken lines stay in the chat's flow until another chat is opened)
    youLine.current = null;
    sayLine.current = null;
  }, [go, hush, levels, setMute, setWayBoth]);

  const start = useCallback(async () => {
    if (phaseRef.current !== "off") return;
    const my = ++step.current;
    hush();
    setNotice("");
    setMute(false);
    setHeard("");
    showSaid("");
    turnNow.current = 0;
    dropBefore.current = 0;
    seen.current.clear();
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
        live.current = line;
        player.current = createPcmPlayer(
          (on) => {
            if (phaseRef.current === "off") return;
            if (on) go("speaking");
            else {
              // (the voice is over: the rest of the words show, and the next words are listened for)
              if (turnEnded.current && turnText.current) showSaid(turnText.current);
              if (phaseRef.current === "speaking") go(turnEnded.current ? "listening" : "thinking");
            }
          },
          () => {
            if (!DEV || !timing.current.heard || timing.current.sound) return;
            timing.current.sound = performance.now();
            const t = timing.current;
            console.info(`[voice] words heard -> first text ${t.text ? Math.round(t.text - t.heard) : "-"} ms, -> first sound ${Math.round(t.sound - t.heard)} ms`);
          },
        );
        setWayBoth("live");
        // (the microphone stays open while Classgrid speaks, with echo cancellation: talking over it works)
        opened.stream(sendPiece);
        go("listening");
      } else {
        setWayBoth("turns");
        listen();
      }
    } catch (e) {
      if (step.current !== my) return;
      go("off");
      setWayBoth(null);
      toast.error(e instanceof Error ? e.message : "The microphone could not start. Try again.");
    }
  }, [end, go, heardTurn, hush, levels, listen, openLine, sendPiece, setMute, setWayBoth, showSaid]);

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
      live.current?.set({ work: workOf(opts.current) });
      if (generating) {
        if (!handed.current.active && handed.current.queued > 0) { handed.current.queued -= 1; handed.current.active = true; }
        return;
      }
      if (handed.current.active) {
        handed.current.active = false;
        const kind = handed.current.stopped ? "stopped" : "done";
        handed.current.stopped = false;
        const answer = opts.current.answer;
        const summary = answer && !answer.quota ? opts.current.plain(answer.content.replace(/```[\s\S]*?(```|$)/g, " ")).slice(0, 1500) : answer?.quota ? "The user's AI usage ran out before the work was finished." : "";
        live.current?.note(answer?.quota ? "failed" : kind, summary);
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
    live.current?.set({ work: workOf(opts.current) });
    if (waiting && handed.current.active) live.current?.note("approval");
  }, [waiting, workStep]);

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
  }, [go, hush, listen, toggleMute]);

  const answerStopped = useCallback(() => {
    if (phaseRef.current === "thinking" && wayRef.current === "turns") skip.current = true;
    if (handed.current.active) handed.current.stopped = true;
  }, []);

  return { lines, on: phase !== "off", phase, way, muted, notice, level: levels, voice, heard, said, start, end, tap, toggleMute, answerStopped };
}
