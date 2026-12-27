// Studio Mode: the agent works in a real browser while you watch. The chat is on the left, and the right pane has
// tabs (Browser, Files, Terminal) like an agent manager. The live browser itself is joined to the Browser tab next.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { OpenInAppBar } from "@/components/layout/OpenInAppBar";
import { AppWindow, Bot, FileDiff, FileText, FolderGit2, FolderOpen, Globe, Images, Maximize2, Minimize2, PanelRightClose, PanelRightOpen, Plus, Search, SquareActivity, Terminal, Upload, Users, X } from "lucide-react";
import { BACKGROUND_WORK_HERE } from "@/lib/backgroundJobs";
import { StudioBackgroundWorkView } from "../components/StudioBackgroundWork";
import { AskAiPanel } from "@/components/ai/components/AskAiPanel";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useResumeGridInvite } from "@/components/ai/components/share-grid/GridJoinPage";
import { StudioShareGridView } from "@/components/ai/components/share-grid/ShareGridPanel";
import { StudioProjectPicker, openLocalFolder, openStudioProject } from "../components/StudioProjectPicker";
import { StudioFilesView } from "../components/StudioFilesView";
import { StudioTerminalView, useAgentTerminal } from "../components/StudioTerminalView";
import { StudioReviewModal } from "../components/StudioReviewModal";
import { StudioProjectView } from "../components/StudioProjectView";
import { StudioBrowserView } from "../components/StudioBrowserView";
import { StudioLocalBrowserView, hasLocalBrowser } from "../components/StudioLocalBrowserView";
import { StudioShotsView } from "../components/StudioShotsView";
import { StudioUploadsView } from "../components/StudioUploadsView";
import { StudioLocalFileView, baseName } from "../components/StudioLocalFileView";
import { StudioAgentsView } from "../components/StudioAgentsView";
import { StudioReviewView } from "../components/StudioReviewView";
import { PushToGithubModal } from "../components/PushToGithubModal";
import { FileBadge, OPEN_LOCAL_FILE_EVENT, OPEN_PROJECT_FILE_EVENT, REVIEW_CHECKPOINT_EVENT } from "@/components/ai/components/stepper/ProjectToolSteps";
import { fetchWithRescue } from "@/lib/rescue";
import { TOP_BAR_HIDES, TopBarIcon, saveTopBarHidden, topBarHiddenSaved } from "@/lib/studioTopBar";
import { toast } from "sonner";
import { useSidebar } from "@/components/marketing_ui/sidebar";
import { DesktopMenuBar, editAction, type MenuEntry, type MenuSpec } from "@/components/layout/DesktopMenuBar";
import { listLocalFiles, localFolderOf } from "../utils/localProject";
import { PROJECT_PLACE_EVENT, listenProjectSaved, onDesktop, thisComputerCopy, thisDeviceId } from "../utils/projectCopies";
import { Spinner } from "@/components/marketing_ui/spinner";
import { LiveDocView } from "@/features/live-docs/LiveDocView";
import { SharePageView } from "@/features/share-pages/SharePageView";
import { OPEN_DOC_EVENT } from "@/features/live-docs/docContext";
import StudioFileViewTab from "@/features/superadmin/components/StudioFileViewTab";
import { OPEN_FILE_VIEW_EVENT, type StudioFileView } from "@/features/superadmin/components/studioFileView";
import { ChatImageViewer } from "@/components/ai/components/ChatImageViewer";

// share: Share Grid, the people in the open conversation (a chat with no project). Agent mode's side sheet is a tab of
// this pane in Studio, opened by the Share Grid button at the chat's top right (owner, 2026-12-03)
type TabKind = "browser" | "review" | "files" | "terminal" | "project" | "shots" | "uploads" | "file" | "agents" | "doc" | "page" | "view" | "share";
// path: a "file" tab's file on this computer (desktop app). docId, title: a "doc" tab's live doc (owner, 2026-11-16:
// a doc opens beside the chat, where the AI is asked to change it). view: a "view" tab's file opened from the chat (a
// PDF, Word, Excel, PowerPoint, picture or video in our own viewer, owner, 2026-11-30), kept across a refresh
type Tab = { id: string; kind: TabKind; path?: string; docId?: string; title?: string; view?: StudioFileView };

// The "agents" tab (owner, 2026-12-22): in the desktop app it is "Background work", with its own icon, and lists the
// commands that keep running on this computer. The website has no such tab ("the website has no background work at
// all, remove it from the web"). Classgrid Code keeps the tab it had.
const AGENTS_TAB_HERE = BACKGROUND_WORK_HERE || import.meta.env.VITE_EDITOR === "1";
// The website opened on a phone (under 768px wide, the same width as hooks/use-mobile.tsx; not the desktop app and not
// Classgrid Code's panel, which are narrow in their own way). There the right pane never sits beside the chat: a phone
// is narrower than the pane's and the chat's smallest widths together, so the chat was squeezed to one letter a line
// (owner, 2026-12-27). The pane opens over the whole screen instead, as it does maximized, and the tabs that need a
// computer's screen (Browser, Terminal, Project, Review) are not offered.
const phoneWeb = () => import.meta.env.VITE_EDITOR !== "1" && !(window as { classgridDesktop?: { isDesktop?: boolean } }).classgridDesktop?.isDesktop && window.innerWidth < 768;
const PHONE_OFF = new Set<TabKind>(["browser", "terminal", "project", "review"]);
const tabHere = (kind: TabKind) => (kind !== "agents" || AGENTS_TAB_HERE) && !(PHONE_OFF.has(kind) && phoneWeb());
const TAB_INFO: Record<TabKind, { label: string; Icon: typeof Globe }> = {
  browser: { label: "Browser", Icon: Globe },
  review: { label: "Review", Icon: FileDiff },
  files: { label: "Files", Icon: FolderOpen },
  terminal: { label: "Terminal", Icon: Terminal },
  project: { label: "Project", Icon: FolderGit2 },
  shots: { label: "Screenshots", Icon: Images },
  uploads: { label: "Uploads", Icon: Upload },
  file: { label: "File", Icon: FileText },
  agents: BACKGROUND_WORK_HERE ? { label: "Background work", Icon: SquareActivity } : { label: "Agents", Icon: Bot },
  doc: { label: "Doc", Icon: FileText },
  // (a published page, chat.classgrid.in/p/<id>, beside the chat: its id is in docId)
  page: { label: "Page", Icon: AppWindow },
  view: { label: "File", Icon: FileText },
  share: { label: "Share Grid", Icon: Users },
};

// One easing for every slide in Studio: fast start, soft stop
const EASE = [0.22, 1, 0.36, 1] as const;
const PANE_KEY = "cg_studio_pane";
const SIDEBAR_KEY = "cg_studio_sidebar";
const SIDEBAR_HIDDEN_KEY = "cg_studio_sidebar_hidden";
const MIN_SIDEBAR = 256; // the normal sidebar width (16rem): it can only be dragged wider
const WEB_SIDEBAR = 288; // the sidebar's one width on the website and in the desktop app (18rem, marketing_ui/sidebar.tsx)
const MAX_SIDEBAR = 500;
const MIN_PANE = 320;
// The narrowest the chat gets beside the pane. Website and desktop app: 420px (owner, 2026-12-04: "keep this limit",
// the width at which the message box still has all its buttons on one line, the AI Hub's among them, and the strip
// under it reads in full; at the old 320px the buttons wrapped onto two lines and the folder's path was cut).
// Classgrid Code's panel is narrow itself and keeps 320px.
const MIN_CHAT = import.meta.env.VITE_EDITOR !== "1" ? 420 : 320;
// Website and desktop app (not Classgrid Code's panel): the chat list, the chat and the right pane share the window by
// the rules written at "sidebarAutoClosed" below
const AUTO_SIDES = import.meta.env.VITE_EDITOR !== "1";
// The widest the pane is SHOWN: the chat beside it keeps MIN_CHAT (--studio-room is the row's width, kept on the row)
const PANE_ROOM = `max(${MIN_PANE}px, calc(var(--studio-room, 100vw) - ${MIN_CHAT}px))`;

// The pane's views, skipped when the page renders again with nothing new for them. The page renders at every step of
// a drag of the pane's edge: rendering the open view (the file tree and the code, the terminal) each time, and the
// whole chat with it, made the drag lag behind the mouse (owner, 2026-12-04: "right sidebar gets too much lag while
// getting dragged").
const FilesView = memo(StudioFilesView);
const TerminalView = memo(StudioTerminalView);
const ProjectView = memo(StudioProjectView);
const ShotsView = memo(StudioShotsView);
const UploadsView = memo(StudioUploadsView);
const LocalFileView = memo(StudioLocalFileView);
const FileViewTab = memo(StudioFileViewTab);
const AgentsView = memo(StudioAgentsView);
const BackgroundWorkView = memo(StudioBackgroundWorkView);
const ShareGridView = memo(StudioShareGridView);
const ReviewView = memo(StudioReviewView);
const LocalBrowserView = memo(StudioLocalBrowserView);
const BrowserView = memo(StudioBrowserView);

