// A Library file shared with the Library's Share button (a page of kind "file", owner, 2026-11-30: "the share button
// takes the uploaded image, PDF, Excel... and it becomes sharable, opening in the same share card"). Opened at the
// page's own link (chat.classgrid.in/p/<id>) or beside the chat in Studio: the same top bar, Share box, pin, rename,
// copy, report and delete a page has (SharePageView.tsx gives them), with the file shown in our own viewers (the
// Library's): pictures, videos, sound, PDF, PowerPoint, Excel/CSV and text, and a card with Download for the rest.
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { ArrowUp, ChevronDown, Copy, Download, File as FileIcon, Flag, Home, Maximize2, MessageCircle, Pencil, Pin, RefreshCw, Share, Trash2 } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/marketing_ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { DocReader } from "@/features/live-docs/liveDocsApi";
import { ReadersRow } from "@/features/live-docs/DocPeople";
import type { ShareTab } from "@/features/live-docs/ShareDialog";
import { barButton, barIcon, menuCard, menuDanger, menuIcon, menuItem, menuNote, menuSep } from "@/features/live-docs/docLook";
import { CustomVideoPlayer } from "@/features/shared/components/CustomVideoPlayer";
import type { PageDoc, PageFile } from "./pagesApi";
import { pageFileUrl } from "./pagesApi";

const EditorPdfPreview = React.lazy(() => import("@/components/ai/components/EditorPdfPreview"));
const PptxPreview = React.lazy(() => import("@/components/ai/components/pptx/PptxPreview"));
const SheetPreview = React.lazy(() => import("@/components/ai/components/pptx/SheetPreview"));

const ago = (d: string) => { try { return formatDistanceToNow(new Date(d), { addSuffix: true }); } catch { return ""; } };
const ON_WEBSITE = import.meta.env.VITE_DESKTOP !== "1";

type Shown = "image" | "video" | "audio" | "pdf" | "pptx" | "sheet" | "text" | "other";

const extOf = (name: string) => (name.match(/\.([A-Za-z0-9]{1,8})$/)?.[1] || "").toLowerCase();

/** Which of our viewers shows the file: by its type, then by its name's ending */
export function shownAs(f: Pick<PageFile, "mime" | "fileType" | "name">): Shown {
  const m = (f.mime || "").toLowerCase();
  const ext = extOf(f.name || "");
  if (m.startsWith("image/") || f.fileType === "image" || ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp"].includes(ext)) return "image";
  if (m.startsWith("video/") || f.fileType === "video") return "video";
  if (m.startsWith("audio/") || f.fileType === "audio") return "audio";
  if (m === "application/pdf" || ext === "pdf") return "pdf";
  if (m.includes("presentationml") || ext === "pptx") return "pptx";
  if (m.includes("spreadsheetml") || m === "application/vnd.ms-excel" || m.includes("opendocument.spreadsheet") || m === "text/csv" || ["xlsx", "xls", "xlsm", "ods", "csv"].includes(ext)) return "sheet";
  if (m.startsWith("text/") || ["application/json", "application/xml"].includes(m) || ["txt", "md", "json", "xml", "yaml", "yml", "log"].includes(ext)) return "text";
  return "other";
}

const KIND_WORD: Record<Shown, string> = { image: "Picture", video: "Video", audio: "Audio", pdf: "PDF", pptx: "PowerPoint", sheet: "Spreadsheet", text: "Text", other: "File" };

export function fileSize(bytes: number) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Saves the shared file under its own name (through our server, so it is a real download of any size) */
export function downloadSharedFile(page: Pick<PageDoc, "id">) {
  const a = document.createElement("a");
  a.href = `${pageFileUrl(page.id)}?download=1`;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** The file itself, in our own viewer (used by the share page) */
export function SharedFileBody({ page }: { page: PageDoc }) {
  const f = page.file as PageFile;
  const shown = shownAs(f);
  const contentUrl = pageFileUrl(page.id);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (shown !== "text") return;
    let alive = true;
    fetch(contentUrl, { credentials: "include" })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => { if (alive) setText(t.length > 2_000_000 ? `${t.slice(0, 2_000_000)}\n\n… (the rest of this file is not shown here)` : t); })
      .catch(() => { if (alive) setText(""); });
    return () => { alive = false; };
  }, [shown, contentUrl]);

  const loading = <div className="flex h-full items-center justify-center text-[13px] text-muted-foreground">Opening…</div>;
  switch (shown) {
    case "image":
      return (
        <div className="flex h-full w-full items-center justify-center p-4 sm:p-8">
          <img src={f.url} alt={f.name} draggable={false} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" />
        </div>
      );
    case "video":
      return <div className="flex h-full w-full items-center justify-center p-4 sm:p-8"><div className="w-full max-w-5xl"><CustomVideoPlayer url={f.url} title={f.name} /></div></div>;
    case "audio":
      return <div className="flex h-full w-full items-center justify-center p-6"><audio controls src={f.url} className="h-12 w-full max-w-xl" /></div>;
    case "pdf":
      return <React.Suspense fallback={loading}><EditorPdfPreview src={f.url} contentUrl={contentUrl} className="h-full w-full" /></React.Suspense>;
    case "pptx":
      return <React.Suspense fallback={loading}><div className="flex h-full w-full items-center justify-center p-2 sm:p-4"><PptxPreview src={f.url} contentUrl={contentUrl} /></div></React.Suspense>;
    case "sheet":
      return <React.Suspense fallback={loading}><div className="relative h-full w-full overflow-hidden bg-background"><SheetPreview src={f.url} contentUrl={contentUrl} /></div></React.Suspense>;
    case "text":
      return text === null ? loading : (
        <div className="h-full w-full overflow-auto p-4 sm:p-8">
          <pre className="mx-auto max-w-4xl whitespace-pre-wrap rounded-xl border border-border bg-card p-5 font-mono text-[13px] leading-6 text-foreground [overflow-wrap:anywhere]">{text || "This file can't be shown here. Download it instead."}</pre>
        </div>
      );
    default:
      return (
        <div className="flex h-full w-full items-center justify-center p-6">
          <div className="flex w-full max-w-sm flex-col items-center rounded-2xl border border-border bg-card px-6 py-10 text-center shadow-sm">
            <span className="flex size-16 items-center justify-center rounded-2xl bg-muted"><FileIcon className="size-8 text-foreground" /></span>
            <p className="mt-5 text-[15px] font-medium text-foreground [overflow-wrap:anywhere]">{f.name}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{[extOf(f.name).toUpperCase(), fileSize(f.size)].filter(Boolean).join(" · ")}</p>
            <button type="button" onClick={() => downloadSharedFile(page)} className="mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground transition-[filter] hover:brightness-110 cursor-pointer">
              <Download className="size-4" />Download
            </button>
          </div>
        </div>
      );
  }
}

