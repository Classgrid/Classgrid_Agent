import React from 'react';
import { Plus, ImageUp, FolderUp, FolderPlus, HardDriveDownload } from 'lucide-react';
import { motion } from 'framer-motion';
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

// (owner, 2026-11-30: "more animation, like OneDrive Photos": the button springs on hover and press, its + turns
// when the menu opens, and the rows come in one after another)
const SPRING = { type: 'spring', stiffness: 520, damping: 30, mass: 0.7 } as const;
const rowIn = (i: number) => ({
  initial: { opacity: 0, y: -6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] as [number, number, number, number], delay: 0.03 + i * 0.035 },
});

export default function CreateUploadMenu({ onUploadFiles, onUploadFolder, onNewAlbum, onImport, compact = false }: Props) {
  const [open, setOpen] = React.useState(false);
  const rows = [
    { key: 'files', icon: ImageUp, label: 'Upload photos and videos', run: onUploadFiles },
    { key: 'folder', icon: FolderUp, label: 'Upload folder', run: onUploadFolder },
    { key: 'album', icon: FolderPlus, label: 'New album', run: onNewAlbum },
    ...(onImport ? [{ key: 'import', icon: HardDriveDownload, label: 'Import photos', run: onImport }] : []),
  ];
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <motion.button
          type="button"
          title="Create or upload"
          aria-label="Create or upload"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.93 }}
          transition={SPRING}
          layout
          className={
            compact
              ? 'flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm cursor-pointer'
              : 'flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-sm cursor-pointer whitespace-nowrap'
          }
        >
          <motion.span className="flex" animate={{ rotate: open ? 135 : 0 }} transition={SPRING}><Plus className="size-5" /></motion.span>
          {!compact && <motion.span layout="position">Create or upload</motion.span>}
        </motion.button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={`w-[248px] ${menuCard}`}>
        {rows.map((r, i) => (
          <DropdownMenuItem key={r.key} onClick={r.run} className={menuItem}>
            <motion.span className="flex w-full items-center gap-3" {...rowIn(i)}><IconTile icon={r.icon} />{r.label}</motion.span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
