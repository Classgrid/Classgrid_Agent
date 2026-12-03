// The chat's ⋮ menu (Studio, its Project page and Classgrid Code): Rename, Pin, Add to group (Project, Studio), Archive, Archived chats, Copy and Delete
// (plus "Files in chat" where the chat has that panel). Same look as the sidebar's chat menu.
import { useEffect, useState } from "react";
import { Archive, ArchiveRestore, ClipboardList, Copy, FolderOpen, Link2, MoreHorizontal, MoreVertical, Pencil, Pin, Share, Trash2, FileText, Hash, SquareTerminal, FileDiff, Type } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/marketing_ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/marketing_ui/dialog";
import { fetchWithRescue } from "@/lib/rescue";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/marketing_ui/tooltip";
import { AddToGroupSub, GroupDialog, openProjectId, useChatGroups } from "./chat-groups/chatGroups";
import { savedProject } from "@/features/superadmin/utils/projectCopies";
import { loadStudioChats } from "@/lib/conversations";

const backendUrl = import.meta.env.VITE_API_URL || "https://api.classgrid.in";
const item = "gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] rounded-xl transition-colors";
const icon = "w-4 h-4 text-slate-500 dark:text-white/70";
// (data-closed:animate-none: a picked item closes the menu at once; its fade-out showed the chat through it, and the Copy
// submenu shrinking on its own looked like a moving flash)
const card = "z-[100] bg-white dark:bg-[#202123] text-slate-700 dark:text-[#ececf1] border border-slate-200 dark:border-white/10 rounded-2xl p-2 shadow-2xl data-closed:animate-none";

type Msg = { role: string; content: string };

