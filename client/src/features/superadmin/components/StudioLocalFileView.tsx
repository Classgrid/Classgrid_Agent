// Studio's file tab in the desktop app: a file on this computer that the agent worked on (or the user clicked), shown
// like a code editor's agent shows it: PDF pages with a page and zoom bar, Excel and CSV sheets, Word pages,
// pictures, video, sound and text. The app hands the file to these screens only (see desktop/main.js).
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs, usePageContext } from "react-pdf";
import { ChevronLeft, ChevronRight, ExternalLink, FolderOpen, Maximize, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { MARKDOWN_PAGE_UP_TO, StudioMarkdownBody } from "./StudioMarkdownBody";
import { Spinner } from "@/components/marketing_ui/spinner";
import { shikiLangForFile, shikiLines, shikiLinesInPieces } from "@/lib/shikiCode";
import { useShikiTheme } from "@/lib/useShikiTheme";
import { FileBadge, OPEN_LOCAL_FILE_EVENT } from "@/components/ai/components/stepper/ProjectToolSteps";
import PptxPreview from "@/components/ai/components/pptx/PptxPreview";
import pdfWorker from "../../../../node_modules/react-pdf/node_modules/pdfjs-dist/build/pdf.worker.min.mjs?url";
export { pdfWorker as pdfWorkerUrl };
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

type Desktop = {
  fileUrl?: (file: string) => string;
  fileInfo?: (file: string) => Promise<{ exists: boolean; isFile?: boolean; size?: number; modified?: number }>;
  openPath?: (file: string) => Promise<void>;
  showInFolder?: (file: string) => Promise<void>;
};
const desktop = () => (window as unknown as { classgridDesktop?: Desktop }).classgridDesktop;
export const hasLocalFiles = () => typeof desktop()?.fileUrl === "function";

export const baseName = (p = "") => String(p).replace(/\\/g, "/").replace(/\/+$/, "").split("/").pop() || p;
const extOf = (p: string) => (baseName(p).match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();
const sizeText = (n = 0) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} bytes`);

const IMAGE = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico"]);
const VIDEO = new Set(["mp4", "webm", "mov"]);
const AUDIO = new Set(["mp3", "wav", "ogg", "m4a"]);
const SHEET = new Set(["xlsx", "xls", "xlsm", "csv", "ods"]);
const WORD = new Set(["docx"]);
const MARKDOWN = new Set(["md", "markdown", "mdx"]);
// Files the viewer shows as a picture of what's inside, not as text
const BINARY = new Set([...IMAGE, ...VIDEO, ...AUDIO, ...SHEET, ...WORD, "pdf", "doc", "ppt", "pptx", "zip", "rar", "7z", "exe", "dll", "msi", "iso"]);
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 2000;

const iconBtn = "flex items-center justify-center size-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-40 disabled:hover:bg-transparent";

export function StudioLocalFileView({ path }: { path: string }) {
  const [info, setInfo] = useState<{ exists: boolean; size?: number; modified?: number } | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    setInfo(null);
    desktop()?.fileInfo?.(path).then(setInfo).catch(() => setInfo({ exists: false }));
  }, [path, reload]);
  const url = useMemo(() => `${desktop()?.fileUrl?.(path) || ""}${reload ? `?r=${reload}` : ""}`, [path, reload]);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="shrink-0 flex items-center gap-2 h-11 pl-3 pr-2 border-b border-border">
        <FileBadge path={path} />
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground" title={path}>{path}</span>
        {info?.exists && <span className="shrink-0 text-xs text-muted-foreground">{sizeText(info.size)}</span>}
        <button className={iconBtn} onClick={() => setReload(Date.now())} title="Reload" aria-label="Reload"><RotateCw className="size-4" /></button>
        <button className={iconBtn} onClick={() => desktop()?.showInFolder?.(path)} title="Show in File Explorer" aria-label="Show in File Explorer"><FolderOpen className="size-4" /></button>
        <button className={iconBtn} onClick={() => desktop()?.openPath?.(path)} title="Open with your computer's app" aria-label="Open with your computer's app"><ExternalLink className="size-4" /></button>
      </div>
      <div className="relative flex-1 min-h-0 bg-[#f5f5f5] dark:bg-[#141414]">
        {!info ? (
          <Centered><Spinner className="size-5" /></Centered>
        ) : !info.exists ? (
          <Centered><p className="text-sm text-muted-foreground">This file isn't there any more.</p></Centered>
        ) : (
          <FileContent url={url} name={path} size={info.size} path={path} />
        )}
      </div>
    </div>
  );
}

// What's inside a file, by its kind: a file on this computer (path) or one online (url only, like an upload on the
// website); kinds that can't be shown here open in the computer's own app, or download
export function FileContent({ url, name, size, path }: { url: string; name: string; size?: number; path?: string }) {
  const ext = extOf(name);
  return ext === "pdf" ? (
    <PdfView key={url} url={url} />
  ) : IMAGE.has(ext) ? (
    <div className="h-full overflow-auto flex items-center justify-center p-4"><img src={url} alt={baseName(name)} className="max-w-full max-h-full object-contain" /></div>
  ) : VIDEO.has(ext) ? (
    <div className="h-full flex items-center justify-center p-4"><video src={url} controls className="max-w-full max-h-full" /></div>
  ) : AUDIO.has(ext) ? (
    <Centered><audio src={url} controls /></Centered>
  ) : SHEET.has(ext) ? (
    <SheetView key={url} url={url} />
  ) : ext === "pptx" ? (
    <PptxPreview key={url} src={url} />
  ) : WORD.has(ext) ? (
    <WordView key={url} url={url} />
  ) : MARKDOWN.has(ext) && (size || 0) <= MAX_TEXT_BYTES ? (
    <MarkdownView key={url} url={url} path={path || ""} />
  ) : BINARY.has(ext) || (size || 0) > MAX_TEXT_BYTES ? (
    <OpenOutside path={path} url={url} name={name} size={size} />
  ) : (
    <TextView key={url} url={url} name={path || name} />
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center">{children}</div>;
}

function OpenOutside({ path, url, name, size }: { path?: string; url: string; name: string; size?: number }) {
  const btn = "h-9 px-4 inline-flex items-center rounded-lg border border-border bg-background text-sm font-medium hover:bg-secondary cursor-pointer";
  return (
    <Centered>
      <span className="[&_svg]:size-10 [&_span]:size-10"><FileBadge path={name} /></span>
      <p className="text-base font-medium">{baseName(name)}</p>
      <p className="text-sm text-muted-foreground">{size ? `${sizeText(size)} · ` : ""}{path ? "This kind of file opens in your computer's own app." : "This kind of file can't be shown here."}</p>
      {path ? (
        <button onClick={() => desktop()?.openPath?.(path)} className={btn}>Open {baseName(name)}</button>
      ) : (
        <a href={url} download={baseName(name)} target="_blank" rel="noopener noreferrer" className={btn}>Download {baseName(name)}</a>
      )}
    </Centered>
  );
}

// ── PDF: the pages one under another, with a page and zoom bar at the bottom ─────────────────────────────────
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

// One page's place in the PDF. Only the pages near the view are drawn; the others are white sheets of the same
// size, so the scroll bar and the page numbers stay right. Until 2026-12-04 every page of the PDF was drawn at once:
// a long or heavy PDF held a full picture of each page in memory, and the pane's drag and full screen hung the
// computer (owner: "only when I open a heavy PDF it hangs").
/** A page's height for a width of 1, the way it is shown (a page turned on its side counts turned) */
function pageRatio(p: { view: number[]; rotate: number }): number {
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = p.view;
  const w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
  if (!(w > 0 && h > 0)) return 0;
  return p.rotate % 180 !== 0 ? w / h : h / w;
}

// Whether a mouse button (or a finger) is down anywhere in the window: while it is, the PDF viewer starts no heavy
// work (a drag of the pane's edge, of a scroll bar, a selection)
let buttonDown = false;
let buttonWatched = false;
function watchButton() {
  if (buttonWatched || typeof window === "undefined") return;
  buttonWatched = true;
  const up = () => { buttonDown = false; };
  window.addEventListener("pointerdown", () => { buttonDown = true; }, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", up, true);
  window.addEventListener("blur", up);
  // (a button let go outside the window sends no "up": the next move without a button down says so)
  window.addEventListener("pointermove", (e) => { if (buttonDown && e.buttons === 0) buttonDown = false; }, true);
}

// A page's text (what the mouse selects and copies), laid over its drawing. It is put in a few words at a time, with
// a pause between the pieces in which the page draws and answers the mouse, and it waits while a button is down.
// The PDF library lays a page's whole text out in one go, measuring every word; in some PDFs each measurement takes
// milliseconds (measured in the app on 2026-12-04: about 4 ms a word, half a second and more for one page), and that
// one go froze the app each time a page was drawn. The words are the same and so is the layer; only the pace differs.
function PdfTextInPieces() {
  const context = usePageContext();
  const page = context?.page;
  const scale = context?.scale;
  const rotate = context?.rotate;
  const layerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layer = layerRef.current;
    if (!page || !layer || !scale) return;
    watchButton();
    let off = false;
    let task: InstanceType<typeof pdfjs.TextLayer> | null = null;
    const pause = () => new Promise<void>((done) => {
      const go = () => { if (off) { done(); return; } if (buttonDown) { setTimeout(go, 120); return; } done(); };
      const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o: { timeout: number }) => void }).requestIdleCallback;
      if (idle) idle(go, { timeout: 300 }); else setTimeout(go, 16);
    });
    (async () => {
      const content = await page.getTextContent({ includeMarkedContent: true });
      if (off) return;
      layer.innerHTML = "";
      let at = 0;
      let piece = 4; // (how many words go in at once: it grows while they are quick to lay out, and shrinks when they are slow)
      const source = new ReadableStream({
        async pull(controller) {
          if (off || at >= content.items.length) { controller.close(); return; }
          if (at > 0) {
            // (this is asked for the moment the piece before is taken, before that piece is laid out: the wait
            // for the next turn of the page is how long laying it out took. A piece is kept near 10 ms.)
            const taken = performance.now();
            await new Promise<void>((next) => setTimeout(next, 0));
            const took = Math.max(1, performance.now() - taken);
            piece = Math.min(400, Math.max(2, Math.round(piece * Math.min(4, 10 / took))));
            await pause();
            if (off) { controller.close(); return; }
          }
          controller.enqueue({ items: content.items.slice(at, at + piece), styles: content.styles, lang: content.lang });
          at += piece;
        },
      });
      task = new pdfjs.TextLayer({ container: layer, textContentSource: source, viewport: page.getViewport({ scale, rotation: rotate }) });
      await task.render();
      if (off) return;
      // (as the library does: the end of the text, so a selection dragged past the last line stops there)
      const end = document.createElement("div");
      end.className = "endOfContent";
      layer.append(end);
    })().catch(() => { /* (the page went away while its text was being laid out) */ });
    return () => { off = true; try { task?.cancel(); } catch { /* already over */ } };
  }, [page, scale, rotate]);
  return (
    <div
      ref={layerRef}
      className="react-pdf__Page__textContent textLayer"
      onMouseDown={() => layerRef.current?.classList.add("selecting")}
      onMouseUp={() => layerRef.current?.classList.remove("selecting")}
    />
  );
}

const PdfSheet = memo(function PdfSheet({ index, drawn, width, ratio, place, onRatio }: {
  index: number;
  drawn: boolean;
  width: number;
  ratio: number; // the page's height for a width of 1
  place: (index: number, el: HTMLDivElement | null) => void;
  onRatio: (index: number, ratio: number) => void;
}) {
  const height = Math.round(width * ratio);
  // The page is never white while it is drawn again at a new width (owner, 2026-12-04: "it shows a flash", "the PDF
  // shows blank pages"). The drawing already on screen stays, scaled to the new width, and the new drawing is made
  // out of sight on top of it; it takes the old one's place the moment it is ready. `shown` is the width of the
  // drawing on screen, `width` the width asked for.
  const [shown, setShown] = useState(width);
  if (!drawn && shown !== width) setShown(width); // (nothing is on screen for this page: no old drawing to keep)
  const widths = !drawn ? [] : shown === width ? [width] : [shown, width];
  const waiting = widths.length > 1;
  // The page's text (what the mouse selects and copies) is laid out ONCE, at the width the page had when it was
  // first drawn, and scaled to the page's width after that. It lies over the drawing as a layer of its own. Until
  // 2026-12-04 it was laid out again with every new drawing; measured in the app, that was where the time went
  // after a drag of the pane to wider: about 10 seconds of a 17-page PDF's drag test were spent measuring text, far
  // more than drawing the pages (owner: "when I drag it straight to the widest it still lags").
  const [textWidth, setTextWidth] = useState(width);
  if (!drawn && textWidth !== width) setTextWidth(width);
  return (
    <div ref={(el) => place(index, el)} data-page={index} className="relative overflow-hidden bg-white shadow-md" style={{ width, minHeight: height }}>
      {widths.map((w) => (
        // (one box per drawing, named by its width: when the new drawing takes over, its box stays and only its
        // styles change, so it is not drawn a second time)
        <div
          key={w}
          style={w !== shown
            ? { position: "absolute", left: 0, top: 0, visibility: "hidden" }
            : waiting ? { position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: `scale(${width / w})` } : undefined}
        >
          <Page
            pageNumber={index + 1}
            width={w}
            renderTextLayer={false}
            renderAnnotationLayer={false}
            onLoadSuccess={(p) => { const r = pageRatio(p); if (r) onRatio(index, r); }}
            onRenderSuccess={w !== shown ? () => setShown(w) : undefined}
            loading={<div style={{ width: w, height: Math.round(w * ratio) }} className="bg-white" />}
          />
        </div>
      ))}
      {drawn && (
        // (the text only: no drawing in this one, so it is see-through and the drawing under it shows)
        <div
          key="text"
          data-pdf-text
          style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: textWidth === width ? undefined : `scale(${width / textWidth})` }}
        >
          <Page pageNumber={index + 1} width={textWidth} renderMode="none" renderTextLayer={false} renderAnnotationLayer={false} canvasBackground="transparent" loading="" error="" noData="">
            <PdfTextInPieces />
          </Page>
        </div>
      )}
    </div>
  );
});

// (also Classgrid Code's file preview, with the PDF's bytes: its panel can't load the file itself, and its pdf.js
// worker is started from a copy of the worker's code, the panel's files being on another address)
export function PdfView({ url, data, workerSrc }: { url?: string; data?: Uint8Array; workerSrc?: string }) {
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc || pdfWorker; // shipped with the app, so PDFs open without internet
  const file = useMemo(() => (data ? { data: data.slice() } : url), [data, url]);
  const boxRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState<string | null>(null);
  const [width, setWidth] = useState(600); // the width the pages are drawn at, when they fit the viewer
  const [live, setLive] = useState(600); // the room for a page, once it has stopped changing (the % shown)
  const [zoom, setZoom] = useState<number | null>(null); // null = fit the width
  const [failed, setFailed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const [isFull, setIsFull] = useState(false);
  useEffect(() => {
    const on = () => setIsFull(!!document.fullscreenElement && document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    setZoom(null);
    rootRef.current?.requestFullscreen?.().catch(() => {});
  };

  // The pages follow the viewer's width without being drawn again. They are drawn once, and when the width changes
  // (the chat list sliding in or out, the pane's edge dragged, the window resized, full screen) the drawn pages are
  // scaled to the new width, which the browser does without laying anything out again. They are drawn again only
  // when they would be shown blown up (which blurs them) or at under half their size, once the width has stopped
  // changing.
  // Until 2026-12-04 the pages were drawn again after every change of width: each time the chat list opened or
  // closed the PDF went white and its text was laid out again, which held the whole page up (owner: "lagging is
  // 100 percent", "the left panel comes in and it lags").
  const PAD = 48; // (the room left and right of the pages: px-6 on both sides)
  const holdRef = useRef<HTMLDivElement>(null); // takes the pages' SHOWN height in the scroll box
  const docRef = useRef<HTMLDivElement>(null);
  const liveWidth = useRef(600); // the room for a page right now
  const drawnWidth = useRef(600); // the width the pages are drawn at
  drawnWidth.current = width;
  const fitting = useRef(true); // (a zoom the reader picked does not follow the width, so nothing is scaled)
  fitting.current = zoom === null;
  const by = useRef(1); // how much the drawn pages are scaled right now
  const byFor = useRef(600); // (the drawn width that scale was worked out for)
  const stretch = () => {
    const box = boxRef.current, hold = holdRef.current, doc = docRef.current;
    if (!box || !hold || !doc) return;
    const next = fitting.current && drawnWidth.current ? (liveWidth.current + PAD) / (drawnWidth.current + PAD) : 1;
    const was = by.current;
    const sameDrawing = byFor.current === drawnWidth.current;
    by.current = next;
    byFor.current = drawnWidth.current;
    if (Math.abs(next - 1) < 0.002) {
      doc.style.width = "";
      doc.style.transform = "";
      hold.style.height = "";
    } else {
      doc.style.width = `${drawnWidth.current + PAD}px`;
      doc.style.transformOrigin = "0 0";
      doc.style.transform = `scale(${next})`;
      hold.style.height = `${Math.ceil(doc.offsetHeight * next)}px`;
    }
    // (the same place in the PDF stays in view while the pages get smaller or larger)
    if (sameDrawing && was > 0 && Math.abs(next - was) > 0.002) box.scrollTop = box.scrollTop * (next / was);
  };
  useEffect(() => {
    const box = boxRef.current, doc = docRef.current;
    if (!box || !doc) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let first = true;
    // While a mouse button (or a finger) is down, nothing is drawn again: the pages are only scaled, and the
    // drawing waits until it is let go. A drag of the pane's edge that paused for a moment on its way wider drew
    // the pages again at each pause, and that is what still lagged (owner, 2026-12-04: "when I drag to make it big
    // it lags, when I make it small it does not").
    let held = false;
    let owed = false; // (a drawing is waiting for the button to be let go)
    const settle = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const now = liveWidth.current;
        setLive(now);
        if (held) { owed = true; return; }
        owed = false;
        setWidth((drawn) => (now > drawn * 1.04 || now < drawn * 0.5 ? now : drawn));
      }, ms);
    };
    const down = () => { held = true; };
    const up = () => { if (!held) return; held = false; if (owed) settle(120); };
    // (a button let go outside the window sends no "up": the next move without a button down says so)
    const move = (e: PointerEvent) => { if (held && e.buttons === 0) up(); };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("blur", up);
    // (the tab hidden behind another one has no size: nothing is scaled or drawn again for that, and the place read
    // in the PDF is put back when it shows again)
    let hidden = false;
    let lastTop = 0;
    const keepTop = () => { if (box.clientWidth) lastTop = box.scrollTop; };
    box.addEventListener("scroll", keepTop, { passive: true });
    const ro = new ResizeObserver(() => {
      if (!box.clientWidth) { hidden = true; return; }
      if (hidden) { hidden = false; if (box.scrollTop !== lastTop) box.scrollTop = lastTop; }
      const now = Math.max(200, box.clientWidth - PAD);
      liveWidth.current = now;
      if (first) { first = false; setWidth(now); setLive(now); return; }
      stretch();
      settle(180);
    });
    ro.observe(box);
    // (a page was drawn or its shape became known: the pages' height changed, the shown height follows)
    const grown = new ResizeObserver(() => {
      const hold = holdRef.current;
      if (hold && hold.style.height) hold.style.height = `${Math.ceil(doc.offsetHeight * by.current)}px`;
    });
    grown.observe(doc);
    return () => {
      ro.disconnect(); grown.disconnect(); if (timer) clearTimeout(timer);
      box.removeEventListener("scroll", keepTop);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("blur", up);
    };
  }, []);
  // (the pages were just drawn at a new width, or the zoom changed: the scale is worked out again, before the paint)
  useLayoutEffect(stretch);
  // Which pages are near the view (the view and one and a half views above and under it): only these are drawn
  const [near, setNear] = useState<ReadonlySet<number>>(() => new Set([0, 1]));
  const [ratios, setRatios] = useState<Record<number, number>>({}); // each page's own shape, once it is known
  const [firstRatio, setFirstRatio] = useState(1.294); // (A4 and Letter are close to this until the PDF says)
  const place = useCallback((index: number, el: HTMLDivElement | null) => { pageRefs.current[index] = el; }, []);
  const onRatio = useCallback((index: number, ratio: number) => {
    setRatios((was) => (Math.abs((was[index] ?? 0) - ratio) < 0.001 ? was : { ...was, [index]: ratio }));
  }, []);
  useEffect(() => {
    const box = boxRef.current;
    if (!box || !pages) return;
    const io = new IntersectionObserver((entries) => {
      setNear((was) => {
        const next = new Set(was);
        for (const entry of entries) {
          const index = Number((entry.target as HTMLElement).dataset.page);
          if (entry.isIntersecting) next.add(index); else next.delete(index);
        }
        if (next.size === was.size && [...next].every((n) => was.has(n))) return was;
        return next;
      });
    }, { root: box, rootMargin: "150% 0px" });
    pageRefs.current.slice(0, pages).forEach((el) => { if (el) io.observe(el); });
    return () => io.disconnect();
  }, [pages]);
  // The page in view, while scrolling
  const onScroll = () => {
    const box = boxRef.current;
    if (!box) return;
    // (measured on screen: the pages may be scaled, and then their own positions are not the shown ones)
    const line = box.getBoundingClientRect().top + box.clientHeight / 3;
    let at = 1;
    const sheets = pageRefs.current;
    for (let i = 0; i < sheets.length; i++) {
      const el = sheets[i];
      if (!el) continue;
      if (el.getBoundingClientRect().top > line) break;
      at = i + 1;
    }
    setPage(at);
  };
  const go = (n: number) => {
    const to = Math.min(Math.max(1, n), pages || 1);
    pageRefs.current[to - 1]?.scrollIntoView({ block: "start" });
    setPage(to);
  };
  const BASE = 612; // a page's width in PDF points
  const scale = zoom ?? live / BASE; // what the reader sees
  const sheetWidth = zoom ? BASE * zoom : width; // what the pages are drawn at
  const step = (dir: 1 | -1) => {
    const next = dir > 0 ? ZOOMS.find((z) => z > scale + 0.001) : [...ZOOMS].reverse().find((z) => z < scale - 0.001);
    if (next) setZoom(next);
  };

  if (failed) return <Centered><p className="text-sm text-muted-foreground">This PDF couldn't be shown. Open it with your computer's app instead.</p></Centered>;
  return (
    <div ref={rootRef} className="@container absolute inset-0 bg-zinc-100 dark:bg-zinc-900">
      {/* (the scroll bar's strip is always kept, so the room for a page does not change when the bar comes or goes) */}
      <div ref={boxRef} onScroll={onScroll} className="absolute inset-0 overflow-auto [scrollbar-gutter:stable]">
        <div ref={holdRef}>
        <div ref={docRef}>
        <Document
          file={file}
          onLoadSuccess={(pdf) => {
            setPages(pdf.numPages);
            // (the first page's shape stands for the pages not drawn yet, so the scroll bar is right from the start)
            void pdf.getPage(1).then((p) => { const r = pageRatio(p); if (r) setFirstRatio(r); }).catch(() => {});
          }}
          onLoadError={() => setFailed(true)}
          loading={<Centered><Spinner className="size-5" /></Centered>}
          className="flex flex-col items-center gap-4 px-6 pt-6 pb-24"
        >
          {Array.from({ length: pages }, (_, i) => (
            <PdfSheet key={i} index={i} drawn={near.has(i)} width={sheetWidth} ratio={ratios[i] ?? firstRatio} place={place} onRatio={onRatio} />
          ))}
        </Document>
        </div>
        </div>
      </div>
      {pages > 0 && (
        // The bar always fits the viewer (owner's screenshot, 2026-12-04: in a narrow pane its two ends were cut off).
        // In a viewer under 25rem wide the two page arrows and the line between the halves are left out and the rest
        // sits closer: the page box still takes a page number, and the pages scroll.
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex max-w-[calc(100%-1rem)] items-center gap-1 whitespace-nowrap rounded-xl border border-border bg-background/95 px-2 py-1.5 shadow-lg backdrop-blur [&>*]:shrink-0 @max-[25rem]:gap-0.5 @max-[25rem]:px-1.5">
          <button className={`${iconBtn} @max-[25rem]:hidden`} disabled={page <= 1} onClick={() => go(page - 1)} title="Previous page" aria-label="Previous page"><ChevronLeft className="size-4" /></button>
          <input
            data-no-ring
            value={typed ?? String(page)}
            onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))}
            onBlur={() => setTyped(null)}
            onKeyDown={(e) => { if (e.key === "Enter") { go(Number(typed) || page); setTyped(null); e.currentTarget.blur(); } }}
            className="h-8 w-10 rounded-md border border-border bg-background text-center text-sm outline-none"
            aria-label="Page"
          />
          <span className="px-1 text-sm text-muted-foreground whitespace-nowrap select-none">/ {pages}</span>
          <button className={`${iconBtn} @max-[25rem]:hidden`} disabled={page >= pages} onClick={() => go(page + 1)} title="Next page" aria-label="Next page"><ChevronRight className="size-4" /></button>
          <span className="mx-1 h-5 w-px bg-border @max-[25rem]:hidden" />
          <button className={iconBtn} onClick={() => step(-1)} title="Zoom out" aria-label="Zoom out"><ZoomOut className="size-4" /></button>
          <span className="w-12 text-center text-sm tabular-nums @max-[25rem]:w-10">{Math.round(scale * 100)}%</span>
          <button className={iconBtn} onClick={() => step(1)} title="Zoom in" aria-label="Zoom in"><ZoomIn className="size-4" /></button>
          <button className={iconBtn} onClick={toggleFull} title={isFull ? "Leave full screen (Esc)" : "Full screen"} aria-label={isFull ? "Leave full screen" : "Full screen"}><Maximize className="size-4" /></button>
        </div>
      )}
    </div>
  );
}

// ── Excel / CSV: each sheet as a table, the sheets as tabs at the bottom ─────────────────────────────────────
function SheetView({ url }: { url: string }) {
  const [book, setBook] = useState<{ names: string[]; rows: Record<string, (string | number)[][]> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [sheet, setSheet] = useState(0);
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const XLSX = await import("xlsx");
        const buf = await (await fetch(url)).arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const rows: Record<string, (string | number)[][]> = {};
        for (const name of wb.SheetNames) {
          const ws = wb.Sheets[name];
          rows[name] = ws ? (XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" }) as (string | number)[][]).slice(0, MAX_ROWS) : [];
        }
        if (!off) setBook({ names: wb.SheetNames, rows });
      } catch {
        if (!off) setFailed(true);
      }
    })();
    return () => { off = true; };
  }, [url]);

  // Every hook is called before the two returns below: a hook after them ran only once the sheet had loaded,
  // and React stops the whole app when a later render calls more hooks than the one before.
  const name = book?.names[sheet] ?? "";
  const rows = book?.rows[name] || [];
  const boxRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 800, row: 29 });
  const some = rows.length > 100;
  const shown = !!book && !failed;
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || !some) return;
    let frame = 0;
    let hidden = false;
    let lastTop = 0;
    const read = () => {
      frame = 0;
      if (!box.clientHeight) { hidden = true; return; }
      if (hidden) { hidden = false; if (box.scrollTop !== lastTop) box.scrollTop = lastTop; }
      lastTop = box.scrollTop;
      const row = box.querySelector<HTMLElement>("[data-row]")?.offsetHeight || 29;
      setView((v) => (v.top === box.scrollTop && v.height === box.clientHeight && v.row === row ? v : { top: box.scrollTop, height: box.clientHeight, row }));
    };
    const later = () => { if (!frame) frame = requestAnimationFrame(read); };
    read();
    box.addEventListener("scroll", later, { passive: true });
    const watch = new ResizeObserver(later);
    watch.observe(box);
    return () => { box.removeEventListener("scroll", later); watch.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, [some, rows.length, shown]);

  if (failed) return <Centered><p className="text-sm text-muted-foreground">This sheet couldn't be shown. Open it with your computer's app instead.</p></Centered>;
  if (!book) return <Centered><Spinner className="size-5" /></Centered>;
  const cols = rows.reduce((n, r) => Math.max(n, r.length), 0);
  const letter = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

  const first = some ? Math.max(0, Math.floor(view.top / view.row) - 20) : 0;
  const last = some ? Math.min(rows.length, Math.ceil((view.top + view.height) / view.row) + 20) : rows.length;

  return (
    <div className="absolute inset-0 flex flex-col bg-background">
      <div ref={boxRef} className="flex-1 min-h-0 overflow-auto">
        <table className="border-collapse text-[12.5px]">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sticky left-0 z-20 min-w-10 border border-border bg-secondary px-2 py-1" />
              {Array.from({ length: cols }, (_, c) => <th key={c} className="min-w-24 border border-border bg-secondary px-2 py-1 font-medium text-muted-foreground">{letter(c)}</th>)}
            </tr>
          </thead>
          <tbody>
            {some && first > 0 && <tr><td colSpan={cols + 1} style={{ height: first * view.row, padding: 0, border: 0 }} /></tr>}
            {rows.slice(first, last).map((r, n) => { const i = first + n; return (
              <tr key={i} data-row>
                <td className="sticky left-0 border border-border bg-secondary px-2 py-1 text-right text-muted-foreground">{i + 1}</td>
                {Array.from({ length: cols }, (_, c) => <td key={c} className="max-w-[320px] truncate border border-border px-2 py-1" title={String(r[c] ?? "")}>{String(r[c] ?? "")}</td>)}
              </tr>
            ); })}
            {some && last < rows.length && <tr><td colSpan={cols + 1} style={{ height: (rows.length - last) * view.row, padding: 0, border: 0 }} /></tr>}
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
    </div>
  );
}

// ── Word (.docx): its pages drawn like Word ──────────────────────────────────────────────────────────────────
function WordView({ url }: { url: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const { renderAsync } = await import("docx-preview");
        const blob = await (await fetch(url)).blob();
        if (off || !boxRef.current) return;
        boxRef.current.innerHTML = "";
        await renderAsync(blob, boxRef.current, undefined, { className: "cg-docx", inWrapper: true, ignoreLastRenderedPageBreak: true });
        if (!off) setState("ready");
      } catch {
        if (!off) setState("failed");
      }
    })();
    return () => { off = true; };
  }, [url]);
  return (
    <div className="absolute inset-0 overflow-auto">
      {state === "loading" && <Centered><Spinner className="size-5" /></Centered>}
      {state === "failed" && <Centered><p className="text-sm text-muted-foreground">This document couldn't be shown. Open it with your computer's app instead.</p></Centered>}
      <div ref={boxRef} className="[&_.cg-docx-wrapper]:!bg-transparent [&_.cg-docx-wrapper]:!p-6" />
    </div>
  );
}

// ── Documents (.md) the agent writes: shown as a page, with a Source button for the raw text ─────────────────
// A link in a markdown file: another file next to it (like MEMORY.md's notes) opens in its own tab here, a web address
// opens in the user's browser; a click never sends the app's own window to that address (that reloaded the app)
// (the page itself, the same as in the Files tab: StudioMarkdownBody)
// A path written in a markdown file ("./logo.png", "..\\notes\\a.md", "C:\\x\\y.md") as a full path on this computer
function pathFromMarkdown(rel: string, fromFile: string): string | null {
  if (!fromFile) return null; // (a file that is only online has no folder to look in)
  const full = /^[A-Za-z]:[\\/]/.test(rel) ? rel : `${fromFile.replace(/[\\/][^\\/]*$/, "")}\\${rel}`;
  const parts: string[] = [];
  for (const piece of full.split(/[\\/]+/)) { if (piece === "..") { if (parts.length > 1) parts.pop(); } else if (piece && piece !== ".") parts.push(piece); }
  return parts.length > 1 ? parts.join("\\") : null;
}

function MarkdownView({ url, path }: { url: string; path: string }) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<boolean | null>(null); // Source (true) or Page (false), once the person picks
  useEffect(() => {
    let off = false;
    setFailed(false);
    fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text(); }).then((t) => { if (!off) setText(t.replace(/^\uFEFF/, "")); }).catch(() => { if (!off) { setText(""); setFailed(true); } });
    return () => { off = true; };
  }, [url]);
  if (text === null) return <Centered><Spinner className="size-5" /></Centered>;
  if (failed) return <Centered><p className="text-[13px] text-muted-foreground">Could not open the file</p></Centered>;
  // (a very long file opens as its source first: the page draws the whole file at once)
  const source = picked ?? text.length > MARKDOWN_PAGE_UP_TO;
  const setSource = (s: boolean) => setPicked(s);
  return (
    <div className="absolute inset-0 flex flex-col bg-white dark:bg-[#1e1e1e]">
      <div className="shrink-0 flex justify-end gap-1 px-3 pt-2">
        {["Page", "Source"].map((label) => (
          <button key={label} onClick={() => setSource(label === "Source")} className={`h-7 px-3 rounded-md text-[13px] ${source === (label === "Source") ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>
        ))}
      </div>
      {source ? (
        <pre className="flex-1 min-h-0 overflow-auto px-5 py-3 font-mono text-[12.5px] leading-5 whitespace-pre-wrap">{text}</pre>
      ) : (
        <div className="flex-1 min-h-0 overflow-auto px-8 py-6">
          <StudioMarkdownBody
            text={text}
            mdx={/\.mdx$/i.test(path)}
            onOpenFile={(rel) => { const full = pathFromMarkdown(rel, path); if (full) window.dispatchEvent(new CustomEvent(OPEN_LOCAL_FILE_EVENT, { detail: { path: full } })); }}
            pictureUrl={(rel) => { const full = pathFromMarkdown(rel, path); return full ? desktop()?.fileUrl?.(full) || null : null; }}
          />
        </div>
      )}
    </div>
  );
}

