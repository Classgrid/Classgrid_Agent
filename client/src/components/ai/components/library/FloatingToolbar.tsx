import React from 'react';
import { SlidersHorizontal, ListFilter, Check } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/marketing_ui/dropdown-menu';
import CreateUploadMenu from './CreateUploadMenu';
import type { LayoutMode } from './types';

interface Props {
  compact: boolean;
  filterCount: number;
  onFilter: () => void;
  layout: LayoutMode;
  onLayout: (l: LayoutMode) => void;
  onUploadFiles: () => void;
  onUploadFolder: () => void;
  onNewAlbum: () => void;
  showFilter?: boolean;
}

const LAYOUTS: Array<{ id: LayoutMode; label: string }> = [
  { id: 'river', label: 'River' },
  { id: 'square', label: 'Square' },
  { id: 'roomy', label: 'Roomy' },
  { id: 'compact', label: 'Compact' },
];

export default function FloatingToolbar({ compact, filterCount, onFilter, layout, onLayout, onUploadFiles, onUploadFolder, onNewAlbum, showFilter = true }: Props) {
  const b = compact
    ? 'relative flex h-11 w-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent cursor-pointer'
    : 'relative flex h-11 items-center gap-2 rounded-full bg-accent px-5 text-[15px] font-semibold text-foreground transition-colors hover:bg-accent/70 cursor-pointer';
  return (
    <div
      className={`pointer-events-auto flex items-center rounded-full transition-shadow ${compact ? 'gap-0.5 border border-border/60 bg-background/95 p-1.5 shadow-lg backdrop-blur' : 'gap-2'}`}
    >
      {showFilter && (
        <button type="button" onClick={onFilter} title="Filter" aria-label="Filter" className={b}>
          <ListFilter className="h-[18px] w-[18px]" />
          {!compact && <span>Filter</span>}
          {filterCount > 0 && <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[10px] text-background">{filterCount}</span>}
        </button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" title="Layout" aria-label="Layout" className={b}>
            <SlidersHorizontal className="h-[18px] w-[18px]" />
            {!compact && <span>Layout</span>}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[180px] rounded-lg p-1">
          {LAYOUTS.map((l) => (
            <DropdownMenuItem key={l.id} onSelect={() => onLayout(l.id)} className="h-9 justify-between text-sm">
              {l.label}
              {layout === l.id && <Check className="h-4 w-4" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateUploadMenu compact={compact} onUploadFiles={onUploadFiles} onUploadFolder={onUploadFolder} onNewAlbum={onNewAlbum} />
    </div>
  );
}

