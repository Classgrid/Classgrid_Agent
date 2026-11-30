import React from 'react';
import { Check, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Switch } from '@/components/marketing_ui/switch';
// Settings > Account > Emails' grey button
import { btnGrey } from '@/features/shared/components/settings/AddEmailForm';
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
    <div className="px-4 pt-5">
      <div className="mb-2 text-[12px] font-medium uppercase tracking-wide text-muted-foreground">{title}</div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ checked, label, onClick }: { checked: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={onClick}
      className={`h-8 rounded-full border px-3 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
        checked ? 'border-primary bg-primary text-primary-foreground hover:opacity-90' : 'border-transparent bg-accent text-foreground hover:bg-white/[0.12] dark:hover:bg-white/[0.12] hover:text-foreground'
      }`}
    >
      <span className="inline-flex items-center gap-1.5">{checked && <Check className="size-3.5" />}{label}</span>
    </button>
  );
}

export default function FilterPanel({ open, onClose, value, onChange }: Props) {
  const set = (p: Partial<FilterState>) => onChange({ ...value, ...p });
  const count = activeFilterCount(value);

  // Docked panel from frame g11: 477px at 150% = 318 (320) wide, sits beside the grid left of the year scrubber.
  // LibraryPage pads its scroll area while it is open, so it never covers the tiles.

  return (
    <AnimatePresence>
    {open && (
    <motion.aside
      key="filters"
      initial={{ x: 40, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 40, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 36 }}
      className="absolute bottom-[18px] right-[52px] top-3 z-30 flex w-[320px] max-w-[calc(100%-4rem)] flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-popover text-popover-foreground shadow-2xl"
    >
      <div className="flex h-16 shrink-0 items-center justify-between px-4 pt-2">
        <h2 className="[font-family:inherit] flex items-center gap-2 text-lg font-semibold text-foreground">
          Filters
          {count > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground">{count}</span>}
        </h2>
        <div className="flex items-center gap-2">
          <button type="button" disabled={count === 0} onClick={() => onChange({ ...EMPTY_FILTER })} className={btnGrey}>
            Clear all
          </button>
          <button type="button" onClick={onClose} className="flex size-8 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent cursor-pointer" aria-label="Close filters" title="Close">
            <X className="size-4" />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto pb-6">
        <Section title="Media type">
          {([['image', 'Images'], ['video', 'Videos'], ['pdf', 'PDFs'], ['doc', 'Docs'], ['audio', 'Audio']] as const).map(([k, l]) => (
            <Chip key={k} label={l} checked={value.types.includes(k)} onClick={() => set({ types: toggle(value.types, k) })} />
          ))}
        </Section>
        <Section title="File kind">
          {([['svg', 'SVG'], ['powerpoint', 'PowerPoint'], ['excel', 'Excel'], ['word', 'Word'], ['text', 'Text'], ['archive', 'Archives'], ['app', 'Apps & installers'], ['design', 'Design files'], ['font', 'Fonts'], ['code', 'Code']] as const).map(([k, l]) => (
            <Chip key={k} label={l} checked={value.kinds.includes(k)} onClick={() => set({ kinds: toggle(value.kinds, k) })} />
          ))}
        </Section>
        <div className="px-4 pt-5">
          <div className="flex items-center justify-between gap-4 rounded-[10px] border border-transparent bg-accent p-3.5">
            <div className="text-sm font-medium text-foreground">Only favorites</div>
            <Switch checked={value.onlyFavorites} onCheckedChange={(c) => set({ onlyFavorites: c })} aria-label="Only favorites" />
          </div>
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
    </motion.aside>
    )}
    </AnimatePresence>
  );
}

