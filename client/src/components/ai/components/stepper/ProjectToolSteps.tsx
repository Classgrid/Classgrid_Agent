/*
 * ─────────────────────────────────────────────────────────
 * 🚨 ERP SHUT DOWN 🚨
 * The Classgrid ERP is shut down and will never work or be worked on again.
 * The org admin dashboard and every dashboard other than chat.classgrid.in and the
 * super admin dashboard are banned, and so is all ERP backend code.
 * Any issue or bug in the ERP or the org admin dashboard is banned too: do not look
 * for it, report it or fix it.
 * Do not build, fix, test or talk about ERP features. Only chat.classgrid.in and the
 * super admin dashboard are live.
 * ─────────────────────────────────────────────────────────
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Folder, Github } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { themeIcons } from 'seti-icons';
import { Spinner } from '@/components/marketing_ui/spinner';
import { CombinedReasoningBlock } from './CombinedReasoningBlock';
import { cn } from '@/lib/utils';
import { ShimmerText } from './ShimmerText';
import { openHelper, useHelperSnapshot } from '../helperSnapshot';
import { Dot, helperTitle, helperTook, tokensText } from '../helperRow';

// Steps of the Project Mode file tools, shown like a code editor's agent: "Edited calculator.ts +26 -0",
// and reading/searching grouped as "Exploring 2 files, 1 search".

export const PROJECT_EXPLORE_TOOLS = new Set(['view_project_file', 'search_project', 'find_project_files', 'list_project_files', 'search_project_by_meaning', 'bulk_read_project', 'read_local_file']);
export const PROJECT_EDIT_TOOLS = new Set(['write_project_file', 'edit_project_file', 'write_project_file_from_spec']);

type Step = { id: string; tool: string; status?: string; args?: any; result?: string; helpers?: HelperLive[] };

const baseName = (p = '') => String(p).replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() || p || 'project';
const lineCount = (s = '') => (String(s) === '' ? 0 : String(s).split('\n').length);
const isError = (s?: Step) => !!s?.result && /^(error|no project is open)/i.test(String(s.result).trim());

// The plan file (a .md in the plan/ folder) the AI last wrote or changed in these steps, as a project path
// ("plan/demo-plan.md"), or the full path when it wrote it with a full path on this computer; null when none.
// The plan card's "View Plan" opens it.
const PLAN_FILE = /(^|[\\/])plan[\\/][^\\/]+\.(md|markdown)$/i;
// A markdown file's path as the AI's file tools give it, as a project path (a full Windows path stays as it is);
// null when it isn't a markdown file
export function markdownFilePath(raw: unknown): string | null {
  const given = String(raw ?? '').trim();
  const p = /^[A-Za-z]:[\\/]/.test(given)
    ? given
    : given.replace(/^\/data\/project\//, '').replace(/^\/data\//, '').replace(/^\/home\/workspace\/projects\/[^/]+\//, '').replace(/^\.\//, '').replace(/^\/+/, '');
  return p && /\.(md|markdown)$/i.test(p) ? p : null;
}
export function planFileOf(steps?: { type?: string; tool?: string; status?: string; args?: any; result?: string }[]): string | null {
  let found: string | null = null;
  for (const s of steps || []) {
    if (!s || !PROJECT_EDIT_TOOLS.has(String(s.tool)) || s.status === 'loading' || s.status === 'error' || isError(s as Step)) continue;
    const p = markdownFilePath(s.args?.path);
    if (p && PLAN_FILE.test(p)) found = p;
  }
  return found;
}

// File icons: the Seti set with VS Code's own Seti colours (the same icons as Studio's Files tab), for every file type
const setiIcon = themeIcons({
  blue: '#519aba', grey: '#4d5a5e', 'grey-light': '#6d8086', green: '#8dc149', orange: '#e37933',
  pink: '#f55385', purple: '#a074c4', red: '#cc3e44', white: '#d4d7d6', yellow: '#cbcb41', ignore: '#41535b',
});

// A project file dragged from Studio's Files tab into the chat box (its path)
export const FILE_DRAG_TYPE = "application/x-classgrid-file";

export function FileBadge({ path }: { path: string }) {
  const { svg, color } = setiIcon(baseName(path));
  return <span aria-hidden className="size-3.5 shrink-0 inline-flex items-center justify-center [&_svg]:size-4 [&_svg]:fill-current" style={{ color }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function Row({ children, onClick, open }: { children: React.ReactNode; onClick?: () => void; open?: boolean }) {
  return (
    <div className="relative z-10 flex items-center gap-3 p-1 pr-3 -ml-1">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full py-1">
        <div className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-[#4a4a4a]" />
      </div>
      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        className={cn('flex min-w-0 items-center gap-1.5 text-[14px] text-slate-500 dark:text-[#8a8a8a] text-left', onClick && 'hover:text-foreground')}
      >
        {children}
        {onClick && (open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />)}
      </button>
    </div>
  );
}

const Name = ({ children }: { children: React.ReactNode }) => <span className="font-medium text-foreground/90 truncate">{children}</span>;

// Ask Project Mode to open a file in the code editor (at lines, or at a piece of text)
export const OPEN_PROJECT_FILE_EVENT = "classgrid:open-project-file";
const openInEditor = (detail: { path: string; startLine?: number; endLine?: number; find?: string; folder?: boolean }) =>
  window.dispatchEvent(new CustomEvent(OPEN_PROJECT_FILE_EVENT, { detail }));

function FileLink({ path, startLine, endLine, find }: { path: string; startLine?: number; endLine?: number; find?: string }) {
  return (
    <span
      role="link"
      tabIndex={0}
      title="Open in the editor"
      onClick={(e) => { e.stopPropagation(); openInEditor({ path, startLine, endLine, find }); }}
      onKeyDown={(e) => { if (e.key === "Enter") openInEditor({ path, startLine, endLine, find }); }}
      className="font-medium text-foreground/90 truncate cursor-pointer hover:underline"
    >
      {baseName(path)}
    </span>
  );
}

// Desktop app and Classgrid Code: a tool's error text is for the AI (it reads it and tries another way), not shown
// to the user in red; the step still says what didn't work (owner, 2026-11-05). The website keeps showing it
const SHOW_TOOL_ERRORS = import.meta.env.VITE_DESKTOP !== "1";
const ErrorLine = ({ step }: { step: Step }) => (SHOW_TOOL_ERRORS && isError(step) ? <div className="ml-10 -mt-1 mb-1 text-xs text-red-600 dark:text-red-500">{String(step.result).replace(/^error:\s*/i, "")}</div> : null);

// The lines of the change card: an added line is a solid green band, a removed one a solid red band, the code in its
// normal colour and only the "+" or "-" in the colour (owner, 2026-12-22: "show + code green not grey", with two
// pictures of the look he wants, added and removed: "see as it is same"). The green is written as its own values:
// global.css turns the green-* classes grey, which is how the added lines came out grey
const ADDED_LINE = "bg-[#def6e7] text-foreground dark:bg-[#2a3f33]";
const ADDED_MARK = "text-[#16a34a] dark:text-[#9fd6b2]";
const REMOVED_LINE = "bg-[#fde5e5] text-foreground dark:bg-[#3f2a2a]";
const REMOVED_MARK = "text-[#dc2626] dark:text-[#e58a8a]";

