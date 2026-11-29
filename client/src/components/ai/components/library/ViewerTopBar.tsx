// Viewer top bar on the black viewer: delete / share / star / more on the left, "Open with", info,
// full screen and the X (close) on the right. Buttons are round like the platform's; the menus use the shared Library menu look
// (theme popover card, accent highlight, coloured icon tiles). Menu items use onClick (the Base UI menu has no onSelect).
import React, { useState } from 'react';
import { X, Trash2, Share2, Star, MoreHorizontal, ExternalLink, ChevronDown, Info, Maximize2, Download, Link2, FolderPlus, AppWindow, Image as ImageIcon, Paintbrush, FolderOpen, LayoutGrid } from 'lucide-react';
import { IS_DESKTOP, pcFile, downloadLibraryFile, openInNewTab } from './fileActions';
import { fetchWithRescue } from '@/lib/rescue';
import { toast } from 'sonner';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/marketing_ui/dropdown-menu';
import { IconTile, menuCard, menuItem } from './CreateUploadMenu';
import type { LibraryFile } from './types';

interface Props {
  file: LibraryFile;
  onClose(): void;
  onDelete(): void;
  onShare(): void;
  onToggleFavorite(): void;
  onInfo(): void;
  onFullscreen(): void;
  /** API base, for the More menu's Add to album list */
  endpointPrefix?: string;
}

type AlbumLite = { _id: string; name: string };

const btn = 'size-9 shrink-0 rounded-full flex items-center justify-center text-sidebar-accent-foreground hover:bg-foreground/[0.08] transition-colors cursor-pointer';

const isPic = (f: LibraryFile) => f.file_type === 'image' || (f.mime_type || '').startsWith('image/');
const paintable = (f: LibraryFile) => isPic(f) && /\.(png|jpe?g|gif|bmp)$/i.test(f.original_name);
const photosOk = (f: LibraryFile) => isPic(f) || f.file_type === 'video';

const copyLink = (file: LibraryFile) => {
  navigator.clipboard?.writeText(file.cdn_url).then(() => toast.success('Link copied')).catch(() => toast.error('Could not copy the link'));
};

