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
import { Search, File as FileIcon, X, MessageSquare, Download } from 'lucide-react';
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
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { EMPTY_FILTER } from './library/types';
import type { LibraryFile, LayoutMode, LibraryView, FilterState } from './library/types';
import LibraryRail from './library/LibraryRail';
import GalleryGrid, { groupByMonth } from './library/GalleryGrid';
import FloatingToolbar from './library/FloatingToolbar';
import YearScrubber from './library/YearScrubber';
import FilterPanel from './library/FilterPanel';
import { applyFilters, activeFilterCount } from './library/filters';
import TileActions from './library/TileActions';
import AlbumsPage from './library/AlbumsPage';
import SourcesPage from './library/SourcesPage';
import ViewerTopBar from './library/ViewerTopBar';
import LibraryTrash from './library/LibraryTrash';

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
const LAYOUT_KEY = 'library:layout';

const formatBytes = (bytes: number, decimals = 2) => {
  if (!+bytes) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

const VIEW_TITLES: Record<LibraryView, string> = { gallery: 'Gallery', albums: 'Albums', favorites: 'Favorites', sources: 'Sources', trash: 'Recycle bin' };

export function LibraryPage() {
  const [files, setFiles] = useState<LibraryFile[]>(() => readPageCache<{ files: LibraryFile[] }>(CACHE_KEY)?.files || []);
  // (max_bytes 0 = not known yet: nothing is shown until the server says the plan's room)
  const [quota, setQuota] = useState<Quota>({ used_bytes: 0, max_bytes: 0, percentage: 0 });
  const [viewState, setViewState] = useState<LibraryView>('gallery');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterState>(() => {
    // (?source=uploaded / generated: Settings > Storage opens the Library on one kind)
    const q = new URLSearchParams(window.location.search).get('source');
    return q === 'uploaded' || q === 'generated' ? { ...EMPTY_FILTER, sources: [q] } : EMPTY_FILTER;
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [layout, setLayoutState] = useState<LayoutMode>(() => {
    try { const v = localStorage.getItem(LAYOUT_KEY); if (v === 'river' || v === 'square' || v === 'roomy' || v === 'compact') return v; } catch { /* ignore */ }
    return 'river';
  });
  const [isLoading, setIsLoading] = useState(() => !readPageCache(CACHE_KEY));
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [dims, setDims] = useState<Record<string, { w: number; h: number }>>({});
  const [scrolled, setScrolled] = useState(false);
  const [activeYear, setActiveYear] = useState<number | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const pathParts = location.pathname.split('/');
  // (the desktop app has no Agent mode: there this page lives in Studio, /c/studio/...)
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

  const setLayout = (l: LayoutMode) => {
    setLayoutState(l);
    try { localStorage.setItem(LAYOUT_KEY, l); } catch { /* ignore */ }
  };

  const changeView = (v: LibraryView) => {
    setOpenId(null);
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

  useEffect(() => { fetchLibrary(); }, [fetchLibrary]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const handleLibraryUpdate = () => { fetchLibrary(); };
    socket.on('ai_library_updated', handleLibraryUpdate);
    return () => { socket.off('ai_library_updated', handleLibraryUpdate); };
  }, [fetchLibrary]);

  // Upload one or many files (the quota is checked against the running total)
  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;
    let used = quota.used_bytes;
    const list: File[] = [];
    for (const file of acceptedFiles) {
      if (!quota.unlimited && quota.max_bytes > 0 && used + file.size > quota.max_bytes) {
        toast.error('Storage quota exceeded. Please delete some files first.');
        break;
      }
      used += file.size;
      list.push(file);
    }
    if (!list.length) return;
    setIsUploading(true);
    setUploadProgress(10);
    let failed = false;
    for (let i = 0; i < list.length; i++) {
      const formData = new FormData();
      formData.append('file', list[i] as File);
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
          failed = true;
          const err = await res.json().catch(() => ({}));
          toast.error(err.error || 'Failed to upload file');
        }
      } catch (err) {
        failed = true;
        console.error('Upload error', err);
        toast.error('An error occurred during upload.');
      }
      setUploadProgress(Math.round(10 + ((i + 1) / list.length) * 90));
    }
    setTimeout(() => { setIsUploading(false); setUploadProgress(0); }, failed ? 0 : 500);
    fetchLibrary();
  }, [endpointPrefix, quota, fetchLibrary]);

  const { getRootProps, getInputProps, isDragActive, open: openFilePicker } = useDropzone({ onDrop, noClick: true, noKeyboard: true });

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

  const shareFile = async (f: LibraryFile) => {
    try { await navigator.clipboard.writeText(f.cdn_url); toast.success('Link copied'); }
    catch { toast.error('Could not copy the link.'); }
  };

  const onMeasure = useCallback((id: string, w: number, h: number) => {
    setDims(d => (d[id] ? d : { ...d, [id]: { w, h } }));
  }, []);

  // files with measured sizes merged in (older files have no width/height from the server)
  const withDims = useMemo(() => files.map(f => { const d = dims[f._id]; return !f.width && d ? { ...f, width: d.w, height: d.h } : f; }), [files, dims]);

  const shownFiles = useMemo(() => {
    let list = withDims;
    if (view === 'favorites') list = list.filter(f => f.is_favorite);
    const q = search.trim().toLowerCase();
    if (q) list = list.filter(f => f.original_name.toLowerCase().includes(q));
    return applyFilters(list, filter);
  }, [withDims, view, search, filter]);

  const groups = useMemo(() => groupByMonth(shownFiles), [shownFiles]);
  const activeMonth = useMemo(() => {
    const g = groups.find(x => x.key === activeKey) || groups[0];
    if (!g) return '';
    const d = new Date(g.year, Number(g.key.slice(5)) - 1, 1);
    // Scrolled: the full date of that month (like the Photos app); at the top: just the month
    return scrolled
      ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
      : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  }, [groups, activeKey, scrolled]);
  const years = useMemo(() => Array.from(new Set(groups.map(g => g.year))), [groups]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setScrolled(el.scrollTop > 56);
    const top = el.getBoundingClientRect().top + 80;
    let y: number | null = null;
    let k: string | null = null;
    el.querySelectorAll<HTMLElement>('section[data-year]').forEach(s => {
      if (s.getBoundingClientRect().top <= top) { y = Number(s.dataset.year); k = s.id.replace('lib-month-', ''); }
    });
    setActiveYear(y ?? years[0] ?? null);
    setActiveKey(k);
  };
  const jumpYear = (year: number) => {
    const g = groups.find(x => x.year === year);
    if (!g) return;
    document.getElementById(`lib-month-${g.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const deleteIsGenerated = !!deleteId && !!files.find(f => f._id === deleteId && isGenerated(f));

  // Viewer
  const openFile = openId ? shownFiles.find(f => f._id === openId) || withDims.find(f => f._id === openId) || null : null;
  const viewerImages = shownFiles.filter(f => f.file_type === 'image');
  const openIdx = openFile ? viewerImages.findIndex(f => f._id === openFile._id) : -1;
  const goRel = useCallback((d: number) => {
    if (openIdx < 0) return;
    const n = viewerImages[openIdx + d];
    if (n) setOpenId(n._id);
  }, [openIdx, viewerImages]);
  useEffect(() => {
    if (!openFile || openFile.file_type !== 'image') return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) setOpenId(null);
      else if (e.key === 'ArrowLeft') goRel(-1);
      else if (e.key === 'ArrowRight') goRel(1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [openFile, goRel]);
  useEffect(() => { setInfoOpen(false); }, [openId]);

  const requestDelete = (f: LibraryFile) => { setDeleteId(f._id); };

  const newAlbum = () => {
    changeView('albums');
    setTimeout(() => window.dispatchEvent(new Event('library:new-album')), 50);
  };

  if (view === 'trash') {
    return (
      <div className="flex h-full bg-background text-foreground">
        <LibraryRail view="trash" onChange={changeView} quota={quota} formatBytes={formatBytes} />
        <div className="flex-1 min-w-0 h-full">
          <LibraryTrash endpointPrefix={endpointPrefix} formatBytes={formatBytes} onBack={() => navigate(`${baseAgentPath}/library`)} />
        </div>
      </div>
    );
  }

  const showGrid = view === 'gallery' || view === 'favorites';
  const fCount = activeFilterCount(filter);

  return (
    <div {...getRootProps()} className="relative flex h-full bg-background text-foreground outline-none">
      <input {...getInputProps()} />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        // @ts-expect-error webkitdirectory is not in the React types
        webkitdirectory=""
        onChange={(e) => { const list = Array.from(e.target.files || []); e.target.value = ''; onDrop(list); }}
      />
      <LibraryRail view={view} onChange={changeView} quota={quota} formatBytes={formatBytes} />

      <div className="relative flex-1 min-w-0 h-full">
        <div ref={scrollRef} onScroll={onScroll} className="h-full overflow-y-auto pl-2 pr-[60px]">
          {/* Title row: big title on the left, search and the floating toolbar on the right (sticky, compact when scrolled) */}
          <div className="sticky top-0 z-30 flex h-[72px] items-center justify-between gap-3 pb-3 pt-3 pointer-events-none">
            <div className="pointer-events-none flex min-w-0 items-center gap-3">
              <h1 className={`truncate text-[40px] font-bold leading-[48px] tracking-tight transition-opacity ${scrolled ? 'hidden' : ''}`}>
                {VIEW_TITLES[view]}
              </h1>
              {showGrid && activeMonth && (
                <span className="pointer-events-auto flex h-[37px] shrink-0 items-center rounded-full bg-accent px-4 text-[17px] font-semibold leading-none">{activeMonth}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {showGrid && (
                <div className="pointer-events-auto relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search files..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className={`h-11 rounded-full border border-border/60 bg-background/95 pl-9 pr-8 text-sm backdrop-blur transition-[width] focus:outline-none focus:ring-1 focus:ring-ring ${scrolled ? 'w-[160px]' : 'w-[220px]'}`}
                  />
                  {search && (
                    <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
                  )}
                </div>
              )}
              <FloatingToolbar
                compact={scrolled}
                showFilter={showGrid}
                filterCount={fCount}
                onFilter={() => setFilterOpen(o => !o)}
                layout={layout}
                onLayout={setLayout}
                onUploadFiles={openFilePicker}
                onUploadFolder={() => folderInputRef.current?.click()}
                onNewAlbum={newAlbum}
              />
            </div>
          </div>

          {isUploading && (
            <div className="mb-4 flex items-center gap-3 rounded-xl border border-border/50 bg-accent/50 p-3">
              <Spinner className="size-5 text-muted-foreground" />
              <div className="flex-1">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-medium">Uploading...</span>
                  <span className="text-xs">{uploadProgress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-accent">
                  <div className="h-full bg-foreground transition-all duration-300" style={{ width: `${uploadProgress}%` }} />
                </div>
              </div>
            </div>
          )}

          {showGrid && (
            isLoading ? (
              <div className="flex flex-wrap gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => <Skeleton key={i} className="h-[220px] rounded" style={{ width: 160 + (i % 4) * 60 }} />)}
              </div>
            ) : shownFiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-accent"><FileIcon className="h-8 w-8 text-muted-foreground" /></div>
                <h3 className="mb-2 text-lg font-medium">{view === 'favorites' ? 'No favorites yet' : 'No files found'}</h3>
                <p className="max-w-sm text-sm text-muted-foreground">
                  {search || fCount
                    ? "We couldn't find any files matching your search or filters."
                    : view === 'favorites'
                      ? 'Star a file and it shows up here.'
                      : "You haven't uploaded any files yet. Drag and drop a file anywhere or use Create or upload to get started."}
                </p>
              </div>
            ) : (
              <GalleryGrid
                files={shownFiles}
                layout={layout}
                onOpen={f => setOpenId(f._id)}
                onMeasure={onMeasure}
                renderActions={f => (
                  <TileActions
                    file={f}
                    onInfo={() => { setOpenId(f._id); setInfoOpen(true); }}
                    onDelete={() => requestDelete(f)}
                    onShare={() => shareFile(f)}
                    onToggleFavorite={() => toggleFavorite(f)}
                  />
                )}
              />
            )
          )}

          {view === 'albums' && (
            <AlbumsPage files={withDims} endpointPrefix={endpointPrefix} onOpenFile={f => setOpenId(f._id)} />
          )}
          {view === 'sources' && (
            <SourcesPage
              files={withDims}
              onOpenSource={s => { setFilter({ ...EMPTY_FILTER, sources: [s] }); changeView('gallery'); }}
            />
          )}
        </div>

        {showGrid && !isLoading && shownFiles.length > 0 && <YearScrubber years={years} active={activeYear ?? years[0] ?? null} onJump={jumpYear} />}
        <FilterPanel open={filterOpen} onClose={() => setFilterOpen(false)} value={filter} onChange={setFilter} />
      </div>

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

      {/* File previews: other files in the modal, images in the Photos-style viewer */}
      {openFile && openFile.file_type !== 'image' && (
        <FilePreviewModal
          file={{ name: openFile.original_name, src: openFile.cdn_url, mimeType: openFile.mime_type }}
          onClose={() => setOpenId(null)}
          onDelete={() => { setDeleteId(openFile._id); setOpenId(null); }}
        />
      )}

      {openFile && openFile.file_type === 'image' && createPortal(
        <div ref={viewerRef} className="fixed inset-0 z-[100] flex flex-col bg-background text-foreground">
          <ViewerTopBar
            file={openFile}
            onClose={() => setOpenId(null)}
            onDelete={() => requestDelete(openFile)}
            onShare={() => shareFile(openFile)}
            onToggleFavorite={() => toggleFavorite(openFile)}
            onInfo={() => setInfoOpen(o => !o)}
            onFullscreen={() => {
              if (document.fullscreenElement) document.exitFullscreen();
              else viewerRef.current?.requestFullscreen?.().catch(() => {});
            }}
          />
          <div className="relative flex min-h-0 flex-1 items-center justify-center">
            <img src={openFile.cdn_url} alt={openFile.original_name} className="max-h-full max-w-full object-contain" draggable={false} />
            {openIdx > 0 && (
              <button type="button" aria-label="Previous" onClick={() => goRel(-1)} className="absolute left-4 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-background/80 shadow hover:bg-accent cursor-pointer"><ChevronLeft className="h-6 w-6" /></button>
            )}
            {openIdx >= 0 && openIdx < viewerImages.length - 1 && (
              <button type="button" aria-label="Next" onClick={() => goRel(1)} className="absolute right-4 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-background/80 shadow hover:bg-accent cursor-pointer"><ChevronRight className="h-6 w-6" /></button>
            )}
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border/60 bg-background/95 p-1 shadow">
              <button type="button" onClick={() => handleAskAI(openFile.cdn_url, openFile.original_name)} className="flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-accent cursor-pointer"><MessageSquare className="h-4 w-4" />Ask Agent</button>
              <button type="button" onClick={() => window.open(openFile.cdn_url, '_blank')} className="flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-accent cursor-pointer"><Download className="h-4 w-4" />Download</button>
            </div>
            {infoOpen && (
              <div className="absolute right-4 top-4 w-72 rounded-xl border border-border/60 bg-background p-4 shadow-lg">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-semibold">Info</span>
                  <button type="button" aria-label="Close info" onClick={() => setInfoOpen(false)} className="text-muted-foreground hover:text-foreground cursor-pointer"><X className="h-4 w-4" /></button>
                </div>
                <dl className="space-y-2 text-xs">
                  <div><dt className="text-muted-foreground">Name</dt><dd className="break-all">{openFile.original_name}</dd></div>
                  <div><dt className="text-muted-foreground">Date</dt><dd>{new Date(openFile.created_at).toLocaleString()}</dd></div>
                  <div><dt className="text-muted-foreground">Size</dt><dd>{formatBytes(openFile.size_bytes)}</dd></div>
                  {openFile.width && openFile.height ? <div><dt className="text-muted-foreground">Dimensions</dt><dd>{openFile.width} x {openFile.height}</dd></div> : null}
                  <div><dt className="text-muted-foreground">Source</dt><dd>{isGenerated(openFile) ? 'AI-generated' : 'Uploaded'}</dd></div>
                </dl>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

