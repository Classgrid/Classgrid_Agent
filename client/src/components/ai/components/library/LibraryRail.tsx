import React from 'react';
import { Image as ImageIcon, FolderOpen, Star, HardDrive, Trash2, AlertTriangle, Images } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/marketing_ui/popover';
import type { LibraryView } from './types';

export interface RailQuota {
  used_bytes: number;
  max_bytes: number;
  percentage: number;
  unlimited?: boolean;
  plan?: { key: string; name: string } | null;
}

interface Props {
  view: LibraryView;
  onChange: (v: LibraryView) => void;
  quota: RailQuota;
  formatBytes: (n: number) => string;
}

const ITEMS: Array<{ id: LibraryView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'gallery', label: 'Gallery', icon: ImageIcon },
  { id: 'albums', label: 'Albums', icon: Images },
  { id: 'favorites', label: 'Favorites', icon: Star },
  { id: 'sources', label: 'Sources', icon: HardDrive },
];

// Photos rail: 48px wide, 40px square buttons with a 3px accent bar on the active one
export default function LibraryRail({ view, onChange, quota, formatBytes }: Props) {
  const warn = !quota.unlimited && quota.percentage > 80;
  const btn = (id: LibraryView, label: string, Icon: React.ComponentType<{ className?: string }>) => {
    const active = view === id;
    return (
      <button
        key={id}
        type="button"
        title={label}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        onClick={() => onChange(id)}
        className={`relative flex h-9 w-11 items-center justify-center rounded-md transition-colors cursor-pointer ${active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'}`}
      >
        {active && <span className="absolute left-[-8px] top-1/2 h-[15px] w-[3px] -translate-y-1/2 rounded-full bg-foreground" />}
        <Icon className="h-[18px] w-[18px]" />
      </button>
    );
  };
  return (
    <nav aria-label="Library" className="flex h-full w-16 shrink-0 flex-col items-center gap-0.5 py-3">
      {ITEMS.map((i) => btn(i.id, i.label, i.icon))}
      <div className="flex-1" />
      {warn && (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" title="Storage almost full" aria-label="Storage almost full" className="flex h-9 w-11 items-center justify-center rounded-md text-red-500 hover:bg-accent/60 cursor-pointer">
              <AlertTriangle className="h-[18px] w-[18px]" />
            </button>
          </PopoverTrigger>
          <PopoverContent side="right" align="end" className="w-72 p-4">
            <p className="text-sm font-semibold">Storage is almost full</p>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {formatBytes(quota.used_bytes)} of {formatBytes(quota.max_bytes)}{quota.plan?.name ? ` · ${quota.plan.name} plan` : ''}
            </p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-accent">
              <div className={`h-full ${quota.percentage > 90 ? 'bg-red-500' : 'bg-amber-500'}`} style={{ width: `${quota.percentage}%` }} />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Delete some files, or upgrade your plan for more space.</p>
          </PopoverContent>
        </Popover>
      )}
      {btn('trash', 'Recycle bin', Trash2)}
    </nav>
  );
}

