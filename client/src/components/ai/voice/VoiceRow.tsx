import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Play, Square } from "lucide-react";
import { playSample, prefetchSamples, setVoiceChoice, useVoiceChoice } from "./voiceChoice";
import { VoiceGlobe, VoiceGlobeStyle } from "./VoiceGlobe";

/**
 * The voices in one row, as in the phone app (classgrid-mobile/src/components/voice/VoicePickerSheet.tsx): every voice
 * is a ball with its name on it, the chosen one big in the middle.
 *
 *  - Sliding the row (trackpad, or dragging it with the mouse) to a voice chooses it and plays its sample.
 *  - Clicking a voice at the side brings it to the middle and chooses it; clicking the one in the middle, or the button
 *    under the row, plays its sample again, or stops it. One sample at a time. The arrow keys move along the row.
 *
 * `active` false stops the sample (the microphone test runs); `onSampleStart` is called before one plays.
 */

/** The width of one voice's place in the row, and of its ball (the phone's sizes). */
const ITEM = 128;
const BALL = 116;
const SIDE_SCALE = 0.66;
const SIDE_OPACITY = 0.86;
const DRAG_PX = 5;

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function VoiceRow({ active = true, onSampleStart }: { active?: boolean; onSampleStart?: () => void }) {
  const { voice: choice, voices } = useVoiceChoice();
  const [playing, setPlaying] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const sampleNow = useRef<{ key: string; stop: () => void } | null>(null);

  // (a voice this list does not know reads in Classgrid's voice, the first one)
  const chosenAt = Math.max(0, voices.findIndex((v) => v.key === choice));
  const [at, setAt] = useState(chosenAt);
  const atRef = useRef(chosenAt);
  const row = useRef<HTMLDivElement>(null);
  const places = useRef<(HTMLButtonElement | null)[]>([]);
  /** The voice the row is sliding to by itself: what it passes on the way is not chosen. */
  const goingTo = useRef<number | null>(null);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const dragged = useRef(false);

  /** The sizes follow the row's place, straight on the elements: nothing is drawn again while it slides. */
  const paint = useCallback(() => {
    const place = (row.current?.scrollLeft ?? 0) / ITEM;
    places.current.forEach((el, i) => {
      if (!el) return;
      const away = Math.min(1, Math.abs(place - i));
      el.style.transform = `scale(${1 - (1 - SIDE_SCALE) * away})`;
      el.style.opacity = String(1 - (1 - SIDE_OPACITY) * away);
    });
  }, []);

  const stopSample = useCallback(() => {
    const now = sampleNow.current;
    sampleNow.current = null;
    now?.stop();
    setPlaying(null);
  }, []);
  useEffect(() => () => { sampleNow.current?.stop(); sampleNow.current = null; }, []);
  useEffect(() => { if (!active) stopSample(); }, [active, stopSample]);

  const sample = useCallback(async (key: string) => {
    if (sampleNow.current?.key === key) { stopSample(); return; }
    sampleNow.current?.stop();
    onSampleStart?.();
    const playingNow = playSample(key);
    const mine = { key, stop: playingNow.stop };
    sampleNow.current = mine;
    setPlaying(key);
    setMessage("");
    const heard = await playingNow.done;
    if (sampleNow.current !== mine) return; // (another one plays, or it was stopped)
    sampleNow.current = null;
    setPlaying(null);
    if (!heard) setMessage("This voice is chosen, but its sample could not play. Try Hear it again.");
  }, [onSampleStart, stopSample]);

  const slideTo = useCallback((index: number, smooth = true) => {
    const el = row.current;
    if (!el) return;
    const left = index * ITEM;
    if (Math.abs(el.scrollLeft - left) < 1) { goingTo.current = null; el.style.scrollSnapType = ""; return; }
    goingTo.current = index;
    el.scrollTo({ left, behavior: smooth && !still() ? "smooth" : "instant" });
  }, []);

  /** Voice `index` is in the middle now: it is the chosen one, and its sample plays. */
  const choose = useCallback((index: number) => {
    const voice = voices[index];
    if (!voice || index === atRef.current) return;
    atRef.current = index;
    setAt(index);
    setVoiceChoice(voice.key);
    void sample(voice.key);
  }, [voices, sample]);

  const pick = (index: number) => {
    const voice = voices[index];
    if (!voice) return;
    if (index === atRef.current) { slideTo(index); void sample(voice.key); return; }
    slideTo(index);
    choose(index);
  };

  // The row stands on the chosen voice when it opens, and goes there when the choice changes somewhere else (the phone)
  useLayoutEffect(() => {
    atRef.current = chosenAt;
    setAt(chosenAt);
    const el = row.current;
    if (el && goingTo.current !== chosenAt && !drag.current) el.scrollLeft = chosenAt * ITEM;
    paint();
  }, [chosenAt, voices.length, paint]);

  // The row came to rest: the voice in the middle is the chosen one
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    let frame = 0, timer = 0;
    const rest = () => {
      if (drag.current) return;
      const index = Math.max(0, Math.min(voices.length - 1, Math.round(el.scrollLeft / ITEM)));
      if (goingTo.current !== null) {
        if (index !== goingTo.current) return;
        goingTo.current = null;
        el.style.scrollSnapType = "";
        return;
      }
      choose(index);
    };
    const hasScrollEnd = "onscrollend" in window;
    const moved = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
      if (!hasScrollEnd) { window.clearTimeout(timer); timer = window.setTimeout(rest, 140); }
    };
    const byHand = () => { goingTo.current = null; };
    el.addEventListener("scroll", moved, { passive: true });
    el.addEventListener("scrollend", rest);
    el.addEventListener("touchstart", byHand, { passive: true });
    const wheel = (e: WheelEvent) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) byHand(); };
    el.addEventListener("wheel", wheel, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      el.removeEventListener("scroll", moved);
      el.removeEventListener("scrollend", rest);
      el.removeEventListener("touchstart", byHand);
      el.removeEventListener("wheel", wheel);
    };
  }, [voices.length, choose, paint]);

  // The samples are fetched ahead, so a voice is heard at once
  const keys = voices.map((v) => v.key).join(",");
  useEffect(() => { if (keys) void prefetchSamples(keys.split(",")); }, [keys]);

  // Dragging the row with the mouse, as a finger slides it on the phone
  const down = (e: PointerEvent<HTMLDivElement>) => {
    dragged.current = false;
    if (e.pointerType !== "mouse" || e.button !== 0 || !row.current) return;
    drag.current = { x: e.clientX, from: row.current.scrollLeft, moved: false };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current, el = row.current;
    if (!d || !el) return;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x) < DRAG_PX) return;
      d.moved = true;
      goingTo.current = null;
      el.setPointerCapture(e.pointerId);
      el.style.scrollSnapType = "none";
    }
    el.scrollLeft = d.from - (e.clientX - d.x);
  };
  const up = () => {
    const d = drag.current, el = row.current;
    drag.current = null;
    if (!d?.moved || !el) return;
    dragged.current = true; // (the click that ends a drag picks nothing)
    const index = Math.max(0, Math.min(voices.length - 1, Math.round(el.scrollLeft / ITEM)));
    slideTo(index);
    choose(index);
  };

  const keyDown = (e: KeyboardEvent) => {
    const to = e.key === "ArrowRight" || e.key === "ArrowDown" ? at + 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? voices.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to < 0 || to >= voices.length || to === at) return;
    pick(to);
    places.current[to]?.focus({ preventScroll: true });
  };

  const middle = voices[at];
  if (!middle) return null;
  const middlePlaying = playing === middle.key;

  return (
    <div className="pb-4">
      <VoiceGlobeStyle />
      <div
        ref={row}
        role="radiogroup"
        aria-label="Voices"
        onKeyDown={keyDown}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(e) => { if (dragged.current) { dragged.current = false; e.preventDefault(); e.stopPropagation(); } }}
        className="flex snap-x snap-mandatory select-none overflow-x-auto overflow-y-hidden overscroll-x-contain py-3.5 cursor-grab active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* (the space on each side lets the first and the last voice stand in the middle) */}
        <div aria-hidden className="shrink-0" style={{ width: `calc(50% - ${ITEM / 2}px)` }} />
        {voices.map((v, i) => (
          <div key={v.key} className="flex shrink-0 snap-center items-center justify-center" style={{ width: ITEM }}>
            <button
              ref={(el) => { places.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={i === at}
              aria-label={`${v.name}. ${v.description || ""}`}
              tabIndex={i === at ? 0 : -1}
              onClick={() => pick(i)}
              className="relative flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              style={{ width: BALL, height: BALL }}
            >
              <VoiceGlobe index={i} size={BALL} active={playing === v.key} />
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center px-3">
                <span className="truncate text-[17px] font-semibold text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.45)]">{v.name}</span>
              </span>
            </button>
          </div>
        ))}
        <div aria-hidden className="shrink-0" style={{ width: `calc(50% - ${ITEM / 2}px)` }} />
      </div>

      <div className="flex flex-col items-center gap-1 px-6 text-center">
        <p className="text-base font-medium text-foreground">{middle.description || middle.name}</p>
        <p className="min-h-[18px] text-[13px] leading-[18px] text-muted-foreground">{at > 0 && middle.accent ? `${middle.accent} voice` : ""}</p>
        <button type="button" onClick={() => void sample(middle.key)} aria-label={middlePlaying ? `Stop ${middle.name}'s sample` : `Hear ${middle.name}`} className="mt-2 flex h-[38px] items-center gap-2 rounded-full bg-secondary px-4 text-sm font-medium text-secondary-foreground transition-colors cursor-pointer hover:bg-accent">
          {middlePlaying ? <Square className="size-3 fill-current" aria-hidden /> : <Play className="size-3.5 fill-current" aria-hidden />}
          {middlePlaying ? "Stop" : "Hear it"}
        </button>
        <p role="status" className="text-sm text-muted-foreground">{message}</p>
      </div>

      <div aria-hidden className="flex items-center justify-center gap-1.5 pt-3">
        {voices.map((v, i) => <span key={v.key} className={`size-1.5 rounded-full transition-colors ${i === at ? "bg-foreground" : "bg-border"}`} />)}
      </div>
    </div>
  );
}
