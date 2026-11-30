import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, File as FileIcon, Music, Play, Presentation, Check, FileArchive, FileCode, FileSpreadsheet, Type, Smartphone, PenTool, FileType2 } from 'lucide-react';
import pdfWorker from '../../../../../node_modules/react-pdf/node_modules/pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { LibraryFile, GridPrefs } from './types';
import OfficeTile, { isPptxFile, isSheetFile, officeBadge } from './OfficeTile';
import { kindOf, kindBadge, hasPicture as kindHasPicture } from './fileKinds';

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

/** What the page needs to drive the date pill and the timeline (all tops are px inside the grid). */
export interface GridLayoutInfo {
  total: number;
  months: Array<{ key: string; year: number; top: number }>;
  rows: Array<{ top: number; date: string }>;
}

interface Props {
  files: LibraryFile[];
  layout: GridPrefs;
  onOpen: (f: LibraryFile) => void;
  onMeasure: (id: string, w: number, h: number) => void;
  renderActions: (f: LibraryFile) => React.ReactNode;
  /** the element that scrolls (the grid only draws the rows near its visible area) */
  scrollEl: HTMLElement | null;
  onLayoutInfo?: (info: GridLayoutInfo) => void;
  /** multi-select (Photos style): the selected ids; with 1+ selected every tile shows its circle and a click toggles */
  selectedIds?: Set<string>;
  /** the circle, Ctrl/Shift+click, or any click while selecting (e carries ctrl/shift for the page's range logic) */
  onToggleSelect?: (f: LibraryFile, e: React.MouseEvent | React.KeyboardEvent) => void;
}

// Density sets the gap and corners; zoom sets the tile size (square: column width, river: row height)
function metricsOf(p: GridPrefs) {
  const roomy = p.density === 'roomy';
  return { gap: roomy ? 8 : 2, radius: roomy ? 6 : 2, size: 90 + Math.min(1, Math.max(0, p.zoom)) * 260 };
}
const HEADER_H = 48;

const isImg = (f: LibraryFile) => f.file_type === 'image' || (f.mime_type || '').startsWith('image/');
const isSvg = (f: LibraryFile) => kindOf(f) === 'svg';
const isVid = (f: LibraryFile) => f.file_type === 'video' || (f.mime_type || '').startsWith('video/');
const isAud = (f: LibraryFile) => f.file_type === 'audio' || (f.mime_type || '').startsWith('audio/');

function aspectOf(f: LibraryFile) {
  if (isImg(f) && f.width && f.height) return Math.min(4, Math.max(0.4, f.width / f.height));
  if (isImg(f)) return 1.5;
  return 1;
}

// ---- Loading, like Photos: only tiles near the screen exist at all; each waits a moment before it downloads
// (so a fast scroll starts nothing), and at most MAX_LOADS download at once. The rest show a grey box. ----
const MAX_LOADS = 6;
const SETTLE_MS = 140;
let activeLoads = 0;
const waiting: Array<() => void> = [];
function acquireSlot(start: () => void): () => void {
  if (activeLoads < MAX_LOADS) { activeLoads++; start(); return () => {}; }
  waiting.push(start);
  return () => { const i = waiting.indexOf(start); if (i >= 0) waiting.splice(i, 1); };
}
function releaseSlot() {
  activeLoads = Math.max(0, activeLoads - 1);
  const next = waiting.shift();
  if (next) { activeLoads++; next(); }
}

function useLoadSlot() {
  const [ready, setReady] = useState(false);
  const holding = useRef(false);
  const done = useRef(() => { if (holding.current) { holding.current = false; releaseSlot(); } }).current;
  useEffect(() => {
    let alive = true;
    let cancel = () => {};
    const t = window.setTimeout(() => {
      cancel = acquireSlot(() => {
        if (!alive) { releaseSlot(); return; }
        holding.current = true;
        setReady(true);
      });
    }, SETTLE_MS);
    return () => { alive = false; window.clearTimeout(t); cancel(); done(); };
  }, [done]);
  return { ready, done };
}

