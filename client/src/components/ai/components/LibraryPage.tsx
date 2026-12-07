/*
 * â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
 * ðŸš¨ ERP SHUT DOWN ðŸš¨
 * The Classgrid ERP is shut down and will never work or be worked on again.
 * The org admin dashboard and every dashboard other than chat.classgrid.in and the
 * super admin dashboard are banned, and so is all ERP backend code.
 * Any issue or bug in the ERP or the org admin dashboard is banned too: do not look
 * for it, report it or fix it.
 * Do not build, fix, test or talk about ERP features. Only chat.classgrid.in and the
 * super admin dashboard are live.
 * â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
 */
// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Search, File as FileIcon, X, MessageSquare, Download, Trash2, Star, StarOff, ZoomIn, ZoomOut } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { DangerConfirmDialog } from '@/components/marketing_ui/danger-confirm-dialog';
import { Skeleton } from '@/components/marketing_ui/skeleton';
import { Spinner } from '@/components/marketing_ui/spinner';
import { getSocket } from '@/lib/socketClient';
import { fetchWithRescue } from '@/lib/rescue';
import { readPageCache, writePageCache } from '@/lib/desktopPageCache';
import FilePreviewModal from './FilePreviewModal';
import { useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import gsap from 'gsap';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { EMPTY_FILTER } from './library/types';
import type { LibraryFile, LibraryFolder, GridPrefs, LibraryView, FilterState } from './library/types';
import FolderNameDialog from './library/FolderNameDialog';
import LibraryShareBox, { SHARES_CHANGED } from './library/LibraryShareBox';
import { libraryShares, type LibraryShare } from '@/features/share-pages/pagesApi';
import { DEFAULT_GRID } from './library/types';
import LibraryRail from './library/LibraryRail';
import GalleryGrid, { groupByMonth, type GridLayoutInfo } from './library/GalleryGrid';
import MonthPicker from './library/MonthPicker';
import FloatingToolbar from './library/FloatingToolbar';
import YearScrubber from './library/YearScrubber';
import FilterPanel from './library/FilterPanel';
import { applyFilters, activeFilterCount } from './library/filters';
import TileActions from './library/TileActions';
import AlbumsPage from './library/AlbumsPage';
import SourcesPage from './library/SourcesPage';
import { kindOf } from './library/fileKinds';
import InfoPanel from './library/InfoPanel';
import { downloadLibraryFile, SOURCES_TITLE, IS_DESKTOP, pcFile } from './library/fileActions';
import ViewerTopBar from './library/ViewerTopBar';
import CreateUploadMenu from './library/CreateUploadMenu';
import LibraryTrash from './library/LibraryTrash';
import SelectionBar, { SelectionButton, AddToAlbumButton, runLimited } from './library/SelectionBar';
import UploadProgress, { type UploadState } from './library/UploadProgress';
import { keptFromFolder } from './library/uploadKinds';

interface Quota {
  used_bytes: number;
  max_bytes: number;
  percentage: number;
  // (the server's storage answer: the user's plan, not a fixed 600 MB)
  unlimited?: boolean;
  plan?: { key: string; name: string } | null;
}

const isGenerated = (f: LibraryFile) => f.source === 'generated';
const pctOf = (q: Quota) => (q.unlimited || !q.max_bytes ? 0 : Math.min(100, (q.used_bytes / q.max_bytes) * 100));
const CACHE_KEY = 'library:newest:all';
const LAYOUT_KEY = 'library:grid';
// (no custom font: the Library uses the platform's own fonts from global.css, like Settings)
// (the desktop app draws its own 40px title bar above #root: a full-window overlay starts below it)
const DESKTOP_APP = import.meta.env.VITE_DESKTOP === '1';

const formatBytes = (bytes: number, decimals = 2) => {
  if (!+bytes) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

// Why the server refused an upload, in its own sentence (owner, 2026-12-07: the page said only "Could not upload").
// A plan refusal carries `error` (the sentence), `code: "plan_limit"` and, on a newer server, `reason` ("file_size",
// "upload_window", "library_full"). The sentence is used first; a refusal with only a bare word ("quota_exceeded")
// or only a reason gets that reason's own line; '' when the server said nothing (the page's old text is shown).
const REFUSAL_LINES: Record<string, string> = {
  file_size: 'This file is bigger than the largest file your plan allows.',
  upload_window: 'Your plan does not allow more uploads right now.',
  library_full: 'Your Library is full. Delete files in the Library to make room.',
  quota_exceeded: 'Your Library is full. Delete files in the Library to make room.',
};
function uploadRefusalText(err: { error?: unknown; message?: unknown; reason?: unknown } | null | undefined): string {
  const sentence = (v: unknown) => (typeof v === 'string' && /\s/.test(v.trim()) ? v.trim() : '');
  const word = (v: unknown) => (typeof v === 'string' ? REFUSAL_LINES[v.trim()] || '' : '');
  return sentence(err?.error) || sentence(err?.message) || sentence(err?.reason) || word(err?.reason) || word(err?.error);
}
// A refusal that will refuse every file after it too: the plan's uploads for this period are used up
// ("upload_window"), or the Library has no room ("library_full", the old bare word "quota_exceeded"). The batch stops
// there. "file_size" is about that one file only, and a refusal with no reason code stops nothing.
const BATCH_STOPPERS = new Set(['upload_window', 'library_full', 'quota_exceeded']);
function uploadStopsBatch(err: { error?: unknown; reason?: unknown } | null | undefined): boolean {
  const code = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return BATCH_STOPPERS.has(code(err?.reason)) || BATCH_STOPPERS.has(code(err?.error));
}

const VIEW_TITLES: Record<LibraryView, string> = { gallery: 'Gallery', albums: 'Albums', favorites: 'Favorites', sources: SOURCES_TITLE, shared: 'Shared', trash: 'Recycle bin' };

export function LibraryPage() {
  const [files, setFiles] = useState<LibraryFile[]>(() => readPageCache<{ files: LibraryFile[] }>(CACHE_KEY)?.files || []);
  // (max_bytes 0 = not known yet: nothing is shown until the server says the plan's room)
  const [quota, setQuota] = useState<Quota>({ used_bytes: 0, max_bytes: 0, percentage: 0 });
  const [viewState, setViewState] = useState<LibraryView>('gallery');
  const [search, setSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [filter, setFilter] = useState<FilterState>(() => {
    // (?source=uploaded / generated: Settings > Storage opens the Library on one kind)
    const q = new URLSearchParams(window.location.search).get('source');
    return q === 'uploaded' || q === 'generated' ? { ...EMPTY_FILTER, sources: [q] } : EMPTY_FILTER;
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [layout, setLayoutState] = useState<GridPrefs>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null');
      if (v && typeof v === 'object') return { ...DEFAULT_GRID, ...v };
    } catch { /* ignore */ }
    return DEFAULT_GRID;
  });
  const [isLoading, setIsLoading] = useState(() => !readPageCache(CACHE_KEY));
  // The upload card (library/UploadProgress.tsx): null = no upload
  const [upload, setUpload] = useState<UploadState | null>(null);
  const uploadHide = useRef<number | undefined>(undefined);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [dims, setDims] = useState<Record<string, { w: number; h: number }>>({});
  const [scrolled, setScrolled] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const gridWrapRef = useRef<HTMLDivElement>(null);
  const [gridInfo, setGridInfo] = useState<GridLayoutInfo>({ total: 0, months: [], rows: [] });
  const [progress, setProgress] = useState(0);
  const [activeDate, setActiveDate] = useState<string>('');
  const folderInputRef = useRef<HTMLInputElement>(null);
  // "Add a folder" / "Upload folder" (owner, 2026-11-30): the folder's name is asked first, then the folder is picked
  // on the computer, a This PC folder of that name is made and its files go inside it (not under Uploaded)
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [folderNameOpen, setFolderNameOpen] = useState(false);
  const pendingFolderName = useRef<string | null>(null);
  const pendingFolderId = useRef<string | null>(null);
  const folderFilesInputRef = useRef<HTMLInputElement>(null);
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  // What comes after the name: This PC's Add a folder picks files (the normal picker shows them); the Gallery's
  // Upload folder picks a whole folder from the computer
  const [folderPick, setFolderPick] = useState<'files' | 'folder'>('files');
  const askFolderName = () => { setFolderPick('files'); setFolderNameOpen(true); };
  const askFolderNameForFolder = () => { setFolderPick('folder'); setFolderNameOpen(true); };
  const importInputRef = useRef<HTMLInputElement>(null);
  const openImportPicker = () => importInputRef.current?.click();
  const viewerRef = useRef<HTMLDivElement>(null);
  // The picture viewer's zoom (owner, 2026-12-03: "no option to zoom image"): the mouse wheel, the - and + buttons and
  // a double click change it, from half size to five times; zoomed in, the picture is dragged to move it. A new
  // picture starts at its own size again.
  const [viewZoom, setViewZoom] = useState(1);
  const [viewPan, setViewPan] = useState({ x: 0, y: 0 });
  const [viewDragging, setViewDragging] = useState(false);
  const zoomTo = useCallback((next: number) => {
    const z = Math.min(5, Math.max(0.5, Math.round(next * 100) / 100));
    setViewZoom(z);
    if (z <= 1) setViewPan({ x: 0, y: 0 });
  }, []);
  useEffect(() => { setViewZoom(1); setViewPan({ x: 0, y: 0 }); }, [openId]);
  const startViewDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 || viewZoom <= 1) return;
    e.preventDefault();
    const from = { x: e.clientX - viewPan.x, y: e.clientY - viewPan.y };
    setViewDragging(true);
    const move = (ev: PointerEvent) => setViewPan({ x: ev.clientX - from.x, y: ev.clientY - from.y });
    const up = () => {
      setViewDragging(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  // Multi-select (Photos style): the selected ids, the last clicked tile (Shift+click range), the batch delete dialog
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const selAnchor = useRef<string | null>(null);
  const [batchConfirm, setBatchConfirm] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const clearSelection = useCallback(() => { selAnchor.current = null; setSelected(s => (s.size ? new Set() : s)); }, []);

  const navigate = useNavigate();
  const location = useLocation();
  const pathParts = location.pathname.split('/');
  // (this page lives in Studio, /c/studio/library: there is no Agent mode, on the website either; owner, 2026-12-03)
  const agentIndex = pathParts.indexOf('agent') !== -1 ? pathParts.indexOf('agent') : pathParts.indexOf('studio');
  const baseAgentPath = agentIndex !== -1 ? pathParts.slice(0, agentIndex + 1).join('/') : location.pathname;
  // /library/trash: the Trash (the top bar's breadcrumb shows "Library / Trash")
  const onTrashRoute = /(^|\/)trash\/?$/.test(location.pathname);
  const view: LibraryView = onTrashRoute ? 'trash' : viewState;
  // The top bar's "Library" in "Library / Trash" (the breadcrumb) goes back to the files
  useEffect(() => {
    const back = () => navigate(`${baseAgentPath}/library`);
    window.addEventListener('toolpage:back', back);
    return () => window.removeEventListener('toolpage:back', back);
  }, [navigate, baseAgentPath]);

  const endpointPrefix = typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_API_URL || 'https://api.classgrid.in')
    : '';

  const setLayout = (l: GridPrefs) => {
    setLayoutState(l);
    try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(l)); } catch { /* ignore */ }
  };

  const changeView = (v: LibraryView) => {
    setOpenId(null);
    clearSelection();
    setOpenFolderId(null);
    if (v === 'trash') { navigate(`${baseAgentPath}/library/trash`); return; }
    if (onTrashRoute) navigate(`${baseAgentPath}/library`);
    setViewState(v);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const fetchLibrary = useCallback(async () => {
    try {
      // (desktop app: the last list shows at once, kept on this computer, and is refreshed quietly)
      const kept = readPageCache<{ files: LibraryFile[]; quota: Quota | null }>(CACHE_KEY);
      const showQuota = (q: Quota | null | undefined) => { if (q) setQuota({ ...q, percentage: pctOf(q) }); };
      if (kept) { setFiles(kept.files); showQuota(kept.quota); setIsLoading(false); }
      else setIsLoading(true);
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library?sort=newest`, { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setFiles(data.files || []);
        showQuota(data.quota);
        writePageCache(CACHE_KEY, { files: data.files || [], quota: data.quota || null });
      }
    } catch (err) {
      console.error('Failed to fetch library', err);
    } finally {
      setIsLoading(false);
    }
  }, [endpointPrefix]);

  const fetchFolders = useCallback(async () => {
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/folders`, { credentials: 'include' });
      if (res.ok) setFolders((await res.json()).folders || []);
    } catch (err) {
      console.error('Failed to fetch library folders', err);
    }
  }, [endpointPrefix]);

  useEffect(() => { fetchLibrary(); fetchFolders(); }, [fetchLibrary, fetchFolders]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const handleLibraryUpdate = () => { fetchLibrary(); fetchFolders(); };
    socket.on('ai_library_updated', handleLibraryUpdate);
    return () => { socket.off('ai_library_updated', handleLibraryUpdate); };
  }, [fetchLibrary, fetchFolders]);

  // Upload one or many files (the quota is checked against the running total). From a folder (Add a folder, Upload
  // folder, Import photos, a dropped folder) only photos, videos, audio and documents are kept (library/uploadKinds.ts).
  const onDrop = useCallback(async (picked: File[], opts: { fromFolder?: boolean; folderId?: string } = {}) => {
    if (picked.length === 0) return;
    const fromFolder = opts.fromFolder || picked.some(f => !!(f as File & { webkitRelativePath?: string }).webkitRelativePath || /[\\/]/.test((f as File & { path?: string }).path || ''));
    const { kept, skipped } = fromFolder ? keptFromFolder(picked) : { kept: picked, skipped: 0 };
    if (!kept.length) { toast.error('That folder has no photos, videos or documents to add.'); return; }
    const acceptedFiles = kept;
    let used = quota.used_bytes;
    const list: File[] = [];
    // A file the Library has no room for is left out by itself, and the files after it that fit still go: the first
    // such file used to stop every file after it, even small ones (owner, 2026-12-07). The reason is said once, with
    // the Library's own numbers (the server's storage answer).
    let noRoom = 0;
    for (const file of acceptedFiles) {
      if (!quota.unlimited && quota.max_bytes > 0 && used + file.size > quota.max_bytes) {
        noRoom++;
        continue;
      }
      used += file.size;
      list.push(file);
    }
    if (noRoom) {
      toast.error(`Your Library is full: ${formatBytes(quota.used_bytes)} of ${formatBytes(quota.max_bytes)}${quota.plan?.name ? ` on your ${quota.plan.name} plan` : ''}.`, {
        description: `${noRoom === 1 ? '1 file does' : `${noRoom} files do`} not fit. ${quota.plan?.name ? 'Delete files in the Library, or upgrade your plan for more space.' : 'Delete files in the Library to make room.'}`,
      });
    }
    if (!list.length) return;
    window.clearTimeout(uploadHide.current);
    const bytesTotal = list.reduce((n, f) => n + f.size, 0);
    let bytesDone = 0;
    let failedCount = 0;
    // Why files were not uploaded, for the card when it ends: one entry per kind of reason, with how many files it
    // stopped. A kind is the server's reason code ("file_size", "upload_window", "library_full") when it sends one,
    // so the same limit is one line even when its sentence changes during the batch (the Library's used space, the
    // time until uploads come back); without a code it is the sentence itself; '' is a failure with no reason said.
    const refusals = new Map<string, { text: string; count: number }>();
    const refused = (kind: string, text: string, files = 1) => {
      const had = refusals.get(kind);
      refusals.set(kind, { text: text || had?.text || '', count: (had?.count || 0) + files });
    };
    // (a refusal that will refuse every file after it too ended the batch: see uploadStopsBatch)
    let stopped = false;
    setUpload({ total: list.length, done: 0, failed: 0, skipped, current: list[0]?.name || '', bytesTotal, bytesDone: 0, finished: false });
    for (let i = 0; i < list.length; i++) {
      setUpload(u => (u ? { ...u, current: (list[i] as File).name } : u));
      const formData = new FormData();
      formData.append('file', list[i] as File);
      if (opts.folderId) formData.append('folder_id', opts.folderId);
      // Image size, so the Orientation and Resolution filters work on new uploads
      if ((list[i] as File).type.startsWith('image/')) {
        const dim = await new Promise<{ w: number; h: number } | null>(resolve => {
          const url = URL.createObjectURL(list[i] as File);
          const img = new Image();
          img.onload = () => { resolve({ w: img.naturalWidth, h: img.naturalHeight }); URL.revokeObjectURL(url); };
          img.onerror = () => { resolve(null); URL.revokeObjectURL(url); };
          img.src = url;
        });
        if (dim) { formData.append('width', String(dim.w)); formData.append('height', String(dim.h)); }
      }
      try {
        const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/upload`, { method: 'POST', body: formData, credentials: 'include' });
        if (!res.ok) {
          failedCount++;
          const err = await res.json().catch(() => ({}));
          // (the server's own reason: too big for the plan, the Library is full, too many uploads)
          const said = uploadRefusalText(err);
          const kind = said ? String(err?.reason || said) : '';
          if (uploadStopsBatch(err)) {
            // The plan's uploads for this period are used up, or the Library has no room: every file after this one
            // would be refused too, so the batch stops here. The files left are not sent at all, and the reason is
            // said once (owner, 2026-12-08: the card went on, "Uploading 2 of 16", each file sent in full and refused
            // in turn with its own toast; "it should be stopped completely").
            const rest = list.length - (i + 1);
            failedCount += rest;
            // (the card says it itself: the reason, then how many files were held back)
            const notSent = rest ? `${rest} more ${rest === 1 ? 'file was' : 'files were'} not sent.` : '';
            refused(kind, [said, notSent].filter(Boolean).join(' '), 1 + rest);
            stopped = true;
            // (no message box here: the upload card shows this reason, once)
          } else {
            // (this file only: the next ones still go)
            refused(kind, said);
            toast.error(said || `Could not upload ${(list[i] as File).name}`);
          }
        }
      } catch (err) {
        failedCount++;
        refused('', '');
        console.error('Upload error', err);
        toast.error(`Could not upload ${(list[i] as File).name}`);
      }
      bytesDone += (list[i] as File).size;
      // (a stopped batch is over: the files not sent count as not uploaded)
      const doneNow = stopped ? list.length : i + 1, failedNow = failedCount, bytesNow = bytesDone;
      setUpload(u => (u ? { ...u, done: doneNow, failed: failedNow, bytesDone: bytesNow } : u));
      if (stopped) break;
      // (the new files show up as they arrive, not only at the end)
      if (doneNow % 5 === 0) fetchLibrary();
    }
    // (the card says why: one reason as its sentence, several as a list with how many files each stopped; it said
    // nothing when the files failed for different reasons, so "12 could not be uploaded" had no answer to "why":
    // owner, 2026-12-08. The files with no reason from the server come last.)
    const reasons = [...refusals.values()].sort((a, b) => Number(!a.text) - Number(!b.text));
    setUpload(u => (u ? { ...u, finished: true, current: '', reasons } : u));
    uploadHide.current = window.setTimeout(() => setUpload(null), failedCount ? 9000 : 4000);
    fetchLibrary();
  }, [endpointPrefix, quota, fetchLibrary]);

  // Files picked for a This PC folder (owner, 2026-11-30: the folder picker showed no files, so the files are picked
  // with the normal file picker, which shows them): after "Name your folder" the folder is made (or the one of that
  // name is used); from "Add files" inside a folder they go into that folder. This PC then shows the folder.
  // (fromFolder: picked with the folder picker of the Gallery's Upload folder: only photos, videos and documents kept)
  const onFilesForFolder = useCallback(async (list: File[], fromFolder = false) => {
    const name = pendingFolderName.current;
    const intoId = pendingFolderId.current;
    pendingFolderName.current = null;
    pendingFolderId.current = null;
    if (!list.length) return;
    if (intoId) { await onDrop(list, { folderId: intoId }); return; }
    if (!name) { void onDrop(list, { fromFolder }); return; }
    if (fromFolder && !keptFromFolder(list).kept.length) { toast.error('That folder has no photos, videos or documents to add.'); return; }
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/folders`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.folder?._id) { toast.error(data.error || 'Could not create the folder.'); return; }
      const folder = data.folder as LibraryFolder;
      setFolders(fs => (fs.some(f => f._id === folder._id) ? fs : [...fs, folder]));
      changeView('sources');
      setOpenFolderId(folder._id);
      await onDrop(list, { fromFolder, folderId: folder._id });
    } catch (err) {
      console.error('Create folder error', err);
      toast.error('Could not create the folder.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpointPrefix, onDrop]);
  const addFilesToFolder = (id: string) => { pendingFolderId.current = id; pendingFolderName.current = null; folderFilesInputRef.current?.click(); };

  const { getRootProps, getInputProps, isDragActive, open: openFilePicker } = useDropzone({ onDrop: (dropped: File[]) => { void onDrop(dropped); }, noClick: true, noKeyboard: true });

  // The file leaves the list at once; the server deletes it behind (it comes back if that fails)
  const handleDelete = async (id: string) => {
    const before = files;
    const gone = files.find(f => f._id === id);
    setFiles(files.filter(f => f._id !== id));
    // (an AI-generated file goes to the Trash and can come back; a file you uploaded is deleted for good)
    if (gone && isGenerated(gone)) toast.success('Moved to Trash', { description: 'It stays there for 30 days.', action: { label: 'Undo', onClick: () => restoreFile(id) } });
    else toast.success('File deleted');
    setIsDeleting(true);
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/${id}`, { method: 'DELETE', credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        if (data.quota) setQuota({ ...data.quota, percentage: pctOf(data.quota) });
      } else {
        setFiles(before);
        toast.error('Failed to delete file.');
      }
    } catch (err) {
      console.error('Delete error', err);
      setFiles(before);
      toast.error('Failed to delete file.');
    } finally {
      setIsDeleting(false);
      setDeleteId(null);
    }
  };

  // A file from the Trash goes back to the Library
  const restoreFile = async (id: string) => {
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/${id}/restore`, { method: 'POST', credentials: 'include' });
      if (!res.ok) { toast.error('Could not restore the file.'); return; }
      toast.success('Restored to your Library');
      fetchLibrary();
    } catch {
      toast.error('Could not restore the file.');
    }
  };

  const handleAskAI = (fileUrl: string, fileName: string) => {
    sessionStorage.setItem('agent:attach_file_url', fileUrl);
    sessionStorage.setItem('agent:attach_file_name', fileName);
    navigate(baseAgentPath);
    window.dispatchEvent(new Event('agent:new-chat'));
  };

  const toggleFavorite = async (f: LibraryFile) => {
    const next = !f.is_favorite;
    const patch = (v: boolean) => setFiles(l => l.map(x => (x._id === f._id ? { ...x, is_favorite: v } : x)));
    patch(next);
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/${f._id}/favorite`, { method: 'POST', credentials: 'include' });
      if (!res.ok) throw new Error('fail');
      const data = await res.json().catch(() => null);
      if (data && typeof data.is_favorite === 'boolean') patch(data.is_favorite);
    } catch {
      patch(!next);
      toast.error('Could not update favorites.');
    }
  };

  // Info panel: save a file's description and/or tags (optimistic, rolled back on failure)
  // (and Rename: { name } is the new name without the ending; the server keeps the file's ending and says the result)
  const saveDetails = async (f: LibraryFile, body: { description?: string; tags?: string[]; name?: string }) => {
    const before = { description: f.description, tags: f.tags, original_name: f.original_name };
    const { name, ...rest } = body;
    const ext = (f.original_name.match(/.[A-Za-z0-9]{1,8}$/) || [''])[0];
    const shown = name !== undefined ? { ...rest, original_name: `${name.trim()}${ext}` } : rest;
    setFiles(l => l.map(x => (x._id === f._id ? { ...x, ...shown } : x)));
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/${f._id}`, {
        method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'fail');
      if (data?.original_name) setFiles(l => l.map(x => (x._id === f._id ? { ...x, original_name: data.original_name } : x)));
    } catch (e) {
      setFiles(l => l.map(x => (x._id === f._id ? { ...x, ...before } : x)));
      toast.error(name !== undefined && e instanceof Error && e.message !== 'fail' ? e.message : name !== undefined ? 'Could not rename the file.' : 'Could not save the changes.');
    }
  };

  // Sizes measured as thumbnails load are collected and applied at most every 800ms: one re-render for many
  // images instead of one per image (that was a big part of the lag)
  const pendingDims = useRef<Record<string, { w: number; h: number }>>({});
  const dimsTimer = useRef<number | null>(null);
  const onMeasure = useCallback((id: string, w: number, h: number) => {
    pendingDims.current[id] = { w, h };
    if (dimsTimer.current) return;
    dimsTimer.current = window.setTimeout(() => {
      dimsTimer.current = null;
      const add = pendingDims.current;
      pendingDims.current = {};
      setDims(d => ({ ...d, ...add }));
    }, 800);
  }, []);
  useEffect(() => () => { if (dimsTimer.current) window.clearTimeout(dimsTimer.current); }, []);

  // The files shared with the Share button (the Shared section): read from the server, again after each change
  const [shares, setShares] = useState<LibraryShare[]>([]);
  const sharedIds = useMemo(() => new Set(shares.map(s => s.fileId)), [shares]);
  const [shareFile, setShareFile] = useState<LibraryFile | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => { libraryShares().then(s => { if (alive) setShares(s); }).catch(() => {}); };
    load();
    window.addEventListener(SHARES_CHANGED, load);
    return () => { alive = false; window.removeEventListener(SHARES_CHANGED, load); };
  }, []);

  // files with measured sizes merged in (older files have no width/height from the server)
  const withDims = useMemo(() => files.map(f => { const d = dims[f._id]; return !f.width && d ? { ...f, width: d.w, height: d.h } : f; }), [files, dims]);

  const shownFiles = useMemo(() => {
    let list = withDims;
    if (view === 'favorites') list = list.filter(f => f.is_favorite);
    if (view === 'shared') list = list.filter(f => sharedIds.has(f._id));
    const q = search.trim().toLowerCase();
    if (q) list = list.filter(f => f.original_name.toLowerCase().includes(q));
    return applyFilters(list, filter);
  }, [withDims, view, search, filter, sharedIds]);

  const groups = useMemo(() => groupByMonth(shownFiles), [shownFiles]);
  const activeMonth = useMemo(() => {
    const g = groups.find(x => x.key === activeKey) || groups[0];
    if (!g) return '';
    // Scrolled: the date of the first row on screen (like the Photos app, "Nov 24, 2026"); at the top: the month
    if (scrolled && activeDate) return new Date(activeDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    return new Date(g.year, Number(g.key.slice(5)) - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  }, [groups, activeKey, scrolled, activeDate]);
  const monthKeys = useMemo(() => groups.map(g => g.key), [groups]);

  // Timeline marks: where each month starts, as a share (0..1) of the whole scroll
  const scrollMarks = useMemo(() => {
    const el = scrollEl;
    const gridTop = gridWrapRef.current?.offsetTop ?? 72;
    const max = el ? Math.max(1, el.scrollHeight - el.clientHeight) : Math.max(1, gridInfo.total);
    return gridInfo.months.map(m => ({
      key: m.key,
      year: m.year,
      label: new Date(m.year, Number(m.key.slice(5)) - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }),
      frac: Math.min(1, Math.max(0, (m.top + gridTop - 72) / max)),
    }));
  }, [gridInfo, scrollEl]);

  const scrollRaf = useRef(0);
  const onScroll = () => {
    if (scrollRaf.current) return;
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = 0;
      const el = scrollRef.current;
      if (!el) return;
      setScrolled(el.scrollTop > 56);
      setProgress(el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight));
      const y = el.scrollTop - (gridWrapRef.current?.offsetTop ?? 72) + 90;
      let k: string | null = gridInfo.months[0]?.key ?? null;
      for (const m of gridInfo.months) { if (m.top <= y) k = m.key; else break; }
      setActiveKey(k);
      let lo = 0, hi = gridInfo.rows.length - 1, d = gridInfo.rows[0]?.date || '';
      while (lo <= hi) { const mid = (lo + hi) >> 1; const r = gridInfo.rows[mid]!; if (r.top <= y) { d = r.date; lo = mid + 1; } else hi = mid - 1; }
      setActiveDate(d);
    });
  };
  const scrollToY = (target: number, smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    if (smooth) gsap.to(el, { scrollTop: Math.max(0, target), duration: 0.6, ease: 'power3.out', overwrite: true });
    else { gsap.killTweensOf(el); el.scrollTop = Math.max(0, target); }
  };
  const jumpMonth = (key: string) => {
    const m = gridInfo.months.find(x => x.key === key);
    if (!m) return;
    scrollToY(m.top + (gridWrapRef.current?.offsetTop ?? 72) - 72);
  };
  const seek = (frac: number) => {
    const el = scrollRef.current;
    if (!el) return;
    scrollToY(frac * (el.scrollHeight - el.clientHeight), false);
  };

  const deleteIsGenerated = !!deleteId && !!files.find(f => f._id === deleteId && isGenerated(f));

  // Viewer
  const openFile = openId ? shownFiles.find(f => f._id === openId) || withDims.find(f => f._id === openId) || null : null;
  // (an SVG is a picture too: it opens in the same viewer, with zoom, arrows and Info)
  const isPicture = (f: LibraryFile) => f.file_type === 'image' || kindOf(f) === 'svg';
  const viewerImages = shownFiles.filter(isPicture);
  const openIdx = openFile ? viewerImages.findIndex(f => f._id === openFile._id) : -1;
  const goRel = useCallback((d: number) => {
    if (openIdx < 0) return;
    const n = viewerImages[openIdx + d];
    if (n) setOpenId(n._id);
  }, [openIdx, viewerImages]);
  // (the preview modal shows every kind of file, so its arrows walk the whole list, not only the images)
  const openAllIdx = openFile ? shownFiles.findIndex(f => f._id === openFile._id) : -1;
  const goRelAll = useCallback((d: number) => {
    if (openAllIdx < 0) return;
    const n = shownFiles[openAllIdx + d];
    if (n) setOpenId(n._id);
  }, [openAllIdx, shownFiles]);
  useEffect(() => {
    if (!openFile || !isPicture(openFile)) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) setOpenId(null);
      else if (e.key === 'ArrowLeft') goRel(-1);
      else if (e.key === 'ArrowRight') goRel(1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [openFile, goRel]);
  useEffect(() => { setInfoOpen(false); }, [openId]);

  // ---- Multi-select ----
  // (grid order: newest month first, the same order the tiles are drawn in, for Shift+click ranges)
  const orderedIds = useMemo(() => groups.flatMap(g => g.files.map(f => f._id)), [groups]);
  const toggleSelect = useCallback((f: LibraryFile, e: React.MouseEvent | React.KeyboardEvent) => {
    const anchor = selAnchor.current;
    setSelected(prev => {
      const next = new Set(prev);
      if (e.shiftKey && anchor && anchor !== f._id) {
        const a = orderedIds.indexOf(anchor);
        const b = orderedIds.indexOf(f._id);
        if (a >= 0 && b >= 0) {
          for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(orderedIds[i]!);
          return next;
        }
      }
      if (next.has(f._id)) next.delete(f._id); else next.add(f._id);
      return next;
    });
    selAnchor.current = f._id;
  }, [orderedIds]);
  // files that leave the list (search, filters, deleted) leave the selection too
  useEffect(() => {
    setSelected(prev => {
      if (!prev.size) return prev;
      const shown = new Set(shownFiles.map(f => f._id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach(id => { if (shown.has(id)) next.add(id); else changed = true; });
      return changed ? next : prev;
    });
  }, [shownFiles]);
  const selectedFiles = useMemo(() => shownFiles.filter(f => selected.has(f._id)), [shownFiles, selected]);
  const selecting = selected.size > 0;
  const showGridView = view === 'gallery' || view === 'favorites' || view === 'shared';
  // Ctrl+A selects every file shown, Esc clears (not while typing, the viewer is open or a dialog is up)
  useEffect(() => {
    if (!showGridView || openId || batchConfirm || deleteId) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'Escape' && selecting) { e.preventDefault(); clearSelection(); }
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A') && orderedIds.length) {
        e.preventDefault();
        setSelected(new Set(orderedIds));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showGridView, openId, batchConfirm, deleteId, selecting, orderedIds, clearSelection]);

  // Delete the selection: the same server call as one file (AI-generated -> Recycle bin, uploaded -> gone for good),
  // 4 at a time, one toast. Uploaded files in the selection ask once first (the batch dialog).
  const requestBatchDelete = () => {
    if (!selectedFiles.length) return;
    // always ask first (owner, 2026-11-29: the selection was deleted with no card)
    setBatchConfirm(true);
  };
  const runBatchDelete = async () => {
    const list = selectedFiles;
    if (!list.length) return;
    const ids = new Set(list.map(f => f._id));
    setBatchBusy(true);
    setBatchConfirm(false);
    setFiles(l => l.filter(f => !ids.has(f._id)));
    clearSelection();
    let lastQuota = null as Quota | null;
    const failed = await runLimited(list, async (f) => {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/${f._id}`, { method: 'DELETE', credentials: 'include' });
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      if (data?.quota) lastQuota = data.quota;
      return true;
    });
    setBatchBusy(false);
    if (lastQuota) { const q = lastQuota; setQuota({ ...q, percentage: pctOf(q) }); }
    if (failed.length) setFiles(l => [...l, ...failed.filter(f => !l.some(x => x._id === f._id))]);
    const done = list.filter(f => !failed.includes(f));
    const trashed = done.filter(isGenerated);
    const n = done.length;
    if (failed.length) toast.error(`Deleted ${n} of ${list.length} files. ${failed.length} could not be deleted.`);
    else if (trashed.length === n) {
      toast.success(`Moved ${n} file${n === 1 ? '' : 's'} to the Recycle bin`, {
        description: 'They stay there for 30 days.',
        action: { label: 'Undo', onClick: async () => {
          const back = await runLimited(trashed, async (f) => (await fetchWithRescue(`${endpointPrefix}/api/ai/library/${f._id}/restore`, { method: 'POST', credentials: 'include' })).ok);
          if (back.length) toast.error(`${back.length} file${back.length === 1 ? '' : 's'} could not be restored.`);
          else toast.success('Restored to your Library');
          fetchLibrary();
        } },
      });
    } else {
      toast.success(`Deleted ${n} file${n === 1 ? '' : 's'}`, trashed.length ? { description: `${trashed.length} AI-generated file${trashed.length === 1 ? '' : 's'} went to the Recycle bin.` } : undefined);
    }
  };

  // Favorites for the selection: only the files that need the change are sent (so a toggle-only server still ends right)
  const batchFavorite = async (on: boolean) => {
    const list = selectedFiles.filter(f => !!f.is_favorite !== on);
    if (!list.length) { toast.success(on ? 'Already in Favorites' : 'Not in Favorites'); return; }
    const ids = new Set(list.map(f => f._id));
    const patch = (set: Set<string>, v: boolean) => setFiles(l => l.map(x => (set.has(x._id) ? { ...x, is_favorite: v } : x)));
    patch(ids, on);
    if (!on && view === 'favorites') clearSelection();
    const failed = await runLimited(list, async (f) => {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/library/${f._id}/favorite`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ is_favorite: on }),
      });
      return res.ok;
    });
    if (failed.length) patch(new Set(failed.map(f => f._id)), !on);
    const n = list.length - failed.length;
    if (failed.length) toast.error(`Updated ${n} of ${list.length} files. ${failed.length} could not be updated.`);
    else toast.success(on ? `Added ${n} file${n === 1 ? '' : 's'} to Favorites` : `Removed ${n} file${n === 1 ? '' : 's'} from Favorites`);
  };

  // Download the selection one by one (the same link download as the viewer's Download, a short pause between)
  const batchDownload = async () => {
    const list = selectedFiles;
    let ok = 0;
    for (const f of list) { if (await downloadLibraryFile(f, endpointPrefix, { quiet: true })) ok++; }
    if (ok === list.length) toast.success(DESKTOP_APP ? `Saved ${ok} file${ok === 1 ? '' : 's'} to Downloads` : `Downloaded ${ok} file${ok === 1 ? '' : 's'}`);
    else toast.error(`Downloaded ${ok} of ${list.length} files.`);
  };

  const requestDelete = (f: LibraryFile) => { setDeleteId(f._id); };

  // (owner, 2026-11-29: a PowerPoint or Excel file opens in OUR OWN viewer inside the Library, on the desktop app too,
  // like a PDF does. The computer's own app is still one click away: "Open in PowerPoint / Excel" in the viewer's bar.)

  const newAlbum = () => {
    changeView('albums');
    setTimeout(() => window.dispatchEvent(new Event('library:new-album')), 50);
  };

  if (view === 'trash') {
    return (
      <div className="cg-photos flex h-full bg-background text-foreground">
        <LibraryRail view="trash" onChange={changeView} quota={quota} formatBytes={formatBytes} />
        <div className="flex-1 min-w-0 h-full">
          <LibraryTrash endpointPrefix={endpointPrefix} formatBytes={formatBytes} onBack={() => navigate(`${baseAgentPath}/library`)} />
        </div>
      </div>
    );
  }

  const showGrid = view === 'gallery' || view === 'favorites' || view === 'shared';
  const fCount = activeFilterCount(filter);

  return (
    <div {...getRootProps()} className="cg-photos relative flex h-full bg-background text-foreground outline-none">
      <input {...getInputProps()} />
      {/* Import photos: only pictures and videos, from any drive (a phone or a camera card shows up as a drive) */}
      <input
        ref={importInputRef}
        type="file"
        multiple
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => { const list = Array.from(e.target.files || []); e.target.value = ''; onDrop(list, { fromFolder: true }); }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        // @ts-expect-error webkitdirectory is not in the React types
        webkitdirectory=""
        onChange={(e) => { const list = Array.from(e.target.files || []); e.target.value = ''; void onFilesForFolder(list, true); }}
      />
      {/* The files for a This PC folder: the normal file picker, so the files can be seen and picked (Ctrl+A for all) */}
      <input
        ref={folderFilesInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => { const list = Array.from(e.target.files || []); e.target.value = ''; void onFilesForFolder(list); }}
      />
      <LibraryRail view={view} onChange={changeView} quota={quota} formatBytes={formatBytes} />

      <div className="relative flex-1 min-w-0 h-full">
        {/* (no native scrollbar: the year scrubber on the right is the scroll indicator; the filter panel is docked,
            so the tiles reflow into the room left of it instead of being covered) */}
        <div
          ref={(el) => { scrollRef.current = el; setScrollEl(el); }}
          onScroll={onScroll}
          className={`h-full overflow-y-auto pl-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden transition-[padding] duration-300 ${filterOpen && showGrid ? 'pr-[384px]' : 'pr-[84px]'}`}
        >
          {/* Title row: big title on the left, search and the floating toolbar on the right (sticky, compact when scrolled).
              This PC (sources) draws its own title row and breadcrumb, so this one is hidden there. */}
          <div style={view === 'sources' ? { display: 'none' } : undefined} className="sticky top-0 z-30 flex h-[88px] items-center justify-between gap-3 pb-3 pt-4 pointer-events-none">
            {showGrid && selecting ? (
              <SelectionBar count={selected.size} onClear={clearSelection}>
                <SelectionButton icon={Trash2} label="Delete" onClick={requestBatchDelete} disabled={batchBusy} />
                {view === 'favorites' ? (
                  <SelectionButton icon={StarOff} label="Remove from favorites" onClick={() => batchFavorite(false)} />
                ) : (
                  <SelectionButton icon={Star} label="Add to favorites" onClick={() => batchFavorite(true)} />
                )}
                <AddToAlbumButton endpointPrefix={endpointPrefix} fileIds={selectedFiles.map(f => f._id)} />
                <SelectionButton icon={Download} label="Download" onClick={batchDownload} />
              </SelectionBar>
            ) : (<>
            <div className="pointer-events-none flex min-w-0 items-center gap-3">
              <h1 style={scrolled ? { display: 'none' } : undefined} className="cg-photos-title truncate text-foreground">
                {VIEW_TITLES[view]}
              </h1>
              {showGrid && activeMonth && (
                <motion.div layout transition={{ type: 'spring', stiffness: 500, damping: 40 }} className="pointer-events-auto">
                  <MonthPicker label={activeMonth} months={monthKeys} active={activeKey ?? monthKeys[0] ?? null} onPick={jumpMonth} floating={scrolled} />
                </motion.div>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2 [&>*]:shrink-0">
              {showGrid && (
                // (OneDrive-like: the box grows with a spring while it is being typed in, the glass turns, the clear
                // button pops in and out; owner, 2026-11-30)
                <motion.div
                  className="pointer-events-auto relative"
                  initial={false}
                  animate={{ width: searchFocused || search ? (scrolled ? 240 : 300) : (scrolled ? 160 : 220) }}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                >
                  <motion.span className="pointer-events-none absolute left-3 top-1/2 flex -translate-y-1/2 text-muted-foreground" animate={{ rotate: searchFocused ? -12 : 0, scale: searchFocused ? 1.1 : 1 }} transition={{ type: 'spring', stiffness: 500, damping: 26 }}>
                    <Search className="h-4 w-4" />
                  </motion.span>
                  <input
                    type="text"
                    placeholder="Search files..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setSearchFocused(false)}
                    className={`h-11 w-full rounded-full border border-transparent bg-secondary pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground transition-shadow focus:outline-none focus:ring-1 focus:ring-ring ${scrolled ? 'shadow-lg' : ''}`}
                  />
                  <AnimatePresence>
                    {search && (
                      <motion.button
                        key="clear"
                        type="button"
                        onClick={() => setSearch('')}
                        aria-label="Clear search"
                        initial={{ opacity: 0, scale: 0.5 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.5 }}
                        transition={{ type: 'spring', stiffness: 600, damping: 28 }}
                        className="absolute right-2 top-1/2 -mt-2 text-muted-foreground hover:text-foreground cursor-pointer"
                      ><X className="h-4 w-4" /></motion.button>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
              {/* (Filter and Layout belong to the grid: Albums and Sources keep only Create or upload) */}
              {showGrid ? (
                <FloatingToolbar
                  compact={scrolled}
                  showFilter
                  filterCount={fCount}
                  onFilter={() => setFilterOpen(o => !o)}
                  layout={layout}
                  onLayout={setLayout}
                  onUploadFiles={openFilePicker}
                  onUploadFolder={askFolderNameForFolder}
                  onNewAlbum={newAlbum}
                  onImport={openImportPicker}
                />
              ) : view === 'albums' ? null : (
                <CreateUploadMenu
                  compact={scrolled}
                  onUploadFiles={openFilePicker}
                  onUploadFolder={askFolderNameForFolder}
                  onNewAlbum={newAlbum}
                  onImport={openImportPicker}
                />
              )}
            </div>
            </>)}
          </div>


          {showGrid && (
            isLoading ? (
              <div className="flex flex-wrap gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => <Skeleton key={i} className="h-[220px] rounded" style={{ width: 160 + (i % 4) * 60 }} />)}
              </div>
            ) : shownFiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted"><FileIcon className="h-8 w-8 text-muted-foreground" /></div>
                <h3 className="[font-family:inherit] mb-2 text-lg font-medium">{view === 'favorites' ? 'No favorites yet' : view === 'shared' ? 'Nothing shared yet' : 'No files found'}</h3>
                <p className="max-w-sm text-sm text-muted-foreground">
                  {search || fCount
                    ? "We couldn't find any files matching your search or filters."
                    : view === 'favorites'
                      ? 'Star a file and it shows up here.'
                      : view === 'shared'
                      ? 'Open a file and press Share. The files you share show up here.'
                      : "You haven't uploaded any files yet. Drag and drop a file anywhere or use Create or upload to get started."}
                </p>
              </div>
            ) : (
              <div ref={gridWrapRef}>
              <GalleryGrid
                files={shownFiles}
                layout={layout}
                scrollEl={scrollEl}
                onLayoutInfo={setGridInfo}
                onOpen={f => setOpenId(f._id)}
                onMeasure={onMeasure}
                selectedIds={selected}
                onToggleSelect={toggleSelect}
                renderActions={f => (
                  <TileActions
                    file={f}
                    onInfo={() => { setOpenId(f._id); setInfoOpen(true); }}
                    onDelete={() => requestDelete(f)}
                    endpointPrefix={endpointPrefix}
                    onToggleFavorite={() => toggleFavorite(f)}
                  />
                )}
              />
              </div>
            )
          )}

          {view === 'albums' && (
            <AlbumsPage files={withDims} endpointPrefix={endpointPrefix} onOpenFile={f => setOpenId(f._id)} />
          )}
          {view === 'sources' && (
            <SourcesPage
              onAddFolder={askFolderName}
              folders={folders}
              openFolderId={openFolderId}
              onOpenFolder={setOpenFolderId}
              onAddFilesToFolder={addFilesToFolder}
              files={withDims}
              onOpenSource={s => { setFilter({ ...EMPTY_FILTER, sources: [s] }); changeView('gallery'); }}
              onOpenFile={f => setOpenId(f._id)}
            />
          )}
        </div>

        {showGrid && !isLoading && shownFiles.length > 0 && <YearScrubber marks={scrollMarks} progress={progress} onSeek={seek} />}
        <FilterPanel open={filterOpen} onClose={() => setFilterOpen(false)} value={filter} onChange={setFilter} />
        <UploadProgress state={upload} formatBytes={formatBytes} onClose={() => { window.clearTimeout(uploadHide.current); setUpload(null); }} />
      </div>

      {/* Share: the same Share box a page has; the file gets its own Classgrid link */}
      <LibraryShareBox file={shareFile} endpointPrefix={endpointPrefix} onClose={() => setShareFile(null)} />

      {/* "Add a folder": its name first, then the folder on the computer (opened from the button's click, so the
          picker is allowed to open) */}
      <FolderNameDialog
        open={folderNameOpen}
        onClose={() => setFolderNameOpen(false)}
        pick={folderPick}
        onSubmit={(name) => {
          pendingFolderName.current = name; pendingFolderId.current = null; setFolderNameOpen(false);
          (folderPick === 'folder' ? folderInputRef : folderFilesInputRef).current?.click();
        }}
      />

      {isDragActive && (
        <div className="pointer-events-none absolute inset-2 z-50 flex items-center justify-center rounded-2xl border-2 border-dashed border-foreground/40 bg-background/80 text-sm font-medium">
          Drop files to upload
        </div>
      )}

      <DangerConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => { if (!open) setDeleteId(null); }}
        title={deleteIsGenerated ? 'Move to Trash?' : 'Delete File'}
        description={deleteIsGenerated
          ? 'This AI-generated file goes to the Trash. You can restore it there for 30 days.'
          : 'Are you sure you want to permanently delete this file? This action cannot be undone.'}
        warningMessage={deleteIsGenerated
          ? 'After 30 days in the Trash it is deleted for good.'
          : 'This file will be permanently removed from your library and storage quota.'}
        actionLabel={deleteIsGenerated ? 'Move to Trash' : 'Delete'}
        isLoading={isDeleting}
        onConfirm={() => { if (deleteId) { if (openId === deleteId) setOpenId(null); handleDelete(deleteId); } }}
      />

      {/* Batch delete: asked once when the selection has files you uploaded (those are deleted for good) */}
      <DangerConfirmDialog
        open={batchConfirm}
        onOpenChange={(open) => { if (!open && !batchBusy) setBatchConfirm(false); }}
        title={`Delete ${selectedFiles.length} file${selectedFiles.length === 1 ? '' : 's'}?`}
        description={(() => {
          const up = selectedFiles.filter(f => !isGenerated(f)).length;
          const gen = selectedFiles.length - up;
          if (!up) return `${gen} AI-generated file${gen === 1 ? '' : 's'} will go to the Recycle bin. You can restore ${gen === 1 ? 'it' : 'them'} for 30 days.`;
          return `${up} file${up === 1 ? '' : 's'} you uploaded will be deleted for good.${gen ? ` ${gen} AI-generated file${gen === 1 ? '' : 's'} will go to the Recycle bin for 30 days.` : ''}`;
        })()}
        warningMessage={selectedFiles.some(f => !isGenerated(f)) ? "Files you uploaded are permanently removed from your library and storage quota. This can't be undone." : undefined}
        actionLabel="Delete"
        isLoading={batchBusy}
        onConfirm={runBatchDelete}
      />

      {/* File previews: other files in the modal (with the same top bar and arrows), images in the Photos-style viewer */}
      {openFile && !isPicture(openFile) && (
        <FilePreviewModal
          file={{ name: openFile.original_name, src: openFile.cdn_url, mimeType: openFile.mime_type, contentUrl: `${endpointPrefix}/api/ai/library/${openFile._id}/content`, onOpenNative: IS_DESKTOP ? () => { void pcFile(openFile, 'open', { quiet: true }); } : undefined }}
          onClose={() => setOpenId(null)}
          onDelete={() => { setDeleteId(openFile._id); setOpenId(null); }}
          topBar={
            <ViewerTopBar
              endpointPrefix={endpointPrefix}
              file={openFile}
              onClose={() => setOpenId(null)}
              onDelete={() => requestDelete(openFile)}
              onRename={(name) => saveDetails(openFile, { name })}
              onToggleFavorite={() => toggleFavorite(openFile)}
              onShare={() => setShareFile(openFile)}
              onInfo={() => setInfoOpen(o => !o)}
              onFullscreen={() => {
                if (document.fullscreenElement) document.exitFullscreen();
                else document.documentElement.requestFullscreen?.().catch(() => {});
              }}
            />
          }
          onPrev={openAllIdx > 0 ? () => goRelAll(-1) : undefined}
          onNext={openAllIdx >= 0 && openAllIdx < shownFiles.length - 1 ? () => goRelAll(1) : undefined}
        />
      )}

      {/* Videos, PDFs and other files: the same info panel, docked on the right above the preview */}
      {openFile && !isPicture(openFile) && infoOpen && createPortal(
        <InfoPanel file={openFile} formatBytes={formatBytes} onSave={(b) => saveDetails(openFile, b)} onClose={() => setInfoOpen(false)} className={`cg-photos fixed bottom-4 right-4 z-[10060] ${DESKTOP_APP ? 'top-[100px]' : 'top-[60px]'}`} />,
        document.body
      )}

      {createPortal(
        <AnimatePresence>
        {openFile && isPicture(openFile) && (
        <motion.div
          key="lib-viewer"
          ref={viewerRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className={`cg-photos fixed inset-x-0 bottom-0 z-[100] flex flex-col bg-[var(--photos-viewer)] text-foreground ${DESKTOP_APP ? 'top-10' : 'top-0'}`}
        >
          <ViewerTopBar
              endpointPrefix={endpointPrefix}
            file={openFile}
            onClose={() => setOpenId(null)}
            onDelete={() => requestDelete(openFile)}
            onRename={(name) => saveDetails(openFile, { name })}
            onToggleFavorite={() => toggleFavorite(openFile)}
              onShare={() => setShareFile(openFile)}
            onInfo={() => setInfoOpen(o => !o)}
            onFullscreen={() => {
              if (document.fullscreenElement) document.exitFullscreen();
              else viewerRef.current?.requestFullscreen?.().catch(() => {});
            }}
          />
          <div className="flex min-h-0 flex-1">
          <div
            className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden"
            onWheel={(e) => zoomTo(viewZoom + (e.deltaY > 0 ? -0.15 : 0.15))}
          >
            {/* (the zoom and the place it was dragged to are on this frame; the picture's own fade is inside it) */}
            <div
              className="flex h-full w-full items-center justify-center"
              style={{
                transform: `translate(${viewPan.x}px, ${viewPan.y}px) scale(${viewZoom})`,
                transition: viewDragging ? 'none' : 'transform 0.12s ease-out',
                cursor: viewZoom > 1 ? (viewDragging ? 'grabbing' : 'grab') : 'zoom-in',
              }}
              onPointerDown={startViewDrag}
              onDoubleClick={() => zoomTo(viewZoom > 1 ? 1 : 2)}
            >
            <AnimatePresence mode="wait" initial={false}>
              <motion.img
                key={openFile._id}
                src={openFile.cdn_url}
                alt={openFile.original_name}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="max-h-full max-w-full object-contain"
                draggable={false}
              />
            </AnimatePresence>
            </div>
            {openIdx > 0 && (
              <button type="button" aria-label="Previous" onClick={() => goRel(-1)} className="absolute left-10 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-popover/90 text-popover-foreground shadow-md backdrop-blur-md transition-colors hover:bg-accent cursor-pointer"><ChevronLeft className="h-6 w-6" /></button>
            )}
            {openIdx >= 0 && openIdx < viewerImages.length - 1 && (
              <button type="button" aria-label="Next" onClick={() => goRel(1)} className="absolute right-10 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-popover/90 text-popover-foreground shadow-md backdrop-blur-md transition-colors hover:bg-accent cursor-pointer"><ChevronRight className="h-6 w-6" /></button>
            )}
            <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border bg-popover/90 p-1 text-popover-foreground shadow-md backdrop-blur-md [&_button]:hover:bg-accent">
              {/* Zoom: smaller, the size now (a click puts it back to 100%), bigger */}
              <button type="button" onClick={() => zoomTo(viewZoom - 0.25)} disabled={viewZoom <= 0.5} title="Zoom out" aria-label="Zoom out" className="flex h-9 w-9 items-center justify-center rounded-lg disabled:opacity-40 cursor-pointer"><ZoomOut className="h-4 w-4" /></button>
              <button type="button" onClick={() => zoomTo(1)} title="Back to 100%" aria-label="Zoom: back to 100%" className="flex h-9 min-w-[3.25rem] items-center justify-center rounded-lg px-1 text-sm font-medium tabular-nums cursor-pointer">{Math.round(viewZoom * 100)}%</button>
              <button type="button" onClick={() => zoomTo(viewZoom + 0.25)} disabled={viewZoom >= 5} title="Zoom in" aria-label="Zoom in" className="flex h-9 w-9 items-center justify-center rounded-lg disabled:opacity-40 cursor-pointer"><ZoomIn className="h-4 w-4" /></button>
              <span aria-hidden className="mx-1 h-5 w-px bg-border" />
              <button type="button" onClick={() => handleAskAI(openFile.cdn_url, openFile.original_name)} className="flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-white/10 cursor-pointer"><MessageSquare className="h-4 w-4" />Ask Agent</button>
              <button type="button" onClick={() => downloadLibraryFile(openFile, endpointPrefix)} className="flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-white/10 cursor-pointer"><Download className="h-4 w-4" />Download</button>
            </div>
          </div>
          {/* Info docks on the right like Photos: the picture gets narrower instead of being covered */}
          {infoOpen && <InfoPanel file={openFile} formatBytes={formatBytes} onSave={(b) => saveDetails(openFile, b)} onClose={() => setInfoOpen(false)} className="my-4 mr-4" />}
          </div>
        </motion.div>
        )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}

