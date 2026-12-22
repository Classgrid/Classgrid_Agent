// The chat's image viewer: a picture opened from the chat (an attached picture, a picture in a message, a picture
// file) fills the window over the page, the same viewer as the website's Ask AI (classgrid.in,
// components/shared/DocsImageViewer.tsx), not a tab in Studio's right pane (owner, 2026-12-03: "use the image viewer,
// not the side"). It grows out of the place that was clicked, zooms with the mouse wheel, and closes on a click, the
// X or Esc. Studio's page shows it once; anything asks for a picture with viewImage().
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, ZoomIn, ZoomOut } from "lucide-react";

export const VIEW_IMAGE_EVENT = "agent:view-image";

export type ViewedImage = { src: string; name: string };

/** Whether a file is a picture the viewer can show (by its type, else by its name) */
export function isPictureFile(name?: string, mimeType?: string): boolean {
  if (mimeType) return mimeType.startsWith("image/");
  return /\.(png|jpe?g|gif|webp|avif|bmp|svg)(\?|#|$)/i.test(name || "");
}

// (set while the viewer is on screen to listen: only then does viewImage() answer true)
const viewerOn = () => !!(window as unknown as { __cgImageViewer?: boolean }).__cgImageViewer;
// (where the last click was: the picture grows out of that point)
let lastClick: { x: number; y: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => { lastClick = { x: e.clientX, y: e.clientY }; }, true);
}

/** Shows a picture in the viewer; answers false when no viewer is on screen (the caller then uses its own way) */
export function viewImage(image: ViewedImage): boolean {
  if (!viewerOn()) return false;
  window.dispatchEvent(new CustomEvent<ViewedImage>(VIEW_IMAGE_EVENT, { detail: image }));
  return true;
}

export function ChatImageViewer() {
  const [image, setImage] = useState<ViewedImage | null>(null);
  const [zoom, setZoom] = useState(1);
  const origin = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const flag = window as unknown as { __cgImageViewer?: boolean };
    flag.__cgImageViewer = true;
    const onView = (e: Event) => {
      const detail = (e as CustomEvent<ViewedImage>).detail;
      if (!detail?.src) return;
      origin.current = lastClick
        ? { x: lastClick.x - window.innerWidth / 2, y: lastClick.y - window.innerHeight / 2 }
        : { x: 0, y: 0 };
      setZoom(1);
      setImage(detail);
    };
    window.addEventListener(VIEW_IMAGE_EVENT, onView);
    return () => { window.removeEventListener(VIEW_IMAGE_EVENT, onView); flag.__cgImageViewer = false; };
  }, []);

  const close = useCallback(() => { setImage(null); setZoom(1); }, []);

  // Esc closes; the mouse wheel zooms (the page behind does not scroll meanwhile)
  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => Math.min(Math.max(0.5, z + (e.deltaY > 0 ? -0.1 : 0.1)), 4));
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => { window.removeEventListener("keydown", onKey, true); window.removeEventListener("wheel", onWheel); };
  }, [image, close]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {image && (
        <motion.div
          key="chat-image-viewer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-white/95 dark:bg-black/95 backdrop-blur-sm cursor-zoom-out"
          onClick={close}
          role="dialog"
          aria-modal="true"
          aria-label={image.name || "Picture"}
        >
          <button
            type="button"
            className="cg-viewer-top absolute top-4 right-4 z-[10000] p-2.5 rounded-full bg-black/10 dark:bg-white/10 hover:bg-black/20 dark:hover:bg-white/20 text-black/60 dark:text-white/60 transition-all cursor-pointer"
            onClick={(e) => { e.stopPropagation(); close(); }}
            aria-label="Close viewer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="w-full h-full flex items-center justify-center p-6 sm:p-12">
            <motion.img
              key={image.src}
              src={image.src}
              alt={image.name}
              className="block max-w-full max-h-full w-auto object-contain rounded-lg shadow-2xl cursor-zoom-in"
              style={{ touchAction: "pinch-zoom" }}
              initial={{ opacity: 0, scale: 0.12, x: origin.current.x, y: origin.current.y }}
              animate={{ opacity: 1, scale: zoom, x: 0, y: 0 }}
              exit={{ opacity: 0, scale: 0.12, x: origin.current.x, y: origin.current.y }}
              transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
              onClick={(e) => e.stopPropagation()}
            />
          </div>
          {/* Zoom: smaller, the size now (a click puts it back to 100%), bigger; the wheel does the same */}
          <div
            className="absolute bottom-6 left-1/2 z-[10000] flex -translate-x-1/2 items-center gap-1 rounded-xl border border-black/10 bg-white/90 p-1 text-black/80 shadow-md backdrop-blur-md dark:border-white/10 dark:bg-[#1b1b1b]/90 dark:text-white/85 cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))} disabled={zoom <= 0.5} title="Zoom out" aria-label="Zoom out" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/[0.06] disabled:opacity-40 dark:hover:bg-white/10 cursor-pointer"><ZoomOut className="h-4 w-4" /></button>
            <button type="button" onClick={() => setZoom(1)} title="Back to 100%" aria-label="Zoom: back to 100%" className="flex h-9 min-w-[3.25rem] items-center justify-center rounded-lg px-1 text-sm font-medium tabular-nums hover:bg-black/[0.06] dark:hover:bg-white/10 cursor-pointer">{Math.round(zoom * 100)}%</button>
            <button type="button" onClick={() => setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100))} disabled={zoom >= 4} title="Zoom in" aria-label="Zoom in" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/[0.06] disabled:opacity-40 dark:hover:bg-white/10 cursor-pointer"><ZoomIn className="h-4 w-4" /></button>
          </div>
          <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-[10000] text-black/25 dark:text-white/25 text-[10px] tracking-wide select-none pointer-events-none">
            Scroll to zoom · Click outside or press Esc to close
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
