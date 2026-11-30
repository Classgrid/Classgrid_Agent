import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { albumIcon } from './albumIcons';
import { Plus, MoreHorizontal, Pencil, Trash2, FolderPlus, ImageIcon, X, Check } from 'lucide-react';
import { LibraryTileContent } from './GalleryGrid';
import { IconTile, menuCard, menuItem } from './CreateUploadMenu';
import { toast } from 'sonner';
import { fetchWithRescue } from '@/lib/rescue';
import { Skeleton } from '@/components/marketing_ui/skeleton';
import { DangerConfirmDialog } from '@/components/marketing_ui/danger-confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/marketing_ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/marketing_ui/dropdown-menu';
// The platform's own button and field looks (Settings > Account > Emails, Settings > Billing dialogs)
import { btnGrey } from '@/features/shared/components/settings/AddEmailForm';
import type { Album, LibraryFile } from './types';
import AlbumNameDialog, { AlbumArt } from './AlbumNameDialog';

interface Props {
  files: LibraryFile[];
  endpointPrefix: string;
  onOpenFile: (f: LibraryFile) => void;
}

const J = { 'Content-Type': 'application/json' };

// Same dialog look as Settings > Billing (Buy credits) and Settings > Emails (Add an email)
const overlayCls = 'supports-backdrop-filter:backdrop-blur-none !backdrop-blur-none !bg-black/40';
// Theme tokens per surface: primary action = --primary; icon buttons hover --accent; buttons over a picture =
// --popover/90 with --border; album cards = --card with --border, hover --accent; menus = the shared Library menu.
const primaryBtn = 'inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-sm transition-[filter,transform] hover:brightness-110 active:scale-[0.97] cursor-pointer whitespace-nowrap';
const cancelBtn = 'inline-flex h-11 items-center rounded-full bg-black/[0.06] px-5 text-[15px] font-semibold text-foreground transition-colors hover:bg-black/[0.1] dark:bg-white/[0.09] dark:hover:bg-white/[0.14] cursor-pointer whitespace-nowrap';
const iconBtn ='flex size-8 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer';
const tileBtn = 'flex size-8 items-center justify-center rounded-full border border-border bg-popover/90 text-popover-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer';


// Album cover: the cover file itself through LibraryTileContent when we have it, else the server's cover_url as a small
// lazy <img>, else a plain icon.
function AlbumCover({ album, file }: { album: Album; file?: LibraryFile }) {
  if (file) return <LibraryTileContent file={file} />;
  if (album.cover_url) {
    return <img src={album.cover_url} alt={album.name} loading="lazy" decoding="async" draggable={false} width={320} height={240} className="absolute inset-0 h-full w-full object-cover" />;
  }
  // (no picture yet: the album's own icon, big, so the album is known at a glance)
  const Ico = albumIcon(album.icon);
  if (Ico) return <div className="absolute inset-0 flex items-center justify-center text-[var(--photos-blue-soft)]"><Ico className="h-12 w-12" strokeWidth={1.6} /></div>;
  return <div className="absolute inset-0 flex items-center justify-center text-muted-foreground"><ImageIcon className="h-8 w-8" /></div>;
}

