// "This PC": the Library's files by where they came from, laid out like the Photos app's This PC page. The top level
// shows two big folder-shaped cards (Uploaded, AI-generated) with the newest picture filling the folder, a blurred tab,
// a source badge and the name + counts in white over a dark fade. Clicking one shows its sub-folders by real file type
// (Photos, Videos, Documents, Audio, Other; only the ones that have files) as smaller folder cards; empty-looking ones
// (no picture) are a plain folder shape. Clicking a sub-folder shows its files in a square grid; clicking a file opens
// the viewer. Breadcrumb: "This PC > [badge] Uploaded" with "Show in Gallery" right next to it, as in Photos.
// Colours: only global.css neutral tokens (card/muted/secondary/border/foreground); white text only over pictures.
import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronRight, FilePlus, FileText, FileUp, Film, Folder, FolderPlus, Images, ImageIcon, Music, Sparkles,
  FileArchive, FileCode, FileSpreadsheet, Presentation, Type, Smartphone, PenTool, FileType2, File as FileGeneric,
} from 'lucide-react';
import { LibraryTileContent } from './GalleryGrid';
import type { LibraryFile, LibraryFolder } from './types';
import { SOURCES_TITLE } from './fileActions';
import { kindOf, KIND_NAME, KIND_ORDER, type Kind } from './fileKinds';

type Source = 'uploaded' | 'generated';
type Bucket = Kind;
type Icon = React.ComponentType<{ className?: string }>;

interface Props {
  files: LibraryFile[];
  onOpenSource: (s: Source) => void;
  onOpenFile: (f: LibraryFile) => void;
  /** This PC: Add a folder (its name is asked, then its files are uploaded into that folder) */
  onAddFolder?: () => void;
  /** The folders made with Add a folder, shown next to Uploaded and AI-generated */
  folders?: LibraryFolder[];
  /** The folder open now (null = none); set by the parent too, so a folder just added opens */
  openFolderId?: string | null;
  onOpenFolder?: (id: string | null) => void;
  /** Inside a folder: Add files (the file picker; the picked files go into this folder) */
  onAddFilesToFolder?: (id: string) => void;
}

// "This PC" in the desktop app, "Sources" on the website
const ROOT_TITLE = SOURCES_TITLE;

const SOURCES: Array<{ id: Source; name: string; icon: Icon }> = [
  { id: 'uploaded', name: 'Uploaded', icon: FileUp },
  { id: 'generated', name: 'AI-generated', icon: Sparkles },
];

// Every kind on its own folder (owner, 2026-11-30: PDF, PowerPoint, Excel, Word, SVG, ZIP, APK… all separate), in the
// order people look for them; a folder with no files is not shown.
const KIND_ICON: Record<Kind, Icon> = {
  image: ImageIcon, svg: PenTool, video: Film, audio: Music,
  pdf: FileText, word: FileText, excel: FileSpreadsheet, powerpoint: Presentation, text: Type,
  archive: FileArchive, app: Smartphone, design: PenTool, font: FileType2, code: FileCode, other: FileGeneric,
};
const BUCKETS: Array<{ id: Bucket; name: string; icon: Icon }> = KIND_ORDER.map((k) => ({ id: k, name: KIND_NAME[k], icon: KIND_ICON[k] }));

const bucketOf = (f: LibraryFile): Bucket => kindOf(f);

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

function countLine(list: LibraryFile[]) {
  const images = list.filter((f) => kindOf(f) === 'image').length;
  const videos = list.filter((f) => kindOf(f) === 'video').length;
  const others = list.length - images - videos;
  const parts: string[] = [];
  if (images) parts.push(plural(images, 'photo'));
  if (videos) parts.push(plural(videos, 'video'));
  if (others) parts.push(plural(others, 'file'));
  return parts.length ? parts.join(' · ') : 'Empty';
}

const newestFirst = (a: LibraryFile, b: LibraryFile) => String(b.created_at).localeCompare(String(a.created_at));

