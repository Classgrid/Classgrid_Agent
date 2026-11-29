// Our own Excel / CSV viewer for the file preview, everywhere (owner, 2026-11-29): the bytes are fetched the same way
// the PDF and PPTX viewers fetch them (EditorPdfPreview / PptxPreview), so the website, the desktop app, Classgrid
// Code's panel and the Library all work. Read with SheetJS (already in the client), drawn as a grid with the sheet
// names as tabs. Nothing is uploaded and no outside viewer is used.
// Only the cells on screen are drawn (owner, 2026-11-30: "scroll bar not working, too slow, doesn't move"): a whole
// sheet as one <table> was thousands of cells, so scrolling crawled. Rows and columns have fixed sizes, the scroll box
// has the full size of the sheet, and the rows / columns in view (plus a few around them) are drawn as it moves.
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Spinner } from "@/components/marketing_ui/spinner";
import { fetchWithRescue } from "@/lib/rescue";

type EditorDesktop = { fetchFile?: (url: string) => Promise<{ type: string; data: string } | null> };
const desk = () => (window as unknown as { classgridDesktop?: EditorDesktop }).classgridDesktop;

const MAX_ROWS = 100000;
const ROW_H = 28;
const HEAD_H = 28;
const MIN_COL = 64;
const MAX_COL = 280;
const OVERSCAN_ROWS = 12;
const OVERSCAN_COLS = 3;

const letter = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

// First index whose start is past `x` (offsets[i] = left edge of column i, offsets[n] = total)
function findCol(offsets: number[], x: number) {
  let lo = 0, hi = offsets.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((offsets[mid] ?? 0) <= x) lo = mid; else hi = mid - 1;
  }
  return Math.max(0, lo);
}