// The pane's tabs and the selected one, kept across a refresh
const TABS_KEY = "cg_studio_tabs";
const TAB_KINDS = new Set<TabKind>(["browser", "review", "files", "terminal", "project", "shots", "uploads", "file", "agents", "doc", "page", "view", "share"]);
// (a file tab whose file was only on the screen, not at a link, can't come back after a refresh)
const keptView = (t: Tab) => t.kind !== "view" || (typeof t.view?.src === "string" && /^https?:\/\//i.test(t.view.src) && typeof t.view.name === "string");
function readTabs(): { tabs: Tab[]; active: string | null } {
  try {
    const saved = JSON.parse(localStorage.getItem(TABS_KEY) || "null");
    const tabs = Array.isArray(saved?.tabs) ? (saved.tabs as Tab[]).filter((t) => t && typeof t.id === "string" && TAB_KINDS.has(t.kind) && tabHere(t.kind) && (t.kind !== "file" || typeof t.path === "string") && ((t.kind !== "doc" && t.kind !== "page") || /^[0-9a-f]{24}$/i.test(String(t.docId || ""))) && keptView(t)) : [];
    if (tabs.length) return { tabs, active: tabs.some((t) => t.id === saved.active) ? saved.active : tabs[0]!.id };
  } catch { /* storage blocked */ }
  if (phoneWeb()) return { tabs: [], active: null }; // (a phone has no Browser tab: the pane starts on its "+" page)
  return { tabs: [{ id: "browser-1", kind: "browser" }], active: "browser-1" };
}

function readPane(): { open: boolean; width: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(PANE_KEY) || "null");
    // (a phone starts on the chat: the pane would cover it)
    if (saved && typeof saved.width === "number") return { open: !!saved.open && !phoneWeb(), width: saved.width }; // a refresh keeps the pane open or closed
  } catch { /* storage blocked */ }
  return { open: false, width: Math.round(window.innerWidth * 0.4) };
}

