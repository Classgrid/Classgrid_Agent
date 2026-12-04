// Studio Mode's project picker above the chat input. The projects are the same ones as Project Mode, so a project
// made in either mode shows in both. A new project can start with a GitHub repo or without one.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronRight, Cloud, Folder, FolderOpen, FolderPlus, HardDriveDownload, FolderX, Laptop, Link2, Pencil, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/marketing_ui/dialog";
import { DangerConfirmDialog } from "@/components/marketing_ui/danger-confirm-dialog";
import { fetchWithRescue } from "@/lib/rescue";
import { CONVERSATIONS_LABEL } from "@/lib/conversations";
import { ProjectPlaceSwitch } from "./ProjectPlaceSwitch";
import { forgetProject, getCopyOnThisComputer, saveProjectList, thisComputerCopy, type LocalCopy } from "../utils/projectCopies";
import { Spinner } from "@/components/marketing_ui/spinner";

const backendUrl = import.meta.env.VITE_API_URL || "https://api.classgrid.in";
const PICK_KEY = "cg_project_open"; // the same open project as Project Mode: both views always show one project
const EASE = [0.22, 1, 0.36, 1] as const;

type Project = { id: string; name: string; repo: string | null; logo?: string | null; updatedAt: string; location?: "cloud" | "local"; localPath?: string | null; localCopies?: LocalCopy[]; mastero?: boolean; masteroPending?: boolean };
type Repo = { fullName: string; private: boolean };

