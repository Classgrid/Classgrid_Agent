// Library file actions that differ between the desktop app and the website (owner, 2026-11-29):
// - Desktop app: files are saved to Downloads\Classgrid Library and opened with real apps on the PC (default app,
//   Photos, Paint, Windows' "Open with" list) or shown in File Explorer. The section is called "This PC".
// - Website: a real download through the server (never just opening the CDN link), "Open in a new tab". "Sources".
import { toast } from 'sonner';
import { fetchWithRescue } from '@/lib/rescue';
import type { LibraryFile } from './types';

export type PcAction = 'save' | 'open' | 'openWith' | 'photos' | 'paint' | 'show';
type Desk = { isDesktop?: boolean; libraryFile?: (req: { url: string; name: string; size?: number; action: PcAction }) => Promise<{ file?: string; error?: string }> };
const desk = (): Desk | undefined => (typeof window !== 'undefined' ? (window as unknown as { classgridDesktop?: Desk }).classgridDesktop : undefined);

/** The desktop app with the Library file actions (an older desktop app without them acts like the website). */
export const IS_DESKTOP = typeof window !== 'undefined' && typeof desk()?.libraryFile === 'function';
export const SOURCES_TITLE = IS_DESKTOP ? 'This PC' : 'Sources';

/** Desktop only: save the file on this PC, then do `action` with it. */
export async function pcFile(file: LibraryFile, action: PcAction, opts: { quiet?: boolean } = {}) {
  const d = desk();
  if (!d?.libraryFile) return false;
  const id = !opts.quiet && action === 'save' ? toast.loading(`Saving ${file.original_name}...`) : undefined;
  const r = await d.libraryFile({ url: file.cdn_url, name: file.original_name, size: file.size_bytes, action }).catch((e): { file?: string; error?: string } => ({ error: String(e) }));
  if (r?.error || !r?.file) {
    toast.error(`Could not save ${file.original_name}`, id !== undefined ? { id } : undefined);
    return false;
  }
  if (!opts.quiet && action === 'save') {
    toast.success('Saved to Downloads', {
      id,
      description: r.file,
      action: { label: 'Show in folder', onClick: () => { void d.libraryFile?.({ url: file.cdn_url, name: file.original_name, size: file.size_bytes, action: 'show' }); } },
    });
  }
  return true;
}

/** A real download of one Library file: desktop saves it to Downloads, the website downloads it through the server. */
export async function downloadLibraryFile(file: LibraryFile, endpointPrefix: string, opts: { quiet?: boolean } = {}) {
  if (IS_DESKTOP) return pcFile(file, 'save', opts);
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
