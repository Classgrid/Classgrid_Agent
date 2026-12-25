// Studio Mode's Files tab: the picked project's files (from GitHub, or the sandbox for a project without a repo),
// a folder tree and a code view with line numbers, side by side on a wide pane with a drag line between them.
import { Fragment, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DocsImageViewer } from "@/components/ai/components/DocsImageViewer";
import { FILE_DRAG_TYPE, OPEN_LOCAL_FILE_EVENT } from "@/components/ai/components/stepper/ProjectToolSteps";

// Drag a file into the chat box to mention it
const dragFile = (e: React.DragEvent, path: string) => {
  e.dataTransfer.setData(FILE_DRAG_TYPE, path);
  e.dataTransfer.setData("text/plain", path);
  e.dataTransfer.effectAllowed = "copy";
};
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { themeIcons } from "seti-icons";
import { useShikiTheme } from "@/lib/useShikiTheme";
import { Check, ChevronRight, Code, Copy, Download, Eye, Folder, FolderOpen, FolderTree, Link2, ListTree, MessageSquare, MoreVertical, PanelLeft, PanelRight, Plus, Quote, RotateCw, Search, X } from "lucide-react";
import { MARKDOWN_PAGE_UP_TO, StudioMarkdownBody } from "./StudioMarkdownBody";
import { StudioSearchPalette } from "./StudioSearchPalette";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/marketing_ui/dropdown-menu";

// The file menu looks like the chat's own menus (the same classes as StudioChatMenu.tsx's card, item and icon)
const FILE_MENU_CARD = "z-[100] bg-white dark:bg-[#202123] text-slate-700 dark:text-[#ececf1] border border-slate-200 dark:border-white/10 rounded-2xl p-2 shadow-2xl data-closed:animate-none";
const FILE_MENU_ITEM = "gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] rounded-xl transition-colors";
const FILE_MENU_ICON = "w-4 h-4 text-slate-500 dark:text-white/70";
import { shikiLangForFile, shikiLines, shikiLinesInPieces } from "@/lib/shikiCode";
import { fetchWithRescue } from "@/lib/rescue";
import { addCodeNote, CODE_COMMENTS_SAVED_EVENT, lineLabel, removeCodeNote, updateCodeNote, useCodeNotes, type CodeNote } from "./studioCodeNotes";
import { listLocalFiles, localFolderOf, readLocalFile } from "../utils/localProject";
import { openFileInViewer } from "./studioFileView";
import { Spinner } from "@/components/marketing_ui/spinner";
import { toast } from "sonner";
import { StudioFileFindBar, type FindState } from "./StudioFileFindBar";
import { FIND_MOST, findInLines, findPattern, firstMatchFrom, type LineMatch } from "./studioFileFind";
import { clearFind, paintFind, rangesInCode, rangesInPage, showRange } from "./studioFileFindDom";
import { pdfNameOf, pdfPageOfCode, pdfPageOfMarkdown } from "./studioFilePdf";

// What the open file's menu asks the desktop app for (desktop/preload.js): the file shown in File Explorer, File
// Explorer's own icon, and the page saved as a PDF
type DesktopFiles = {
  showInFolder?: (file: string) => Promise<unknown>;
  explorerIcon?: () => Promise<string | null>;
  savePdf?: (req: { name: string; html: string }) => Promise<{ file?: string; canceled?: boolean; error?: string }>;
};
const desktopApp = (): DesktopFiles | undefined => (window as unknown as { classgridDesktop?: DesktopFiles }).classgridDesktop;

// "Search" in the open file's menu: what the view found for the bar's words. `of` is the view's own list of places
// (`at` belongs to that list only: a view with a newer list has no place yet).
type Found = { of: unknown; count: number; more: boolean; at: number };
type FindProps = { findRe: RegExp | null; found: Found; onFound: (of: unknown, count: number, more: boolean, at: number) => void };
const NO_LINES: { matches: LineMatch[]; more: boolean } = { matches: [], more: false };
const NO_PLACES: { ranges: Range[]; more: boolean; again: boolean } = { ranges: [], more: false, again: false };

// The menu's "Export as PDF" icon: a file with the PDF mark, drawn like the menu's other icons
function PdfIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M8.5 17.5c1.6-2.4 2.7-5 3.2-8 .6 3 2 5.2 4.3 6.4-2.8.1-5.3.6-7.5 1.6Z" />
    </svg>
  );
}

const backendUrl = import.meta.env.VITE_API_URL || "https://api.classgrid.in";
const EASE = [0.22, 1, 0.36, 1] as const;
const TREE_KEY = "cg_studio_tree_width";
const TREE_SIDE_KEY = "cg_studio_tree_side"; // "left" (like the launch video) or "right" (the default)

type Entry = { path: string; type: "file" | "dir"; size: number | null };
type Listing = { source: "github" | "sandbox" | "local"; repo: string | null; branch: string | null; files: Entry[]; truncated?: boolean };
type OpenFile = { path: string; content?: string; binary?: boolean; image?: boolean; mime?: string; data?: string; truncated?: boolean; size?: number; error?: string; loading?: boolean; startLine?: number; endLine?: number };
type Node = { name: string; path: string; dir: boolean; children: Node[] };
type Reveal = { path: string; startLine?: number; endLine?: number; n: number };

// A path from the agent's file tools ("src/a.ts", "/data/src/a.ts" or the full sandbox path) as a project path
export function projectPath(raw: unknown): string | null {
  const path = String(raw || "").replace(/^\/data\//, "").replace(/^\/home\/workspace\/projects\/[^/]+\//, "").replace(/^\/+/, "");
  return path || null;
}
const FILE_TOOLS = new Set(["write_project_file", "edit_project_file"]);
// Files our own viewer shows (server: GET /projects/:id/raw); pictures keep the Files tab's own picture view
const VIEWER_FILE = /\.(pdf|docx?|xlsx?|pptx?|mp4|webm|mov|mp3|wav|m4a|ogg)$/i;
// A folder project's files Studio's file viewer shows (CSV as a sheet too); HTML and code stay in the code view
const LOCAL_VIEWER_FILE = /\.(pdf|docx?|xlsx?|xlsm|ods|csv|pptx?|mp4|webm|mov|mp3|wav|m4a|ogg)$/i;
// Markdown files open as a page to read, with an eye (page) and a code button in the top bar to switch (owner,
// 2026-12-22: "when I open .md file it opens like code, add this eye button and code button")
const MARKDOWN_FILE = /\.(md|markdown|mdx)$/i;

async function api(path: string) {
  const res = await fetchWithRescue(`${backendUrl}/api/ide${path}`, { credentials: "include" });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

function buildTree(files: Entry[]): Node[] {
  const root: Node = { name: "", path: "", dir: true, children: [] };
  const dirs = new Map<string, Node>([["", root]]);
  const ensureDir = (path: string): Node => {
    const found = dirs.get(path);
    if (found) return found;
    const slash = path.lastIndexOf("/");
    const parent = ensureDir(slash === -1 ? "" : path.slice(0, slash));
    const node: Node = { name: path.slice(slash + 1), path, dir: true, children: [] };
    parent.children.push(node);
    dirs.set(path, node);
    return node;
  };
  for (const f of files) {
    if (f.type === "dir") { ensureDir(f.path); continue; }
    const slash = f.path.lastIndexOf("/");
    ensureDir(slash === -1 ? "" : f.path.slice(0, slash)).children.push({ name: f.path.slice(slash + 1), path: f.path, dir: false, children: [] });
  }
  const sort = (n: Node) => {
    n.children.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) : a.dir ? -1 : 1));
    n.children.forEach(sort);
  };
  sort(root);
  return root.children;
}

// The search box: files whose name has the search text, as one flat list (best matches first, at most 300)
// The same results inside their folders (the folder button in the search box): matching files only, folders kept
function searchTree(nodes: Node[], keep: Set<string>): Node[] {
  return nodes.flatMap((n) => {
    if (!n.dir) return keep.has(n.path) ? [n] : [];
    const kids = searchTree(n.children, keep);
    return kids.length ? [{ ...n, children: kids }] : [];
  });
}
const dirPaths = (nodes: Node[]): string[] => nodes.flatMap((n) => (n.dir ? [n.path, ...dirPaths(n.children)] : []));
function searchFiles(files: Entry[], q: string): string[] {
  const score = (name: string) => (name === q ? 0 : name.startsWith(q) ? 1 : 2);
  return files
    .filter((f) => f.type === "file" && f.path.slice(f.path.lastIndexOf("/") + 1).toLowerCase().includes(q))
    .map((f) => f.path)
    .sort((a, b) => score(a.slice(a.lastIndexOf("/") + 1).toLowerCase()) - score(b.slice(b.lastIndexOf("/") + 1).toLowerCase()) || a.length - b.length)
    .slice(0, 300);
}

const LANG: Record<string, string> = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx", ts: "typescript", tsx: "tsx",
  json: "json", md: "markdown", css: "css", scss: "scss", html: "html", xml: "xml", svg: "xml", py: "python",
  cpp: "cpp", cc: "cpp", c: "c", h: "cpp", hpp: "cpp", java: "java", go: "go", rs: "rust", rb: "ruby", php: "php",
  sh: "bash", yml: "yaml", yaml: "yaml", sql: "sql", kt: "kotlin", swift: "swift", cs: "csharp", env: "dotenv",
};
const ext = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");
// Every other language Shiki knows (about 240, like VS Code): by its name or alias, which is often the extension
// itself (dart, kts, toml, vue, lua, ps1...); these extensions and file names need saying
const MORE_LANG: Record<string, string> = {
  gradle: "groovy", cfg: "ini", conf: "ini", properties: "ini", psm1: "powershell", ex: "elixir", exs: "elixir",
  m: "objective-c", mm: "objective-cpp", pl: "perl", pm: "perl", hrl: "erlang", cljs: "clojure", fsx: "fsharp",
  sol: "solidity", cr: "crystal", mk: "make", patch: "diff", xaml: "xml", csproj: "xml", plist: "xml", ndjson: "json",
  j2: "jinja", ejs: "html", s: "asm", sv: "system-verilog", vhd: "vhdl", ml: "ocaml", mli: "ocaml", purs: "purescript",
  re: "reason", res: "rescript", lock: "json", arb: "json",
};
const NAME_LANG: Record<string, string> = {
  dockerfile: "docker", makefile: "make", "cmakelists.txt": "cmake", gemfile: "ruby", rakefile: "ruby", podfile: "ruby",
  jenkinsfile: "groovy", ".bashrc": "bash", ".zshrc": "bash", ".profile": "bash", ".env": "dotenv", ".editorconfig": "ini",
  ".gitconfig": "ini", ".npmrc": "ini", "tsconfig.json": "jsonc", "jsconfig.json": "jsonc",
};
async function shikiLang(path: string): Promise<string> {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  const e = ext(name);
  const want = NAME_LANG[name] || (name.startsWith(".env") ? "dotenv" : "") || LANG[e] || MORE_LANG[e] || e;
  if (!want) return "text";
  const { bundledLanguagesInfo } = await import("shiki");
  return bundledLanguagesInfo.find((l) => l.id === want || (l.aliases || []).includes(want))?.id || "text";
}

