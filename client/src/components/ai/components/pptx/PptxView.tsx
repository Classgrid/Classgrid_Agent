// Our own .pptx viewer, everywhere the file preview is (owner, 2026-11-29): the slides are read in the browser and
// drawn as they really look, with no outside viewer and no upload. Same look as the PDF viewer (StudioLocalFileView's
// PdfView): a slide list on the left, the big slide in the middle, and the page / zoom / full-screen bar at the bottom.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { Spinner } from "@/components/marketing_ui/spinner";
import { readPptx, type PptxDeck, type PptxShape, type PptxSlide } from "./pptxModel";

const EMU_PER_PX = 9525;
const ZOOMS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const iconBtn = "flex items-center justify-center size-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-40 disabled:hover:bg-transparent";

const hex = (c: { hex: string; alpha?: number } | null | undefined) =>
  c ? `#${c.hex}${c.alpha !== undefined && c.alpha < 1 ? Math.round(c.alpha * 255).toString(16).padStart(2, "0") : ""}` : undefined;

// ── drawing one shape ────────────────────────────────────────────────────────────────────────────────────────
function ShapeBox({ shape, scale }: { shape: PptxShape; scale: number }) {
  const style: React.CSSProperties = {
    position: "absolute",
    left: shape.x * scale,
    top: shape.y * scale,
    width: shape.w * scale,
    height: shape.h * scale,
    transform: shape.rotation ? `rotate(${shape.rotation}deg)` : undefined,
    transformOrigin: "center",
  };

  if (shape.kind === "picture" && shape.image) {
    return (
      <div style={style}>
        <img src={shape.image.src} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "fill", display: "block" }} />
      </div>
    );
  }

  if (shape.kind === "table" && shape.table) {
    const { cols, rows } = shape.table;
    const totalW = cols.reduce((a, b) => a + b, 0) || 1;
    return (
      <div style={{ ...style, display: "flex", flexDirection: "column" }}>
        {rows.map((row, ri) => (
          <div key={ri} style={{ display: "flex", height: row.h * scale, flexShrink: 0 }}>
            {row.cells.map((cell, ci) => (
              <div
                key={ci}
                style={{
                  width: ((cols[ci] || 0) / totalW) * 100 + "%",
                  background: hex(cell.fill),
                  border: cell.line ? `${Math.max(1, (cell.line.width || 1) * scale)}px solid ${hex(cell.line.color) || "#000"}` : "1px solid rgba(0,0,0,.15)",
                  overflow: "hidden",
                }}
              >
                <TextBody shape={cell} scale={scale} />
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (shape.children) {
    return (
      <div style={style}>
        {shape.children.map((c) => (
          <ShapeBox key={c.id} shape={{ ...c, x: c.x - shape.x, y: c.y - shape.y }} scale={scale} />
        ))}
      </div>
    );
  }

  const radius = shape.geometry === "ellipse" ? "50%" : shape.geometry === "roundRect" ? `${(shape.radius || 0) * scale}px` : undefined;
  return (
    <div
      style={{
        ...style,
        background: hex(shape.fill),
        border: shape.line ? `${Math.max(1, (shape.line.width || 1) * scale)}px solid ${hex(shape.line.color) || "#000"}` : undefined,
        borderRadius: radius,
        overflow: "hidden",
      }}
    >
      {shape.paras && shape.paras.length > 0 && <TextBody shape={shape} scale={scale} />}
    </div>
  );
}

function TextBody({ shape, scale }: { shape: PptxShape; scale: number }) {
  const inset = shape.inset || { l: 91440, t: 45720, r: 91440, b: 45720 };
  const justify = shape.anchor === "ctr" ? "center" : shape.anchor === "b" ? "flex-end" : "flex-start";
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        padding: `${inset.t * scale}px ${inset.r * scale}px ${inset.b * scale}px ${inset.l * scale}px`,
        display: "flex",
        flexDirection: "column",
        justifyContent: justify,
        overflow: "hidden",
        boxSizing: "border-box",
      }}
    >
      {(shape.paras || []).map((p, pi) => (
        <div
          key={pi}
          style={{
            textAlign: p.align === "ctr" ? "center" : p.align === "r" ? "right" : p.align === "just" ? "justify" : "left",
            paddingLeft: (p.level || 0) * 24 * scale,
            marginTop: (p.spaceBefore || 0) * scale,
            lineHeight: p.lineSpacing ? p.lineSpacing : 1.2,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
          }}
        >
          {p.runs.map((r, ri) => (
            <span
              key={ri}
              style={{
                fontSize: (r.size || 18) * 12700 * scale, // points → EMU → pixels
                fontWeight: r.bold ? 700 : 400,
                fontStyle: r.italic ? "italic" : undefined,
                textDecoration: r.underline ? "underline" : undefined,
                color: hex(r.color) || "#000000",
                fontFamily: r.font ? `"${r.font}", "Segoe UI", sans-serif` : '"Segoe UI", sans-serif',
              }}
            >
              {r.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

// ── one slide ───────────────────────────────────────────────────────────────────────────────────────────────
export function SlideCanvas({ deck, slide, width }: { deck: PptxDeck; slide: PptxSlide; width: number }) {
  const scale = width / deck.width;
  return (
    <div
      style={{
        position: "relative",
        width,
        height: deck.height * scale,
        background: hex(slide.background) || "#FFFFFF",
        overflow: "hidden",
      }}
    >
      {slide.shapes.map((s) => (
        <ShapeBox key={s.id} shape={s} scale={scale} />
      ))}
    </div>
  );
}

// ── the viewer ──────────────────────────────────────────────────────────────────────────────────────────────
export default function PptxView({ src, data, onOpenNative }: { src?: string; data?: Uint8Array; onOpenNative?: () => void }) {
  const [deck, setDeck] = useState<PptxDeck | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const [typed, setTyped] = useState<string | null>(null);
  const [width, setWidth] = useState(720);
  const [zoom, setZoom] = useState<number | null>(null); // null = fit the width
  const [isFull, setIsFull] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    setDeck(null);
    setFailed(false);
    setAt(0);
    (async () => {
      try {
        const bytes = data || new Uint8Array(await (await fetch(src || "")).arrayBuffer());
        const read = await readPptx(bytes);
        if (!gone) setDeck(read);
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => { gone = true; };
  }, [src, data]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(240, box.clientWidth - 48)));
    ro.observe(box);
    return () => ro.disconnect();
  }, [deck]);

  useEffect(() => {
    const on = () => setIsFull(!!document.fullscreenElement && document.fullscreenElement === rootRef.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const total = deck?.slides.length || 0;
  const go = useCallback((n: number) => setAt((cur) => Math.min(Math.max(0, n), Math.max(0, total - 1))), [total]);

  // Left / Right / PageUp / PageDown move between slides, like PowerPoint
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); go(at + 1); }
      if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(at - 1); }
      if (e.key === "Home") go(0);
      if (e.key === "End") go(total - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at, go, total]);

  // Zoom is like PowerPoint's: 100% = the slide at its real size (1 px = 9525 EMU at 96 dpi), "fit" = as wide as the
  // window. (The zoom used to be pixels per EMU, so one step in jumped to 25% = a slide millions of pixels wide: a
  // blank white corner, and no way back below 25%; owner, 2026-11-30.)
  const fit = useMemo(() => (deck ? (width * EMU_PER_PX) / deck.width : 1), [deck, width]);
  const scale = zoom ?? fit;
  const slideW = deck ? (deck.width * scale) / EMU_PER_PX : 0;
  const step = (dir: 1 | -1) => {
    const next = dir > 0 ? ZOOMS.find((z) => z > scale + 0.001) : [...ZOOMS].reverse().find((z) => z < scale - 0.001);
    if (next) setZoom(next);
  };
  const toggleFull = () => {
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    setZoom(null);
    rootRef.current?.requestFullscreen?.().catch(() => {});
  };

  if (failed) {
    return (
      <div className="absolute inset-0 flex items-center justify-center p-6">
        <p className="text-sm text-muted-foreground">This presentation couldn't be read. Download it to open it in PowerPoint.</p>
      </div>
    );
  }
  if (!deck) {
    return <div className="absolute inset-0 flex items-center justify-center"><Spinner className="size-5" /></div>;
  }

  const slide = deck.slides[at];
  return (
    <div ref={rootRef} className="absolute inset-0 bg-zinc-100 dark:bg-zinc-900 flex">
      {/* slide list */}
      <div className="w-[132px] shrink-0 overflow-y-auto border-r border-border bg-background/60 p-2 flex flex-col gap-2">
        {deck.slides.map((s, i) => (
          <button
            key={s.index}
            onClick={() => go(i)}
            title={`Slide ${i + 1}`}
            className={`relative shrink-0 rounded-md overflow-hidden border-2 transition-colors ${i === at ? "border-primary" : "border-transparent hover:border-border"}`}
            style={{ width: 112, height: (112 * deck.height) / deck.width }}
          >
            <SlideCanvas deck={deck} slide={s} width={112} />
            <span className="absolute bottom-0.5 right-1 text-[10px] text-muted-foreground bg-background/80 rounded px-1">{i + 1}</span>
          </button>
        ))}
      </div>

      {/* the big slide */}
      <div ref={boxRef} className="flex-1 min-w-0 overflow-auto p-6 pb-24">
        {slide && (
          <div className="mx-auto shadow-md" style={{ width: slideW }}>
            <SlideCanvas deck={deck} slide={slide} width={slideW} />
          </div>
        )}
      </div>

      {/* page / zoom / full screen, the same bar as the PDF viewer */}
      {total > 0 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 whitespace-nowrap rounded-xl border border-border bg-background/95 px-2 py-1.5 shadow-lg backdrop-blur [&>*]:shrink-0">
          <button className={iconBtn} disabled={at <= 0} onClick={() => go(at - 1)} title="Previous slide" aria-label="Previous slide"><ChevronLeft className="size-4" /></button>
          <input
            data-no-ring
            value={typed ?? String(at + 1)}
            onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))}
            onBlur={() => setTyped(null)}
            onKeyDown={(e) => { if (e.key === "Enter") { go((Number(typed) || at + 1) - 1); setTyped(null); e.currentTarget.blur(); } }}
            className="h-8 w-10 rounded-md border border-border bg-background text-center text-sm outline-none"
            aria-label="Slide"
          />
          <span className="px-1 text-sm text-muted-foreground whitespace-nowrap select-none">/ {total}</span>
          <button className={iconBtn} disabled={at >= total - 1} onClick={() => go(at + 1)} title="Next slide" aria-label="Next slide"><ChevronRight className="size-4" /></button>
          <span className="mx-1 h-5 w-px bg-border" />
          <button className={iconBtn} onClick={() => step(-1)} title="Zoom out" aria-label="Zoom out"><ZoomOut className="size-4" /></button>
          <span className="w-12 text-center text-sm tabular-nums">{Math.round(scale * 100)}%</span>
          <button className={iconBtn} onClick={() => step(1)} title="Zoom in" aria-label="Zoom in"><ZoomIn className="size-4" /></button>
          <button className={iconBtn} onClick={toggleFull} title={isFull ? "Leave full screen (Esc)" : "Full screen"} aria-label={isFull ? "Leave full screen" : "Full screen"}><Maximize className="size-4" /></button>
          {onOpenNative && (
            <>
              <span className="mx-1 h-5 w-px bg-border" />
              <button className="flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors" onClick={onOpenNative} title="Open in PowerPoint"><ExternalLink className="size-4" />Open in PowerPoint</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
