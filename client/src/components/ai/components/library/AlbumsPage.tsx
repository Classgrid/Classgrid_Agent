import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, MoreHorizontal, Pencil, Trash2, FolderPlus, ImageIcon, X, Check } from 'lucide-react';
import { toast } from 'sonner';
import { fetchWithRescue } from '@/lib/rescue';
import { Button } from '@/components/marketing_ui/button';
import { Skeleton } from '@/components/marketing_ui/skeleton';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/marketing_ui/dropdown-menu';
import type { Album, LibraryFile } from './types';

interface Props {
  files: LibraryFile[];
  endpointPrefix: string;
  onOpenFile: (f: LibraryFile) => void;
}

const J = { 'Content-Type': 'application/json' };

function NameDialog({ title, initial, cta, onSubmit, onClose }: { title: string; initial: string; cta: string; onSubmit: (n: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial);
  const ok = name.trim().length > 0;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onMouseDown={onClose}>
      <form
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); if (ok) onSubmit(name.trim()); }}
        className="w-[360px] max-w-[92vw] rounded-xl border border-border bg-background p-5 shadow-2xl"
      >
        <h3 className="mb-4 text-base font-semibold text-foreground">{title}</h3>
        <input
          autoFocus
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          placeholder="Album name"
          className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-foreground"
        />
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!ok}>{cta}</Button>
        </div>
      </form>
    </div>
  );
}

function Thumb({ f, className = '' }: { f: LibraryFile; className?: string }) {
  const src = f.thumbnail_url || (f.file_type === 'image' ? f.cdn_url : '');
  return src ? (
    <img src={src} alt={f.original_name} loading="lazy" draggable={false} className={`h-full w-full object-cover ${className}`} />
  ) : (
    <div className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground"><ImageIcon className="h-6 w-6" /></div>
  );
}

