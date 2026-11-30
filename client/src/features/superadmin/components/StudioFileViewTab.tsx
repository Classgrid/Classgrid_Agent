// A file opened from the chat, in Studio's right pane (owner, 2026-11-30): the same viewer the Library and a shared
// file's page use (FilePreviewModal's FileViewerBody): our picture viewer with zoom and turn, our video player, our
// PDF, Word, PowerPoint and Excel/CSV viewers. A small bar on top: the name, the picture's zoom, Download.
import { useMemo } from "react";
import { Download, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { FileViewerBody, downloadPreviewFile, useFileViewer, type FilePreviewSource } from "@/components/ai/components/FilePreviewModal";
import { withServerCopy, type StudioFileView } from "./studioFileView";

const btn = "flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 cursor-pointer";

export default function StudioFileViewTab({ view }: { view: StudioFileView }) {
  // (a tab kept from before files were read through our server gets the server's copy too)
  const source = useMemo<FilePreviewSource>(
    () => (view.file
      ? { name: view.name, src: view.file, mimeType: view.mimeType, contentUrl: view.contentUrl }
      : withServerCopy({ name: view.name, src: view.src, mimeType: view.mimeType, contentUrl: view.contentUrl })),
    [view.name, view.src, view.file, view.mimeType, view.contentUrl],
  );
  const v = useFileViewer(source);
  const isPicture = v.mime.startsWith("image/");
  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border/50 pl-3 pr-1.5">
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground" title={view.name}>{view.name}</span>
        {isPicture && (
          <>
            <button type="button" className={btn} title="Zoom out" aria-label="Zoom out" onClick={() => v.setZoom((z) => Math.max(z - 0.25, 0.25))}><ZoomOut className="size-4" /></button>
            <span className="w-10 text-center text-[12px] tabular-nums text-muted-foreground">{Math.round(v.zoom * 100)}%</span>
            <button type="button" className={btn} title="Zoom in" aria-label="Zoom in" onClick={() => v.setZoom((z) => Math.min(z + 0.25, 3))}><ZoomIn className="size-4" /></button>
            <button type="button" className={btn} title="Turn" aria-label="Turn" onClick={() => v.setRotation((r) => (r + 90) % 360)}><RotateCw className="size-4" /></button>
          </>
        )}
        <button type="button" className={btn} title="Download" aria-label="Download" onClick={() => downloadPreviewFile(source, v.srcUrl)}><Download className="size-4" /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-muted/30 p-3">
        <FileViewerBody file={source} v={v} />
      </div>
    </div>
  );
}