export default function AlbumsPage({ files, endpointPrefix, onOpenFile }: Props) {
  const base = `${endpointPrefix}/api/ai/library/albums`;
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | { kind: 'create' } | { kind: 'rename'; album: Album }>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [toDelete, setToDelete] = useState<Album | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  // The open album's files, read from the server (GET /albums/:id): the files in it that are still in the Library,
  // newest first. (Before, they were looked up in the album list, which never carried them, so every album looked empty.)
  const [inside, setInside] = useState<LibraryFile[] | null>(null);
  const loadInside = useCallback(async (id: string) => {
    try {
      const res = await fetchWithRescue(`${base}/${id}`, { credentials: 'include' });
      if (!res.ok) throw new Error();
      const d = await res.json();
      setInside(Array.isArray(d.files) ? d.files : []);
    } catch {
      setInside([]);
      toast.error('Could not load the album');
    }
  }, [base]);
  useEffect(() => { setInside(null); if (openId) void loadInside(openId); }, [openId, loadInside]);

  // Files added from somewhere else (Add to album in the viewer or on a tile): read the albums and the open one again
  useEffect(() => {
    const again = () => { void load(); if (openId) void loadInside(openId); };
    window.addEventListener('library:albums-changed', again);
    return () => window.removeEventListener('library:albums-changed', again);
  }, [load, loadInside, openId]);

  // "New album" in the Create or upload menu switches to this page and fires this event
  useEffect(() => {
    const onNew = () => setDialog({ kind: 'create' });
    window.addEventListener('library:new-album', onNew);
    return () => window.removeEventListener('library:new-album', onNew);
  }, []);

  const fileMap = useMemo(() => new Map(files.map((f) => [f._id, f])), [files]);
  const album = albums.find((a) => a._id === openId) || null;
  // (the Library's own copy of each file when it has one, so a favourite or a rename made there shows here too)
  const albumFiles = useMemo(() => (inside || []).map((f) => fileMap.get(f._id) || f), [inside, fileMap]);

  // The top bar's breadcrumb, "Albums / <name>" (owner, 2026-11-30: "use the header breadcrumb, not an arrow"):
  // AskAiPanel draws it from this event; its "Albums" sends library:album-back
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('library:album-crumb', { detail: album ? album.name : '' }));
  }, [album]);
  useEffect(() => () => { window.dispatchEvent(new CustomEvent('library:album-crumb', { detail: '' })); }, []);
  useEffect(() => {
    const back = () => setOpenId(null);
    window.addEventListener('library:album-back', back);
    return () => window.removeEventListener('library:album-back', back);
  }, []);

  const patchLocal = (id: string, p: Partial<Album>) => setAlbums((l) => l.map((a) => (a._id === id ? { ...a, ...p } : a)));

  const create = async (name: string, icon: string) => {
    setDialog(null);
    const res = await fetchWithRescue(base, { method: 'POST', credentials: 'include', headers: J, body: JSON.stringify({ name, icon }) }).catch(() => null);
    if (!res || !res.ok) return toast.error('Could not create album');
    await load();
    toast.success('Album created');
  };
  const rename = async (a: Album, name: string, icon: string) => {
    setDialog(null);
    const res = await fetchWithRescue(`${base}/${a._id}`, { method: 'PATCH', credentials: 'include', headers: J, body: JSON.stringify({ name, icon }) }).catch(() => null);
    if (!res || !res.ok) return toast.error('Could not rename album');
    patchLocal(a._id, { name, icon });
  };
  const remove = async () => {
    if (!toDelete) return;
    const a = toDelete;
    setDeleting(true);
    const res = await fetchWithRescue(`${base}/${a._id}`, { method: 'DELETE', credentials: 'include' }).catch(() => null);
    setDeleting(false);
    if (!res || !res.ok) { toast.error('Could not delete album'); return; }
    setAlbums((l) => l.filter((x) => x._id !== a._id));
    if (openId === a._id) setOpenId(null);
    setToDelete(null);
    toast.success('Album deleted');
  };
  const addFiles = async () => {
    if (!album || !picked.length) return;
    const res = await fetchWithRescue(`${base}/${album._id}/files`, { method: 'POST', credentials: 'include', headers: J, body: JSON.stringify({ file_ids: picked }) }).catch(() => null);
    if (!res || !res.ok) return toast.error('Could not add files');
    setPicking(false);
    setPicked([]);
    await Promise.all([load(), loadInside(album._id)]);
  };
  const removeFile = async (a: Album, f: LibraryFile) => {
    const res = await fetchWithRescue(`${base}/${a._id}/files`, { method: 'DELETE', credentials: 'include', headers: J, body: JSON.stringify({ file_ids: [f._id] }) }).catch(() => null);
    if (!res || !res.ok) return toast.error('Could not remove from album');
    const ids = a.file_ids.filter((i) => i !== f._id);
    patchLocal(a._id, { file_ids: ids, file_count: Math.max(0, a.file_count - 1) });
    setInside((l) => (l ? l.filter((x) => x._id !== f._id) : l));
  };

  // (menu clicks stop here: React events bubble through the portal to the album card, which would open the album)
  const menu = (a: Album) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" onClick={(e) => e.stopPropagation()} aria-label="Album options" className={`${tileBtn} opacity-0 group-hover:opacity-100 data-popup-open:opacity-100`}>
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={`w-[180px] ${menuCard}`}>
        <DropdownMenuItem className={menuItem} onClick={(e) => { e.stopPropagation(); setDialog({ kind: 'rename', album: a }); }}><IconTile icon={Pencil} />Rename</DropdownMenuItem>
        <DropdownMenuItem className={menuItem} onClick={(e) => { e.stopPropagation(); setToDelete(a); }}><IconTile icon={Trash2} />Delete</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const dialogs = (
    <>
      <AlbumNameDialog
        open={!!dialog}
        title={dialog?.kind === 'rename' ? 'Rename album' : 'Name your album'}
        initial={dialog?.kind === 'rename' ? dialog.album.name : ''}
        initialIcon={dialog?.kind === 'rename' ? dialog.album.icon || '' : ''}
        cta={dialog?.kind === 'rename' ? 'Save' : 'Create album'}
        onSubmit={(n, ic) => { if (dialog?.kind === 'rename') rename(dialog.album, n, ic); else create(n, ic); }}
        onClose={() => setDialog(null)}
      />
      <DangerConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => { if (!o && !deleting) setToDelete(null); }}
        title="Delete this album?"
        description={toDelete ? `"${toDelete.name}"` : undefined}
        warningMessage="The album is deleted. The files in it stay in your Library."
        actionLabel="Delete"
        isLoading={deleting}
        onConfirm={remove}
      />
    </>
  );

  if (album) {
    const inAlbum = new Set([...album.file_ids, ...(inside || []).map((f) => f._id)]);
    const candidates = files.filter((f) => !inAlbum.has(f._id) && !f.deleted_at);
    const count = inside ? inside.length : album.file_count;
    const Ico = albumIcon(album.icon);
    return (
      <div className="flex flex-col gap-5">
        {/* (no back arrow: the top bar's breadcrumb "Albums / <name>" goes back) */}
        <div className="flex items-center gap-3">
          {Ico && <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-[var(--photos-blue-soft)]"><Ico className="size-5" /></span>}
          <div className="min-w-0 flex-1">
            <h2 className="[font-family:inherit] truncate text-xl font-semibold text-foreground">{album.name}</h2>
            <p className="text-[13px] text-muted-foreground">{count} {count === 1 ? 'item' : 'items'}</p>
          </div>
          <button type="button" className={`${btnGrey} gap-1.5`} onClick={() => { setPicked([]); setPicking(true); }}><Plus className="size-4" />Add files</button>
          <button type="button" className={iconBtn} onClick={() => setDialog({ kind: 'rename', album })} aria-label="Rename" title="Rename"><Pencil className="size-4" /></button>
          <button type="button" className={iconBtn} onClick={() => setToDelete(album)} aria-label="Delete album" title="Delete album"><Trash2 className="size-4" /></button>
        </div>
        {inside === null ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-[2px]">
            {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="aspect-square rounded-[4px]" />)}
          </div>
        ) : albumFiles.length === 0 ? (
          <div className="rounded-xl border border-border bg-card flex h-64 flex-col items-center justify-center gap-3 text-center">
            <span className="flex size-10 items-center justify-center rounded-lg bg-muted"><FolderPlus className="size-5 text-foreground" /></span>
            <p className="text-[13px] text-muted-foreground">This album is empty. Add files to get started.</p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-[2px]">
            {albumFiles.map((f) => (
              <div key={f._id} className="group relative aspect-square cursor-pointer overflow-hidden rounded-[4px] bg-muted" onClick={() => onOpenFile(f)}>
                <LibraryTileContent file={f} />
                <button type="button" aria-label="Remove from album" title="Remove from album" onClick={(e) => { e.stopPropagation(); removeFile(album, f); }} className={`absolute right-2 top-2 ${tileBtn} size-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}>
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        <Dialog open={picking} onOpenChange={(o) => { if (!o) setPicking(false); }}>
          <DialogContent className="cg-photos sm:max-w-[640px] p-6 flex max-h-[80vh] flex-col rounded-[28px] bg-popover" overlayClassName={overlayCls}>
            <DialogHeader>
              <DialogTitle className="text-lg font-semibold">Add to {album.name}</DialogTitle>
              <DialogDescription>Pick the files to put in this album.</DialogDescription>
            </DialogHeader>
            {/* (content-start + auto-rows-max: the rows keep the tiles' square size; before, the rows stretched to fill
                the box, tiles grew tall, each picture was painted at that size and the rows ran over each other) */}
            <div className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(110px,1fr))] content-start auto-rows-max gap-1 overflow-y-auto p-0.5">
              {candidates.length === 0 && <p className="col-span-full py-10 text-center text-[13px] text-muted-foreground">No more files to add.</p>}
              {candidates.map((f) => {
                const on = picked.includes(f._id);
                return (
                  <button type="button" key={f._id} onClick={() => setPicked((p) => (on ? p.filter((i) => i !== f._id) : [...p, f._id]))} className={`group relative aspect-square overflow-hidden rounded-[4px] bg-muted cursor-pointer ${on ? 'ring-2 ring-primary ring-offset-1 ring-offset-popover' : ''}`}>
                    <LibraryTileContent file={f} />
                    {on && <span className="absolute right-1.5 top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-3 w-3" /></span>}
                  </button>
                );
              })}
            </div>
            <DialogFooter className="mt-2">
              {/* (Cancel the same size as Add: owner, 2026-11-30) */}
              <button type="button" className={cancelBtn} onClick={() => setPicking(false)}>Cancel</button>
              <button type="button" className={`${primaryBtn} disabled:opacity-40`} disabled={!picked.length} onClick={addFiles}>Add{picked.length ? ` (${picked.length})` : ''}</button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {dialogs}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* The "Albums" title is LibraryPage's title row; only the action sits here, right-aligned. */}
      <div className="flex items-center justify-end">
        <button type="button" onClick={() => setDialog({ kind: 'create' })} className={primaryBtn}>
          <FolderPlus className="size-4" />New album
        </button>
      </div>
      {loading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[4/3] rounded-xl" />)}
        </div>
      ) : albums.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-5 pb-12 pt-16 text-center">
          <AlbumArt size={200} />
          <h3 className="mt-6 text-[28px] font-semibold text-foreground">Collect your best moments</h3>
          <p className="mt-2 max-w-[560px] text-[16px] text-muted-foreground">Keep the photos, videos and files that belong together in albums, and find them again in one place.</p>
          <button type="button" onClick={() => setDialog({ kind: 'create' })} className={`${primaryBtn} mt-5`}>
            <FolderPlus className="size-4" />Create album
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {albums.map((a) => {
            const inAlbumFiles = a.file_ids.map((id) => fileMap.get(id)).filter(Boolean) as LibraryFile[];
            // the server's cover is one of the album's files: use that file object when we can find it
            const coverFile = (a.cover_url && inAlbumFiles.find((f) => f.cdn_url === a.cover_url || f.thumbnail_url === a.cover_url)) || (!a.cover_url ? inAlbumFiles[0] : undefined);
            const CardIco = albumIcon(a.icon);
            return (
              <div key={a._id} className="group cursor-pointer overflow-hidden rounded-xl border border-border bg-card transition-colors hover:bg-accent" onClick={() => setOpenId(a._id)}>
                <div className="relative aspect-[4/3] overflow-hidden border-b border-border bg-muted">
                  <AlbumCover album={a} file={coverFile || undefined} />
                  <div className="absolute right-2 top-2 z-10">{menu(a)}</div>
                </div>
                <div className="flex items-center gap-3 px-4 py-3">
                  {CardIco && <CardIco className="size-5 shrink-0 text-[var(--photos-blue-soft)]" />}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">{a.name}</div>
                    <div className="text-[12px] text-muted-foreground">{a.file_count} {a.file_count === 1 ? 'item' : 'items'}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {dialogs}
    </div>
  );
}
