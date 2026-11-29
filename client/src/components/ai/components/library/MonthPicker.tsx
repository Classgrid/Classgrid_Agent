import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronUp, ChevronDown, CalendarDays } from 'lucide-react';

interface Props {
  /** Text shown in the pill, e.g. "Nov 2026" or (floating) "Nov 24, 2026". */
  label: string;
  /** 'YYYY-MM' keys that have files, newest first. */
  months: string[];
  /** The 'YYYY-MM' key currently in view. */
  active: string | null;
  onPick: (key: string) => void;
  /** true = the bigger floating pill with shadow shown while the grid is scrolled. */
  floating: boolean;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PAGE = 12;

const pad = (m: number) => String(m).padStart(2, '0');
const yearOf = (key: string | null | undefined) => {
  const y = key ? parseInt(key.slice(0, 4), 10) : NaN;
  return Number.isFinite(y) ? y : null;
};

const navBtn =
  'flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer disabled:pointer-events-none disabled:opacity-30';

// Cells (neutral theme tokens): the chosen month/year = --secondary with a border ring (--secondary equals --popover in
// dark, so the ring keeps it visible), months with files hover --accent, empty ones are dimmed.
const cellOn = 'bg-secondary font-semibold text-secondary-foreground ring-1 ring-border';
const cellHas = 'text-popover-foreground hover:bg-accent hover:text-accent-foreground cursor-pointer';
const cellOff = 'text-muted-foreground/45 cursor-default';

// Date pill next to the page title. Clicking it opens a month / year picker under it: month view is a 4x3 grid for one
// year (chevrons change the year, clicking the year header switches to a 12-year grid). Only months/years that hold
// files can be picked; the rest are dimmed.
export default function MonthPicker({ label, months, active, onPick, floating }: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'months' | 'years'>('months');
  const [year, setYear] = useState<number>(() => yearOf(active) ?? yearOf(months[0]) ?? new Date().getFullYear());
  const rootRef = useRef<HTMLDivElement>(null);

  const monthSet = useMemo(() => new Set(months), [months]);
  const yearSet = useMemo(() => {
    const s = new Set<number>();
    months.forEach((k) => { const y = yearOf(k); if (y != null) s.add(y); });
    return s;
  }, [months]);
  const { minYear, maxYear } = useMemo(() => {
    const ys = Array.from(yearSet);
    const now = new Date().getFullYear();
    if (!ys.length) return { minYear: now, maxYear: now };
    return { minYear: Math.min(...ys), maxYear: Math.max(...ys, now) };
  }, [yearSet]);

  // Year page: newest year of the page first, PAGE years descending (e.g. "2026 - 2015").
  const [pageTop, setPageTop] = useState(maxYear);
  const pageYears = useMemo(() => Array.from({ length: PAGE }, (_, i) => pageTop - i), [pageTop]);

  // Keep the year page aligned so maxYear is the top of the first page.
  const alignPage = (y: number) => maxYear - Math.floor(Math.max(0, maxYear - y) / PAGE) * PAGE;

  const openPicker = () => {
    const y = yearOf(active) ?? yearOf(months[0]) ?? new Date().getFullYear();
    setYear(y);
    setPageTop(alignPage(y));
    setMode('months');
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const activeYear = yearOf(active);
  const pick = (key: string) => { onPick(key); setOpen(false); };

  const pill = floating
    ? 'h-10 px-4 shadow-lg bg-popover text-popover-foreground border border-border hover:bg-accent'
    : 'h-9 px-3.5 border border-border bg-secondary text-secondary-foreground hover:bg-accent';

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openPicker())}
        className={`inline-flex items-center gap-2 rounded-full text-sm font-medium tabular-nums transition-[height,padding,box-shadow,background-color] duration-200 cursor-pointer ${pill} ${open ? 'bg-accent' : ''}`}
      >
        <CalendarDays className="size-4 text-muted-foreground" />
        {label}
        <ChevronDown className={`size-3.5 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Jump to month"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            style={{ transformOrigin: 'top left' }}
            className="absolute left-0 top-full z-50 mt-2 w-[248px] rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-xl"
          >
            <div className="flex items-center justify-between px-1 pb-1">
              {mode === 'months' ? (
                <button
                  type="button"
                  onClick={() => { setPageTop(alignPage(year)); setMode('years'); }}
                  className="rounded-md px-2 py-1 text-sm font-semibold text-popover-foreground tabular-nums transition-colors hover:bg-accent cursor-pointer"
                >
                  {year}
                </button>
              ) : (
                <span className="px-2 py-1 text-sm font-semibold text-popover-foreground tabular-nums">
                  {pageTop} - {pageTop - PAGE + 1}
                </span>
              )}
              <div className="flex items-center gap-0.5">
                {mode === 'months' ? (
                  <>
                    <button type="button" aria-label="Previous year" disabled={year <= minYear} onClick={() => setYear((y) => y - 1)} className={navBtn}><ChevronUp className="size-4" /></button>
                    <button type="button" aria-label="Next year" disabled={year >= maxYear} onClick={() => setYear((y) => y + 1)} className={navBtn}><ChevronDown className="size-4" /></button>
                  </>
                ) : (
                  <>
                    <button type="button" aria-label="Newer years" disabled={pageTop >= maxYear} onClick={() => setPageTop((p) => p + PAGE)} className={navBtn}><ChevronUp className="size-4" /></button>
                    <button type="button" aria-label="Older years" disabled={pageTop - PAGE + 1 <= minYear} onClick={() => setPageTop((p) => p - PAGE)} className={navBtn}><ChevronDown className="size-4" /></button>
                  </>
                )}
              </div>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              {mode === 'months' ? (
                <motion.div
                  key={`m-${year}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.1 }}
                  className="grid grid-cols-4 gap-1"
                >
                  {MONTHS.map((m, i) => {
                    const key = `${year}-${pad(i + 1)}`;
                    const has = monthSet.has(key);
                    const isActive = key === active;
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={!has}
                        onClick={() => pick(key)}
                        className={`h-12 rounded-lg text-[13px] transition-colors ${isActive ? cellOn : has ? cellHas : cellOff}`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </motion.div>
              ) : (
                <motion.div
                  key={`y-${pageTop}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.1 }}
                  className="grid grid-cols-4 gap-1"
                >
                  {pageYears.map((y) => {
                    const has = yearSet.has(y);
                    const isActive = y === activeYear;
                    return (
                      <button
                        key={y}
                        type="button"
                        disabled={!has}
                        onClick={() => { setYear(y); setMode('months'); }}
                        className={`h-12 rounded-lg text-[13px] tabular-nums transition-colors ${isActive ? cellOn : has ? cellHas : cellOff}`}
                      >
                        {y}
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