// File icons: the Seti set with VS Code's own Seti colours (the same icons VS Code and Antigravity show)
const setiIcon = themeIcons({
  blue: "#519aba", grey: "#4d5a5e", "grey-light": "#6d8086", green: "#8dc149", orange: "#e37933",
  pink: "#f55385", purple: "#a074c4", red: "#cc3e44", white: "#d4d7d6", yellow: "#cbcb41", ignore: "#41535b",
});
export function FileBadge({ name }: { name: string }) {
  const { svg, color } = useMemo(() => setiIcon(name), [name]);
  return <span aria-hidden className="size-4 shrink-0 flex items-center justify-center [&_svg]:size-[18px] [&_svg]:fill-current" style={{ color }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function StudioFilesView({ projectId, projectName, wide, reloadKey = 0, reveal = null }: {
  projectId: string | null; projectName?: string | null; wide: boolean; reloadKey?: number; reveal?: Reveal | null;
}) {
  const reduce = useReducedMotion();
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [openDirs, setOpenDirs] = useState<Set<string>>(new Set());
  const [file, setFile] = useState<OpenFile | null>(null);
  // Open files as tabs (like an editor); their text is kept so switching tabs is instant
  const [openPaths, setOpenPaths] = useState<string[]>([]);
  const fileCache = useRef(new Map<string, OpenFile>());
  const activePath = useRef<string | null>(null);
  const [treeShown, setTreeShown] = useState(true);
  // A markdown file shows as a page to read or as code. Until the person picks one (null) it is the page, except a
  // file the agent opened at certain lines (the code view marks them) and a very long file (the page draws it whole)
  const [mdMode, setMdMode] = useState<"page" | "code" | null>(null);
  const mdCode = mdMode ? mdMode === "code" : !!file?.startLine || (file?.content?.length || 0) > MARKDOWN_PAGE_UP_TO;
  const [filesOnly, setFilesOnly] = useState(false); // the tree was dragged over the whole section: only the files show
  const [copied, setCopied] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false); // the "+" search: files, chats and projects
  const [treeW, setTreeW] = useState(() => {
    try { const n = Number(localStorage.getItem(TREE_KEY)); if (n >= 200) return n; } catch { /* storage blocked */ }
    return 280;
  });
  const [dragging, setDragging] = useState(false);
  // Which side the folder tree and its filter sit on: right (as before) or left, like the launch video. The button in
  // the top bar switches it; the choice is remembered (owner, 2026-11-12)
  const [treeSide, setTreeSide] = useState<"left" | "right">(() => { try { return localStorage.getItem(TREE_SIDE_KEY) === "left" ? "left" : "right"; } catch { return "right"; } });
  const switchSide = () => setTreeSide((side) => { const next = side === "left" ? "right" : "left"; try { localStorage.setItem(TREE_SIDE_KEY, next); } catch { /* storage blocked */ } return next; });
  const boxRef = useRef<HTMLDivElement>(null);
  // Live: files the agent is writing right now, and files it just changed (they flash for a few seconds)
  const [writing, setWriting] = useState<Set<string>>(new Set());
  const localFolder = useRef<string | null>(null); // set when the project is a folder on this computer (desktop app)
  const [changed, setChanged] = useState<Set<string>>(new Set());
  // "Search" in the open file's menu (owner, 2026-12-25): the bar's words and switches, and what the view found
  const [find, setFind] = useState<FindState>({ open: false, query: "", matchCase: false, wholeWord: false, regex: false });
  const [findFocus, setFindFocus] = useState(0);
  const [found, setFound] = useState<Found>({ of: null, count: 0, more: false, at: 0 });
  const findRe = useMemo(() => (find.open ? findPattern(find) : null), [find.open, find.query, find.matchCase, find.wholeWord, find.regex]); // eslint-disable-line react-hooks/exhaustive-deps
  const onFound = useCallback((of: unknown, count: number, more: boolean, at: number) => setFound({ of, count, more, at }), []);
  const stepFind = (by: 1 | -1) => setFound((f) => (f.count ? { ...f, at: (f.at + by + f.count) % f.count } : f));
  const goFind = useRef(false); // "Search" was just picked: the closing menu gives the cursor to the bar, not to its own button
  const openFind = () => { goFind.current = true; setFind((f) => ({ ...f, open: true })); setFindFocus((n) => n + 1); };
  // File Explorer's own icon for "Show in File Explorer", as this Windows draws it (desktop app)
  const [explorerIcon, setExplorerIcon] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    desktopApp()?.explorerIcon?.().then((icon) => { if (!off && icon) setExplorerIcon(icon); }).catch(() => { /* the folder icon stays */ });
    return () => { off = true; };
  }, []);
  const pdfBusy = useRef(false);

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      // A folder on this computer (desktop app): the app lists it itself
      let folder = localFolderOf(projectId);
      const fromServer = folder ? null : await api(`/projects/${projectId}/files`);
      if (fromServer?.res.ok && fromServer.data.local) folder = fromServer.data.localPath || null;
      localFolder.current = folder;
      if (folder) {
        const local = await listLocalFiles(folder);
        if (local.error) setError(local.error);
        else setListing(local as Listing);
        return;
      }
      const { res, data } = fromServer!;
      if (!res.ok) {
        setError(data.error === "github_not_connected" ? "Connect GitHub in Project to see this project's files." : data.error || "Could not load the files");
        return;
      }
      setListing(data);
    } catch {
      setError("Could not load the files");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setListing(null); setFile(null); setOpenPaths([]); fileCache.current.clear(); activePath.current = null; setOpenDirs(new Set()); load();
    // A refresh brings back this project's open file tabs, the file that was showing and the open folders
    if (!projectId) return;
    try {
      const saved = JSON.parse(localStorage.getItem(`cg_studio_files:${projectId}`) || "null");
      if (Array.isArray(saved?.dirs)) setOpenDirs(new Set(saved.dirs.filter((d: unknown) => typeof d === "string")));
      const paths: string[] = Array.isArray(saved?.paths) ? saved.paths.filter((x: unknown) => typeof x === "string") : [];
      if (paths.length) {
        setOpenPaths(paths);
        openFile(paths.includes(saved.active) ? saved.active : paths[paths.length - 1]!);
      }
    } catch { /* storage blocked */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);
  useEffect(() => {
    if (!projectId) return;
    try { localStorage.setItem(`cg_studio_files:${projectId}`, JSON.stringify({ paths: openPaths, active: file?.path || null, dirs: [...openDirs] })); } catch { /* storage blocked */ }
  }, [projectId, openPaths, file?.path, openDirs]);
  // The project's code just got ready on the sandbox: load the list again (keeps the open file and folders)
  useEffect(() => { if (reloadKey) load(); }, [reloadKey, load]);
  // A code comment was saved to the project's .classgrid/code-comments.md: load the list again so it shows
  useEffect(() => {
    const onSaved = (e: Event) => { if ((e as CustomEvent).detail?.projectId === projectId) load(); };
    window.addEventListener(CODE_COMMENTS_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(CODE_COMMENTS_SAVED_EVENT, onSaved);
  }, [projectId, load]);

  const tree = useMemo(() => buildTree(listing?.files || []), [listing]);
  // Search box above the tree: while it has text, the tree shows only matching files, with their folders open
  const [query, setQuery] = useState("");
  // The tree is filtered just after each key press, so typing itself never waits for it
  const q = useDeferredValue(query.trim().toLowerCase());
  const matches = useMemo(() => (q ? searchFiles(listing?.files || [], q) : []), [listing, q]);
  const [inFolders, setInFolders] = useState(false);
  const matchTree = useMemo(() => (q && inFolders ? searchTree(tree, new Set(matches)) : []), [q, inFolders, tree, matches]);
  const matchDirs = useMemo(() => new Set(dirPaths(matchTree)), [matchTree]);

  const openFile = async (path: string, lines?: { startLine?: number; endLine?: number }) => {
    if (!projectId) return;
    // A PDF, Word, Excel, PowerPoint, video or sound file of a folder project on this computer opens in Studio's own
    // file viewer tab (the same one a file from the chat opens in), not "This file can't be shown as text" (owner, 2026-12-22)
    const ownFolder = localFolder.current || localFolderOf(projectId);
    if (LOCAL_VIEWER_FILE.test(path) && ownFolder) {
      const full = `${String(ownFolder).replace(/[\\/]+$/, "")}\\${path.replace(/\//g, "\\")}`;
      window.dispatchEvent(new CustomEvent(OPEN_LOCAL_FILE_EVENT, { detail: { path: full } }));
      fileCache.current.delete(path);
      setOpenPaths((list) => list.filter((x) => x !== path));
      if (activePath.current === path) { activePath.current = null; setFile(null); }
      return;
    }
    // A PDF, Word, Excel, PowerPoint, video or sound file of a cloud project opens in our own viewer in its own tab
    // (Download there), not as raw text in the code editor (owner, 2026-12-01)
    if (VIEWER_FILE.test(path) && !ownFolder) {
      try {
        const res = await fetchWithRescue(`${backendUrl}/api/ide/projects/${projectId}/raw?path=${encodeURIComponent(path)}`, { credentials: "include" });
        if (res.ok) {
          const blob = await res.blob();
          const name = path.split("/").pop() || path;
          openFileInViewer({ name, src: new File([blob], name, { type: blob.type }), mimeType: blob.type });
          // (a code tab this file had from before closes: it only showed the file's raw text)
          fileCache.current.delete(path);
          setOpenPaths((list) => list.filter((x) => x !== path));
          if (activePath.current === path) { activePath.current = null; setFile(null); }
          return;
        }
      } catch { /* the code editor shows it below, as before */ }
    }
    activePath.current = path;
    setFilesOnly(false);
    setOpenPaths((list) => (list.includes(path) ? list : [...list, path]));
    const cached = fileCache.current.get(path);
    setFile(cached ? { ...cached, ...lines } : { path, loading: true, ...lines });
    try {
      const folder = localFolder.current || localFolderOf(projectId);
      const fromApp = folder ? await readLocalFile(folder, path) : null;
      const { res, data } = fromApp ? { res: { ok: !fromApp.error }, data: fromApp } : await api(`/projects/${projectId}/file?path=${encodeURIComponent(path)}`);
      const next: OpenFile = res.ok ? { path, ...data, loading: false } : { path, error: data.error || "Could not open the file", loading: false };
      if (res.ok) fileCache.current.set(path, next);
      if (activePath.current === path) setFile({ ...next, ...lines });
    } catch {
      if (activePath.current === path && !cached) setFile({ path, error: "Could not open the file", loading: false });
    }
  };
  const showTab = (path: string) => {
    if (VIEWER_FILE.test(path) || (LOCAL_VIEWER_FILE.test(path) && (localFolder.current || localFolderOf(projectId)))) { openFile(path); return; } // (our viewer)
    const cached = fileCache.current.get(path);
    if (cached) { activePath.current = path; setFile(cached); } else openFile(path);
  };
  const closeTab = (path: string) => {
    fileCache.current.delete(path);
    setOpenPaths((list) => {
      const i = list.indexOf(path);
      const next = list.filter((x) => x !== path);
      if (activePath.current === path) {
        const neighbour = next[Math.min(i, next.length - 1)];
        if (neighbour) showTab(neighbour); else { activePath.current = null; setFile(null); }
      }
      return next;
    });
  };

  // A file from the agent's steps: open its folders, load the list again (the agent may have just made it) and open it
  useEffect(() => {
    if (!reveal || !projectId) return;
    const parts = reveal.path.split("/");
    setOpenDirs((s) => { const next = new Set(s); for (let i = 1; i < parts.length; i++) next.add(parts.slice(0, i).join("/")); return next; });
    load();
    if (reveal.startLine) setMdMode(null); // (a markdown file opened at certain lines shows them in the code view)
    openFile(reveal.path, { startLine: reveal.startLine, endLine: reveal.endLine });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal?.n, projectId]);

  // The agent writes or edits a file: show it while it happens, then load the list again and show the new code
  const fileRef = useRef<OpenFile | null>(null);
  fileRef.current = file;
  useEffect(() => {
    if (!projectId) return;
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;
    const onTool = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      if (!FILE_TOOLS.has(d.tool)) return;
      const path = projectPath(d.args?.path);
      if (!path) return;
      if (d.phase === "start") {
        setWriting((s) => new Set(s).add(path));
        return;
      }
      setWriting((s) => { const next = new Set(s); next.delete(path); return next; });
      if (typeof d.result === "string" && /^\s*error/i.test(d.result)) return;
      setChanged((s) => new Set(s).add(path));
      setTimeout(() => setChanged((s) => { const next = new Set(s); next.delete(path); return next; }), 4000);
      const parts = path.split("/");
      setOpenDirs((s) => { const next = new Set(s); for (let i = 1; i < parts.length; i++) next.add(parts.slice(0, i).join("/")); return next; });
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(load, 300); // several quick edits: one reload
      fileCache.current.delete(path); // a tab of this file shows the new text when it is opened again
      const open = fileRef.current;
      if (!open || open.path === path || !open.content) openFile(path);
    };
    window.addEventListener("agent:tool", onTool);
    return () => { window.removeEventListener("agent:tool", onTool); if (reloadTimer) clearTimeout(reloadTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, load]);

  const toggleDir = (path: string) => setOpenDirs((s) => {
    const next = new Set(s);
    if (next.has(path)) next.delete(path); else next.add(path);
    return next;
  });

  // Drag the line between the code and the tree
  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDragging(true);
    let last = treeW;
    const move = (ev: PointerEvent) => {
      // Dragged almost to the far edge: the tree covers the whole section (only the files show)
      const want = treeSide === "left" ? ev.clientX - rect.left : rect.right - ev.clientX;
      setFilesOnly(want > rect.width - 120);
      last = Math.round(Math.min(Math.max(want, 200), rect.width - 260));
      setTreeW(last);
    };
    const up = () => {
      setDragging(false);
      try { localStorage.setItem(TREE_KEY, String(last)); } catch { /* storage blocked */ }
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const copy = async () => {
    if (!file?.content) return;
    try { await navigator.clipboard.writeText(file.content); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };

  // The open file's menu: copy its text or path, download it, or see it on GitHub
  const copyPath = async () => {
    if (!file) return;
    try { await navigator.clipboard.writeText(file.path); } catch { /* clipboard blocked */ }
  };
  const download = () => {
    if (!file) return;
    const blob = file.data
      ? new Blob([Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0))], { type: file.mime || "application/octet-stream" })
      : new Blob([file.content ?? ""], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.path.split("/").pop() || "file";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  // "Export as PDF" (desktop app): a markdown file showing as a page is saved as that page, any other text file as
  // its code in colour with line numbers. Windows' own Save as window asks where.
  const exportPdf = async () => {
    const app = desktopApp();
    const f = file;
    if (!f || f.content === undefined || !app?.savePdf || pdfBusy.current) return;
    pdfBusy.current = true;
    try {
      const page = MARKDOWN_FILE.test(f.path) && !mdCode ? boxRef.current?.querySelector<HTMLElement>("[data-md-page] article") : null;
      const html = page ? await pdfPageOfMarkdown(page, f.path.split("/").pop() || f.path) : await pdfPageOfCode(f.path, f.content);
      const done = await app.savePdf({ name: pdfNameOf(f.path), html });
      const saved = done?.file;
      if (saved) toast.success("Exported as PDF", { description: saved, action: app.showInFolder ? { label: "Show in folder", onClick: () => { void app.showInFolder!(saved); } } : undefined });
      else if (done?.error) toast.error("Could not export the PDF");
    } catch {
      toast.error("Could not export the PDF");
    } finally {
      pdfBusy.current = false;
    }
  };
  const githubUrl = file && listing?.source === "github" && listing.repo
    ? `https://github.com/${listing.repo}/blob/${encodeURIComponent(listing.branch || "main").replace(/%2F/g, "/")}/${file.path.split("/").map(encodeURIComponent).join("/")}`
    : null;

  const iconBtn = "flex items-center justify-center size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-[color,background-color,transform] duration-150 active:scale-[0.94]";

  if (!projectId) {
    return <Message title="No project picked" text="Pick a project above the chat input to see its files here." />;
  }

  // The desktop app's own rows of the file menu: the file's full path on this computer for "Show in File Explorer"
  // (a folder project only), and whether this app can save a PDF
  const app = desktopApp();
  const ownFolder = app?.showInFolder ? localFolder.current || localFolderOf(projectId) : null;
  const explorerPath = file && ownFolder ? `${String(ownFolder).replace(/[\\/]+$/, "")}\\${file.path.replace(/\//g, "\\")}` : null;
  const hasText = !!file && file.content !== undefined && !file.loading && !file.error;

  const showTree = !file || treeShown;
  // The folder list stays next to the code on a narrow pane too (it takes at most part of the width there)
  const split = !!file && treeShown;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Top bar */}
      <div className="shrink-0 flex items-center gap-2 h-10 px-3 border-b border-border">
        <span className="text-[12px] text-muted-foreground shrink-0">Workspace</span>
        <span className="text-[13px] truncate">{projectName || "Project"}</span>
        {listing?.branch && (
          <span className="flex items-center gap-1 min-w-0 px-1.5 h-5 rounded border border-black/10 dark:border-white/[0.08] text-[11px] text-muted-foreground" title={listing.repo || undefined}>
            <img src="https://cdn.classgrid.in/classgrid_intgration/github-icon.svg" alt="" aria-hidden className="size-3 opacity-70 dark:invert" />
            <span className="truncate">{listing.branch}</span>
          </span>
        )}
        <AnimatePresence>
          {writing.size > 0 && (
            <motion.span
              initial={reduce ? false : { opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, x: -4 }}
              transition={{ duration: reduce ? 0 : 0.18, ease: EASE }}
              className="flex items-center gap-1.5 min-w-0 text-[12px] text-muted-foreground"
            >
              <span className="relative flex size-1.5 shrink-0">
                <span className="absolute inline-flex size-full rounded-full bg-sky-400 opacity-75 animate-ping" />
                <span className="relative inline-flex size-1.5 rounded-full bg-sky-400" />
              </span>
              <span className="truncate">Writing {[...writing][0]?.split("/").pop()}{writing.size > 1 ? ` +${writing.size - 1}` : ""}</span>
            </motion.span>
          )}
        </AnimatePresence>
        <div className="ml-auto flex items-center gap-0.5 shrink-0">
          <button onClick={switchSide} className={iconBtn} title={treeSide === "left" ? "Move the files to the right" : "Move the files to the left"} aria-label={treeSide === "left" ? "Move the files to the right" : "Move the files to the left"}>
            {treeSide === "left" ? <PanelRight className="size-3.5" /> : <PanelLeft className="size-3.5" />}
          </button>
          <button onClick={() => setSearchOpen(true)} className={iconBtn} title="Search files, conversations and projects" aria-label="Search files, conversations and projects">
            <Plus className="size-3.5" />
          </button>
          {file?.content !== undefined && MARKDOWN_FILE.test(file.path) && (
            <div className="flex items-center gap-0.5 mr-1 pr-1 border-r border-border">
              <button onClick={() => setMdMode("page")} className={`${iconBtn} ${!mdCode ? "text-foreground bg-black/[0.05] dark:bg-white/[0.06]" : ""}`} title="Preview" aria-label="Preview" aria-pressed={!mdCode}>
                <Eye className="size-3.5" />
              </button>
              <button onClick={() => setMdMode("code")} className={`${iconBtn} ${mdCode ? "text-foreground bg-black/[0.05] dark:bg-white/[0.06]" : ""}`} title="Code" aria-label="Code" aria-pressed={mdCode}>
                <Code className="size-3.5" />
              </button>
            </div>
          )}
          {file?.content !== undefined && (
            <button onClick={copy} className={iconBtn} title="Copy file" aria-label="Copy file">
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            </button>
          )}
          {file && (
            <button onClick={() => { setFilesOnly(false); setTreeShown((t) => !t); }} className={`${iconBtn} ${treeShown ? "text-foreground bg-black/[0.05] dark:bg-white/[0.06]" : ""}`} title={treeShown ? "Hide file tree" : "Show file tree"} aria-label="Toggle file tree">
              <ListTree className="size-3.5" />
            </button>
          )}
          <button onClick={load} className={iconBtn} title="Refresh" aria-label="Refresh">
            {loading ? <Spinner className="size-3.5" /> : <RotateCw className="size-3.5" />}
          </button>
          {file && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className={iconBtn} title="More" aria-label="More file actions">
                  <MoreVertical className="size-3.5" />
                </button>
              </DropdownMenuTrigger>
              {/* (the look of the chat's own menus, StudioChatMenu.tsx: the same card, rows and icons; owner, 2026-12-25) */}
              <DropdownMenuContent
                align="end"
                sideOffset={6}
                className={`${app ? "w-60" : "w-52"} ${FILE_MENU_CARD}`}
                finalFocus={() => {
                  if (!goFind.current) return true;
                  goFind.current = false;
                  return boxRef.current?.querySelector<HTMLElement>("[data-file-find]") || true;
                }}
              >
                {file.content !== undefined && (
                  <DropdownMenuItem onClick={copy} className={FILE_MENU_ITEM}><Copy className={FILE_MENU_ICON} strokeWidth={2} /> Copy Content</DropdownMenuItem>
                )}
                {(file.content !== undefined || file.data) && (
                  <DropdownMenuItem onClick={download} className={FILE_MENU_ITEM}><Download className={FILE_MENU_ICON} strokeWidth={2} /> Download File</DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={copyPath} className={FILE_MENU_ITEM}><Link2 className={FILE_MENU_ICON} strokeWidth={2} /> Copy Path</DropdownMenuItem>
                {/* (desktop app; owner, 2026-12-25: "add save pdf, show in folder and search inside the file, highlighted") */}
                {hasText && app?.savePdf && (
                  <DropdownMenuItem onClick={exportPdf} className={FILE_MENU_ITEM}><PdfIcon className={FILE_MENU_ICON} /> Export as PDF</DropdownMenuItem>
                )}
                {hasText && app && (
                  <DropdownMenuItem onClick={openFind} className={FILE_MENU_ITEM}><Search className={FILE_MENU_ICON} strokeWidth={2} /> Search</DropdownMenuItem>
                )}
                {explorerPath && (
                  <DropdownMenuItem onClick={() => { void app?.showInFolder?.(explorerPath); }} className={FILE_MENU_ITEM}>
                    {explorerIcon ? <img src={explorerIcon} alt="" aria-hidden className="size-4" /> : <FolderOpen className={FILE_MENU_ICON} strokeWidth={2} />} Show in File Explorer
                  </DropdownMenuItem>
                )}
                {githubUrl && (
                  <>
                    <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1" />
                    <DropdownMenuItem onClick={() => window.open(githubUrl, "_blank", "noopener,noreferrer")} className={FILE_MENU_ITEM}>
                      <img src="https://cdn.classgrid.in/classgrid_intgration/github-icon.svg" alt="" aria-hidden className="size-4 dark:invert" /> Show in GitHub
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <StudioSearchPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        files={(listing?.files || []).filter((f) => f.type === "file").map((f) => f.path)}
        recent={openPaths}
        onOpenFile={(path) => {
          const parts = path.split("/");
          setOpenDirs((s) => { const next = new Set(s); for (let i = 1; i < parts.length; i++) next.add(parts.slice(0, i).join("/")); return next; });
          openFile(path);
        }}
        fileIcon={(name) => <FileBadge name={name} />}
      />
      <div ref={boxRef} className={`relative flex-1 min-h-0 flex ${treeSide === "left" ? "flex-row-reverse" : ""}`}>
        {/* Code */}
        {file && (!showTree || split) && !filesOnly && (
          <motion.div
            className="flex-1 min-w-0 flex flex-col"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}
          >
            <FileTabs paths={openPaths} active={file.path} onShow={showTab} onClose={closeTab} />
            <PathBar path={file.path} projectName={projectName || "Project"} tree={tree} onOpen={openFile} />
            {find.open && (
              <StudioFileFindBar
                find={find}
                onChange={(patch) => setFind((f) => ({ ...f, ...patch }))}
                count={found.count}
                more={found.more}
                at={found.at}
                onStep={stepFind}
                onClose={() => setFind((f) => ({ ...f, open: false }))}
                focusKey={findFocus}
              />
            )}
            {file.content !== undefined && !file.loading && !file.error && MARKDOWN_FILE.test(file.path) && !mdCode
              ? <MarkdownPage key={file.path} text={file.content} path={file.path} onOpen={openFile} folder={localFolder.current || localFolderOf(projectId)} projectId={projectId} findRe={findRe} found={found} onFound={onFound} />
              : <CodeView file={file} projectId={projectId} findRe={findRe} found={found} onFound={onFound} />}
          </motion.div>
        )}

        {/* Drag line between the code and the tree */}
        {split && (
          <div onPointerDown={startDrag} className="group relative z-10 -mx-1 w-2 shrink-0 cursor-col-resize touch-none" title="Drag to resize">
            <div className={`mx-auto h-full transition-all duration-200 ${dragging ? "w-[2px] bg-foreground/40" : "w-px bg-border group-hover:w-[2px] group-hover:bg-foreground/25"}`} />
          </div>
        )}
        {dragging && createPortal(<div className="fixed inset-0 z-[200] cursor-col-resize select-none" />, document.body)}

        {/* Tree */}
        {showTree && (
          <div className={`min-h-0 flex flex-col ${split && !filesOnly ? "shrink-0" : "flex-1"}`} style={split && !filesOnly ? { width: treeW, maxWidth: "calc(100% - 260px)" } : undefined}>
            {listing && tree.length > 0 && (
              <div className="shrink-0 px-2 pt-2 pb-1">
                <label className="flex items-center gap-2 h-8 px-2.5 rounded-lg border border-black/10 dark:border-white/[0.08] focus-within:border-black/25 dark:focus-within:border-white/20 transition-colors">
                  <Search className="size-3.5 shrink-0 text-muted-foreground" />
                  <input
                    data-no-ring
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
                    placeholder="Filter files…"
                    className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
                  />
                  {query && (
                    <button type="button" onClick={() => setQuery("")} className="shrink-0 flex items-center justify-center size-5 rounded text-muted-foreground hover:text-foreground" aria-label="Clear search">
                      <X className="size-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setInFolders((v) => !v)}
                    className={`shrink-0 flex items-center justify-center size-6 rounded transition-colors ${inFolders ? "text-foreground bg-black/[0.07] dark:bg-white/[0.1]" : "text-muted-foreground hover:text-foreground"}`}
                    title={inFolders ? "Show results as a list" : "Show results in their folders"}
                    aria-label={inFolders ? "Show results as a list" : "Show results in their folders"}
                    aria-pressed={inFolders}
                  >
                    <FolderTree className="size-3.5" />
                  </button>
                </label>
              </div>
            )}
          <div className="flex-1 min-h-0 overflow-y-auto py-1.5">
            {error ? (
              <p className="px-4 py-3 text-[13px] text-muted-foreground">{error}</p>
            ) : !listing ? (
              <div className="px-3 pt-1 flex flex-col gap-2">
                {[70, 55, 80, 45, 65, 50].map((w, i) => <div key={i} className="h-4 rounded bg-black/[0.06] dark:bg-white/[0.06] animate-pulse" style={{ width: `${w}%` }} />)}
              </div>
            ) : !tree.length ? (
              <p className="px-4 py-3 text-[13px] text-muted-foreground">
                {listing.source === "local" ? "This folder is empty." : listing.source === "sandbox" ? "No files yet. Open the project in Project, or let the agent make some." : "This repo has no files yet."}
              </p>
            ) : q ? (
              !matches.length ? (
                <p className="px-4 py-3 text-[13px] text-muted-foreground">No files match “{query.trim()}”.</p>
              ) : inFolders ? (
                <Tree nodes={matchTree} depth={0} openDirs={matchDirs} toggleDir={() => {}} openFile={openFile} current={file?.path || null} writing={writing} changed={changed} still />
              ) : (
                <div className="px-1">
                  {matches.map((path) => {
                    const slash = path.lastIndexOf("/");
                    return (
                      <button
                        key={path}
                        onClick={() => openFile(path)}
                        draggable
                        onDragStart={(e) => dragFile(e, path)}
                        title={path}
                        className={`w-full flex items-center gap-2 h-8 px-2 text-left rounded-md transition-colors ${file?.path === path ? "bg-black/[0.07] dark:bg-white/[0.08] text-foreground" : "text-foreground/85 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-foreground"}`}
                      >
                        <FileBadge name={path.slice(slash + 1)} />
                        <span className="shrink-0 text-[13px]">{path.slice(slash + 1)}</span>
                        {slash > 0 && <span className="min-w-0 truncate text-[12px] text-muted-foreground">{path.slice(0, slash)}</span>}
                      </button>
                    );
                  })}
                </div>
              )
            ) : (
              <Tree nodes={tree} depth={0} openDirs={openDirs} toggleDir={toggleDir} openFile={openFile} current={file?.path || null} writing={writing} changed={changed} />
            )}
            {listing?.truncated && <p className="px-4 py-2 text-[12px] text-muted-foreground">Only part of this big repo is shown.</p>}
          </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Tree({ nodes, depth, openDirs, toggleDir, openFile, current, writing, changed, still = false }: {
  nodes: Node[]; depth: number; openDirs: Set<string>; toggleDir: (p: string) => void; openFile: (p: string) => void; current: string | null;
  writing: Set<string>; changed: Set<string>; still?: boolean; // still: search results, shown at once without the open/close animation
}) {
  const reduce = useReducedMotion();
  return (
    <div className={depth ? "relative ml-[15px] border-l border-black/10 dark:border-white/[0.07]" : ""}>
      {nodes.map((n) => {
        const open = openDirs.has(n.path);
        return (
          <div key={n.path}>
            <button
              onClick={() => (n.dir ? toggleDir(n.path) : openFile(n.path))}
              draggable={!n.dir}
              onDragStart={n.dir ? undefined : (e) => dragFile(e, n.path)}
              className={`w-full flex items-center gap-1.5 h-7 pr-2 text-left text-[13px] rounded-md transition-colors duration-500 ${changed.has(n.path) ? "bg-sky-400/10 text-foreground" : current === n.path ? "bg-black/[0.07] dark:bg-white/[0.08] text-foreground" : "text-foreground/80 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-foreground"}`}
              style={{ paddingLeft: 8 }}
              title={n.path}
            >
              {n.dir ? (
                <>
                  <motion.span animate={{ rotate: open ? 90 : 0 }} transition={{ duration: reduce ? 0 : 0.15, ease: EASE }} className="flex shrink-0">
                    <ChevronRight className="size-3.5 text-muted-foreground" />
                  </motion.span>
                  {open ? <FolderOpen className="size-4 shrink-0 text-muted-foreground" /> : <Folder className="size-4 shrink-0 text-muted-foreground" />}
                </>
              ) : (
                <>
                  <span className="w-3.5 shrink-0" />
                  <FileBadge name={n.name} />
                </>
              )}
              <span className="truncate">{n.name}</span>
              {!n.dir && writing.has(n.path) && <span className="ml-auto shrink-0 text-[11px] text-sky-400">Writing…</span>}
              {!n.dir && !writing.has(n.path) && changed.has(n.path) && <span className="ml-auto shrink-0 size-1.5 rounded-full bg-sky-400" title="Just changed" />}
            </button>
            {still ? (n.dir && open && (
              <Tree nodes={n.children} depth={depth + 1} openDirs={openDirs} toggleDir={toggleDir} openFile={openFile} current={current} writing={writing} changed={changed} still />
            )) : <AnimatePresence initial={false}>
              {n.dir && open && (
                <motion.div
                  initial={reduce ? false : { height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.18, ease: EASE }}
                  className="overflow-hidden"
                >
                  <Tree nodes={n.children} depth={depth + 1} openDirs={openDirs} toggleDir={toggleDir} openFile={openFile} current={current} writing={writing} changed={changed} />
                </motion.div>
              )}
            </AnimatePresence>}
          </div>
        );
      })}
    </div>
  );
}

// The open files, one tab each, in a row that slides sideways when there are many
function FileTabs({ paths, active, onShow, onClose }: { paths: string[]; active: string; onShow: (p: string) => void; onClose: (p: string) => void }) {
  const reduce = useReducedMotion();
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rowRef.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(active)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [active, paths.length, reduce]);
  if (!paths.length) return null;
  return (
    <div ref={rowRef} className="shrink-0 flex items-stretch h-9 overflow-x-auto overflow-y-hidden border-b border-black/10 dark:border-white/[0.08] [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-black/20 dark:[&::-webkit-scrollbar-thumb]:bg-white/20">
      <AnimatePresence initial={false}>
        {paths.map((p) => {
          const on = p === active;
          const name = p.split("/").pop() || p;
          return (
            <motion.div
              key={p}
              data-tab={p}
              layout={!reduce}
              initial={reduce ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, width: 0 }}
              transition={{ duration: reduce ? 0 : 0.18, ease: EASE }}
              onClick={() => onShow(p)}
              title={p}
              className={`group relative shrink-0 flex items-center gap-1.5 pl-3 pr-1.5 text-[12.5px] cursor-pointer select-none border-r border-black/10 dark:border-white/[0.06] transition-colors ${on ? "bg-white dark:bg-[#1e1e1e] text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"}`}
            >
              {on && <motion.span layoutId="studio-file-tab" className="absolute inset-x-0 top-0 h-[2px] bg-foreground/70" transition={{ duration: reduce ? 0 : 0.2, ease: EASE }} />}
              <span draggable onDragStart={(e) => dragFile(e, p)} className="flex items-center gap-1.5" title={`${p} (drag into the chat to mention it)`}>
                <FileBadge name={name} />
                <span className="max-w-[160px] truncate">{name}</span>
              </span>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onClose(p); }}
                className={`flex items-center justify-center size-5 rounded hover:bg-black/[0.08] dark:hover:bg-white/[0.1] transition-opacity ${on ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
                aria-label={`Close ${name}`}
              >
                <X className="size-3" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

// The open file's path; each part opens a card with that folder's files and folders, to open any other file
function PathBar({ path, projectName, tree, onOpen }: { path: string; projectName: string; tree: Node[]; onOpen: (p: string) => void }) {
  const reduce = useReducedMotion();
  const parts = path.split("/");
  const [menu, setMenu] = useState<{ dir: string; left: number } | null>(null);
  const [menuDirs, setMenuDirs] = useState<Set<string>>(new Set());
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => { if (!barRef.current?.contains(e.target as globalThis.Node)) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null); };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", away); window.removeEventListener("keydown", esc); };
  }, [menu]);
  useEffect(() => { setMenu(null); }, [path]);

  // The folders along the open file's path start open inside the card
  const openAt = (dir: string, el: HTMLElement) => {
    const box = barRef.current?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const next = new Set<string>();
    for (let i = 1; i < parts.length; i++) next.add(parts.slice(0, i).join("/"));
    setMenuDirs(next);
    setMenu((m) => (m?.dir === dir ? null : { dir, left: box ? Math.max(0, r.left - box.left - 6) : 0 }));
  };
  const childrenOf = (dir: string): Node[] => {
    if (!dir) return tree;
    let nodes = tree;
    for (const name of dir.split("/")) {
      const next = nodes.find((n) => n.dir && n.name === name);
      if (!next) return [];
      nodes = next.children;
    }
    return nodes;
  };
  const toggle = (p: string) => setMenuDirs((s) => { const next = new Set(s); if (next.has(p)) next.delete(p); else next.add(p); return next; });
  const segments = [{ label: projectName, dir: "" }, ...parts.map((name, i) => ({ label: name, dir: i === parts.length - 1 ? parts.slice(0, i).join("/") : parts.slice(0, i + 1).join("/") }))];
  const noSets = useMemo(() => new Set<string>(), []);

  return (
    <div ref={barRef} className="relative shrink-0 flex items-center gap-0.5 h-8 px-2 text-[12px] text-muted-foreground overflow-x-auto overflow-y-visible whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {segments.map((seg, i) => (
        <span key={i} className="flex items-center gap-0.5 shrink-0">
          {i > 0 && <ChevronRight className="size-3 shrink-0 opacity-50" />}
          <button
            type="button"
            onClick={(e) => openAt(seg.dir, e.currentTarget)}
            className={`flex items-center gap-1 h-6 px-1.5 rounded transition-colors ${i === segments.length - 1 ? "text-foreground" : ""} ${menu?.dir === seg.dir && menu ? "bg-black/[0.06] dark:bg-white/[0.08] text-foreground" : "hover:text-foreground hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"}`}
          >
            {i === segments.length - 1 ? <FileBadge name={seg.label} /> : i > 0 ? <Folder className="size-3.5 opacity-70" /> : null}
            <span>{seg.label}</span>
          </button>
        </span>
      ))}
      {menu && createPortal(
        <AnimatePresence>
          <motion.div
            key={menu.dir}
            initial={reduce ? false : { opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: reduce ? 0 : 0.16, ease: EASE }}
            onPointerDown={(e) => e.stopPropagation()}
            style={(() => { const r = barRef.current?.getBoundingClientRect(); return { position: "fixed" as const, top: (r?.bottom || 0) + 4, left: Math.min((r?.left || 0) + menu.left, window.innerWidth - 300) }; })()}
            className="z-[150] w-[280px] max-h-[360px] overflow-y-auto rounded-lg border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#1e1e1e] shadow-2xl p-1 chat-scrollbar"
          >
            {childrenOf(menu.dir).length
              ? <Tree nodes={childrenOf(menu.dir)} depth={0} openDirs={menuDirs} toggleDir={toggle} openFile={(p) => { onOpen(p); setMenu(null); }} current={path} writing={noSets} changed={noSets} />
              : <p className="px-2.5 py-2 text-[12px] text-muted-foreground">Nothing in this folder.</p>}
          </motion.div>
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

// The colouring files of an older Classgrid version are gone after an update: this tab needs a refresh
const isOldVersion = (e: unknown) => /dynamically imported module|Importing a module script failed|MIME type|Failed to load module script|Loading chunk/i.test(String((e as Error)?.message || e));

// A markdown file as a page to read. A link to another file of the project opens it here; a web address opens in a
// new window, never in the app's own window.
// (pictures of a cloud project's markdown pages, read once from the server: project and path -> the picture's address)
const cloudPictures = new Map<string, Promise<string | null>>();
function MarkdownPage({ text, path, onOpen, folder, projectId, findRe, found, onFound }: { text: string; path: string; onOpen: (path: string) => void; folder?: string | null; projectId: string } & FindProps) {
  // A path written in the page ("./logo.png", "../docs/a.md", "/README.md") as a path of the project; ".." never
  // leaves the project
  const inProject = (rel: string): string | null => {
    const base = /^[\\/]/.test(rel) ? [] : path.split("/").slice(0, -1);
    for (const piece of rel.split(/[\\/]+/)) { if (piece === "..") base.pop(); else if (piece && piece !== ".") base.push(piece); }
    return base.length ? base.join("/") : null;
  };
  // A picture inside the page is read from the project: its folder on this computer, or the server for a cloud project
  const pictureUrl = (rel: string): string | null | Promise<string | null> => {
    const p = inProject(rel);
    if (!p) return null;
    if (folder) {
      const d = (window as unknown as { classgridDesktop?: { fileUrl?: (f: string) => string } }).classgridDesktop;
      return d?.fileUrl ? d.fileUrl(`${folder.replace(/[\\/]+$/, "")}\\${p.replace(/\//g, "\\")}`) : null;
    }
    const key = `${projectId}:${p}`;
    let got = cloudPictures.get(key);
    if (!got) {
      got = fetchWithRescue(`${backendUrl}/api/ide/projects/${projectId}/raw?path=${encodeURIComponent(p)}`, { credentials: "include" })
        .then(async (res) => (res.ok ? URL.createObjectURL(await res.blob()) : null))
        .catch(() => null);
      cloudPictures.set(key, got);
      got.then((u) => { if (!u) cloudPictures.delete(key); });
    }
    return got;
  };
  // Words selected on the page can be commented on or quoted, as in the code view: every part of the page knows the
  // lines of the file it was written on (data-ls / data-le, StudioMarkdownBody), so the note is about those lines
  const reduce = useReducedMotion();
  const boxRef = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => text.split("\n"), [text]);
  const [sel, setSel] = useState<{ start: number; end: number; top: number; left: number } | null>(null);
  const [draft, setDraft] = useState<{ start: number; end: number; top: number; text: string } | null>(null);
  useEffect(() => {
    const onChange = () => { const s = window.getSelection(); if (!s || s.isCollapsed) setSel(null); };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, []);
  const linesAt = (node: globalThis.Node) => {
    const el = (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest<HTMLElement>("[data-ls]");
    if (!el || !boxRef.current?.contains(el)) return null;
    const s = Number(el.dataset.ls), e = Number(el.dataset.le);
    return s > 0 && e >= s ? { s, e } : null;
  };
  const readSelection = () => {
    const s = window.getSelection();
    const box = boxRef.current;
    if (!s || s.isCollapsed || !s.rangeCount || !box || !s.toString().trim()) { setSel(null); return; }
    const range = s.getRangeAt(0);
    const a = linesAt(range.startContainer);
    const b = linesAt(range.endContainer);
    if (!a && !b) { setSel(null); return; }
    const start = (a || b)!.s;
    let end = (b || a)!.e;
    // (the selection stops at the very start of the next part: that part is not in it)
    if (a && b && range.endOffset === 0 && range.endContainer !== range.startContainer && b.s > start) end = b.s - 1;
    end = Math.min(Math.max(start, end), rows.length);
    while (end > start && !(rows[end - 1] || "").trim()) end -= 1;
    const r = range.getBoundingClientRect();
    const bx = box.getBoundingClientRect();
    const above = r.top - bx.top + box.scrollTop - 34;
    setSel({
      start,
      end,
      top: above < box.scrollTop ? r.bottom - bx.top + box.scrollTop + 4 : above,
      left: Math.min(Math.max(r.left - bx.left + box.scrollLeft, box.scrollLeft + 8), box.scrollLeft + Math.max(box.clientWidth - 190, 8)),
    });
  };
  const codeOf = (start: number, end: number) => rows.slice(start - 1, end).join("\n");
  const quote = () => {
    if (!sel) return;
    addCodeNote({ kind: "quote", path, startLine: sel.start, endLine: sel.end, text: "", code: codeOf(sel.start, sel.end), projectId });
    setSel(null);
    window.getSelection()?.removeAllRanges();
  };
  const quoteRef = useRef(quote);
  quoteRef.current = quote;
  useEffect(() => {
    if (!sel) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "l") { e.preventDefault(); quoteRef.current(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel]);
  const startComment = () => {
    if (!sel) return;
    setDraft({ start: sel.start, end: sel.end, top: sel.top + 34, text: "" });
    setSel(null);
    window.getSelection()?.removeAllRanges();
  };
  const addComment = () => {
    if (!draft || !draft.text.trim()) return;
    addCodeNote({ kind: "comment", path, startLine: draft.start, endLine: draft.end, text: draft.text.trim(), code: codeOf(draft.start, draft.end), projectId });
    setDraft(null);
  };
  // "Search": the bar's words are looked for in the words the page shows, and every place is marked. The page fills
  // in after it opens (code is coloured, charts and pictures come), so the places are read again then, and the person
  // stays on the one they were at (`again`).
  const [places, setPlaces] = useState(NO_PLACES);
  useEffect(() => {
    const root = boxRef.current?.querySelector<HTMLElement>("article");
    if (!findRe || !root) { setPlaces(NO_PLACES); return; }
    let timer = 0;
    const read = (again: boolean) => { timer = 0; setPlaces({ ...rangesInPage(root, findRe, FIND_MOST), again }); };
    read(false);
    const watch = new MutationObserver(() => { if (!timer) timer = window.setTimeout(() => read(true), 150); });
    watch.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["open"] });
    return () => { watch.disconnect(); if (timer) clearTimeout(timer); };
  }, [findRe, text]);
  const placeAt = found.of === places.ranges ? found.at : -1;
  const lastPlace = useRef(0);
  if (placeAt >= 0) lastPlace.current = placeAt;
  const placeShown = useRef<Range | null>(null); // the place the page was last moved to
  useLayoutEffect(() => {
    const { ranges, more, again } = places;
    const box = boxRef.current;
    let start = 0;
    if (again) {
      start = Math.min(lastPlace.current, Math.max(ranges.length - 1, 0));
      placeShown.current = ranges[start] || null; // (the page only filled in: it is not moved)
    } else if (box && ranges.length) {
      // the first place at or below the top of what is in view (the places are in the page's order)
      const top = box.getBoundingClientRect().top;
      let lo = 0, hi = ranges.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (ranges[mid]!.getBoundingClientRect().bottom <= top) lo = mid + 1; else hi = mid; }
      start = lo < ranges.length ? lo : 0;
    }
    onFound(ranges, ranges.length, more, start);
  }, [places, onFound]);
  useLayoutEffect(() => {
    const { ranges } = places;
    const box = boxRef.current;
    if (!box || !ranges.length) { clearFind(); return; }
    const now = placeAt >= 0 ? ranges[placeAt] || null : null;
    paintFind(now ? ranges.filter((r) => r !== now) : ranges, now);
    if (now && placeShown.current !== now) { showRange(box, now); placeShown.current = now; }
  }, [places, placeAt]);
  useLayoutEffect(() => () => clearFind(), []);
  const smallBtn = "h-7 px-3 rounded-md border border-border text-[12px] text-foreground hover:bg-secondary transition-colors disabled:opacity-50 disabled:pointer-events-none";
  return (
    <div ref={boxRef} data-md-page onMouseUp={readSelection} className="relative flex-1 min-h-0 overflow-auto bg-white dark:bg-[#1e1e1e] px-8 py-6">
      <StudioMarkdownBody text={text} mdx={/\.mdx$/i.test(path)} onOpenFile={(rel) => { const p = inProject(rel); if (p) onOpen(p); }} pictureUrl={pictureUrl} />
      {/* The small bar over selected words, the same as over selected lines in the code view */}
      <AnimatePresence>
        {sel && (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
            transition={{ duration: reduce ? 0 : 0.14, ease: EASE }}
            onMouseDown={(ev) => ev.preventDefault()}
            onMouseUp={(ev) => ev.stopPropagation()}
            className="absolute z-20 flex items-center gap-0.5 p-0.5 rounded-lg border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#252526] shadow-lg font-sans text-[12px]"
            style={{ top: sel.top, left: sel.left }}
          >
            <button type="button" onClick={startComment} className="flex items-center gap-1.5 h-7 px-2 rounded-md text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors">
              <MessageSquare className="size-3.5" /> Comment
            </button>
            <button type="button" onClick={quote} title="Quote (Ctrl+L)" className="flex items-center gap-1.5 h-7 px-2 rounded-md text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors">
              <Quote className="size-3.5" /> Quote
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      {draft && (
        <div
          onMouseUp={(ev) => ev.stopPropagation()}
          className="absolute z-20 left-8 right-8 max-w-[640px] rounded-lg border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#252526] shadow-lg p-2 font-sans text-[13px] leading-normal flex flex-col gap-2"
          style={{ top: draft.top }}
        >
          <textarea
            data-no-ring
            autoFocus
            rows={3}
            value={draft.text}
            placeholder="Leave a comment"
            onChange={(ev) => setDraft({ ...draft, text: ev.target.value })}
            onKeyDown={(ev) => {
              if (ev.key === "Escape") setDraft(null);
              if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); addComment(); }
            }}
            className="w-full resize-none rounded-md border border-black/10 dark:border-white/[0.1] bg-transparent px-2 py-1.5 text-[13px] outline-none focus:border-black/25 dark:focus:border-white/20 placeholder:text-muted-foreground"
          />
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={() => setDraft(null)} className={smallBtn}>Cancel</button>
            <button type="button" onClick={addComment} disabled={!draft.text.trim()} className={smallBtn}>Add Comment</button>
          </div>
        </div>
      )}
    </div>
  );
}

function CodeView({ file, projectId, findRe, found, onFound }: { file: OpenFile; projectId: string } & FindProps) {
  const reduce = useReducedMotion();
  // Shiki colours code with VS Code's own rules and its Dark+ / Light+ themes; it loads only when a file opens
  const [oldVersion, setOldVersion] = useState(false);
  const theme = useShikiTheme(); // (coloured again when light / dark mode switches)
  const textRows = useMemo(() => (file.content === undefined ? [] : file.content.split("\n")), [file.content]);
  const lines = textRows.length;
  const some = lines > 2000;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 800, row: 20 });
  const from = file.startLine || 0;
  const to = file.endLine || file.startLine || 0;

  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (!box || !some) return;
    let frame = 0;
    let hidden = false;
    let lastTop = 0;
    const read = () => {
      frame = 0;
      if (!box.clientHeight) { hidden = true; return; }
      if (hidden) { hidden = false; if (box.scrollTop !== lastTop) box.scrollTop = lastTop; }
      lastTop = box.scrollTop;
      const row = box.querySelector<HTMLElement>("[data-row]")?.offsetHeight || 20;
      setView((v) => (v.top === box.scrollTop && v.height === box.clientHeight && v.row === row ? v : { top: box.scrollTop, height: box.clientHeight, row }));
    };
    const later = () => { if (!frame) frame = requestAnimationFrame(read); };
    read();
    box.addEventListener("scroll", later, { passive: true });
    const watch = new ResizeObserver(later);
    watch.observe(box);
    return () => { box.removeEventListener("scroll", later); watch.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, [some, file.content]);

  useEffect(() => {
    const box = scrollRef.current;
    if (!from || !box) return;
    // 20px a line (12.5px text, 1.6 line height); comment boxes above the line push it down
    const chunk = [...box.querySelectorAll<HTMLElement>("[data-chunk]")].reverse().find((el) => Number(el.dataset.chunk) <= from);
    const top = chunk ? chunk.offsetTop + (from - Number(chunk.dataset.chunk)) * 20 : 8 + (from - 1) * 20;
    box.scrollTop = Math.max(0, top - 68);
  }, [from, file.content]);

  const [coloured, setColoured] = useState<{ lines: string[]; for: string; open: string } | null>(null);
  useEffect(() => {
    if (file.content === undefined) return;
    let off = false;
    const key = `${theme}:${file.path}`;
    const code = file.content.replace(/\r\n/g, "\n");
    if (some || file.content.length > 300_000) {
      const got: string[] = [];
      shikiLangForFile(file.path)
        .then((lang) => lang === "text" ? undefined : shikiLinesInPieces(code, lang, theme, (at, piece) => {
          for (let n = 0; n < piece.length; n++) got[at + n] = piece[n]!;
          setColoured({ lines: got.slice(), for: key, open: `<pre class="shiki ${theme}" style="background-color:transparent;color:inherit"><code>` });
        }, () => off))
        .catch((e) => { if (isOldVersion(e) && !off) setOldVersion(true); });
      return () => { off = true; };
    }
    shikiLangForFile(file.path)
      .then((lang) => (lang === "text" ? null : shikiLines(code, lang, theme)))
      .then((block) => { if (!off && block) setColoured({ lines: block.lines, for: key, open: `<pre class="shiki ${theme}" style="background-color:transparent;color:inherit"><code>` }); })
      .catch((e) => { if (isOldVersion(e) && !off) setOldVersion(true); });
    return () => { off = true; };
  }, [file.content, file.path, theme, some]);
  
  const shiki = coloured && coloured.for === `${theme}:${file.path}` && (some || coloured.lines.length === lines) ? { open: coloured.open, rows: coloured.lines } : null;

  // Comments and quotes: select lines, then Comment (a box under them) or Quote (a chip above the chat input, also Ctrl+L)
  const allNotes = useCodeNotes();
  const comments = useMemo(() => allNotes.filter((n) => n.kind === "comment" && n.path === file.path), [allNotes, file.path]);
  const [sel, setSel] = useState<{ start: number; end: number; top: number; left: number } | null>(null);
  const [draft, setDraft] = useState<{ start: number; end: number; text: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [viewW, setViewW] = useState(0);
  useEffect(() => { setSel(null); setDraft(null); setEditing(null); }, [file.path]);
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const ro = new ResizeObserver(() => setViewW(box.clientWidth));
    ro.observe(box);
    return () => ro.disconnect();
  }, [file.loading, file.error, file.binary, file.image]);
  useEffect(() => {
    const onChange = () => { const s = window.getSelection(); if (!s || s.isCollapsed) setSel(null); };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, []);
  // The line a selection edge is on (counted from the start of its block of lines)
  const lineAt = (node: globalThis.Node, offset: number, end = false) => {
    const el = (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest<HTMLElement>("[data-code-start]");
    if (!el || !scrollRef.current?.contains(el)) return null;
    const range = document.createRange();
    range.setStart(el, 0);
    range.setEnd(node, offset);
    const text = range.toString();
    let n = Number(el.dataset.codeStart) + text.split("\n").length - 1;
    if (end && (text === "" || text.endsWith("\n"))) n -= 1; // the selection stops at the very start of a line
    return n;
  };
  const readSelection = () => {
    const s = window.getSelection();
    const box = scrollRef.current;
    if (!s || s.isCollapsed || !s.rangeCount || !box) { setSel(null); return; }
    const range = s.getRangeAt(0);
    const start = lineAt(range.startContainer, range.startOffset);
    const end = lineAt(range.endContainer, range.endOffset, true);
    if (!start || !end) { setSel(null); return; }
    const r = range.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const above = r.top - b.top + box.scrollTop - 34;
    setSel({
      start,
      end: Math.max(start, end),
      top: above < box.scrollTop ? r.bottom - b.top + box.scrollTop + 4 : above,
      left: Math.min(Math.max(r.left - b.left + box.scrollLeft, box.scrollLeft + 8), box.scrollLeft + box.clientWidth - 190),
    });
  };
  const codeOf = (start: number, end: number) => textRows.slice(start - 1, end).join("\n");
  const startComment = () => {
    if (!sel) return;
    setDraft({ start: sel.start, end: sel.end, text: "" });
    setSel(null);
    window.getSelection()?.removeAllRanges();
  };
  const quote = () => {
    if (!sel) return;
    addCodeNote({ kind: "quote", path: file.path, startLine: sel.start, endLine: sel.end, text: "", code: codeOf(sel.start, sel.end), projectId });
    setSel(null);
    window.getSelection()?.removeAllRanges();
  };
  const quoteRef = useRef(quote);
  quoteRef.current = quote;
  useEffect(() => {
    if (!sel) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "l") { e.preventDefault(); quoteRef.current(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel]);
  const addComment = () => {
    if (!draft || !draft.text.trim()) return;
    addCodeNote({ kind: "comment", path: file.path, startLine: draft.start, endLine: draft.end, text: draft.text.trim(), code: codeOf(draft.start, draft.end), projectId });
    setDraft(null);
  };
  const saveEdit = () => {
    if (!editing || !editing.text.trim()) return;
    updateCodeNote(editing.id, editing.text.trim());
    setEditing(null);
  };

  // The lines in blocks, with the comment boxes after the last line of the lines they are on
  const at = (n: number) => Math.min(Math.max(n, 1), Math.max(lines, 1));
  const zones = new Map<number, { notes: CodeNote[]; draft: boolean }>();
  for (const n of comments) {
    const z = zones.get(at(n.endLine)) || { notes: [], draft: false };
    z.notes.push(n);
    zones.set(at(n.endLine), z);
  }
  if (draft) zones.set(at(draft.end), { notes: zones.get(at(draft.end))?.notes || [], draft: true });
  const chunks: [number, number][] = [];
  let next = 1;
  for (const end of [...zones.keys()].sort((a, b) => a - b)) { chunks.push([next, end]); next = end + 1; }
  if (next <= lines || !chunks.length) chunks.push([next, lines]);
  // The selected lines stay marked (while the bar is open, while writing the comment, and quoted lines until sent)
  const marks = [
    ...comments.map((n) => ({ s: n.startLine, e: at(n.endLine), soft: true })),
    ...allNotes.filter((n) => n.kind === "quote" && n.path === file.path).map((n) => ({ s: n.startLine, e: at(n.endLine), soft: true })),
    ...(sel ? [{ s: sel.start, e: sel.end, soft: false }] : []),
    ...(draft ? [{ s: draft.start, e: draft.end, soft: false }] : []),
    ...(from > 0 ? [{ s: from, e: to, soft: false }] : []),
  ];
  const gutterW = `calc(${String(lines).length}ch + 1.75rem)`;

  // "Search": the bar's words are looked for in the file's own lines (a long file has only the lines near the view on
  // the page), and the places that are on the page are marked. It starts at the first place at or below the top of
  // the view.
  const { matches: findMatches, more: findMore } = useMemo(() => (findRe ? findInLines(textRows, findRe) : NO_LINES), [findRe, textRows]);
  const findAt = found.of === findMatches ? found.at : -1;
  useLayoutEffect(() => {
    const box = scrollRef.current;
    let start = box && findMatches.length ? firstMatchFrom(findMatches, Math.floor(box.scrollTop / 20)) : 0;
    if (start >= findMatches.length) start = 0;
    onFound(findMatches, findMatches.length, findMore, start);
  }, [findMatches, findMore, onFound]);
  const findShown = useRef<LineMatch | null>(null); // the place the view was last moved to
  const chunkKey = chunks.map(([s, e]) => `${s}-${e}`).join(",");
  const nearView = some ? view : null; // (a long file draws other lines as it is scrolled: they are marked then)
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (!box || !findMatches.length) { clearFind(); return; }
    const all: Range[] = [];
    let now: Range | null = null;
    for (const block of box.querySelectorAll<HTMLElement>("[data-code-start]")) {
      const first = Number(block.dataset.codeStart) - 1;
      const got = rangesInCode(block, first, findMatches, firstMatchFrom(findMatches, first), findAt);
      for (const r of got.all) all.push(r);
      if (got.now) now = got.now;
    }
    paintFind(all, now);
    const m = findAt >= 0 ? findMatches[findAt] : undefined;
    if (!m || findShown.current === m) return;
    // Its line first, by counting (20px a line, as above: in a long file the line may not be on the page yet; this
    // runs again once the view has drawn it), then the place inside the line
    const line = m.line + 1;
    const chunk = [...box.querySelectorAll<HTMLElement>("[data-chunk]")].reverse().find((el) => Number(el.dataset.chunk) <= line);
    const top = chunk ? chunk.offsetTop + (line - Number(chunk.dataset.chunk)) * 20 : 8 + (line - 1) * 20;
    if (top < box.scrollTop + 8 || top + 20 > box.scrollTop + box.clientHeight - 8) box.scrollTop = Math.max(0, top - box.clientHeight / 3);
    if (now) { showRange(box, now, box.querySelector<HTMLElement>("[data-gutter]")?.offsetWidth || 0); findShown.current = m; }
  }, [findMatches, findAt, coloured, theme, nearView, chunkKey, file.content, file.path, file.loading, file.error]);
  useLayoutEffect(() => () => clearFind(), []);

  const smallBtn = "h-7 px-3 rounded-md border border-border text-[12px] text-foreground hover:bg-secondary transition-colors disabled:opacity-50 disabled:pointer-events-none";
  const textBtn = "h-7 px-2.5 rounded-md text-[12px] text-muted-foreground hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors";
  const card = "max-w-[640px] rounded-lg border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#252526] shadow-sm p-2 font-sans text-[13px] leading-normal flex flex-col gap-2";
  const textarea = "w-full resize-none rounded-md border border-black/10 dark:border-white/[0.1] bg-transparent px-2 py-1.5 text-[13px] outline-none focus:border-black/25 dark:focus:border-white/20 placeholder:text-muted-foreground";

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {oldVersion && (
        <div className="shrink-0 flex items-center gap-3 px-4 py-2 border-b border-border text-[12.5px] text-muted-foreground">
          <span className="flex-1 min-w-0">Classgrid was updated. Refresh to see the code in colour.</span>
          <button onClick={() => window.location.reload()} className="shrink-0 h-7 px-3 rounded-md border border-border text-foreground hover:bg-secondary transition-colors">Refresh</button>
        </div>
      )}
      {file.loading ? (
        <div className="px-4 pt-2 flex flex-col gap-2">
          {[60, 80, 40, 70, 55].map((w, i) => <div key={i} className="h-3.5 rounded bg-black/[0.06] dark:bg-white/[0.06] animate-pulse" style={{ width: `${w}%` }} />)}
        </div>
      ) : file.error ? (
        <p className="px-4 py-3 text-[13px] text-muted-foreground">{file.error}</p>
      ) : file.image && file.data ? (
        // A picture: shown as it is, on a light checkerboard so see-through parts are visible
        <div className="flex-1 min-h-0 overflow-auto flex flex-col items-center justify-center gap-3 p-6 bg-white dark:bg-[#1e1e1e]">
          <div className="max-w-full rounded-md border border-border bg-[length:16px_16px] bg-[linear-gradient(45deg,#0000000d_25%,transparent_25%,transparent_75%,#0000000d_75%),linear-gradient(45deg,#0000000d_25%,transparent_25%,transparent_75%,#0000000d_75%)] [background-position:0_0,8px_8px] dark:bg-[linear-gradient(45deg,#ffffff0d_25%,transparent_25%,transparent_75%,#ffffff0d_75%),linear-gradient(45deg,#ffffff0d_25%,transparent_25%,transparent_75%,#ffffff0d_75%)]">
            {/* Click it to open the same image viewer as the rest of Classgrid */}
            <DocsImageViewer
              images={[{ id: file.path, src: `data:${file.mime};base64,${file.data}`, alt: file.path.split("/").pop() || "Picture" }]}
              renderThumbnails={(imgs, openImage) => (
                <img src={imgs[0]!.src} alt={imgs[0]!.alt} onClick={(e) => openImage(imgs[0]!, e)} className="block max-w-full max-h-[70vh] object-contain cursor-zoom-in" />
              )}
            />
          </div>
          {typeof file.size === "number" && <p className="text-[12px] text-muted-foreground">{file.size < 1024 ? `${file.size} B` : file.size < 1048576 ? `${(file.size / 1024).toFixed(1)} KB` : `${(file.size / 1048576).toFixed(1)} MB`}</p>}
        </div>
      ) : file.binary ? (
        <p className="px-4 py-3 text-[13px] text-muted-foreground">{typeof file.size === "number" && file.size > 8 * 1024 * 1024 ? "This picture is too big to show here." : "This file can't be shown as text."}</p>
      ) : (
        <div ref={scrollRef} onMouseUp={readSelection} className="relative flex-1 min-h-0 overflow-auto bg-white dark:bg-[#1e1e1e] font-mono text-[12.5px] leading-[1.6]">
          <div className="min-w-max py-2">
            {chunks.map(([s, e]) => {
              const zone = zones.get(e);
              // A long file (over 2,000 lines) puts only the lines near the view on the page; the lines above and below
              // are empty room of the same height (20px a line), so the scroll bar, the marks and the comment boxes stay
              // where they were. Until 2026-12-09 every line was on the page and a big file lagged the whole app.
              const winFirst = Math.max(1, Math.floor(view.top / 20) - 60);
              const winLast = Math.ceil((view.top + view.height) / 20) + 60;
              const vs = some ? Math.max(s, winFirst) : s;
              const ve = some ? Math.min(e, winLast) : e;
              const off = vs > ve; // (none of this block's lines are near the view)
              // (a long file is coloured a piece at a time from the top: a block shows coloured once all its lines are)
              const colourOk = !!shiki && (!some || shiki.rows.length >= ve);
              return (
                <Fragment key={s}>
                  <div data-chunk={s} className="relative flex" style={some ? (off ? { height: (e - s + 1) * 20 } : { paddingTop: (vs - s) * 20, paddingBottom: (e - ve) * 20 }) : undefined}>
                    {!off && <>
                    {marks.filter((m) => m.e >= s && m.s <= e).map((m, i) => (
                      <div key={i} aria-hidden className={`pointer-events-none absolute left-0 right-0 ${m.soft ? "bg-[#264f78]/[0.12] dark:bg-[#264f78]/25" : "bg-[#264f78]/25 dark:bg-[#264f78]/40"}`} style={{ top: (Math.max(m.s, s) - s) * 20, height: (Math.min(m.e, e) - Math.max(m.s, s) + 1) * 20 }} />
                    ))}
                    <div data-gutter className="sticky left-0 shrink-0 pl-3 pr-4 text-right text-[#237893] dark:text-[#6e7681] select-none bg-white dark:bg-[#1e1e1e]" style={{ minWidth: gutterW }}>
                      {Array.from({ length: Math.max(ve - vs + 1, 0) }, (_, i) => <div key={vs + i} className={from && vs + i >= from && vs + i <= to ? "text-foreground" : undefined}>{vs + i}</div>)}
                    </div>
                    {colourOk
                      ? <div data-code-start={vs} className="pr-6 [&_pre]:!bg-transparent [&_pre]:!m-0 [&_pre]:!p-0 [&_pre]:whitespace-pre [&_code]:font-mono" dangerouslySetInnerHTML={{ __html: `${shiki!.open}${shiki!.rows.slice(vs - 1, ve).join("\n")}</code></pre>` }} />
                      : <pre data-code-start={vs} className="pr-6 whitespace-pre text-foreground/90">{chunks.length === 1 && !some ? file.content : textRows.slice(vs - 1, ve).join("\n")}</pre>}
                    </>}
                  </div>
                  {zone && (
                    <div className="sticky left-0 flex flex-col gap-1.5 py-1.5 pr-3" style={{ width: viewW || undefined, paddingLeft: gutterW }}>
                      {zone.notes.map((n) => (
                        <div key={n.id} className={card}>
                          {editing?.id === n.id ? (
                            <>
                              <textarea
                                data-no-ring
                                autoFocus
                                rows={3}
                                value={editing.text}
                                onChange={(ev) => setEditing({ id: n.id, text: ev.target.value })}
                                onKeyDown={(ev) => {
                                  if (ev.key === "Escape") setEditing(null);
                                  if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); saveEdit(); }
                                }}
                                className={textarea}
                              />
                              <div className="flex justify-end gap-1.5">
                                <button type="button" onClick={() => setEditing(null)} className={smallBtn}>Cancel</button>
                                <button type="button" onClick={saveEdit} disabled={!editing.text.trim()} className={smallBtn}>Save Comment</button>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="flex items-start gap-2 px-1 pt-0.5">
                                <MessageSquare className="size-3.5 mt-[3px] shrink-0 text-muted-foreground" />
                                <div className="min-w-0 flex-1">
                                  <span className="block text-[11px] text-muted-foreground font-mono">{lineLabel(n)}</span>
                                  <p className="text-foreground whitespace-pre-wrap break-words">{n.text}</p>
                                </div>
                              </div>
                              <div className="flex justify-end gap-0.5">
                                <button type="button" onClick={() => setEditing({ id: n.id, text: n.text })} className={textBtn}>Edit</button>
                                <button type="button" onClick={() => removeCodeNote(n.id)} className={textBtn}>Delete</button>
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                      {zone.draft && draft && (
                        <div className={card}>
                          <textarea
                            data-no-ring
                            autoFocus
                            rows={3}
                            value={draft.text}
                            placeholder="Leave a comment"
                            onChange={(ev) => setDraft({ ...draft, text: ev.target.value })}
                            onKeyDown={(ev) => {
                              if (ev.key === "Escape") setDraft(null);
                              if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); addComment(); }
                            }}
                            className={textarea}
                          />
                          <div className="flex justify-end gap-1.5">
                            <button type="button" onClick={() => setDraft(null)} className={smallBtn}>Cancel</button>
                            <button type="button" onClick={addComment} disabled={!draft.text.trim()} className={smallBtn}>Add Comment</button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </Fragment>
              );
            })}
          </div>
          {/* The small bar over selected lines */}
          <AnimatePresence>
            {sel && (
              <motion.div
                initial={reduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
                transition={{ duration: reduce ? 0 : 0.14, ease: EASE }}
                onMouseDown={(ev) => ev.preventDefault()}
                onMouseUp={(ev) => ev.stopPropagation()}
                className="absolute z-20 flex items-center gap-0.5 p-0.5 rounded-lg border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#252526] shadow-lg font-sans text-[12px]"
                style={{ top: sel.top, left: sel.left }}
              >
                <button type="button" onClick={startComment} className="flex items-center gap-1.5 h-7 px-2 rounded-md text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors">
                  <MessageSquare className="size-3.5" /> Comment
                </button>
                <button type="button" onClick={quote} title="Quote (Ctrl+L)" className="flex items-center gap-1.5 h-7 px-2 rounded-md text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors">
                  <Quote className="size-3.5" /> Quote
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          {file.truncated && <p className="px-4 pb-3 text-[12px] text-muted-foreground">Only the first 1 MB is shown.</p>}
        </div>
      )}
    </div>
  );
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex-1 flex items-center justify-center px-6">
      <div className="max-w-sm text-center flex flex-col items-center gap-2">
        <div className="flex items-center justify-center size-12 rounded-full border border-border">
          <FolderOpen className="size-5 text-muted-foreground" />
        </div>
        <p className="text-base font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}