// ---- Drawn tiles are kept (owner, 2026-11-29: "when I close the file it keeps loading"): each tile, once drawn, is
// kept as a small JPEG (a few KB) for this visit, so a tile that comes back (after a file was open, after scrolling
// away) shows at once, with no wait and no download. At most TILE_CACHE_MAX are kept, the oldest go first. ----
const TILE_CACHE_MAX = 800;
const tileCache = new Map<string, string>(); // tile key -> blob: URL of its small picture
const tileKey = (f: LibraryFile) => `${f._id}|${f.thumbnail_url || f.cdn_url}`;
function keepTile(key: string, canvas: HTMLCanvasElement) {
  try {
    canvas.toBlob((b) => {
      if (!b) return;
      const old = tileCache.get(key);
      if (old) { URL.revokeObjectURL(old); tileCache.delete(key); }
      tileCache.set(key, URL.createObjectURL(b));
      while (tileCache.size > TILE_CACHE_MAX) {
        const first = tileCache.keys().next().value as string;
        const url = tileCache.get(first);
        if (url) URL.revokeObjectURL(url);
        tileCache.delete(first);
      }
    }, 'image/jpeg', 0.82);
  } catch { /* a picture from a site that doesn't allow reading it back: drawn, but not kept */ }
}

/** A tile that was drawn before: its kept picture, shown at once */
function KeptTile({ url }: { url: string }) {
  return <img src={url} alt="" aria-hidden="true" draggable={false} decoding="async" className="absolute inset-0 h-full w-full object-cover" />;
}

// Paints a tile-sized copy of a photo or a video's first frame into a small canvas, then lets the big original go.
// A 4000x3000 photo held in an <img> keeps ~48 MB of pixels in memory for as long as the tile exists; hundreds of
// those are what froze the laptop. Here each tile keeps only its own size (e.g. 190x190 x2 = ~0.3 MB).
// (No CORS needed: a canvas that is only shown, never read back, can draw any picture.)
export function TilePreview({ file, onMeasure, onDone, className = '' }: {
  file: LibraryFile;
  onMeasure?: (id: string, w: number, h: number) => void;
  onDone?: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [, setFailed] = useState(false);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let alive = true;
    let finished = false;
    const finish = () => { if (!finished) { finished = true; onDone?.(); } };
    const paint = (src: CanvasImageSource, w: number, h: number) => {
      const box = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.max(1, Math.round((box.width || 200) * dpr));
      const ch = Math.max(1, Math.round((box.height || 200) * dpr));
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx || !w || !h) return;
      const s = Math.max(cw / w, ch / h); // object-cover
      ctx.imageSmoothingQuality = 'medium';
      ctx.drawImage(src, (cw - w * s) / 2, (ch - h * s) / 2, w * s, h * s);
      setLoaded(true);
      keepTile(tileKey(file), canvas);
    };
    const needMeasure = (isImg(file) || isSvg(file)) && (!file.width || !file.height);
    const src = file.thumbnail_url || (isImg(file) || isSvg(file) ? file.cdn_url : undefined);
    let stop = () => {};
    if (!src && isPdf(file)) {
      // first page of the PDF, read through our own server (the CDN sends no CORS headers), at tile size
      const ctrl = new AbortController();
      renderPdfFirstPage(file, ctrl.signal, (page) => { if (alive) paint(page, page.width, page.height); })
        .catch(() => { if (alive) setFailed(true); })
        .finally(finish);
      stop = () => { ctrl.abort(); finish(); };
    } else if (src) {
      const load = (cors: boolean): Promise<HTMLImageElement> => {
        const img = new Image();
        img.decoding = 'async';
        if (cors) img.crossOrigin = 'anonymous';
        img.src = src;
        return img.decode().then(() => img);
      };
      load(true)
        .catch(() => load(false))
        .then((img) => {
          if (!alive) { img.src = ''; return; }
          if (needMeasure && img.naturalWidth && img.naturalHeight) onMeasure?.(file._id, img.naturalWidth, img.naturalHeight);
          paint(img, img.naturalWidth, img.naturalHeight);
          img.src = '';
        })
        .catch(() => {})
        .finally(finish);
      stop = () => { finish(); };
    } else if (isVid(file)) {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.crossOrigin = 'anonymous';
      const end = () => { window.clearTimeout(t); v.onloadeddata = null; v.onerror = null; v.removeAttribute('src'); v.load(); finish(); };
      const t = window.setTimeout(end, 10000);
      v.onloadeddata = () => { if (alive && v.videoWidth) paint(v, v.videoWidth, v.videoHeight); end(); };
      // (a site that does not allow reading the video back: tried again without asking, drawn but not kept)
      let retried = false;
      v.onerror = () => { if (retried || !alive) return end(); retried = true; v.removeAttribute('crossorigin'); v.src = `${file.cdn_url}#t=1`; };
      // (1 s in: many recordings start on a black frame)
      v.src = `${file.cdn_url}#t=1`;
      stop = end;
    } else {
      finish();
    }
    return () => { alive = false; stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file._id, file.thumbnail_url, file.cdn_url]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={`absolute inset-0 h-full w-full transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'} ${className}`}
    />
  );
}

