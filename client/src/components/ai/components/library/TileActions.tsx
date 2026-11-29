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
  const btn =
    'flex h-6 w-6 items-center justify-center text-white drop-shadow transition-transform hover:scale-110';
  const fav = !!file.is_favorite;
  return (
    <div className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-b from-transparent via-transparent to-black/55 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
      <div className="pointer-events-auto absolute bottom-2 right-2 flex items-center gap-3">
        <button type="button" className={btn} aria-label="Info" title="Info" onClick={stop(onInfo)}><Info className="h-[18px] w-[18px]" /></button>
        <button type="button" className={btn} aria-label="Delete" title="Delete" onClick={stop(onDelete)}><Trash2 className="h-[18px] w-[18px]" /></button>
        <button type="button" className={btn} aria-label="Copy link" title="Copy link" onClick={stop(onShare)}><Link2 className="h-[18px] w-[18px]" /></button>
        <button type="button" className={btn} aria-label={fav ? 'Remove from favorites' : 'Add to favorites'} title="Favorite" aria-pressed={fav} onClick={stop(onToggleFavorite)}>
          <Star className={`h-[18px] w-[18px] ${fav ? 'fill-current' : ''}`} />
        </button>
      </div>
    </div>
  );
}

