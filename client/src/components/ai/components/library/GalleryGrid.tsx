import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, FileAudio, File as FileIcon, Music, Play } from 'lucide-react';
import type { LibraryFile, LayoutMode } from './types';

export const monthKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const monthLabel = (key: string) => {
  const [y = 1970, m = 1] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
};

export interface MonthGroup { key: string; year: number; label: string; files: LibraryFile[] }

export function groupByMonth(files: LibraryFile[]): MonthGroup[] {
  const sorted = [...files].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const map = new Map<string, MonthGroup>();
  for (const f of sorted) {
    const key = monthKey(f.created_at);
    let g = map.get(key);
    if (!g) { g = { key, year: Number(key.slice(0, 4)), label: monthLabel(key), files: [] }; map.set(key, g); }
    g.files.push(f);
  }
  return Array.from(map.values());
}

interface Props {
  files: LibraryFile[];
  layout: LayoutMode;
  onOpen: (f: LibraryFile) => void;
  onMeasure: (id: string, w: number, h: number) => void;
  renderActions: (f: LibraryFile) => React.ReactNode;
}

// Photos metrics: river rows ~ 220px high with 4px gaps; square ~ 200px cells, 4px gap; roomy 16px gap bigger cells; compact 2px gap, ~ 110px cells
const METRICS: Record<LayoutMode, { gap: number; min: number; radius: number }> = {
  river: { gap: 4, min: 0, radius: 4 },
  square: { gap: 4, min: 187, radius: 4 },
  roomy: { gap: 16, min: 260, radius: 8 },
  compact: { gap: 2, min: 110, radius: 2 },
};
const RIVER_ROW_H = 220;

const isImg = (f: LibraryFile) => f.file_type === 'image' || (f.mime_type || '').startsWith('image/');
const isVid = (f: LibraryFile) => f.file_type === 'video' || (f.mime_type || '').startsWith('video/');
const isAud = (f: LibraryFile) => f.file_type === 'audio' || (f.mime_type || '').startsWith('audio/');

function aspectOf(f: LibraryFile) {
  if (isImg(f) && f.width && f.height) return Math.min(4, Math.max(0.4, f.width / f.height));
  if (isImg(f)) return 1.5;
  return 1;
}

function TileContent({ file, onMeasure }: { file: LibraryFile; onMeasure: Props['onMeasure'] }) {
  const needMeasure = isImg(file) && (!file.width || !file.height);
  if (isImg(file)) {
    return (
      <img
        src={file.cdn_url}
        alt={file.original_name}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="h-full w-full object-cover block"
        onLoad={needMeasure ? (e) => {
          const t = e.currentTarget;
          if (t.naturalWidth && t.naturalHeight) onMeasure(file._id, t.naturalWidth, t.naturalHeight);
        } : undefined}
      />
    );
  }
  if (isVid(file)) {
    return (
      <>
        <video src={`${file.cdn_url}#t=0.1`} muted preload="metadata" className="h-full w-full object-cover block" />
        <div className="absolute left-2 top-2 flex h-[30px] w-[30px] items-center justify-center rounded-lg bg-black/55 text-white"><Play className="h-3.5 w-3.5 fill-current" /></div>
      </>
    );
  }
  if (isAud(file)) {
    return file.thumbnail_url
      ? <img src={file.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover block" />
      : <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground"><Music className="h-8 w-8" /><span className="max-w-[80%] truncate text-xs">{file.original_name}</span></div>;
  }
  const ext = (file.original_name.split('.').pop() || '').toUpperCase();
  const Icon = file.file_type === 'pdf' ? FileText : file.file_type === 'audio' ? FileAudio : FileIcon;
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground">
      <Icon className="h-8 w-8" />
      <span className="rounded bg-background/70 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider">{ext.slice(0, 5) || 'FILE'}</span>
      <span className="max-w-[80%] truncate text-xs">{file.original_name}</span>
    </div>
  );
}

function justify(files: LibraryFile[], width: number, gap: number): LibraryFile[][] {
  const rows: LibraryFile[][] = [];
  let row: LibraryFile[] = [];
  let sum = 0;
  for (const f of files) {
    row.push(f);
    sum += aspectOf(f);
    if (sum * RIVER_ROW_H + gap * (row.length - 1) >= width) { rows.push(row); row = []; sum = 0; }
  }
  if (row.length) rows.push(row);
  return rows;
}

export default function GalleryGrid({ files, layout, onOpen, onMeasure, renderActions }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const groups = useMemo(() => groupByMonth(files), [files]);
  const m = METRICS[layout];

  const tile = (f: LibraryFile, style: React.CSSProperties) => (
    <div
      key={f._id}
      role="button"
      tabIndex={0}
      title={f.original_name}
      onClick={() => onOpen(f)}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(f); }}
      style={{ ...style, borderRadius: m.radius }}
      className="group relative cursor-pointer overflow-hidden bg-accent/60 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <TileContent file={f} onMeasure={onMeasure} />
      {renderActions(f)}
    </div>
  );

  return (
    <div ref={ref} className="w-full">
      {groups.map((g) => (
        <section key={g.key} id={`lib-month-${g.key}`} data-year={g.year} className="mb-6">
          <h2 className="mb-2 px-0.5 text-[14px] font-semibold leading-5 text-foreground">{g.label}</h2>
          {layout === 'river' ? (
            <div className="flex flex-col" style={{ gap: m.gap }}>
              {width > 0 && justify(g.files, width, m.gap).map((row, i, all) => {
                const sum = row.reduce((s, f) => s + aspectOf(f), 0);
                const full = sum * RIVER_ROW_H + m.gap * (row.length - 1) >= width;
                const h = full || i < all.length - 1 ? (width - m.gap * (row.length - 1)) / sum : RIVER_ROW_H;
                return (
                  <div key={i} className="flex" style={{ gap: m.gap, height: h }}>
                    {row.map((f) => tile(f, { width: aspectOf(f) * h, height: h, flex: 'none' }))}
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className="grid"
              style={{ gap: m.gap, gridTemplateColumns: `repeat(auto-fill, minmax(${m.min}px, 1fr))` }}
            >
              {g.files.map((f) => tile(f, { aspectRatio: '1 / 1' }))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

