// Library file actions that differ between the desktop app and the website (owner, 2026-11-29):
// - Desktop app: files are saved to Downloads\Classgrid Library and opened with real apps on the PC (default app,
//   Photos, Paint, Windows' "Open with" list) or shown in File Explorer. The section is called "This PC".
// - Website: a real download through the server (never just opening the CDN link), "Open in a new tab". "Sources".
import { toast } from 'sonner';
import { fetchWithRescue } from '@/lib/rescue';
import type { LibraryFile } from './types';

export type PcAction = 'save' | 'saveAs' | 'open' | 'openWith' | 'photos' | 'paint' | 'show' | 'share';
type Desk = { isDesktop?: boolean; showInFolder?: (file: string) => Promise<void>; libraryFile?: (req: { url: string; name: string; size?: number; action: PcAction }) => Promise<{ file?: string; error?: string; canceled?: boolean }> };
const desk = (): Desk | undefined => (typeof window !== 'undefined' ? (window as unknown as { classgridDesktop?: Desk }).classgridDesktop : undefined);

/** The desktop app with the Library file actions (an older desktop app without them acts like the website). */
export const IS_DESKTOP = typeof window !== 'undefined' && typeof desk()?.libraryFile === 'function';
export const SOURCES_TITLE = IS_DESKTOP ? 'This PC' : 'Sources';

/** Desktop only: save the file on this PC, then do `action` with it. */
export async function pcFile(file: LibraryFile, action: PcAction, opts: { quiet?: boolean } = {}) {
  const d = desk();
  if (!d?.libraryFile) return false;
  const id = !opts.quiet && action === 'save' ? toast.loading(`Saving ${file.original_name}...`) : undefined;
  const r = await d.libraryFile({ url: file.cdn_url, name: file.original_name, size: file.size_bytes, action }).catch((e): { file?: string; error?: string; canceled?: boolean } => ({ error: String(e) }));
  if (r?.canceled) { if (id !== undefined) toast.dismiss(id); return false; }
  if (r?.error || !r?.file) {
    toast.error(`Could not save ${file.original_name}`, id !== undefined ? { id } : undefined);
    return false;
  }
  if (!opts.quiet && (action === 'save' || action === 'saveAs')) {
    toast.success(action === 'saveAs' ? 'Downloaded' : 'Saved to Downloads', {
      id,
      description: r.file,
      // (the very file that was saved, where it was saved)
      action: { label: 'Show in folder', onClick: () => { if (d.showInFolder && r.file) void d.showInFolder(r.file); } },
    });
  }
  return true;
}

/** A real download of one Library file: the desktop app asks where with Windows' Save as window (several files at
 *  once go to Downloads\Classgrid Library without asking each time); the website downloads it through the server. */
export async function downloadLibraryFile(file: LibraryFile, endpointPrefix: string, opts: { quiet?: boolean } = {}) {
  if (IS_DESKTOP) return pcFile(file, opts.quiet ? 'save' : 'saveAs', opts);
  const id = opts.quiet ? undefined : toast.loading(`Downloading ${file.original_name}...`);
  try {
    const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/${file._id}/content?download=1`, { credentials: 'include' });
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = file.original_name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 30_000);
    if (id !== undefined) toast.success('Downloaded', { id, description: file.original_name });
    return true;
  } catch {
    if (id !== undefined) toast.error(`Could not download ${file.original_name}`, { id });
    return false;
  }
}

export const openInNewTab = (file: LibraryFile) => window.open(file.cdn_url, '_blank', 'noopener');

/** Share, like Photos: the desktop app opens Windows' own Share window with the file; the website opens the browser's
 *  share window (in Chrome on Windows that is the same Windows window) with the file itself. */
export async function shareLibraryFile(file: LibraryFile, endpointPrefix: string) {
  if (IS_DESKTOP) return pcFile(file, 'share', { quiet: true });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (typeof nav.share !== 'function') { toast.error('This browser has no share window. Use Download instead.'); return false; }
  const id = toast.loading(`Getting ${file.original_name} ready...`);
  try {
    const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/${file._id}/content`, { credentials: 'include' });
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    const shared = new File([blob], file.original_name, { type: file.mime_type || blob.type || 'application/octet-stream' });
    toast.dismiss(id);
    if (nav.canShare && !nav.canShare({ files: [shared] })) { toast.error('This file type can not be shared from the browser. Use Download instead.'); return false; }
    await nav.share({ files: [shared], title: file.original_name });
    return true;
  } catch (e) {
    toast.dismiss(id);
    if ((e as Error)?.name !== 'AbortError') toast.error(`Could not share ${file.original_name}`);
    return false;
  }
}
