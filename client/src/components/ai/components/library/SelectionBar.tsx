// Selection bar (Windows Photos style): takes the place of the title row while 1+ files are selected.
// Left: a pill with the actions; right: a pill with "N selected" and an X that clears the selection.
// Neutral theme tokens only: pill = --popover with --border, buttons hover --accent, count --muted-foreground.
import React, { useState } from 'react';
import { X, FolderPlus } from 'lucide-react';
import { toast } from 'sonner';
import { fetchWithRescue } from '@/lib/rescue';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/marketing_ui/dropdown-menu';
import { IconTile, menuCard, menuItem, menuLabel } from './CreateUploadMenu';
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

/** "Add to album": lists the albums when opened (GET /albums) and adds the files with POST /albums/:id/files. */
export function AddToAlbumButton({ endpointPrefix, fileIds, onDone, trigger }: { endpointPrefix: string; fileIds: string[]; onDone?: () => void; trigger?: React.ReactElement }) {
  const base = `${endpointPrefix}/api/ai/library/albums`;
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const load = async () => {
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
  const add = async (a: Album) => {
    const n = fileIds.length;
    const res = await fetchWithRescue(`${base}/${a._id}/files`, { method: 'POST', credentials: 'include', headers: J, body: JSON.stringify({ file_ids: fileIds }) }).catch(() => null);
    if (!res || !res.ok) { toast.error('Could not add to the album'); return; }
    toast.success(n === 1 ? `Added to ${a.name}` : `Added ${n} files to ${a.name}`);
    onDone?.();
  };
  return (
    <DropdownMenu onOpenChange={(o: boolean) => { if (o) load(); }}>
      <DropdownMenuTrigger asChild>
        {trigger ?? <button type="button" className={selBtn} title="Add to album"><FolderPlus className="size-4" />Add to album</button>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className={`max-h-[320px] w-[240px] overflow-y-auto ${menuCard}`}>
        <div className={menuLabel}>{fileIds.length > 1 ? `Add ${fileIds.length} files to` : 'Add to album'}</div>
        {albums === null ? (
          <div className="px-2.5 py-2 text-[13px] text-muted-foreground">Loading...</div>
        ) : !albums.length ? (
          <div className="px-2.5 py-2 text-[13px] text-muted-foreground">No albums yet. Make one in Albums.</div>
        ) : albums.map((a) => (
          <DropdownMenuItem key={a._id} className={menuItem} onClick={() => add(a)}>
            <IconTile icon={FolderPlus} />
            <span className="truncate">{a.name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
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