export default function AlbumsPage({ files, endpointPrefix, onOpenFile }: Props) {
  const base = `${endpointPrefix}/api/ai/library/albums`;
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | { kind: 'create' } | { kind: 'rename'; album: Album }>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await fetchWithRescue(base, { credentials: 'include' });
      if (!res.ok) throw new Error();
      const d = await res.json();
      const list = Array.isArray(d) ? d : d.albums || d.data || [];
      setAlbums(list.map((a: any) => ({ ...a, file_ids: a.file_ids || [], file_count: a.file_count ?? (a.file_ids || []).length })));
    } catch {
      toast.error('Could not load albums');
    } finally {
      setLoading(false);
    }
  }, [base]);

  useEffect(() => { load(); }, [load]);

  // "New album" in the Create or upload menu switches to this page and fires this event
  useEffect(() => {
    const onNew = () => setDialog({ kind: 'create' });
    window.addEventListener('library:new-album', onNew);
    return () => window.removeEventListener('library:new-album', onNew);
  }, []);

  const fileMap = useMemo(() => new Map(files.map((f) => [f._id, f])), [files]);
  const album = albums.find((a) => a._id === openId) || null;
  const albumFiles = useMemo(
    () => (album ? album.file_ids.map((id) => fileMap.get(id)).filter(Boolean) as LibraryFile[] : []),
    [album, fileMap]
  );

  const patchLocal = (id: string, p: Partial<Album>) => setAlbums((l) => l.map((a) => (a._id === id ? { ...a, ...p } : a)));

  const create = async (name: string) => {
    setDialog(null);
    const res = await fetchWithRescue(base, { method: 'POST', credentials: 'include', headers: J, body: JSON.stringify({ name }) }).catch(() => null);
    if (!res || !res.ok) return toast.error('Could not create album');
    await load();
    toast.success('Album created');
  };
  const rename = async (a: Album, name: string) => {
    setDialog(null);
    const res = await fetchWithRescue(`${base}/${a._id}`, { method: 'PATCH', credentials: 'include', headers: J, body: JSON.stringify({ name }) }).catch(() => null);
    if (!res || !res.ok) return toast.error('Could not rename album');
    patchLocal(a._id, { name });
  };
  const remove = async (a: Album) => {
    if (!window.confirm(`Delete album "${a.name}"? Your files are not deleted.`)) return;
    const res = await fetchWithRescue(`${base}/${a._id}`, { method: 'DELETE', credentials: 'include' }).catch(() => null);
    if (!res || !res.ok) return toast.error('Could not delete album');
    setAlbums((l) => l.filter((x) => x._id !== a._id));
    if (openId === a._id) setOpenId(null);
  };
  const addFiles = async () => {
    if (!album || !picked.length) return;
    const res = await fetchWithRescue(`${base}/${album._id}/files`, { method: 'POST', credentials: 'include', headers: J, body: JSON.stringify({ file_ids: picked }) }).catch(() => null);
    if (!res || !res.ok) return toast.error('Could not add files');
    setPicking(false);
    setPicked([]);
    await load();
  };
  const removeFile = async (a: Album, f: LibraryFile) => {
    const res = await fetchWithRescue(`${base}/${a._id}/files/${f._id}`, { method: 'DELETE', credentials: 'include' }).catch(() => null);
    if (!res || !res.ok) return toast.error('Could not remove from album');
    const ids = a.file_ids.filter((i) => i !== f._id);
    patchLocal(a._id, { file_ids: ids, file_count: ids.length });
  };

  const menu = (a: Album) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" onClick={(e) => e.stopPropagation()} aria-label="Album options" className="flex h-8 w-8 items-center justify-center rounded-full bg-background/80 text-foreground opacity-0 backdrop-blur-sm transition-opacity hover:bg-background group-hover:opacity-100 data-[state=open]:opacity-100">
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuItem onSelect={() => setDialog({ kind: 'rename', album: a })}><Pencil className="mr-2 h-4 w-4" />Rename</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => remove(a)} className="text-destructive"><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const dialogEl = dialog && (
    dialog.kind === 'create'
      ? <NameDialog title="New album" initial="" cta="Create" onSubmit={create} onClose={() => setDialog(null)} />
      : <NameDialog title="Rename album" initial={dialog.album.name} cta="Save" onSubmit={(n) => rename(dialog.album, n)} onClose={() => setDialog(null)} />
  );

  if (album) {
    const inAlbum = new Set(album.file_ids);
    const candidates = files.filter((f) => !inAlbum.has(f._id) && !f.deleted_at && (f.file_type === 'image' || f.thumbnail_url));
    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setOpenId(null)} aria-label="Back to albums" className="flex h-9 w-9 items-center justify-center rounded-full text-foreground hover:bg-accent">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-2xl font-semibold text-foreground">{album.name}</h2>
            <p className="text-sm text-muted-foreground">{album.file_ids.length} {album.file_ids.length === 1 ? 'item' : 'items'}</p>
          </div>
          <Button variant="outline" onClick={() => { setPicked([]); setPicking(true); }}><Plus className="mr-1.5 h-4 w-4" />Add files</Button>
          <Button variant="ghost" size="icon" onClick={() => setDialog({ kind: 'rename', album })} aria-label="Rename"><Pencil className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" onClick={() => remove(album)} aria-label="Delete album"><Trash2 className="h-4 w-4" /></Button>
        </div>
        {albumFiles.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 text-muted-foreground">
            <FolderPlus className="h-8 w-8" />
            <p className="text-sm">This album is empty. Add files to get started.</p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-[2px]">
            {albumFiles.map((f) => (
              <div key={f._id} className="group relative aspect-square cursor-pointer overflow-hidden rounded-[4px] bg-muted" onClick={() => onOpenFile(f)}>
                <Thumb f={f} />
                <button type="button" aria-label="Remove from album" title="Remove from album" onClick={(e) => { e.stopPropagation(); removeFile(album, f); }} className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-background/80 text-foreground opacity-0 backdrop-blur-sm transition-opacity hover:bg-background group-hover:opacity-100">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        {picking && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onMouseDown={() => setPicking(false)}>
            <div onMouseDown={(e) => e.stopPropagation()} className="flex max-h-[80vh] w-[640px] max-w-[94vw] flex-col rounded-xl border border-border bg-background shadow-2xl">
              <div className="flex items-center justify-between px-5 py-4">
                <h3 className="text-base font-semibold text-foreground">Add to {album.name}</h3>
                <button type="button" onClick={() => setPicking(false)} aria-label="Close" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
              </div>
              <div className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-1 overflow-y-auto px-5 pb-2">
                {candidates.length === 0 && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">No more files to add.</p>}
                {candidates.map((f) => {
                  const on = picked.includes(f._id);
                  return (
                    <button type="button" key={f._id} onClick={() => setPicked((p) => (on ? p.filter((i) => i !== f._id) : [...p, f._id]))} className={`relative aspect-square overflow-hidden rounded-[4px] bg-muted ${on ? 'ring-2 ring-foreground' : ''}`}>
                      <Thumb f={f} />
                      {on && <span className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background"><Check className="h-3 w-3" /></span>}
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
                <Button variant="outline" onClick={() => setPicking(false)}>Cancel</Button>
                <Button disabled={!picked.length} onClick={addFiles}>Add{picked.length ? ` (${picked.length})` : ''}</Button>
              </div>
            </div>
          </div>
        )}
        {dialogEl}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="text-5xl font-bold text-foreground">Albums</h2>
        <Button variant="outline" onClick={() => setDialog({ kind: 'create' })}><Plus className="mr-1.5 h-4 w-4" />New album</Button>
      </div>
      {loading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[4/3] rounded-lg" />)}
        </div>
      ) : albums.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center gap-3 text-muted-foreground">
          <FolderPlus className="h-8 w-8" />
          <p className="text-sm">No albums yet.</p>
          <Button onClick={() => setDialog({ kind: 'create' })}>Create album</Button>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-4 gap-y-6">
          {albums.map((a) => {
            const first = a.file_ids.map((id) => fileMap.get(id)).find(Boolean);
            const cover = a.cover_url || first?.thumbnail_url || (first?.file_type === 'image' ? first.cdn_url : '');
            return (
              <div key={a._id} className="group cursor-pointer" onClick={() => setOpenId(a._id)}>
                <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-muted">
                  {cover ? <img src={cover} alt={a.name} loading="lazy" draggable={false} className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105" /> : <div className="flex h-full w-full items-center justify-center text-muted-foreground"><ImageIcon className="h-8 w-8" /></div>}
                  <div className="absolute right-2 top-2">{menu(a)}</div>
                </div>
                <div className="mt-2 truncate text-sm font-medium text-foreground">{a.name}</div>
                <div className="text-xs text-muted-foreground">{a.file_count} {a.file_count === 1 ? 'item' : 'items'}</div>
              </div>
            );
          })}
        </div>
      )}
      {dialogEl}
    </div>
  );
}

