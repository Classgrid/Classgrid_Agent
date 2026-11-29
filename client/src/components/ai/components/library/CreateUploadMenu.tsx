import React from 'react';
import { Plus, FileUp, FolderUp, FolderPlus } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/marketing_ui/dropdown-menu';

interface Props {
  onUploadFiles: () => void;
  onUploadFolder: () => void;
  onNewAlbum: () => void;
  compact?: boolean;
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
              ? 'flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90'
              : 'flex h-11 items-center gap-2.5 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90'
          }
        >
          <Plus className="h-5 w-5" />
          {!compact && <span>Create or upload</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[260px] rounded-xl p-1.5">
        <DropdownMenuItem onSelect={onUploadFiles} className="h-10 gap-3 rounded-lg text-[15px]"><FileUp className="h-4 w-4" />Upload files</DropdownMenuItem>
        <DropdownMenuItem onSelect={onUploadFolder} className="h-10 gap-3 rounded-lg text-[15px]"><FolderUp className="h-4 w-4" />Upload folder</DropdownMenuItem>
        <DropdownMenuItem onSelect={onNewAlbum} className="h-10 gap-3 rounded-lg text-[15px]"><FolderPlus className="h-4 w-4" />New album</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