// ── Text and code: with line numbers, coloured ───────────────────────────────────────────────────────────────
// The code is coloured with Shiki by the file's ending, in the page's light or dark theme, the same as the Files tab
// and the chat's code blocks (lib/shikiCode.ts). Until 2026-12-03 this tab showed every file as plain white text (owner,
// with a picture of a .css file: "why is it not showing colours as code"). The plain text shows first and while
// Shiki loads; a file over 300,000 characters stays plain, as in the Files tab.
const COLOUR_UP_TO = 300_000;
// A long file (from this many lines) puts only the lines near the view on the page, plus empty room of the same height
// above and below, so the scroll bar stays right. Until 2026-12-09 every line was put on the page: an 11,000-line file
// was about 33,000 pieces, the app lagged while its tab was open, and froze when the tab was closed or left, as all of
// them were taken down in one go (owner: "when I close that tab it lags"). Shorter files are shown whole, as before.
const ALL_LINES_UP_TO = 2000;
const EXTRA_LINES = 60; // (lines put on the page above and below the view, so a quick scroll shows no gap)
function TextView({ url, name }: { url: string; name: string }) {
  const [text, setText] = useState<string | null>(null);
  const theme = useShikiTheme();
  const [coloured, setColoured] = useState<{ lines: string[]; for: string } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 800, row: 20 });
  const lines = useMemo(() => (text === null ? [] : text.split(/\r?\n/)), [text]);
  const some = lines.length > ALL_LINES_UP_TO;
  // (the widest line, in characters, a tab counting as 8: the page keeps that width, so it does not change as lines come and go)
  const widest = useMemo(() => (!some ? 0 : lines.reduce((m, l) => Math.max(m, l.length + (l.split("\t").length - 1) * 7), 0)), [lines, some]);
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || !some) return;
    let frame = 0;
    // (hidden behind another tab the box has no size: the lines shown stay as they were, and the place read is put back
    // when the tab shows again)
    let hidden = false;
    let lastTop = 0;
    const read = () => {
      frame = 0;
      if (!box.clientHeight) { hidden = true; return; }
      if (hidden) { hidden = false; if (box.scrollTop !== lastTop) box.scrollTop = lastTop; }
      lastTop = box.scrollTop;
      const row = box.querySelector<HTMLElement>("[data-row]")?.offsetHeight || 20;
      setView((v) => (v.top === box.scrollTop && v.height === box.clientHeight && v.row === row ? v : { top: box.scrollTop, height: box.clientHeight, row }));
    };
    const later = () => { if (!frame) frame = requestAnimationFrame(read); };
    read();
    box.addEventListener("scroll", later, { passive: true });
    const watch = new ResizeObserver(later);
    watch.observe(box);
    return () => { box.removeEventListener("scroll", later); watch.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, [text, some]);
  useEffect(() => {
    let off = false;
    fetch(url).then((r) => r.text()).then((t) => { if (!off) setText(t.replace(/^﻿/, "")); }).catch(() => { if (!off) setText(""); });
    return () => { off = true; };
  }, [url]);
  useEffect(() => {
    if (text === null || text.slice(0, 8000).includes("\u0000")) return;
    let off = false;
    const key = `${theme}:${name}`;
    const code = text.replace(/\r\n/g, "\n");
    if (some || text.length > COLOUR_UP_TO) {
      // A long file is coloured a piece at a time (300 lines), from the top, without holding the page up; a line not
      // coloured yet shows as plain text. Until 2026-12-09 a file over 300,000 characters was never coloured (owner,
      // with ai-chat.controller.js, 951 KB: "why is code not coloured").
      const got: string[] = [];
      shikiLangForFile(name)
        .then((lang) => lang === "text" ? undefined : shikiLinesInPieces(code, lang, theme, (at, piece) => {
          for (let n = 0; n < piece.length; n++) got[at + n] = piece[n]!;
          setColoured({ lines: got.slice(), for: key });
        }, () => off))
        .catch(() => { /* (Shiki could not load: the plain text stays) */ });
      return () => { off = true; };
    }
    shikiLangForFile(name)
      .then((lang) => (lang === "text" ? null : shikiLines(code, lang, theme)))
      .then((block) => { if (!off && block) setColoured({ lines: block.lines, for: key }); })
      .catch(() => { /* (Shiki could not load: the plain text stays) */ });
    return () => { off = true; };
  }, [text, theme, name, some]);
  if (text === null) return <Centered><Spinner className="size-5" /></Centered>;
  if (text.slice(0, 8000).includes("\u0000")) return <Centered><p className="text-sm text-muted-foreground">This file isn't text, so it opens in your computer's own app.</p></Centered>;
  // (a long file's colours come in pieces, so its list may be shorter than the file for a while)
  const html = coloured && coloured.for === `${theme}:${name}` && (some || coloured.lines.length === lines.length) ? coloured.lines : null;
  const first = some ? Math.max(0, Math.floor(view.top / view.row) - EXTRA_LINES) : 0;
  const last = some ? Math.min(lines.length, Math.ceil((view.top + view.height) / view.row) + EXTRA_LINES) : lines.length;
  return (
    <div ref={boxRef} className="absolute inset-0 overflow-auto bg-background">
      <pre className={`${some ? "" : "min-w-max "}py-3 font-mono text-[12.5px] leading-5`} style={some ? { minWidth: `calc(4.5rem + ${widest}ch)` } : undefined}>
        {some && first > 0 && <div style={{ height: first * view.row }} />}
        {lines.slice(first, last).map((l, n) => { const i = first + n; return (
          <div key={i} data-row className="flex">
            <span className="sticky left-0 w-12 shrink-0 select-none bg-background pr-4 text-right text-muted-foreground/60">{i + 1}</span>
            {html && html[i] !== undefined
              ? <span className="pr-6 whitespace-pre" dangerouslySetInnerHTML={{ __html: html[i] }} />
              : <span className="pr-6 whitespace-pre">{l}</span>}
          </div>
        ); })}
        {some && last < lines.length && <div style={{ height: (lines.length - last) * view.row }} />}
      </pre>
    </div>
  );
}