// ---- PDF first page: pdf.js (shipped with the app), at most 2 PDFs at a time, files over 25 MB are skipped ----
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || 'https://api.classgrid.in';
const PDF_MAX_BYTES = 25 * 1024 * 1024;
let pdfActive = 0;
const pdfWaiting: Array<() => void> = [];
const pdfSlot = () => new Promise<() => void>((resolve) => {
  const go = () => { pdfActive++; resolve(() => { pdfActive--; pdfWaiting.shift()?.(); }); };
  if (pdfActive < 2) go(); else pdfWaiting.push(go);
});
async function renderPdfFirstPage(file: LibraryFile, signal: AbortSignal, paint: (c: HTMLCanvasElement) => void) {
  if (file.size_bytes && file.size_bytes > PDF_MAX_BYTES) throw new Error('too big');
  const release = await pdfSlot();
  try {
    if (signal.aborted) return;
    const res = await fetch(`${API_BASE}/api/ai/library/${file._id}/content`, { credentials: 'include', signal });
    if (!res.ok) throw new Error(String(res.status));
    const data = new Uint8Array(await res.arrayBuffer());
    if (signal.aborted) return;
    const { pdfjs } = await import('react-pdf');
    if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;
    const doc = await pdfjs.getDocument({ data }).promise;
    try {
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2, 480 / base.width) });
      const c = document.createElement('canvas');
      c.width = Math.round(viewport.width);
      c.height = Math.round(viewport.height);
      const ctx = c.getContext('2d');
      if (!ctx || signal.aborted) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, canvas: c, viewport } as any).promise;
      if (!signal.aborted) paint(c);
      c.width = 0; c.height = 0;
    } finally {
      doc.destroy();
    }
  } finally {
    release();
  }
}

// Type tiles for files we can't draw a picture of: neutral theme tokens only (muted tile, card icon box). Every kind
// has its own icon, so a ZIP, an APK, a font and a code file never look the same.
const TYPE_STYLE: Record<string, { Icon: typeof FileIcon }> = {
  pdf: { Icon: FileText },
  word: { Icon: FileText },
  excel: { Icon: FileSpreadsheet },
  powerpoint: { Icon: Presentation },
  text: { Icon: Type },
  svg: { Icon: PenTool },
  archive: { Icon: FileArchive },
  app: { Icon: Smartphone },
  design: { Icon: PenTool },
  font: { Icon: FileType2 },
  code: { Icon: FileCode },
  audio: { Icon: Music },
  other: { Icon: FileIcon },
};
function TypeTile({ file }: { file: LibraryFile }) {
  const s = TYPE_STYLE[kindOf(file)] || TYPE_STYLE.other!;
  const ext = (file.original_name.split('.').pop() || '').toUpperCase().slice(0, 5) || 'FILE';
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted px-3 text-center">
      <div className="flex size-11 items-center justify-center rounded-xl border border-border bg-card text-foreground">
        <s.Icon className="size-5" />
      </div>
      <span className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-secondary-foreground">{ext}</span>
      <span className="line-clamp-2 max-w-full break-all text-[12px] text-muted-foreground">{file.original_name}</span>
    </div>
  );
}

const isPdf = (f: LibraryFile) => f.file_type === 'pdf' || f.mime_type === 'application/pdf';
const hasPicture = (f: LibraryFile) => kindHasPicture(f);

/** Is this element near the screen? (for tiles in lists that are not virtualised: Sources, Recycle bin, Albums) */
function useNear<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(!!e?.isIntersecting), { rootMargin: '300px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, near };
}

function Preview({ file, onMeasure }: { file: LibraryFile; onMeasure?: Props['onMeasure'] }) {
  const { ready, done } = useLoadSlot();
  return ready ? <TilePreview file={file} onMeasure={onMeasure} onDone={done} /> : null;
}

/**
 * One tile's content, used by every Library screen: the real photo, a video's frame (the video plays while the mouse
 * is on it), a PDF's first page, or a coloured type tile. Only tiles near the screen load, a few at a time.
 * Put it in a `group relative overflow-hidden` box.
 */
