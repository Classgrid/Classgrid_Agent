// Photos-style viewer top bar (frame g16: bar 66px at 1918 wide = 44px here, icon buttons on a 60px step = 40px,
// back / delete / share / star / more on the left, "Open with", info and fullscreen on the right). No Edit button.
import React from 'react';
import { ArrowLeft, Trash2, Share2, Star, MoreHorizontal, ExternalLink, ChevronDown, Info, Maximize2, Download, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/marketing_ui/dropdown-menu';
import type { LibraryFile } from './types';

interface Props {
  file: LibraryFile;
  onClose(): void;
  onDelete(): void;
  onShare(): void;
  onToggleFavorite(): void;
  onInfo(): void;
  onFullscreen(): void;
}

const btn = 'size-10 shrink-0 rounded-md flex items-center justify-center text-foreground/90 hover:bg-accent active:bg-accent/70 transition-colors cursor-pointer';

function download(file: LibraryFile) {
  const a = document.createElement('a');
  a.href = file.cdn_url;
  a.download = file.original_name;
  a.target = '_blank';
  a.rel = 'noopener';
  a.click();
}

export default function ViewerTopBar({ file, onClose, onDelete, onShare, onToggleFavorite, onInfo, onFullscreen }: Props) {
  const fav = !!file.is_favorite;
  return (
    <div
      className="h-11 shrink-0 w-full flex items-center justify-between pl-3 pr-3 bg-background text-foreground border-b border-border/40"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center">
        <button type="button" className={btn} title="Back" aria-label="Back" onClick={onClose}><ArrowLeft className="size-[18px]" /></button>
        <button type="button" className={btn} title="Delete" aria-label="Delete" onClick={onDelete}><Trash2 className="size-[18px]" /></button>
        <button type="button" className={btn} title="Share" aria-label="Share" onClick={onShare}><Share2 className="size-[18px]" /></button>
        <button type="button" className={btn} title={fav ? 'Remove from favorites' : 'Add to favorites'} aria-label="Favorite" aria-pressed={fav} onClick={onToggleFavorite}>
          <Star className={`size-[18px] ${fav ? 'fill-current text-primary' : ''}`} />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={btn} title="More" aria-label="More"><MoreHorizontal className="size-[18px]" /></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="z-[10100]">
            <DropdownMenuItem onClick={() => download(file)}><Download className="size-4 mr-2" />Download</DropdownMenuItem>
            <DropdownMenuItem onClick={() => { navigator.clipboard?.writeText(file.cdn_url).then(() => toast.success('Link copied')).catch(() => toast.error('Could not copy the link')); }}>
              <Link2 className="size-4 mr-2" />Copy link
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="h-8 px-3 rounded-md border border-border/60 bg-accent/40 hover:bg-accent flex items-center gap-2 text-[13px] font-medium cursor-pointer transition-colors">
              <ExternalLink className="size-4" />Open with<ChevronDown className="size-3.5 opacity-70" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="z-[10100]">
            <DropdownMenuItem onClick={() => window.open(file.cdn_url, '_blank', 'noopener')}><ExternalLink className="size-4 mr-2" />Open in a new tab</DropdownMenuItem>
            <DropdownMenuItem onClick={() => download(file)}><Download className="size-4 mr-2" />Download</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" className={btn} title="Info" aria-label="Info" onClick={onInfo}><Info className="size-[18px]" /></button>
        <button type="button" className={btn} title="Full screen" aria-label="Full screen" onClick={onFullscreen}><Maximize2 className="size-[18px]" /></button>
      </div>
    </div>
  );
}
