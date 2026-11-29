import React from 'react';
import { Info, Trash2, Link2, Star } from 'lucide-react';
import type { LibraryFile } from './types';

interface Props {
  file: LibraryFile;
  onInfo: () => void;
  onDelete: () => void;
  onShare: () => void;
  onToggleFavorite: () => void;
}

export default function TileActions({ file, onInfo, onDelete, onShare, onToggleFavorite }: Props) {
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    fn();
  };
  // Round buttons over the photo: --popover face at 90%, --border, hover --accent
  const btn =
    'flex size-7 items-center justify-center rounded-full border border-border bg-popover/90 text-popover-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer';
  const fav = !!file.is_favorite;
  return (
    <div className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-b from-transparent via-transparent to-black/55 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
      <div className="pointer-events-auto absolute bottom-[10px] right-[10px] flex items-center gap-1">
        <button type="button" className={btn} aria-label="Info" title="Info" onClick={stop(onInfo)}><Info className="size-3.5" /></button>
        <button type="button" className={btn} aria-label="Delete" title="Delete" onClick={stop(onDelete)}><Trash2 className="size-3.5" /></button>
        <button type="button" className={btn} aria-label="Copy link" title="Copy link" onClick={stop(onShare)}><Link2 className="size-3.5" /></button>
        <button type="button" className={btn} aria-label={fav ? 'Remove from favorites' : 'Add to favorites'} title={fav ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={fav} onClick={stop(onToggleFavorite)}>
          <Star className={`size-3.5 ${fav ? 'fill-current' : ''}`} />
        </button>
      </div>
    </div>
  );
}
