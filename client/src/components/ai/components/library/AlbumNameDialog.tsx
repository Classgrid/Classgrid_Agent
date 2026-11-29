import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, X } from 'lucide-react';
import { ALBUM_ICONS, albumIcon } from './albumIcons';

// "Name your album", in the Windows Photos look (owner, 2026-11-29): a round dark card, a back arrow when it was opened
// from another step, a close button, a picture of an album book, the name typed on one line with a blue line under it,
// and the button that makes it. Used by Albums (New album, Create album, Rename) and by Add to album's "New album".

/** An album book, drawn here (our own picture): a spiral notebook with a photo, a heart and a star on its cover */
export function AlbumArt({ size = 132 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 132 132" aria-hidden="true">
      <defs>
        <linearGradient id="cg-album-cover" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6a8d8" />
          <stop offset="0.55" stopColor="#c58cf5" />
          <stop offset="1" stopColor="#ff9a6b" />
        </linearGradient>
        <linearGradient id="cg-album-photo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fd3ff" />
          <stop offset="1" stopColor="#5aa9ff" />
        </linearGradient>
        <filter id="cg-album-shadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#000" floodOpacity="0.35" />
        </filter>
      </defs>
      <g filter="url(#cg-album-shadow)">
        <rect x="30" y="18" width="78" height="96" rx="12" fill="#7d5ad6" />
        <rect x="26" y="16" width="78" height="96" rx="12" fill="url(#cg-album-cover)" />
        <rect x="40" y="30" width="50" height="40" rx="7" fill="url(#cg-album-photo)" />
        <path d="M40 62 l13 -12 l10 9 l8 -6 l19 15 v2 a7 7 0 0 1 -7 7 h-36 a7 7 0 0 1 -7 -7 z" fill="#3f8f5a" opacity="0.9" />
        <circle cx="78" cy="40" r="5" fill="#ffe27a" />
        <path d="M52 88 c-4 -6 -12 -4 -11 3 c1 6 11 11 11 11 s10 -5 11 -11 c1 -7 -7 -9 -11 -3 z" fill="#5bd26a" />
        <path d="M84 80 l3.2 6.6 7.2 1 -5.2 5.1 1.2 7.2 -6.4 -3.4 -6.4 3.4 1.2 -7.2 -5.2 -5.1 7.2 -1 z" fill="#ffc83d" />
        {[28, 44, 60, 76, 92].map((y) => (
          <g key={y}>
            <rect x="18" y={y} width="16" height="6" rx="3" fill="#d9d9e3" />
            <rect x="18" y={y} width="16" height="3" rx="1.5" fill="#ffffff" opacity="0.7" />
          </g>
        ))}
      </g>
    </svg>
  );
}

interface Props {
  open: boolean;
  /** "Name your album", "Rename album" */
  title: string;
  initial?: string;
  /** The album's icon so far (Rename) */
  initialIcon?: string;
  /** The button: "Create album", "Save" */
  cta: string;
  onSubmit: (name: string, icon: string) => void;
  onClose: () => void;
  /** Opened from another step (Add to album): an arrow back to it */
  onBack?: () => void;
}

export default function AlbumNameDialog({ open, title, initial = '', initialIcon = '', cta, onSubmit, onClose, onBack }: Props) {
  const [name, setName] = useState(initial);
  // (the icon picked for the album, so it is known at a glance: owner, 2026-11-30)
  const [icon, setIcon] = useState(initialIcon);
  useEffect(() => { if (open) { setName(initial); setIcon(initialIcon); } }, [open, initial, initialIcon]);
  const Picked = albumIcon(icon);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open, onClose]);
  const ok = name.trim().length > 0 && (name.trim() !== initial.trim() || icon !== initialIcon);
  const round = 'flex size-10 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent cursor-pointer';

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="album-name"
          className="cg-photos fixed inset-0 z-[10200] flex items-center justify-center bg-black/60 p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.form
            role="dialog" aria-modal="true" aria-label={title}
            onSubmit={(e) => { e.preventDefault(); if (ok) onSubmit(name.trim(), icon); }}
            initial={{ opacity: 0, scale: 0.94, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="w-full max-w-[600px] rounded-[28px] border border-border bg-popover px-9 pb-9 pt-6 text-foreground shadow-2xl"
          >
            <div className="flex items-center gap-3">
              {onBack && <button type="button" onClick={onBack} aria-label="Back" title="Back" className={`${round} -ml-3`}><ArrowLeft className="size-5" /></button>}
              <h2 className="min-w-0 flex-1 truncate text-[28px] font-semibold leading-9">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Close" title="Close" className={`${round} -mr-3 bg-secondary`}><X className="size-5" /></button>
            </div>
            <div className="mt-6 flex justify-center">
              {Picked ? (
                <span className="flex size-[132px] items-center justify-center rounded-[28px] bg-accent text-[var(--photos-blue-soft)]"><Picked className="size-16" strokeWidth={1.6} /></span>
              ) : <AlbumArt />}
            </div>
            <div className="group mt-7">
              <input
                autoFocus
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                onFocus={(e) => e.currentTarget.select()}
                placeholder="Album name"
                aria-label="Album name"
                data-no-ring
                className="w-full bg-transparent pb-2.5 text-center text-[20px] text-foreground outline-none placeholder:text-muted-foreground"
              />
              {/* (the line under the name: grey, blue while typing, like Photos) */}
              <div className="h-0.5 w-full rounded-full bg-black/20 dark:bg-white/20 transition-colors group-focus-within:bg-[var(--photos-blue-soft)] dark:group-focus-within:bg-[var(--photos-blue-soft)]" />
            </div>
            {/* The album's icon: one of ALBUM_ICONS, or none (the same one again takes it off) */}
            <div role="radiogroup" aria-label="Album icon" className="mt-6 grid max-h-[188px] grid-cols-10 gap-1.5 overflow-y-auto">
              {ALBUM_ICONS.map(({ key, label, icon: Ico }) => {
                const on = icon === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={label}
                    title={label}
                    data-no-ring
                    onClick={() => setIcon(on ? '' : key)}
                    className={`flex aspect-square items-center justify-center rounded-xl transition-colors cursor-pointer ${on ? 'bg-[var(--photos-blue-soft)] text-white' : 'text-foreground hover:bg-accent'}`}
                  >
                    <Ico className="size-5" />
                  </button>
                );
              })}
            </div>
            <div className="mt-8 flex justify-center">
              <button
                type="submit"
                disabled={!ok}
                className="h-12 min-w-[96px] rounded-lg bg-primary px-6 text-[17px] font-semibold text-primary-foreground transition-[filter,opacity] hover:brightness-110 disabled:bg-secondary disabled:text-muted-foreground disabled:hover:brightness-100 cursor-pointer disabled:cursor-default"
              >
                {cta}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
