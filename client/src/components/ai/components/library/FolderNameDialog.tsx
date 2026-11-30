import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

// "Name your folder" (owner, 2026-11-30: "Add a folder must ask for the folder name, create the new folder and add the
// files inside it"). The same look as "Name your album": a round dark card, a folder picture, the name on one line with
// a blue line under it, and the button that goes on to pick the folder on the computer.

/** A folder, drawn here (our own picture) */
function FolderArt({ size = 132 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 132 132" aria-hidden="true">
      <defs>
        <linearGradient id="cg-folder-back" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f5b942" />
          <stop offset="1" stopColor="#e09a1f" />
        </linearGradient>
        <linearGradient id="cg-folder-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd56b" />
          <stop offset="1" stopColor="#f7b733" />
        </linearGradient>
        <filter id="cg-folder-shadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#000" floodOpacity="0.35" />
        </filter>
      </defs>
      <g filter="url(#cg-folder-shadow)">
        <path d="M16 34 a8 8 0 0 1 8 -8 h26 a8 8 0 0 1 6 2.7 l6 6.6 a8 8 0 0 0 6 2.7 h40 a8 8 0 0 1 8 8 v52 a8 8 0 0 1 -8 8 h-84 a8 8 0 0 1 -8 -8 z" fill="url(#cg-folder-back)" />
        <rect x="26" y="40" width="80" height="34" rx="4" fill="#ffffff" opacity="0.92" />
        <path d="M16 54 a8 8 0 0 1 8 -8 h84 a8 8 0 0 1 8 8 v44 a8 8 0 0 1 -8 8 h-84 a8 8 0 0 1 -8 -8 z" fill="url(#cg-folder-front)" />
      </g>
    </svg>
  );
}

interface Props {
  open: boolean;
  /** What is picked next: files (This PC's Add a folder) or a whole folder (the Gallery's Upload folder) */
  pick?: 'files' | 'folder';
  onSubmit: (name: string) => void;
  onClose: () => void;
}

export default function FolderNameDialog({ open, pick = 'files', onSubmit, onClose }: Props) {
  const [name, setName] = useState('');
  useEffect(() => { if (open) setName(''); }, [open]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open, onClose]);
  const ok = name.trim().length > 0;
  const round = 'flex size-10 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent cursor-pointer';

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="folder-name"
          className="cg-photos fixed inset-0 z-[10200] flex items-center justify-center bg-black/60 p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.form
            role="dialog" aria-modal="true" aria-label="Name your folder"
            onSubmit={(e) => { e.preventDefault(); if (ok) onSubmit(name.trim()); }}
            initial={{ opacity: 0, scale: 0.94, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="w-full max-w-[600px] rounded-[28px] border border-border bg-popover px-9 pb-9 pt-6 text-foreground shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <h2 className="min-w-0 flex-1 truncate text-[28px] font-semibold leading-9">Name your folder</h2>
              <button type="button" onClick={onClose} aria-label="Close" title="Close" className={`${round} -mr-3 bg-secondary`}><X className="size-5" /></button>
            </div>
            <div className="mt-6 flex justify-center"><FolderArt /></div>
            <div className="group mt-7">
              <input
                autoFocus
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
                placeholder="Folder name"
                aria-label="Folder name"
                data-no-ring
                className="w-full bg-transparent pb-2.5 text-center text-[20px] text-foreground outline-none placeholder:text-muted-foreground"
              />
              <div className="h-0.5 w-full rounded-full bg-black/20 dark:bg-white/20 transition-colors group-focus-within:bg-[var(--photos-blue-soft)] dark:group-focus-within:bg-[var(--photos-blue-soft)]" />
            </div>
            <p className="mt-4 text-center text-[14px] text-muted-foreground">
              {pick === 'folder'
                ? 'Next, pick the folder on your computer. Its files go inside this folder.'
                : 'Next, pick the files to put inside it (Ctrl+A picks every file in a folder).'}
            </p>
            <div className="mt-8 flex justify-center">
              <button
                type="submit"
                disabled={!ok}
                className="h-12 min-w-[96px] rounded-lg bg-primary px-6 text-[17px] font-semibold text-primary-foreground transition-[filter,opacity] hover:brightness-110 disabled:bg-secondary disabled:text-muted-foreground disabled:hover:brightness-100 cursor-pointer disabled:cursor-default"
              >
                Create folder
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
