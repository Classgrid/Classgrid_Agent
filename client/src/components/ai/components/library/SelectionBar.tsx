// Selection bar (Windows Photos style): takes the place of the title row while 1+ files are selected.
// Left: a pill with the actions; right: a pill with "N selected" and an X that clears the selection.
// Neutral theme tokens only: pill = --popover with --border, buttons hover --accent, count --muted-foreground.
import React, { useState } from 'react';
import { X, FolderPlus, Plus, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { fetchWithRescue } from '@/lib/rescue';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/marketing_ui/popover';
import type { Album } from './types';

export const selPill = 'pointer-events-auto flex h-11 items-center gap-0.5 rounded-full border border-border bg-popover px-2 text-popover-foreground shadow-sm';
export const selBtn =
  'flex h-9 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-medium text-popover-foreground transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-ring whitespace-nowrap';

export function SelectionButton({ icon: Icon, label, onClick, disabled }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" className={selBtn} onClick={onClick} disabled={disabled} title={label}>
      <Icon className="size-4" />
      {label}
    </button>
  );
}

/** Run fn over items, at most `parallel` at a time. Returns the items fn failed on (false or a throw). */
export async function runLimited<T>(items: T[], fn: (x: T) => Promise<boolean>, parallel = 4): Promise<T[]> {
  const failed: T[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const x = items[next++] as T;
      let ok = false;
      try { ok = await fn(x); } catch { ok = false; }
      if (!ok) failed.push(x);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, items.length) }, worker));
  return failed;
}

const J = { 'Content-Type': 'application/json' };

/** "Add to album", as Photos draws it (owner, 2026-11-29, from his recording): a "Choose album" card with a back arrow,
 *  "Create new album" first (it opens a name box right in the card, with Create and Cancel), then the albums with their
 *  covers. The files go into the album picked, or into the new album as it is made. */
export function AddToAlbumButton({ endpointPrefix, fileIds, onDone, trigger }: { endpointPrefix: string; fileIds: string[]; onDone?: () => void; trigger?: React.ReactElement }) {
  const base = `${endpointPrefix}/api/ai/library/albums`;
  const [open, setOpen] = useState(false);
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const n = fileIds.length;
  const load = async () => {
    setAlbums(null);
    try {
      const res = await fetchWithRescue(base, { credentials: 'include' });
      if (!res.ok) throw new Error();
      const d = await res.json();
      setAlbums(Array.isArray(d) ? d : d.albums || d.data || []);
    } catch {
      setAlbums([]);
      toast.error('Could not load albums');
    }
  };
  const finish = (albumName: string) => {
    toast.success(n === 1 ? `Added to ${albumName}` : `Added ${n} files to ${albumName}`);
    // (the Albums page, when it is open under the viewer, reads its albums again so the new files show)
    window.dispatchEvent(new Event('library:albums-changed'));
    setOpen(false);
    onDone?.();
  };
  const add = async (a: Album) => {
    if (busy) return;
    setBusy(true);
    const res = await fetchWithRescue(`${base}/${a._id}/files`, { method: 'POST', credentials: 'include', headers: J, body: JSON.stringify({ file_ids: fileIds }) }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) { toast.error('Could not add to the album'); return; }
    finish(a.name);
  };
  const create = async () => {
    const albumName = name.trim();
    if (!albumName || busy) return;
    setBusy(true);
    const res = await fetchWithRescue(base, { method: 'POST', credentials: 'include', headers: J, body: JSON.stringify({ name: albumName, file_ids: fileIds }) }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) { toast.error('Could not create the album'); return; }
    finish(albumName);
  };
  const row = 'flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-accent cursor-pointer disabled:cursor-default';
  const tile = 'flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-accent';
  return (
    <Popover open={open} onOpenChange={(o: boolean) => { setOpen(o); if (o) { setNaming(false); setName(''); load(); } }}>
      <PopoverTrigger asChild>
        {trigger ?? <button type="button" className={selBtn} title="Add to album"><FolderPlus className="size-4" />Add to album</button>}
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="cg-photos w-[320px] gap-1 rounded-2xl border border-white/[0.06] bg-popover p-3 text-popover-foreground shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 pb-2">
          <button type="button" onClick={() => setOpen(false)} aria-label="Back" title="Back" className="flex size-8 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent cursor-pointer"><ArrowLeft className="size-4" /></button>
          <p className="text-[17px] font-semibold">{n > 1 ? `Choose album for ${n} files` : 'Choose album'}</p>
        </div>
        <button type="button" className={`${row} ${naming ? 'bg-accent' : ''}`} onClick={() => setNaming(true)}>
          <span className={tile}><Plus className="size-5" /></span>
          <span className="text-[14px] font-medium">Create new album</span>
        </button>
        {naming && (
          <form onSubmit={(e) => { e.preventDefault(); void create(); }} className="px-1 pb-2 pt-3">
            <label className="text-[13px] font-medium text-muted-foreground" htmlFor="cg-new-album-name">Create new album</label>
            <input
              id="cg-new-album-name"
              autoFocus
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setNaming(false); }}
              placeholder="Album name"
              className="mt-1.5 h-9 w-full rounded-md border border-white/10 bg-background px-3 text-[14px] text-foreground outline-none placeholder:text-muted-foreground focus:border-[var(--photos-blue-soft)]"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button type="submit" disabled={!name.trim() || busy} className="h-8 rounded-md bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:bg-accent disabled:text-muted-foreground cursor-pointer disabled:cursor-default">Create</button>
              <button type="button" onClick={() => setNaming(false)} className="h-8 rounded-md bg-accent px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-white/[0.12] cursor-pointer">Cancel</button>
            </div>
          </form>
        )}
        <div className="max-h-[280px] overflow-y-auto">
          {albums === null ? (
            <p className="px-2 py-3 text-[13px] text-muted-foreground">Loading albums...</p>
          ) : albums.map((a) => (
            <button key={a._id} type="button" className={row} disabled={busy} onClick={() => add(a)}>
              <span className={tile}>{a.cover_url ? <img src={a.cover_url} alt="" draggable={false} className="size-full object-cover" /> : <FolderPlus className="size-5 text-muted-foreground" />}</span>
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-medium">{a.name}</span>
                <span className="block text-[12px] text-muted-foreground">{a.file_count ?? a.file_ids?.length ?? 0} {(a.file_count ?? a.file_ids?.length ?? 0) === 1 ? 'item' : 'items'}</span>
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

interface Props {
  count: number;
  onClear: () => void;
  /** the action buttons (SelectionButton, AddToAlbumButton) */
  children: React.ReactNode;
  className?: string;
}

export default function SelectionBar({ count, onClear, children, className = '' }: Props) {
  return (
    <div className={`flex w-full min-w-0 items-center justify-between gap-3 ${className}`} role="toolbar" aria-label="Selected files">
      <div className={`${selPill} min-w-0 overflow-x-auto [scrollbar-width:none]`}>{children}</div>
      <div className={`${selPill} shrink-0 pl-4`}>
        <span className="text-sm font-medium tabular-nums text-muted-foreground" aria-live="polite">{count} selected</span>
        <button type="button" onClick={onClear} aria-label="Clear selection" title="Clear selection (Esc)" className="ml-1 flex size-9 items-center justify-center rounded-full text-popover-foreground transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