async function call(path: string, init?: RequestInit) {
  const res = await fetchWithRescue(`${backendUrl}/api/ai${path}`, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

// The mode part of the address (/c/studio or /c/project), so chats open in the same place; Studio when the address
// names neither (there is no Agent mode: it is merged into Studio; owner, 2026-12-03)
function modeBase() {
  const parts = window.location.pathname.split("/");
  const at = ["studio", "project", "agent"].map((m) => parts.indexOf(m)).find((i) => i !== -1);
  return at !== undefined ? parts.slice(0, at + 1).join("/") : "/c/studio";
}
const inProject = () => window.location.pathname.split("/").some((x) => x === "studio" || x === "project");
// The desktop app and Classgrid Code: a chat's link there is a local address, so Copy offers its name, ID and project
const onDesktopApp = () => !!(window as unknown as { classgridDesktop?: { isDesktop?: boolean } }).classgridDesktop?.isDesktop;
const lastPart = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() || p;

// Back to a new chat in the same mode (after archiving the open chat)
function goToNewChat() {
  window.history.pushState({}, "", modeBase());
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.dispatchEvent(new Event("agent:new-chat"));
}

// A chat's name and its project's name (the folder name, like CLASSGRIDPLATFORM), for Copy in the desktop app.
// The chat list is the same one the panel's top line shows, so both always agree. The project is the one the chat is
// open in (the open project, which opening a chat sets), else the one the server names for the chat.
const cleanTitle = (t: unknown) => String(t || "").replace(/\*\*Title:\*\*/gi, "").replace(/Title:/gi, "").replace(/["']/g, "").trim();
async function chatInfo(sessionId: string): Promise<{ title: string; project: string }> {
  const [one, list] = await Promise.all([
    call(`/sessions/${sessionId}`).catch(() => ({ data: {} as Record<string, any> })),
    call(`/sessions?project=all&studio=1`).catch(() => ({ data: {} as Record<string, any> })),
  ]);
  const inList = (Array.isArray(list.data?.sessions) ? list.data.sessions : []).find((s: { id?: string }) => s?.id === sessionId);
  const title = cleanTitle(one.data?.session?.title) || cleanTitle(inList?.title);
  const open = openProjectId();
  const name = (open ? savedProject(open)?.name : "")
    || (one.data?.projectId ? savedProject(String(one.data.projectId))?.name : "")
    || one.data?.projectName || inList?.project_name || "";
  return { title, project: name ? lastPart(String(name)) : "" };
}

export function StudioChatMenu({ sessionId, isPinned, onTogglePin, onDelete, messages, onFilesInChat, noArchive = false, dots = "vertical", buttonClassName, names }: {
  sessionId: string; isPinned: boolean; onTogglePin: () => void; onDelete: () => void; messages: Msg[]; onFilesInChat?: () => void;
  // Classgrid Code's AI panel: ⋯ (horizontal) in its top line, and no Archive / Archived chats
  noArchive?: boolean; dots?: "vertical" | "horizontal"; buttonClassName?: string;
  // Classgrid Code: the chat and project names its top line shows
  names?: { title: string; project: string };
}) {
  const [renaming, setRenaming] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  // Chat groups (Project and Studio Mode): the groups shown in the sidebar
  const groups = useChatGroups(inProject(), openProjectId());
  const [newGroup, setNewGroup] = useState(false);
  // The chat's name and project are loaded when the menu opens, so Copy writes them at once on the click (copying after
  // waiting for the server could be refused, and Classgrid Code copied nothing)
  const [info, setInfo] = useState<{ title: string; project: string } | null>(null);
  const loadInfo = () => { if (onDesktopApp()) chatInfo(sessionId).then(setInfo).catch(() => {}); };
  useEffect(() => { setInfo(null); }, [sessionId]);
  // The project's name is known here at once (the open project, or the one the chat list names), so Copy never waits
  // for the server: a slow answer used to land 1-3 s late, and pasting right away gave the previous copy
  const knownProject = () => {
    const open = openProjectId();
    return (open ? savedProject(open)?.name : "") || "";
  };
  const copyInfo = async (key: "title" | "project", what: string, missing: string) => {
    // (Classgrid Code: the names its top line shows, copied at once; else the ones loaded from the server)
    const value = names?.[key] || (info || (await chatInfo(sessionId)))[key];
    if (value) copy(value, what); else toast.error(missing, { id: "chat-copy" });
  };
  // Project name: the open project's name is here already, so it copies at once (the server is only asked when the
  // chat is in a project that is not open, and its answer is used only if the click is still waiting for it)
  const copyProject = () => {
    const known = names?.project || knownProject();
    if (known) { copy(lastPart(known), "Project name"); return; }
    if (info?.project) { copy(info.project, "Project name"); return; }
    copyInfo("project", "Project name", "This chat is not in a project");
  };
  // Conversation name: the chat list's name is here already; the server is asked only when it has none yet
  const copyTitle = () => {
    const known = names?.title || info?.title;
    if (known) { copy(known, "Conversation name"); return; }
    copyInfo("title", "Conversation name", "This chat has no name yet");
  };

  const copy = async (text: string, what: string) => {
    // (one message that changes in place: copying again doesn't stack a second one sliding over the first)
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copied`, { id: "chat-copy" }); } catch { toast.error("Could not copy", { id: "chat-copy" }); }
  };
  const chatText = () => messages
    .filter((m) => m.content?.trim())
    .map((m) => `**${m.role === "user" ? "You" : "Classgrid AI"}:**\n\n${m.content.trim()}`)
    .join("\n\n---\n\n");

  // The chat leaves the list at once and a new chat opens; the server archives it behind (the list is read again if that fails)
  const archive = async () => {
    window.dispatchEvent(new CustomEvent("agent:session-patch", { detail: { id: sessionId, remove: true } }));
    toast.success("Chat archived");
    goToNewChat();
    const { res, data } = await call(`/sessions/${sessionId}/archive`, { method: "POST", body: JSON.stringify({ archived: true }) });
    if (!res.ok) { toast.error(data.error || "Could not archive the chat"); window.dispatchEvent(new Event("agent:refresh-sessions")); }
  };

  return (
    <>
      <DropdownMenu onOpenChange={(open: boolean) => { if (open) loadInfo(); }}>
        <DropdownMenuTrigger asChild>
          <button className={buttonClassName || "flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"} aria-label="Chat options" title="Chat options">
            {dots === "horizontal" ? <MoreHorizontal className="h-4 w-4" /> : <MoreVertical className="h-4 w-4" />}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6} className={`w-[200px] ${card}`}>
          {onFilesInChat && (
            <DropdownMenuItem className={item} onClick={onFilesInChat}>
              <FileText className={icon} strokeWidth={2} /> Files in chat
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className={item} onClick={() => setRenaming(true)}>
            <Pencil className={icon} strokeWidth={2} /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem className={item} onClick={onTogglePin}>
            <Pin className={icon} strokeWidth={2} /> {isPinned ? "Unpin" : "Pin"}
          </DropdownMenuItem>
          {inProject() && <AddToGroupSub sessionId={sessionId} groups={groups} onNewGroup={() => setNewGroup(true)} />}
          {!noArchive && (
            <>
              <DropdownMenuItem className={item} onClick={archive}>
                <Archive className={icon} strokeWidth={2} /> Archive
              </DropdownMenuItem>
              <DropdownMenuItem className={item} onClick={() => setShowArchived(true)}>
                <ArchiveRestore className={icon} strokeWidth={2} /> Archived chats
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1" />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className={item}>
              <Copy className={icon} strokeWidth={2} /> Copy
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className={`w-[190px] ${card}`}>
              {onDesktopApp() ? (
                <>
                  <DropdownMenuItem className={item} onClick={copyTitle}>
                    <Type className={icon} strokeWidth={2} /> Conversation name
                  </DropdownMenuItem>
                  <DropdownMenuItem className={item} onClick={() => copy(sessionId, "Conversation ID")}>
                    <Hash className={icon} strokeWidth={2} /> Conversation ID
                  </DropdownMenuItem>
                  <DropdownMenuItem className={item} onClick={copyProject}>
                    <FolderOpen className={icon} strokeWidth={2} /> Project name
                  </DropdownMenuItem>
                  <DropdownMenuItem className={item} onClick={() => copy(chatText(), "Chat")}>
                    <FileText className={icon} strokeWidth={2} /> Copy chat
                  </DropdownMenuItem>
                </>
              ) : (
                <>
                  <DropdownMenuItem className={item} onClick={() => copy(window.location.href, "Link")}>
                    <Link2 className={icon} strokeWidth={2} /> Copy link
                  </DropdownMenuItem>
                  <DropdownMenuItem className={item} onClick={() => copy(chatText(), "Chat")}>
                    <FileText className={icon} strokeWidth={2} /> Copy chat
                  </DropdownMenuItem>
                  <DropdownMenuItem className={item} onClick={() => copy(sessionId, "Chat ID")}>
                    <Hash className={icon} strokeWidth={2} /> Copy chat ID
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1" />
          <DropdownMenuItem className={`${item} text-[#ef4444] focus:text-[#ef4444] dark:focus:text-[#ef4444] focus:bg-red-50 dark:focus:bg-red-500/10`} onClick={onDelete}>
            <Trash2 className="w-4 h-4" strokeWidth={2} /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameChatDialog sessionId={sessionId} open={renaming} onClose={() => setRenaming(false)} />
      <ArchivedChatsDialog open={showArchived} onClose={() => setShowArchived(false)} />
      <GroupDialog open={newGroup} project={openProjectId()} sessionId={sessionId} onClose={() => setNewGroup(false)} />
    </>
  );
}

const dialogCls = "gap-0 p-0 overflow-hidden rounded-xl bg-white dark:!bg-[#1e1e1e] ring-black/10 dark:ring-white/10 shadow-2xl";
const btn = "h-8 px-3 rounded-md text-[13px] transition-[background-color,opacity,transform] duration-150 active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100";

function RenameChatDialog({ sessionId, open, onClose }: { sessionId: string; open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setTitle("");
    call(`/sessions/${sessionId}`).then(({ data }) => setTitle(data.session?.title || "")).catch(() => {});
  }, [open, sessionId]);
  // The new name shows at once and the box closes; the server is told behind (the list is read again if it says no)
  const save = async () => {
    const t = title.trim();
    if (!t || busy) return;
    setBusy(true);
    window.dispatchEvent(new CustomEvent("agent:session-patch", { detail: { id: sessionId, updates: { title: t } } }));
    toast.success("Renamed");
    onClose();
    try {
      const { res, data } = await call(`/sessions/${sessionId}`, { method: "PUT", body: JSON.stringify({ title: t }) });
      if (!res.ok) { toast.error(data.error || "Could not rename the chat"); window.dispatchEvent(new Event("agent:refresh-sessions")); }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent showCloseButton={false} overlayClassName="bg-black/50 supports-backdrop-filter:backdrop-blur-none" className={`sm:max-w-[22rem] ${dialogCls}`}>
        <div className="px-5 pt-4 pb-3">
          <DialogTitle className="text-[15px] font-medium">Rename chat</DialogTitle>
          <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">The new name shows in your chat list.</DialogDescription>
        </div>
        <div className="px-5 pb-5">
          <input
            autoFocus
            data-no-ring
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") save(); }}
            maxLength={120}
            className="w-full h-9 px-3 rounded-md border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#161616] text-[13px] outline-none focus:border-black/30 dark:focus:border-white/25"
          />
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-black/10 dark:border-white/[0.08] bg-black/[0.02] dark:bg-[#1a1a1a]">
          <button type="button" onClick={onClose} className={`${btn} border border-black/10 dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]`}>Cancel</button>
          <button type="button" onClick={save} disabled={!title.trim() || busy} className={`${btn} bg-foreground text-background font-medium hover:opacity-90`}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// The open project's archived chats (Studio and Project Mode share them): open one, or bring it back to the list
function ArchivedChatsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [list, setList] = useState<{ id: string; title: string; created_at: string }[] | null>(null);
  const load = async () => {
    let project: string | null = null;
    if (inProject()) { try { project = sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open"); } catch { /* storage blocked */ } }
    const inStudio = window.location.pathname.split("/").includes("studio");
    // (Studio with no project open: every archived chat Studio lists, the archived conversations of the other list
    // too, lib/conversations.ts)
    if (!project && inStudio) { setList(await loadStudioChats<{ id: string; title: string; created_at: string }>(true).catch(() => [])); return; }
    const { res, data } = await call(`/sessions?archived=1${project ? `&project=${project}` : "&mode=agent"}`);
    setList(res.ok ? data.sessions || [] : []);
  };
  useEffect(() => { if (open) { setList(null); load(); } }, [open]);
  // The chat leaves this box and is back in the list at once; the server is told behind
  const unarchive = async (id: string) => {
    const before = list;
    const chat = (list || []).find((x) => x.id === id);
    setList((l) => (l || []).filter((x) => x.id !== id));
    if (chat) window.dispatchEvent(new CustomEvent("agent:session-patch", { detail: { session: { ...chat, pinned: false } } }));
    toast.success("Back in your chats");
    const { res, data } = await call(`/sessions/${id}/archive`, { method: "POST", body: JSON.stringify({ archived: false }) });
    if (!res.ok) { setList(before); toast.error(data.error || "Could not bring the chat back"); }
    window.dispatchEvent(new Event("agent:refresh-sessions")); // the real row (its project, times) replaces the quick one
  };
  const openChat = (id: string) => {
    window.history.pushState({}, "", `${modeBase()}/${id}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent showCloseButton={false} overlayClassName="bg-black/50 supports-backdrop-filter:backdrop-blur-none" className={`sm:max-w-[28rem] ${dialogCls}`}>
        <div className="px-5 pt-4 pb-3 border-b border-black/10 dark:border-white/[0.08]">
          <DialogTitle className="text-[15px] font-medium">Archived chats</DialogTitle>
          <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">{inProject() ? "This project's archived chats." : "Your archived chats."} They are not deleted.</DialogDescription>
        </div>
        <div className="max-h-[50vh] overflow-y-auto p-1.5">
          {list === null ? (
            <div className="p-3 flex flex-col gap-2">{[70, 55, 65].map((w, i) => <div key={i} className="h-4 rounded bg-black/[0.06] dark:bg-white/[0.06] animate-pulse" style={{ width: `${w}%` }} />)}</div>
          ) : !list.length ? (
            <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">No archived chats.</p>
          ) : list.map((c) => (
            <div key={c.id} className="group flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
              <button type="button" onClick={() => openChat(c.id)} className="flex-1 min-w-0 text-left">
                <span className="block truncate text-[13px]">{c.title || "Untitled chat"}</span>
                <span className="block text-[11px] text-muted-foreground">{new Date(c.created_at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}</span>
              </button>
              <button type="button" onClick={() => unarchive(c.id)} className={`${btn} h-7 px-2.5 text-[12px] border border-black/10 dark:border-white/10 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]`}>Unarchive</button>
            </div>
          ))}
        </div>
        <div className="flex justify-end px-5 py-3 border-t border-black/10 dark:border-white/[0.08] bg-black/[0.02] dark:bg-[#1a1a1a]">
          <button type="button" onClick={onClose} className={`${btn} border border-black/10 dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]`}>Close</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Studio's buttons at the chat's top right: an icon button (the ⋮ menu, Overview, Share Grid) and a button with a
// word (Open, Share). One shape, size and hover for all of them
const headerIconButton = "flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer";
const headerWordButton = "flex items-center gap-1.5 h-8 pl-1.5 pr-2.5 rounded-md text-[13px] text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer";

/** The Share Grid icon: two circles, each with a line */
export function ShareGridIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className={className} aria-hidden="true">
      <circle cx="6" cy="7" r="3" />
      <path d="M12 7h8" />
      <circle cx="6" cy="17" r="3" />
      <path d="M12 17h8" />
    </svg>
  );
}

// Studio, a conversation (a chat with no project): Agent mode's two sharing buttons (owner, 2026-12-03), made like
// Studio's own buttons beside them. Share Grid opens the people in this chat as a tab of Studio's right pane (the
// Studio page opens the tab: studio:open-tab), Share copies a public link (the chat panel's own handler)
export function StudioShareButtons({ sessionId, onShare }: { sessionId: string; onShare: () => void }) {
  return (
    <TooltipProvider delay={250}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("studio:open-tab", { detail: { kind: "share", sessionId } }))} aria-label="Share Grid" className={headerIconButton}>
            <ShareGridIcon className="h-4 w-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Share Grid</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* (only the icon while the chat column is narrow, so the buttons stay off the "project / chat" bar) */}
          <button type="button" onClick={onShare} aria-label="Share" className={headerWordButton}>
            <Share className="h-4 w-4 shrink-0" />
            <span className="@max-[44rem]:hidden">Share</span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Copy a public link</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// Studio: open this same chat on Studio's Project page, /c/studio/project (the same project and chat, with the code editor)
export function OpenInProjectButton({ sessionId }: { sessionId: string }) {
  const open = async () => {
    // The chat's own project opens (not just the projects list): ask which project this chat belongs to
    const { res, data } = await call(`/sessions/${sessionId}`).catch(() => ({ res: null as Response | null, data: {} as any }));
    const projectId = res?.ok ? data.projectId : null;
    if (projectId) {
      try { localStorage.setItem("cg_project_open", projectId); sessionStorage.setItem("cg_project_open", projectId); } catch { /* storage blocked */ }
    }
    const parts = window.location.pathname.split("/");
    const at = parts.indexOf("studio");
    const base = at !== -1 ? [...parts.slice(0, at + 1), "project"].join("/") : "/c/studio/project";
    window.history.pushState({}, "", `${base}/${sessionId}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  return (
    <TooltipProvider delay={250}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={open}
            aria-label="Open in Project"
            className={headerWordButton}
          >
            <svg viewBox="0 0 24 24" className="size-[18px] shrink-0" aria-hidden="true">
              <rect width="24" height="24" rx="6" fill="#f97316" />
              <path d="M9.4 8.3L5.9 12l3.5 3.7M14.6 8.3l3.5 3.7-3.5 3.7M13.1 7l-2.2 10" fill="none" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Open
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Open in Project</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// Studio's Overview menu (next to "Open"): Review the newest changes, open Files or Terminal, and the agent's running
// background commands. The Studio page opens the tab (studio:open-tab) and shares the running count (studio:bg-count).
export function StudioOverviewButton({ sessionId }: { sessionId: string }) {
  const [bgCount, setBgCount] = useState<number>(() => (window as any).__cgStudioBgCount || 0);
  useEffect(() => {
    const onCount = (e: Event) => setBgCount((e as CustomEvent<number>).detail || 0);
    window.addEventListener("studio:bg-count", onCount);
    return () => window.removeEventListener("studio:bg-count", onCount);
  }, []);
  const openTab = (kind: "review" | "files" | "terminal") => window.dispatchEvent(new CustomEvent("studio:open-tab", { detail: { kind, sessionId } }));
  return (
    <DropdownMenu>
      <TooltipProvider delay={300}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button className={headerIconButton} aria-label="Overview">
                <ClipboardList className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">Overview</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <DropdownMenuContent align="end" sideOffset={6} className={`w-[240px] ${card}`}>
        <div className="px-3 pt-1.5 pb-1 text-[12.5px] font-medium text-slate-400 dark:text-white/45">Overview</div>
        <DropdownMenuItem className={item} onClick={() => openTab("review")}>
          <FileDiff className={icon} strokeWidth={2} /> Review
        </DropdownMenuItem>
        <DropdownMenuItem className={item} onClick={() => openTab("files")}>
          <FolderOpen className={icon} strokeWidth={2} /> Files
        </DropdownMenuItem>
        <DropdownMenuItem className={item} onClick={() => openTab("terminal")}>
          <SquareTerminal className={icon} strokeWidth={2} /> Terminal
        </DropdownMenuItem>
        <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1" />
        <DropdownMenuItem className={item} onClick={() => openTab("terminal")}>
          <span className="flex-1 text-slate-500 dark:text-white/60">Background commands</span>
          <span className="min-w-5 h-5 px-1.5 rounded-full bg-slate-100 dark:bg-white/10 text-[11.5px] font-medium flex items-center justify-center">{bgCount}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
