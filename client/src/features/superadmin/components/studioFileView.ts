// A file opened in Studio opens in Studio's right pane, in a tab of its own (owner, 2026-11-30: "when a file is viewed
// it opens our PDF, Excel... on the right side of Studio mode, not the old full-screen way"). The chat calls
// openFileInStudio; when Studio is on screen it opens the tab and answers true, otherwise false and the caller shows
// its usual viewer.
import type { FilePreviewSource } from "@/components/ai/components/FilePreviewModal";

export const OPEN_FILE_VIEW_EVENT = "studio:open-file-view";

/** A file for a Studio tab: a link the tab can open again after a refresh (a file only on this screen is kept in memory) */
export type StudioFileView = { name: string; src: string; mimeType?: string; contentUrl?: string; file?: File };

// (set by the Studio page while it is on screen)
const studioOn = () => !!(window as unknown as { __cgStudioFileViews?: boolean }).__cgStudioFileViews;

/** The chat's full-screen viewer is asked to show a file (outside Studio): AskAiPanel listens */
export const PREVIEW_FILE_EVENT = "agent:preview-file";

/**
 * Opens a file in our own viewer, wherever the chat is: Studio's right pane when Studio is on screen, else the chat's
 * full-screen viewer (owner, 2026-11-30: a PDF the AI made opened in new browser tabs). Never a browser tab.
 */
export function openFileInViewer(source: FilePreviewSource) {
  if (openFileInStudio(source)) return;
  window.dispatchEvent(new CustomEvent<FilePreviewSource>(PREVIEW_FILE_EVENT, { detail: source }));
}

/** Opens the file in Studio's right pane when Studio is on screen; answers whether it did */
export function openFileInStudio(source: FilePreviewSource | null | undefined): boolean {
  if (!source || !studioOn()) return false;
  const detail: StudioFileView = typeof source.src === "string"
    ? { name: source.name, src: source.src, mimeType: source.mimeType, contentUrl: source.contentUrl }
    : { name: source.name, src: URL.createObjectURL(source.src as Blob), mimeType: source.mimeType || (source.src as File).type, file: source.src as File };
  window.dispatchEvent(new CustomEvent<StudioFileView>(OPEN_FILE_VIEW_EVENT, { detail }));
  return true;
}
