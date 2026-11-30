// The Library's Share button (owner, 2026-11-30): the same Share box a page and a live doc have. The first time a
// file is shared, its share page is made (a page of kind "file" that points to the Library file); the box then adds
// people by email with a role, turns "Anyone with the link" on, and copies the link (chat.classgrid.in/p/<id>), which
// opens the file in our own viewers. The Export tab downloads the file, or sends it with the computer's share window.
import { useEffect, useState } from 'react';
import { Download, Send } from 'lucide-react';
import { toast } from 'sonner';
import { ShareDialog, type ShareTab } from '@/features/live-docs/ShareDialog';
import type { ExportChoice } from '@/features/live-docs/shareApi';
import { errorText } from '@/features/live-docs/liveDocsApi';
import { useCurrentUser } from '@/features/auth/queries/useCurrentUser';
import { PAGE_SHARE, fileToolsFor, libraryFileShare, type PageDoc } from '@/features/share-pages/pagesApi';
import { downloadLibraryFile, shareLibraryFile } from './fileActions';
import type { LibraryFile } from './types';

/** Shared files changed (shared, unshared, people added): the Library's Shared section reloads */
export const SHARES_CHANGED = 'library:shares-changed';

export default function LibraryShareBox({ file, endpointPrefix, onClose }: { file: LibraryFile | null; endpointPrefix: string; onClose: () => void }) {
  const { data: me } = useCurrentUser();
  const [page, setPage] = useState<PageDoc | null>(null);
  const [tab, setTab] = useState<ShareTab>('share');
  const fileId = file?._id;

  useEffect(() => {
    if (!fileId) { setPage(null); return; }
    let alive = true;
    setTab('share');
    libraryFileShare(fileId)
      .then((r) => { if (alive) setPage(r.page); })
      .catch((e) => { if (alive) { toast.error(errorText(e, 'This file could not be shared. Please try again.')); onClose(); } });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId]);

  if (!file || !page) return null;
  const close = () => { setPage(null); window.dispatchEvent(new Event(SHARES_CHANGED)); onClose(); };
  const exports: ExportChoice[] = [
    { id: 'file', name: 'Download', about: 'The file itself, as it is in your Library', icon: Download, run: async () => { await downloadLibraryFile(file, endpointPrefix); } },
    { id: 'send', name: 'Send a copy', about: "Opens your computer's share window with the file", icon: Send, done: '', run: async () => { await shareLibraryFile(file, endpointPrefix); } },
  ];
  return (
    <ShareDialog
      raised
      fileTools={fileToolsFor(page)}
      item={page}
      calls={PAGE_SHARE}
      noun="file"
      exports={exports}
      meName={me?.name || ''}
      meEmail={me?.email || ''}
      mePhoto={me?.profilePicture || ''}
      open
      tab={tab}
      onTab={setTab}
      onClose={close}
      onItem={(next) => { setPage(next); window.dispatchEvent(new Event(SHARES_CHANGED)); }}
      onLeft={close}
      say={(text, bad) => (bad ? toast.error(text) : toast.success(text))}
    />
  );
}
