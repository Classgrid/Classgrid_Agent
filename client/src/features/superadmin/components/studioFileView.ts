// A file opened in Studio opens in Studio's right pane, in a tab of its own (owner, 2026-11-30: "when a file is viewed
// it opens our PDF, Excel... on the right side of Studio mode, not the old full-screen way"). The chat calls
// openFileInStudio; when Studio is on screen it opens the tab and answers true, otherwise false and the caller shows
// its usual viewer.
import type { FilePreviewSource } from "@/components/ai/components/FilePreviewModal";
import { isPictureFile, viewImage } from "@/components/ai/components/ChatImageViewer";

export const OPEN_FILE_VIEW_EVENT = "studio:open-file-view";

/** A file for a Studio tab: a link the tab can open again after a refresh (a file only on this screen is kept in memory) */
export type StudioFileView = { name: string; src: string; mimeType?: string; contentUrl?: string; file?: File };

// (set by the Studio page while it is on screen)
const studioOn = () => !!(window as unknown as { __cgStudioFileViews?: boolean }).__cgStudioFileViews;

/**
 * A file at a link the website can't read directly (cdn.classgrid.in lets no page read a file): our server reads it
 * for the viewer when it is one of the person's own Library files (a file the AI made, an upload). Added to every
 * file opened from the chat that has no server address of its own.
 */
const API = (import.meta.env.VITE_API_URL as string | undefined) || "https://api.classgrid.in";
export function withServerCopy<T extends { src: unknown; contentUrl?: string }>(source: T): T {
  if (source.contentUrl || typeof source.src !== "string" || !/^https:\/\//i.test(source.src)) return source;
  return { ...source, contentUrl: `${API}/api/ai/library/by-url/content?url=${encodeURIComponent(source.src)}` };
}

/** The chat's full-screen viewer is asked to show a file (outside Studio): AskAiPanel listens */
export const PREVIEW_FILE_EVENT = "agent:preview-file";

/**
 * Opens a file in our own viewer, wherever the chat is: Studio's right pane when Studio is on screen, else the chat's
 * full-screen viewer (owner, 2026-11-30: a PDF the AI made opened in new browser tabs). Never a browser tab.
 */
export function openFileInViewer(source: FilePreviewSource) {
  if (openFileInStudio(source)) return;
  window.dispatchEvent(new CustomEvent<FilePreviewSource>(PREVIEW_FILE_EVENT, { detail: withServerCopy(source) }));
}

/** Opens the file in Studio's right pane when Studio is on screen; answers whether it did */
export function openFileInStudio(source: FilePreviewSource | null | undefined): boolean {
  if (!source || !studioOn()) return false;
  // A picture: the chat's image viewer over the page, not a tab in the pane (owner, 2026-12-03). "true": it is shown
  if (isPictureFile(source.name, source.mimeType || (typeof source.src === "string" ? undefined : (source.src as File).type))) {
    const src = typeof source.src === "string" ? source.src : URL.createObjectURL(source.src as Blob);
    if (viewImage({ src, name: source.name })) return true;
  }
  const detail: StudioFileView = typeof source.src === "string"
    ? withServerCopy({ name: source.name, src: source.src, mimeType: source.mimeType, contentUrl: source.contentUrl })
    : { name: source.name, src: URL.createObjectURL(source.src as Blob), mimeType: source.mimeType || (source.src as File).type, file: source.src as File };
  window.dispatchEvent(new CustomEvent<StudioFileView>(OPEN_FILE_VIEW_EVENT, { detail }));
  return true;
}
