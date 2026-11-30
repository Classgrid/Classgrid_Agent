/*
 * ─────────────────────────────────────────────────────────
 * 🚨 ERP SHUT DOWN 🚨
 * The Classgrid ERP is shut down and will never work or be worked on again.
 * The org admin dashboard and every dashboard other than chat.classgrid.in and the
 * super admin dashboard are banned, and so is all ERP backend code.
 * Any issue or bug in the ERP or the org admin dashboard is banned too: do not look
 * for it, report it or fix it.
 * Do not build, fix, test or talk about ERP features. Only chat.classgrid.in and the
 * super admin dashboard are live.
 * ─────────────────────────────────────────────────────────
 */
// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
/*
 * =========================================================================================
 * 🚨 CRITICAL AI & SYSTEM RULE 🚨
 * NO FRONTEND GITHUB ACTIONS: NEVER create yaml files that build/deploy the frontend to EC2.
 * The frontend is hosted 100% on Vercel. EC2 is only for the backend.
 * =========================================================================================
 */


import React, { useEffect, useCallback, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Trash2,
  Download,
  FileText,
  FileImage,
  File,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Video,
  Music,
  ChevronLeft,
  ChevronRight,
  FileArchive,
} from "lucide-react";

import { CustomVideoPlayer } from "@/features/shared/components/CustomVideoPlayer";
import { Spinner } from "@/components/marketing_ui/spinner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const EditorPdfPreview = React.lazy(() => import("./EditorPdfPreview"));
const PptxPreview = React.lazy(() => import("./pptx/PptxPreview"));
const SheetPreview = React.lazy(() => import("./pptx/SheetPreview"));
const DocxPreview = React.lazy(() => import("./pptx/DocxPreview"));

// ─── Types ───────────────────────────────────────────────────────────────────

export interface FilePreviewSource {
  /** Display name of the file */
  name: string;
  /** Either a File object (local) or a CDN URL string (remote) */
  src: File | string;
  /** MIME type — inferred from File if not provided */
  mimeType?: string;
  /** Our own server's address for the file's bytes (the Library's /content), used when the link itself can't be read */
  contentUrl?: string;
  /** Desktop app: open this file in the computer's own app (PowerPoint, Excel, Word) from inside our viewer */
  onOpenNative?: () => void;
}

interface FilePreviewModalProps {
  file: FilePreviewSource | null;
  onClose: () => void;
  /** Optional: show a delete button and call this when clicked */
  onDelete?: () => void;
  /** Optional: replaces the default header bar (e.g. the Library's Photos-style ViewerTopBar) */
  topBar?: React.ReactNode;
  /** Optional: side arrows (and Left/Right keys) to go to the previous / next file */
  onPrev?: () => void;
  onNext?: () => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getMimeType(file: FilePreviewSource): string {
  // (a type that says nothing, "" or octet-stream as Windows gives a .md, is told by the name's ending instead)
  const vague = (t?: string) => !t || t === "application/octet-stream";
  if (!vague(file.mimeType)) return file.mimeType as string;
  if (typeof file.src !== "string" && !vague((file.src as { type?: string }).type)) return (file.src as { type: string }).type;
  
  // Try to get extension from name, fallback to src URL if name has no extension
  let nameStr = file.name || "";
  if (!nameStr.includes(".") && typeof file.src === "string") {
    nameStr = file.src.split("?")[0] || "";
  }
  const ext = nameStr.split(".").pop()?.toLowerCase() || "";
  
  const map: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
    avif: "image/avif",
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    txt: "text/plain",
    csv: "text/csv",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ppt: "application/vnd.ms-powerpoint",
    mp4: "video/mp4", webm: "video/webm", ogg: "video/ogg", mov: "video/quicktime",
    mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4",
    // (the rest, so each kind gets its own viewer instead of "cannot be previewed")
    md: "text/markdown", json: "application/json", xml: "application/xml", yaml: "text/yaml", yml: "text/yaml",
    html: "text/html", htm: "text/html", log: "text/plain", tex: "text/plain", rtf: "application/rtf",
    xls: "application/vnd.ms-excel", xlsm: "application/vnd.ms-excel", ods: "application/vnd.oasis.opendocument.spreadsheet",
    zip: "application/zip", rar: "application/vnd.rar", "7z": "application/x-7z-compressed", tar: "application/x-tar",
    gz: "application/gzip", tgz: "application/gzip", bz2: "application/x-bzip2", xz: "application/x-xz", iso: "application/x-iso9660-image",
    apk: "application/vnd.android.package-archive", aab: "application/octet-stream", exe: "application/vnd.microsoft.portable-executable",
    msi: "application/x-msi", dmg: "application/x-apple-diskimage", deb: "application/vnd.debian.binary-package",
    ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2",
    psd: "image/vnd.adobe.photoshop", ai: "application/postscript", fig: "application/octet-stream", sketch: "application/octet-stream",
  };
  return map[ext] || "application/octet-stream";
}

