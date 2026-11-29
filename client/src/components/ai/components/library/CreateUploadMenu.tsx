import React from 'react';
import { Plus, ImageUp, FolderUp, FolderPlus, HardDriveDownload } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/marketing_ui/dropdown-menu';

interface Props {
  onUploadFiles: () => void;
  onUploadFolder: () => void;
  onNewAlbum: () => void;
  /** Import photos: pictures and videos from a drive */
  onImport?: () => void;
  compact?: boolean;
}

// Shared Library menu look (used by every Library dropdown), neutral theme tokens only, each layer its own step:
// card = --popover with --border, row hover / keyboard highlight = --accent, chosen row = --secondary, icon tile =
// --muted with a --border ring, group label = --muted-foreground. Base UI marks the hovered item with data-highlighted
// and focuses it. Items use onClick: Base UI has no onSelect.
// (owner, 2026-11-29: "our dropdown has different colours": the same card, rows and icons as the chat's ⋮ menu,
// StudioChatMenu: white / #202123, hover #f1f5f9 / #343541)
export const menuCard = 'bg-white dark:bg-[#202123] text-slate-700 dark:text-[#ececf1] border border-slate-200 dark:border-white/10 rounded-2xl p-2 shadow-2xl data-closed:animate-none';
export const menuItem =
  'gap-3 rounded-xl px-3 py-2 text-[14px] text-slate-700 dark:text-[#ececf1] cursor-pointer transition-colors hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] data-highlighted:bg-slate-100 dark:data-highlighted:bg-[#343541]';
export const menuLabel = 'px-3 pt-1.5 pb-1 text-[12px] font-medium text-slate-500 dark:text-white/50';
export const menuItemOn = 'bg-slate-100 dark:bg-[#343541] text-slate-900 dark:text-[#ececf1] font-medium';

// Icon tiles for menu rows: --muted with a --border ring, or the theme's destructive tint for delete rows. The trailing
// ! keeps them while the row is highlighted (the dropdown item paints every child with accent-foreground on focus).
export type Tone = 'neutral' | 'danger';
// (plain icons, as the chat's menu draws them)
export const TONE: Record<Tone, string> = {
  neutral: 'text-slate-500! dark:text-white/70!',
  danger: 'text-[#ef4444]!',
};

export function IconTile({ icon: Icon, tone = 'neutral' }: { icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; tone?: Tone }) {
  return <Icon className={`size-4 shrink-0 ${TONE[tone]}`} strokeWidth={2} />;
}

export default function CreateUploadMenu({ onUploadFiles, onUploadFolder, onNewAlbum, onImport, compact = false }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title="Create or upload"
          aria-label="Create or upload"
          className={
            compact
              ? 'flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-[filter,transform] hover:brightness-110 active:scale-[0.97] cursor-pointer'
              : 'flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-sm transition-[filter,transform] hover:brightness-110 active:scale-[0.97] cursor-pointer whitespace-nowrap'
          }
        >
          <Plus className="size-5" />
          {!compact && <span>Create or upload</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={`w-[248px] ${menuCard}`}>
        <DropdownMenuItem onClick={onUploadFiles} className={menuItem}><IconTile icon={ImageUp} />Upload photos and videos</DropdownMenuItem>
        <DropdownMenuItem onClick={onUploadFolder} className={menuItem}><IconTile icon={FolderUp} />Upload folder</DropdownMenuItem>
        <DropdownMenuItem onClick={onNewAlbum} className={menuItem}><IconTile icon={FolderPlus} />New album</DropdownMenuItem>
        {onImport && <DropdownMenuItem onClick={onImport} className={menuItem}><IconTile icon={HardDriveDownload} />Import photos</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
