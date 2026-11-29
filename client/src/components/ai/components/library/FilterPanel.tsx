import React from 'react';
import { X } from 'lucide-react';
import { Switch } from '@/components/marketing_ui/switch';
import { Button } from '@/components/marketing_ui/button';
import { EMPTY_FILTER, type FilterState } from './types';
import { activeFilterCount } from './filters';

interface Props {
  open: boolean;
  onClose: () => void;
  value: FilterState;
  onChange: (v: FilterState) => void;
}

function toggle<T>(arr: T[], v: T): T[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-6 pt-5">
      <div className="mb-3 text-[15px] text-muted-foreground">{title}</div>
      <div className="flex flex-wrap gap-2.5">{children}</div>
    </div>
  );
}

function Chip({ checked, label, onClick }: { checked: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={onClick}
      className={`h-10 rounded-full border px-4 text-[15px] transition-colors ${
        checked ? 'border-foreground bg-foreground text-background' : 'border-border bg-transparent text-foreground hover:bg-accent'
      }`}
    >
      {label}
    </button>
  );
}

export default function FilterPanel({ open, onClose, value, onChange }: Props) {
  const set = (p: Partial<FilterState>) => onChange({ ...value, ...p });
  const count = activeFilterCount(value);

  return (
    <aside
      aria-hidden={!open}
      className={`absolute bottom-4 right-4 top-4 z-30 flex w-[360px] max-w-[calc(100%-2rem)] flex-col overflow-hidden rounded-[20px] border border-border bg-background shadow-2xl transition-transform duration-200 ease-out ${
        open ? 'translate-x-0' : 'pointer-events-none translate-x-[120%]'
      }`}
    >
      <div className="flex h-16 shrink-0 items-center justify-between px-6 pt-2">
        <h2 className="text-xl font-semibold text-foreground">Filters</h2>
        <div className="flex items-center gap-2">
          <button type="button" disabled={count === 0} onClick={() => onChange({ ...EMPTY_FILTER })} className="h-8 rounded-full border border-border px-3.5 text-sm text-foreground transition-colors hover:bg-accent disabled:opacity-50">
            Clear all
          </button>
          <Button variant="ghost" size="icon" onClick={onClose} className="h-8 w-8 text-foreground" aria-label="Close filters">
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto pb-6">
        <Section title="Media type">
          {([['image', 'Images'], ['video', 'Videos'], ['pdf', 'PDFs'], ['doc', 'Docs'], ['audio', 'Audio']] as const).map(([k, l]) => (
            <Chip key={k} label={l} checked={value.types.includes(k)} onClick={() => set({ types: toggle(value.types, k) })} />
          ))}
        </Section>
        <div className="flex items-center gap-3 px-6 pt-5">
          <span className="order-2 text-[15px] text-foreground">Only favorites</span>
          <Switch checked={value.onlyFavorites} onCheckedChange={(c) => set({ onlyFavorites: c })} aria-label="Only favorites" />
        </div>
        <Section title="Source">
          <Chip label="Uploaded" checked={value.sources.includes('uploaded')} onClick={() => set({ sources: toggle(value.sources, 'uploaded') })} />
          <Chip label="AI-generated" checked={value.sources.includes('generated')} onClick={() => set({ sources: toggle(value.sources, 'generated') })} />
        </Section>
        <Section title="Orientation">
          {([['landscape', 'Landscape'], ['portrait', 'Portrait'], ['square', 'Square']] as const).map(([k, l]) => (
            <Chip key={k} label={l} checked={value.orientations.includes(k)} onClick={() => set({ orientations: toggle(value.orientations, k) })} />
          ))}
        </Section>
        <Section title="Resolution">
          {([['low', 'Low (under 1 MP)'], ['medium', 'Medium (1 to 8 MP)'], ['high', 'High (over 8 MP)']] as const).map(([k, l]) => (
            <Chip key={k} label={l} checked={value.resolutions.includes(k)} onClick={() => set({ resolutions: toggle(value.resolutions, k) })} />
          ))}
        </Section>
      </div>
    </aside>
  );
}

