// Library tiles for PowerPoint and Excel files show what's inside, like a PDF tile shows its first page (owner,
// 2026-11-30: "don't show a generic icon, show what's inside the file, just like PDF"): a .pptx tile draws its first
// slide with our own slide drawing, an Excel / CSV tile draws the top of its first sheet. The file is read through our
// own server (the CDN sends no CORS headers), at most 2 at a time, files over 25 MB keep the type tile. Each file is
// read once per visit (kept in memory, only the part the tile needs).
import { useEffect, useRef, useState } from 'react';
import type { LibraryFile } from './types';
import { readPptx, type PptxDeck, type PptxSlide } from '../pptx/pptxModel';
import { SlideCanvas } from '../pptx/PptxView';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || 'https://api.classgrid.in';
const MAX_BYTES = 25 * 1024 * 1024;
const SHEET_ROWS = 14;
const SHEET_COLS = 6;

const ext = (f: LibraryFile) => (f.original_name.split('.').pop() || '').toLowerCase();
export const isPptxFile = (f: LibraryFile) =>
  ext(f) === 'pptx' || f.mime_type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const isSheetFile = (f: LibraryFile) =>
  ['xlsx', 'xls', 'xlsm', 'csv', 'ods'].includes(ext(f)) ||
  f.mime_type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || f.mime_type === 'application/vnd.ms-excel';
export const officeBadge = (f: LibraryFile) => (isPptxFile(f) ? 'PPTX' : isSheetFile(f) ? ext(f).toUpperCase() : '');

type Got =
  | { kind: 'slide'; deck: Pick<PptxDeck, 'width' | 'height'>; slide: PptxSlide }
  | { kind: 'sheet'; rows: string[][] }
  | { kind: 'none' };
const cache = new Map<string, Got>();
const pending = new Map<string, Promise<Got>>();

let active = 0;
const waiting: Array<() => void> = [];
const slot = () => new Promise<() => void>((resolve) => {
  const go = () => { active++; resolve(() => { active--; waiting.shift()?.(); }); };
  if (active < 2) go(); else waiting.push(go);
});

async function read(file: LibraryFile): Promise<Got> {
  if (file.size_bytes && file.size_bytes > MAX_BYTES) return { kind: 'none' };
  const release = await slot();
  try {
    const res = await fetch(`${API_BASE}/api/ai/library/${file._id}/content`, { credentials: 'include' });
    if (!res.ok) return { kind: 'none' };
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (isPptxFile(file)) {
      const deck = await readPptx(bytes);
      const slide = deck.slides[0];
      return slide ? { kind: 'slide', deck: { width: deck.width, height: deck.height }, slide } : { kind: 'none' };
    }
    const XLSX = await import('xlsx');
    const wb = XLSX.read(bytes, { type: 'array', sheetRows: SHEET_ROWS });
    const ws = wb.SheetNames[0] ? wb.Sheets[wb.SheetNames[0]] : undefined;
    if (!ws) return { kind: 'none' };
    const rows = (XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }) as unknown[][])
      .slice(0, SHEET_ROWS)
      .map((r) => r.slice(0, SHEET_COLS).map((c) => String(c ?? '')));
    return rows.length ? { kind: 'sheet', rows } : { kind: 'none' };
  } catch {
    return { kind: 'none' };
  } finally {
    release();
  }
}

function load(file: LibraryFile): Promise<Got> {
  const hit = cache.get(file._id);
  if (hit) return Promise.resolve(hit);
  let p = pending.get(file._id);
  if (!p) {
    p = read(file).then((g) => { cache.set(file._id, g); pending.delete(file._id); return g; });
    pending.set(file._id, p);
  }
  return p;
}

/** Drawn over the type tile once the file is read; the type tile stays when it can't be read. */
export default function OfficeTile({ file }: { file: LibraryFile }) {
  const [got, setGot] = useState<Got | null>(() => cache.get(file._id) || null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);

  useEffect(() => {
    let alive = true;
    if (!cache.has(file._id)) load(file).then((g) => { if (alive) setGot(g); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file._id]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [got]);

  if (!got || got.kind === 'none') return null;

  if (got.kind === 'slide') {
    const slideW = Math.max(1, w - 16);
    return (
      <div ref={boxRef} className="pointer-events-none absolute inset-0 flex items-center justify-center bg-muted">
        {w > 0 && (
          <div className="overflow-hidden rounded-sm shadow-sm ring-1 ring-border" style={{ width: slideW }}>
            <SlideCanvas deck={got.deck as PptxDeck} slide={got.slide} width={slideW} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={boxRef} className="pointer-events-none absolute inset-0 overflow-hidden bg-white text-[10px] leading-none text-zinc-800">
      <table className="w-full table-fixed border-collapse">
        <tbody>
          {got.rows.map((r, ri) => (
            <tr key={ri} className={ri === 0 ? 'bg-zinc-100 font-semibold' : ''}>
              {Array.from({ length: SHEET_COLS }, (_, ci) => (
                <td key={ci} className="h-[18px] truncate border border-zinc-200 px-1">{r[ci] || ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