// The folder's cover: the newest photo or video (Photos shows one picture), else the newest picture-able file (PDF page,
// SVG, a PowerPoint's first slide, an Excel sheet).
function coverOf(list: LibraryFile[]) {
  const sorted = [...list].sort(newestFirst);
  const k = (f: LibraryFile) => kindOf(f);
  return sorted.find((f) => k(f) === 'image' || k(f) === 'video')
    || sorted.find((f) => k(f) === 'pdf' || k(f) === 'svg' || k(f) === 'powerpoint' || k(f) === 'excel')
    || null;
}

// Folder outline (0..1 box): a tab on the top left that slopes down into the body, every corner rounded. The cards
// all use the same width:height (≈1.26), so one shape fits both sizes.
const FOLDER_PATH =
  'M0,0.12 Q0,0 0.1,0 L0.36,0 C0.41,0 0.43,0.03 0.46,0.075 C0.49,0.125 0.52,0.147 0.57,0.147 L0.9,0.147 Q1,0.147 1,0.27 L1,0.88 Q1,1 0.9,1 L0.1,1 Q0,1 0,0.88 Z';
const CLIP_ID = 'cg-library-folder-clip';
const TAB_H = '14.7%';

function FolderDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <defs>
        <clipPath id={CLIP_ID} clipPathUnits="objectBoundingBox"><path d={FOLDER_PATH} /></clipPath>
      </defs>
    </svg>
  );
}

