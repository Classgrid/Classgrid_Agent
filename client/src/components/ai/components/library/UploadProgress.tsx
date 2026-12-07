import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, CloudUpload, TriangleAlert, X } from 'lucide-react';

// The upload's own state (owner, 2026-11-29: "make an uploaded state for it, like a bar"): a card at the bottom right
// while files go up, Photos' import style: how many of how many, the file going now, a blue bar, the files a folder
// left out (code and the like), then "N files uploaded" with a tick for a few seconds.
export interface UploadState {
  total: number;
  done: number;
  failed: number;
  skipped: number;
  /** The file going up now */
  current: string;
  bytesTotal: number;
  bytesDone: number;
  finished: boolean;
  /**
   * Why files were not uploaded: one entry per kind of reason, with how many files it stopped. `text` is the
   * server's own sentence; '' for files that failed with no reason from the server (those come last).
   */
  reasons?: { text: string; count: number }[];
}

const filesText = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;

export default function UploadProgress({ state, onClose, formatBytes }: { state: UploadState | null; onClose: () => void; formatBytes: (n: number) => string }) {
  const pct = state ? Math.round(state.bytesTotal ? (state.bytesDone / state.bytesTotal) * 100 : (state.done / Math.max(1, state.total)) * 100) : 0;
  const ok = state ? state.done - state.failed : 0;
  // Why files failed (owner, 2026-12-08: "why 12 got skipped, tell me"; the card gave no reason when the files failed
  // for different reasons). One reason for every failed file: its sentence. More than one: a line for each, with how
  // many files it stopped, and a last line for the files the server gave no reason for.
  const said = state?.reasons?.filter(r => r.text) ?? [];
  const unsaid = state?.reasons?.filter(r => !r.text).reduce((n, r) => n + r.count, 0) ?? 0;
  const oneReason = said.length === 1 && !unsaid ? said[0]?.text : '';
  const manyReasons = said.length > 0 && !oneReason;
  return (
    <AnimatePresence>
      {state && (
        <motion.div
          key="upload"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          className="pointer-events-auto absolute bottom-5 right-[88px] z-40 w-[360px] rounded-2xl border border-white/[0.06] bg-popover p-4 text-popover-foreground shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full ${state.finished ? (state.failed ? 'bg-amber-500/15 text-amber-500' : 'bg-[var(--photos-blue-soft)]/15 text-[var(--photos-blue-soft)]') : 'bg-primary/15 text-[var(--photos-blue-soft)]'}`}>
              {state.finished ? (state.failed ? <TriangleAlert className="size-[18px]" /> : <Check className="size-[18px]" strokeWidth={2.6} />) : <CloudUpload className="size-[18px]" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold leading-5">
                {state.finished
                  ? state.failed
                    ? `${ok} of ${state.total} uploaded`
                    : `${state.total} ${state.total === 1 ? 'file' : 'files'} uploaded`
                  : `Uploading ${Math.min(state.done + 1, state.total)} of ${state.total}`}
              </p>
              <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                {state.finished
                  ? state.failed ? `${state.failed} could not be uploaded` : 'They are in your Library now'
                  : state.current}
              </p>
              {state.finished && !!state.failed && !!oneReason && (
                <p className="mt-1.5 text-[13px] leading-[18px] text-muted-foreground">{oneReason}</p>
              )}
              {state.finished && !!state.failed && manyReasons && (
                <div className="mt-1.5 max-h-44 space-y-1 overflow-y-auto text-[13px] leading-[18px] text-muted-foreground">
                  {said.map((r, i) => (
                    <p key={i}><span className="font-medium text-foreground tabular-nums">{filesText(r.count)}:</span> {r.text}</p>
                  ))}
                  {unsaid > 0 && (
                    <p><span className="font-medium text-foreground tabular-nums">{filesText(unsaid)}:</span> could not be uploaded (no reason was given)</p>
                  )}
                </div>
              )}
            </div>
            <button type="button" onClick={onClose} aria-label={state.finished ? 'Close' : 'Hide'} title={state.finished ? 'Close' : 'Hide (the upload goes on)'} className="-mr-1 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer">
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
            <motion.div
              className={`h-full rounded-full ${state.finished && state.failed ? 'bg-amber-500' : 'bg-[var(--photos-blue-soft)]'}`}
              initial={false}
              animate={{ width: `${state.finished ? 100 : Math.max(3, pct)}%` }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[12px] text-muted-foreground tabular-nums">
            <span>{formatBytes(state.bytesDone)} of {formatBytes(state.bytesTotal)}</span>
            {state.skipped > 0 && <span title="Code, programs, archives and hidden files are not put in the Library">{state.skipped} skipped (not photos, videos or documents)</span>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
