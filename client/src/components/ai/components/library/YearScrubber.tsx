import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronUp, ChevronDown } from 'lucide-react';

export interface ScrubMark {
  key: string;
  year: number;
  /** Month label shown in the hover tooltip, e.g. "Mar 2026". */
  label: string;
  /** Position 0..1 along the timeline (0 = top / newest). */
  frac: number;
}

interface Props {
  /** Sorted by frac ascending. */
  marks: ScrubMark[];
  /** Scroll progress 0..1. */
  progress: number;
  onSeek: (frac: number) => void;
}

const MIN_LABEL_GAP = 24;
const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

const arrow =
  'flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer';

// Right-edge timeline strip: chevrons at both ends, one year label per year at the position of its newest month, a bar
// at the scroll position. Hover shows the month under the cursor; click or drag seeks continuously.
export default function YearScrubber({ marks, progress, onSeek }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const update = () => setHeight(el.clientHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [marks.length > 0]);

  // One label per year at its first (newest) mark; drop labels closer than MIN_LABEL_GAP px to the previous one.
  const yearLabels = useMemo(() => {
    const out: Array<{ year: number; frac: number }> = [];
    const seen = new Set<number>();
    let lastPx = -Infinity;
    for (const m of marks) {
      if (seen.has(m.year)) continue;
      seen.add(m.year);
      const px = clamp01(m.frac) * height;
      if (height > 0 && px - lastPx < MIN_LABEL_GAP) continue;
      out.push({ year: m.year, frac: clamp01(m.frac) });
      lastPx = px;
    }
    return out;
  }, [marks, height]);

  const fracAt = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return r.height > 0 ? clamp01((clientY - r.top) / r.height) : 0;
  };

  const nearest = (frac: number): ScrubMark | null => {
    let best: ScrubMark | null = null;
    let bestD = Infinity;
    for (const m of marks) {
      const d = Math.abs(m.frac - frac);
      if (d < bestD) { best = m; bestD = d; }
    }
    return best;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    const f = fracAt(e.clientY);
    setHoverY(f * height);
    onSeek(f);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const f = fracAt(e.clientY);
    setHoverY(f * height);
    if (dragging) onSeek(f);
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setDragging(false);
  };

  if (!marks.length) return null;

  const p = clamp01(progress);
  const hoverFrac = hoverY != null && height > 0 ? hoverY / height : null;
  const hoverMark = hoverFrac != null ? nearest(hoverFrac) : null;
  const currentYear = nearest(p)?.year;

  return (
    <div className="pointer-events-auto absolute bottom-3 right-1 top-[84px] z-20 flex w-16 select-none flex-col items-center">
      <button type="button" aria-label="Scroll up" title="Scroll up" onClick={() => onSeek(clamp01(p - 0.1))} className={arrow}>
        <ChevronUp className="size-4" />
      </button>

      <div
        ref={trackRef}
        role="slider"
        aria-label="Timeline"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p * 100)}
        aria-valuetext={nearest(p)?.label}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') { e.preventDefault(); onSeek(clamp01(p - 0.05)); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); onSeek(clamp01(p + 0.05)); }
          else if (e.key === 'Home') { e.preventDefault(); onSeek(0); }
          else if (e.key === 'End') { e.preventDefault(); onSeek(1); }
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => { if (!dragging) setHoverY(null); }}
        onLostPointerCapture={() => { setDragging(false); setHoverY(null); }}
        className="relative my-1.5 w-full flex-1 cursor-pointer outline-none"
      >
        {yearLabels.map((l) => (
          <span
            key={l.year}
            className={`pointer-events-none absolute left-1 -translate-y-1/2 text-[11px] leading-none tabular-nums transition-colors ${l.year === currentYear ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}
            style={{ top: `${l.frac * 100}%` }}
          >
            {l.year}
          </span>
        ))}

        <motion.span
          aria-hidden
          className="pointer-events-none absolute right-1 h-[3px] w-3 rounded-full bg-foreground"
          initial={false}
          animate={{ top: p * Math.max(0, height - 3) }}
          transition={dragging ? { duration: 0 } : { type: 'tween', duration: 0.12 }}
        />

        <AnimatePresence>
          {hoverY != null && hoverMark && (
            <motion.div
              key="hover"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.1 }}
              className="pointer-events-none absolute inset-x-0"
              style={{ top: hoverY }}
            >
              <span className="absolute right-1 h-[3px] w-3 -translate-y-1/2 rounded-full bg-muted-foreground" />
              <span className="absolute left-0 z-10 -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-1 py-0.5 text-[10px] font-medium leading-none text-popover-foreground shadow-sm tabular-nums">
                {hoverMark.label}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <button type="button" aria-label="Scroll down" title="Scroll down" onClick={() => onSeek(clamp01(p + 0.1))} className={arrow}>
        <ChevronDown className="size-4" />
      </button>
    </div>
  );
}