export default function SheetPreview({ src, contentUrl, onOpenNative }: { src: string; contentUrl?: string; onOpenNative?: () => void }) {
  const [book, setBook] = useState<{ names: string[]; rows: Record<string, string[][]> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [sheet, setSheet] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, left: 0, w: 800, h: 600 });
  const frame = useRef(0);

  useEffect(() => {
    let gone = false;
    setBook(null);
    setFailed(false);
    setSheet(0);
    (async () => {
      try {
        let buf: ArrayBuffer;
        if (/^(blob|data):/i.test(src)) buf = await (await fetch(src)).arrayBuffer();
        else {
          const fetchFile = desk()?.fetchFile;
          if (fetchFile) {
            const got = await fetchFile(src);
            if (!got?.data) throw new Error("the sheet couldn't be loaded");
            const raw = atob(got.data);
            const bytes = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
            buf = bytes.buffer as ArrayBuffer;
          } else {
            // (the link itself first; a site that doesn't allow it, through our own server when we have its address)
            let res = await fetch(src).catch(() => null);
            if ((!res || !res.ok) && contentUrl) res = await fetchWithRescue(contentUrl, { credentials: "include" }).catch(() => null);
            if (!res || !res.ok) throw new Error("the sheet couldn't be loaded");
            buf = await res.arrayBuffer();
          }
        }
        const XLSX = await import("xlsx");
        const wb = XLSX.read(buf, { type: "array" });
        const rows: Record<string, string[][]> = {};
        for (const name of wb.SheetNames) {
          const ws = wb.Sheets[name];
          const got = ws ? (XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" }) as unknown[][]).slice(0, MAX_ROWS) : [];
          rows[name] = got.map((r) => r.map((v) => (v == null ? "" : String(v))));
        }
        if (!gone) setBook({ names: wb.SheetNames, rows });
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => { gone = true; };
  }, [src, contentUrl]);

  const name = book?.names[sheet] ?? "";
  const rows = useMemo(() => book?.rows[name] || [], [book, name]);
  const cols = useMemo(() => rows.reduce((n, r) => Math.max(n, r.length), 0), [rows]);
  const numW = Math.max(48, String(rows.length).length * 9 + 24);

  // Column widths from the first 300 rows' text, so a column fits what is in it
  const offsets = useMemo(() => {
    const widths = Array.from({ length: cols }, () => MIN_COL);
    const sample = rows.slice(0, 300);
    for (const r of sample) for (let c = 0; c < cols; c++) {
      const w = Math.min(MAX_COL, (r[c]?.length || 0) * 7.4 + 22);
      if (w > (widths[c] ?? MIN_COL)) widths[c] = w;
    }
    const out = [0];
    for (let c = 0; c < cols; c++) out.push((out[c] ?? 0) + Math.round(widths[c] ?? MIN_COL));
    return out;
  }, [rows, cols]);
  const gridW = offsets[cols] ?? 0;
  const totalW = numW + gridW;
  const totalH = HEAD_H + rows.length * ROW_H;

  // Back to the top-left when the sheet changes
  useEffect(() => {
    const box = boxRef.current;
    if (box) { box.scrollTop = 0; box.scrollLeft = 0; }
  }, [name]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => setView((v) => ({ ...v, w: box.clientWidth, h: box.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => { ro.disconnect(); cancelAnimationFrame(frame.current); };
  }, [book]);

  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const box = boxRef.current;
      if (box) setView({ top: box.scrollTop, left: box.scrollLeft, w: box.clientWidth, h: box.clientHeight });
    });
  };

  if (failed) {
    return (
      <div className="absolute inset-0 flex items-center justify-center p-6 text-sm text-muted-foreground">
        This sheet couldn't be shown here. Download it to open it.
      </div>
    );
  }
  if (!book) {
    return <div className="absolute inset-0 flex items-center justify-center"><Spinner className="size-5" /></div>;
  }

  const r0 = Math.max(0, Math.floor((view.top) / ROW_H) - OVERSCAN_ROWS);
  const r1 = Math.min(rows.length, Math.ceil((view.top + view.h) / ROW_H) + OVERSCAN_ROWS);
  const c0 = cols ? Math.max(0, findCol(offsets, view.left) - OVERSCAN_COLS) : 0;
  const c1 = cols ? Math.min(cols, findCol(offsets, view.left + view.w) + 1 + OVERSCAN_COLS) : 0;
  const visRows: number[] = [];
  for (let r = r0; r < r1; r++) visRows.push(r);
  const visCols: number[] = [];
  for (let c = c0; c < c1; c++) visCols.push(c);

  const cell = "absolute box-border truncate border-b border-r border-border px-2 leading-[27px]";

  return (
    <div className="absolute inset-0 flex flex-col bg-background">
      <div
        ref={boxRef}
        onScroll={onScroll}
        tabIndex={0}
        className="relative flex-1 min-h-0 overflow-auto outline-none text-[12.5px] [&::-webkit-scrollbar]:size-3 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-[3px] [&::-webkit-scrollbar-thumb]:border-solid [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-clip-padding [&::-webkit-scrollbar-thumb]:bg-muted-foreground/45 hover:[&::-webkit-scrollbar-thumb]:bg-muted-foreground/70 [&::-webkit-scrollbar-corner]:bg-transparent"
      >
        <div className="relative" style={{ width: totalW, height: totalH }}>
          {/* column letters, stuck to the top */}
          <div className="sticky top-0 z-20" style={{ width: totalW, height: HEAD_H }}>
            <div className="sticky left-0 z-30 box-border border-b border-r border-border bg-secondary" style={{ width: numW, height: HEAD_H }} />
            {visCols.map((c) => (
              <div key={c} className={`${cell} top-0 bg-secondary text-center font-medium text-muted-foreground`} style={{ left: numW + (offsets[c] ?? 0), width: (offsets[c + 1] ?? 0) - (offsets[c] ?? 0), height: HEAD_H }}>{letter(c)}</div>
            ))}
          </div>

          {/* row numbers, stuck to the left */}
          <div className="sticky left-0 z-10 bg-secondary" style={{ width: numW, height: rows.length * ROW_H }}>
            {visRows.map((r) => (
              <div key={r} className={`${cell} left-0 text-right text-muted-foreground`} style={{ top: r * ROW_H, width: numW, height: ROW_H }}>{r + 1}</div>
            ))}
          </div>

          {/* the cells in view */}
          {visRows.map((r) => {
            const row = rows[r] || [];
            return visCols.map((c) => {
              const v = row[c] ?? "";
              return (
                <div key={`${r}:${c}`} className={cell} title={v.length > 30 ? v : undefined} style={{ top: HEAD_H + r * ROW_H, left: numW + (offsets[c] ?? 0), width: (offsets[c + 1] ?? 0) - (offsets[c] ?? 0), height: ROW_H }}>{v}</div>
              );
            });
          })}
        </div>
        {!rows.length && <p className="absolute left-0 top-8 p-4 text-sm text-muted-foreground">This sheet is empty.</p>}
      </div>
      {book.names.length > 1 && (
        <div className="shrink-0 flex items-center gap-1 overflow-x-auto border-t border-border px-2 py-1 [scrollbar-width:none]">
          {book.names.map((n, i) => (
            <button key={n} onClick={() => setSheet(i)} className={`shrink-0 h-7 px-3 rounded-md text-[13px] ${i === sheet ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{n}</button>
          ))}
        </div>
      )}
      {onOpenNative && (
        <div className="shrink-0 flex items-center justify-end border-t border-border px-2 py-1">
          <button onClick={onOpenNative} title="Open in Excel" className="flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"><ExternalLink className="size-4" />Open in Excel</button>
        </div>
      )}
    </div>
  );
}
