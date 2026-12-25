import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, X } from "lucide-react";
import { cn } from "../utils";
import type { VoiceLine, VoiceMode } from "./useVoiceMode";

/**
 * What voice mode shows (useVoiceMode.ts): a small voice area above the chat box, in its own space (it never covers the
 * chat, its cards or the box), with the orb and what it is doing, the microphone's on/off button and End; and the spoken
 * lines, both sides, in the chat's own flow where they were said (VoiceLines), around the chat's working steps, so
 * one turn reads as one assistant talking and working. The voice is picked in Settings > Voice.
 * Black, white and greys only, from the theme.
 */

/** Sound waves: the send button's face while the box is empty. */
const WavesIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={className} aria-hidden>
    <path d="M4 10v4" /><path d="M8 6.5v11" /><path d="M12 3.5v17" /><path d="M16 7.5v9" /><path d="M20 10v4" />
  </svg>
);

/** In the send button's place while there is nothing to send. */
export function TalkButton({ voice, disabled, className }: { voice: VoiceMode; disabled?: boolean; className?: string }) {
  return (
    <button type="button" onClick={voice.start} disabled={disabled} className={cn("flex items-center justify-center cursor-pointer disabled:cursor-default", className)} title="Talk with Classgrid" aria-label="Talk with Classgrid">
      <WavesIcon className="h-[18px] w-[18px]" />
    </button>
  );
}

const TAP_LABEL: Record<VoiceMode["phase"], string> = {
  off: "", starting: "Starting", listening: "Turn the microphone off", hearing: "Listening", thinking: "Stop the voice", speaking: "Stop the voice",
};

function Orb({ voice }: { voice: VoiceMode }) {
  const ball = useRef<HTMLSpanElement>(null);
  const halo = useRef<HTMLSpanElement>(null);
  const { level } = voice;
  // (drawn straight onto the orb: nothing else on the screen is drawn again for the microphone's level)
  useEffect(() => {
    const draw = () => {
      const v = level.get();
      if (ball.current) ball.current.style.transform = `scale(${1 + v * 0.14})`;
      if (halo.current) { halo.current.style.transform = `scale(${1 + v * 0.5})`; halo.current.style.opacity = String(0.12 + v * 0.3); }
    };
    draw();
    return level.subscribe(draw);
  }, [level]);
  const label = voice.phase === "listening" && voice.muted ? "Turn the microphone on" : TAP_LABEL[voice.phase];
  return (
    <button type="button" onClick={voice.tap} disabled={voice.phase === "starting"} className="cg-voice-orb relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground" data-phase={voice.phase} data-muted={voice.muted ? "1" : undefined} title={label} aria-label={label}>
      <span ref={halo} aria-hidden className="cg-voice-halo absolute inset-0 rounded-full" />
      <span ref={ball} aria-hidden className="cg-voice-ball-wrap absolute inset-0"><span className="cg-voice-ball block h-full w-full rounded-full" /></span>
      {voice.muted && <MicOff className="relative h-5 w-5 text-background" strokeWidth={1.75} aria-hidden />}
    </button>
  );
}

const ORB_STYLE = `
.cg-voice-halo { background: var(--foreground); opacity: .12; filter: blur(10px); transition: transform .11s linear, opacity .11s linear; }
.cg-voice-ball-wrap { transition: transform .11s linear; }
.cg-voice-ball {
  background:
    radial-gradient(circle at 32% 26%, color-mix(in oklab, var(--background) 82%, transparent) 0%, transparent 44%),
    radial-gradient(circle at 70% 78%, color-mix(in oklab, var(--background) 38%, transparent) 0%, transparent 52%),
    color-mix(in oklab, var(--foreground) 74%, var(--background));
}
.cg-voice-orb[data-phase="starting"] .cg-voice-ball, .cg-voice-orb[data-muted] .cg-voice-ball { opacity: .45; }
.cg-voice-orb[data-phase="hearing"] .cg-voice-ball, .cg-voice-orb[data-phase="thinking"] .cg-voice-ball { animation: cg-voice-turn 2.4s linear infinite; }
.cg-voice-orb[data-phase="speaking"] .cg-voice-ball { animation: cg-voice-speak 1.1s ease-in-out infinite; }
@keyframes cg-voice-turn { to { transform: rotate(360deg); } }
@keyframes cg-voice-speak { 0%, 100% { transform: scale(1); } 30% { transform: scale(1.09); } 55% { transform: scale(1.02); } 78% { transform: scale(1.12); } }
@media (prefers-reduced-motion: reduce) { .cg-voice-ball { animation: none !important; } }
`;