function FolderCard({
  name, list, icon: Ico, size, onClick,
}: {
  name: string;
  list: LibraryFile[];
  icon: Icon;
  size: 'lg' | 'sm';
  onClick: () => void;
}) {
  const cover = useMemo(() => coverOf(list), [list]);
  const lg = size === 'lg';
  const count = countLine(list);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${name}, ${count}`}
      className={`group/card relative shrink-0 cursor-pointer text-left transition-transform duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-2xl ${lg ? 'h-[230px] w-[290px]' : 'aspect-[1.26] w-full'}`}
    >
      <div className="absolute inset-0" style={{ clipPath: `url(#${CLIP_ID})` }}>
        {cover ? (
          <>
            {/* the picture fills the whole folder, tab included */}
            <div className="group absolute inset-0 overflow-hidden">
              <LibraryTileContent file={cover} />
            </div>
            {/* the tab: the same picture seen through dark frosted glass, like Photos */}
            <div className="absolute inset-x-0 top-0 bg-black/45 backdrop-blur-xl" style={{ height: TAB_H }} />
            <div className="pointer-events-none absolute inset-x-0 h-px bg-white/10" style={{ top: TAB_H }} />
            {/* dark fade so the white name reads on any picture */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
          </>
        ) : (
          <div className="absolute inset-0 bg-secondary">
            {/* a folder with nothing to draw still shows what it holds: its kind icon, big, in the middle */}
            <Ico className={`absolute left-1/2 text-muted-foreground/60 -translate-x-1/2 ${lg ? 'top-[34%] size-14' : 'top-[26%] size-12'}`} />
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-foreground/0 transition-colors group-hover/card:bg-foreground/[0.04]" />
      </div>
      {/* thin outline on the folder's edge */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
        <path d={FOLDER_PATH} fill="none" stroke="var(--border)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>

      {lg && (
        <span className="absolute right-4 flex size-8 items-center justify-center rounded-lg border border-border bg-popover/90 text-popover-foreground shadow-sm backdrop-blur" style={{ top: 'calc(14.7% + 14px)' }}>
          <Ico className="size-4" />
        </span>
      )}

      <div className={`absolute inset-x-0 bottom-0 ${lg ? 'px-5 pb-5' : 'px-4 pb-4'}`}>
        <div className={`truncate font-semibold ${lg ? 'text-[20px]' : 'text-[17px]'} ${cover ? 'text-white' : 'text-foreground'}`}>{name}</div>
        {(cover || lg) && (
          <div className={`mt-0.5 truncate tabular-nums ${lg ? 'text-[14px]' : 'text-[13px]'} ${cover ? 'text-white/85' : 'text-muted-foreground'}`}>{count}</div>
        )}
      </div>
    </button>
  );
}

function FileTile({ file, onOpen }: { file: LibraryFile; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={file.original_name}
      className="group relative aspect-square w-full cursor-pointer overflow-hidden rounded-[4px] bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <LibraryTileContent file={file} />
      <span className="pointer-events-none absolute inset-0 bg-foreground/0 transition-colors group-hover:bg-foreground/5" />
    </button>
  );
}

type Level = { source: null; bucket: null } | { source: Source; bucket: null } | { source: Source; bucket: Bucket };

export default function SourcesPage({ files, onOpenSource, onOpenFile, onAddFolder, folders = [], openFolderId = null, onOpenFolder, onAddFilesToFolder }: Props) {
  const [level, setLevel] = useState<Level>({ source: null, bucket: null });
  const [dir, setDir] = useState(1);

  const live = useMemo(() => files.filter((f) => !f.deleted_at), [files]);
  // A file added with Add a folder is in its folder, not under Uploaded (while that folder exists)
  const folderIds = useMemo(() => new Set(folders.map((f) => f._id)), [folders]);
  const inFolder = (f: LibraryFile) => !!f.folder_id && folderIds.has(String(f.folder_id));
  const bySource = useMemo(() => ({
    uploaded: live.filter((f) => f.source !== 'generated' && !inFolder(f)),
    generated: live.filter((f) => f.source === 'generated'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [live, folderIds]);
  const byFolder = useMemo(() => {
    const m = new Map<string, LibraryFile[]>();
    for (const f of live) if (inFolder(f)) { const k = String(f.folder_id); m.set(k, [...(m.get(k) || []), f]); }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, folderIds]);
  const openFolder = openFolderId ? folders.find((f) => f._id === openFolderId) || null : null;
  const folderFiles = useMemo(() => (openFolder ? [...(byFolder.get(openFolder._id) || [])].sort(newestFirst) : []), [openFolder, byFolder]);

  const go = (next: Level, depth: number) => {
    const cur = level.bucket ? 2 : level.source || openFolder ? 1 : 0;
    setDir(depth >= cur ? 1 : -1);
    onOpenFolder?.(null);
    setLevel(next);
  };
  const goFolder = (id: string) => {
    setDir(1);
    setLevel({ source: null, bucket: null });
    onOpenFolder?.(id);
  };

  const sourceMeta = level.source ? SOURCES.find((s) => s.id === level.source)! : null;
  const bucketMeta = level.bucket ? BUCKETS.find((b) => b.id === level.bucket)! : null;
  const sourceFiles = level.source ? bySource[level.source] : [];
  const buckets = useMemo(
    () => BUCKETS.map((b) => ({ ...b, list: sourceFiles.filter((f) => bucketOf(f) === b.id) })).filter((b) => b.list.length > 0),
    [sourceFiles],
  );
  const bucketFiles = useMemo(
    () => (level.bucket ? sourceFiles.filter((f) => bucketOf(f) === level.bucket).sort(newestFirst) : []),
    [sourceFiles, level.bucket],
  );

  const key = openFolder ? `folder/${openFolder._id}` : `${level.source ?? 'root'}/${level.bucket ?? ''}`;
  // (Photos: 40px bold titles, the breadcrumb's earlier parts grey)
  const title = 'cg-photos-title truncate';
  const crumbLink = `${title} shrink-0 cursor-pointer text-muted-foreground transition-colors hover:text-foreground`;
  const CurIco = bucketMeta?.icon ?? sourceMeta?.icon;

  return (
    <div className="w-full pb-10">
      <FolderDefs />
      {/* Title row: "This PC", or the breadcrumb with Show in Gallery right next to it (like Photos' Open in File Explorer) */}
      <div className="flex min-h-[72px] items-center gap-4 pb-4 pt-4">
        {openFolder ? (<>
          <nav aria-label="Breadcrumb" className="min-w-0">
            <h2 className="[font-family:inherit] flex min-w-0 items-center gap-2">
              <button type="button" onClick={() => go({ source: null, bucket: null }, 0)} className={crumbLink}>{ROOT_TITLE}</button>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-secondary-foreground">
                <Folder className="size-[18px]" />
              </span>
              <span aria-current="page" className={`${title} min-w-0 text-foreground`}>{openFolder.name}</span>
            </h2>
          </nav>
          {onAddFilesToFolder && (
            <button type="button" onClick={() => onAddFilesToFolder(openFolder._id)} className="ml-auto flex h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-sm transition-[filter,transform] hover:brightness-110 active:scale-[0.97] cursor-pointer whitespace-nowrap">
              <FilePlus className="size-5" />Add files
            </button>
          )}
        </>) : !level.source ? (
          <>
            <h2 className={`[font-family:inherit] ${title} min-w-0 flex-1 text-foreground`}>{ROOT_TITLE}</h2>
            {onAddFolder && (
              <button type="button" onClick={onAddFolder} className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-sm transition-[filter,transform] hover:brightness-110 active:scale-[0.97] cursor-pointer whitespace-nowrap">
                <FolderPlus className="size-5" />Add a folder
              </button>
            )}
          </>
        ) : (
          <>
            <nav aria-label="Breadcrumb" className="min-w-0">
              <h2 className="[font-family:inherit] flex min-w-0 items-center gap-2">
                <button type="button" onClick={() => go({ source: null, bucket: null }, 0)} className={crumbLink}>{ROOT_TITLE}</button>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
                {level.bucket && (
                  <>
                    <button type="button" onClick={() => go({ source: level.source as Source, bucket: null }, 1)} className={`${crumbLink} min-w-0 shrink`}>
                      {sourceMeta?.name}
                    </button>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
                  </>
                )}
                {CurIco && (
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-secondary-foreground">
                    <CurIco className="size-[18px]" />
                  </span>
                )}
                <span aria-current="page" className={`${title} min-w-0 text-foreground`}>{bucketMeta?.name ?? sourceMeta?.name}</span>
              </h2>
            </nav>
            <button
              type="button"
              onClick={() => onOpenSource(level.source as Source)}
              className="flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-border bg-secondary px-4 text-sm font-medium text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring whitespace-nowrap"
            >
              <Images className="size-4" />
              Show in Gallery
            </button>
          </>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false} custom={dir}>
        <motion.div
          key={key}
          custom={dir}
          initial={{ opacity: 0, x: dir * 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: dir * -20 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          {openFolder && (
            folderFiles.length ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1">
                {folderFiles.map((f) => <FileTile key={f._id} file={f} onOpen={() => onOpenFile(f)} />)}
              </div>
            ) : (
              <EmptyState text="The files you add to this folder show up here." />
            )
          )}

          {!openFolder && !level.source && (
            <div className="flex flex-wrap gap-8">
              {SOURCES.map((s) => (
                <FolderCard key={s.id} name={s.name} icon={s.icon} list={bySource[s.id]} size="lg" onClick={() => go({ source: s.id, bucket: null }, 1)} />
              ))}
              {/* (a folder just added pops in with a spring; the cards after it slide over to make room) */}
              <AnimatePresence initial={false}>
                {folders.map((f) => (
                  <motion.div
                    key={f._id}
                    layout
                    initial={{ opacity: 0, scale: 0.82, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                  >
                    <FolderCard name={f.name} icon={Folder} list={byFolder.get(f._id) || []} size="lg" onClick={() => goFolder(f._id)} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}

          {!openFolder && level.source && !level.bucket && (
            buckets.length ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(207px,1fr))] gap-x-8 gap-y-6">
                {buckets.map((b) => (
                  <FolderCard key={b.id} name={b.name} icon={b.icon} list={b.list} size="sm" onClick={() => go({ source: level.source as Source, bucket: b.id }, 2)} />
                ))}
              </div>
            ) : (
              <EmptyState text={level.source === 'generated' ? 'Files Classgrid AI makes for you show up here.' : 'Files you upload show up here.'} />
            )
          )}

          {!openFolder && level.bucket && (
            bucketFiles.length ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1">
                {bucketFiles.map((f) => <FileTile key={f._id} file={f} onOpen={() => onOpenFile(f)} />)}
              </div>
            ) : (
              <EmptyState text="This folder has no files now." />
            )
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-card px-5 py-12 text-center">
      <span className="flex size-10 items-center justify-center rounded-lg bg-muted"><Folder className="size-5 text-foreground" /></span>
      <h3 className="[font-family:inherit] mt-4 text-[15px] font-medium text-foreground">This folder is empty</h3>
      <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">{text}</p>
    </div>
  );
}