export const LibraryTileContent = React.memo(function LibraryTileContent({ file, onMeasure }: { file: LibraryFile; onMeasure?: Props['onMeasure'] }) {
  const { ref, near } = useNear<HTMLDivElement>();
  const [hover, setHover] = useState(false);
  const hoverTimer = useRef(0);
  const vid = isVid(file);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  return (
    <div
      ref={ref}
      className="absolute inset-0 bg-muted"
      onMouseEnter={vid ? () => { hoverTimer.current = window.setTimeout(() => setHover(true), 250); } : undefined}
      onMouseLeave={vid ? () => { window.clearTimeout(hoverTimer.current); setHover(false); } : undefined}
    >
      {!hasPicture(file) ? (
        <>
          <TypeTile file={file} />
          {near && (isPptxFile(file) || isSheetFile(file)) && <OfficeTile file={file} />}
        </>
      ) : tileCache.has(tileKey(file)) ? <KeptTile url={tileCache.get(tileKey(file))!} /> : near && <Preview file={file} onMeasure={onMeasure} />}
      {vid && hover && near && (
        <video src={file.cdn_url} autoPlay muted loop playsInline preload="auto" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
      )}
      {vid && (
        <div className="absolute left-2 top-2 flex h-[26px] items-center gap-1 rounded-full bg-black/55 px-2 text-[11px] font-medium text-white backdrop-blur-sm transition-opacity duration-150 group-hover:opacity-0">
          <Play className="h-3 w-3 fill-current" />
        </div>
      )}
      {isPdf(file) && hasPicture(file) && (
        <div className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-white backdrop-blur-sm">PDF</div>
      )}
      {isSvg(file) && hasPicture(file) && (
        <div className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-white backdrop-blur-sm">SVG</div>
      )}
      {!hasPicture(file) && officeBadge(file) && near && (
        <div className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-white backdrop-blur-sm">{officeBadge(file)}</div>
      )}
      {!hasPicture(file) && !officeBadge(file) && kindBadge(file) && (
        <div className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-white backdrop-blur-sm">{kindBadge(file)}</div>
      )}
    </div>
  );
});

const TileContent = LibraryTileContent;

interface Cell { f: LibraryFile; left: number; w: number; h: number }
interface Row { top: number; h: number; cells: Cell[]; month: string; date: string; header?: string }

function buildRows(groups: MonthGroup[], layout: GridPrefs, width: number): { rows: Row[]; total: number; months: GridLayoutInfo['months'] } {
  const m = metricsOf(layout);
  const RIVER_ROW_H = m.size;
  const rows: Row[] = [];
  const months: GridLayoutInfo['months'] = [];
  let y = 0;
  const push = (cells: Cell[], h: number, month: string) => {
    const date = cells[0]?.f.created_at || '';
    rows.push({ top: y, h, cells, month, date });
    y += h + m.gap;
  };
  for (const g of groups) {
    months.push({ key: g.key, year: g.year, top: y });
    // Date: Inline puts the month's name above its tiles. Dynamic shows the first month in the date box at the top and
    // puts each later month's name above its tiles too, so the empty end of a month's last row reads as the month's end
    // (owner, 2026-11-30: "explain this gap", then "fix it")
    if (layout.date === 'inline' || months.length > 1) {
      rows.push({ top: y, h: HEADER_H, cells: [], month: g.key, date: g.files[0]?.created_at || '', header: g.label });
      y += HEADER_H;
    }
    if (layout.shape === 'river') {
      let row: LibraryFile[] = [];
      let sum = 0;
      const flush = (last: boolean) => {
        if (!row.length) return;
        const full = sum * RIVER_ROW_H + m.gap * (row.length - 1) >= width;
        const h = full || !last ? (width - m.gap * (row.length - 1)) / sum : RIVER_ROW_H;
        let x = 0;
        push(row.map(f => { const w = aspectOf(f) * h; const c = { f, left: x, w, h }; x += w + m.gap; return c; }), h, g.key);
        row = []; sum = 0;
      };
      for (const f of g.files) {
        row.push(f); sum += aspectOf(f);
        if (sum * RIVER_ROW_H + m.gap * (row.length - 1) >= width) flush(false);
      }
      flush(true);
    } else {
      const cols = Math.max(1, Math.round((width + m.gap) / (m.size + m.gap)));
      const size = (width - m.gap * (cols - 1)) / cols;
      for (let i = 0; i < g.files.length; i += cols) {
        push(g.files.slice(i, i + cols).map((f, j) => ({ f, left: j * (size + m.gap), w: size, h: size })), size, g.key);
      }
    }
  }
  return { rows, total: Math.max(0, y - m.gap), months };
}