function isImage(mime: string) { return mime.startsWith("image/"); }
function isVideo(mime: string) { return mime.startsWith("video/"); }
function isAudio(mime: string) { return mime.startsWith("audio/"); }
function isPDF(mime: string) { return mime === "application/pdf"; }
function isPptx(mime: string) { return mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation"; }
// Excel and CSV: our own viewer (SheetJS), everywhere, like the PDF and PPTX ones
function isSheet(mime: string) {
  return [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
    "application/vnd.oasis.opendocument.spreadsheet",
    "text/csv",
    "application/csv",
  ].includes(mime);
}
function isMarkdown(mime: string, name: string) { return mime === "text/markdown" || /\.(md|markdown)$/i.test(name || ""); }
// (a CSV is text too, but it is shown once, by the spreadsheet viewer: before, it was drawn twice, as a table and
// as raw text beside it)
function isText(mime: string) { return !isSheet(mime) && (mime.startsWith("text/") || ["application/json", "application/xml", "application/rtf"].includes(mime)); }
// Word: a .docx is drawn by our own viewer (DocxPreview); an old .doc has nothing we can draw, so it gets the
// download card like any other file
function isDocx(mime: string) { return mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"; }
// Archives, installers, fonts, design files: nothing to draw, so the viewer shows what the file is and offers it
function isArchive(mime: string) {
  return [
    "application/zip", "application/vnd.rar", "application/x-7z-compressed", "application/x-tar", "application/gzip",
    "application/x-bzip2", "application/x-xz", "application/x-iso9660-image", "application/vnd.android.package-archive",
    "application/vnd.microsoft.portable-executable", "application/x-msi", "application/x-apple-diskimage",
    "application/vnd.debian.binary-package", "font/ttf", "font/otf", "font/woff", "font/woff2",
    "image/vnd.adobe.photoshop", "application/postscript",
  ].includes(mime);
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// ─── The viewer itself, shared by this modal and a shared file's page (owner, 2026-11-30: "use our own viewers
// everywhere, never a default one") ───────────────────────────────────────────

/** The viewer's state for a file: its type, its address, zoom and turn (pictures), and a text file's words */
export function useFileViewer(file: FilePreviewSource | null) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [textContent, setTextContent] = useState<string | null>(null);

  const mime = file ? getMimeType(file) : "";
  const srcUrl = typeof file?.src === "string" ? file.src : objectUrl;

  // Create object URL for File objects
  useEffect(() => {
    if (!file || typeof file.src === "string") { setObjectUrl(null); return; }
    const url = URL.createObjectURL(file.src as Blob);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Load text files inline (through our own server when the CDN doesn't allow reading the file back)
  useEffect(() => {
    if (!file || !isText(mime)) { setTextContent(null); return; }
    if (typeof file.src !== "string") {
      (file.src as Blob).text().then(setTextContent);
    } else {
      // (the file's own link without cookies: a CDN that allows every site refuses a request that carries them, which
      // left .txt and .md files blank; then the desktop app's own reader; then our server's copy, with the sign-in)
      const read = (url: string, init?: RequestInit) => fetch(url, init).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
      const src = file.src;
      const viaDesktop = async () => {
        const fetchFile = (window as unknown as { classgridDesktop?: { fetchFile?: (u: string) => Promise<{ data: string } | null> } }).classgridDesktop?.fetchFile;
        const got = fetchFile && /^https?:/i.test(src) ? await fetchFile(src) : null;
        if (!got?.data) throw new Error("no desktop copy");
        const raw = atob(got.data);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        return new TextDecoder().decode(bytes);
      };
      read(src)
        .catch(viaDesktop)
        .catch(() => (file.contentUrl ? read(file.contentUrl, { credentials: "include" }) : Promise.reject(new Error("no content url"))))
        .then((t) => setTextContent(t.length > 2_000_000 ? `${t.slice(0, 2_000_000)}\n\n… (the rest of this file is not shown here)` : t))
        .catch(() => setTextContent(""));
    }
  }, [file, mime]);

  // Reset zoom/rotation when file changes
  useEffect(() => { setZoom(1); setRotation(0); }, [file]);
  return { mime, srcUrl, zoom, setZoom, rotation, setRotation, textContent };
}
export type FileViewerState = ReturnType<typeof useFileViewer>;

/** Saves the file under its name */
export function downloadPreviewFile(file: FilePreviewSource | null, srcUrl: string | null) {
  if (!srcUrl && !file) return;
  const a = document.createElement("a");
  a.href = srcUrl || "";
  a.download = file?.name || "download";
  a.click();
}

/** The file in our own viewer: pictures, PDF, PowerPoint, Excel/CSV, text, video, audio, and a card for the rest */
export function FileViewerBody({ file, v, onDownload }: { file: FilePreviewSource; v: FileViewerState; onDownload?: () => void }) {
  const { mime, srcUrl, zoom, rotation, textContent } = v;
  const handleDownload = onDownload || (() => downloadPreviewFile(file, srcUrl));
  return (
    <>
          {/* Image viewer */}
          {isImage(mime) && srcUrl && (
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.2 }}
              className="flex items-center justify-center"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={srcUrl}
                alt={file.name}
                draggable={false}
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transition: "transform 0.2s ease",
                  maxWidth: "90vw",
                  maxHeight: "80vh",
                  objectFit: "contain",
                  borderRadius: 8,
                }}
              />
            </motion.div>
          )}

          {/* PDF viewer: our own (Studio's pdf.js viewer), everywhere; never the browser's own PDF frame */}
          {isPDF(mime) && srcUrl && (
            <React.Suspense fallback={null}>
              <EditorPdfPreview src={srcUrl} contentUrl={file.contentUrl} />
            </React.Suspense>
          )}

          {/* PowerPoint: our own viewer, the slides drawn in the app (no outside viewer, nothing uploaded) */}
          {isPptx(mime) && srcUrl && (
            <React.Suspense fallback={null}>
              <PptxPreview src={srcUrl} contentUrl={file.contentUrl} onOpenNative={file.onOpenNative} />
            </React.Suspense>
          )}

          {/* Excel and CSV: our own viewer (SheetJS), everywhere, like the PDF and PPTX ones */}
          {isSheet(mime) && srcUrl && (
            <React.Suspense fallback={null}>
              <div className="relative w-full max-w-5xl h-[80vh] max-h-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-background overflow-hidden">
                <SheetPreview src={srcUrl} contentUrl={file.contentUrl} onOpenNative={file.onOpenNative} />
              </div>
            </React.Suspense>
          )}

          {/* Word (.docx): our own viewer, the pages drawn in the app (no Microsoft online viewer, nothing sent out) */}
          {isDocx(mime) && srcUrl && (
            <React.Suspense fallback={null}>
              <DocxPreview src={srcUrl} contentUrl={file.contentUrl} onOpenNative={file.onOpenNative} />
            </React.Suspense>
          )}

          {/* Text: a Markdown file shown as a page (like Studio's .md tab), any other text as it is; while it loads a
              spinner, and when it can't be read a message, never an empty box */}
          {isText(mime) && textContent === null && <Spinner className="size-5" />}
          {isText(mime) && textContent === "" && (
            <p className="max-w-sm text-center text-sm text-muted-foreground">This file couldn't be shown here. Download it to open it.</p>
          )}
          {isText(mime) && !!textContent && (
            <div className="w-full max-w-3xl max-h-full overflow-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg p-6 shadow-sm">
              {isMarkdown(mime, file.name) ? (
                <article className="prose prose-sm max-w-none dark:prose-invert prose-headings:font-semibold prose-a:text-sky-600 dark:prose-a:text-sky-400 prose-pre:bg-muted prose-pre:text-foreground prose-table:text-sm">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{textContent}</ReactMarkdown>
                </article>
              ) : (
                <pre className="text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap font-mono leading-relaxed">
                  {textContent}
                </pre>
              )}
            </div>
          )}

          {/* Video viewer */}
          {isVideo(mime) && srcUrl && (
            <div className="w-full max-w-4xl h-[80vh] max-h-full rounded-xl border border-border overflow-hidden bg-card flex items-center justify-center shadow-xl">
              <CustomVideoPlayer url={srcUrl} title={file.name} />
            </div>
          )}

          {/* Audio viewer */}
          {isAudio(mime) && srcUrl && (
            <div className="w-full max-w-md p-8 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl flex flex-col items-center gap-6">
              <div className="w-20 h-20 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center shrink-0">
                <Music className="w-10 h-10 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="text-zinc-900 dark:text-white font-semibold text-lg text-center w-full truncate px-2">{file.name}</p>
              <audio controls src={srcUrl} className="w-full h-12" />
            </div>
          )}

          {/* Archives, installers, fonts, design files: what it is, its size, and a real download */}
          {isArchive(mime) && (
            <div className="flex flex-col items-center gap-5 text-center">
              <div className="w-20 h-20 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center">
                <FileArchive className="w-10 h-10 text-zinc-500 dark:text-zinc-400" />
              </div>
              <div>
                <p className="text-zinc-900 dark:text-white font-semibold text-lg mb-1 break-all max-w-[70vw]">{file.name}</p>
                <p className="text-zinc-500 dark:text-zinc-400 text-sm">
                  {(file.name.split(".").pop() || "file").toUpperCase()} file{typeof file.src === "string" ? "" : ` · ${formatSize((file.src as { size: number }).size)}`}. Nothing to show inside it here, so download it to open it.
                </p>
              </div>
              <button
                onClick={handleDownload}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 transition-colors"
              >
                <Download className="w-4 h-4" />
                Download file
              </button>
            </div>
          )}

          {/* Unsupported file type (or local office docs) */}
          {!isImage(mime) && !isPDF(mime) && !isPptx(mime) && !isSheet(mime) && !isText(mime) && !isVideo(mime) && !isAudio(mime) && !isArchive(mime) && !isDocx(mime) && (
            <div className="flex flex-col items-center gap-5 text-center">
              <div className="w-20 h-20 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center">
                <File className="w-10 h-10 text-zinc-500 dark:text-zinc-400" />
              </div>
              <div>
                <p className="text-zinc-900 dark:text-white font-semibold text-lg mb-1">{file.name}</p>
                <p className="text-zinc-500 dark:text-zinc-400 text-sm">
                  This file type cannot be previewed directly.
                </p>
              </div>
              <button
                onClick={handleDownload}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 transition-colors"
              >
                <Download className="w-4 h-4" />
                Download file
              </button>
            </div>
          )}
    </>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FilePreviewModal({ file, onClose, onDelete, topBar, onPrev, onNext }: FilePreviewModalProps) {
  const v = useFileViewer(file);
  const { mime, srcUrl, setZoom, setRotation } = v;
  const zoom = v.zoom;

  const previewRef = useRef<HTMLDivElement | null>(null);

  // Keyboard handlers (captured on window: Escape closes only this preview, not a dialog it was opened from)
  const handleKey = useCallback((e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); }
    if (e.key === "+" || e.key === "=") setZoom(z => Math.min(z + 0.25, 3));
    if (e.key === "-") setZoom(z => Math.max(z - 0.25, 0.25));
    if (e.key === "ArrowLeft" && onPrev) onPrev();
    if (e.key === "ArrowRight" && onNext) onNext();
  }, [onClose, onPrev, onNext]);

  useEffect(() => {
    if (!file) return;
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [file, handleKey]);

  // Presses inside the preview never count as "outside" clicks for a dialog underneath (e.g. Leave feedback),
  // which would otherwise close and lose what was typed. Clicks still reach the preview as usual.
  useEffect(() => {
    if (!file) return;
    const keepInsidePreview = (e: Event) => {
      if (previewRef.current && e.target instanceof Node && previewRef.current.contains(e.target)) e.stopPropagation();
    };
    const types = ["pointerdown", "mousedown", "touchstart"] as const;
    types.forEach((t) => window.addEventListener(t, keepInsidePreview, true));
    return () => types.forEach((t) => window.removeEventListener(t, keepInsidePreview, true));
  }, [file]);

  const handleDownload = () => downloadPreviewFile(file, srcUrl);

  if (!file) return null;

  return (
    <AnimatePresence>
      <motion.div
        key="file-preview-backdrop"
        ref={previewRef}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="fixed inset-0 z-[10050] flex flex-col bg-background text-foreground backdrop-blur-md"
        onClick={onClose}
      >
        {/* ── Header bar (a custom top bar replaces it) ── */}
        {topBar}
        <div
          style={topBar ? { display: "none" } : undefined}
          className="relative z-10 flex items-center justify-between px-5 py-3 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-sm border-b border-zinc-200 dark:border-zinc-800 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {/* File info */}
          <div className="flex items-center gap-3 min-w-0">
            {isImage(mime) ? (
              <FileImage className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : isPDF(mime) ? (
              <FileText className="w-5 h-5 text-red-400 shrink-0" />
            ) : isVideo(mime) ? (
              <Video className="w-5 h-5 text-blue-400 shrink-0" />
            ) : isAudio(mime) ? (
              <Music className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <File className="w-5 h-5 text-zinc-500 dark:text-zinc-400 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate max-w-[300px]">{file.name}</p>
              {typeof file.src !== "string" && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{formatSize((file.src as { size: number }).size)}</p>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Zoom controls — images only */}
            {isImage(mime) && (
              <>
                <button
                  onClick={() => setZoom(z => Math.max(z - 0.25, 0.25))}
                  title="Zoom out"
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 hover:text-zinc-900 dark:hover:text-white transition-colors"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs text-zinc-600 dark:text-zinc-400 w-10 text-center">{Math.round(zoom * 100)}%</span>
                <button
                  onClick={() => setZoom(z => Math.min(z + 0.25, 3))}
                  title="Zoom in"
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 hover:text-zinc-900 dark:hover:text-white transition-colors"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setRotation(r => (r + 90) % 360)}
                  title="Rotate"
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 hover:text-zinc-900 dark:hover:text-white transition-colors"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
                <div className="w-px h-5 bg-zinc-300 dark:bg-zinc-700 mx-1" />
              </>
            )}

            {/* Download */}
            <button
              onClick={handleDownload}
              title="Download"
              className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-emerald-600 hover:text-white transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>

            {/* Delete (optional) */}
            {onDelete && (
              <button
                onClick={(e) => { e.stopPropagation(); onDelete(); }}
                title="Delete file"
                className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-red-600 hover:text-white transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            {/* Close */}
            <button
              onClick={onClose}
              title="Close (Esc)"
              className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600 hover:text-zinc-900 dark:hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Content area ── */}
        <div
          className="flex-1 flex items-center justify-center overflow-auto p-4"
          onClick={(e) => e.stopPropagation()}
        >
          <FileViewerBody file={file} v={v} />
        </div>

        {/* ── Side arrows (frame g16: 64px circles at 1918 wide = 42px, 40px from the edges, vertically centred) ── */}
        {onPrev && (
          <button type="button" title="Previous" aria-label="Previous"
            onClick={(e) => { e.stopPropagation(); onPrev(); }}
            className="absolute left-6 top-1/2 -translate-y-1/2 z-20 size-[42px] rounded-full bg-background/70 hover:bg-accent text-foreground backdrop-blur-md border border-border/50 flex items-center justify-center cursor-pointer transition-colors">
            <ChevronLeft className="size-5" />
          </button>
        )}
        {onNext && (
          <button type="button" title="Next" aria-label="Next"
            onClick={(e) => { e.stopPropagation(); onNext(); }}
            className="absolute right-6 top-1/2 -translate-y-1/2 z-20 size-[42px] rounded-full bg-background/70 hover:bg-accent text-foreground backdrop-blur-md border border-border/50 flex items-center justify-center cursor-pointer transition-colors">
            <ChevronRight className="size-5" />
          </button>
        )}

        {/* ── Keyboard hint ── */}
        <div className="shrink-0 text-center py-2 text-[10px] text-zinc-500 dark:text-zinc-400 select-none">
          {isImage(mime) ? "Scroll to zoom · + / − keys · Esc to close" : "Esc to close"}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
