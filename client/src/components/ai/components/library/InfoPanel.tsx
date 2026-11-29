// Viewer Info panel, a copy of the Photos app's: 320px wide, 16px corners, docked on the right with a 16px gap, opens
// with a GSAP slide-in from the right. Top to bottom: date title + close X, centred "Add description" field, "About
// this photo/video/…", the location row with a copy button on the right, file name + size · dimensions, uploaded and
// modified dates, Tags (removable pills + "Add tag +"), a divider, and one full-width button at the bottom.
// Description and tags are saved through onSave. Colours: global.css neutral tokens only.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { X, Plus, Upload, Sparkles, FileImage, Film, FileText, Music, File as FileIcon, History, ExternalLink, Copy, FolderOpen } from 'lucide-react';
import { IS_DESKTOP, pcFile, openInNewTab } from './fileActions';
import { toast } from 'sonner';
import type { LibraryFile } from './types';

interface Props {
  file: LibraryFile;
  formatBytes: (n: number) => string;
  onClose: () => void;
  onSave: (body: { description?: string; tags?: string[] }) => void;
  className?: string;
}

const typeIcon = (f: LibraryFile) =>
  f.file_type === 'image' ? FileImage : f.file_type === 'video' ? Film : f.file_type === 'audio' ? Music : f.file_type === 'pdf' || f.file_type === 'doc' || f.file_type === 'pptx' ? FileText : FileIcon;

const typeName: Record<LibraryFile['file_type'], string> = { image: 'photo', video: 'video', pdf: 'PDF', pptx: 'presentation', doc: 'document', audio: 'audio file', other: 'file' };

const titleDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const rowDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: '2-digit', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function InfoPanel({ file, formatBytes, onClose, onSave, className = '' }: Props) {
  const ref = useRef<HTMLElement>(null);
  const generated = file.source === 'generated';
  const TypeIco = typeIcon(file);
  const SrcIco = generated ? Sparkles : Upload;
  const dims = file.width && file.height ? ` · ${file.width}×${file.height}` : '';
  const tags = file.tags ?? [];

  const [desc, setDesc] = useState(file.description ?? '');
  const [adding, setAdding] = useState(false);
  const [tagText, setTagText] = useState('');
  useEffect(() => { setDesc(file.description ?? ''); setAdding(false); setTagText(''); }, [file._id, file.description]);

  // GSAP: slide in from the right and fade, like Photos
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tw = gsap.fromTo(el, { x: 40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.32, ease: 'power3.out' });
    return () => { tw.kill(); };
  }, []);

  const close = () => {
    const el = ref.current;
    if (!el) return onClose();
    gsap.to(el, { x: 40, opacity: 0, duration: 0.2, ease: 'power2.in', onComplete: onClose });
  };

  const copyLink = () => navigator.clipboard?.writeText(file.cdn_url).then(() => toast.success('Link copied')).catch(() => toast.error('Could not copy the link'));
  const saveDesc = () => { if (desc.trim() !== (file.description ?? '').trim()) onSave({ description: desc.trim() }); };
  const addTag = () => {
    const t = tagText.trim();
    setTagText('');
    setAdding(false);
    if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) onSave({ tags: [...tags, t] });
  };

  const sub = 'text-[14px] text-muted-foreground';
  const iconCls = 'mt-[3px] size-[18px] shrink-0 text-muted-foreground';
  const pill = 'flex h-[29px] items-center gap-2 rounded-full border border-border px-3 text-[14px] text-foreground';

  return (
    <aside
      ref={ref}
      onClick={(e) => e.stopPropagation()}
      className={`flex w-[320px] shrink-0 flex-col overflow-y-auto rounded-2xl border border-border bg-sidebar-accent text-sidebar-accent-foreground shadow-2xl ${className}`}
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-5">
        <h2 className="text-[18px] font-semibold leading-tight">{titleDate(file.created_at)}</h2>
        <button type="button" aria-label="Close info" title="Close" onClick={close} className="-mr-1 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-foreground/[0.08] cursor-pointer">
          <X className="size-[18px]" />
        </button>
      </div>

      <input
        value={desc}
        onChange={(e) => setDesc(e.target.value)}
        onBlur={saveDesc}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        placeholder="Add description"
        className="mx-4 mt-5 h-9 rounded-md bg-transparent px-2 text-center text-[14px] text-foreground placeholder:text-muted-foreground hover:bg-foreground/[0.05] focus:bg-foreground/[0.06] focus:text-left focus:outline-none"
      />

      <p className="mt-5 px-4 text-[13px] font-semibold text-muted-foreground">About this {typeName[file.file_type]}</p>

      <div className="mt-3 flex flex-col gap-4 px-4 text-[14px]">
        <div className="flex gap-3">
          <SrcIco className={iconCls} />
          <div className="min-w-0 flex-1">
            <p className="text-foreground">{generated ? 'Made by Classgrid AI' : 'In your Library'}</p>
            <p className={sub}>Library › {generated ? 'AI-generated' : 'Uploaded'}</p>
          </div>
          <button type="button" title="Copy link" aria-label="Copy link" onClick={copyLink} className="-mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-foreground/[0.08] cursor-pointer">
            <Copy className="size-[18px]" />
          </button>
        </div>
        <div className="flex gap-3">
          <TypeIco className={iconCls} />
          <div className="min-w-0">
            <p className="break-all text-foreground">{file.original_name}</p>
            <p className={sub}>{formatBytes(file.size_bytes)}{dims}</p>
          </div>
        </div>
        <div className="mt-2 flex gap-3">
          <History className={iconCls} />
          <div className="min-w-0">
            <p className="text-foreground">Uploaded {rowDate(file.created_at)}</p>
            <p className={sub}>Modified {rowDate(file.created_at)}</p>
          </div>
        </div>
      </div>

      <p className="mt-6 px-4 text-[13px] font-semibold text-muted-foreground">Tags</p>
      <div className="mt-2 flex flex-wrap gap-2 px-4">
        {tags.map((t) => (
          <span key={t} className={pill}>
            {t}
            <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onSave({ tags: tags.filter((x) => x !== t) })} className="text-muted-foreground hover:text-foreground cursor-pointer">
              <X className="size-3.5" />
            </button>
          </span>
        ))}
      </div>
      <div className="mt-2 px-4">
        {adding ? (
          <input
            autoFocus
            value={tagText}
            onChange={(e) => setTagText(e.target.value)}
            onBlur={addTag}
            onKeyDown={(e) => { if (e.key === 'Enter') addTag(); if (e.key === 'Escape') { setTagText(''); setAdding(false); } }}
            placeholder="Tag name"
            className={`${pill} w-40 bg-transparent placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring`}
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={`${pill} hover:bg-foreground/[0.06] cursor-pointer`}>
            Add tag <Plus className="size-4" />
          </button>
        )}
      </div>

      <div className="mx-2 mt-4 border-t border-border" />
      <div className="flex-1" />

      <div className="px-4 pb-4 pt-4">
        <button
          type="button"
          onClick={() => { if (IS_DESKTOP) void pcFile(file, 'show'); else openInNewTab(file); }}
          className="flex h-8 w-full items-center justify-center gap-2 rounded-md bg-foreground/[0.07] text-[14px] text-foreground hover:bg-foreground/[0.11] transition-colors cursor-pointer"
        >
          {IS_DESKTOP ? <><FolderOpen className="size-4" />Open in File Explorer</> : <><ExternalLink className="size-4" />Open in a new tab</>}
        </button>
      </div>
    </aside>
  );
}
