// Our own Excel / CSV viewer for the file preview, everywhere (owner, 2026-11-29): the bytes are fetched the same way
// the PDF and PPTX viewers fetch them (EditorPdfPreview / PptxPreview), so the website, the desktop app, Classgrid
// Code's panel and the Library all work. Read with SheetJS (already in the client), drawn as a grid with the sheet
// names as tabs. Nothing is uploaded and no outside viewer is used.
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Spinner } from "@/components/marketing_ui/spinner";
import { fetchWithRescue } from "@/lib/rescue";

type EditorDesktop = { fetchFile?: (url: string) => Promise<{ type: string; data: string } | null> };
const desk = () => (window as unknown as { classgridDesktop?: EditorDesktop }).classgridDesktop;

const MAX_ROWS = 2000;

export default function SheetPreview({ src, contentUrl, onOpenNative }: { src: string; contentUrl?: string; onOpenNative?: () => void }) {
  const [book, setBook] = useState<{ names: string[]; rows: Record<string, (string | number)[][]> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [sheet, setSheet] = useState(0);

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
        const rows: Record<string, (string | number)[][]> = {};
        for (const name of wb.SheetNames) {
          const ws = wb.Sheets[name];
          rows[name] = ws ? (XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" }) as (string | number)[][]).slice(0, MAX_ROWS) : [];
        }
        if (!gone) setBook({ names: wb.SheetNames, rows });
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => { gone = true; };
  }, [src, contentUrl]);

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

  const name = book.names[sheet] ?? "";
  const rows = book.rows[name] || [];
  const cols = rows.reduce((n, r) => Math.max(n, r.length), 0);
  const letter = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

  return (
    <div className="absolute inset-0 flex flex-col bg-background">
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="border-collapse text-[12.5px]">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sticky left-0 z-20 min-w-10 border border-border bg-secondary px-2 py-1" />
              {Array.from({ length: cols }, (_, c) => (
                <th key={c} className="min-w-24 border border-border bg-secondary px-2 py-1 font-medium text-muted-foreground">{letter(c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="sticky left-0 border border-border bg-secondary px-2 py-1 text-right text-muted-foreground">{i + 1}</td>
                {Array.from({ length: cols }, (_, c) => (
                  <td key={c} className="max-w-[320px] truncate border border-border px-2 py-1" title={String(r[c] ?? "")}>{String(r[c] ?? "")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-4 text-sm text-muted-foreground">This sheet is empty.</p>}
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