export default function GalleryGrid({ files, layout, onOpen, onMeasure, renderActions, scrollEl, onLayoutInfo, selectedIds, onToggleSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [range, setRange] = useState<[number, number]>([0, 1600]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const groups = useMemo(() => groupByMonth(files), [files]);
  const { rows, total, months } = useMemo(() => (width > 0 ? buildRows(groups, layout, width) : { rows: [], total: 0, months: [] }), [groups, layout, width]);

  useEffect(() => {
    onLayoutInfo?.({ total, months, rows: rows.map(r => ({ top: r.top, date: r.date })) });
  }, [rows, total, months, onLayoutInfo]);

  // the visible window of the grid, plus one screen above and below; updated at most once a frame
  useEffect(() => {
    const sc = scrollEl;
    const el = ref.current;
    if (!sc || !el) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const gridTop = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
      const vh = sc.clientHeight;
      const from = sc.scrollTop - gridTop - vh;
      const to = sc.scrollTop - gridTop + vh * 2;
      setRange(r => (Math.abs(r[0] - from) < vh / 4 && Math.abs(r[1] - to) < vh / 4 ? r : [from, to]));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(measure); };
    measure();
    sc.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { sc.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [scrollEl, total]);

  // binary search the first row in view
  let lo = 0, hi = rows.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; const r = rows[mid]!; if (r.top + r.h < range[0]) lo = mid + 1; else hi = mid; }
  const visible: Row[] = [];
  for (let i = lo; i < rows.length && rows[i]!.top <= range[1]; i++) visible.push(rows[i]!);

  const m = metricsOf(layout);
  const canSelect = !!onToggleSelect;
  const selecting = canSelect && !!selectedIds && selectedIds.size > 0;
  return (
    // (the tiles sit straight in the grid, each keyed by its file, so when the zoom, the density or the width changes
    // the same tile glides to its new place and size, like OneDrive Photos, instead of the rows being drawn again)
    <div ref={ref} className="relative w-full transition-[height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ height: total }}>
      {visible.map((r) => r.header && (
        <div key={`h-${r.month}`} className="absolute left-0 right-0 flex items-end pb-2.5 text-[16px] font-semibold text-foreground transition-[top] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ top: r.top, height: r.h }}>{r.header}</div>
      ))}
      {/* (one flat list keyed by file: a tile that moves to another row keeps its element, so it glides there) */}
      {visible.flatMap((r) => (
          r.cells.map(({ f, left, w, h }) => {
            const sel = selecting && selectedIds!.has(f._id);
            return (
              <div
                key={f._id}
                role="button"
                tabIndex={0}
                aria-label={f.original_name}
                aria-pressed={selecting ? sel : undefined}
                onClick={(e) => {
                  if (canSelect && (selecting || e.ctrlKey || e.metaKey || e.shiftKey)) { e.preventDefault(); onToggleSelect!(f, e); }
                  else onOpen(f);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { if (selecting) onToggleSelect!(f, e); else onOpen(f); }
                  else if (e.key === ' ' && canSelect) { e.preventDefault(); onToggleSelect!(f, e); }
                }}
                style={{ position: 'absolute', top: r.top, left, width: w, height: h, borderRadius: m.radius }}
                className={`group cursor-pointer overflow-hidden outline-none [contain:strict] transition-[top,left,width,height,border-radius] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:ring-2 focus-visible:ring-ring ${sel ? 'bg-background' : 'bg-muted'}`}
              >
                {/* (selected: the picture steps in a little and gets a --primary ring, like Photos; a transform, no reload) */}
                <div
                  style={{ borderRadius: m.radius }}
                  className={`absolute inset-0 transition-transform duration-150 ${sel ? 'scale-[0.9] ring-2 ring-primary ring-offset-2 ring-offset-background' : ''}`}
                >
                  <div style={{ borderRadius: m.radius }} className="absolute inset-0 overflow-hidden">
                    <TileContent file={f} onMeasure={onMeasure} />
                  </div>
                </div>
                {/* (the hover buttons sit bottom-right; they are hidden while selecting so a click only toggles) */}
                {!selecting && renderActions(f)}
                {canSelect && (
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={sel ? 'Unselect' : 'Select'}
                    title={sel ? 'Unselect' : 'Select'}
                    onClick={(e) => { e.stopPropagation(); e.preventDefault(); onToggleSelect!(f, e); }}
                    className={`absolute right-2 top-2 z-10 flex size-6 items-center justify-center rounded-full border-2 border-white shadow transition-opacity duration-150 cursor-pointer ${
                      sel ? 'bg-primary text-primary-foreground opacity-100' : `bg-black/20 text-transparent hover:bg-black/35 ${selecting ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'}`
                    }`}
                  >
                    <Check className="size-3.5" strokeWidth={3} />
                  </button>
                )}
              </div>
            );
          })
      ))}
    </div>
  );
}