/** The box under a shared file's comments, to write a new one (a file has no words to pick, like a page has) */
export function FileCommentBox({ onSend }: { onSend: (text: string) => void }) {
  const [text, setText] = useState("");
  const send = () => { const t = text.trim(); if (!t) return; onSend(t); setText(""); };
  return (
    <div className="shrink-0 border-t border-border/50 p-2">
      <div className="flex items-end gap-1.5 rounded-xl border border-border bg-background px-2.5 py-1.5 focus-within:border-foreground/30">
        <textarea
          value={text}
          rows={1}
          maxLength={5000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder="Add a comment"
          aria-label="Add a comment"
          data-no-ring
          className="max-h-32 min-h-[28px] min-w-0 flex-1 resize-none bg-transparent py-1 text-[13px] leading-5 text-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground"
        />
        <button type="button" onClick={send} disabled={!text.trim()} title="Send" aria-label="Send comment" className="mb-0.5 flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-opacity disabled:cursor-default disabled:opacity-30">
          <ArrowUp className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function FileArtifactView({
  page, readers, inStudio, onShare, onPin, onRename, onDuplicate, onRefresh, onReport, onDelete, onOpenAlone, children,
  commentsOn, onToggleComments, commentsPanel,
}: {
  /** Comments: shown or not, the button that turns them on, and the panel */
  commentsOn: boolean;
  onToggleComments: () => void;
  commentsPanel?: React.ReactNode;
  page: PageDoc;
  readers: DocReader[];
  inStudio: boolean;
  onShare: (tab: ShareTab) => void;
  onPin: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onRefresh: () => void;
  onReport: () => void;
  onDelete: () => void;
  /** In Studio (website): opens the file's page on its own */
  onOpenAlone: () => void;
  /** The message bar and the boxes (Share, rename, delete, report) */
  children?: React.ReactNode;
}) {
  const f = page.file as PageFile;
  const shown = shownAs(f);
  const waiting = page.can.share ? (page.requests || []).length : 0;
  const openComments = (page.comments || []).filter((c) => !c.resolved).length;
  const facts = [KIND_WORD[shown], fileSize(f.size), page.isOwner ? "" : `Shared by ${page.ownerName || "someone"}`].filter(Boolean).join(" · ");

  return (
    <div className={cn("relative flex flex-col overflow-hidden bg-background text-foreground", inStudio ? "h-full min-h-0" : "h-dvh")}>
      <header className="z-30 shrink-0 border-b border-border/50 bg-background">
        <div className={cn("flex min-h-12 flex-wrap items-center gap-x-1 gap-y-0.5 py-2", inStudio ? "px-2" : "px-2 sm:px-3")}>
          {!inStudio && (
            <Link to="/agent" className={barIcon} title="Home" aria-label="Home"><Home className="h-4 w-4" /></Link>
          )}
          <div className="min-w-0 flex-[1_1_12rem]">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" title="File menu" className="flex max-w-full cursor-pointer flex-col items-start rounded-md px-2 py-1 text-left text-foreground transition-colors hover:bg-black/5 dark:hover:bg-white/10">
                  <span className="flex max-w-full items-start gap-1">
                    <span className="min-w-0 text-[14px] font-medium leading-5 [overflow-wrap:anywhere]">{page.title}</span>
                    <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  </span>
                  <span className="text-[12px] leading-4 text-muted-foreground">{facts}</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={6} className={`w-[230px] ${menuCard}`}>
                <div className={menuNote}>
                  {!page.isOwner && <div>By {page.ownerName || "someone"}</div>}
                  <div>Updated {ago(page.updatedAt)}</div>
                  <div>{page.views} {page.views === 1 ? "view" : "views"}</div>
                </div>
                <DropdownMenuItem className={menuItem} onClick={() => onShare("share")}><Share className={menuIcon} strokeWidth={2} /> Share</DropdownMenuItem>
                {page.canDownload !== false && <DropdownMenuItem className={menuItem} onClick={() => downloadSharedFile(page)}><Download className={menuIcon} strokeWidth={2} /> Download</DropdownMenuItem>}
                <DropdownMenuSeparator className={menuSep} />
                <DropdownMenuItem className={menuItem} onClick={onPin}><Pin className={menuIcon} strokeWidth={2} /> {page.pinned ? "Unpin" : "Pin"}</DropdownMenuItem>
                {page.can.edit && <DropdownMenuItem className={menuItem} onClick={onRename}><Pencil className={menuIcon} strokeWidth={2} /> Rename</DropdownMenuItem>}
                <DropdownMenuItem className={menuItem} onClick={onDuplicate}><Copy className={menuIcon} strokeWidth={2} /> Duplicate</DropdownMenuItem>
                <DropdownMenuItem className={menuItem} onClick={onRefresh}><RefreshCw className={menuIcon} strokeWidth={2} /> Refresh</DropdownMenuItem>
                {(!page.isOwner || page.can.manage) && <DropdownMenuSeparator className={menuSep} />}
                {!page.isOwner && <DropdownMenuItem className={menuItem} onClick={onReport}><Flag className={menuIcon} strokeWidth={2} /> Report file</DropdownMenuItem>}
                {page.can.manage && <DropdownMenuItem className={menuDanger} onClick={onDelete}><Trash2 className="w-4 h-4" strokeWidth={2} /> Stop sharing and delete link</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1 text-muted-foreground">
            <div className="mr-1"><ReadersRow readers={readers} max={inStudio ? 3 : 4} /></div>
            <button
              type="button"
              onClick={onToggleComments}
              aria-pressed={commentsOn}
              title={commentsOn ? "Hide comments" : "Show comments"}
              aria-label={commentsOn ? "Hide comments" : "Show comments"}
              className={cn(barIcon, "relative", commentsOn && "bg-sky-500/15 text-sky-600 hover:bg-sky-500/20 hover:text-sky-600 dark:text-sky-400 dark:hover:bg-sky-500/20 dark:hover:text-sky-400")}
            >
              <MessageCircle className="h-4 w-4" fill={commentsOn ? "currentColor" : "none"} />
              {openComments > 0 && !commentsOn && <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-semibold text-background">{openComments}</span>}
            </button>
            {page.canDownload !== false && (
              <button type="button" onClick={() => downloadSharedFile(page)} className={barButton} title="Download" aria-label="Download">
                <Download className="h-4 w-4" /><span className={cn("hidden", !inStudio && "sm:inline")}>Download</span>
              </button>
            )}
            <button type="button" onClick={() => onShare("share")} className={cn(barButton, "relative")} aria-label="Share" title="Share">
              <Share className="h-4 w-4" /><span className={cn("hidden", !inStudio && "sm:inline")}>Share</span>
              {waiting > 0 && <span title={`${waiting} access ${waiting === 1 ? "request" : "requests"}`} className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-background bg-sky-500" />}
            </button>
            {inStudio && ON_WEBSITE && (
              <button type="button" onClick={onOpenAlone} className={barIcon} title="Open the file on its own" aria-label="Open the file on its own"><Maximize2 className="h-4 w-4" /></button>
            )}
          </div>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {/* The file, on a quiet surface so a picture or a page stands out */}
        <main className="relative min-h-0 min-w-0 flex-1 bg-muted/40">
          <SharedFileBody page={page} />
        </main>
        {commentsOn && commentsPanel}
      </div>
      {children}
    </div>
  );
}