async function api(path: string, init?: RequestInit) {
  // A server that never answers (restarting, bad network) used to leave the spinner turning for ever: 25 seconds, then
  // the call fails like any other and the button is usable again
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 25000);
  try {
    const res = await fetchWithRescue(`${backendUrl}/api/ide${path}`, {
      credentials: "include",
      ...init,
      signal: abort.signal,
      headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  } catch (err) {
    const timedOut = (err as Error)?.name === "AbortError";
    return { res: { ok: false, status: 0 } as Response, data: { error: timedOut ? "The server didn't answer. Please try again." : "Couldn't reach the server." } };
  } finally {
    clearTimeout(timer);
  }
}

const LIST_KEY = "cg_studio_projects";

// Classgrid desktop app only: a folder on this computer becomes a project whose tools run here (the local runner)
// Desktop app: a project with a folder on this computer (a folder project, or a cloud project downloaded here)
const onThisPc = (p: NonNullable<Parameters<typeof thisComputerCopy>[0]>) => p.location === "local" || !!thisComputerCopy(p);
// A long folder path keeps its start and its last folder visible: C:\Users\nikhi\OneDrive\Do…\classgrid_marketting
const shortPath = (name: string) => {
  if (name.length <= 44 || !/[\\/]/.test(name)) return name;
  const last = name.split(/[\\/]/).filter(Boolean).pop() || "";
  return name.slice(0, Math.max(12, 42 - last.length)) + "…\\" + last;
};
// The list shows only the folder's name (C:\gridx is "gridx"); the This PC box shows the whole path
const folderName = (name: string) => name.split(/[\\/]/).filter(Boolean).pop() || name;
// Website: folder projects (This PC) are never listed; they live only in the desktop app
const onlineOnly = <T extends { location?: "cloud" | "local" }>(list: T[] | null) => (list || []).filter((p) => desktopApp?.isDesktop || p.location !== "local");
const LIST_W = 288;
const SIDE_W = 320;
const desktopApp = (window as any).classgridDesktop as { isDesktop?: boolean; pickFolder?: () => Promise<string | null>; cloneRepo?: (repo: string) => Promise<{ folder?: string; error?: string } | null> } | undefined;
export async function openLocalFolder(picked?: string): Promise<Project | null> {
  const folder = picked || await desktopApp?.pickFolder?.();
  if (!folder) return null;
  const { res, data } = await api("/projects/local", { method: "POST", body: JSON.stringify({ localPath: folder }) });
  if (!res.ok || !data?.project) { toast.error(data?.error || "Couldn't open that folder"); return null; }
  const p = data.project;
  // Its place and Mastero state as the server says (a folder that is a Mastero project's copy here is that cloud
  // project, not a new folder project), never "local" by default
  return { id: String(p.id), name: p.name, repo: p.repo || null, logo: p.logo || null, updatedAt: p.updatedAt, location: p.location === "cloud" ? "cloud" : "local", localPath: p.localPath || null, localCopies: p.localCopies, mastero: !!p.mastero, masteroPending: !!p.masteroPending };
}

function readPick(): string | null {
  try { return sessionStorage.getItem(PICK_KEY) || localStorage.getItem(PICK_KEY); } catch { return null; }
}

// The last project list, shown at once while a fresh one loads (the server sorts it by the newest file edit, which is slow)
function readList(): Project[] | null {
  try {
    const list = JSON.parse(localStorage.getItem(LIST_KEY) || "null");
    return Array.isArray(list) ? list : null;
  } catch { return null; }
}

// Loads the projects and keeps the list for the next visit; null when it could not load
async function fetchProjects(): Promise<Project[] | null> {
  try {
    const { res, data } = await api("/projects");
    if (!res.ok) return null;
    const list: Project[] = data.projects || [];
    saveProjectList(list); // with each project's Mastero state, so no screen takes a Mastero project for a folder one
    return list;
  } catch { return null; }
}

// Opens a project in Studio: every picker, the pane and the left chat list follow it
export function openStudioProject(id: string | null) {
  try { id ? localStorage.setItem(PICK_KEY, id) : localStorage.removeItem(PICK_KEY); } catch { /* storage blocked */ }
  try { id ? sessionStorage.setItem(PICK_KEY, id) : sessionStorage.removeItem(PICK_KEY); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event("agent:refresh-sessions")); // the left list shows this project's chats
  window.dispatchEvent(new CustomEvent("studio:project-changed", { detail: { projectId: id } }));
}

// The right pane's Project tab: pick or switch the project, or make a new one (with or without a repo)
// Desktop app: download a cloud project's repo to a folder on this PC (git clone). It then shows under This PC with
// that folder's path
function useDownloadToPc(setProjects: (f: (list: Project[] | null) => Project[] | null) => void) {
  const [downloading, setDownloading] = useState<string | null>(null);
  const download = async (p: Project) => {
    if (downloading) return;
    setDownloading(p.id);
    try {
      const got = await getCopyOnThisComputer(p);
      if (!got) return;
      setProjects((list) => (list || []).map((x) => (x.id === p.id ? { ...x, ...(got as Project) } : x)));
      const path = thisComputerCopy(got)?.path;
      if (path) toast.success(`Downloaded ${p.repo} to ${path}`);
    } finally {
      setDownloading(null);
    }
  };
  return { downloading, download };
}
const downloadButton = (p: Project, downloading: string | null, download: (p: Project) => void) => (
  <button
    type="button"
    onClick={() => download(p)}
    disabled={!!downloading}
    title={`Download ${p.repo} to a folder on this PC`}
    aria-label="Download to this PC"
    className="shrink-0 flex items-center justify-center size-7 mr-1 rounded text-muted-foreground hover:text-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-50"
  >
    {downloading === p.id ? <Spinner className="size-3.5" /> : <HardDriveDownload className="size-3.5" />}
  </button>
);

export function StudioProjectChooser({ picked, onDone }: { picked: string | null; onDone?: () => void }) {
  const [projects, setProjects] = useState<Project[] | null>(readList);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  useEffect(() => { fetchProjects().then((list) => setProjects((old) => list || old || [])); }, []);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return onlineOnly(projects).filter((p) => !t || p.name.toLowerCase().includes(t) || (p.repo || "").toLowerCase().includes(t));
  }, [projects, q]);
  const pick = (id: string) => { if (id !== picked) openStudioProject(id); onDone?.(); };
  // Desktop app: This PC and Cloud are two lists, never one. A cloud project can be downloaded to a folder here
  const { downloading, download } = useDownloadToPc(setProjects);
  const sections = desktopApp?.isDesktop
    ? [{ key: "pc", label: "This PC", list: shown.filter(onThisPc) }, { key: "cloud", label: "Cloud", list: shown.filter((p) => !onThisPc(p)) }]
    : [{ key: "cloud", label: "", list: shown }];
  const row = (p: Project, side: string) => (
    <div key={p.id} className="group flex items-center rounded-md hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors duration-150">
      <button
        type="button"
        onClick={() => pick(p.id)}
        title={side === "pc" ? (p.location === "local" ? p.localPath : thisComputerCopy(p)?.path) || undefined : p.repo || undefined}
        className="flex-1 min-w-0 flex items-center gap-2.5 h-9 px-2 text-left text-[13px] text-foreground/85"
      >
        {p.logo ? <img src={p.logo} alt="" className="size-[15px] shrink-0 rounded object-cover" /> : <Folder className="size-[15px] shrink-0 text-muted-foreground" />}
        <span className="flex-1 min-w-0 truncate">{folderName(p.name)}</span>
        <span className="shrink-0 max-w-[55%] truncate text-[12px] text-muted-foreground">
          {side === "pc" ? shortPath((p.location === "local" ? p.localPath : thisComputerCopy(p)?.path) || p.name) : p.repo || "No repo"}
        </span>
        {p.id === picked && <Check className="size-3.5 shrink-0" />}
      </button>
      {side === "cloud" && desktopApp?.isDesktop && p.repo && downloadButton(p, downloading, download)}
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-lg border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#1e1e1e] overflow-hidden">
        <label className="flex items-center gap-2 h-9 px-3 border-b border-black/10 dark:border-white/[0.08]">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            data-no-ring
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search projects"
            className="flex-1 min-w-0 bg-transparent border-0 p-0 text-[13px] shadow-none outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 placeholder:text-muted-foreground"
          />
        </label>
        <div className="max-h-72 overflow-y-auto p-1">
          {projects === null && <p className="px-2 py-1.5 text-[13px] text-muted-foreground">Loading…</p>}
          {projects !== null && !shown.length && (
            <p className="px-2 py-1.5 text-[13px] text-muted-foreground">{q.trim() ? `No project matches “${q}”.` : "No projects yet."}</p>
          )}
          {sections.map((s, i) => (projects === null || (!s.list.length && s.key === "cloud" && !desktopApp?.isDesktop)) ? null : (
            <div key={s.key} className={i ? "mt-1 pt-1 border-t border-black/10 dark:border-white/[0.08]" : ""}>
              {s.label && (
                <p className="flex items-center gap-1.5 px-2 pt-1 pb-1 text-[12px] text-muted-foreground">
                  {s.key === "pc" ? <Laptop className="size-3.5" /> : <Cloud className="size-3.5" />} {s.label}
                </p>
              )}
              {s.list.map((p) => row(p, s.key))}
              {s.label && !s.list.length && (
                <p className="px-2 py-1.5 text-[12px] text-muted-foreground">{s.key === "pc" ? "No folders on this PC yet." : "No cloud projects."}</p>
              )}
              {s.key === "pc" && (
                <button
                  type="button"
                  onClick={async () => { const made = await openLocalFolder(); if (made) { setProjects((list) => [made, ...(list || []).filter((x) => x.id !== made.id)]); pick(made.id); } }}
                  className="w-full flex items-center gap-2.5 h-8 px-2 rounded-md text-left text-[13px] text-foreground/85 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors duration-150"
                >
                  <FolderOpen className="size-[15px] text-muted-foreground" /> Open Folder
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="border-t border-black/10 dark:border-white/[0.08] p-1">
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="w-full flex items-center gap-2.5 h-8 px-2 rounded-md text-left text-[13px] text-foreground/85 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors duration-150"
          >
            <FolderPlus className="size-[15px] text-muted-foreground" /> New project
          </button>
        </div>
      </div>
      <NewProjectDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(p) => { setProjects((list) => [p, ...(list || []).filter((x) => x.id !== p.id)]); pick(p.id); }}
      />
    </div>
  );
}

// A path or a repo name with a place to break after every slash, so a long one goes on to the next line at a slash
// (owner, 2026-12-04: a path is never cut short and never shown with "…"; where a single part is longer than the
// line, the line breaks inside it)
function atSlashes(text: string) {
  return text.split(/(?<=[\\/])/).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>);
}

export function StudioProjectPicker() {
  const [projects, setProjects] = useState<Project[] | null>(readList);
  const [picked, setPicked] = useState<string | null>(readPick);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [side, setSide] = useState<"local" | "cloud" | null>(null); // desktop app: the side box opened from "This PC" / "Cloud"
  const [sideQ, setSideQ] = useState("");
  const { downloading, download } = useDownloadToPc(setProjects);
  const [creating, setCreating] = useState(false);
  // Same project actions as Project Mode's Projects page
  const [linking, setLinking] = useState<Project | null>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  // Delete asks in the same dialog as Project Mode (type the project name to confirm)
  const [deleting, setDeleting] = useState<Project | null>(null);
  // The project leaves the list at once and the box closes; the server deletes it behind (it comes back if that fails)
  const removeProject = async (p: Project) => {
    const before = projects;
    setDeleting(null);
    setProjects((list) => (list || []).filter((x) => x.id !== p.id));
    if (picked === p.id) pick(null);
    toast.success(`Deleted ${p.name}`);
    const { res, data } = await api(`/projects/${p.id}`, { method: "DELETE" });
    if (!res.ok) { setProjects(before); toast.error(data.error || "Could not delete the project"); return; }
    forgetProject(p.id); // (out of the saved list too, or it shows again on the next visit)
  };
  const replaceProject = (p: Project) => {
    setProjects((list) => (list || []).map((x) => (x.id === p.id ? p : x)));
    window.dispatchEvent(new Event("studio:projects-changed"));
  };
  // The list and the This PC / Cloud box float above the whole window (a portal), so a narrow chat pane never cuts them
  const [place, setPlace] = useState({ up: false, maxH: 360, left: 0, y: 0, sideLeft: 0 });
  const boxRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const load = useCallback(async () => {
    const list = await fetchProjects();
    setProjects((old) => list || old || []);
  }, []);

  // Two pickers (the new-chat screen and an open chat) stay the same: a pick in one shows in the other
  useEffect(() => {
    const onChange = (e: Event) => {
      const id = (e as CustomEvent<{ projectId: string | null }>).detail?.projectId ?? null;
      setPicked(id);
      // A project made in the pane's Project tab is not in this list yet
      if (id) load();
    };
    // A project's name, logo or repo changed somewhere else in Studio: load the list again
    const onEdited = () => load();
    window.addEventListener("studio:project-changed", onChange);
    window.addEventListener("studio:projects-changed", onEdited);
    return () => { window.removeEventListener("studio:project-changed", onChange); window.removeEventListener("studio:projects-changed", onEdited); };
  }, [load]);
  useEffect(() => { load(); }, [load]);
  // Opening the list loads the projects again, so a repo linked in Project Mode shows here at once
  useEffect(() => { if (open) load(); }, [open, load]);

  const pick = (id: string | null, made?: Project) => {
    if (made) setProjects((list) => [made, ...(list || []).filter((p) => p.id !== made.id)]);
    setPicked(id);
    openStudioProject(id);
    setOpen(false);
    setQ("");
  };

  // Close the list on a click outside it or on Escape
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!boxRef.current?.contains(e.target as Node) && !menuRef.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const resized = () => setOpen(false);
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    window.addEventListener("resize", resized);
    return () => { window.removeEventListener("pointerdown", away); window.removeEventListener("keydown", esc); window.removeEventListener("resize", resized); };
  }, [open]);

  // Website: a folder project picked in the desktop app is never the shown project here
  const current = onlineOnly(projects).find((p) => p.id === picked) || null;
  // A folder project that pushes to GitHub: its repo is read from the folder's git settings and only shown (never
  // saved as the project's repo: that field is for cloud projects, and saving it there mixed folder and cloud projects)
  const [folderRepo, setFolderRepo] = useState<{ id: string; repo: string | null } | null>(null);
  useEffect(() => {
    const getRepo = (window as unknown as { classgridDesktop?: { githubRepo?: (f: string) => Promise<string | null> } }).classgridDesktop?.githubRepo;
    if (!current || current.location !== "local" || !current.localPath || !getRepo) { setFolderRepo(null); return; }
    let gone = false;
    getRepo(current.localPath).then((repo) => { if (!gone) setFolderRepo({ id: current.id, repo: repo || null }); }).catch(() => {});
    return () => { gone = true; };
  }, [current?.id, current?.localPath]); // eslint-disable-line react-hooks/exhaustive-deps
  // On this computer (a folder, or a cloud project downloaded here): its folder is shown, not GitHub
  const shownPath = desktopApp?.isDesktop && current ? (current.location === "local" ? current.localPath || null : thisComputerCopy(current)?.path || null) : null;
  const shownRepo = current?.location === "local" ? (folderRepo?.id === current.id ? folderRepo.repo : null) : current?.repo || null;
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return onlineOnly(projects).filter((p) => !t || p.name.toLowerCase().includes(t) || (p.repo || "").toLowerCase().includes(t));
  }, [projects, q]);

  const projectRow = (p: Project, sub: boolean) => (
          <Fragment key={p.id}>
          <div className="group relative flex items-center rounded-md hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors duration-150">
            <button
              type="button"
              onClick={() => pick(p.id)}
              title={p.location === "local" ? p.localPath || "A folder on this computer" : p.repo || "No repo linked"}
              className={`flex-1 min-w-0 flex items-center gap-2.5 h-8 ${sub ? "pl-7" : "px-2"} pr-2 text-left text-[13px] text-foreground/85`}
            >
              {p.logo ? <img src={p.logo} alt="" className="size-[15px] shrink-0 rounded object-cover" /> : <Folder className="size-[15px] shrink-0 text-muted-foreground" />}
              <span className="flex-1 min-w-0 truncate">{folderName(p.name)}</span>
              {p.id === picked && <Check className="size-3.5 shrink-0 group-hover:hidden" />}
            </button>
            <div className="hidden group-hover:flex items-center pr-1">
              {[
                { label: "Rename", Icon: Pencil, run: () => { setOpen(false); setRenaming(p); } },
                ...(p.mastero || p.masteroPending ? [] : [{ label: p.repo ? "Change repo" : "Link a repo", Icon: Link2, run: () => { setOpen(false); setLinking(p); } }]),
                { label: "Delete", Icon: Trash2, run: () => setDeleting(p) },
              ].map(({ label, Icon, run }) => (
                <button key={label} type="button" onClick={run} title={label} aria-label={label} className="flex items-center justify-center size-6 rounded text-muted-foreground hover:text-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors">
                  <Icon className="size-3.5" />
                </button>
              ))}
            </div>
          </div>
          </Fragment>
  );
  return (
    // (min-w-0 / max-w-full: in a narrow chat the button stays inside the strip; it used to keep its full width, run
    // out of the strip and get cut by the chat's edge; owner, 2026-12-04)
    <div ref={boxRef} className="relative flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1">
      <button
        type="button"
        onClick={() => {
          // The list fits the screen: it opens where there is more room and shrinks to that space, so it is never cut off
          const r = boxRef.current?.getBoundingClientRect();
          if (r) {
            const below = window.innerHeight - r.bottom - 12;
            const above = r.top - 12;
            const up = below < 300 && above > below;
            // Kept inside the window; the side box goes right of the list, else left of it, else over its edge
            const left = Math.max(8, Math.min(r.left, window.innerWidth - LIST_W - 8));
            const sideLeft = left + LIST_W + 6 + SIDE_W <= window.innerWidth - 8 ? left + LIST_W + 6
              : left - 6 - SIDE_W >= 8 ? left - 6 - SIDE_W
              : Math.max(8, window.innerWidth - SIDE_W - 8);
            setPlace({ up, maxH: Math.max(160, Math.min(up ? above : below, 420)), left, y: up ? window.innerHeight - r.top + 6 : r.bottom + 6, sideLeft });
          }
          setOpen((o) => !o);
        }}
        // (the widest it gets is its box plus the 6px it hangs out on the left, -ml-1.5: with a plain "100%" the box,
        // which is 6px narrower than the button because of that margin, cut the button by those 6px)
        className="flex min-w-0 max-w-[calc(100%+0.375rem)] items-start gap-1.5 min-h-7 px-1.5 py-1 -ml-1.5 rounded-md text-left text-[13px] text-muted-foreground hover:text-foreground transition-colors duration-150"
      >
        {/* Nothing is cut and nothing is hidden (owner, 2026-12-04: no "…"; then "why put it on one line, add one more
            line and it will not get cut"). With room, the name and the path or repo stand side by side. In a narrow
            chat the path goes to a line of its own under the name, and a path longer than that line goes on over as
            many lines as it needs, broken at its slashes. The button grows downwards with it; the icon and the arrow
            stay level with the first line. (Until that day the name was cut at 14rem and the path at 20rem with "…",
            also in a wide chat.) */}
        <span className="flex h-5 shrink-0 items-center">
          {current ? <Folder className="size-[15px]" /> : <FolderOpen className="size-4" strokeWidth={1.75} />}
        </span>
        <span className="flex min-w-0 flex-wrap items-start gap-x-1.5 leading-5">
          {/* (no project picked: the strip under the message box says what the button does; the menu inside still lists "Conversations") */}
          <span className="min-w-0 [overflow-wrap:anywhere]">{current ? current.name : "Choose project"}</span>
          {current && (shownPath ? (
            <span className="min-w-0 opacity-70 [overflow-wrap:anywhere]">{atSlashes(shownPath)}</span>
          ) : shownRepo ? (
            <span className="flex min-w-0 items-start gap-1 opacity-70">
              <span className="flex h-5 shrink-0 items-center"><img src="https://cdn.classgrid.in/classgrid_intgration/github-icon.svg" alt="" aria-hidden className="size-3.5 dark:invert" /></span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{atSlashes(shownRepo)}</span>
            </span>
          ) : (
            <span className="opacity-70">No repo</span>
          ))}
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: reduce ? 0 : 0.2, ease: EASE }} className="flex h-5 shrink-0 items-center">
          <ChevronDown className="size-3.5" />
        </motion.span>
      </button>
      {/* Desktop app: get a copy on this computer, or switch between this computer and the cloud */}
      <ProjectPlaceSwitch project={current} compact />

      {createPortal(
      <div ref={menuRef}>
      <AnimatePresence>
      {open && (
        <motion.div
          key="list"
          role="listbox" // the app's browser panel (a native view above the page) steps aside for it
          initial={reduce ? false : { opacity: 0, y: place.up ? 6 : -6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: place.up ? 4 : -4, scale: 0.98 }}
          transition={{ duration: reduce ? 0 : 0.18, ease: EASE }}
          style={{ maxHeight: place.maxH, width: LIST_W, left: place.left, ...(place.up ? { bottom: place.y } : { top: place.y }), transformOrigin: place.up ? "bottom left" : "top left" }}
          className={`fixed flex flex-col z-[100] max-w-[calc(100vw-1rem)] rounded-lg border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#1e1e1e] text-foreground shadow-2xl overflow-hidden`}
        >
          <label className="shrink-0 flex items-center gap-2 h-9 px-3 border-b border-black/10 dark:border-white/[0.08]">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              data-no-ring
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search projects"
              className="flex-1 min-w-0 bg-transparent border-0 p-0 text-[13px] shadow-none outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 placeholder:text-muted-foreground"
            />
          </label>
          <div className="flex-1 min-h-0 max-h-80 overflow-y-auto p-1">
            <p className="px-2 pt-1 pb-1 text-[12px] text-muted-foreground">Recent</p>
            {projects === null && <p className="px-2 py-1.5 text-[13px] text-muted-foreground">Loading…</p>}
            {projects !== null && !shown.length && (
              <p className="px-2 py-1.5 text-[13px] text-muted-foreground">{q.trim() ? `No project matches “${q}”.` : "No projects yet."}</p>
            )}
            {/* Recent (desktop app: projects on this computer; website: cloud projects), then This PC and Cloud apart */}
            {shown.filter((p) => (desktopApp?.isDesktop ? onThisPc(p) : !onThisPc(p))).slice(0, q.trim() ? undefined : 5).map((p) => projectRow(p, false))}
            {(

              <div className="mt-1 pt-1 border-t border-black/10 dark:border-white/[0.08]">
                <p className="px-2 pt-1 pb-1 text-[12px] text-muted-foreground">Workspaces</p>
                {([
                  { key: "local", label: "This PC", Icon: Laptop },
                  { key: "cloud", label: "Cloud", Icon: Cloud },
                ] as const).filter((g) => desktopApp?.isDesktop || g.key === "cloud").map((g) => (
                  <button
                    key={g.key}
                    type="button"
                    onMouseEnter={() => { if (side !== g.key) { setSide(g.key); setSideQ(""); } }}
                    onClick={() => { setSide(g.key); setSideQ(""); }}
                    className={`w-full flex items-center gap-2.5 h-8 px-2 rounded-md text-left text-[13px] text-foreground/85 transition-colors duration-150 ${side === g.key ? "bg-black/[0.05] dark:bg-white/[0.07]" : "hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"}`}
                  >
                    <g.Icon className="size-[15px] text-muted-foreground" />
                    <span className="flex-1">{g.label}</span>
                    <ChevronRight className="size-3.5 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="shrink-0 border-t border-black/10 dark:border-white/[0.08] p-1">
            <button
              type="button"
              onClick={() => { setOpen(false); setCreating(true); }}
              className="w-full flex items-center gap-2.5 h-8 px-2 rounded-md text-left text-[13px] text-foreground/85 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors duration-150"
            >
              <FolderPlus className="size-[15px] text-muted-foreground" /> New project
            </button>
          </div>
          <div className="shrink-0 border-t border-black/10 dark:border-white/[0.08] p-1">
            <button
              type="button"
              onClick={() => pick(null)}
              className="w-full flex items-center gap-2.5 h-8 px-2 rounded-md text-left text-[13px] text-foreground/85 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors duration-150"
            >
              <FolderX className="size-[15px] text-muted-foreground" />
              <span className="flex-1">{CONVERSATIONS_LABEL}</span>
              {!picked && <Check className="size-3.5" />}
            </button>
          </div>
        </motion.div>
      )}
      {/* Desktop app: the side box next to the list, like Cursor's "This PC": its own search, then the full paths */}
      {open && side && (() => {
        const t = sideQ.trim().toLowerCase();
        const pathOf = (p: Project) => (p.location === "local" ? p.localPath || p.name : thisComputerCopy(p)?.path || p.name);
        const list = onlineOnly(projects)
          .filter((p) => (side === "local" ? onThisPc(p) : !onThisPc(p)))
          .filter((p) => !t || pathOf(p).toLowerCase().includes(t) || p.name.toLowerCase().includes(t) || (p.repo || "").toLowerCase().includes(t))
          // The same folder once only (c:\gridx and C:\gridx are one folder)
          .filter((p, i, all) => all.findIndex((o) => pathOf(o).toLowerCase() === pathOf(p).toLowerCase()) === i);
        return (
          <motion.div
            key="side"
            role="listbox"
            initial={reduce ? false : { opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: -4 }}
            transition={{ duration: reduce ? 0 : 0.15, ease: EASE }}
            style={{ maxHeight: Math.min(place.maxH, 340), width: SIDE_W, left: place.sideLeft, ...(place.up ? { bottom: place.y } : { top: place.y }) }}
            className={`fixed flex flex-col z-[101] max-w-[calc(100vw-1rem)] rounded-lg border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#1e1e1e] text-foreground shadow-2xl overflow-hidden`}
          >
            <label className="shrink-0 flex items-center gap-2 h-9 px-3 border-b border-black/10 dark:border-white/[0.08]">
              <Search className="size-3.5 shrink-0 text-muted-foreground" />
              <input
                autoFocus
                data-no-ring
                value={sideQ}
                onChange={(e) => setSideQ(e.target.value)}
                placeholder={side === "local" ? "Search This PC…" : "Search Cloud…"}
                className="flex-1 min-w-0 bg-transparent border-0 p-0 text-[13px] shadow-none outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 placeholder:text-muted-foreground"
              />
            </label>
            <div className="flex-1 min-h-0 overflow-y-auto p-1">
              {!list.length && <p className="px-2 py-1.5 text-[13px] text-muted-foreground">{t ? `Nothing matches “${sideQ}”.` : side === "local" ? "No folders on this PC yet." : "No cloud projects."}</p>}
              {list.map((p) => (
                <div key={p.id} className="flex items-center rounded-md hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors duration-150">
                  <button
                    type="button"
                    onClick={() => pick(p.id)}
                    title={side === "local" ? pathOf(p) : p.repo || p.name}
                    className="flex-1 min-w-0 flex items-center gap-2.5 h-8 px-2 text-left text-[13px] text-foreground/85"
                  >
                    {side === "cloud" && p.logo ? <img src={p.logo} alt="" className="size-[15px] shrink-0 rounded object-cover" /> : <Folder className="size-[15px] shrink-0 text-muted-foreground" />}
                    <span className="flex-1 min-w-0 truncate">{side === "local" ? shortPath(pathOf(p)) : p.name}</span>
                    {p.id === picked && <Check className="size-3.5 shrink-0" />}
                  </button>
                  {side === "cloud" && desktopApp?.isDesktop && p.repo && downloadButton(p, downloading, download)}
                </div>
              ))}
            </div>
            {/* Like Cursor: This PC ends with Open Folder */}
            {side === "local" && desktopApp?.isDesktop && (
              <div className="shrink-0 border-t border-black/10 dark:border-white/[0.08] p-1">
                <button
                  type="button"
                  onClick={async () => { setOpen(false); const made = await openLocalFolder(); if (made) pick(made.id, made); }}
                  className="w-full flex items-center gap-2.5 h-8 px-2 rounded-md text-left text-[13px] text-foreground/85 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors duration-150"
                >
                  <FolderOpen className="size-[15px] text-muted-foreground" /> Open Folder
                </button>
              </div>
            )}
          </motion.div>
        );
      })()}
      </AnimatePresence>
      </div>,
      document.body,
      )}

      <NewProjectDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(p) => pick(p.id, p)}
      />
      <NewProjectDialog
        open={!!linking}
        linkTo={linking}
        onOpenChange={(o) => { if (!o) setLinking(null); }}
        onCreated={(p) => { replaceProject(p); setLinking(null); }}
      />
      <RenameDialog project={renaming} onClose={() => setRenaming(null)} onRenamed={(p) => { replaceProject(p); setRenaming(null); }} />
      <DangerConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => { if (!o) setDeleting(null); }}
        title="Delete project"
        description={`Delete "${deleting?.name || ""}" from Project.`}
        confirmationSteps={deleting ? [{ label: "To confirm, type the project name", value: deleting.name }] : []}
        warningMessage="Its code stays on GitHub. Only the project here is deleted."
        actionLabel="Delete project"
        onConfirm={() => deleting && removeProject(deleting)}
      />
    </div>
  );
}

export function NewProjectDialog({ open, onOpenChange, onCreated, linkTo = null }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (p: Project) => void;
  linkTo?: Project | null; // set: link (or change) the repo of this project instead of making a new one
}) {
  const reduce = useReducedMotion();
  const [name, setName] = useState("");
  const [withRepo, setWithRepo] = useState(false);
  // Desktop app: download the repo's code to a folder on this computer (git clone) instead of a cloud project
  // Desktop app: This PC (a folder, or a repo downloaded into one) or Cloud (always with a GitHub repo)
  const [place, setPlace] = useState<"pc" | "cloud">("pc");
  const onPc = !!desktopApp?.isDesktop && place === "pc";
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const [github, setGithub] = useState<"ok" | "missing" | "expired" | null>(null);
  const [repo, setRepo] = useState<string | null>(null);
  const [repoQ, setRepoQ] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(""); setWithRepo(!!linkTo); setRepo(linkTo?.repo || null); setRepoQ(""); setBusy(false); setPlace("pc");
  }, [open]);

  useEffect(() => {
    if (!open || !withRepo || repos !== null) return;
    (async () => {
      const { res, data } = await api("/github/repos");
      if (res.status === 409) { setGithub(data.error === "github_expired" ? "expired" : "missing"); setRepos([]); return; }
      setGithub(res.ok ? "ok" : null);
      setRepos(res.ok ? data.repos || [] : []);
    })();
  }, [open, withRepo, repos]);

  const shownRepos = useMemo(() => {
    const t = repoQ.trim().toLowerCase();
    return (repos || []).filter((r) => !t || r.fullName.toLowerCase().includes(t)).slice(0, 50);
  }, [repos, repoQ]);

  const create = async () => {
    if (linkTo) {
      if (!repo || busy) return;
      setBusy(true);
      try {
        const linked = await api(`/projects/${linkTo.id}`, { method: "PATCH", body: JSON.stringify({ repo }) });
        if (!linked.res.ok) { toast.error(linked.data.error || "Could not link the repo"); return; }
        onCreated(linked.data.project);
        toast.success(`Linked ${repo}`);
      } finally {
        setBusy(false);
      }
      return;
    }
    const n = name.trim();
    if (!n || busy || (withRepo && !repo)) return;
    setBusy(true);
    if (onPc && !withRepo) {
      try {
        const folder = await desktopApp?.pickFolder?.();
        if (!folder) return; // the user closed the folder picker
        const made = await api("/projects/local", { method: "POST", body: JSON.stringify({ localPath: folder, name: n }) });
        if (!made.res.ok) { toast.error(made.data.error || "Could not create the project"); return; }
        onCreated({ ...made.data.project, id: String(made.data.project.id) });
        onOpenChange(false);
        toast.success(`Created ${n} in ${folder}`);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (onPc && withRepo && repo) {
      try {
        const cloned = await desktopApp.cloneRepo?.(repo);
        if (!cloned) return; // the user closed the folder picker
        if (!cloned.folder) { toast.error(cloned.error || "Could not download the repo"); return; }
        const made = await api("/projects/local", { method: "POST", body: JSON.stringify({ localPath: cloned.folder, name: n }) });
        if (!made.res.ok) { toast.error(made.data.error || "Could not create the project"); return; }
        onCreated({ ...made.data.project, id: String(made.data.project.id) });
        onOpenChange(false);
        toast.success(`Downloaded ${repo} to ${cloned.folder}`);
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const made = await api("/projects", { method: "POST", body: JSON.stringify({ name: n }) });
      if (!made.res.ok) { toast.error(made.data.error || "Could not create the project"); return; }
      let project: Project = made.data.project;
      if (withRepo && repo) {
        const linked = await api(`/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ repo }) });
        if (linked.res.ok) project = linked.data.project;
        else toast.error(linked.data.error || "The project was made, but the repo could not be linked");
      }
      onCreated(project);
      onOpenChange(false);
      toast.success(`Created ${project.name}`);
    } finally {
      setBusy(false);
    }
  };

  const option = (on: boolean, title: string, text: string) => choice(withRepo === on, () => setWithRepo(on), title, text);
  const choice = (selected: boolean, onPick: () => void, title: string, text: string) => (
    <button
      type="button"
      onClick={onPick}
      className={`w-full flex items-start gap-3 px-3 py-2.5 text-left rounded-md border transition-colors ${selected ? "border-black/25 dark:border-white/25 bg-black/[0.03] dark:bg-white/[0.04]" : "border-black/10 dark:border-white/[0.08] hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"}`}
    >
      <span className={`mt-0.5 size-3.5 shrink-0 rounded-full border flex items-center justify-center ${selected ? "border-foreground" : "border-black/30 dark:border-white/30"}`}>
        <AnimatePresence>
          {selected && (
            <motion.span
              initial={reduce ? false : { scale: 0 }}
              animate={{ scale: 1 }}
              exit={reduce ? { opacity: 0 } : { scale: 0 }}
              transition={{ duration: reduce ? 0 : 0.16, ease: EASE }}
              className="size-1.5 rounded-full bg-foreground"
            />
          )}
        </AnimatePresence>
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] text-foreground">{title}</span>
        <span className="block text-[12px] text-muted-foreground">{text}</span>
      </span>
    </button>
  );

  const field = "w-full h-9 px-3 rounded-md border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#161616] text-[13px] outline-none placeholder:text-muted-foreground focus:border-black/30 dark:focus:border-white/25";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/50 supports-backdrop-filter:backdrop-blur-none"
        className="sm:max-w-[26rem] gap-0 p-0 overflow-hidden rounded-xl bg-white dark:!bg-[#1e1e1e] ring-black/10 dark:ring-white/10 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3">
          <div>
            <DialogTitle className="text-[15px] font-medium">{linkTo ? (linkTo.repo ? "Change repo" : "Link a GitHub repo") : "New project"}</DialogTitle>
            <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">{linkTo ? linkTo.name : desktopApp?.isDesktop ? "A folder on this PC, or a project in the cloud." : "Shared with the Project page."}</DialogDescription>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="-mr-1.5 flex items-center justify-center size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 px-5 pb-5">
          {!linkTo && <label className="flex flex-col gap-1.5">
            <span className="text-[12px] text-muted-foreground">Name</span>
            <input
              autoFocus
              data-no-ring
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") create(); }}
              placeholder="my-project"
              maxLength={80}
              className={field}
            />
          </label>}

          {!linkTo && desktopApp?.isDesktop && <div className="grid grid-cols-2 gap-1.5">
            {choice(place === "pc", () => { setPlace("pc"); setWithRepo(false); }, "This PC", "A folder on this computer.")}
            {choice(place === "cloud", () => { setPlace("cloud"); setWithRepo(true); }, "Cloud", "A GitHub repo, used online.")}
          </div>}

          {!linkTo && onPc && <div className="flex flex-col gap-1.5">
            <span className="text-[12px] text-muted-foreground">Code</span>
            {option(false, "Pick a folder", "Choose the folder on this PC to work in.")}
            {option(true, "Download a GitHub repo", "Clone one of your repos into a folder you pick.")}
          </div>}

          {!linkTo && !desktopApp?.isDesktop && <div className="flex flex-col gap-1.5">
            <span className="text-[12px] text-muted-foreground">GitHub</span>
            {option(false, "Start without a repo", "You can link one later.")}
            {option(true, "Link a GitHub repo", "Pick one of your repos.")}
          </div>}

          <AnimatePresence initial={false}>
          {withRepo && (
            <motion.div
              key="repos"
              initial={reduce ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: reduce ? 0 : 0.24, ease: EASE }}
              className="overflow-hidden"
            >
            {github === "missing" || github === "expired" ? (
              <p className="text-[13px] text-muted-foreground">
                {github === "expired" ? "Your GitHub connection has expired." : "GitHub is not connected."} Connect it in Project first.
              </p>
            ) : (
              <div className="rounded-md border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#161616] overflow-hidden">
                <label className="flex items-center gap-2 h-9 px-3 border-b border-black/10 dark:border-white/[0.08]">
                  <Search className="size-3.5 shrink-0 text-muted-foreground" />
                  <input
                    data-no-ring
                    value={repoQ}
                    onChange={(e) => setRepoQ(e.target.value)}
                    placeholder="Search your repos"
                    className="flex-1 min-w-0 bg-transparent border-0 p-0 text-[13px] outline-none placeholder:text-muted-foreground"
                  />
                </label>
                <div className="max-h-44 overflow-y-auto p-1">
                  {repos === null && <p className="px-2 py-1.5 text-[13px] text-muted-foreground">Loading your repos…</p>}
                  {repos !== null && !shownRepos.length && <p className="px-2 py-1.5 text-[13px] text-muted-foreground">No repo found.</p>}
                  {shownRepos.map((r) => (
                    <button
                      key={r.fullName}
                      type="button"
                      onClick={() => setRepo(r.fullName)}
                      className={`w-full flex items-center gap-2 h-8 px-2 rounded text-left text-[13px] ${repo === r.fullName ? "bg-black/[0.05] dark:bg-white/[0.07]" : "hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"}`}
                    >
                      <span className="flex-1 truncate">{r.fullName}</span>
                      {r.private && <span className="text-[11px] text-muted-foreground">Private</span>}
                      {repo === r.fullName && <Check className="size-3.5 shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
            </motion.div>
          )}
          </AnimatePresence>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-black/10 dark:border-white/[0.08] bg-black/[0.02] dark:bg-[#1a1a1a]">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-8 px-3 rounded-md border border-black/10 dark:border-white/[0.1] text-[13px] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-[background-color,transform] duration-150 active:scale-[0.97]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={create}
            disabled={linkTo ? !repo || busy || repo === linkTo.repo : !name.trim() || busy || (withRepo && !repo)}
            className="h-8 px-3 rounded-md bg-foreground text-background text-[13px] font-medium hover:opacity-90 disabled:opacity-40 transition-[opacity,transform] duration-150 active:scale-[0.97] disabled:active:scale-100"
          >
            {linkTo ? (busy ? "Linking…" : "Link repo") : busy ? "Creating…" : "Create project"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RenameDialog({ project, onClose, onRenamed }: { project: Project | null; onClose: () => void; onRenamed: (p: Project) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (project) { setName(project.name); setBusy(false); } }, [project]);
  // The new name shows at once and the box closes; the server is told behind (the old name comes back if it says no)
  const save = async () => {
    const n = name.trim();
    if (!project || !n || busy || n === project.name) return;
    setBusy(true);
    onRenamed({ ...project, name: n });
    toast.success("Renamed");
    try {
      const { res, data } = await api(`/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ name: n }) });
      if (!res.ok) { onRenamed(project); toast.error(data.error || "Could not rename the project"); return; }
      if (data.project) onRenamed(data.project);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!project} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/50 supports-backdrop-filter:backdrop-blur-none"
        className="sm:max-w-[22rem] gap-0 p-0 overflow-hidden rounded-xl bg-white dark:!bg-[#1e1e1e] ring-black/10 dark:ring-white/10 shadow-2xl"
      >
        <div className="px-5 pt-4 pb-3">
          <DialogTitle className="text-[15px] font-medium">Rename project</DialogTitle>
          <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">
            {project?.location === "local" && project.localPath
              ? `The folder ${project.localPath} on your computer gets this new name too.`
              : "The new name shows on the Project page and in the chat list."}
          </DialogDescription>
        </div>
        <div className="px-5 pb-5">
          <input
            autoFocus
            data-no-ring
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") save(); }}
            maxLength={80}
            className="w-full h-9 px-3 rounded-md border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#161616] text-[13px] outline-none focus:border-black/30 dark:focus:border-white/25"
          />
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-black/10 dark:border-white/[0.08] bg-black/[0.02] dark:bg-[#1a1a1a]">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-black/10 dark:border-white/[0.1] text-[13px] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-[background-color,transform] duration-150 active:scale-[0.97]">Cancel</button>
          <button type="button" onClick={save} disabled={!name.trim() || busy || name.trim() === project?.name} className="h-8 px-3 rounded-md bg-foreground text-background text-[13px] font-medium hover:opacity-90 disabled:opacity-40 transition-[opacity,transform] duration-150 active:scale-[0.97] disabled:active:scale-100">
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
