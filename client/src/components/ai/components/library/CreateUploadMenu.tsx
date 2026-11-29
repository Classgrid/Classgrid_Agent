import React from 'react';
import { Plus, ImageUp, FolderUp, FolderPlus } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/marketing_ui/dropdown-menu';

interface Props {
  onUploadFiles: () => void;
  onUploadFolder: () => void;
  onNewAlbum: () => void;
  compact?: boolean;
}

// Shared Library menu look (used by every Library dropdown), neutral theme tokens only, each layer its own step:
// card = --popover with --border, row hover / keyboard highlight = --accent, chosen row = --secondary, icon tile =
// --muted with a --border ring, group label = --muted-foreground. Base UI marks the hovered item with data-highlighted
// and focuses it. Items use onClick: Base UI has no onSelect.
export const menuCard = 'rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl data-closed:animate-none';
export const menuItem =
  'gap-3 rounded-xl px-2.5 py-1.5 text-[14px] text-popover-foreground cursor-pointer transition-colors hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground';
export const menuLabel = 'px-2.5 pt-1.5 pb-1 text-[12px] font-medium text-muted-foreground';
export const menuItemOn = 'bg-secondary text-secondary-foreground font-medium';

// Icon tiles for menu rows: --muted with a --border ring, or the theme's destructive tint for delete rows. The trailing
// ! keeps them while the row is highlighted (the dropdown item paints every child with accent-foreground on focus).
export type Tone = 'neutral' | 'danger';
export const TONE: Record<Tone, string> = {
  neutral: 'bg-muted! text-foreground! ring-1 ring-border',
  danger: 'bg-destructive/12! text-destructive!',
};

export function IconTile({ icon: Icon, tone = 'neutral' }: { icon: React.ComponentType<{ className?: string }>; tone?: Tone }) {
  return (
    <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${TONE[tone]}`}>
      <Icon className="size-4" />
    </span>
  );
}

export default function CreateUploadMenu({ onUploadFiles, onUploadFolder, onNewAlbum, compact = false }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title="Create or upload"
          aria-label="Create or upload"
          className={
            compact
              ? 'flex size-9 items-center justify-center rounded-full bg-foreground text-background hover:opacity-90 cursor-pointer'
              : 'flex h-9 items-center gap-2 rounded-full bg-foreground px-4 text-sm font-medium text-background hover:opacity-90 cursor-pointer whitespace-nowrap'
          }
        >
          <Plus className="size-4" />
          {!compact && <span>Create or upload</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={`w-[248px] ${menuCard}`}>
        <DropdownMenuItem onClick={onUploadFiles} className={menuItem}><IconTile icon={ImageUp} />Upload photos and videos</DropdownMenuItem>
        <DropdownMenuItem onClick={onUploadFolder} className={menuItem}><IconTile icon={FolderUp} />Upload folder</DropdownMenuItem>
        <DropdownMenuItem onClick={onNewAlbum} className={menuItem}><IconTile icon={FolderPlus} />New album</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
