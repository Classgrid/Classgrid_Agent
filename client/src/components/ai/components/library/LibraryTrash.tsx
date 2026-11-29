// The Recycle bin (AI-generated files you deleted): restore one, delete one for good, or empty it. Each file is deleted for
// good 30 days after it was deleted (the server clears them, controllers/ai-library.controller.js). Files you uploaded
// never come here: they are deleted right away (owner, 2026-11-19).
// Layout from the Photos frames: big title with the action pill on the right (like "This PC" + "Add a folder"),
// then a tile grid (tiles 281px at 1918 wide = 187px here, 4px gap, small radius) with the days left on each tile.
import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Search, Trash2, RotateCcw, File as FileIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/marketing_ui/skeleton';
import { DangerConfirmDialog } from '@/components/marketing_ui/danger-confirm-dialog';
import { fetchWithRescue } from '@/lib/rescue';
import type { LibraryFile } from './types';

const TRASH_DAYS = 30;

interface Props {
  endpointPrefix: string;
  formatBytes: (b: number) => string;
  onBack: () => void;
}

export default function LibraryTrash({ endpointPrefix, formatBytes, onBack }: Props) {
  const [items, setItems] = useState<LibraryFile[] | null>(null);
  const [search, setSearch] = useState('');
  const [forever, setForever] = useState<LibraryFile | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library?trash=1&sort=newest`, { credentials: 'include' });
      const data = res.ok ? await res.json() : null;
      const list: LibraryFile[] = data?.files || [];
      list.sort((a, b) => String(b.deleted_at || '').localeCompare(String(a.deleted_at || '')));
      setItems(list);
    } catch {
      setItems([]);
      toast.error('Could not load the Trash.');
    }
  }, [endpointPrefix]);
  useEffect(() => { load(); }, [load]);

  const daysLeft = (f: LibraryFile) => {
    const at = new Date(f.deleted_at || f.created_at).getTime();
    return Math.max(0, Math.ceil(TRASH_DAYS - (Date.now() - at) / 86400000));
  };

  const restore = async (f: LibraryFile) => {
    setItems((l) => (l || []).filter((x) => x._id !== f._id));
    const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/${f._id}/restore`, { method: 'POST', credentials: 'include' }).catch(() => null);
    if (!res?.ok) { toast.error('Could not restore the file.'); load(); return; }
    toast.success('Restored to your Library');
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
    if (!res?.ok) { toast.error('Could not empty the Trash.'); return; }
    setItems([]);
    setEmptying(false);
    toast.success('Trash emptied');
  };

  const shown = (items || []).filter((f) => f.original_name.toLowerCase().includes(search.toLowerCase()));
  const count = items?.length || 0;

  return (
    <div className="flex flex-col h-full bg-background text-foreground overflow-y-auto">
      <div className="w-full px-6 pt-4 pb-6 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={onBack} title="Back" aria-label="Back"
              className="size-10 shrink-0 rounded-full flex items-center justify-center hover:bg-accent transition-colors cursor-pointer">
              <ArrowLeft className="size-5" />
            </button>
            <h1 className="text-[42px] leading-none font-bold tracking-tight truncate">Recycle bin</h1>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="relative hidden sm:block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input type="text" placeholder="Search trash" value={search} onChange={(e) => setSearch(e.target.value)}
                className="pl-9 pr-4 h-11 bg-accent/50 hover:bg-accent focus:bg-accent rounded-full border border-border/50 focus:outline-none focus:ring-1 focus:ring-ring w-[220px] text-sm transition-colors" />
            </div>
            <button type="button" onClick={() => setEmptying(true)} disabled={!count}
              className="h-11 px-5 rounded-full text-sm font-semibold flex items-center gap-2 bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40 cursor-pointer disabled:cursor-default whitespace-nowrap">
              <Trash2 className="size-4" />Empty Trash
            </button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          AI-generated files you delete stay here for {TRASH_DAYS} days, then they're deleted for good. Files you uploaded are deleted right away.
        </p>

        {items === null ? (
          <div className="grid gap-1 [grid-template-columns:repeat(auto-fill,minmax(187px,1fr))]">
            {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="aspect-square w-full rounded-md" />)}
          </div>
        ) : !shown.length ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 bg-accent rounded-full flex items-center justify-center mb-4">
              <Trash2 className="w-7 h-7 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-medium mb-1">{search ? 'Nothing matches' : 'Trash is empty'}</h3>
            <p className="text-muted-foreground text-sm max-w-sm">{search ? 'No file in the Trash has that name.' : 'AI-generated files you delete show up here for 30 days.'}</p>
          </div>
        ) : (
          <div className="grid gap-1 [grid-template-columns:repeat(auto-fill,minmax(187px,1fr))]">
            {shown.map((f) => {
              const left = daysLeft(f);
              return (
                <div key={f._id} className="group relative aspect-square overflow-hidden rounded-md bg-accent">
                  {f.file_type === 'image'
                    ? <img src={f.thumbnail_url || f.cdn_url} alt={f.original_name} className="absolute inset-0 w-full h-full object-cover" draggable={false} />
                    : <div className="absolute inset-0 flex items-center justify-center"><FileIcon className="size-8 text-muted-foreground" /></div>}
                  <div className="absolute inset-x-0 bottom-0 px-2.5 pt-8 pb-2 bg-gradient-to-t from-black/70 to-transparent text-white pointer-events-none">
                    <p className="text-[12px] font-medium truncate" title={f.original_name}>{f.original_name}</p>
                    <p className="text-[11px] text-white/80">{left} day{left === 1 ? '' : 's'} left · {formatBytes(f.size_bytes)}</p>
                  </div>
                  <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    <button type="button" onClick={() => restore(f)} title="Restore" aria-label="Restore"
                      className="size-8 rounded-full bg-background/85 backdrop-blur-md text-foreground hover:bg-background flex items-center justify-center cursor-pointer">
                      <RotateCcw className="size-4" />
                    </button>
                    <button type="button" onClick={() => setForever(f)} title="Delete forever" aria-label="Delete forever"
                      className="size-8 rounded-full bg-background/85 backdrop-blur-md text-red-500 hover:bg-background flex items-center justify-center cursor-pointer">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              );
            })}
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
        open={emptying}
        onOpenChange={(o) => { if (!busy) setEmptying(o); }}
        title="Empty the Trash?"
        description={`${count} file${count === 1 ? '' : 's'}`}
        warningMessage="Every file in the Trash is deleted for good. This can't be undone."
        actionLabel="Empty Trash"
        isLoading={busy}
        onConfirm={emptyAll}
      />
    </div>
  );
}