export default function ViewerTopBar({ file, onClose, onDelete, onShare, onToggleFavorite, onInfo, onFullscreen, endpointPrefix = '' }: Props) {
  const fav = !!file.is_favorite;
  const download = (f: LibraryFile) => { void downloadLibraryFile(f, endpointPrefix); };
  // More > Add to album: the album list loads each time the menu opens
  const albumsUrl = `${endpointPrefix}/api/ai/library/albums`;
  const [albums, setAlbums] = useState<AlbumLite[] | null>(null);
  const loadAlbums = async () => {
    setAlbums(null);
    try {
      const res = await fetchWithRescue(albumsUrl, { credentials: 'include' });
      if (!res.ok) throw new Error();
      const d = await res.json();
      setAlbums(Array.isArray(d) ? d : d.albums || d.data || []);
    } catch { setAlbums([]); }
  };
  const addToAlbum = async (a: AlbumLite) => {
    const res = await fetchWithRescue(`${albumsUrl}/${a._id}/files`, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file_ids: [file._id] }),
    }).catch(() => null);
    if (!res || !res.ok) { toast.error('Could not add to the album'); return; }
    toast.success(`Added to ${a.name}`);
  };
  return (
    <div
      className="h-11 shrink-0 w-full flex items-center justify-between pl-3 pr-3 bg-sidebar-accent text-sidebar-accent-foreground border-b border-border"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-0.5">
        <button type="button" className={btn} title="Delete" aria-label="Delete" onClick={onDelete}><Trash2 className="size-[18px]" /></button>
        <button type="button" className={btn} title="Share" aria-label="Share" onClick={onShare}><Share2 className="size-[18px]" /></button>
        <button type="button" className={btn} title={fav ? 'Remove from favorites' : 'Add to favorites'} aria-label="Favorite" aria-pressed={fav} onClick={onToggleFavorite}>
          <Star className={`size-[18px] ${fav ? 'fill-current' : ''}`} />
        </button>
        <DropdownMenu onOpenChange={(o: boolean) => { if (o) loadAlbums(); }}>
          <DropdownMenuTrigger asChild>
            <button type="button" className={btn} title="More" aria-label="More"><MoreHorizontal className="size-[18px]" /></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" sideOffset={6} className={`z-[10100] w-[210px] ${menuCard}`}>
            <DropdownMenuItem className={menuItem} onClick={() => download(file)}><IconTile icon={Download} />Download</DropdownMenuItem>
            <DropdownMenuItem className={menuItem} onClick={() => copyLink(file)}><IconTile icon={Link2} />Copy link</DropdownMenuItem>
            <DropdownMenuItem className={menuItem} onClick={onInfo}><IconTile icon={Info} />Info</DropdownMenuItem>
            <DropdownMenuItem className={menuItem} onClick={onDelete}><IconTile icon={Trash2} />Delete</DropdownMenuItem>
            <div className="my-1 h-px bg-border" />
            <div className="px-2.5 pb-1 pt-1.5 text-[12px] font-medium text-muted-foreground">Add to album</div>
            <div className="max-h-[200px] overflow-y-auto">
              {albums === null ? (
                <div className="px-2.5 py-2 text-[13px] text-muted-foreground">Loading...</div>
              ) : !albums.length ? (
                <div className="px-2.5 py-2 text-[13px] text-muted-foreground">No albums yet. Make one in Albums.</div>
              ) : albums.map((a) => (
                <DropdownMenuItem key={a._id} className={menuItem} onClick={() => addToAlbum(a)}>
                  <IconTile icon={FolderPlus} /><span className="truncate">{a.name}</span>
                </DropdownMenuItem>
              ))}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="h-8 px-3 rounded-full border border-border bg-foreground/[0.04] text-sidebar-accent-foreground hover:bg-foreground/[0.08] flex items-center gap-2 text-[13px] font-medium cursor-pointer transition-colors whitespace-nowrap">
              <ExternalLink className="size-4" />Open with<ChevronDown className="size-3.5 opacity-70" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={6} className={`z-[10100] w-[230px] ${menuCard}`}>
            {IS_DESKTOP ? (
              <>
                {/* Desktop app: real apps on this PC (the file is saved to Downloads\Classgrid Library first) */}
                <DropdownMenuItem className={menuItem} onClick={() => pcFile(file, 'open')}><IconTile icon={AppWindow} />Default app</DropdownMenuItem>
                {photosOk(file) && <DropdownMenuItem className={menuItem} onClick={() => pcFile(file, 'photos')}><IconTile icon={ImageIcon} />Photos</DropdownMenuItem>}
                {paintable(file) && <DropdownMenuItem className={menuItem} onClick={() => pcFile(file, 'paint')}><IconTile icon={Paintbrush} />Paint</DropdownMenuItem>}
                <DropdownMenuItem className={menuItem} onClick={() => pcFile(file, 'openWith')}><IconTile icon={LayoutGrid} />Choose another app</DropdownMenuItem>
                <div className="my-1 h-px bg-border" />
                <DropdownMenuItem className={menuItem} onClick={() => pcFile(file, 'show')}><IconTile icon={FolderOpen} />Open in File Explorer</DropdownMenuItem>
              </>
            ) : (
              <>
                <DropdownMenuItem className={menuItem} onClick={() => openInNewTab(file)}><IconTile icon={ExternalLink} />Open in a new tab</DropdownMenuItem>
                <DropdownMenuItem className={menuItem} onClick={() => download(file)}><IconTile icon={Download} />Download</DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" className={btn} title="Info" aria-label="Info" onClick={onInfo}><Info className="size-[18px]" /></button>
        <button type="button" className={btn} title="Full screen" aria-label="Full screen" onClick={onFullscreen}><Maximize2 className="size-[18px]" /></button>
        <button type="button" className={btn} title="Close (Esc)" aria-label="Close" onClick={onClose}><X className="size-5" /></button>
      </div>
    </div>
  );
}
