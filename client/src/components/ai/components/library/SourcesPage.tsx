// Photos "This PC" page (frame g25): big title, two folder-shaped cards (tab on the top left, rounded body, cover image
// filling it, name + counts at the bottom left). Frame card 525x420 at 1918 wide = 350x280 here, gap 60 = 40.
import React, { useMemo } from 'react';
import { Upload, Sparkles } from 'lucide-react';
import type { LibraryFile } from './types';

interface Props {
  files: LibraryFile[];
  onOpenSource(s: 'uploaded' | 'generated'): void;
}

const CLIP_ID = 'cg-sources-folder-clip';

function counts(list: LibraryFile[]) {
  const n = (t: LibraryFile['file_type']) => list.filter((f) => f.file_type === t).length;
  const images = n('image');
  const videos = n('video');
  const others = list.length - images - videos;
  const parts: string[] = [];
  if (images) parts.push(`${images} photo${images === 1 ? '' : 's'}`);
  if (videos) parts.push(`${videos} video${videos === 1 ? '' : 's'}`);
  if (others) parts.push(`${others} file${others === 1 ? '' : 's'}`);
  return parts.length ? parts.join(' · ') : 'Empty';
}

function FolderCard({ title, icon, list, onClick }: { title: string; icon: React.ReactNode; list: LibraryFile[]; onClick: () => void }) {
  const cover = useMemo(() => {
    const img = [...list].filter((f) => f.file_type === 'image').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    return img ? (img.thumbnail_url || img.cdn_url) : null;
  }, [list]);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative block w-[350px] max-w-full aspect-[525/420] text-left cursor-pointer focus:outline-none"
      aria-label={`${title}, ${counts(list)}`}
    >
      <div
        className="absolute inset-0 overflow-hidden bg-accent transition-transform duration-200 group-hover:scale-[1.015] group-focus-visible:ring-2"
        style={{ clipPath: `url(#${CLIP_ID})` }}
      >
        {cover && <img src={cover} alt="" className="absolute inset-0 w-full h-full object-cover" draggable={false} />}
        {!cover && <div className="absolute inset-0 bg-gradient-to-br from-accent via-accent/60 to-background" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        {/* the small round badge on the body's top right (frame: 36px at 1918 = 24px) */}
        <div className="absolute top-[18%] right-[5%] mt-3 size-8 rounded-full bg-background/70 backdrop-blur-md flex items-center justify-center text-foreground">
          {icon}
        </div>
        <div className="absolute left-[5.5%] bottom-[7%] right-4 text-white">
          <p className="text-[19px] leading-tight font-semibold truncate">{title}</p>
          <p className="text-[13px] leading-tight mt-1 font-medium text-white/90 truncate">{counts(list)}</p>
        </div>
      </div>
    </button>
  );
}

export default function SourcesPage({ files, onOpenSource }: Props) {
  const live = useMemo(() => files.filter((f) => !f.deleted_at), [files]);
  const uploaded = useMemo(() => live.filter((f) => f.source === 'uploaded'), [live]);
  const generated = useMemo(() => live.filter((f) => f.source === 'generated'), [live]);

  return (
    <div className="w-full">
      <svg width="0" height="0" className="absolute" aria-hidden>
        <defs>
          <clipPath id={CLIP_ID} clipPathUnits="objectBoundingBox">
            <path d="M0,0.2 Q0,0 0.08,0 L0.36,0 C0.43,0 0.45,0.15 0.53,0.15 L0.92,0.15 Q1,0.15 1,0.27 L1,0.88 Q1,1 0.92,1 L0.08,1 Q0,1 0,0.88 Z" />
          </clipPath>
        </defs>
      </svg>
      <h1 className="text-[42px] leading-none font-bold tracking-tight text-foreground mb-5">Sources</h1>
      <div className="flex flex-wrap gap-10">
        <FolderCard title="Uploaded" icon={<Upload className="size-4" />} list={uploaded} onClick={() => onOpenSource('uploaded')} />
        <FolderCard title="AI-generated" icon={<Sparkles className="size-4" />} list={generated} onClick={() => onOpenSource('generated')} />
      </div>
    </div>
  );
}