export function ProjectEditStep({ step }: { step: Step }) {
  // (what the person chose by pressing the row; null = not pressed yet)
  const [picked, setPicked] = useState<boolean | null>(null);
  const path = step.args?.path || '';
  const loading = step.status === 'loading';
  // A model can send edits as a JSON string (or a single edit) instead of a list
  let rawEdits = step.tool === 'edit_project_file' ? step.args?.edits : [];
  if (typeof rawEdits === 'string') { try { rawEdits = JSON.parse(rawEdits); } catch { rawEdits = []; } }
  const edits: { old_text?: string; new_text?: string }[] = Array.isArray(rawEdits) ? rawEdits : rawEdits && typeof rawEdits === 'object' ? [rawEdits] : [];
  // The real change comes back from the tool ("+208 -0"); until then (or for old chats) it is estimated from the request
  const real = String(step.result || '').match(/\+(\d+) -(\d+)\)\./);
  const added = real ? Number(real[1]) : step.tool === 'write_project_file' ? lineCount(step.args?.content) : edits.reduce((n, e) => n + lineCount(e.new_text), 0);
  const removed = real ? Number(real[2]) : edits.reduce((n, e) => n + lineCount(e.old_text), 0);
  const failed = isError(step);
  const rewrote = /^Replaced /.test(String(step.result || '')) || step.args?.overwrite === true;
  // Desktop app: a document (.md) the agent just wrote or changed opens beside the chat, like a side panel
  const wasLoading = useRef(loading);
  useEffect(() => {
    if (wasLoading.current && !loading && !failed && /\.(md|markdown)$/i.test(String(path)) && import.meta.env.VITE_DESKTOP === "1" && !openedSteps.has(step.id)) {
      openedSteps.add(step.id);
      openInEditor({ path: String(path) });
    }
    wasLoading.current = loading;
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps
  // Written by the file writer: the code isn't in the step, so there is nothing to open here (the file name opens it)
  const fromSpec = step.tool === 'write_project_file_from_spec';
  // The code is open from the start (owner, 2026-12-22: "keep that code block open by default", he had to open each
  // one by hand); pressing the row closes and opens it. A failed edit changed nothing and stays closed
  const open = picked ?? (!fromSpec && !failed);

  return (
    <div className="flex flex-col">
      <Row onClick={loading || (fromSpec && !failed) ? undefined : () => setPicked(!open)} open={open}>
        {/* (a whole existing file written again, overwrite: true, is an edit: "Replaced …" in its answer) */}
        <ShimmerText active={loading} className="shrink-0">{loading ? (fromSpec ? 'Writing' : 'Editing') : failed ? 'Could not edit' : (step.tool === 'write_project_file' || fromSpec) && !rewrote ? 'Created' : 'Edited'}</ShimmerText>
        <FileBadge path={path} />
        <FileLink path={path} find={edits[0]?.new_text?.split("\n").find((l) => l.trim()) || undefined} />
        {!failed && <span className="shrink-0 text-xs text-[#16a34a] dark:text-[#22c55e]">+{added}</span>}
        {!failed && <span className="shrink-0 text-xs text-red-600 dark:text-red-500">-{removed}</span>}
        {loading && <Spinner className="size-3.5 shrink-0" />}
      </Row>
      <ErrorLine step={step} />
      {!failed && /Editor problems in this file now/.test(String(step.result || '')) && (
        <div className="ml-10 -mt-1 mb-1 text-xs text-amber-600 dark:text-amber-500 whitespace-pre-line">
          {String(step.result).split('Editor problems in this file now')[1]?.replace(/^\s*\((\d+)\):/, '$1 problem(s) in the editor:')}
        </div>
      )}
      {open && (
        <div className="ml-10 mr-2 mb-2 rounded-lg border border-border overflow-hidden text-[12px] font-mono">
          <div className="px-3 py-1.5 border-b border-border text-muted-foreground font-sans text-xs truncate">{path}</div>
          <div className="max-h-[320px] overflow-auto">
            {failed && SHOW_TOOL_ERRORS && <div className="px-3 py-2 text-red-600 dark:text-red-500 font-sans">{step.result}</div>}
            {step.tool === 'write_project_file'
              ? String(step.args?.content || '').split('\n').slice(0, 200).map((l, i) => (
                  <div key={i} className={`px-3 whitespace-pre ${ADDED_LINE}`}><span className={ADDED_MARK}>+ </span>{l}</div>
                ))
              : edits.map((e, i) => (
                  <div key={i} className={cn(i > 0 && 'border-t border-border')}>
                    {String(e.old_text || '').split('\n').map((l, j) => <div key={`o${j}`} className={`px-3 whitespace-pre ${REMOVED_LINE}`}><span className={REMOVED_MARK}>- </span>{l}</div>)}
                    {String(e.new_text || '').split('\n').map((l, j) => <div key={`n${j}`} className={`px-3 whitespace-pre ${ADDED_LINE}`}><span className={ADDED_MARK}>+ </span>{l}</div>)}
                  </div>
                ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ExploreItem({ step }: { step: Step }) {
  if (step.tool === 'read_local_file') return <LocalFileItem step={step} />;
  return <ProjectExploreItem step={step} />;
}

// A file or folder on this computer the AI looked at (desktop app): "Analyzed 🎞 clip.mp4", opened beside the chat
function LocalFileItem({ step }: { step: Step }) {
  const loading = step.status === 'loading';
  const result = String(step.result || '');
  const file = String(step.args?.path || '').trim().replace(/^["']+|["']+$/g, '');
  const failed = !loading && (isError(step) || /isn't open on the user's computer|older version/.test(result));
  const isFolder = / is a folder with /.test(result);
  const range = result.match(/lines (\d+)-(\d+) of \d+/);
  const wasLoading = useRef(loading);
  useEffect(() => {
    if (wasLoading.current && !loading && !failed && !isFolder && file && !openedSteps.has(step.id)) {
      openedSteps.add(step.id);
      openLocalFile(file);
    }
    wasLoading.current = loading;
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex min-w-0 items-center gap-1.5 py-1 text-[14px] text-slate-500 dark:text-[#8a8a8a]" title={file}>
      <ShimmerText active={loading} className="shrink-0">{loading ? 'Analyzing' : failed ? 'Could not open' : 'Analyzed'}</ShimmerText>
      {isFolder ? <Folder className="size-3.5 shrink-0" /> : <FileBadge path={file} />}
      <button type="button" disabled={isFolder || failed} onClick={() => openLocalFile(file, true)} className="min-w-0 truncate font-medium text-foreground/90 enabled:hover:underline">{baseName(file)}</button>
      {range && <span className="shrink-0 text-xs opacity-70">#L{range[1]}-{range[2]}</span>}
    </div>
  );
}

function ProjectExploreItem({ step }: { step: Step }) {
  const [open, setOpen] = useState(false);
  const loading = step.status === 'loading';
  const result = String(step.result || '');

  if (step.tool === 'bulk_read_project') {
    const paths: string[] = (Array.isArray(step.args?.paths) ? step.args.paths : step.args?.paths ? [step.args.paths] : []).map(String);
    // "Files read: a.ts:1-120; b.ts:1-80" (newer servers): each file with the lines read, for the list below
    const read = result.match(/^File reader \([^)]*\) read \d+ files?:\nFiles read: ([^\n]*)\n/)?.[1];
    const ranges = (read ? read.split('; ') : []).map((e) => e.match(/^(.+):(\d+)-(\d+)$/)).filter((m): m is RegExpMatchArray => !!m).map((m) => ({ file: m[1] || '', start: Number(m[2]), end: Number(m[3]) }));
    const answer = isError(step) ? '' : result.replace(/^File reader \([^)]*\) read \d+ files?:\n(Files read: [^\n]*\n)?/, '');
    return (
      <div className="flex flex-col">
        <div className="flex items-center gap-1.5 py-1 text-[14px] text-slate-500 dark:text-[#8a8a8a]">
          <button type="button" disabled={!paths.length} onClick={() => setOpen(!open)} className="flex min-w-0 items-center gap-1.5 hover:text-foreground disabled:hover:text-inherit">
            <ShimmerText active={loading} className="shrink-0">{loading ? 'Reading' : isError(step) ? 'Could not read' : 'Read'}</ShimmerText>
            <Name>{paths.length === 1 ? baseName(paths[0]) : `${paths.length} files`}</Name>
            <span className="shrink-0 rounded-full bg-secondary px-2 text-xs">file reader</span>
            {paths.length > 0 && (open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />)}
          </button>
        </div>
        {open && (
          <div className="mb-1 ml-1 max-h-[260px] overflow-auto rounded-md border border-border text-[12.5px] text-foreground/80">
            {/* each file it reads, like the Analyzed steps: its name and the lines read (click to open it there) */}
            {paths.map((p) => {
              const at = ranges.find((r) => r.file === p || r.file.endsWith(`/${p}`) || p.endsWith(`/${r.file}`));
              return (
                <div key={p} className="flex items-center gap-1.5 px-2 py-0.5 text-[14px] text-slate-500 dark:text-[#8a8a8a]">
                  <ShimmerText active={loading} className="shrink-0">{loading ? 'Analyzing' : 'Analyzed'}</ShimmerText>
                  <FileBadge path={p} />
                  <FileLink path={p} />
                  {at && <button type="button" onClick={() => openInEditor({ path: p, startLine: at.start, endLine: at.end })} className="shrink-0 text-xs text-muted-foreground hover:text-foreground">#L{at.start}-{at.end}</button>}
                </div>
              );
            })}
            {answer && <div className="border-t border-border px-3 py-2 whitespace-pre-wrap">{answer}</div>}
          </div>
        )}
      </div>
    );
  }

  if (step.tool === 'search_project_by_meaning') {
    const places = [...result.matchAll(/^\d+\. (.+?):(\d+)-(\d+) \(match ([\d.]+)\)/gm)].map((m) => ({ file: m[1] || '', start: Number(m[2]), end: Number(m[3]) }));
    return (
      <div className="flex flex-col">
        <div className="flex items-center gap-1.5 py-1 text-[14px] text-slate-500 dark:text-[#8a8a8a]">
          <button type="button" disabled={!places.length} onClick={() => setOpen(!open)} className="flex min-w-0 items-center gap-1.5 hover:text-foreground disabled:hover:text-inherit">
            <ShimmerText active={loading} className="shrink-0">{loading ? 'Searching by meaning' : 'Searched by meaning'}</ShimmerText>
            <Name>{step.args?.query}</Name>
            {!loading && <span className="shrink-0 rounded-full bg-secondary px-2 text-xs">{places.length} place{places.length === 1 ? '' : 's'}</span>}
          </button>
        </div>
        {open && (
          <div className="mb-1 ml-1 max-h-[220px] overflow-auto rounded-md border border-border font-mono text-[12px]">
            {places.map((p, i) => (
              <div key={i} onClick={() => openInEditor({ path: p.file, startLine: p.start, endLine: p.end })} className="cursor-pointer truncate px-2 py-0.5 hover:bg-secondary">
                {p.file}:{p.start}-{p.end}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // find_project_files: "Found Settings 29 files"; each file opens in the editor
  if (step.tool === 'find_project_files') {
    const total = result.match(/^Found (\d+)\+? files?/);
    const found = !total || isError(step) ? [] : result.trim().split('\n').slice(1).filter(Boolean);
    return (
      <div className="flex flex-col">
        <div className="flex items-center gap-1.5 py-1 text-[14px] text-slate-500 dark:text-[#8a8a8a]">
          <button type="button" disabled={!found.length} onClick={() => setOpen(!open)} className="flex min-w-0 items-center gap-1.5 hover:text-foreground disabled:hover:text-inherit">
            <span className="shrink-0">{loading ? 'Finding' : 'Found'}</span>
            <Name>{step.args?.pattern}</Name>
            {!loading && <span className="shrink-0 rounded-full bg-secondary px-2 text-xs">{total ? `${total[1]} file${total[1] === '1' ? '' : 's'}` : '0 files'}</span>}
          </button>
        </div>
        {open && (
          <div className="mb-1 ml-1 max-h-[220px] overflow-auto rounded-md border border-border font-mono text-[12px]">
            {found.slice(0, 100).map((f, i) => (
              <div key={i} onClick={() => openInEditor({ path: f })} className="px-2 py-0.5 truncate cursor-pointer hover:bg-secondary">{f}</div>
            ))}
          </div>
        )}
        <ErrorLine step={step} />
      </div>
    );
  }

  if (step.tool === 'search_project') {
    // The first line is the real total ("Found in 487 files (912 matching lines)…", "Found in 4+ files", or with
    // files_only "Found in 120 files."); the rest are the shown lines
    const total = result.match(/^Found in (\d+)\+? files?/);
    const matches = !result || /^no matches/i.test(result.trim()) || isError(step) ? [] : result.trim().split('\n').filter((l) => !/^Found in \d+ file/.test(l));
    return (
      <div className="flex flex-col">
        <div className="flex items-center gap-1.5 py-1 text-[14px] text-slate-500 dark:text-[#8a8a8a]">
          <button type="button" disabled={!matches.length} onClick={() => setOpen(!open)} className="flex min-w-0 items-center gap-1.5 hover:text-foreground disabled:hover:text-inherit">
            <span className="shrink-0">{loading ? 'Searching' : 'Searched'}</span>
            <Name>{step.args?.query}</Name>
            {!loading && <span className="shrink-0 rounded-full bg-secondary px-2 text-xs">{total ? `${total[1]} file${total[1] === '1' ? '' : 's'}` : `${matches.length} result${matches.length === 1 ? '' : 's'}`}</span>}
          </button>
        </div>
        {open && (
          <div className="mb-1 ml-1 max-h-[220px] overflow-auto rounded-md border border-border font-mono text-[12px]">
            {matches.slice(0, 100).map((m, i) => {
              const hit = m.match(/^(.+?):(\d+):/);
              return (
                <div
                  key={i}
                  onClick={hit ? () => openInEditor({ path: hit[1] || "", startLine: Number(hit[2]), endLine: Number(hit[2]) }) : undefined}
                  className={cn("px-2 py-0.5 truncate", hit && "cursor-pointer hover:bg-secondary")}
                >
                  {m}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (step.tool === 'list_project_files') {
    const entries = isError(step) ? [] : result.split('\n').slice(1).filter((l) => l && l !== '(empty)');
    const dir = step.args?.path || 'project';
    return (
      <div className="flex flex-col">
        <button type="button" disabled={!entries.length} onClick={() => setOpen(!open)} className="flex min-w-0 items-center gap-1.5 py-1 text-[14px] text-slate-500 dark:text-[#8a8a8a] hover:text-foreground">
          <span className="shrink-0">{loading ? 'Analyzing' : 'Analyzed'}</span>
          <Folder className="size-3.5 shrink-0" />
          <Name>{baseName(dir)}</Name>
          {entries.length > 0 && (open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />)}
        </button>
        {open && (
          <div className="mb-1 ml-5 max-h-[220px] overflow-auto text-[13px]">
            {entries.slice(0, 200).map((e, i) => (
              <div key={i} className="flex items-center gap-1.5 py-0.5 text-slate-500 dark:text-[#8a8a8a]">
                {e.endsWith('/') ? <Folder className="size-3.5 shrink-0" /> : <FileBadge path={e} />}
                {e.endsWith("/") ? <span className="truncate">{e}</span> : <span onClick={() => openInEditor({ path: (step.args?.path ? String(step.args.path).replace(/\/+$/, "") + "/" : "") + e })} className="truncate cursor-pointer hover:underline">{e}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // view_project_file: "Analyzed calculator.ts #L1-26"
  const range = result.match(/\(lines (\d+)-(\d+) of \d+\)/);
  return (
    <div className="flex items-center gap-1.5 py-1 text-[14px] text-slate-500 dark:text-[#8a8a8a]">
      <span className="shrink-0">{loading ? 'Analyzing' : isError(step) ? 'Could not open' : 'Analyzed'}</span>
      <FileBadge path={step.args?.path} />
      <FileLink path={step.args?.path} startLine={range ? Number(range[1]) : undefined} endLine={range ? Number(range[2]) : undefined} />
      {range && <span className="shrink-0 text-xs opacity-70">#L{range[1]}-{range[2]}</span>}
    </div>
  );
}

export function ProjectExploreGroup({ steps }: { steps: Step[] }) {
  const loading = steps.some((s) => s.status === 'loading');
  const [open, setOpen] = useState<boolean | null>(null);
  // Open while the AI explores. Between two steps nothing is loading for a moment; closing right then made the
  // list flash shut and open again, so it only closes after a short quiet time.
  const [busy, setBusy] = useState(loading);
  useEffect(() => {
    if (loading) { setBusy(true); return; }
    const t = setTimeout(() => setBusy(false), 1500);
    return () => clearTimeout(t);
  }, [loading]);
  const isOpen = open ?? busy;
  const files = steps.reduce((n, s) => n + (s.tool === 'view_project_file' || s.tool === 'read_local_file' ? 1 : s.tool === 'bulk_read_project' ? (Array.isArray(s.args?.paths) ? s.args.paths.length : 1) : 0), 0);
  const searches = steps.filter((s) => s.tool === 'search_project' || s.tool === 'find_project_files' || s.tool === 'search_project_by_meaning').length;
  const folders = steps.filter((s) => s.tool === 'list_project_files').length;
  const parts = [
    files && `${files} file${files > 1 ? 's' : ''}`,
    searches && `${searches} search${searches > 1 ? 'es' : ''}`,
    folders && `${folders} folder${folders > 1 ? 's' : ''}`,
  ].filter(Boolean).join(', ');

  return (
    <div className="flex flex-col">
      <Row onClick={() => setOpen(!isOpen)} open={isOpen}>
        <ShimmerText active={busy} className="shrink-0">{busy ? 'Exploring' : 'Explored'}</ShimmerText>
        <Name>{parts}</Name>
        {busy && <Spinner className="size-3.5 shrink-0" />}
      </Row>
      {isOpen && <div className="ml-10 flex flex-col">{steps.map((s) => <ExploreItem key={s.id} step={s} />)}</div>}
    </div>
  );
}

// "Sending 3 helpers" with each helper's task; when done, each helper's answer opens under its task
type HelperResult = { task: string; answer: string; failed: boolean };
function parseHelpers(result?: string): HelperResult[] {
  return (String(result || '').split('\n\nFILES CHANGED IN PROJECT:')[0] ?? '')
    .split(/\n\n(?=Helper \d+ \()/)
    .map((part) => {
      const m = part.match(/^Helper \d+ \(([\s\S]*?)\)( failed: ([\s\S]*)|:\n([\s\S]*))$/);
      if (!m) return null;
      return { task: m[1], answer: (m[3] ?? m[4] ?? '').trim(), failed: !!m[2]?.startsWith(' failed') };
    })
    .filter(Boolean) as HelperResult[];
}

// What one helper is doing right now (sent live while the helpers work)
// Each read/search is shown the same way as the main Agent's own steps
export type HelperLive = { state: string; actions: { id: string; tool: string; args: any; result?: string; status: string }[]; text: string };

// A box with its own scroll and a height limit, so live helper work doesn't push the page around.
// It keeps showing the newest lines, unless the user scrolled up to read.
function FollowBox({ children, className, follow }: { children: React.ReactNode; className?: string; follow: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [follow]);
  return (
    <div
      ref={ref}
      onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24; }}
      className={cn('overflow-y-auto overscroll-contain pr-1', className)}
    >
      {children}
    </div>
  );
}

function HelperItem({ task, answer, failed, loading, live }: { task: string; answer?: string; failed?: boolean; loading?: boolean; live?: HelperLive }) {
  // Helpers seen working in this session start open, so their live work is visible
  const [openState, setOpen] = useState<boolean | null>(null);
  const open = openState ?? !!live;
  const running = loading && live?.state !== 'done' && live?.state !== 'failed';
  const report = answer || live?.text || '';
  const canOpen = !!report || !!live?.actions.length;
  const isFailed = failed || live?.state === 'failed';
  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={() => canOpen && setOpen(!open)}
        disabled={!canOpen}
        className={cn('flex min-w-0 items-start gap-1.5 py-1 text-[13px] text-left text-slate-500 dark:text-[#8a8a8a]', canOpen && 'hover:text-foreground')}
      >
        {running ? <Spinner className="size-3 shrink-0" /> : <span className={cn('size-1.5 shrink-0 rounded-full', isFailed ? 'bg-red-500' : 'bg-emerald-500')} />}
        <span className="min-w-0 break-words">{task}</span>
        {canOpen && (open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />)}
      </button>
      {open && (
        <div className="ml-3 mb-2 flex flex-col gap-1.5 border-l border-border pl-3">
          {!!live?.actions.length && (
            <>
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Work</div>
              <FollowBox className="max-h-[240px]" follow={`${live.actions.length}:${live.actions[live.actions.length - 1]?.result?.length || 0}:${live.state}`}>
                {live.actions.map((a, i) => a.tool === '__thought'
                  ? <CombinedReasoningBlock key={a.id} sentences={String(a.result || '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean)} isStreaming={!!running && i === live.actions.length - 1 && !live.text} />
                  : <ExploreItem key={a.id} step={a} />)}
                {running && live.state === 'running' && !live.text && !live.actions.some((a) => a.status === 'loading') && live.actions[live.actions.length - 1]?.tool !== '__thought' && (
                  // Same glowing "Thinking" as the main answer
                  <p className="py-1 w-fit bg-[linear-gradient(110deg,#404040,35%,#fff,50%,#404040,75%,#404040)] bg-[length:200%_100%] bg-clip-text text-[13px] font-medium text-transparent" style={{ animation: "shimmer 2.5s linear infinite" }}>
                    Thinking
                    <style>{`@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`}</style>
                  </p>
                )}
              </FollowBox>
            </>
          )}
          {report && (
            <>
              {!!live?.actions.length && <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Result</div>}
              <FollowBox className="max-h-[260px]" follow={report.length}>
                <div className="whitespace-pre-wrap text-[13px] text-foreground/80">{report}</div>
              </FollowBox>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Helpers started in the background, shown like Claude Code's background agents (owner, 2026-11-18, with Claude
// Code's as the example: "we already have the Agent map; fix only how it starts helpers and how the report comes").
// The state, time, steps and tokens are the Agent map's (helperSnapshot.ts); a click opens that helper in the map.
//   ● Agent: Research context.dev guides
//     [IN  Research https://www.context.dev/guides thoroughly: ...]
//     ● Working in the background · click to see its work        (then "Finished" / "Failed")
// Once all have finished it can be folded to one line each:
//   ● 2 helpers
//     ● Research context.dev guides     34.8k tokens · 33 steps · 2m 50s
// The tool's own result ("Started 1 helper(s)... Talk to them with message_helper...") is for the AI, never shown.
const GREEN = 'bg-[#22c55e]';
function BackgroundHelpers({ result, tasks, titles }: { result: string; tasks: string[]; titles: string[] }) {
  const snap = useHelperSnapshot();
  // "Helper 2 (DeepSeek V4.1 Flash, read only): ..." → 2, in the order of the tasks
  const nos = [...result.matchAll(/^Helper (\d+) \(/gm)].map((m) => Number(m[1]));
  const helpers = nos.map((no, i) => {
    const h = snap.helpers.find((x) => x.no === no);
    // its short name (the main agent gives one with each helper); without one, "Helper 2" (the task is in the IN box)
    return { no, task: h?.task || tasks[i] || `Helper ${no}`, title: h?.title || titles[i] || '', h };
  });
  const working = helpers.filter((x) => !x.h || x.h.state === 'running').length;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [working]);
  const [folded, setFolded] = useState(false);
  const n = helpers.length;
  if (!working && folded) {
    return (
      <div className="flex flex-col">
        <Row onClick={() => setFolded(false)} open={false}>
          <span className="shrink-0">{n} helper{n === 1 ? '' : 's'}</span>
        </Row>
        <div className="ml-10 mb-1 flex flex-col gap-1">
          {helpers.map(({ no, task, title, h }) => {
            const state = h?.state || 'running';
            const steps = (h?.steps || []).length;
            return (
              <button key={no} type="button" onClick={() => openHelper(no)} className="group flex min-w-0 items-center gap-2 py-0.5 text-left text-[13px]">
                <span className={cn('size-1.5 shrink-0 rounded-full', state === 'failed' ? 'bg-red-500' : 'bg-muted-foreground/45')} />
                <span className="min-w-0 truncate text-slate-500 dark:text-[#8a8a8a] group-hover:text-foreground">{helperTitle({ no, task, title })}</span>
                <span className="shrink-0 font-semibold text-slate-500 dark:text-[#8a8a8a]">
                  {[state === 'failed' ? 'Failed' : '', h?.tokens ? tokensText(h.tokens) : '', h ? `${steps} ${steps === 1 ? 'step' : 'steps'}` : '', h ? helperTook(h, now) : ''].filter(Boolean).join(' · ')}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4 py-1">
      {helpers.map(({ no, task, title, h }) => {
        const state = h?.state || 'running';
        return (
          <div key={no} className="flex min-w-0 flex-col gap-2">
            <button type="button" onClick={() => (working ? openHelper(no) : setFolded(true))} className="flex min-w-0 items-center gap-3 pl-[11px] text-left">
              {state === 'running' ? <Dot state="running" /> : <span className={cn('size-2 shrink-0 rounded-full', state === 'failed' ? 'bg-red-500' : GREEN)} />}
              <span className="flex min-w-0 items-baseline gap-1.5">
                <span className="shrink-0 text-[14px] font-semibold text-foreground">Agent:</span>
                <span className="truncate font-mono text-[13px] text-foreground/90">{title || `Helper ${no}`}</span>
              </span>
            </button>
            <button type="button" onClick={() => openHelper(no)} className="ml-10 flex min-w-0 items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-left hover:bg-muted/40">
              <span className="shrink-0 font-mono text-[12px] text-muted-foreground">IN</span>
              <span className="truncate font-mono text-[13px] text-foreground/85">{task.replace(/\s+/g, ' ').trim()}</span>
            </button>
            <button type="button" onClick={() => openHelper(no)} className="ml-10 flex w-fit items-center gap-1.5 text-left text-[13px] text-muted-foreground hover:text-foreground">
              <span className={cn('size-2 shrink-0 rounded-full', state === 'running' ? GREEN : state === 'failed' ? 'bg-red-500' : 'bg-muted-foreground/45')} />
              <span>{state === 'running' ? 'Working in the background' : state === 'failed' ? 'Failed' : 'Finished'} · click to see its work</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

// A helper's report coming back to the chat (the hidden message that wakes the chat: chat-wake.service.js,
// utils/helper-reports.js), shown like Claude Code's "Message from @agent: ..." line: one muted line per report that
// opens to the whole report. null when the message is not a helper's report.
// note: a message a helper sent while it works (utils/helper-notes.js), not its report
export type HelperReport = { no: number; task: string; failed: boolean; report: string; note?: boolean };
export function helperReportsOf(content: unknown): HelperReport[] | null {
  const text = String(content || '');
  if (!text.startsWith('[SYSTEM: background work you started')) return null;
  const body = text.replace(/^\[SYSTEM:[^\]]*\]\s*/, '').split(/\n\n(?:Tell the user the result now|A helper of this chat wrote this to you)/)[0] ?? '';
  const out: HelperReport[] = [];
  for (const note of body.split('\n\n---\n\n')) {
    // (a helper that is still working wrote to the main agent)
    const said = note.match(/^Helper (\d+) \(([\s\S]*?)\) says:\n([\s\S]*)$/);
    if (said) {
      out.push({ no: Number(said[1]), task: said[2] ?? '', failed: false, note: true, report: (said[3] ?? '').split(/\n\n\[Helper \d+ (?:is still working|has stopped working)/)[0]!.trim() });
      continue;
    }
    const m = note.match(/^Helper (\d+) \(([\s\S]*?)\) (finished|failed)(?::\n([\s\S]*)|\. ([\s\S]*))$/);
    if (!m) continue;
    const report = (m[4] ?? m[5] ?? '').split(/\n\nFILES CHANGED IN PROJECT:|\n\n\[(?:No helper of this chat|\d+ other helpers? of this chat)/)[0] ?? '';
    out.push({ no: Number(m[1]), task: m[2] ?? '', failed: m[3] === 'failed', report: report.trim() });
  }
  return out.length ? out : null;
}

// The one collapsed line + expandable body that every "Message from ..." row uses: a helper's report, a message from
// another Classgrid session (PeerMessageLine below) and the receipt of a message sent to one (tool-results/renderers.tsx)
// markdown: the text is shown formatted (bold, lists, code), as the answer it came from looked in its own chat, not
// with its ** and - marks (owner, 2026-11-27: a message between sessions showed "raw input")
const ROW_MD = { a: ({ href, children }: any) => <a href={href} target="_blank" rel="noreferrer" className="underline">{children}</a> };
const ROW_MD_LOOK = "text-[14px] text-slate-500 dark:text-[#8a8a8a] break-words [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 [&_strong]:font-semibold [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_code]:font-mono [&_code]:text-[13px] [&_pre]:my-2 [&_pre]:whitespace-pre-wrap";
const plainLine = (s: string) => s.replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
export function ReportRow({ label, body, defaultOpen = false, markdown = false }: { label: string; body: string; defaultOpen?: boolean; markdown?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="flex flex-col">
      <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 items-center gap-1.5 py-1 pl-10 text-left text-[14px] italic text-slate-500 dark:text-[#8a8a8a] hover:text-foreground">
        {/* (open: the whole text is right under it, so the line is only who it is from) */}
        <span className="min-w-0 truncate">{open ? label : `${label}: ${markdown ? plainLine(body) : body.replace(/\s+/g, ' ').trim()}`}</span>
        {open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />}
      </button>
      {open && (
        <FollowBox className="ml-10 mb-2 max-h-[360px]" follow={0}>
          {markdown
            ? <div className={ROW_MD_LOOK}><ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={ROW_MD}>{body}</ReactMarkdown></div>
            : <div className="whitespace-pre-wrap text-[14px] text-slate-500 dark:text-[#8a8a8a]">{body}</div>}
        </FollowBox>
      )}
    </div>
  );
}

function HelperReportLine({ r }: { r: HelperReport }) {
  const snap = useHelperSnapshot();
  const h = snap.helpers.find((x) => x.no === r.no);
  const task = h?.task || r.task;
  return <ReportRow label={`Message from Helper ${r.no} (${helperTitle({ no: r.no, task, title: h?.title })})`} body={r.report} defaultOpen={r.note === true} />;
}

// Messages between the main agent and its helpers, shown the way messages between sessions are (owner, 2026-11-23:
// "fix the UI of it too, how they message each other"): "Message to Helper 2" with the whole text and what the
// helper's inbox answered under it, "Message from Helper 2" for what a helper wrote while it works. In a helper's own
// steps (the Agent map) the same two lines are "Message to the main agent" and "Message from the main agent".
// Before, both were one step line ("Sent a message to Helper 2", "Sent a note to the main agent") and the words
// themselves were only in the step's details.
export function HelperMessageLine({ no, text, to = false, receipt }: { no: number; text: string; to?: boolean; receipt?: string }) {
  const snap = useHelperSnapshot();
  const h = snap.helpers.find((x) => x.no === no);
  const who = `Helper ${no}${h ? ` (${helperTitle({ no, task: h.task, title: h.title })})` : ''}`;
  return <AgentMessageLine label={`${to ? 'Message to' : 'Message from'} ${who}`} text={text} receipt={receipt} />;
}
export function AgentMessageLine({ label, text, receipt }: { label: string; text: string; receipt?: string }) {
  return (
    <div className="mb-3 flex flex-col">
      <ReportRow label={label} body={text} defaultOpen />
      {receipt && <div className="pl-10 pr-2 pt-0.5 text-[13px] text-slate-500 dark:text-[#8a8a8a] break-words">{receipt}</div>}
    </div>
  );
}
// The helpers' notes that came with a step's result of the main agent ("[Message from Helper 2, still working]: ...",
// server utils/helper-notes.js takeNotes)
export type StepMessage = { helper: number; text: string };
export function stepMessagesOf(result: unknown): StepMessage[] {
  const text = typeof result === 'string' ? result : '';
  if (!text.includes('[Message from Helper ')) return [];
  const out: StepMessage[] = [];
  for (const block of text.split(/\n\n(?=\[Message from Helper \d+, )/).slice(1)) {
    const m = block.match(/^\[Message from Helper (\d+), [^\]]*\]: ([\s\S]*)$/);
    if (m) out.push({ helper: Number(m[1]), text: (m[2] ?? '').split(/\n\n\[To answer a helper, use message_helper/)[0]!.trim() });
  }
  return out;
}

// A message from another Classgrid session (hidden turn started by lib/peerSessions.ts): "Message from @name: text"
// "Message from" and "Message to" are closed until clicked; opened, the whole message shows as it came (owner, 2026-11-27,
// "both closed by default"; on 2026-11-23 they were open). `to`: a message this session sent, "Message to @name".
// `receipt`: what the other session's inbox answered when a message was sent, in the tool's own words ("Delivered to
// @name's inbox (message id ..., not read yet). It is busy; it will read it at its next step."), shown under the sent
// message (owner, 2026-11-23, about this line in Claude Code: "this is the best thing", "the most important line").
export function PeerMessageLine({ name, text, to = false, receipt }: { name: string; text: string; to?: boolean; receipt?: string }) {
  const label = to ? (name ? `Message to @${name}` : 'Message to another session') : `Message from @${name}`;
  return (
    <div className="mb-3 flex flex-col">
      <ReportRow label={label} body={text} markdown />
      {receipt && <div className="pl-10 pr-2 pt-0.5 text-[13px] text-slate-500 dark:text-[#8a8a8a] break-words">{receipt}</div>}
    </div>
  );
}

export function HelperReportLines({ reports }: { reports: HelperReport[] }) {
  return <div className="mb-3 flex flex-col">{reports.map((r, i) => <HelperReportLine key={`${r.no}-${i}`} r={r} />)}</div>;
}

// The reports the main agent read itself with check_helpers (server: "Helper 1 (DeepSeek V4.1 Flash, read only):
// finished.\n  Report:\n..." or ": failed (why)."). A report read this way never comes back as its own message, so it
// shows here, as the same "Message from Helper 1: ..." line (owner, 2026-11-18: his test showed no report at all).
export function checkHelpersReports(result: unknown): HelperReport[] {
  const text = String(result || '')
    .split('\n\nFILES CHANGED IN PROJECT:')[0]!
    .replace(/\n\n(?:\d+ helper\(s\) still working\.|All helpers have finished\.)\s*$/, '');
  const out: HelperReport[] = [];
  for (const part of text.split(/\n\n(?=Helper \d+ \()/)) {
    const done = part.match(/^Helper (\d+) \([^)]*\): finished\.(?:\n {2}New notes: [^\n]*)?\n {2}Report:\n([\s\S]*)$/);
    if (done) { out.push({ no: Number(done[1]), task: '', failed: false, report: (done[2] ?? '').trim() }); continue; }
    const failed = part.match(/^Helper (\d+) \([^)]*\): failed \(([\s\S]*)\)\.(?:\n {2}New notes: [\s\S]*)?$/);
    if (failed) out.push({ no: Number(failed[1]), task: '', failed: true, report: (failed[2] ?? '').trim() });
  }
  return out;
}

export function CheckHelpersStep({ step }: { step: Step }) {
  const reports = step.status === 'loading' ? [] : checkHelpersReports(step.result);
  return (
    <div className="flex flex-col">
      <Row>
        <ShimmerText active={step.status === 'loading'} className="shrink-0">{step.status === 'loading' ? 'Checking helpers' : 'Checked helpers'}</ShimmerText>
        {step.status === 'loading' && <Spinner className="size-3.5 shrink-0" />}
      </Row>
      {reports.length > 0 && <HelperReportLines reports={reports} />}
    </div>
  );
}

export function ProjectHelpersStep({ step }: { step: Step }) {
  const loading = step.status === 'loading';
  // Only the first 5 tasks run (the server takes up to 5 helpers)
  const rawTasks: unknown[] = Array.isArray(step.args?.helpers) && step.args.helpers.length ? step.args.helpers : Array.isArray(step.args?.tasks) ? step.args.tasks : [];
  const tasks: string[] = rawTasks.map((t: any) => String(typeof t === 'string' ? t : t?.task ?? '')).filter((t: string) => t.trim()).slice(0, 5);
  const [open, setOpen] = useState<boolean | null>(null);
  const started = !loading && /^Started \d+ helper/.test(String(step.result || ''));
  const titles: string[] = rawTasks.map((t: any) => String(typeof t === 'string' ? '' : t?.title ?? '').trim()).slice(0, 5);
  if (started) return <BackgroundHelpers result={String(step.result)} tasks={tasks} titles={titles} />;
  const results = loading ? [] : parseHelpers(step.result);
  const n = loading ? tasks.length : results.length || tasks.length;
  // Refused: nothing started (every helper the plan allows is already working, helpers are not in the plan, no such
  // helper type). There is no helper of this step to show, so it is one line with the reason. It used to fall into
  // the old view below ("2 helpers explored"), and the work of a helper that was ALREADY running showed under this
  // step's tasks, as if these had started (owner, 2026-11-24: "this old UI that shows the helper working in the main
  // chat was removed, how is it showing here").
  if (!loading && !results.length) {
    const why = (String(step.result || '').replace(/^(Error|Tool error):\s*/i, '').split(/(?<=\.)\s/)[0] ?? '').trim();
    return (
      <div className="flex flex-col">
        <Row>
          <span className="shrink-0">{n === 1 ? 'Helper not started' : `${n} helpers not started`}</span>
        </Row>
        {why && <div className="ml-10 mb-1 text-[13px] text-slate-500 dark:text-[#8a8a8a]">{why.charAt(0).toUpperCase() + why.slice(1)}</div>}
      </div>
    );
  }
  // While the helpers are being started: one line. Their work is in the Agent map, never under this step (the old
  // view drew each task with a live "WORK" box here; a helper that was already running showed in it).
  if (loading) {
    return (
      <div className="flex flex-col">
        <Row>
          <ShimmerText active className="shrink-0">{`Sending ${n} helper${n === 1 ? '' : 's'}`}</ShimmerText>
          <Spinner className="size-3.5 shrink-0" />
        </Row>
      </div>
    );
  }
  // What is left of the old view: a saved chat from before helpers worked in the background, whose step holds the
  // helpers' reports themselves (parseHelpers). Each report under its task, nothing live.
  const isOpen = open ?? true;
  return (
    <div className="flex flex-col">
      <Row onClick={() => setOpen(!isOpen)} open={isOpen}>
        <span className="shrink-0">{`${n} helper${n === 1 ? '' : 's'} explored`}</span>
      </Row>
      {isOpen && (
        <div className="ml-10 flex flex-col">
          {results.map((r, i) => <HelperItem key={i} task={r.task} answer={r.answer} failed={r.failed} />)}
        </div>
      )}
    </div>
  );
}

// Background commands: "Started in background npm run dev", "Checked background command: running", "Stopped"
export const PROJECT_BACKGROUND_TOOLS = new Set(['start_background_command', 'check_background_command', 'stop_background_command']);

export function ProjectBackgroundStep({ step }: { step: Step }) {
  const loading = step.status === 'loading';
  const result = String(step.result || '');
  const failed = isError(step) || /^no background command/i.test(result);
  const [open, setOpen] = useState(false);
  let label: string;
  let name: string | null = null;
  if (step.tool === 'start_background_command') {
    label = loading ? 'Starting in background' : failed ? 'Could not start in background' : 'Started in background';
    name = (String(step.args?.command || '').split('\n')[0] ?? '').slice(0, 80);
  } else if (step.tool === 'stop_background_command') {
    label = loading ? 'Stopping background command' : failed ? 'Could not stop background command' : 'Stopped background command';
  } else {
    const state = /still running/.test(result) ? 'running' : /finished \(exit code (\d+)\)/.test(result) ? `finished (exit ${result.match(/exit code (\d+)/)?.[1]})` : null;
    label = loading ? 'Checking background command' : failed ? 'Background command not found' : `Background command ${state || 'checked'}`;
    if (step.args?.run_inside) name = String(step.args.run_inside).slice(0, 80);
  }
  const canOpen = !loading && !!result;
  return (
    <div className="flex flex-col">
      <Row onClick={canOpen ? () => setOpen(!open) : undefined} open={open}>
        <ShimmerText active={loading} className="shrink-0">{label}</ShimmerText>
        {name && <code className="truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground/90">{name}</code>}
        {loading && <Spinner className="size-3.5 shrink-0" />}
      </Row>
      {open && <pre className="ml-10 mb-1 max-h-60 overflow-auto whitespace-pre-wrap rounded-md bg-muted/60 p-2 font-mono text-[12px] text-foreground/80">{result}</pre>}
    </div>
  );
}

// A command step like a coding agent's: "● Terminal  Install the packages", then IN (the command) and OUT (the
// result) in one box. Long text is cut with a Show more.
function ClampedBlock({ text, lines = 6 }: { text: string; lines?: number }) {
  const [all, setAll] = useState(false);
  const rows = text.split('\n');
  const long = rows.length > lines || text.length > 1200;
  const shown = all || !long ? text : rows.slice(0, lines).join('\n').slice(0, 1200);
  return (
    <div className="min-w-0 flex-1">
      <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-foreground/85">{shown}</pre>
      {long && (
        <button type="button" onClick={() => setAll(!all)} className="mt-1 text-[12px] text-muted-foreground hover:text-foreground">
          {all ? 'Show less' : `Show more (${rows.length} lines)`}
        </button>
      )}
    </div>
  );
}

// Desktop app: a terminal command shown like a code editor's agent: "Ran List the Downloads folder" with the
// command under it ("$ Get-ChildItem …"); click the title for its output
export const COMMAND_TOOLS = new Set(['execute_terminal_command', 'start_background_command', 'check_background_command', 'stop_background_command']);

// Files named in a command (full Windows paths), opened in Studio's file tab (desktop app)
export const OPEN_LOCAL_FILE_EVENT = "classgrid:open-local-file";
const FILE_IN_COMMAND = /[A-Za-z]:[\\/][^"'`\r\n|<>*?;]*?\.(pdf|docx?|xlsx?|xlsm|csv|pptx?|txt|md|json|log|png|jpe?g|gif|webp|bmp|svg|mp4|webm|mov|mp3|wav|html?|xml|ya?ml|jsx?|tsx?|py|css)(?=$|["'`\s;|,)])/gi;
const DELETES = /\b(Remove-Item|del|rm|rmdir|erase)\b/i;
function filesIn(command: string) {
  const seen = new Set<string>();
  const found: string[] = [];
  for (const m of command.matchAll(FILE_IN_COMMAND)) {
    const file = m[0].replace(/[\\/]+/g, '\\');
    if (/\\AppData\\Local\\Temp\\/i.test(file) || seen.has(file.toLowerCase())) continue;
    seen.add(file.toLowerCase());
    found.push(file);
  }
  return found;
}
export function openLocalFile(path: string, byUser = false) {
  if ((window as unknown as { __cgStudioFiles?: boolean }).__cgStudioFiles) window.dispatchEvent(new CustomEvent(OPEN_LOCAL_FILE_EVENT, { detail: { path } }));
  else if (byUser) (window as unknown as { classgridDesktop?: { openPath?: (p: string) => void } }).classgridDesktop?.openPath?.(path);
}
const openedSteps = new Set<string>(); // steps whose file already opened by itself

export function CommandStep({ step }: { step: Step }) {
  const loading = step.status === 'loading';
  const output = String(step.result || '');
  const failed = !loading && (step.status === 'error' || /^(error|tool error)/i.test(output.trim()) || /\[exit code [1-9]\d*\]\s*$/.test(output));
  const command = step.tool === 'check_background_command'
    ? (step.args?.run_inside ? String(step.args.run_inside) : `check job ${step.args?.job_id || ''}`)
    : step.tool === 'stop_background_command' ? `stop job ${step.args?.job_id || ''}` : String(step.args?.command || '');
  // A command the user watched run that read a file: the file opens beside the chat when it is done
  const wasLoading = useRef(loading);
  useEffect(() => {
    const file = filesIn(command).find((f) => !/[{}$*]/.test(f));
    if (wasLoading.current && !loading && !failed && file && !DELETES.test(command) && !openedSteps.has(step.id)) {
      openedSteps.add(step.id);
      openLocalFile(file);
    }
    wasLoading.current = loading;
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps
  return <TerminalStep name="Bash" description={step.args?.description ? String(step.args.description) : undefined} command={command} output={step.result} status={step.status} />;
}

// The AI using an app on the user's computer: "Clicked on the screen" with the picture of the screen after it
export function ComputerStep({ step }: { step: Step }) {
  const loading = step.status === 'loading';
  const result = String((step.result as any)?.text ?? step.result ?? '');
  const failed = !loading && /^(error|the user did not|the classgrid desktop app isn't)/i.test(result.trim());
  const a = step.args || {};
  const action = String(a.action || 'screenshot');
  const title = loading
    ? ({ screenshot: 'Looking at the screen', click: 'Clicking', double_click: 'Double-clicking', right_click: 'Right-clicking', move: 'Moving the mouse', type: 'Typing', key: `Pressing ${a.key || 'Enter'}`, scroll: 'Scrolling', wait: 'Waiting' } as Record<string, string>)[action] || 'Using the computer'
    : ({ screenshot: 'Looked at the screen', click: 'Clicked on the screen', double_click: 'Double-clicked on the screen', right_click: 'Right-clicked on the screen', move: 'Moved the mouse', type: `Typed "${String(a.text ?? '').slice(0, 40)}${String(a.text ?? '').length > 40 ? '…' : ''}"`, key: `Pressed ${a.key || 'Enter'}`, scroll: 'Scrolled', wait: 'Waited' } as Record<string, string>)[action] || 'Used the computer';
  const shot = result.match(/Screenshot link: (https:\/\/\S+?\.jpe?g)/)?.[1] || null;
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col">
      <Row onClick={shot ? () => setOpen(!open) : undefined} open={open}>
        <ShimmerText active={loading} className="shrink-0">{failed ? 'Could not use the computer' : title}</ShimmerText>
        {loading && <Spinner className="size-3.5 shrink-0" />}
      </Row>
      {shot && open && (
        <a href={shot} target="_blank" rel="noreferrer" className="ml-10 mr-2 mb-2 block overflow-hidden rounded-lg border border-border">
          <img src={shot} alt="The screen" className="block w-full h-auto" />
        </a>
      )}
      {failed && SHOW_TOOL_ERRORS && <div className="ml-10 -mt-1 mb-1 text-xs text-red-600 dark:text-red-500">{result.slice(0, 300)}</div>}
    </div>
  );
}

export function TerminalStep({ name, description, command, output, status }: { name: string; description?: string; command: string; output?: string; status?: string }) {
  const loading = status === 'loading';
  const failed = !loading && (/^(error|tool error)/i.test(String(output || '').trim()) || /EXIT CODE: [1-9]/.test(String(output || '')) || /\[exit code [1-9]\d*\]\s*$/.test(String(output || '')));
  // Click the title to open or close the IN / OUT box (open while it runs, closed after, until the user chooses)
  const [open, setOpen] = useState<boolean | null>(null);
  const isOpen = open ?? loading;
  return (
    <div className="flex flex-col gap-1.5 py-1">
      <button type="button" onClick={() => setOpen(!isOpen)} className="group flex min-w-0 items-center gap-2.5 pl-2.5 text-left">
        {loading
          ? <Spinner className="size-3 shrink-0" />
          : <span className={cn('size-2 shrink-0 rounded-full', failed ? 'bg-red-500' : 'bg-emerald-500')} />}
        <ShimmerText active={loading} className="shrink-0 text-[14px] font-semibold text-foreground">{name}</ShimmerText>
        {description && <span className="truncate text-[14px] text-muted-foreground group-hover:text-foreground">{description}</span>}
        {isOpen ? <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
      </button>
      {isOpen && <div className="ml-7 overflow-hidden rounded-lg border border-border bg-muted/40 text-[12.5px]">
        <div className="flex gap-3 px-3 py-2">
          <span className="w-8 shrink-0 pt-px font-mono text-[11px] text-muted-foreground">IN</span>
          <ClampedBlock text={command || '…'} lines={4} />
        </div>
        {(loading || output) && (
          <div className="flex gap-3 border-t border-border px-3 py-2">
            <span className="w-8 shrink-0 pt-px font-mono text-[11px] text-muted-foreground">OUT</span>
            {loading && !output
              ? <span className="text-muted-foreground">Running…</span>
              : <ClampedBlock text={String(output || '').trim() || '(no output)'} />}
          </div>
        )}
      </div>}
    </div>
  );
}

export function ProjectPushStep({ step }: { step: Step }) {
  const loading = step.status === 'loading';
  const failed = isError(step) || /failed/i.test(String(step.result || ''));
  const repo = String(step.result || '').match(/to ([\w.-]+\/[\w.-]+)/)?.[1];
  return (
    <Row>
      <Github className="size-3.5 shrink-0" />
      <ShimmerText active={loading} className="shrink-0">{loading ? 'Pushing to GitHub' : failed ? 'Push failed' : 'Pushed to GitHub'}</ShimmerText>
      {repo && <Name>{repo}</Name>}
      {loading && <Spinner className="size-3.5 shrink-0" />}
    </Row>
  );
}

// Files a code/terminal run changed in the project ("FILES CHANGED IN PROJECT:" from the server), and the
// files a whole answer changed, like a code editor's "3 files changed +21 -5".
type FileChange = { path: string; added: number; removed: number };

export function changesFromRun(result?: string): FileChange[] {
  const part = String(result || '').split('FILES CHANGED IN PROJECT:')[1];
  if (!part) return [];
  return part.trim().split('\n').map((l) => l.match(/^\+(\d+) -(\d+) (.+)$/)).filter(Boolean)
    .map((m) => ({ path: m![3] || '', added: Number(m![1]), removed: Number(m![2]) }));
}

function ChangeRow({ change, verb }: { change: FileChange; verb?: string }) {
  const dir = change.path.includes('/') ? change.path.slice(0, change.path.lastIndexOf('/')) : '';
  return (
    <div className="flex min-w-0 items-center gap-1.5 py-1 text-[14px] text-slate-500 dark:text-[#8a8a8a]">
      {verb && <span className="shrink-0">{verb}</span>}
      <FileBadge path={change.path} />
      <FileLink path={change.path} />
      <span className="shrink-0 text-xs text-[#16a34a] dark:text-[#22c55e]">+{change.added}</span>
      <span className="shrink-0 text-xs text-red-600 dark:text-red-500">-{change.removed}</span>
      {dir && !verb && <span className="truncate text-xs opacity-60">{dir}</span>}
    </div>
  );
}

export function ProjectRunChanges({ result }: { result?: string }) {
  const changes = changesFromRun(result);
  if (!changes.length) return null;
  return <div className="ml-10 -mt-1 mb-1 flex flex-col">{changes.map((c) => <ChangeRow key={c.path} change={c} verb="Changed" />)}</div>;
}

// Project Mode shows the review window for an answer's checkpoint (Review = see and accept/reject, Undo = go back)
export const REVIEW_CHECKPOINT_EVENT = "classgrid:review-checkpoint";
// The answer "Review" was last pressed for: the Review tab reads it when it opens for that press (the tab is not on
// screen yet at the first press, so the event alone reached nobody and the tab showed the newest answer instead,
// owner, 2026-11-12)
let requestedReview: { sessionId: string; checkpoint: string } | null = null;
export function takeRequestedReview(sessionId: string | null): string | null {
  const r = requestedReview;
  if (!r || !sessionId || r.sessionId !== sessionId) return null; // (kept for the tab of that chat, which may mount a moment later)
  requestedReview = null;
  return r.checkpoint;
}
const reviewCheckpoint = (detail: { sessionId: string; checkpoint: string; mode: 'review' | 'undo' }) => {
  if (detail.mode === "review") requestedReview = { sessionId: detail.sessionId, checkpoint: detail.checkpoint };
  window.dispatchEvent(new CustomEvent(REVIEW_CHECKPOINT_EVENT, { detail }));
};
// Every answer with changes in a chat, oldest first, whatever happened to them (kept, pushed, rejected): Studio's
// Review tab shows them all
const chatCheckpoints = new Map<string, string[]>();
export const checkpointsFor = (sessionId: string) => chatCheckpoints.get(sessionId) || [];
export const latestCheckpointFor = (sessionId: string) => checkpointsFor(sessionId).at(-1) || null;
export const CHECKPOINTS_CHANGED_EVENT = "classgrid:checkpoints-changed";
const addCheckpoint = (sessionId: string, checkpoint: string) => {
  const list = chatCheckpoints.get(sessionId) || [];
  if (list.includes(checkpoint)) return;
  chatCheckpoints.set(sessionId, [...list, checkpoint]);
  window.dispatchEvent(new CustomEvent(CHECKPOINTS_CHANGED_EVENT, { detail: { sessionId } }));
};
export function reviewLatestChanges(sessionId: string) {
  const checkpoint = latestCheckpointFor(sessionId);
  if (!checkpoint) return false;
  reviewCheckpoint({ sessionId, checkpoint, mode: 'review' });
  return true;
}

// What the user did with an answer's changes (kept, rejected, undone, or single files rejected). Remembered in this
// browser so the box under the answer stays right after a refresh; the files themselves are changed on the server.
// pc: the app on this computer kept this answer's copies itself (the server has no snapshot of it)
type CheckpointState = { status?: 'kept' | 'rejected' | 'undone'; rejectedFiles?: string[]; pc?: boolean };
const CHECKPOINT_STATE_EVENT = "classgrid:checkpoint-state";
const cpKey = (id: string) => `cg_cp_${id}`;
export const readCheckpointState = (id?: string): CheckpointState => {
  if (!id) return {};
  try { return JSON.parse(localStorage.getItem(cpKey(id)) || "{}"); } catch { return {}; }
};
export function markCheckpoint(id: string, change: CheckpointState) {
  const next = { ...readCheckpointState(id), ...change };
  if (change.rejectedFiles) next.rejectedFiles = [...new Set([...(readCheckpointState(id).rejectedFiles || []), ...change.rejectedFiles])];
  try { localStorage.setItem(cpKey(id), JSON.stringify(next)); } catch { /* storage blocked */ }
  window.dispatchEvent(new CustomEvent(CHECKPOINT_STATE_EVENT, { detail: { id, state: next } }));
}

export const FilesChangedSummary = React.memo(function FilesChangedSummary({ steps, checkpoint, sessionId }: { steps: Step[] | undefined; checkpoint?: string; sessionId?: string }) {
  const [open, setOpen] = useState(false);
  const [cpState, setCpState] = useState<CheckpointState>(() => readCheckpointState(checkpoint));
  const byFile = new Map<string, FileChange>();
  const add = (c: FileChange) => {
    const prev = byFile.get(c.path) || { path: c.path, added: 0, removed: 0 };
    byFile.set(c.path, { path: c.path, added: prev.added + c.added, removed: prev.removed + c.removed });
  };
  for (const s of steps || []) {
    if (s.status === 'loading' || isError(s)) continue;
    if (PROJECT_EDIT_TOOLS.has(s.tool)) {
      const real = String(s.result || '').match(/\+(\d+) -(\d+)\)\./);
      const p = String(s.args?.path || '').replace(/^\/data\/project\//, '').replace(/^\/data\//, '').replace(/^\/home\/workspace\/projects\/[^/]+\//, '');
      if (real && p) add({ path: p, added: Number(real[1]), removed: Number(real[2]) });
    } else if (s.tool === 'run_code' || s.tool === 'execute_terminal_command' || s.tool === 'run_project_helpers' || s.tool === 'check_helpers') {
      changesFromRun(s.result).forEach(add);
    }
  }
  const files = [...byFile.values()];
  // (only an answer that changed files is an answer the Review tab lists)
  const changed = files.length > 0;
  useEffect(() => { if (checkpoint && sessionId && changed) addCheckpoint(sessionId, checkpoint); }, [checkpoint, sessionId, changed]);
  useEffect(() => {
    setCpState(readCheckpointState(checkpoint));
    const onState = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.id === checkpoint) setCpState(d.state); };
    window.addEventListener(CHECKPOINT_STATE_EVENT, onState);
    return () => window.removeEventListener(CHECKPOINT_STATE_EVENT, onState);
  }, [checkpoint]);
  if (!files.length) return null;
  const rejected = new Set(cpState.rejectedFiles || []);
  const allRejected = files.every((f) => rejected.has(f.path));
  const status = cpState.status || (allRejected ? 'rejected' : undefined);
  const done = status === 'rejected' || status === 'undone';
  const live = files.filter((f) => !done && !rejected.has(f.path));
  const added = (done ? files : live).reduce((n, f) => n + f.added, 0);
  const removed = (done ? files : live).reduce((n, f) => n + f.removed, 0);
  const title = status === 'undone' ? 'Changes undone' : status === 'rejected' ? 'Changes rejected' : status === 'kept' ? `${files.length} file${files.length > 1 ? 's' : ''} changed · kept`
    : `${live.length} file${live.length === 1 ? '' : 's'} changed${rejected.size ? ` · ${rejected.size} rejected` : ''}`;
  return (
    <div className="mt-3 rounded-xl border border-border bg-secondary/30">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 px-4 py-2.5 text-[14px] text-slate-500 dark:text-[#8a8a8a] hover:text-foreground">
        <span>{title}</span>
        {!done && <span className="text-[#16a34a] dark:text-[#22c55e]">+{added}</span>}
        {!done && <span className="text-red-600 dark:text-red-500">-{removed}</span>}
        {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        {checkpoint && sessionId && reviewButtonsOn() && !status && (
          <span className="ml-auto flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <span role="button" tabIndex={0} onClick={() => reviewCheckpoint({ sessionId, checkpoint, mode: 'review' })} className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-secondary">Review</span>
            <span role="button" tabIndex={0} onClick={() => reviewCheckpoint({ sessionId, checkpoint, mode: 'undo' })} className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-secondary">Undo</span>
          </span>
        )}
      </button>
      {open && (
        <div className="border-t border-border px-4 py-1">
          {files.map((f) => (
            <div key={f.path} className={cn((done || rejected.has(f.path)) && 'line-through opacity-50')}>
              <ChangeRow change={f} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

// A file the AI names in its answer (`src/App.tsx`, `calculator.ts:25`, `logger.ts#L10-20`), shown as a link that
// opens it in the Project Mode editor at that line. Only in Project Mode; elsewhere it stays normal code.
const FILE_MENTION = /^((?:[\w.@-]+\/)*[\w@-][\w.@-]*\.(?:tsx?|jsx?|mjs|cjs|json|md|mdx|html?|css|scss|sass|less|py|rb|go|rs|java|kt|php|c|h|cpp|hpp|cs|swift|vue|svelte|ya?ml|toml|ini|env|txt|sh|sql|graphql|xml|svg|prisma|dart|lock|tsbuildinfo|gitignore|config))(?::(\d+)(?:-(\d+))?|#L(\d+)(?:-L?(\d+))?|,?\s*\(?lines?\s*(\d+)(?:\s*[-–]\s*(\d+))?\)?)?$/i;

const inProjectMode = () => typeof window !== 'undefined' && window.location.pathname.split('/').includes('project');
// Review and Undo under an answer: Project Mode (the review window) and Studio (the Review tab opens on that answer)
const reviewButtonsOn = () => typeof window !== 'undefined' && window.location.pathname.split('/').some((p) => p === 'project' || p === 'studio');
// File and folder chips in answers: Project Mode and Studio (a click opens the file in the Files tab)
const fileChipsOn = () => typeof window !== 'undefined' && window.location.pathname.split('/').some((p) => p === 'project' || p === 'studio');
// A folder named in the answer (`src/components/`): needs a "/" so normal words never match
const FOLDER_MENTION = /^(?:\.\/)?((?:[\w@-][\w.@-]*\/)+(?:[\w@-][\w@-]*)?)\/?$/;
// The desktop app: a full path on this computer (`C:\Users\me\Desktop\report.pdf`, `D:\code\app.js:42`, a folder) is a
// link in every mode: a file opens beside the chat in Studio (else in its Windows app), a folder in File Explorer
const LOCAL_PATH_MENTION = /^([A-Za-z]:[\\/](?:[^<>:"|?*\r\n]*[^<>:"|?*\r\n\\/ ])?)[\\/]?(?::(\d+)(?:-(\d+))?)?$/;
const onDesktop = () => typeof window !== 'undefined' && !!(window as unknown as { classgridDesktop?: unknown }).classgridDesktop;

export function parseFileMention(text: string) {
  if (onDesktop()) {
    const local = String(text).trim().replace(/^["']+|["']+$/g, '').match(LOCAL_PATH_MENTION);
    if (local && local[1]) {
      const isFile = /[^\\/]\.[A-Za-z0-9]{1,8}$/.test(local[1]);
      return { path: local[1], startLine: Number(local[2]) || undefined, endLine: Number(local[3] || local[2]) || undefined, label: String(text).trim(), folder: !isFile, local: true };
    }
  }
  if (!fileChipsOn()) return null;
  const t = String(text).trim();
  const folder = t.match(FOLDER_MENTION);
  if (folder && folder[1] && !/\.[A-Za-z][A-Za-z0-9]*$/.test(folder[1].replace(/\/$/, ''))) {
    return { path: folder[1].replace(/\/$/, ''), folder: true, label: t };
  }
  const m = t.match(FILE_MENTION);
  if (!m || !m[1]) return null;
  // Code like res.json / process.env / package.lock looks like a file name; without a folder in front, skip those words
  if (!m[1].includes('/') && /^(res|req|process|window|document|module|exports|this|self|app|router|response|request|data|obj|config|os|fs|path|console|json|math|object|array|string|promise|error|event|e|err|ctx|props|state)\./i.test(m[1])) return null;
  const start = Number(m[2] || m[4] || m[6]) || undefined;
  const end = Number(m[3] || m[5] || m[7]) || start;
  return { path: m[1], startLine: start, endLine: end, label: String(text).trim() };
}

// The website's own pages (the first part of each address in client/src/app/router.tsx)
const SITE_PAGES = /^\/(p|docs|shared|share|grid|c|superadmin|agent|chat|calls|work|drive|forum|marketplace|notifications|requests|my-requests|join-requests|whats-new|login|logout|oauth|checkout|activate|analytics|audit|editor|tools|organization|dept|student|super-admin|public-chat-login|reset-password|required-password-reset|virtual-id|platform-feedback|classgrid-ai|sandbox|demo)(\/|$)/;

// A link the AI wrote to a project file or folder ([App.tsx](src/App.tsx), /data/src, the editor path, or this
// site's own address with a file path): opens in the editor instead of going to a web page.
export function parseProjectLink(href?: string) {
  if (!href || !fileChipsOn()) return null;
  let p = String(href).trim();
  if (/^(mailto:|tel:|#)/i.test(p)) return null;
  if (/^\/(p|docs)\/[0-9a-f]{24}(\/|$|[?#])/i.test(p)) return null; // (this site's published page or live doc, written as /p/<id>)
  if (/^https?:\/\//i.test(p)) {
    try {
      const u = new URL(p);
      if (u.host !== window.location.host) return null; // a real website
      // A page of this site (a published page /p/<id>, a live doc /docs/<id>, a shared chat, a Grid...) is a real link,
      // not a project file: it was shown as a folder chip that opened nothing (owner, 2026-11-16, a page's link in Studio)
      if (SITE_PAGES.test(u.pathname)) return null;
      p = decodeURIComponent(u.pathname) + u.hash;
    } catch { return null; }
  }
  p = p.replace(/^file:\/\//i, '').replace(/^\/home\/workspace\/projects\/[^/]+\/?/, '').replace(/^\/data\/?/, '').replace(/^\.\//, '').replace(/^\//, '');
  if (!p || /^(c|superadmin|agent|chat|org|dept|faculty|student|api)(\/|$)/.test(p)) return null; // our own app pages
  const line = p.match(/(?:#L|:)(\d+)(?:-L?(\d+))?$/);
  const path = p.replace(/(?:#L|:)\d+(?:-L?\d+)?$/, '').replace(/\/$/, '');
  if (!path) return null;
  const isFolder = !/\.[A-Za-z][A-Za-z0-9]*$/.test(path);
  return { path, folder: isFolder, startLine: line ? Number(line[1]) : undefined, endLine: line ? Number(line[2] || line[1]) : undefined };
}

export function FileMentionChip({ path, startLine, endLine, label, folder, local }: { path: string; startLine?: number; endLine?: number; label: React.ReactNode; folder?: boolean; local?: boolean }) {
  const go = () => {
    if (!local) return openInEditor({ path, startLine, endLine, folder });
    if (folder) (window as unknown as { classgridDesktop?: { openPath?: (p: string) => void } }).classgridDesktop?.openPath?.(path);
    else openLocalFile(path, true);
  };
  // Studio: the chip uses Studio's own greys (light and dark) instead of blue
  const studio = typeof window !== 'undefined' && window.location.pathname.split('/').includes('studio');
  const look = studio
    ? "border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.06] text-foreground hover:bg-black/[0.08] dark:hover:bg-white/[0.1]"
    : "border border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 hover:underline";
  return (
    <span
      role="link"
      tabIndex={0}
      title={folder ? (local ? `Open ${path} in File Explorer` : `Show ${path} in the editor`) : startLine ? `Open ${path} at line ${startLine}` : `Open ${path}`}
      onClick={go}
      onKeyDown={(e) => { if (e.key === 'Enter') go(); }}
      className={`inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 align-baseline font-mono text-[0.85em] cursor-pointer transition-colors ${look}`}
    >
      {folder ? <Folder className="size-3.5 shrink-0" /> : <FileBadge path={path} />}
      {/* Long paths break onto the next line instead of pushing the chat wider than a narrow panel */}
      <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
    </span>
  );
}
