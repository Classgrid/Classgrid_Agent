import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Image as ImageIcon, Star, HardDrive, Trash2, AlertTriangle, Images, Users } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/marketing_ui/popover';
import type { LibraryView } from './types';
import { SOURCES_TITLE } from './fileActions';

export interface RailQuota {
  used_bytes: number;
  max_bytes: number;
  percentage: number;
  unlimited?: boolean;
  plan?: { key: string; name: string } | null;
}

interface Props {
  view: LibraryView;
  onChange: (v: LibraryView) => void;
  quota: RailQuota;
  formatBytes: (n: number) => string;
}

type Icon = React.ComponentType<{ className?: string }>;

const ITEMS: Array<{ id: LibraryView; label: string; icon: Icon }> = [
  { id: 'gallery', label: 'Gallery', icon: ImageIcon },
  { id: 'albums', label: 'Albums', icon: Images },
  { id: 'favorites', label: 'Favorites', icon: Star },
  { id: 'sources', label: SOURCES_TITLE, icon: HardDrive },
  { id: 'shared', label: 'Shared', icon: Users },
  { id: 'trash', label: 'Recycle bin', icon: Trash2 },
];

// The website's icon strip on the far left (AgentSidebar.tsx, #cg-icon-strip) has a place for the open section's own
// actions (#cg-strip-slot). There, from 768px up, the Library's Gallery, Albums, Favorites... and its storage ring are
// drawn in the strip, not in a second column beside it (owner, 2026-12-03). No strip (the desktop app, a phone): the
// Library keeps its own column.
function useStripSlot(): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 768px)');
    const find = () => setSlot(wide.matches ? document.getElementById('cg-strip-slot') : null);
    find();
    // (the strip is put into the page's body by the sidebar, maybe a moment after this page)
    const watch = new MutationObserver(find);
    watch.observe(document.body, { childList: true });
    wide.addEventListener('change', find);
    return () => { watch.disconnect(); wide.removeEventListener('change', find); };
  }, []);
  return slot;
}

const COLLAPSED = 56;
const EXPANDED = 222;
const OPEN_DELAY = 150;

// Storage colour by how full it is: the sidebar's own neutral tokens under 80% (bar/ring = --sidebar-primary, tile =
// --sidebar-accent), --warning from 80 to 90%, --destructive over 90%. No other hues.
function storageTone(pct: number) {
  if (pct > 90) return { text: 'text-destructive', bg: 'bg-destructive', chip: 'bg-destructive/12 text-destructive' };
  if (pct > 80) return { text: 'text-warning', bg: 'bg-warning', chip: 'bg-warning/15 text-warning' };
  return { text: 'text-sidebar-primary', bg: 'bg-sidebar-primary', chip: 'bg-sidebar-accent text-sidebar-accent-foreground' };
}

// Small progress ring for the collapsed rail (track = muted, arc = the storage tone via currentColor).
function Ring({ pct, className }: { pct: number; className: string }) {
  const r = 12;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 30 30" className="size-[30px] -rotate-90" aria-hidden>
      <circle cx="15" cy="15" r={r} fill="none" strokeWidth="3" className="stroke-sidebar-accent" />
      <circle
        cx="15" cy="15" r={r} fill="none" strokeWidth="3" strokeLinecap="round"
        className={`stroke-current ${className} transition-[stroke-dashoffset] duration-500`}
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.max(0.02, pct / 100))}
      />
    </svg>
  );
}

