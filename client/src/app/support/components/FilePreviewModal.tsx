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

"use client";

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 HOSTING & ARCHITECTURE RULE 🚨
 * 1. BACKEND IS HOSTED ON AWS EC2 AT API.CLASSGRID.IN
 * 2. FRONTEND IS HOSTED ON VERCEL
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 NAMING CONVENTION RULE 🚨
 * 1. "CLASSGRID PLATFORM" is strictly the REPO NAME.
 * 2. chat.classgrid.in (Classgrid AI) is the actual PRODUCT. The ERP is shut down.
 * 3. NEVER use "Classgrid Platform" anywhere in the frontend UI or user-facing text.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 CRITICAL AI AND SYSTEM RULES 🚨
 * 1. NEVER DELETE ANY ENVIRONMENT VARIABLES.
 * 2. LOCALHOST TESTING IS STRICTLY BANNED. NO AI WILL EVER TRY TO WORK LOCALLY.
 * 3. THIS REPO IS PRODUCTION-FIRST. DO NOT TOUCH OR REMOVE KEYS.
 * ─────────────────────────────────────────────────────────
 */

/*
 * =========================================================================================
 * STRICT SECURITY POLICY:
 * NO ONE CAN EVER CHANGE THE ORGANIZATION TYPE FROM THE FRONTEND OR BACKEND.
 * NEVER ADD A DROPDOWN OR OPTION TO CHANGE IT ANYWHERE IN THE CODEBASE.
 * NO MEANS NO. THIS IS A FIXED PLATFORM RULE.
 * =========================================================================================
 */


import React, { useEffect, useCallback, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Trash2,
  Download,
  FileText,
  FileImage,
  FileVideo,
  File,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Headphones,
} from "lucide-react";
import { CustomVideoPlayer } from "@/features/shared/components/CustomVideoPlayer";
const EditorPdfPreview = React.lazy(() => import("@/components/ai/components/EditorPdfPreview"));
const DocxPreview = React.lazy(() => import("@/components/ai/components/pptx/DocxPreview"));
const PptxPreview = React.lazy(() => import("@/components/ai/components/pptx/PptxPreview"));
const SheetPreview = React.lazy(() => import("@/components/ai/components/pptx/SheetPreview"));
import { fetchWithRescue } from "@/lib/rescue";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface FilePreviewSource {
  /** Display name of the file */
  name: string;
  /** Either a File object (local) or a CDN URL string (remote) */
  src: File | string;
  /** MIME type — inferred from File if not provided */
  mimeType?: string;
}

interface FilePreviewModalProps {
  file: FilePreviewSource | null;
  onClose: () => void;
  /** Optional: show a delete button and call this when clicked */
  onDelete?: () => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getMimeType(file: FilePreviewSource): string {
  if (file.mimeType) return file.mimeType;
  if (typeof file.src !== "string") return (file.src as { type?: string }).type || "";
  
  // Try to get extension from name, fallback to src URL if name has no extension
  let nameStr = file.name || "";
  if (!nameStr.includes(".")) {
    nameStr = file.src.split("?")[0] || "";
  }
  const ext = nameStr.split(".").pop()?.toLowerCase() || "";
  
  const map: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
    avif: "image/avif",
    mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
    mkv: "video/x-matroska", avi: "video/x-msvideo",
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
    m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac",
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    txt: "text/plain",
    csv: "text/csv",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    xls: "application/vnd.ms-excel",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  };
  return map[ext] || "application/octet-stream";
}

