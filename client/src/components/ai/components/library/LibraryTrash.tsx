// The Recycle bin (AI-generated files you deleted): restore one, delete one for good, restore all, or delete all (empty
// it). Each file is deleted for good 30 days after it was deleted (the server clears them,
// controllers/ai-library.controller.js). Files you uploaded never come here: they are deleted right away (owner, 2026-11-19).
// Look: Settings pages (h2 text-xl semibold title, 13px muted description), "Restore all" and "Delete all" pills on the
// right (--secondary, hover --accent), then a grid of big tiles (3 per row, 4px gap). Every tile is LibraryTileContent
// (real photo, video frame that plays on hover, PDF first page, or a type tile; it lazy-loads by itself). Hovering a tile
// shows info, restore and delete buttons at its bottom right (--popover/90 with --border); info opens a --card box.
import React, { useState, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Trash2, RotateCcw, Info, Check } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/marketing_ui/skeleton';
import { DangerConfirmDialog } from '@/components/marketing_ui/danger-confirm-dialog';
import { fetchWithRescue } from '@/lib/rescue';
import { LibraryTileContent } from './GalleryGrid';
import SelectionBar, { SelectionButton, runLimited } from './SelectionBar';
import type { LibraryFile } from './types';

const TRASH_DAYS = 30;
const RESTORE_PARALLEL = 4;

interface Props {
  endpointPrefix: string;
  formatBytes: (b: number) => string;
  onBack: () => void;
}