// 56px icon rail (starting 8px in, so the app sidebar's own drag/toggle handle at the page edge stays free and never
// opens this panel) that widens on hover into a 222px overlay panel (icon + label for every item). The panel floats
// over the content (absolute, z-40) so the grid never moves. It uses the app sidebar's tokens (--sidebar-background,
// --sidebar-foreground, --sidebar-border; hover and active = --sidebar-accent, active bar = --sidebar-primary) so it
// reads as a sidebar, a different grey from the page. The bottom always shows how much storage is used: a ring with "NN%" when collapsed; "Storage · NN% used", a
// bar and "X of Y" when expanded (only the used size when the plan is unlimited). Over 80% the "Storage almost full
// (NN%)" chip shows too. Clicking the storage block opens the quota popover with the full numbers.
export default function LibraryRail({ view, onChange, quota, formatBytes }: Props) {
  const unlimited = !!quota.unlimited;
  const pct = unlimited ? 0 : Math.min(100, Math.max(0, quota.percentage || 0));
  const pctText = `${Math.round(pct)}%`;
  const warn = !unlimited && pct > 80;
  const tone = storageTone(pct);
  const usedText = formatBytes(quota.used_bytes || 0);
  const ofText = unlimited ? `${usedText} used` : `${usedText} of ${formatBytes(quota.max_bytes || 0)}`;

  const [hovered, setHovered] = useState(false);
  const [quotaOpen, setQuotaOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const clearTimer = () => { if (timer.current != null) { window.clearTimeout(timer.current); timer.current = null; } };
  useEffect(() => clearTimer, []);

  const inside = useRef(false);
  const onEnter = () => {
    inside.current = true;
    clearTimer();
    timer.current = window.setTimeout(() => setHovered(true), OPEN_DELAY);
  };
  const onLeave = () => {
    inside.current = false;
    clearTimer();
    // Keep the panel as it is while the quota popover is open (its content lives in a portal outside the rail).
    if (!quotaOpen) setHovered(false);
  };
  const onQuotaOpenChange = (o: boolean) => {
    setQuotaOpen(o);
    if (!o && !inside.current) setHovered(false);
  };

  const stripSlot = useStripSlot();
  const expanded = hovered && !stripSlot;

  const label = (text: string, active = false) => (
    <motion.span
      initial={false}
      animate={{ opacity: expanded ? 1 : 0, x: expanded ? 0 : -4 }}
      transition={{ duration: expanded ? 0.16 : 0.08, delay: expanded ? 0.04 : 0 }}
      className={`min-w-0 truncate whitespace-nowrap text-sm ${active ? 'font-medium' : ''}`}
      aria-hidden={!expanded}
    >
      {text}
    </motion.span>
  );

  const btn = (id: LibraryView, text: string, Ico: Icon) => {
    const active = view === id;
    return (
      <button
        key={id}
        type="button"
        title={expanded ? undefined : text}
        aria-label={text}
        aria-current={active ? 'page' : undefined}
        onClick={() => onChange(id)}
        className={`relative flex h-9 w-full shrink-0 items-center overflow-hidden rounded-lg transition-colors cursor-pointer ${
          active ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground' : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
        }`}
      >
        {active && <span aria-hidden className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-sidebar-primary" />}
        <span className="flex w-11 shrink-0 items-center justify-center"><Ico className="size-[18px]" /></span>
        {label(text, active)}
      </button>
    );
  };

  const storageTitle = warn
    ? `Storage almost full (${pctText})`
    : unlimited ? `Storage: ${usedText} used` : `Storage: ${pctText} used (${ofText})`;

  const storageBlock = (
        <Popover open={quotaOpen} onOpenChange={onQuotaOpenChange}>
          <PopoverTrigger asChild>
            <button
              type="button"
              title={expanded ? undefined : storageTitle}
              aria-label={storageTitle}
              className="flex w-full shrink-0 flex-col items-stretch gap-1.5 overflow-hidden rounded-lg py-1.5 text-left transition-colors hover:bg-sidebar-accent cursor-pointer"
            >
              {!expanded ? (
                <span className="flex w-11 shrink-0 flex-col items-center gap-1">
                  {unlimited ? (
                    <>
                      <span className="flex size-[30px] items-center justify-center rounded-full bg-sidebar-accent text-sidebar-accent-foreground"><HardDrive className="size-4" /></span>
                      <span className="max-w-11 truncate text-[10px] font-medium leading-none text-sidebar-foreground tabular-nums">{usedText}</span>
                    </>
                  ) : (
                    <>
                      <span className="relative flex items-center justify-center">
                        <Ring pct={pct} className={tone.text} />
                        {warn && <AlertTriangle className={`absolute size-3 ${tone.text}`} />}
                      </span>
                      <span className={`text-[11px] font-semibold leading-none tabular-nums ${warn ? tone.text : 'text-sidebar-foreground'}`}>{pctText}</span>
                    </>
                  )}
                </span>
              ) : (
                <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.16, delay: 0.04 }} className="flex min-w-0 flex-col gap-2">
                  {warn && (
                    <span className={`mx-1 flex h-8 items-center gap-2 overflow-hidden rounded-full px-3 text-[13px] font-medium ${tone.chip}`}>
                      <AlertTriangle className="size-4 shrink-0" />
                      <span className="truncate whitespace-nowrap">Storage almost full ({pctText})</span>
                    </span>
                  )}
                  <span className="flex min-w-0 items-center">
                    <span className="flex w-11 shrink-0 items-center justify-center">
                      <span className={`flex size-8 items-center justify-center rounded-lg ${tone.chip}`}><HardDrive className="size-4" /></span>
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1 pr-2">
                      <span className="flex items-baseline justify-between gap-2 whitespace-nowrap">
                        <span className="text-[13px] font-medium text-sidebar-accent-foreground">Storage</span>
                        {!unlimited && <span className={`text-[12px] font-medium tabular-nums ${warn ? tone.text : 'text-sidebar-foreground'}`}>{pctText} used</span>}
                      </span>
                      {!unlimited && (
                        <span className="block h-1.5 w-full overflow-hidden rounded-full bg-sidebar-accent">
                          <span className={`block h-full rounded-full ${tone.bg} transition-[width] duration-500`} style={{ width: `${Math.max(2, pct)}%` }} />
                        </span>
                      )}
                      <span className="truncate whitespace-nowrap text-[12px] text-sidebar-foreground/80 tabular-nums">{unlimited ? `${usedText} used · Unlimited` : ofText}</span>
                    </span>
                  </span>
                </motion.span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent side="right" align="end" className="w-72 rounded-xl border border-border bg-popover p-5 text-popover-foreground">
            <div className="flex items-center gap-3">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${warn ? tone.chip : 'bg-muted text-foreground'}`}><HardDrive className="size-5" /></span>
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-foreground">{warn ? 'Storage is almost full' : 'Library storage'}</p>
                <p className="truncate text-[13px] text-muted-foreground">
                  {quota.plan?.name ? `${quota.plan.name} plan` : 'Your account'}{unlimited ? ' · Unlimited' : ` · ${formatBytes(quota.max_bytes || 0)} included`}
                </p>
              </div>
            </div>
            {unlimited ? (
              <p className="mt-4 text-[13px] text-foreground tabular-nums">{usedText} used</p>
            ) : (
              <>
                <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div className={`h-full rounded-full ${warn ? tone.bg : 'bg-foreground'} transition-[width] duration-500`} style={{ width: `${Math.max(2, pct)}%` }} />
                </div>
                <div className="mt-2 flex justify-between text-[12px] text-muted-foreground tabular-nums">
                  <span className={`font-medium ${warn ? tone.text : 'text-foreground'}`}>{pctText} used</span>
                  <span>{ofText}</span>
                </div>
                <p className="mt-1 text-[12px] text-muted-foreground tabular-nums">{formatBytes(Math.max(0, (quota.max_bytes || 0) - (quota.used_bytes || 0)))} left</p>
                {warn && <p className="mt-3 text-[13px] text-destructive">Delete files in the Library, or upgrade your plan for more space.</p>}
              </>
            )}
          </PopoverContent>
        </Popover>
  );

  // In the website's strip: the same views as round icon buttons like the strip's own, and the storage ring at its foot
  if (stripSlot) {
    return createPortal(
      <>
        <div className="my-1 h-px w-6 shrink-0 bg-black/10 dark:bg-white/15" />
        {ITEMS.map((i) => {
          const active = view === i.id;
          return (
            <button
              key={i.id}
              type="button"
              title={i.label}
              aria-label={i.label}
              aria-current={active ? 'page' : undefined}
              onClick={() => onChange(i.id)}
              className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] transition-colors cursor-pointer ${
                active
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                  : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
              }`}
            >
              <i.icon className="size-[18px]" />
            </button>
          );
        })}
        <div className="w-11 shrink-0">{storageBlock}</div>
      </>,
      stripSlot,
    );
  }

  return (
    <div className="pointer-events-none relative h-full w-16 shrink-0">
      {/* Flush against the app sidebar (no gap). The nav's left 8px let the mouse through (pointer-events-none), so the
          app sidebar's drag/toggle handle under that strip keeps working and never opens this panel. */}
      <motion.nav
        aria-label="Library"
        initial={false}
        animate={{ width: (expanded ? EXPANDED : COLLAPSED) + 8 }}
        transition={{ type: 'tween', ease: [0.2, 0, 0, 1], duration: 0.2 }}
        className={`pointer-events-none absolute inset-y-0 left-0 z-40 flex overflow-hidden border-r border-sidebar-border bg-sidebar pl-2 text-sidebar-foreground transition-shadow duration-200 ${expanded ? 'rounded-r-xl shadow-xl' : ''}`}
      >
      <div onMouseEnter={onEnter} onMouseLeave={onLeave} className="pointer-events-auto flex min-w-0 flex-1 flex-col gap-0.5 px-1.5 py-3">
        {ITEMS.map((i) => btn(i.id, i.label, i.icon))}
        <div className="flex-1" />

        {/* Storage used, always shown (hidden only when nothing is known yet) */}
        {storageBlock}
      </div>
      </motion.nav>
    </div>
  );
}