function isImage(mime: string) { return mime.startsWith("image/"); }
function isVideo(mime: string) { return mime.startsWith("video/"); }
function isAudio(mime: string) { return mime.startsWith("audio/"); }
function isPDF(mime: string) { return mime === "application/pdf"; }
function isText(mime: string) { return mime.startsWith("text/") && mime !== "text/csv"; }
// The Office files our own viewers draw (an old binary .doc is not one of them: it gets the download card)
function isWordX(mime: string) { return mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"; }
function isPptxFile(mime: string) { return mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation"; }
function isOfficeDoc(mime: string) {
  return isWordX(mime) || isPptxFile(mime) || [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
    "text/csv"
  ].includes(mime);
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FilePreviewModal({ file, onClose, onDelete }: FilePreviewModalProps) {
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

  // Load text files inline
  useEffect(() => {
    if (!file || !isText(mime)) { setTextContent(null); return; }
    if (typeof file.src !== "string") {
      (file.src as Blob).text().then(setTextContent);
    } else {
      fetchWithRescue(file.src).then(r => r.text()).then(setTextContent).catch(() => setTextContent(null));
    }
  }, [file, mime]);

  // Reset zoom/rotation when file changes
  useEffect(() => { setZoom(1); setRotation(0); }, [file]);

  // Keyboard handlers
  const handleKey = useCallback((e: KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    if (e.key === "+" || e.key === "=") setZoom(z => Math.min(z + 0.25, 3));
    if (e.key === "-") setZoom(z => Math.max(z - 0.25, 0.25));
  }, [onClose]);

  useEffect(() => {
    if (!file) return;
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [file, handleKey]);

  const handleDownload = () => {
    if (!srcUrl && !file) return;
    const a = document.createElement("a");
    a.href = srcUrl || "";
    a.download = file?.name || "download";
    a.click();
  };

  if (!file) return null;

  return (
    <AnimatePresence>
      <motion.div
        key="file-preview-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="fixed inset-0 z-[200] flex flex-col bg-black"
        onClick={onClose}
      >
        {/* ── Header bar ── */}
        <div
          className="relative z-10 flex items-center justify-between px-5 py-3 bg-zinc-900/90 backdrop-blur-sm border-b border-zinc-800 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {/* File info */}
          <div className="flex items-center gap-3 min-w-0">
            {isImage(mime) ? (
              <FileImage className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : isVideo(mime) ? (
              <FileVideo className="w-5 h-5 text-blue-400 shrink-0" />
            ) : isAudio(mime) ? (
              <Headphones className="w-5 h-5 text-purple-400 shrink-0" />
            ) : isPDF(mime) ? (
              <FileText className="w-5 h-5 text-red-400 shrink-0" />
            ) : (
              <File className="w-5 h-5 text-zinc-400 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate max-w-[300px]">{file.name}</p>
              {typeof file.src !== "string" && (
                <p className="text-xs text-zinc-400">{formatSize((file.src as { size: number }).size)}</p>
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
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white transition-colors"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs text-zinc-400 w-10 text-center">{Math.round(zoom * 100)}%</span>
                <button
                  onClick={() => setZoom(z => Math.min(z + 0.25, 3))}
                  title="Zoom in"
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white transition-colors"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setRotation(r => (r + 90) % 360)}
                  title="Rotate"
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white transition-colors"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
                <div className="w-px h-5 bg-zinc-700 mx-1" />
              </>
            )}

            {/* Download */}
            <button
              onClick={handleDownload}
              title="Download"
              className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-800 text-zinc-300 hover:bg-emerald-600 hover:text-white transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>

            {/* Delete (optional) */}
            {onDelete && (
              <button
                onClick={(e) => { e.stopPropagation(); onDelete(); }}
                title="Delete file"
                className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-800 text-zinc-300 hover:bg-red-600 hover:text-white transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            {/* Close */}
            <button
              onClick={onClose}
              title="Close (Esc)"
              className="w-8 h-8 flex items-center justify-center rounded-full bg-zinc-800 text-zinc-300 hover:bg-zinc-600 hover:text-white transition-colors"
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


          {/* Video viewer */}
          {isVideo(mime) && srcUrl && (
            <div className="w-full max-w-5xl h-[85vh] rounded-lg overflow-hidden border border-zinc-700 bg-black">
              <CustomVideoPlayer url={srcUrl} title={file.name} />
            </div>
          )}

          {/* Audio viewer */}
          {isAudio(mime) && srcUrl && (
            <div className="flex flex-col items-center gap-6 w-full max-w-md">
              <div className="w-28 h-28 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-2xl">
                <Headphones className="w-14 h-14 text-white" />
              </div>
              <p className="text-white font-semibold text-lg text-center">{file.name}</p>
              <audio
                src={srcUrl}
                controls
                autoPlay
                className="w-full"
                style={{ filter: 'invert(1) hue-rotate(180deg)' }}
              />
            </div>
          )}

          {/* PDF viewer: our own (Studio's), never the browser's PDF frame */}
          {isPDF(mime) && srcUrl && (
            <React.Suspense fallback={null}>
              <EditorPdfPreview src={srcUrl} />
            </React.Suspense>
          )}

          {/* Word, Excel/CSV and PowerPoint: our own viewers, drawn in the app (owner, 2026-11-30: no third-party
              viewer; before, Microsoft's online viewer showed them) */}
          {isOfficeDoc(mime) && srcUrl && (
            <React.Suspense fallback={null}>
              {isWordX(mime) ? (
                <DocxPreview src={srcUrl} />
              ) : isPptxFile(mime) ? (
                <PptxPreview src={srcUrl} />
              ) : (
                <div className="relative w-full max-w-5xl h-[80vh] rounded-lg border border-zinc-700 bg-background overflow-hidden">
                  <SheetPreview src={srcUrl} />
                </div>
              )}
            </React.Suspense>
          )}

          {/* Plain text viewer */}
          {isText(mime) && textContent !== null && (
            <div className="w-full max-w-3xl max-h-[80vh] overflow-auto bg-zinc-900 border border-zinc-700 rounded-lg p-6">
              <pre className="text-sm text-zinc-200 whitespace-pre-wrap font-mono leading-relaxed">
                {textContent}
              </pre>
            </div>
          )}

          {/* Unsupported file type (or local office docs) */}
          {!isImage(mime) && !isVideo(mime) && !isAudio(mime) && !isPDF(mime) && !isText(mime) && !(isOfficeDoc(mime) && srcUrl) && (
            <div className="flex flex-col items-center gap-5 text-center">
              <div className="w-20 h-20 rounded-2xl bg-zinc-800 border border-zinc-700 flex items-center justify-center">
                <File className="w-10 h-10 text-zinc-400" />
              </div>
              <div>
                <p className="text-white font-semibold text-lg mb-1">{file.name}</p>
                <p className="text-zinc-400 text-sm">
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
        </div>

        {/* ── Keyboard hint ── */}
        <div className="shrink-0 text-center py-2 text-[10px] text-zinc-600 select-none">
          {isImage(mime) ? "Scroll to zoom · + / − keys · Esc to close" : isVideo(mime) ? "Esc to close" : "Esc to close"}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