export function StudioModePage() {
  // Back from login with a Share Grid invite: open it
  useResumeGridInvite();
  const [pane, setPane] = useState(readPane);
  // Desktop app: Schedule and Library are pages, not chats, so they have no right pane (and no button for it)
  const { pathname } = useLocation();
  const pathParts = pathname.split("/");
  const pageId = pathParts[pathParts.indexOf("studio") + 1] || "";
  const toolPage = pageId === "schedule" || pageId === "library" || pageId === "calls";
  const paneOpen = pane.open && !toolPage;
  // (on a phone the pane is always the whole screen, phoneWeb above; "maximized" below is true for both)
  const [phone, setPhone] = useState(phoneWeb);
  useEffect(() => {
    const mql = window.matchMedia("(max-width: 767px)");
    const onChange = () => setPhone(phoneWeb());
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  const [maximizedByUser, setMaximized] = useState(false);
  const maximized = maximizedByUser || phone;
  // The chat's top bar can be hidden with its own button (lib/studioTopBar.tsx): the chat then starts at the top, and
  // only that button and the right pane's stay, floating at the top right corner. A page (Schedule, Library, Calls)
  // has its own top bar, which stays.
  const [topBarHidden, setTopBarHidden] = useState(topBarHiddenSaved);
  const barOff = TOP_BAR_HIDES && topBarHidden && !toolPage;
  useEffect(() => {
    if (!TOP_BAR_HIDES) return;
    document.documentElement.setAttribute("data-cg-topbar", barOff ? "off" : "on");
    return () => document.documentElement.removeAttribute("data-cg-topbar");
  }, [barOff]);
  const toggleTopBar = () => setTopBarHidden((was) => !was);
  // (written down at every change, so a refresh shows the chat as it was left)
  useEffect(() => { if (TOP_BAR_HIDES) saveTopBarHidden(topBarHidden); }, [topBarHidden]);
  // (the chat's "project / chat" bar hides while the pane fills the window: the chat isn't shown then)
  useEffect(() => {
    document.documentElement.classList.toggle("studio-pane-max", maximized && pane.open);
    return () => document.documentElement.classList.remove("studio-pane-max");
  }, [maximized, pane.open]);
  // (a phone: the strip under a new chat's message box, "Choose project", Files and Plugins, is not shown, styles/global.css;
  // owner, 2026-12-27: "I think it is not needed")
  useEffect(() => {
    document.documentElement.classList.toggle("studio-phone", phone);
    return () => document.documentElement.classList.remove("studio-phone");
  }, [phone]);
  // A narrow pane shows its tabs as icons only (the name shows on hover)
  // The room the chat and the pane share (the row's width), once it has settled; the pane's shown width from it
  // (pane.width is the width the user chose: it is shown narrower only while there is too little room for it)
  const [room, setRoom] = useState(0);
  const shownPaneW = AUTO_SIDES && room ? Math.min(pane.width, Math.max(MIN_PANE, room - MIN_CHAT)) : pane.width;
  const compactTabs = !maximized && shownPaneW < 520;
  const [resizing, setResizing] = useState(false);
  const [tabs, setTabs] = useState<Tab[]>(() => readTabs().tabs);
  const [active, setActive] = useState<string | null>(() => readTabs().active);
  useEffect(() => {
    // (a file tab is kept by its link; a file only on this screen is not written down)
    try { localStorage.setItem(TABS_KEY, JSON.stringify({ tabs: tabs.map((t) => (t.view ? { ...t, view: { ...t.view, file: undefined } } : t)), active })); } catch { /* storage blocked */ }
  }, [tabs, active]);
  const rowRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  // The agent's commands for the Terminal tab (kept here, so switching tabs keeps them)
  const terminal = useAgentTerminal();
  // The project picked above the chat input: the Files tab shows its files
  const [studioProject, setStudioProject] = useState<string | null>(() => {
    try { return (sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open")); } catch { return null; } // the same open project as Project Mode
  });
  useEffect(() => {
    const onChange = async (e: Event) => {
      const id = (e as CustomEvent<{ projectId: string | null }>).detail?.projectId ?? null;
      setStudioProject(id);
      const parts = window.location.pathname.split("/");
      const at = parts.indexOf("studio");
      const chatId = at !== -1 ? parts[at + 1] : "";
      if (!chatId) return;
      const base = import.meta.env.VITE_API_URL || "https://api.classgrid.in";
      const res = await fetchWithRescue(`${base}/api/ai/sessions/${chatId}`, { credentials: "include" }).catch(() => null);
      const chat = res?.ok ? await res.json().catch(() => null) : null;
      if (chat && (chat.projectId || null) === id) return; // the open chat is already in this project
      // The open chat has no project yet: it joins the picked project and stays open
      if (id) {
        if (chat && !chat.projectId) {
          const linked = await fetchWithRescue(`${base}/api/ide/projects/${id}/chats`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: chatId }),
          }).catch(() => null);
          if (linked?.ok) { window.dispatchEvent(new Event("agent:refresh-sessions")); return; }
        }
      }
      // The open chat belongs to the old project: start a new chat for the new one (like Project Mode)
      if (window.location.pathname.split("/")[at + 1] === chatId) {
        window.history.pushState({}, "", parts.slice(0, at + 1).join("/"));
        window.dispatchEvent(new PopStateEvent("popstate"));
        window.dispatchEvent(new Event("agent:new-chat"));
      }
    };
    window.addEventListener("studio:project-changed", onChange);
    return () => window.removeEventListener("studio:project-changed", onChange);
  }, []);
  // The picked project's code is downloaded onto the sandbox for the agent (no code editor in Studio). Kept if it is
  // already there. Same checks as Project Mode first: GitHub connected, and the Classgrid app on the project's repo.
  const [filesReload, setFilesReload] = useState(0);
  const [gate, setGate] = useState<{ kind: "github" | "app"; installUrl?: string } | null>(null);
  const [openTick, setOpenTick] = useState(0);
  const [preparing, setPreparing] = useState(false); // the project's code is being downloaded for the agent
  useEffect(() => {
    setGate(null);
    if (!studioProject) return;
    let gone = false;
    const base = import.meta.env.VITE_API_URL || "https://api.classgrid.in";
    (async () => {
      const repo = (() => {
        try { return (JSON.parse(localStorage.getItem("cg_studio_projects") || "[]") as { id: string; repo?: string | null }[]).find((x) => x.id === studioProject)?.repo || null; } catch { return null; }
      })();
      // (the GitHub app box is for the website only, never in the desktop app)
      if (repo && !(window as { classgridDesktop?: { isDesktop?: boolean } }).classgridDesktop?.isDesktop) {
        const st = await fetchWithRescue(`${base}/api/github-app/status?repo=${encodeURIComponent(repo)}`, { credentials: "include" }).catch(() => null);
        const app = st?.ok ? await st.json().catch(() => null) : null;
        if (gone) return;
        if (app?.ready && !app.installed) { setGate({ kind: "app", installUrl: app.installUrl }); return; }
      }
      setPreparing(true);
      const res = await fetchWithRescue(`${base}/api/ide/projects/${studioProject}/open`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume: true, noEditor: true, deviceId: thisDeviceId() || undefined }),
      }).catch(() => null);
      if (!gone) setPreparing(false);
      if (gone || !res) return;
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setFilesReload((n) => n + 1);
        if (data.backup) toast.info(`Your unpushed work from last time was saved on GitHub, in the branch ${data.backup}.`, { duration: 10000 });
        // Opened from this computer's copy: say what came from GitHub (nothing when it was already up to date)
        if (data.local && data.message && !/^Already up to date/.test(data.message)) toast.success(data.message, { duration: 6000 });
        return;
      }
      if (data.error === "github_not_connected") setGate({ kind: "github" });
      else toast.error(data.error || "Could not get this project's code ready");
    })();
    return () => { gone = true; setPreparing(false); };
  }, [studioProject, openTick]);
  // Desktop app: the project now opens on this computer (already up to date) or in the cloud (got ready again)
  useEffect(() => {
    const onPlace = (e: Event) => {
      const p = (e as CustomEvent<{ project?: { id: string } }>).detail?.project;
      if (!p || p.id !== studioProject) return;
      if (thisComputerCopy(p)?.here) setFilesReload((n) => n + 1);
      else setOpenTick((n) => n + 1);
    };
    window.addEventListener(PROJECT_PLACE_EVENT, onPlace);
    return () => window.removeEventListener(PROJECT_PLACE_EVENT, onPlace);
  }, [studioProject]);
  // Work saved to GitHub by itself after an answer: one short line
  useEffect(() => listenProjectSaved(), []);
  // Back from GitHub (app installed or GitHub connected): check again
  useEffect(() => {
    if (!gate) return;
    const again = () => { if (document.visibilityState === "visible") setOpenTick((n) => n + 1); };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => { window.removeEventListener("focus", again); document.removeEventListener("visibilitychange", again); };
  }, [gate]);

  // The agent (or its Browser worker) uses the browser: the pane opens on the Browser tab, so the user watches it
  useEffect(() => {
    const onTool = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      if (d.phase !== "start" || !/^browser_/.test(String(d.tool || ""))) return;
      setPane((p) => (p.open ? p : { ...p, open: true }));
      setTabs((t) => {
        const b = t.find((x) => x.kind === "browser");
        if (b) { setActive(b.id); return t; }
        const id = `browser-${Date.now()}`;
        setActive(id);
        return [...t, { id, kind: "browser" }];
      });
    };
    window.addEventListener("agent:tool", onTool);
    return () => window.removeEventListener("agent:tool", onTool);
  }, []);

  // "Review" under an answer: the pane opens on the Review tab, which shows that answer (StudioReviewView listens too).
  // The listener is set once and calls the latest showTab (kept in a ref below, where showTab is defined), so the
  // open Review tab is found instead of a second one being added.
  const showTabRef = useRef<(kind: TabKind) => void>(() => {});
  useEffect(() => {
    const onReview = (e: Event) => {
      const d = (e as CustomEvent<{ mode?: string }>).detail;
      if (d?.mode === "review") showTabRef.current("review");
    };
    window.addEventListener(REVIEW_CHECKPOINT_EVENT, onReview);
    return () => window.removeEventListener(REVIEW_CHECKPOINT_EVENT, onReview);
  }, []);

  // A file clicked in the agent's steps opens in the Files tab, at those lines
  const [reveal, setReveal] = useState<{ path: string; startLine?: number; endLine?: number; n: number } | null>(null);
  useEffect(() => {
    // The open project's files (paths from its root), or null when no project is open or they can't be listed
    const projectFiles = async (): Promise<string[] | null> => {
      const id = (() => { try { return (sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open")); } catch { return null; } })();
      if (!id) return null;
      const base = import.meta.env.VITE_API_URL || "https://api.classgrid.in";
      const folder = localFolderOf(id);
      const res = folder ? null : await fetchWithRescue(`${base}/api/ide/projects/${id}/files`, { credentials: "include" }).catch(() => null);
      const data = folder ? await listLocalFiles(folder) : res?.ok ? await res.json().catch(() => null) : null;
      return Array.isArray(data?.files) ? data.files.filter((f: { path: string; type: string }) => f.type === "file").map((f: { path: string }) => f.path) : null;
    };
    const onOpenFile = async (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      // A file anywhere on this computer (desktop app, full path): its own file tab
      if (/^[A-Za-z]:[\\/]/.test(String(d.path || ""))) { window.dispatchEvent(new CustomEvent(OPEN_LOCAL_FILE_EVENT, { detail: { path: d.path } })); return; }
      if (d.plan && !d.path) {
        const files = await projectFiles();
        if (!files) { toast("The plan file opens in Files once a project is picked"); return; }
        const plans = files.filter((f) => /^plan\/[^/]+\.md$/i.test(f));
        if (!plans.length) { toast.error("There is no plan file in the plan/ folder yet"); return; }
        const words = String(d.planTitle || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
        const best = plans.reduce((a, b) => (words.filter((w) => b.toLowerCase().includes(w)).length > words.filter((w) => a.toLowerCase().includes(w)).length ? b : a), plans[plans.length - 1] as string);
        d.path = best;
      }
      if (!d.path || d.folder) return;
      // The AI named the file without all its folders ("extension.js", "desktop/main.js"): the project's file whose path
      // ends that way (the shortest path when there are several), instead of "File not found"
      const want = String(d.path).replace(/\\/g, "/").replace(/^\.?\/+/, "");
      const files = await projectFiles();
      if (files && !files.includes(want)) {
        const hits = files.filter((f) => f.toLowerCase() === want.toLowerCase() || f.toLowerCase().endsWith(`/${want.toLowerCase()}`)).sort((a, b) => a.length - b.length);
        if (hits.length) d.path = hits[0];
      }
      setPane((p) => ({ ...p, open: true }));
      setTabs((t) => (t.some((x) => x.kind === "files") ? t : [...t, { id: `files-${Date.now()}`, kind: "files" }]));
      setTabs((t) => { const f = t.find((x) => x.kind === "files"); if (f) setActive(f.id); return t; });
      setReveal({ path: String(d.path).replace(/^\/+/, ""), startLine: d.startLine, endLine: d.endLine, n: Date.now() });
    };
    window.addEventListener(OPEN_PROJECT_FILE_EVENT, onOpenFile);
    return () => window.removeEventListener(OPEN_PROJECT_FILE_EVENT, onOpenFile);
  }, []);

  // Desktop app: a file on this computer the agent worked on (or the user clicked) opens in its own tab, like a
  // code editor's agent; the same file opens in the tab it already has
  useEffect(() => {
    (window as unknown as { __cgStudioFiles?: boolean }).__cgStudioFiles = true;
    const onOpen = (e: Event) => {
      const path = String((e as CustomEvent<{ path?: string }>).detail?.path || "");
      if (!path) return;
      setPane((p) => (p.open ? p : { ...p, open: true }));
      setTabs((t) => {
        const same = t.find((x) => x.kind === "file" && x.path?.toLowerCase() === path.toLowerCase());
        if (same) { setActive(same.id); return t; }
        const id = `file-${Date.now()}`;
        setActive(id);
        return [...t, { id, kind: "file", path }];
      });
    };
    window.addEventListener(OPEN_LOCAL_FILE_EVENT, onOpen);
    return () => { window.removeEventListener(OPEN_LOCAL_FILE_EVENT, onOpen); (window as unknown as { __cgStudioFiles?: boolean }).__cgStudioFiles = false; };
  }, []);

  // A file opened from the chat (an attachment, a file the AI made) opens in its own tab here, in our own viewer, not
  // full screen; the same file opens in the tab it already has (owner, 2026-11-30)
  useEffect(() => {
    (window as unknown as { __cgStudioFileViews?: boolean }).__cgStudioFileViews = true;
    const onOpen = (e: Event) => {
      const view = (e as CustomEvent<StudioFileView>).detail;
      if (!view?.src) return;
      setPane((p) => (p.open ? p : { ...p, open: true }));
      setTabs((t) => {
        const same = t.find((x) => x.kind === "view" && x.view?.src === view.src);
        if (same) { setActive(same.id); return t; }
        const id = `view-${Date.now()}`;
        setActive(id);
        return [...t, { id, kind: "view", view }];
      });
    };
    window.addEventListener(OPEN_FILE_VIEW_EVENT, onOpen);
    return () => { window.removeEventListener(OPEN_FILE_VIEW_EVENT, onOpen); (window as unknown as { __cgStudioFileViews?: boolean }).__cgStudioFileViews = false; };
  }, []);

  // A live doc opens in its own tab beside the chat (the same doc opens in the tab it already has): from the chat's
  // "Open" on a doc the AI made, from a doc's own page ("Chat"), or from the address (?doc=<id>, with ?ask=<message>
  // to send the AI a message about it, e.g. a comment sent to Classgrid AI)
  useEffect(() => {
    // (a published page opens the same way: kind "page", ?page=<id>)
    const show = (docId: string, kind: "doc" | "page" = "doc") => {
      if (!/^[0-9a-f]{24}$/i.test(docId)) return;
      setPane((p) => (p.open ? p : { ...p, open: true }));
      setTabs((t) => {
        const same = t.find((x) => x.kind === kind && x.docId === docId);
        if (same) { setActive(same.id); return t; }
        const id = `${kind}-${docId}`;
        setActive(id);
        return [...t, { id, kind, docId }];
      });
    };
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ id?: string; kind?: string }>).detail;
      show(String(detail?.id || ""), detail?.kind === "page" ? "page" : "doc");
    };
    window.addEventListener(OPEN_DOC_EVENT, onOpen);
    const query = new URLSearchParams(window.location.search);
    const pageFromAddress = query.get("page");
    const fromAddress = query.get("doc") || pageFromAddress;
    let asking: ReturnType<typeof setTimeout> | undefined;
    if (fromAddress) {
      show(fromAddress, query.get("doc") ? "doc" : "page");
      const ask = query.get("ask");
      query.delete("doc");
      query.delete("page");
      query.delete("ask");
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${query.toString() ? `?${query.toString()}` : ""}`);
      // (the chat is given a moment to open before the message is handed to it)
      if (ask) asking = setTimeout(() => window.dispatchEvent(new CustomEvent("agent:ask", { detail: { text: ask } })), 900);
    }
    return () => { window.removeEventListener(OPEN_DOC_EVENT, onOpen); if (asking) clearTimeout(asking); };
  }, []);

  // Desktop app: the browser tab shows the open page's name and icon
  const [browserPage, setBrowserPage] = useState<{ url: string; title: string }>({ url: "", title: "" });
  useEffect(() => {
    const d = (window as unknown as { classgridDesktop?: { browserState?: () => Promise<{ url: string; title: string } | null>; onBrowser?: (fn: (m: any) => void) => () => void } }).classgridDesktop;
    if (!d?.onBrowser) return;
    d.browserState?.().then((st) => { if (st) setBrowserPage({ url: st.url || "", title: st.title || "" }); }).catch(() => {});
    return d.onBrowser((m) => { if (m?.type === "nav") setBrowserPage({ url: m.url || "", title: m.title || "" }); });
  }, []);

  // (read again when a project changes elsewhere: Mastero started or finished, renamed, a new photo)
  const [projectsSeen, setProjectsSeen] = useState(0);
  useEffect(() => {
    const again = () => setProjectsSeen((n) => n + 1);
    window.addEventListener("studio:projects-changed", again);
    return () => window.removeEventListener("studio:projects-changed", again);
  }, []);
  const studioProjectInfo = useMemo<{ name: string; repo: string | null; pushHere: boolean } | null>(() => {
    try {
      const list = JSON.parse(localStorage.getItem("cg_studio_projects") || "[]");
      const p = (Array.isArray(list) ? list : []).find((x: { id: string }) => x.id === studioProject);
      if (!p) return null;
      // The pane's Push is the cloud copy's push. It isn't for a project being made Mastero (nothing Mastero shows before
      // Finish), nor in the desktop app for a project whose copy is on this computer: its Push is in the Project tab
      const here = onDesktop() && (p.location === "local" || !!thisComputerCopy(p)?.here);
      return { name: p.name, repo: p.repo || null, pushHere: !!p.repo && !p.masteroPending && !here };
    } catch { return null; }
  }, [studioProject, filesReload, projectsSeen]);
  const studioProjectName = studioProjectInfo?.name || null;

  // Push to GitHub, like Project Mode's button: commit everything and push it (to the project's open pull request)
  const [pushOpen, setPushOpen] = useState(false);
  const [pushing, setPushing] = useState(false);
  const confirmPush = async (message: string) => {
    if (!studioProject) return;
    setPushing(true);
    try {
      const base = import.meta.env.VITE_API_URL || "https://api.classgrid.in";
      const res = await fetchWithRescue(`${base}/api/ide/projects/${studioProject}/push`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not push to GitHub");
      toast.success(data.message || "Pushed to GitHub");
      setPushOpen(false);
    } catch (e: any) {
      toast.error(e?.message || "Could not push to GitHub");
    } finally {
      setPushing(false);
    }
  };
  const { state: sidebarState, isMobile, toggleSidebar, setOpen: setSidebarOpen, setOpenMobile } = useSidebar();
  // A phone: the chat list is a sheet over the chat, so it closes once a chat or a page was picked in it (it stayed
  // open over the chat that was just opened; owner, 2026-12-27: "why does it not auto hide")
  // (the website only, phoneWeb: the desktop app's narrow window is as it was)
  useEffect(() => { if (isMobile && phoneWeb()) setOpenMobile(false); }, [pathname, isMobile, setOpenMobile]);
  const [sidebarW, setSidebarW] = useState<number>(() => {
    // (website: the left sidebar is not resizable, it is always its normal width; only the right pane is dragged.
    // A sidebar dragged wide left too little room for the chat beside the pane; owner, 2026-12-03)
    if (import.meta.env.VITE_EDITOR !== "1") return WEB_SIDEBAR; // (the desktop app too, 2026-12-03)
    try { const n = Number(localStorage.getItem(SIDEBAR_KEY)); if (n >= MIN_SIDEBAR) return Math.min(n, MAX_SIDEBAR); } catch { /* storage blocked */ }
    return 256;
  });
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_HIDDEN_KEY) === "1"; } catch { return false; }
  });

  useEffect(() => {
    if (resizing) return; // (written once when a drag of the pane's edge ends, not at every step of it)
    try { localStorage.setItem(PANE_KEY, JSON.stringify(pane)); } catch { /* storage blocked */ }
  }, [pane, resizing]);

  // While the chat scrolls, the sidebar button fades out (styles/global.css); it comes back once scrolling stops
  const chatColRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const col = chatColRef.current;
    if (!col) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onScroll = (e: Event) => {
      // Scrolling the question list's own card is not the chat scrolling: the card stays open
      if (e.target instanceof Element && e.target.closest(".studio-question-dots")) return;
      document.documentElement.classList.add("studio-scrolling");
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => document.documentElement.classList.remove("studio-scrolling"), 450);
    };
    col.addEventListener("scroll", onScroll, true); // the chat's own scrolling list is inside: catch its scroll too
    return () => { col.removeEventListener("scroll", onScroll, true); if (timer) clearTimeout(timer); document.documentElement.classList.remove("studio-scrolling"); };
  }, []);

  // With the top bar hidden the left sidebar's button floats over the chat's top left corner. In a wide chat the
  // messages sit in the middle and pass beside it; in a narrow one (the right pane open) they reach the corner and
  // the button lay over their words (owner's screenshot, 2026-12-22: "it goes into the text ... hide your floating
  // left sidebar button so it does not overlap"). <html> says when the chat is that narrow, and the styles take the
  // button away for as long as it is (chat-dark.css, section 17). The messages are 48rem wide at most, with the
  // button's 3.25rem needed on each side of them.
  useEffect(() => {
    const col = chatColRef.current;
    if (!col || !TOP_BAR_HIDES) return;
    const root = document.documentElement;
    const note = () => {
      const rem = parseFloat(getComputedStyle(root).fontSize) || 16;
      const width = col.clientWidth;
      root.toggleAttribute("data-cg-chat-tight", width > 0 && width < 54.5 * rem);
    };
    note();
    const watch = new ResizeObserver(note);
    watch.observe(col);
    return () => { watch.disconnect(); root.removeAttribute("data-cg-chat-tight"); };
  }, []);

  // Website and desktop app: the chat list on the left, the chat and the right pane share the window (owner, 2026-12-03).
  // - The pane keeps the width the user dragged it to. Nothing but the user's own drag changes that width. (Code used
  //   to make it narrower whenever the chat got tight: after every drag it was pushed back, and when the chat list
  //   was opened it went down to its smallest width, because the chat was measured while the list was still sliding
  //   in and the same missing width was taken off again and again; owner, 2026-12-03: "my right sidebar gets pushed".)
  // - With too little room for it (the chat list was opened, the window got smaller) the pane is only SHOWN narrower,
  //   so that the chat keeps MIN_CHAT: its max-width is PANE_ROOM, worked out from the row's width, which is kept on
  //   the row as --studio-room. As soon as there is room again it is back at the user's width.
  // - Dragged wider than fits beside the chat list, the chat list closes by itself and the pane goes on following the
  //   mouse; dragged back, the list returns (startResize). The list also closes when the window is too small for all
  //   three at their smallest. A list closed this way comes back when there is room again (the pane closed or made
  //   narrower, the window wider); one the user closed stays closed, and one the user opened is not closed for a
  //   wide pane.
  const sidebarAutoClosed = useRef(false);
  const sidebarStateRef = useRef(sidebarState);
  sidebarStateRef.current = sidebarState;
  // (a chat list that is open again, by the user or by this, is no longer "closed by this")
  useEffect(() => { if (sidebarState === "expanded") sidebarAutoClosed.current = false; }, [sidebarState]);
  // The row's width: given to the pane at once (its shown width follows it in the same frame, with no render), and
  // in `room` once it has stopped changing.
  // It is written on the pane's two boxes only (--studio-room does not pass down to what is inside them: styles/
  // global.css). Until 2026-12-04 it was written on the row, and a value on the row passes down to everything in the
  // chat and the pane: at every step of a window resize, of full screen coming or going and of the chat list sliding,
  // the browser worked out the style of every element in both again.
  const roomPx = useRef(0);
  const paneBoxes = useRef<(HTMLElement | null)[]>([null, null]);
  const giveRoom = (el: HTMLElement | null) => { if (el && roomPx.current) el.style.setProperty("--studio-room", `${roomPx.current}px`); };
  const paneOuterRef = useCallback((el: HTMLDivElement | null) => { paneBoxes.current[0] = el; giveRoom(el); }, []);
  const paneInnerRef = useCallback((el: HTMLDivElement | null) => { paneBoxes.current[1] = el; giveRoom(el); }, []);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let first = true;
    const note = () => {
      const width = Math.round(row.getBoundingClientRect().width);
      if (!width) return;
      roomPx.current = width;
      paneBoxes.current.forEach(giveRoom);
      if (timer) clearTimeout(timer);
      if (first) { first = false; setRoom(width); return; }
      timer = setTimeout(() => setRoom(width), 160);
    };
    note();
    const watch = new ResizeObserver(note);
    watch.observe(row);
    return () => { watch.disconnect(); if (timer) clearTimeout(timer); };
  }, []);
  // (the window's width, once a resize has stopped)
  const [winW, setWinW] = useState(() => window.innerWidth);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => setWinW(window.innerWidth), 120); };
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("resize", onResize); if (timer) clearTimeout(timer); };
  }, []);
  // The chat list gives way, or comes back. Runs when the pane opens, closes or gets another width and when the window
  // is resized; NOT when the chat list itself is opened or closed, so it never undoes what the user just did.
  useEffect(() => {
    if (!AUTO_SIDES || isMobile || resizing) return; // (while the pane is dragged, startResize decides)
    const roomNow = rowRef.current?.getBoundingClientRect().width || 0;
    if (!roomNow) return;
    const CHAT_SMALLEST = MIN_CHAT + 20;
    if (sidebarStateRef.current === "expanded") {
      // (no room for the three even with the pane at its smallest)
      if (paneOpen && !maximized && roomNow - MIN_PANE < CHAT_SMALLEST) { sidebarAutoClosed.current = true; setSidebarOpen(false); }
    } else if (sidebarAutoClosed.current && (!paneOpen || roomNow - sidebarW - pane.width >= MIN_CHAT + 16)) {
      sidebarAutoClosed.current = false;
      setSidebarOpen(true);
    }
  }, [paneOpen, maximized, pane.width, resizing, winW, isMobile, sidebarW, setSidebarOpen]);

  // The grey left sidebar of Studio Mode (styles/global.css), only while this page is open
  useEffect(() => {
    document.documentElement.classList.add("studio-mode");
    return () => document.documentElement.classList.remove("studio-mode");
  }, []);

  // The left sidebar's width (styles/global.css reads it), remembered between visits
  useEffect(() => {
    document.documentElement.style.setProperty("--studio-sidebar-width", `${sidebarW}px`);
    try { localStorage.setItem(SIDEBAR_KEY, String(sidebarW)); } catch { /* storage blocked */ }
  }, [sidebarW]);
  useEffect(() => () => { document.documentElement.style.removeProperty("--studio-sidebar-width"); }, []);

  // The icon strip can be dragged away completely; then the sidebar button brings the icon strip back
  const hidden = sidebarHidden && sidebarState === "collapsed" && !isMobile;
  useEffect(() => {
    document.documentElement.classList.toggle("studio-sidebar-hidden", hidden);
    try { localStorage.setItem(SIDEBAR_HIDDEN_KEY, sidebarHidden ? "1" : "0"); } catch { /* storage blocked */ }
    if (!hidden) return;
    const onTrigger = (e: MouseEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.('[data-slot="sidebar-trigger"]')) return;
      e.stopPropagation();
      e.preventDefault();
      setSidebarHidden(false);
    };
    window.addEventListener("click", onTrigger, true);
    return () => window.removeEventListener("click", onTrigger, true);
  }, [hidden, sidebarHidden]);
  useEffect(() => () => { document.documentElement.classList.remove("studio-sidebar-hidden"); }, []);
  useEffect(() => { if (sidebarState === "expanded") setSidebarHidden(false); }, [sidebarState]);

  // A file opened on the right side (from the chat): the left sidebar folds away completely, so the chat and its box
  // keep their room (owner, 2026-11-30). The sidebar button brings it back.
  // On the website and in the desktop app this was switched off on 2026-12-03 ("don't hide the chat sidebar for no
  // reason") and put back the next day at the owner's word: with the list left open there were three columns side by
  // side, and every time the list opened or closed the pane was squeezed and the document in it drawn again, which
  // lagged ("in our old setup when we send a PDF or the AI makes one we hide the left side panel").
  useEffect(() => {
    if (isMobile) return;
    const onFile = () => {
      setSidebarOpen(false);
      // (Classgrid Code keeps a narrow column of icons when its sidebar is closed: that goes too. The website and the
      // desktop app have no such column, and there this would make the sidebar button need two clicks to open the list.)
      if (import.meta.env.VITE_EDITOR === "1") setSidebarHidden(true);
    };
    window.addEventListener(OPEN_FILE_VIEW_EVENT, onFile);
    return () => window.removeEventListener(OPEN_FILE_VIEW_EVENT, onFile);
  }, [isMobile, setSidebarOpen]);

  // Icon strip: drag its edge to the left to hide it completely
  const startStripDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setSidebarResizing(true);
    const move = (ev: PointerEvent) => setSidebarHidden(ev.clientX < 36);
    const up = () => {
      setSidebarResizing(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", up);
  };

  const openTab = useCallback((kind: TabKind) => {
    // Files and Terminal open once; a Browser tab can be opened again
    const existing = kind !== "browser" ? tabs.find((t) => t.kind === kind) : undefined;
    if (existing) { setActive(existing.id); return; }
    const id = `${kind}-${Date.now()}`;
    setTabs((t) => [...t, { id, kind }]);
    setActive(id);
  }, [tabs]);

  // The chat's Overview menu: open the pane on Review, Files or Terminal
  useEffect(() => {
    const onOpen = (e: Event) => {
      const kind = (e as CustomEvent<{ kind: TabKind }>).detail?.kind;
      if (!kind || !(kind in TAB_INFO) || !tabHere(kind)) return;
      setPane((p) => (p.open ? p : { ...p, open: true }));
      openTab(kind);
    };
    window.addEventListener("studio:open-tab", onOpen);
    return () => window.removeEventListener("studio:open-tab", onOpen);
  }, [openTab]);
  // How many of the agent's background commands are running now (shown in the Overview menu)
  useEffect(() => {
    const running = new Set<string>();
    for (const t of terminal.entries) {
      const id = t.output.match(/(?:Started|Stopped) background command ([a-f0-9]{8})|Background command ([a-f0-9]{8}): finished/);
      const job = id?.[1] || id?.[2];
      if (!job) continue;
      if (t.tool === "start_background_command") running.add(job);
      else if (/Stopped background command|: finished/.test(t.output)) running.delete(job);
    }
    (window as any).__cgStudioBgCount = running.size;
    window.dispatchEvent(new CustomEvent("studio:bg-count", { detail: running.size }));
  }, [terminal.entries]);

  // (a file tab left open in the background is kept, hidden: its video or sound stops playing when it is left)
  useEffect(() => {
    document.querySelectorAll<HTMLMediaElement>('[data-file-tab="off"] video, [data-file-tab="off"] audio').forEach((m) => { if (!m.paused) m.pause(); });
  }, [active]);

  const closeTab = (id: string) => {
    setTabs((t) => {
      const next = t.filter((x) => x.id !== id);
      if (active === id) setActive(next.length ? next[next.length - 1]?.id ?? null : null);
      return next;
    });
  };

  // Share Grid is a conversation's tab: once a project is open (the chat was given one, or a project's chat was
  // opened), it closes, as a project chat has none
  useEffect(() => {
    if (!studioProject) return;
    const share = tabs.find((t) => t.kind === "share");
    if (share) closeTab(share.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studioProject, tabs]);

  // Drag the line between the chat and the pane (same handle as Project Mode): the two sides can come close
  const startResize = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const row = rowRef.current;
    if (!row) return;
    setResizing(true);
    const rect = row.getBoundingClientRect();
    // The room for the chat and the pane with the chat list shown, and with it closed (website and desktop app: the
    // closed list takes no room, the icon strip is outside the row)
    const auto = AUTO_SIDES && !isMobile;
    const roomClosed = rect.width + (sidebarStateRef.current === "expanded" ? sidebarW : 0);
    const roomOpen = roomClosed - sidebarW;
    const move = (ev: PointerEvent) => {
      const want = rect.right - ev.clientX;
      let room = rect.width;
      if (auto) {
        const open = sidebarStateRef.current === "expanded";
        room = open ? roomOpen : roomClosed;
        // Dragged wider than fits beside the chat list: the list closes, the pane goes on following the mouse.
        // Dragged back to where both fit: the list this closed returns. (24px each way, so it does not flicker.)
        if (open && want > roomOpen - MIN_CHAT + 24) { sidebarAutoClosed.current = true; setSidebarOpen(false); room = roomClosed; }
        else if (!open && sidebarAutoClosed.current && want <= roomOpen - MIN_CHAT - 24) { sidebarAutoClosed.current = false; setSidebarOpen(true); room = roomOpen; }
      }
      const width = Math.min(Math.max(want, MIN_PANE), Math.max(MIN_PANE, room - MIN_CHAT));
      setPane((p) => ({ ...p, width: Math.round(width) }));
    };
    const up = () => {
      setResizing(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", up);
  };

  // (website: the sidebar's edge is dragged to close or open the chat list, not to resize it: AgentSidebar.tsx,
  // with the icon strip, so it works on every page)
  // Drag the line between the left sidebar and the chat: the sidebar gets wider, the chat never gets too narrow
  const startSidebarResize = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setSidebarResizing(true);
    document.documentElement.classList.add("studio-resizing");
    // Dragged well past the normal width to the left: the sidebar closes when the mouse is let go (like VS Code)
    let collapse = false;
    const move = (ev: PointerEvent) => {
      const right = paneOpen ? (maximized ? window.innerWidth : pane.width) : 48;
      const max = Math.min(MAX_SIDEBAR, window.innerWidth - right - MIN_CHAT);
      collapse = ev.clientX < MIN_SIDEBAR * 0.6;
      setSidebarW(Math.round(Math.min(Math.max(ev.clientX, MIN_SIDEBAR), Math.max(MIN_SIDEBAR, max))));
    };
    const up = () => {
      if (collapse) toggleSidebar();
      setSidebarResizing(false);
      document.documentElement.classList.remove("studio-resizing");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", up);
  };

  // Desktop app: Studio's File / Edit / View / Help menu in the app's top bar, like Cursor
  const navigate = useNavigate();
  const titleSlot = import.meta.env.VITE_DESKTOP === "1" ? document.getElementById("cg-titlebar-slot") : null;
  const showTab = (kind: TabKind) => { setPane((p) => (p.open ? p : { ...p, open: true })); openTab(kind); };
  showTabRef.current = showTab;
  // File → Open Folder / Open File: the folder (or the file's folder) on this computer becomes Studio's project; a
  // picked file also opens beside the chat
  const openFolderProject = async (folder?: string) => {
    const made = await openLocalFolder(folder);
    if (!made) return false;
    openStudioProject(made.id);
    window.dispatchEvent(new Event("studio:projects-changed"));
    return true;
  };
  const openFileProject = async () => {
    const picked = await (window as { classgridDesktop?: { pickFile?: () => Promise<{ file?: string; folder?: string; error?: string } | null> } }).classgridDesktop?.pickFile?.();
    if (!picked) return;
    if (picked.error || !picked.file || !picked.folder) { toast.error(picked.error || "Couldn't open that file"); return; }
    if (await openFolderProject(picked.folder)) window.dispatchEvent(new CustomEvent(OPEN_PROJECT_FILE_EVENT, { detail: { path: picked.file } }));
  };
  const studioMenus: MenuSpec[] = [
    { label: "File", items: [
      { label: "New Chat", run: () => window.dispatchEvent(new CustomEvent("agent:new-chat")) },
      "-",
      { label: "Open File…", run: () => { void openFileProject(); } },
      { label: "Open Folder…", run: () => { void openFolderProject(); } },
      "-",
      { label: "New Browser Tab", run: () => showTab("browser") },
      { label: "New Terminal", run: () => showTab("terminal") },
      "-",
      { label: "Open Project", run: () => navigate(window.location.pathname.startsWith("/superadmin") ? "/superadmin/studio/project" : "/c/studio/project") },
      "-",
      // (through the app, so Remote PC's tray keeps Classgrid running; window.close() would end the app)
      { label: "Close Window", run: () => { const d = (window as { classgridDesktop?: { closeWindow?: () => void } }).classgridDesktop; if (d?.closeWindow) d.closeWindow(); else window.close(); } },
    ] },
    { label: "Edit", items: [
      { label: "Undo", keys: "Ctrl+Z", run: () => editAction("undo") },
      { label: "Redo", keys: "Ctrl+Y", run: () => editAction("redo") },
      "-",
      { label: "Cut", keys: "Ctrl+X", run: () => editAction("cut") },
      { label: "Copy", keys: "Ctrl+C", run: () => editAction("copy") },
      { label: "Paste", keys: "Ctrl+V", run: () => editAction("paste") },
      "-",
      { label: "Select All", keys: "Ctrl+A", run: () => editAction("selectAll") },
    ] },
    { label: "View", items: [
      ...(["browser", "files", "terminal", "review", "project", "shots", "uploads", "agents"] as TabKind[]).filter(tabHere).map((kind) => ({ label: TAB_INFO[kind].label, run: () => showTab(kind) })),
      "-",
      { label: "Show or Hide Sidebar", run: toggleSidebar },
      { label: "Show or Hide Pane", run: () => { setMaximized(false); setPane((p) => ({ ...p, open: !p.open })); } },
    ] },
    { label: "Help", items: [
      // Home Page, Changelog and Support live here in the desktop app (not in the profile menu)
      ...([
        ["Docs", "https://classgrid.in/docs"],
        "-",
        ["Home Page", "https://classgrid.in"],
        ["Changelog", "https://classgrid.in/changelog"],
        ["Support", "https://classgrid.in/support/ticket"],
      ] as const).map((it): MenuEntry => (it === "-" ? "-" : { label: it[0], run: () => (window as any).classgridDesktop?.openExternal?.(it[1]) })),
    ] },
  ];

  const activeTab = tabs.find((t) => t.id === active) || null;
  // (one function for the whole visit, so the Review tab is skipped when the page renders again with nothing new for it)
  const reloadFiles = useCallback(() => setFilesReload((n) => n + 1), []);
  // The chat is made once and put in the row as it is. This page renders again at every step of a drag of the pane's
  // edge, and whenever a tab, the terminal or the chat list changes; none of that concerns the chat, and rendering the
  // whole conversation each time is what made the drag lag. It is made again only when the pane opens or closes (the
  // chat's own menu shows while the pane is closed).
  const chatPanel = useMemo(() => (
    <AskAiPanel
      open={true}
      onOpenChange={() => {}}
      variant="full-page"
      pageContext={{ path: "/c/studio", title: "Studio" }}
      // (the project tab on top of the message box, in the desktop app and on the website: taken off the website
      // on 2026-12-01 and put back the next day, both at the owner's word)
      // (not on a phone: a project is code, worked on at a computer; owner, 2026-12-27)
      inputHeader={phone ? undefined : <StudioProjectPicker />}
      studioMenu={!paneOpen}
    />
  ), [paneOpen, phone]);

  const quick = reduce ? { duration: 0 } : { duration: 0.2, ease: EASE };
  const pill = reduce ? { duration: 0 } : { type: "spring" as const, stiffness: 520, damping: 40 };
  const iconBtn = "flex items-center justify-center size-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-[color,background-color,transform] duration-150 active:scale-[0.94]";
  // The top bar going and coming is Framer Motion's (owner, 2026-12-22: "it is not smooth when I hide the top bar",
  // "add framer motion"): its ground slides up, the card rises and the buttons glide to their floating places, all
  // on one clock, 320ms on Studio's easing. The bar's parts drawn by other files ("project / chat" and the chat's
  // buttons) keep the same time and easing in their styles (chat-dark.css, section 17).
  const barMove = reduce ? { duration: 0 } : { duration: 0.32, ease: EASE };
  // (a button left floating over the chat while the bar is hidden is plain, as it is on the bar: no edge, no shade
  // and no ground of its own; owner, about the first build's: "I do not want those")
  const topButton = "absolute z-20 flex items-center justify-center size-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer";
  // (their places, in pixels from the chat's top right corner: on the bar, and floating a little further in)
  const topButtonAt = (fromRight: 0 | 1) => ({ top: barOff ? 16 : 12, right: (barOff ? 20 : 12) + fromRight * 36 });

  return (
    <div ref={rowRef} className="flex w-full h-full !bg-sidebar text-foreground overflow-hidden">
      {/* Floating chat, like Antigravity (owner, 2026-12-01): the row is the grey of the side panels, the chat sits on it as a
          rounded card with a small gap around it, and the right pane sits on the grey with no line */}
      {titleSlot && createPortal(<DesktopMenuBar menus={studioMenus} />, titleSlot)}
      {/* Chat */}
      <div ref={chatColRef} className={`studio-chat @container relative min-w-0 flex-1 flex flex-col mr-2 mb-2 overflow-hidden bg-background ${maximized && paneOpen ? "hidden" : ""}`}>
        {/* One solid top bar (the sidebar button, "project / chat" and the chat's buttons sit on it): the messages scroll
            under it instead of showing behind them, like Antigravity */}
        {/* (with a line under it, level with the right side's line; owner, 2026-11-30) */}
        {/* (the top bar hidden with its button: the bar's ground slides up out of the chat and the card rises to the
            top, with the same small gap it has on its right and under it. One smooth motion, the same easing as the
            rest of Studio; owner, 2026-12-22: "it is not smooth when I hide the top bar, I need smooth") */}
        <motion.div aria-hidden initial={false} animate={{ y: barOff ? "-100%" : "0%", opacity: barOff ? 0 : 1 }} transition={barMove} className="pointer-events-none absolute inset-x-0 top-0 z-[15] h-12 bg-sidebar" />
        {/* The card: it starts under the top bar (the bar sits on the grey, like Antigravity; owner, 2026-12-01). Its rounded
            corners and soft edge are drawn over the chat; the wide ring paints the grey outside the corners */}
        <motion.div aria-hidden initial={false} animate={{ top: barOff ? 8 : 48 }} transition={barMove} className="pointer-events-none absolute inset-x-0 bottom-0 z-[14] rounded-xl border border-black/[0.07] dark:border-white/[0.06] shadow-[0_0_0_16px_var(--sidebar-background)]" />
        {!isMobile && !hidden && import.meta.env.VITE_EDITOR === "1" && ( // (no resize edge on the website or in the desktop app: the edge is dragged to hide the chat list, AgentSidebar.tsx)
          <div
            onPointerDown={sidebarState === "expanded" ? startSidebarResize : startStripDrag}
            onDoubleClick={() => sidebarState === "expanded" && setSidebarW(MIN_SIDEBAR)}
            className="group absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none"
            title="Drag to resize"
          >
            <div className={`mx-auto h-full transition-all duration-200 ${sidebarResizing ? "w-[2px] bg-foreground/40" : "w-px bg-transparent group-hover:w-[2px] group-hover:bg-foreground/25"}`} />
          </div>
        )}
        {sidebarResizing && createPortal(<div className="fixed inset-0 z-[200] cursor-col-resize select-none" />, document.body)}
        {/* (a picture opened from the chat: the image viewer over the page) */}
        <ChatImageViewer />
        {/* (a phone that already has the Classgrid app: one small bar that opens this chat in the app; owner, 2026-12-27) */}
        {phone && <OpenInAppBar />}
        <AnimatePresence>
          {!pane.open && !toolPage && (
            // Hidden pane: only one button in the top right corner brings it back
            <motion.button
              key="show-pane"
              onClick={() => setPane((p) => ({ ...p, open: true }))}
              initial={reduce ? false : { opacity: 0, scale: 0.8, ...topButtonAt(0) }}
              animate={{ opacity: 1, scale: 1, ...topButtonAt(0) }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
              transition={{ ...quick, delay: reduce ? 0 : 0.12, top: barMove, right: barMove }}
              whileTap={reduce ? undefined : { scale: 0.92 }}
              className={topButton}
              title="Show pane"
              aria-label="Show pane"
            >
              <PanelRightOpen className="size-4" />
            </motion.button>
          )}
        </AnimatePresence>
        {/* The top bar's own button, beside the chat's buttons: it hides the bar and, floating with the pane's button
            at the top right corner, brings it back (lib/studioTopBar.tsx) */}
        {TOP_BAR_HIDES && !toolPage && (
          <motion.button
            type="button"
            onClick={toggleTopBar}
            title={barOff ? "Show the top bar" : "Hide the top bar"}
            aria-label={barOff ? "Show the top bar" : "Hide the top bar"}
            aria-pressed={barOff}
            initial={false}
            animate={topButtonAt(pane.open ? 0 : 1)}
            transition={barMove}
            whileTap={reduce ? undefined : { scale: 0.92 }}
            className={topButton}
          >
            <TopBarIcon className="size-4" />
          </motion.button>
        )}
        <AnimatePresence>
          {/* (both notices sit UNDER the chat's top bar, top-14: on it they lay over the "project / chat" names, and the
              two texts showed through each other in a narrow chat; owner, 2026-12-03) */}
          {/* Desktop app: no second download message (only "Get a copy on this computer" shows one) */}
          {preparing && !gate && !(window as { classgridDesktop?: { isDesktop?: boolean } }).classgridDesktop?.isDesktop && (
            <motion.div
              key="preparing"
              initial={reduce ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}
              className="absolute top-14 left-1/2 -translate-x-1/2 z-30 flex max-w-[calc(100%-1.5rem)] items-center gap-2 whitespace-nowrap rounded-full border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#1e1e1e] pl-3 pr-3.5 h-8 shadow-lg text-[12px] text-muted-foreground"
            >
              <Spinner className="size-3 text-muted-foreground" />
              {studioProjectInfo?.repo ? `Downloading ${studioProjectInfo.name} from GitHub…` : `Getting ${studioProjectInfo?.name || "the project"} ready…`}
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {gate && (
            <motion.div
              key="gate"
              initial={reduce ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}
              className="absolute top-14 left-1/2 -translate-x-1/2 z-30 w-[min(560px,calc(100%-1.5rem))] flex items-center gap-3 rounded-xl border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#1e1e1e] px-4 py-3 shadow-xl"
            >
              <img src="https://cdn.classgrid.in/classgrid_intgration/github-icon.svg" alt="" aria-hidden className="size-5 shrink-0 dark:invert" />
              <p className="flex-1 min-w-0 text-[13px]">
                {gate.kind === "app"
                  ? <>The Classgrid app is not installed on <span className="font-medium">{studioProjectInfo?.repo}</span>. Set it up in Project first.</>
                  : <>GitHub is not connected. Set it up in Project first, then come back.</>}
              </p>
              {/* GitHub and the Classgrid app are set up in one place only: Project Mode */}
              <Link to={window.location.pathname.startsWith("/superadmin") ? "/superadmin/studio/project" : "/c/studio/project"} className="shrink-0 h-8 px-3 inline-flex items-center rounded-md bg-foreground text-background text-[13px] font-medium hover:opacity-90 transition-opacity">Go to Project</Link>
            </motion.div>
          )}
        </AnimatePresence>
        {chatPanel}
      </div>

      {/* Right pane: slides in and out from the right */}
      <AnimatePresence initial={false}>
        {paneOpen && (
          <motion.div
            key="pane"
            ref={paneOuterRef}
            className={`relative shrink-0 !bg-sidebar ${maximized ? "flex-1" : ""}`}
            initial={reduce ? false : { width: 0, opacity: 0 }}
            // (shown no wider than leaves the chat its smallest width; pane.width itself is never changed for that)
            style={!maximized && AUTO_SIDES ? { maxWidth: PANE_ROOM } : undefined}
            animate={{ width: maximized ? "100%" : pane.width, opacity: 1 }}
            // Hidden, it closes from the width it is SHOWN at, and what is inside stays in sight while it closes: the
            // chat grows into the room from the first moment. Until 2026-12-04 it closed from pane.width, which is
            // wider than the shown width whenever the chat list is open beside a pane dragged wide: for the first
            // part of the slide nothing moved, while the pane had already faded, so the right side of the window
            // stood empty and then the chat jumped across (owner's recording: "when I hide the full right panel,
            // for a few seconds it shows a completely blank screen").
            exit={reduce ? { opacity: 0 } : maximized ? { width: 0, opacity: 0 } : { width: [shownPaneW, 0] }}
            transition={resizing || reduce ? { duration: 0 } : { duration: 0.38, ease: EASE }}
          >
            {!maximized && (
              <div
                onPointerDown={startResize}
                className="group absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none"
                title="Drag to resize"
              >
                <div className={`mx-auto h-full transition-all duration-200 ${resizing ? "w-[2px] bg-foreground/40" : "w-px bg-transparent group-hover:w-[2px] group-hover:bg-foreground/25"}`} />
              </div>
            )}
            {resizing && createPortal(<div className="fixed inset-0 z-[200] cursor-col-resize select-none" />, document.body)}

            {/* The content keeps its full width while the pane slides, so nothing squeezes */}
            <div className="absolute inset-0 overflow-hidden">
              <div ref={paneInnerRef} className="h-full flex flex-col" style={{ width: maximized ? "100%" : AUTO_SIDES ? `min(${pane.width}px, ${PANE_ROOM})` : pane.width }}>
                {/* Tab bar */}
                <div className={`shrink-0 flex items-center gap-1 h-12 pr-2 border-b border-border ${maximized ? "pl-14" : "pl-2"}`}>
                  <div className="flex items-center gap-1 min-w-0 overflow-x-auto [scrollbar-width:none]">
                    <AnimatePresence initial={false}>
                      {tabs.map((t) => {
                        const info = TAB_INFO[t.kind];
                        const Icon = info.Icon;
                        const label = t.kind === "file" && t.path ? baseName(t.path) : t.kind === "view" && t.view ? t.view.name || info.label : t.kind === "doc" || t.kind === "page" ? tabTitle(t.title) || info.label : t.kind === "browser" && browserPage.url ? browserPage.title || hostOf(browserPage.url) : info.label;
                        const on = t.id === active;
                        return (
                          <motion.div
                            key={t.id}
                            layout={!reduce}
                            initial={reduce ? false : { opacity: 0, scale: 0.92, x: -6 }}
                            animate={{ opacity: 1, scale: 1, x: 0 }}
                            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
                            transition={quick}
                            className={`group relative shrink-0 flex items-center gap-1.5 h-8 pl-2.5 pr-1 rounded-md text-sm cursor-pointer select-none transition-colors ${on ? "text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"}`}
                            onClick={() => setActive(t.id)}
                            title={compactTabs ? label : undefined}
                          >
                            {on && <motion.span layoutId="studio-tab-pill" className="absolute inset-0 rounded-md bg-secondary" transition={pill} />}
                            {t.kind === "file" && t.path
                              ? <span className="relative flex"><FileBadge path={t.path} /></span>
                              : t.kind === "browser" && browserPage.url ? <SiteIcon url={browserPage.url} /> : <Icon className="relative size-4 shrink-0" />}
                            {!compactTabs && <span className={`relative ${t.kind === "file" || t.kind === "view" || t.kind === "browser" ? "max-w-[160px] truncate" : t.kind === "doc" || t.kind === "page" ? "whitespace-nowrap" : ""}`}>{label}</span>}
                            <button
                              onClick={(e) => { e.stopPropagation(); closeTab(t.id); }}
                              className={`relative flex items-center justify-center size-5 rounded hover:bg-foreground/10 transition-[opacity,background-color] duration-150 ${on ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
                              aria-label={`Close ${label}`}
                            >
                              <X className="size-3.5" />
                            </button>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                  <motion.button
                    layout={!reduce}
                    onClick={() => setActive(null)}
                    transition={quick}
                    className={`relative shrink-0 ${iconBtn} ${active === null ? "!text-foreground" : ""}`}
                    title="New tab"
                    aria-label="New tab"
                  >
                    {active === null && <motion.span layoutId="studio-tab-pill" className="absolute inset-0 rounded-md bg-secondary" transition={pill} />}
                    <Plus className="relative size-4" />
                  </motion.button>
                  <div className="ml-auto shrink-0 flex items-center gap-1">
                    {studioProjectInfo?.pushHere && (
                      <button
                        onClick={() => setPushOpen(true)}
                        disabled={pushing}
                        className="flex items-center gap-1.5 h-8 px-2.5 rounded-md text-[13px] text-muted-foreground hover:text-foreground hover:bg-secondary transition-[color,background-color,transform] duration-150 active:scale-[0.96] disabled:opacity-50"
                        title={`Push to GitHub (${studioProjectInfo.repo})`}
                      >
                        <img src="https://cdn.classgrid.in/classgrid_intgration/github-icon.svg" alt="" aria-hidden className="size-4 opacity-80 dark:invert" />
                        {(maximized || shownPaneW >= 560) && <span>Push</span>}
                      </button>
                    )}
                    {/* (a phone has no smaller size to go back to) */}
                    <button
                      onClick={() => setMaximized((m) => !m)}
                      className={`${iconBtn} ${phone ? "hidden" : ""}`}
                      title={maximized ? "Restore pane" : "Maximize pane"}
                      aria-label={maximized ? "Restore pane" : "Maximize pane"}
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={maximized ? "min" : "max"}
                          initial={reduce ? false : { opacity: 0, rotate: -90, scale: 0.6 }}
                          animate={{ opacity: 1, rotate: 0, scale: 1 }}
                          exit={reduce ? { opacity: 0 } : { opacity: 0, rotate: 90, scale: 0.6 }}
                          transition={{ duration: reduce ? 0 : 0.16, ease: EASE }}
                          className="flex"
                        >
                          {maximized ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                        </motion.span>
                      </AnimatePresence>
                    </button>
                    <button
                      onClick={() => { setMaximized(false); setPane((p) => ({ ...p, open: false })); }}
                      className={iconBtn}
                      title="Hide pane"
                      aria-label="Hide pane"
                    >
                      <PanelRightClose className="size-4" />
                    </button>
                  </div>
                </div>

                {/* The live browser stays connected while another tab is open, so coming back shows it at once */}
                {tabs.some((t) => t.kind === "browser") && (
                  <div className={activeTab?.kind === "browser" ? "flex-1 min-h-0 flex flex-col" : "hidden"}>
                    {/* In the desktop app the browser runs on this computer; on the website it is the cloud browser */}
                    {hasLocalBrowser() ? <LocalBrowserView paused={resizing || sidebarResizing} /> : <BrowserView />}
                  </div>
                )}
                {/* File tabs (PDF, video, code, pictures...) also stay on the page while another tab or "+" is open, hidden.
                    Until 2026-12-09 each was taken down when it was left and built again (the PDF read again, the
                    video loaded again) when it came back, so "+" and every switch between files lagged (owner: "when
                    many files are open, like PDF, video, the + icon lags"). Closing the tab takes it away for good. */}
                {tabs.map((t) => ((t.kind === "file" && t.path) || (t.kind === "view" && t.view)) && (
                  <div key={t.id} data-file-tab={t.id === activeTab?.id ? "on" : "off"} className={t.id === activeTab?.id ? "flex-1 min-h-0 flex flex-col" : "hidden"}>
                    {t.kind === "file" ? <LocalFileView path={t.path!} /> : <FileViewTab view={t.view!} />}
                  </div>
                ))}
                {/* Content: other tabs stay mounted in the background too, so switching is instant */}
                {tabs.map((t) => {
                  if (t.kind === "browser" || t.kind === "file" || t.kind === "view") return null;
                  const isActive = t.id === activeTab?.id;
                  return (
                    <div key={t.id} className={isActive ? "flex-1 min-h-0 flex flex-col" : "hidden"}>
                      {t.kind === "files" && <FilesView projectId={studioProject} projectName={studioProjectName} wide={maximized || shownPaneW >= 720} reloadKey={filesReload} reveal={reveal} />}
                      {t.kind === "terminal" && <TerminalView entries={terminal.entries} onClear={terminal.clear} />}
                      {t.kind === "project" && <ProjectView projectId={studioProject} reloadKey={filesReload} />}
                      {t.kind === "shots" && <ShotsView />}
                      {t.kind === "uploads" && <UploadsView />}
                      {t.kind === "agents" && (BACKGROUND_WORK_HERE ? <BackgroundWorkView /> : <AgentsView />)}
                      {t.kind === "share" && <ShareGridView />}
                      {t.kind === "doc" && t.docId && (
                        <LiveDocView
                          id={t.docId}
                          inStudio
                          onGone={() => closeTab(t.id)}
                          onTitle={(title) => setTabs((all) => all.map((x) => (x.id === t.id && x.title !== title ? { ...x, title } : x)))}
                        />
                      )}
                      {t.kind === "page" && t.docId && (
                        <SharePageView
                          id={t.docId}
                          inStudio
                          front={isActive}
                          onGone={() => closeTab(t.id)}
                          onTitle={(title) => setTabs((all) => all.map((x) => (x.id === t.id && x.title !== title ? { ...x, title } : x)))}
                        />
                      )}
                      {t.kind === "review" && <ReviewView projectId={studioProject} onChanged={reloadFiles} />}
                    </div>
                  );
                })}
                {/* (the "+" page is small, so it is made again each time: its search box gets the cursor and starts empty) */}
                {!activeTab && (
                  <div className="flex-1 min-h-0 flex flex-col">
                    <Launcher onOpen={openTab} />
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <StudioReviewModal projectId={studioProject} onChanged={() => setFilesReload((n) => n + 1)} />
      <PushToGithubModal
        isOpen={pushOpen}
        onClose={() => setPushOpen(false)}
        onPush={confirmPush}
        projectName={studioProjectInfo?.name || "Project"}
        repoName={studioProjectInfo?.repo}
        isPushing={pushing}
      />
    </div>
  );
}

const hostOf = (u: string) => { try { return new URL(u).host; } catch { return u; } };

// A doc tab's name: the doc's title, up to a whole word when it is long (never cut with dots; the whole title is
// in the doc's own bar under the tabs)
const tabTitle = (title?: string) => {
  const text = String(title || "").replace(/\s+/g, " ").trim();
  if (text.length <= 24) return text;
  const head = text.slice(0, 24);
  return head.slice(0, Math.max(head.lastIndexOf(" "), 12)).replace(/[\s(,:;-]+$/, "");
};

// A browser tab's site icon (the globe when there is none, or no internet)
function SiteIcon({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  const host = hostOf(url);
  useEffect(() => setFailed(false), [host]);
  if (failed || !/^https?:/.test(url) || /^(localhost|127\.0\.0\.1)(:|$)/.test(host)) return <Globe className="relative size-4 shrink-0" />;
  return <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`} alt="" onError={() => setFailed(true)} className="relative size-4 shrink-0 rounded-sm" />;
}

// The "+" page: search and open a tab
function Launcher({ onOpen }: { onOpen: (kind: TabKind) => void }) {
  const reduce = useReducedMotion();
  const [q, setQ] = useState("");
  const items = useMemo(
    // (not Share Grid either: it is a conversation's tab, opened from the chat's own Share Grid button. Not "view":
    // it is the tab of one file clicked in the chat, and opened from here it had no file and stayed blank, owner,
    // 2026-12-22: "remove it, of no use")
    () => (Object.keys(TAB_INFO) as TabKind[]).filter((k) => k !== "file" && k !== "view" && k !== "doc" && k !== "page" && k !== "share" && tabHere(k) && TAB_INFO[k].label.toLowerCase().includes(q.trim().toLowerCase())),
    [q],
  );
  return (
    <div className="flex-1 overflow-y-auto px-6 pt-8">
      <div className="mx-auto w-full max-w-xl">
        <label className="flex items-center gap-2 h-10 px-3 rounded-lg border border-border bg-white dark:bg-[#1e1e1e] text-sm focus-within:border-foreground/30">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            data-no-ring
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && items[0]) onOpen(items[0]); }}
            placeholder="Search tabs: browser, files, terminal, project…"
            className="flex-1 min-w-0 bg-transparent outline-none placeholder:text-muted-foreground"
          />
        </label>
        <div className="mt-3 flex flex-col">
          {items.map((kind, i) => {
            const { label, Icon } = TAB_INFO[kind];
            return (
              <motion.button
                key={kind}
                onClick={() => onOpen(kind)}
                initial={reduce ? false : { opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: reduce ? 0 : 0.22, ease: EASE, delay: reduce ? 0 : 0.04 * i }}
                className="flex items-center gap-3 h-10 px-3 rounded-md text-sm text-foreground hover:bg-secondary text-left transition-colors"
              >
                <Icon className="size-4 text-muted-foreground" />
                {label}
              </motion.button>
            );
          })}
          {!items.length && <p className="px-3 py-2 text-sm text-muted-foreground">No tab matches “{q}”.</p>}
        </div>
      </div>
    </div>
  );
}

// An empty tab's message rises in softly
function EmptyRise({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className="max-w-sm text-center flex flex-col items-center gap-3"
      initial={reduce ? false : { opacity: 0, y: 10, filter: "blur(4px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: reduce ? 0 : 0.4, ease: EASE, delay: reduce ? 0 : 0.06 }}
    >
      {children}
    </motion.div>
  );
}