export default function LibraryTrash({ endpointPrefix, formatBytes }: Props) {
  const [items, setItems] = useState<LibraryFile[] | null>(null);
  const [forever, setForever] = useState<LibraryFile | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [restoringAll, setRestoringAll] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  // Multi-select (Photos style), its own selection: Restore and Delete forever for the selected files
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [batchForever, setBatchForever] = useState(false);
  const anchor = React.useRef<string | null>(null);
  const selecting = selected.size > 0;
  const clearSel = useCallback(() => { anchor.current = null; setSelected((s) => (s.size ? new Set() : s)); }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library?trash=1&sort=newest`, { credentials: 'include' });
      const data = res.ok ? await res.json() : null;
      const list: LibraryFile[] = data?.files || [];
      list.sort((a, b) => String(b.deleted_at || '').localeCompare(String(a.deleted_at || '')));
      setItems(list);
    } catch {
      setItems([]);
      toast.error('Could not load the Recycle bin.');
    }
  }, [endpointPrefix]);
  useEffect(() => { load(); }, [load]);

  const daysLeft = (f: LibraryFile) => {
    const at = new Date(f.deleted_at || f.created_at).getTime();
    return Math.max(0, Math.ceil(TRASH_DAYS - (Date.now() - at) / 86400000));
  };

  const restoreOne = (f: LibraryFile) =>
    fetchWithRescue(`${endpointPrefix}/api/ai/library/${f._id}/restore`, { method: 'POST', credentials: 'include' })
      .then((r) => !!r?.ok)
      .catch(() => false);

  const restore = async (f: LibraryFile) => {
    setItems((l) => (l || []).filter((x) => x._id !== f._id));
    const ok = await restoreOne(f);
    if (!ok) { toast.error('Could not restore the file.'); load(); return; }
    toast.success('Restored to your Library');
  };

  // Restore all: the per-item restore endpoint, at most RESTORE_PARALLEL at a time, then reload the list.
  const restoreAll = async () => {
    const list = items || [];
    if (!list.length || restoringAll) return;
    setRestoringAll(true);
    let next = 0;
    let failed = 0;
    const worker = async () => {
      while (next < list.length) {
        const f = list[next++];
        if (f && !(await restoreOne(f))) failed++;
      }
    };
    await Promise.all(Array.from({ length: Math.min(RESTORE_PARALLEL, list.length) }, worker));
    await load();
    setRestoringAll(false);
    const ok = list.length - failed;
    if (failed) toast.error(`Restored ${ok} of ${list.length} files. ${failed} could not be restored.`);
    else toast.success(`Restored ${ok} file${ok === 1 ? '' : 's'} to your Library`);
  };

  const deleteForever = async () => {
    if (!forever) return;
    const target = forever;
    setBusy(true);
    const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/${target._id}`, { method: 'DELETE', credentials: 'include' }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { toast.error('Could not delete the file.'); return; }
    setItems((l) => (l || []).filter((x) => x._id !== target._id));
    setForever(null);
    toast.success('Deleted for good');
  };

  const emptyAll = async () => {
    setBusy(true);
    const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/trash`, { method: 'DELETE', credentials: 'include' }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { toast.error('Could not empty the Recycle bin.'); return; }
    setItems([]);
    setEmptying(false);
    toast.success('Recycle bin emptied');
  };

  // files that leave the list leave the selection
  useEffect(() => {
    setSelected((prev) => {
      if (!prev.size) return prev;
      const ids = new Set((items || []).map((f) => f._id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => { if (ids.has(id)) next.add(id); else changed = true; });
      return changed ? next : prev;
    });
  }, [items]);

  const toggleSel = (f: LibraryFile, e: React.MouseEvent | React.KeyboardEvent) => {
    const list = items || [];
    const from = anchor.current;
    setSelected((prev) => {
      const next = new Set(prev);
      if (e.shiftKey && from && from !== f._id) {
        const a = list.findIndex((x) => x._id === from);
        const b = list.findIndex((x) => x._id === f._id);
        if (a >= 0 && b >= 0) {
          for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(list[i]!._id);
          return next;
        }
      }
      if (next.has(f._id)) next.delete(f._id); else next.add(f._id);
      return next;
    });
    anchor.current = f._id;
  };

  // Ctrl+A selects all, Esc clears (not while a dialog is open or typing)
  useEffect(() => {
    if (forever || emptying || batchForever) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'Escape' && selected.size) { e.preventDefault(); clearSel(); }
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A') && items?.length) {
        e.preventDefault();
        setSelected(new Set(items.map((f) => f._id)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [forever, emptying, batchForever, selected, items, clearSel]);

  const selectedItems = (items || []).filter((f) => selected.has(f._id));

  // Restore the selection: the per-file restore endpoint, RESTORE_PARALLEL at a time, one toast
  const restoreSelected = async () => {
    const list = selectedItems;
    if (!list.length || busy) return;
    const ids = new Set(list.map((f) => f._id));
    setItems((l) => (l || []).filter((x) => !ids.has(x._id)));
    clearSel();
    setBusy(true);
    const failed = await runLimited(list, restoreOne, RESTORE_PARALLEL);
    setBusy(false);
    const ok = list.length - failed.length;
    if (failed.length) { toast.error(`Restored ${ok} of ${list.length} files. ${failed.length} could not be restored.`); load(); }
    else toast.success(`Restored ${ok} file${ok === 1 ? '' : 's'} to your Library`);
  };

  // Delete the selection for good (asked once in the batch dialog): DELETE per file, RESTORE_PARALLEL at a time
  const deleteSelectedForever = async () => {
    const list = selectedItems;
    if (!list.length) return;
    setBusy(true);
    const failed = await runLimited(list, (f) =>
      fetchWithRescue(`${endpointPrefix}/api/ai/library/${f._id}`, { method: 'DELETE', credentials: 'include' }).then((r) => !!r?.ok).catch(() => false),
      RESTORE_PARALLEL);
    setBusy(false);
    setBatchForever(false);
    const gone = new Set(list.filter((f) => !failed.includes(f)).map((f) => f._id));
    setItems((l) => (l || []).filter((x) => !gone.has(x._id)));
    clearSel();
    const ok = gone.size;
    if (failed.length) toast.error(`Deleted ${ok} of ${list.length} files. ${failed.length} could not be deleted.`);
    else toast.success(`Deleted ${ok} file${ok === 1 ? '' : 's'} for good`);
  };

  const count = items?.length || 0;
  const pill = 'flex h-9 items-center gap-2 rounded-full border border-border bg-secondary px-4 text-sm font-medium text-secondary-foreground transition-colors enabled:hover:bg-accent enabled:hover:text-accent-foreground cursor-pointer disabled:cursor-default disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring whitespace-nowrap';
  const tileBtn = 'flex size-8 items-center justify-center rounded-full border border-border bg-popover/90 text-popover-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-background text-foreground [scrollbar-width:thin]">
      <div className="flex w-full flex-col pl-2 pr-12 pb-10">
        {selecting ? (
          <div className="sticky top-0 z-30 flex min-h-[72px] items-center pb-3 pt-4">
            <SelectionBar count={selected.size} onClear={clearSel}>
              <SelectionButton icon={RotateCcw} label="Restore" onClick={restoreSelected} disabled={busy || restoringAll} />
              <SelectionButton icon={Trash2} label="Delete forever" onClick={() => setBatchForever(true)} disabled={busy || restoringAll} />
            </SelectionBar>
          </div>
        ) : (
        <div className="flex items-start justify-between gap-4 pb-5 pt-4">
          <div className="min-w-0">
            <h2 className="[font-family:inherit] truncate text-xl font-semibold text-foreground">Recycle bin</h2>
            <p className="mt-1 text-[13px] text-muted-foreground">
              AI-generated files you delete stay here for {TRASH_DAYS} days, then they're deleted for good. Files you uploaded are deleted right away.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={restoreAll} disabled={!count || restoringAll || busy} className={pill}>
              <RotateCcw className={`size-4 ${restoringAll ? 'animate-spin [animation-direction:reverse]' : ''}`} />
              {restoringAll ? 'Restoring...' : 'Restore all'}
            </button>
            <button type="button" onClick={() => setEmptying(true)} disabled={!count || restoringAll || busy} className={pill}>
              <Trash2 className="size-4" />
              Delete all
            </button>
          </div>
        </div>
        )}

        {items === null ? (
          <div className="grid grid-cols-3 gap-1">
            {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="aspect-[4/3] w-full rounded-[4px]" />)}
          </div>
        ) : !items.length ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-card px-5 py-12 text-center">
            <span className="flex size-10 items-center justify-center rounded-lg bg-muted"><Trash2 className="size-5 text-foreground" /></span>
            <h3 className="[font-family:inherit] mt-4 text-[15px] font-medium text-foreground">The Recycle bin is empty</h3>
            <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">AI-generated files you delete show up here for {TRASH_DAYS} days.</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1">
            <AnimatePresence initial={false}>
              {items.map((f) => {
                const left = daysLeft(f);
                const showInfo = infoId === f._id && !selecting;
                const sel = selected.has(f._id);
                return (
                  <motion.div
                    key={f._id}
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ duration: 0.18 }}
                    role={selecting ? 'button' : undefined}
                    tabIndex={selecting ? 0 : undefined}
                    aria-pressed={selecting ? sel : undefined}
                    onClick={(e) => { if (selecting || e.ctrlKey || e.metaKey || e.shiftKey) { e.preventDefault(); toggleSel(f, e); } }}
                    onKeyDown={(e) => { if (selecting && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleSel(f, e); } }}
                    className={`group relative aspect-[4/3] overflow-hidden rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-ring ${sel ? 'bg-background' : 'bg-muted'} ${selecting ? 'cursor-pointer' : ''}`}
                  >
                    {/* (selected: the picture steps in and gets a --primary ring, like Photos) */}
                    <div className={`absolute inset-0 rounded-[4px] transition-transform duration-150 ${sel ? 'scale-[0.92] ring-2 ring-primary ring-offset-2 ring-offset-background' : ''}`}>
                      <div className="absolute inset-0 overflow-hidden rounded-[4px]">
                        <LibraryTileContent file={f} />
                      </div>
                    </div>
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={sel ? 'Unselect' : 'Select'}
                      title={sel ? 'Unselect' : 'Select'}
                      onClick={(e) => { e.stopPropagation(); toggleSel(f, e); }}
                      className={`absolute right-2 top-2 z-10 flex size-6 items-center justify-center rounded-full border-2 border-white shadow transition-opacity duration-150 cursor-pointer ${
                        sel ? 'bg-primary text-primary-foreground opacity-100' : `bg-black/20 text-transparent hover:bg-black/35 ${selecting ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`
                      }`}
                    >
                      <Check className="size-3.5" strokeWidth={3} />
                    </button>

                    {/* hover shade, the info box (name, days left, size) and the action buttons */}
                    {!selecting && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/45 to-transparent opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100" />}
                    {showInfo && (
                      <div className="pointer-events-none absolute inset-x-2 bottom-12 rounded-xl border border-border bg-card/95 px-3 py-2 text-card-foreground shadow-md">
                        <p className="truncate text-[13px] font-medium" title={f.original_name}>{f.original_name}</p>
                        <p className="text-[12px] text-muted-foreground tabular-nums">
                          {left} day{left === 1 ? '' : 's'} left · {formatBytes(f.size_bytes)}
                          {f.deleted_at ? ` · deleted ${new Date(f.deleted_at).toLocaleDateString()}` : ''}
                        </p>
                      </div>
                    )}
                    {!selecting && <div className={`absolute bottom-2 right-2 flex items-center gap-1 transition-opacity ${showInfo ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'}`}>
                      <button type="button" onClick={() => setInfoId(showInfo ? null : f._id)} title="Info" aria-label="Info" aria-pressed={showInfo} className={showInfo ? `${tileBtn} ring-1 ring-foreground/40` : tileBtn}>
                        <Info className="size-[18px]" />
                      </button>
                      <button type="button" onClick={() => restore(f)} disabled={restoringAll} title="Restore" aria-label="Restore" className={tileBtn}>
                        <RotateCcw className="size-[18px]" />
                      </button>
                      <button type="button" onClick={() => setForever(f)} disabled={restoringAll} title="Delete forever" aria-label="Delete forever" className={tileBtn}>
                        <Trash2 className="size-[18px]" />
                      </button>
                    </div>}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>

      <DangerConfirmDialog
        open={!!forever}
        onOpenChange={(o) => { if (!o && !busy) setForever(null); }}
        title="Delete forever?"
        description={forever ? `"${forever.original_name}"` : undefined}
        warningMessage="This file is deleted for good. This can't be undone."
        actionLabel="Delete forever"
        isLoading={busy}
        onConfirm={deleteForever}
      />
      <DangerConfirmDialog
        open={batchForever}
        onOpenChange={(o) => { if (!o && !busy) setBatchForever(false); }}
        title={`Delete ${selectedItems.length} file${selectedItems.length === 1 ? '' : 's'} forever?`}
        description={`${selectedItems.length} selected file${selectedItems.length === 1 ? '' : 's'}`}
        warningMessage="These files are deleted for good. This can't be undone."
        actionLabel="Delete forever"
        isLoading={busy}
        onConfirm={deleteSelectedForever}
      />
      <DangerConfirmDialog
        open={emptying}
        onOpenChange={(o) => { if (!busy) setEmptying(o); }}
        title="Delete everything in the Recycle bin?"
        description={`${count} file${count === 1 ? '' : 's'}`}
        warningMessage="Every file in the Recycle bin is deleted for good. This can't be undone."
        actionLabel="Delete all"
        isLoading={busy}
        onConfirm={emptyAll}
      />
    </div>
  );
}
