import React from 'react';
import { SlidersHorizontal, ListFilter, LayoutGrid, LayoutDashboard, Minus, Plus } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/marketing_ui/popover';
import CreateUploadMenu from './CreateUploadMenu';
import type { GridPrefs } from './types';

interface Props {
  compact: boolean;
  filterCount: number;
  onFilter: () => void;
  layout: GridPrefs;
  onLayout: (l: GridPrefs) => void;
  onUploadFiles: () => void;
  onUploadFolder: () => void;
  onNewAlbum: () => void;
  onImport?: () => void;
  showFilter?: boolean;
}

// Layout menu, a copy of Photos': Layout (River / Square), Density (Roomy / Compact), Date (Dynamic / Inline) as
// full-width round options, then Zoom with −, a slider and +. Neutral global.css tokens only.
type Icon = React.ComponentType<{ className?: string }>;
const opt = 'flex h-10 w-full items-center gap-2.5 rounded-full border px-4 text-[15px] transition-colors cursor-pointer';
const optOff = 'border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground';
const optOn = 'border-foreground/60 bg-accent font-semibold text-foreground';
const groupLabel = 'mb-2 mt-4 first:mt-0 px-1 text-[14px] font-medium text-muted-foreground';
const zoomBtn = 'flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-accent disabled:opacity-40 disabled:cursor-default cursor-pointer';

function Choice<T extends string>({ value, options, onPick }: { value: T; options: Array<{ id: T; label: string; icon?: Icon }>; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onPick(o.id)} className={`${opt} ${value === o.id ? optOn : optOff}`}>
          {o.icon && <o.icon className="size-[18px]" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function LayoutPanel({ p, onChange }: { p: GridPrefs; onChange: (p: GridPrefs) => void }) {
  const z = Math.round(p.zoom * 100);
  const setZoom = (v: number) => onChange({ ...p, zoom: Math.min(1, Math.max(0, v)) });
  return (
    <div>
      <p className={groupLabel}>Layout</p>
      <Choice value={p.shape} onPick={(shape) => onChange({ ...p, shape })} options={[{ id: 'river', label: 'River', icon: LayoutDashboard }, { id: 'square', label: 'Square', icon: LayoutGrid }]} />
      <p className={groupLabel}>Density</p>
      <Choice value={p.density} onPick={(density) => onChange({ ...p, density })} options={[{ id: 'roomy', label: 'Roomy' }, { id: 'compact', label: 'Compact' }]} />
      <p className={groupLabel}>Date</p>
      <Choice value={p.date} onPick={(date) => onChange({ ...p, date })} options={[{ id: 'dynamic', label: 'Dynamic' }, { id: 'inline', label: 'Inline' }]} />
      <p className={groupLabel}>Zoom</p>
      <div className="flex items-center gap-3">
        <button type="button" aria-label="Zoom out" disabled={z <= 0} onClick={() => setZoom(p.zoom - 0.1)} className={zoomBtn}><Minus className="size-4" /></button>
        <input
          type="range" min={0} max={100} step={1} value={z} aria-label="Zoom"
          onChange={(e) => setZoom(Number(e.target.value) / 100)}
          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-[var(--foreground)] [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-foreground [&::-webkit-slider-thumb]:shadow"
          style={{ background: `linear-gradient(to right, var(--foreground) ${z}%, var(--muted) ${z}%)` }}
        />
        <button type="button" aria-label="Zoom in" disabled={z >= 100} onClick={() => setZoom(p.zoom + 0.1)} className={zoomBtn}><Plus className="size-4" /></button>
      </div>
    </div>
  );
}
// Settings > Archived chats' sort/filter pill on theme tokens: at rest --secondary, hover --accent
const pill = 'relative flex h-11 items-center gap-2.5 rounded-full border border-transparent bg-secondary px-5 text-[15px] font-semibold text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer whitespace-nowrap';
const pillIcon = 'relative flex size-11 items-center justify-center rounded-full border border-transparent bg-secondary text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground cursor-pointer';
const plainIcon = 'relative flex size-9 items-center justify-center rounded-full text-popover-foreground transition-colors hover:bg-accent cursor-pointer';
// Filter on: --accent with a stronger border
const pillOn = 'relative flex h-11 items-center gap-2.5 rounded-full border border-foreground/35 bg-accent px-5 text-[15px] font-semibold text-accent-foreground transition-colors hover:bg-secondary cursor-pointer whitespace-nowrap';
const plainIconOn = 'relative flex size-9 items-center justify-center rounded-full bg-accent text-accent-foreground ring-1 ring-foreground/25 transition-colors cursor-pointer';

export default function FloatingToolbar({ compact, filterCount, onFilter, layout, onLayout, onUploadFiles, onUploadFolder, onNewAlbum, onImport, showFilter = true }: Props) {
  return (
    <div
      className={`pointer-events-auto flex items-center rounded-full transition-shadow ${compact ? 'gap-0.5 border border-border bg-popover p-1 shadow-lg' : 'gap-2'}`}
    >
      {showFilter && (
        <button type="button" onClick={onFilter} title="Filter" aria-label="Filter" className={filterCount > 0 ? (compact ? plainIconOn : pillOn) : (compact ? plainIcon : pill)}>
          <ListFilter className="size-[18px]" />
          {!compact && <span>Filter</span>}
          {filterCount > 0 && <span className={`flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium text-primary-foreground ${compact ? 'absolute -right-0.5 -top-0.5' : ''}`}>{filterCount}</span>}
        </button>
      )}
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" title="Layout" aria-label="Layout" className={compact ? plainIcon : pillIcon}>
            <SlidersHorizontal className="size-[18px]" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="center" sideOffset={8} className="cg-photos w-[220px] rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-2xl">
          <LayoutPanel p={layout} onChange={onLayout} />
        </PopoverContent>
      </Popover>
      <CreateUploadMenu compact={compact} onUploadFiles={onUploadFiles} onUploadFolder={onUploadFolder} onNewAlbum={onNewAlbum} onImport={onImport} />
    </div>
  );
}