/**
 * Spoken lines in the chat's flow (AskAiPanel draws them after the message they came after): light, with a small
 * voice mark, the person's on the right and Classgrid's on the left like the chat's own, never a bubble or a card of
 * another assistant. Words still being said are shown dimmed.
 */
export function VoiceLines({ lines }: { lines: VoiceLine[] }) {
  if (!lines.length) return null;
  return (
    <div className="mb-6 flex w-full flex-col gap-2" aria-live="polite">
      {lines.map((l) => (
        <div key={l.id} className={cn("flex w-full", l.who === "you" ? "justify-end" : "justify-start")}>
          {l.who === "you" ? (
            <p className={cn("flex max-w-[75%] items-start gap-1.5 text-[15px] leading-relaxed [overflow-wrap:anywhere] text-muted-foreground", l.live && "opacity-60")}>
              <Mic className="mt-[5px] h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-label="Said by you" />
              <span>{l.text}</span>
            </p>
          ) : (
            // (a spoken answer is drawn exactly as a normal answer: the same text, and the same buttons under it)
            <div className={cn("group/answer w-full max-w-full bg-transparent text-foreground", l.live && "opacity-60")}>
              <div className="whitespace-pre-wrap text-[16px] leading-[24px] [overflow-wrap:anywhere]">{l.text}</div>
              {!l.live && l.text.trim() && (
                <div className="pl-1 mt-3">
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** How long this talk has been going, counting up each second (owner, 2026-12-25: "it needs to show the running minutes"). */
function TalkTime() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const from = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - from) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  const shown = `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s).padStart(2, "0")}`;
  return <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground" aria-label="Time in this voice chat">{shown}</span>;
}

/**
 * working / waiting: the chat's own work (the work lane) is running / waits for an approval card. They are the
 * chat's, not voice mode's: the area only says so.
 */
export function VoiceBar({ voice, working, waiting, className }: { voice: VoiceMode; working: boolean; waiting: boolean; className?: string }) {
  if (!voice.on) return null;
  const status = voice.phase === "starting" ? "Starting the microphone"
    : voice.phase === "speaking" ? "Speaking"
      : voice.phase === "thinking" ? (voice.way === "turns" && waiting ? "Waiting for you to allow this step" : "Thinking")
        : voice.muted ? "Microphone off"
          : voice.phase === "hearing" ? "Hearing you" : "Listening";
  // (turn by turn the chat's answer is the spoken one, so its work is the voice's own thinking)
  const work = voice.way === "live" ? (waiting ? "The chat is waiting for you to allow a step" : working ? "The chat is working on it" : "") : "";
  const micLabel = voice.muted ? "Mic off" : "Mic on";
  return (
    // (the chat box's own colours, so the two read as one piece; owner, 2026-12-25. The desktop app's dark grey for it
    // is in global.css, .cg-voice-bar, beside the box's)
    <div className={cn("cg-voice-bar w-full rounded-2xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#0f0f0f] px-3 py-2.5", className)} role="region" aria-label="Voice">
      <style>{ORB_STYLE}</style>
      <div className="flex items-center gap-3">
        <Orb voice={voice} />
        <div className="min-w-0 flex-1">
          <p role="status" className="truncate text-sm font-medium text-foreground">{status}</p>
          {work && <p className="truncate text-xs text-muted-foreground">{work}</p>}
        </div>
        <TalkTime />
        <button
          type="button"
          onClick={voice.toggleMute}
          disabled={voice.phase === "starting"}
          aria-pressed={voice.muted}
          title={voice.muted ? "Turn the microphone on" : "Turn the microphone off"}
          className={cn(
            "flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
            voice.muted ? "bg-foreground text-background hover:bg-foreground/90" : "border border-border text-foreground hover:bg-muted",
          )}
        >
          {voice.muted ? <MicOff className="h-4 w-4" strokeWidth={1.9} aria-hidden /> : <Mic className="h-4 w-4" strokeWidth={1.9} aria-hidden />}
          {micLabel}
        </button>
        <button
          type="button"
          onClick={voice.end}
          title="End voice chat"
          className="flex h-8 shrink-0 items-center gap-1 rounded-full border border-border px-3 text-[13px] font-medium text-foreground transition-colors cursor-pointer hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <X className="h-4 w-4" strokeWidth={2} aria-hidden />
          End
        </button>
      </div>
      {voice.notice && <p role="alert" className="mt-1.5 text-[12px] text-muted-foreground">{voice.notice}</p>}
    </div>
  );
}
