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
// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
/*
 * =========================================================================================
 * 🚨 CRITICAL AI & SYSTEM RULE 🚨
 * NO FRONTEND GITHUB ACTIONS: NEVER create yaml files that build/deploy the frontend to EC2.
 * The frontend is hosted 100% on Vercel. EC2 is only for the backend.
 * =========================================================================================
 */

import { MasteroMark } from "@/components/icons/MasteroMark";
import React from "react";
import { createPortal } from "react-dom";
import { Archive, Plus, Search, Pin, PinOff, MoreHorizontal, Pencil, Trash2, Share, Copy, Mail, Check, Link2, X, SquarePen, Calendar, Library, House, FolderInput, FolderPlus, Folder, Star, ChevronDown, ListFilter, Laptop, Cloud, Phone, CodeXml } from "lucide-react";
import { format } from "date-fns";
import { NikhilDateCalendar } from "@/components/marketing_ui/nikhil_date_calendar";
import { useNavigate, useLocation } from "react-router-dom";

import { SidebarGroup, SidebarGroupContent, SidebarMenu, SidebarMenuItem, SidebarMenuButton, useSidebar } from "@/components/marketing_ui/sidebar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/marketing_ui/popover";
import { Input } from "@/components/marketing_ui/input";
import { Button } from "@/components/marketing_ui/button";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/marketing_ui/accordion";

import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent } from "@/components/marketing_ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/marketing_ui/dialog";
import { DangerConfirmDialog } from "@/components/marketing_ui/danger-confirm-dialog";
import { Spinner } from "@/components/marketing_ui/spinner";
import { toast } from "sonner";
import { fetchWithRescue } from "@/lib/rescue";
import { saveStripHidden, stripHiddenSaved } from "@/lib/stripHidden";
import { desktopUserId } from "@/lib/desktopPageCache";
import { OFFLINE_CHAT_NOTE, isUnreachable, keepsChatCopies, listChatCopies, listOtherChatCopies, removeChatCopy, type OtherAccountChats } from "@/lib/desktopChats";
import { getSocket } from "@/lib/socketClient";
import { CHAT_TOUCHED_EVENT, byActivity, chatActivity, touchInList } from "@/lib/chatOrder";
import { CONVERSATIONS_LABEL, kindOfProject as projectKind, loadConversations, withConversations, type ChatKind } from "@/lib/conversations";
import { cn } from "@/lib/utils";
import { GroupDialog, groupIcon, groupsApi, openProjectId, useChatGroups, type ChatGroup } from "./chat-groups/chatGroups";
import { NewProjectDialog, openStudioProject, openLocalFolder } from "@/features/superadmin/components/StudioProjectPicker";
import { onDesktop, placeActions, savedProject, thisComputerCopy, type LocalCopy } from "@/features/superadmin/utils/projectCopies";

// mastero: a finished Mastero project (its own section); masteroPending: still in its Mastero steps (stays in Projects)
// A chat the AI is answering: four dots lighting up one after another (in place of the chat's time)
function WorkingDots() {
  return (
    <span className="grid grid-cols-2 gap-[3px] size-[13px] text-muted-foreground">
      {[0, 1, 3, 2].map((n) => (
        <span key={n} className="size-[5px] rounded-full bg-current" style={{ animation: "cg-working-dot 1.2s ease-in-out infinite", animationDelay: `${n * 0.3}s` }} />
      ))}
      <style dangerouslySetInnerHTML={{ __html: "@keyframes cg-working-dot { 0%, 100% { opacity: .25 } 30% { opacity: 1 } }" }} />
    </span>
  );
}

type SidebarProject = { id: string; name: string; logo?: string | null; location?: "cloud" | "local"; localPath?: string | null; localCopies?: LocalCopy[]; mastero?: boolean; masteroPending?: boolean };
// Desktop app: a project with a folder on this computer (a folder project, or a cloud project downloaded here)
const onThisPc = (p: Parameters<typeof thisComputerCopy>[0]) => !!p && (p.location === "local" || !!thisComputerCopy(p));
// A message only for the AI (e.g. Mastero's card telling it what the user picked: "[SYSTEM: Mastero] ..."): never in
// a copied chat, as it is never a bubble
const onlyForAi = (msg: any) => msg?.role === "user" && typeof msg.content === "string" && msg.content.trim().startsWith("[SYSTEM:");

interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  pinned?: boolean;
  ended?: boolean;
  project_id?: string; // Studio: the project this chat belongs to
  updated_at?: string; // when the chat last had a message (the list is ordered by it)
}

// Studio's list options (the Display Options menu next to "Projects"), kept on this device
// (showConversations, showMastero, showProjects: the "Show" choice, owner 2026-12-03. The list has three kinds of chats:
// conversations (no project), the chats of Mastero projects and the chats of the other projects; each kind can be
// left out, and at least one always stays on)
type StudioListOpts = {
  groupBy: "project" | "none"; sortChats: "updated" | "created" | "title"; sortProjects: "custom" | "recent" | "name";
  unreadOnly: boolean; hideEmpty: boolean; openOnly: boolean; showTime: boolean; showLogos: boolean; compact: boolean;
  autoPin: boolean; archivedOnly: boolean;
  showConversations: boolean; showMastero: boolean; showProjects: boolean;
};
const SHOW_KEYS = { conversations: "showConversations", mastero: "showMastero", projects: "showProjects" } as const;
const SHOW_NAMES: Record<ChatKind, string> = { conversations: "Conversations", mastero: "Mastero projects", projects: "Projects" };
// Classgrid Code's AI panel (/editor/project/...): its chats sidebar is this same list, working like Studio's
const IN_EDITOR = import.meta.env.VITE_EDITOR === "1";
// (only for what the desktop app alone has: its chat lists kept on this computer between visits and starts)
const DESKTOP_APP = import.meta.env.VITE_DESKTOP === "1";
// The website and the desktop app (not Classgrid Code's panel): a narrow icon strip on the far left holds the sections
// (Home, Library, Calls, Project, then the other pages), and the sidebar keeps New Chat and Schedule over the chat
// list (owner, 2026-12-03). From 768px up; on a phone there is no strip and the sidebar lists every row as before.
const ICON_STRIP = !IN_EDITOR; // (the desktop app too since 2026-12-03, owner: "add all things to desktop app")
// (a row that lives in the strip: hidden in the sidebar where the strip shows)
const IN_STRIP = ICON_STRIP ? "md:hidden" : undefined;
const STUDIO_OPTS_KEY = "cg_studio_list_opts";
const STUDIO_OPTS: StudioListOpts = {
  groupBy: "project", sortChats: "updated", sortProjects: "recent", unreadOnly: false, hideEmpty: false, openOnly: false,
  showTime: true, showLogos: true, compact: false, autoPin: false, archivedOnly: false,
  showConversations: true, showMastero: true, showProjects: true,
};
function readStudioOpts(): StudioListOpts {
  try { return { ...STUDIO_OPTS, ...JSON.parse(localStorage.getItem(STUDIO_OPTS_KEY) || "{}") }; } catch { return STUDIO_OPTS; }
}
const STUDIO_LIST = "?project=all&studio=1";
// Which chat list the page shows: Studio's, or one project's (the old Project Mode address). There is no Agent mode's
// list any more: Agent mode is merged into Studio, on the website too (owner, 2026-12-03), so every page but Project
// mode shows Studio's list (Grids, Requests and Audit Logs too)
function chatListQuery(): string {
  const parts = window.location.pathname.split("/");
  // Studio lists every project's chats under its project, and the chats with no project (the conversations: the ones
  // the other list holds are added to it, lib/conversations.ts)
  if (IN_EDITOR || parts.includes("studio") || !parts.includes("project")) return `${STUDIO_LIST}${readStudioOpts().archivedOnly ? "&archived=1" : ""}`;
  let openProject: string | null = null;
  try { openProject = (sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open")); } catch { /* storage blocked */ }
  return `?project=${openProject || "all"}`; // no project open: chats of all projects
}
// Desktop app: the last list of each kind while the app is open, so coming back to the list (from Grids, a page or
// another mode) shows it at once and refreshes it quietly, with no grey loading bars
const listCache = new Map<string, ChatSession[]>();
// ...and on this computer for the next start, per account (cg_desktop_user), so the first list shows at once too
const savedListKey = (query: string) => `cg_chat_list:${desktopUserId()}:${query}`;
function keptList(query: string): ChatSession[] | undefined {
  if (listCache.has(query)) return listCache.get(query);
  try { const saved = JSON.parse(localStorage.getItem(savedListKey(query)) || "null"); return Array.isArray(saved) ? saved : undefined; } catch { return undefined; }
}
function keepList(query: string, list: ChatSession[]) {
  listCache.set(query, list);
  try { localStorage.setItem(savedListKey(query), JSON.stringify(list.slice(0, 300))); } catch { /* storage full or blocked */ }
}

const ChatBubbleIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path fill="none" d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092a10 10 0 1 0-4.777-4.719" />
  </svg>
);

// Desktop app, Studio: the dashboard's other pages (Grids, Requests, Audit Logs), listed under Library
type MenuPage = { label: string; to?: string; icon?: React.ComponentType<{ size?: number }>; badge?: string | number };

export function AgentNestedMenu({ searchQuery = "", pages }: { searchQuery?: string; pages?: MenuPage[] }) {
  const { state, setOpen: setSidebarOpen } = useSidebar();
  const isCollapsed = state === "collapsed";
  const [sessions, setSessions] = React.useState<ChatSession[]>(() => (DESKTOP_APP && keptList(chatListQuery())) || []);
  const [loading, setLoading] = React.useState(false);
  // Desktop app, no internet: the list shows the chats saved on this computer
  const [offlineList, setOfflineList] = React.useState(false);
  // Desktop app: chats saved on this computer by the other accounts that logged in here (to go on with them)
  const [otherChats, setOtherChats] = React.useState<OtherAccountChats[]>([]);
  const [activeOther, setActiveOther] = React.useState<string | null>(null); // "<userId>/<chatId>" open now
  const [fullOther, setFullOther] = React.useState<string[]>([]);
  const [activeSessionId, setActiveSessionId] = React.useState<string | null>(null);
  const [dateFilter, setDateFilter] = React.useState<{ from?: Date; to?: Date } | undefined>();

  const [pinnedOpenState, setPinnedOpenState] = React.useState(false);
  const [recentOpenState, setRecentOpenState] = React.useState(false);
  // Classgrid Code: its icon strip is as narrow as the icons, so Pinned and Recent Chats open the sidebar itself
  // (they show there) instead of a list beside the strip
  const inEditor = import.meta.env.VITE_EDITOR === "1";
  const pinnedOpen = inEditor ? false : pinnedOpenState;
  const recentOpen = inEditor ? false : recentOpenState;
  const setPinnedOpen = (o: boolean) => { if (inEditor) { if (o) setSidebarOpen(true); } else setPinnedOpenState(o); };
  const setRecentOpen = (o: boolean) => { if (inEditor) { if (o) setSidebarOpen(true); } else setRecentOpenState(o); };

  // State for Three-Dot menu operations
  const [editingSessionId, setEditingSessionId] = React.useState<string | null>(null);
  const [editingTitle, setEditingTitle] = React.useState("");
  const [shareModalOpen, setShareModalOpen] = React.useState(false);
  const [shareSessionId, setShareSessionId] = React.useState<string | null>(null);
  const [isSharingEmail, setIsSharingEmail] = React.useState(false);
  const [sharedEmailSuccess, setSharedEmailSuccess] = React.useState(false);
  const [copiedSuccess, setCopiedSuccess] = React.useState(false);
  const [isCopying, setIsCopying] = React.useState(false);
  const [publicShareUrl, setPublicShareUrl] = React.useState<string | null>(null);
  const [isCreatingLink, setIsCreatingLink] = React.useState(false);
  const [linkCopied, setLinkCopied] = React.useState(false);
  const [sharePreviewMessages, setSharePreviewMessages] = React.useState<any[]>([]);
  const [isLoadingPreview, setIsLoadingPreview] = React.useState(false);
  const [deleteSessionId, setDeleteSessionId] = React.useState<string | null>(null);
  // Move to project: the user's own Project Mode projects, and the "New project" dialog
  const [projects, setProjects] = React.useState<SidebarProject[] | null>(null);
  // Website: the folder projects (This PC) left out of the list, so their chats are left out too
  const localProjectIds = React.useRef<Set<string>>(new Set());
  const [newProjectFor, setNewProjectFor] = React.useState<string | null>(null);
  const [newProjectName, setNewProjectName] = React.useState("");
  const [isMovingChat, setIsMovingChat] = React.useState(false);

  React.useEffect(() => {
    const handleActiveSessionChanged = (e: any) => {
      setActiveSessionId(e.detail?.sessionId || null);
      if (e.detail?.sessionId) setActiveOther(null);
    };
    const leaveOther = () => setActiveOther(null);
    window.addEventListener("agent:active-session-changed", handleActiveSessionChanged);
    window.addEventListener("agent:new-chat", leaveOther);
    return () => {
      window.removeEventListener("agent:active-session-changed", handleActiveSessionChanged);
      window.removeEventListener("agent:new-chat", leaveOther);
    };
  }, []);

  // Which list is shown (Studio's chats, or one project's chats) and which one was asked for last
  const shownListRef = React.useRef<string | null>(DESKTOP_APP && keptList(chatListQuery()) ? chatListQuery() : null);
  const askedListRef = React.useRef<string | null>(null);
  // (desktop app: the list on screen, with its renames, pins and deletes, is what comes back next time)
  React.useEffect(() => {
    if (DESKTOP_APP && shownListRef.current) keepList(shownListRef.current, sessions);
  }, [sessions]);
  // silent: refresh in the background without the grey loading bars (used after the first load)
  const fetchSessions = (silent = false) => {
    const endpoint = typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in") + "/api/ai/sessions"
      : "/api/ai/sessions";

    // Studio and Project mode keep separate chat lists (Project mode: the open project's chats, or all project chats on the Projects page)
    const listQuery = chatListQuery();
    // Studio's list also holds the conversations of the server's other list (on the website: the chats with no project
    // started in Agent mode before it was merged into Studio, and on the phone): asked for at the same time, added
    // when both are here, each chat once (owner, 2026-12-03). The desktop app and Classgrid Code keep their own
    // conversations: there that list is added only from a server that split it by place (lib/conversations.ts)
    const conversations = listQuery.startsWith(STUDIO_LIST) ? loadConversations<ChatSession>(listQuery.includes("archived=1")) : null;
    // Another list than the one on screen (Studio -> a project, or one project -> another): clear it at once, so
    // the old list's chats never show while the new list loads (desktop app: the last copy of it shows instead)
    if (shownListRef.current !== listQuery) {
      const kept = DESKTOP_APP ? keptList(listQuery) : undefined;
      if (kept) { shownListRef.current = listQuery; setSessions(kept); silent = true; }
      else { shownListRef.current = null; setSessions([]); silent = false; }
    }
    if (!silent) setLoading(true);
    askedListRef.current = listQuery;
    // Desktop app: the other accounts' chats for the same list, read from this computer
    if (keepsChatCopies()) {
      listOtherChatCopies(listQuery).then((list) => { if (askedListRef.current === listQuery) setOtherChats(list); }).catch(() => {});
    }
    fetchWithRescue(endpoint + listQuery, { credentials: "include" })
      .then(res => {
        if (keepsChatCopies() && isUnreachable({ status: res.status })) throw new TypeError(`HTTP ${res.status}`);
        return res.json();
      })
      .then(async data => {
        if (askedListRef.current !== listQuery) return; // a newer list was asked for: this answer is too late
        if (!data.sessions) return;
        const list: ChatSession[] = conversations ? withConversations<ChatSession>(data.sessions, await conversations) : data.sessions;
        if (askedListRef.current !== listQuery) return;
        setSessions(list); shownListRef.current = listQuery; setOfflineList(false);
      })
      .catch(async err => {
        console.error("Failed to load sessions", err);
        // Desktop app, no internet: list the chats saved on this computer
        if (!keepsChatCopies() || !isUnreachable(err)) return;
        const saved = await listChatCopies(listQuery);
        if (saved && askedListRef.current === listQuery) { setSessions(saved); shownListRef.current = listQuery; setOfflineList(true); }
      })
      .finally(() => { if (askedListRef.current === listQuery) setLoading(false); });
  };

  React.useEffect(() => {
    fetchSessions();

    const handleRefresh = () => {
      fetchSessions(true);
    };
    // A chat that was just created shows up in the list at once; the background refresh then fills in its real title.
    const handleCreated = (e: any) => {
      const id = e.detail?.id;
      if (!id) return;
      setSessions((prev) => prev.some((s) => s.id === id)
        ? prev
        : [{ id, title: String(e.detail?.title || "New chat").slice(0, 60), created_at: new Date().toISOString(), pinned: false }, ...prev]);
    };

    // The server sends a chat's new title the moment it is made, so it shows without a refresh
    const handleTitle = (data: { sessionId?: string; title?: string }) => {
      if (!data?.sessionId || !data.title) return;
      setSessions((prev) => prev.map((s) => (s.id === data.sessionId ? { ...s, title: String(data.title) } : s)));
    };
    const socket = getSocket();
    socket?.on("ai:session_title", handleTitle);

    // A message sent or an answer landing in a chat moves it to the top of the list at once (owner, 2026-11-27): this
    // window's chat (lib/chatOrder.ts touchChat), a woken or scheduled answer in any chat (chat:woke), and a shared
    // chat's new message while it is open (aigrid:update)
    const touch = (id?: string) => { if (id) setSessions((prev) => touchInList(prev, String(id))); };
    const handleTouched = (e: Event) => touch((e as CustomEvent<{ sessionId?: string }>).detail?.sessionId);
    const handleWoke = (d: { sessionId?: string; phase?: string }) => { if (d?.phase === "start" || d?.phase === "end") touch(d.sessionId); };
    const handleGrid = (d: { sessionId?: string; kind?: string }) => { if (d?.kind === "messages" || d?.kind === "reply_start") touch(d.sessionId); };
    socket?.on("chat:woke", handleWoke);
    socket?.on("aigrid:update", handleGrid);
    window.addEventListener(CHAT_TOUCHED_EVENT, handleTouched);

    // Another screen changed a chat (Studio's chat menu: rename, archive, bring back): shown here at once, before the
    // server answers ({ id, updates } changes it, { id, remove } takes it out, { session } adds it back)
    const handlePatch = (e: any) => {
      const { id, updates, remove, session } = e.detail || {};
      if (session?.id) { setSessions((prev) => (prev.some((s) => s.id === session.id) ? prev : [session, ...prev])); return; }
      if (!id) return;
      setSessions((prev) => (remove ? prev.filter((s) => s.id !== id) : prev.map((s) => (s.id === id ? { ...s, ...updates } : s))));
    };
    window.addEventListener("agent:session-patch", handlePatch);
    window.addEventListener("agent:refresh-sessions", handleRefresh);
    window.addEventListener("agent:session-created", handleCreated);
    // Desktop app: back online, the list comes from the server again
    if (keepsChatCopies()) window.addEventListener("online", handleRefresh);
    return () => {
      socket?.off("ai:session_title", handleTitle);
      socket?.off("chat:woke", handleWoke);
      socket?.off("aigrid:update", handleGrid);
      window.removeEventListener(CHAT_TOUCHED_EVENT, handleTouched);
      window.removeEventListener("agent:session-patch", handlePatch);
      window.removeEventListener("agent:refresh-sessions", handleRefresh);
      window.removeEventListener("agent:session-created", handleCreated);
      window.removeEventListener("online", handleRefresh);
    };
  }, []);

  const today = new Date();
  const isToday = (dateString: string) => {
    const d = new Date(dateString);
    return d.getDate() === today.getDate() && d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear();
  };

  const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
    ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in")
    : "";

  React.useEffect(() => {
    if (shareModalOpen && shareSessionId) {
      setIsLoadingPreview(true);
      fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${shareSessionId}/messages`, { credentials: "include" })
        .then(res => res.json())
        .then(data => {
          if (data.messages) {
            setSharePreviewMessages(data.messages);
          }
        })
        .catch(console.error)
        .finally(() => setIsLoadingPreview(false));
    } else {
      setSharePreviewMessages([]);
    }
  }, [shareModalOpen, shareSessionId, endpointPrefix]);

  // Pin, unpin and rename show at once; the server is told behind, and the change is put back if it says no
  const handleUpdateSession = async (id: string, updates: any) => {
    const before = sessions;
    setSessions((list) => list.map((s) => (s.id === id ? { ...s, ...updates } : s)));
    if (updates.pinned !== undefined) toast.success(updates.pinned ? "Pinned" : "Unpinned");
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
        credentials: "include"
      });
      if (!res.ok) {
        setSessions(before);
        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || "Failed to update chat.");
      }
    } catch (e) {
      console.error("Failed to update session", e);
      setSessions(before);
      toast.error("Failed to update chat.");
    }
  };

  // A shared chat someone else owns: "delete" means leave it
  const deleteIsShared = !!(sessions.find((x) => x.id === deleteSessionId) as any)?.shared;
  // The chat leaves the list at once and the box closes; the server deletes it behind (the chat comes back if that fails)
  const handleDeleteSession = async (id: string) => {
    const leaving = !!(sessions.find((x) => x.id === id) as any)?.shared;
    const before = sessions;
    setSessions((list) => list.filter((s) => s.id !== id));
    setDeleteSessionId(null);
    if (activeSessionId === id) window.dispatchEvent(new Event("agent:new-chat"));
    toast.success(leaving ? "You left the chat" : "Chat deleted");
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${id}`, {
        method: "DELETE",
        credentials: "include"
      });
      if (res.ok) {
        removeChatCopy(id); // desktop app: the copy on this computer goes too
      } else {
        setSessions(before);
        toast.error("Failed to delete chat");
      }
    } catch (e) {
      console.error("Failed to delete session", e);
      setSessions(before);
      toast.error("Failed to delete chat");
    }
  };

  const handleRenameSubmit = (id: string) => {
    if (editingTitle.trim()) {
      handleUpdateSession(id, { title: editingTitle.trim() });
    }
    setEditingSessionId(null);
  };

  const handleShareEmail = async (id: string) => {
    setIsSharingEmail(true);
    setSharedEmailSuccess(false);
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${id}/share`, {
        method: "POST",
        credentials: "include"
      });
      if (res.ok) {
        setSharedEmailSuccess(true);
        setTimeout(() => setSharedEmailSuccess(false), 3000);
      }
    } catch (e) {
      console.error("Failed to share session via email", e);
    } finally {
      setIsSharingEmail(false);
    }
  };

  const handleCopyChat = async (id: string) => {
    try {
      setIsCopying(true);
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${id}/messages`, { credentials: "include" });
      const data = await res.json();
      if (data.messages) {
        let transcript = "";
        data.messages.filter((msg: any) => !onlyForAi(msg)).forEach((msg: any) => {
          let cleanContent = msg.content;
          if (cleanContent) {
            cleanContent = cleanContent.replace(/\[IMAGE_GENERATION_COMPLETE:\s*([\s\S]*?)\s*\|\s*(https?:\/\/[^\]]+)\]/g, '[Generated Image: $1]($2)');
            cleanContent = cleanContent.replace(/\[IMAGE_GENERATION_COMPLETE:\s*([\s\S]*?)\s*:\s*(https?:\/\/[^\]]+)\]/g, '[Generated Image: $1]($2)');
            transcript += `${msg.role === 'user' ? 'You' : 'Classgrid AI'}:\n${cleanContent}\n\n`;
          }
        });
        await navigator.clipboard.writeText(transcript);
        setCopiedSuccess(true);
        setTimeout(() => setCopiedSuccess(false), 3000);
      }
    } catch (e) {
      console.error("Failed to copy session", e);
    } finally {
      setIsCopying(false);
    }
  };

  // ── PUBLIC LINK ──
  const handleCreatePublicLink = async (id: string) => {
    setIsCreatingLink(true);
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${id}/public-share`, {
        method: "POST",
        credentials: "include"
      });
      const data = await res.json();
      if (data.shareUrl) {
        setPublicShareUrl(data.shareUrl);
        await navigator.clipboard.writeText(data.shareUrl);
        setLinkCopied(true);
        toast.success("Public link copied to clipboard!");
        setTimeout(() => setLinkCopied(false), 3000);
      }
    } catch (e) {
      console.error("Failed to create public share", e);
      toast.error("Failed to create share link.");
    } finally {
      setIsCreatingLink(false);
    }
  };

  // ── COPY AS PLAIN TEXT ──
  const handleCopyText = async (id: string) => {
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${id}/messages`, { credentials: "include" });
      const data = await res.json();
      if (data.messages) {
        let transcript = "";
        data.messages.filter((msg: any) => !onlyForAi(msg)).forEach((msg: any) => {
          let cleanContent = msg.content;
          if (cleanContent) {
            cleanContent = cleanContent.replace(/\[IMAGE_GENERATION_COMPLETE:\s*([\s\S]*?)\s*\|\s*(https?:\/\/[^\]]+)\]/g, '[Generated Image: $1]($2)');
            cleanContent = cleanContent.replace(/\[IMAGE_GENERATION_COMPLETE:\s*([\s\S]*?)\s*:\s*(https?:\/\/[^\]]+)\]/g, '[Generated Image: $1]($2)');
            transcript += `${msg.role === 'user' ? 'You' : 'Classgrid AI'}:\n${cleanContent}\n\n`;
          }
        });
        await navigator.clipboard.writeText(transcript);
        toast.success("Plain text copied to clipboard!");
      }
    } catch (e) {
      console.error("Failed to copy as text", e);
    }
  };

  // ── COPY AS MARKDOWN ──
  const handleCopyMarkdown = async (id: string) => {
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${id}/messages`, { credentials: "include" });
      const data = await res.json();
      if (data.messages) {
        let md = "";
        data.messages.filter((msg: any) => !onlyForAi(msg)).forEach((msg: any) => {
          const role = msg.role === 'user' ? 'You' : 'Classgrid AI';
          md += `### **${role}**\n${msg.content}\n\n`;
        });
        await navigator.clipboard.writeText(md);
        toast.success("Markdown copied to clipboard!");
      }
    } catch (e) {
      console.error("Failed to copy as markdown", e);
    }
  };

  // ── SOCIAL SHARE ──
  const handleSharePlatform = async (platform: 'whatsapp' | 'linkedin') => {
    let urlToShare = publicShareUrl;
    let newWindow: Window | null = null;
    
    if (!urlToShare) {
       newWindow = window.open('about:blank', '_blank');
       setIsCreatingLink(true);
       try {
         const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${shareSessionId}/public-share`, {
           method: "POST",
           credentials: "include"
         });
         const data = await res.json();
         if (data.shareUrl) {
           setPublicShareUrl(data.shareUrl);
           urlToShare = data.shareUrl;
         } else {
           if (newWindow) newWindow.close();
           toast.error("Failed to generate link");
           setIsCreatingLink(false);
           return;
         }
       } catch(e) {
         if (newWindow) newWindow.close();
         console.error(e);
         toast.error("Failed to generate link");
         setIsCreatingLink(false);
         return;
       }
       setIsCreatingLink(false);
    }

    if (urlToShare) {
       let finalUrl = "";
       if (platform === 'whatsapp') {
          const text = `Read the chat that I recently had on my Classgrid agent. I am sharing the public link here:\n${urlToShare}`;
          finalUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
       } else if (platform === 'linkedin') {
          const text = `Read the chat that I recently had on my Classgrid agent. I am sharing the public link here:\n${urlToShare}`;
          finalUrl = `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}`;
       }
       
       if (newWindow) {
         newWindow.location.href = finalUrl;
       } else {
         window.open(finalUrl, '_blank');
       }
    }
  };

  // Chat groups (Project and Studio Mode): the open project's groups, or the ones made with no project open
  const inCodeMode = window.location.pathname.split("/").some((x) => x === "studio" || x === "project");
  const openProject = inCodeMode ? openProjectId() : null;
  const studioPage = IN_EDITOR || window.location.pathname.split("/").includes("studio");
  const groups = useChatGroups(inCodeMode, studioPage ? "all" : openProject);
  const [groupDialog, setGroupDialog] = React.useState<{ project: string | null; group?: ChatGroup; sessionId?: string } | null>(null);
  const [deleteGroup, setDeleteGroup] = React.useState<ChatGroup | null>(null);
  const [isDeletingGroup, setIsDeletingGroup] = React.useState(false);
  const [collapsedGroups, setCollapsedGroups] = React.useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("cg_groups_collapsed") || "[]"); } catch { return []; }
  });
  const toggleGroup = (id: string) => setCollapsedGroups((prev) => {
    const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    try { localStorage.setItem("cg_groups_collapsed", JSON.stringify(next)); } catch { /* storage blocked */ }
    return next;
  });
  const groupedIds = new Set(groups.flatMap((g) => g.chats.map((c) => c.id)));
  const sortedGroups = [...groups].sort((a, b) => Number(b.pinned) - Number(a.pinned));

  // Website: a chat of a folder project (This PC) never shows; it lives only in the desktop app. The fresh list from the
  // server wins over this browser's saved one, which can be from before a Mastero step and still say "local" for a
  // project that is in the cloud now (its chats would be left out).
  const hiddenChat = (s: ChatSession) => {
    if (onDesktop() || !s.project_id) return false;
    if (localProjectIds.current.has(s.project_id)) return true;
    if ((projects || []).some((p) => p.id === s.project_id)) return false;
    return savedProject(s.project_id)?.location === "local";
  };
  // (newest activity first: a chat that just had a message is at the top; pinned ones stay in their own list above)
  const filteredSessions = byActivity(sessions.filter(s => !hiddenChat(s) && s.title.toLowerCase().includes(searchQuery.toLowerCase())));
  const pinnedSessions = filteredSessions.filter(s => s.pinned);
  const unpinnedSessions = filteredSessions.filter(s => !s.pinned && !groupedIds.has(s.id));

  const filteredUnpinnedSessions = React.useMemo(() => {
    if (!dateFilter || (!dateFilter.from && !dateFilter.to)) return unpinnedSessions;
    return unpinnedSessions.filter(s => {
      const d = new Date(s.created_at);
      if (dateFilter.from) {
        const fromStart = new Date(dateFilter.from);
        fromStart.setHours(0, 0, 0, 0);
        if (d < fromStart) return false;
      }
      if (dateFilter.to) {
        const toEnd = new Date(dateFilter.to);
        toEnd.setHours(23, 59, 59, 999);
        if (d > toEnd) return false;
      }
      return true;
    });
  }, [unpinnedSessions, dateFilter]);

  // (by last activity: an old chat that had a message today is with today's chats, at the top)
  const activeToday = (s: ChatSession) => isToday(new Date(chatActivity(s)).toISOString());
  const todaySessions = filteredUnpinnedSessions.filter(activeToday);
  const previousSessions = filteredUnpinnedSessions.filter(s => !activeToday(s));
  // Long histories: render the latest chats first and the rest on request, so opening the sidebar stays fast.
  const PREVIOUS_PAGE = 30;
  const [showAllPrevious, setShowAllPrevious] = React.useState(false);
  const filtering = !!(dateFilter && (dateFilter.from || dateFilter.to));
  const visiblePreviousSessions = showAllPrevious || filtering ? previousSessions : previousSessions.slice(0, PREVIOUS_PAGE);
  const hiddenPreviousCount = previousSessions.length - visiblePreviousSessions.length;

  const navigate = useNavigate();
  const location = useLocation();
  // Project is part of Studio now (owner, 2026-11-16): its page, /c/studio/project, has Studio's sidebar, so only the
  // old Project mode address (Classgrid Code's Agent panel, /editor/project) still counts as Project mode here
  const isProjectMode = location.pathname.split("/").includes("project") && !location.pathname.split("/").includes("studio");
  const onProjectPage = location.pathname.split("/").includes("project") && location.pathname.split("/").includes("studio");
  // (Studio's list on every page but Project mode, such as Grids, Requests and Audit Logs: in the desktop app since
  // 2026-11-06, on the website since Agent mode was merged into Studio; owner, 2026-12-03)
  const isStudioMode = IN_EDITOR || location.pathname.split("/").includes("studio") || !isProjectMode;
  // Switching between Studio and Project mode shows that mode's own chats
  React.useEffect(() => { fetchSessions(true); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [isProjectMode, isStudioMode]);

  // Extract base path robustly by finding the 'agent' segment
  const pathParts = location.pathname.split('/');
  // (Studio before project: on Studio's Project page, /c/studio/project, chats and New Chat open in Studio)
  const agentIndex = pathParts.indexOf('agent') !== -1 ? pathParts.indexOf('agent') : pathParts.indexOf('studio') !== -1 ? pathParts.indexOf('studio') : pathParts.indexOf('project');
  const baseAgentPath = !IN_EDITOR && isStudioMode && !pathParts.includes("studio")
    ? (location.pathname.startsWith("/superadmin") ? "/superadmin/studio" : "/c/studio") // (Grids and other pages: chats open in Studio)
    : agentIndex !== -1
    ? pathParts.slice(0, agentIndex + 1).join('/')
    : location.pathname;

  // Schedule and Library: in Studio's sidebar, and they open inside Studio (there is no Agent mode: desktop app
  // 2026-11-06, website 2026-12-03); Project mode (which opens Classgrid Code) has neither
  const showSchedule = isStudioMode && !IN_EDITOR;
  // (not on the website opened on a phone: the Library's page is not made for a phone's screen; owner, 2026-12-27)
  const { isMobile: onPhone } = useSidebar();
  const showLibrary = isStudioMode && !IN_EDITOR && !(onPhone && !onDesktop());
  // Calls (owner, 2026-11-09): the user's calls with Classgrid AI and what it did after each, read-only. Same place
  // as Schedule: Studio's sidebar
  const showCalls = showSchedule;
  // (they open inside Studio: /c/studio/schedule, /c/studio/library, /c/studio/calls)
  const toolsBase = baseAgentPath;
  // Project (owner, 2026-11-16): part of Studio, no longer a mode of its own. It is in Studio's sidebar under Calls (website
  // and desktop app) and opens Studio's Project page, /c/studio/project. Like the mode menu did, it keeps the open chat
  // (Project and Studio share chats).
  // (not on the website opened on a phone: the Project page is the code editor, which a phone can't open; owner, 2026-12-27)
  const showProject = isStudioMode && !IN_EDITOR && !(onPhone && !onDesktop());
  const goToProjectMode = () => {
    const studioChat = pathParts[pathParts.indexOf("studio") + 1] || "";
    const chat = !onProjectPage && pathParts.includes("studio") && /^[0-9a-f-]{36}$/i.test(studioChat) ? `/${studioChat}` : "";
    navigate(`${location.pathname.startsWith("/superadmin") ? "/superadmin/studio/project" : "/c/studio/project"}${chat}`);
  };

  const handleNewChat = () => {
    navigate(baseAgentPath);
    window.dispatchEvent(new Event("agent:new-chat")); // Keep event for legacy state reset if needed
  };

  const handleLoadChat = (sessionId: string) => {
    navigate(`${baseAgentPath}/${sessionId}`);
  };

  // Desktop app: open another account's chat from this computer (the chat panel shows it; sending a message
  // continues it under this account)
  const openOtherChat = (a: OtherAccountChats, c: OtherAccountChats["chats"][number]) => {
    navigate(baseAgentPath);
    setActiveOther(`${a.userId}/${c.id}`);
    window.dispatchEvent(new CustomEvent("agent:open-other-chat", { detail: { userId: a.userId, chatId: c.id, email: a.email, title: c.title } }));
  };

  // Studio: the chats sit under their project's folder (every project shows, even with no chats yet)
  React.useEffect(() => {
    if (!isStudioMode) return;
    loadProjects();
    const again = () => loadProjects();
    window.addEventListener("studio:project-changed", again);
    window.addEventListener("studio:projects-changed", again); // a project's logo, name or repo changed
    return () => { window.removeEventListener("studio:project-changed", again); window.removeEventListener("studio:projects-changed", again); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudioMode]);
  const [closedFolders, setClosedFolders] = React.useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("cg_studio_folders_closed") || "[]"); } catch { return []; }
  });
  const toggleFolder = (key: string) => setClosedFolders((prev) => {
    const next = prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key];
    try { localStorage.setItem("cg_studio_folders_closed", JSON.stringify(next)); } catch { /* storage blocked */ }
    return next;
  });
  const [fullFolders, setFullFolders] = React.useState<string[]>([]);
  const [opts, setOpts] = React.useState<StudioListOpts>(readStudioOpts);
  const setOpt = (patch: Partial<StudioListOpts>) => setOpts((prev) => {
    const next = { ...prev, ...patch };
    try { localStorage.setItem(STUDIO_OPTS_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
    return next;
  });
  // Archived Only lists the archived chats instead
  const firstOpts = React.useRef(true);
  React.useEffect(() => {
    if (firstOpts.current) { firstOpts.current = false; return; }
    if (isStudioMode) fetchSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.archivedOnly]);

  // Unread: a chat that had a message after it was last open here (kept on this device)
  const [readAt, setReadAt] = React.useState<{ since: number; at: Record<string, number> }>(() => {
    try { const v = JSON.parse(localStorage.getItem("cg_chat_read") || "null"); if (v && typeof v.since === "number" && v.at) return v; } catch { /* storage blocked */ }
    const v = { since: Date.now(), at: {} };
    try { localStorage.setItem("cg_chat_read", JSON.stringify(v)); } catch { /* storage blocked */ }
    return v;
  });
  const markRead = (ids: string[] | "all") => setReadAt((prev) => {
    const now = Date.now();
    const next = ids === "all" ? { since: now, at: {} } : { ...prev, at: { ...prev.at, ...Object.fromEntries(ids.map((id) => [id, now])) } };
    try { localStorage.setItem("cg_chat_read", JSON.stringify(next)); } catch { /* storage blocked */ }
    return next;
  });
  const isUnread = (c: ChatSession) => !!c.updated_at && new Date(c.updated_at).getTime() > (readAt.at[c.id] || readAt.since);
  const lastActive = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!isStudioMode) return;
    const ids = [lastActive.current, activeSessionId].filter((x): x is string => !!x);
    lastActive.current = activeSessionId;
    if (ids.length) markRead(ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSessionId, sessions, isStudioMode]);

  const chatTime = (c: ChatSession) => new Date((opts.sortChats === "updated" && c.updated_at) || c.created_at).getTime();
  const sortChats = (list: ChatSession[]) => (opts.sortChats === "title"
    ? [...list].sort((a, b) => (a.title || "").localeCompare(b.title || "", undefined, { sensitivity: "base" }))
    : [...list].sort((a, b) => chatTime(b) - chatTime(a)));
  // Mastero projects (owner, 2026-11-07): only finished ones (mastero: true, after Finish in the chat). From the
  // project list and from the chats themselves (the server marks a Mastero project's chat), so a chat, its folder
  // and its section always agree, also before the project list has loaded
  const masteroIds = React.useMemo(() => new Set([
    ...(projects || []).filter((p) => p.mastero === true).map((p) => p.id),
    ...sessions.filter((s) => s.project_id && (s as any).project_mastero === true).map((s) => s.project_id as string),
  ]), [projects, sessions]);
  // The "Show" choice: which of the three kinds of chats are listed. With Group By: Project it takes away whole
  // sections (Conversations, Mastero projects, the project folders); with Group By: None it takes their chats out of
  // the one list. Pinned is never filtered (as with Unread only and the other filters).
  // One rule decides the kind everywhere (lib/conversations.ts kindOfProject): a chat by its project, a folder and a
  // group by theirs
  const kindOfProject = (id: string | null | undefined): ChatKind => projectKind(id, masteroIds);
  const kindOfChat = (c: ChatSession): ChatKind => kindOfProject(c.project_id);
  const showsKind = (k: ChatKind) => IN_EDITOR || opts[SHOW_KEYS[k]] !== false;
  const shownKinds = (Object.keys(SHOW_KEYS) as ChatKind[]).filter(showsKind);
  const toggleKind = (k: ChatKind) => {
    // (the last kind left on stays on: an empty list with no way to tell why helps no one)
    if (showsKind(k) && shownKinds.length === 1) { toast.message("At least one stays on"); return; }
    setOpt({ [SHOW_KEYS[k]]: !showsKind(k) } as Partial<StudioListOpts>);
  };
  const studioChats = isStudioMode ? sortChats(filteredUnpinnedSessions.filter((c) => (!opts.unreadOnly || isUnread(c)) && showsKind(kindOfChat(c)))) : [];

  // Custom order: drag a project folder onto another to move it there
  const [folderOrder, setFolderOrder] = React.useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("cg_studio_folder_order") || "[]"); } catch { return []; }
  });
  const dragFolder = React.useRef<string | null>(null);

  const studioFolders = React.useMemo(() => {
    if (!isStudioMode) return [];
    type F = { key: string; id: string | null; place: "pc" | "cloud"; name: string; logo: string | null; chats: ChatSession[]; groups: ChatGroup[] };
    const folders = new Map<string, F>();
    const names = new Map((projects || []).map((p) => [p.id, p]));
    // Desktop app: a chat sits under This PC or Cloud by where it happened (the server's chat_place), so one project can
    // have a folder in each: its chats on this computer, and its chats in the cloud
    const placeOf = (id: string | null, c?: ChatSession): "pc" | "cloud" => (c as any)?.chat_place || (id && onThisPc(names.get(id) || savedProject(id)) ? "pc" : "cloud");
    const folderFor = (id: string | null, c?: ChatSession) => {
      const place = placeOf(id, c);
      const key = id ? (onDesktop() ? `${place}:${id}` : id) : "none";
      if (!folders.has(key)) {
        const p = id ? names.get(id) : null;
        folders.set(key, { key, id, place, name: id ? p?.name || (c as any)?.project_name || "Project" : CONVERSATIONS_LABEL, logo: p?.logo || (c as any)?.project_logo || null, chats: [], groups: [] });
      }
      return folders.get(key)!;
    };
    // Website: a folder project's chats make no folder (hiddenChat already left them out of studioChats)
    for (const c of studioChats) if (!hiddenChat(c)) folderFor(c.project_id || null, c).chats.push(c);
    // Each project's own groups sit inside its folder (pinned groups first)
    // (a kind the "Show" choice leaves out gets no folder: not for its groups, not as an empty project)
    if (!opts.archivedOnly && !opts.unreadOnly) {
      for (const g of sortedGroups) if ((!g.projectId || names.has(g.projectId) || folders.has(g.projectId)) && showsKind(kindOfProject(g.projectId))) folderFor(g.projectId || null).groups.push(g);
    }
    if (!searchQuery && !opts.hideEmpty && !opts.unreadOnly && !opts.archivedOnly) {
      // (desktop app: only the projects on this computer; its cloud projects' chats are on the website. A finished
      // Mastero project is listed anyway: it is on this computer and in the cloud, with its own section)
      for (const p of projects || []) if ((!onDesktop() || onThisPc(p) || p.mastero) && showsKind(kindOfProject(p.id))) folderFor(p.id);
      if (showsKind("conversations")) folderFor(null);
    }
    let list = [...folders.values()];
    if (opts.openOnly) list = list.filter((f) => (f.id || null) === (openProject || null));
    const newest = (f: F) => (f.chats.length ? Math.max(...f.chats.map(chatTime)) : 0);
    if (opts.sortProjects === "name") list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    else {
      list.sort((a, b) => newest(b) - newest(a));
      if (opts.sortProjects === "custom") {
        const at = (k: string) => { const i = folderOrder.indexOf(k); return i === -1 ? Number.MAX_SAFE_INTEGER : i; };
        list.sort((a, b) => at(a.key) - at(b.key));
      }
    }
    // Auto Pin: the open project's folder stays at the top
    if (opts.autoPin) {
      const i = list.findIndex((f) => (f.id || null) === (openProject || null));
      if (i > 0) list = [list[i]!, ...list.slice(0, i), ...list.slice(i + 1)];
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudioMode, studioChats, sortedGroups, projects, searchQuery, opts, folderOrder, openProject, readAt, masteroIds]);
  const studioFoldersAll = studioFolders;
  const dropFolder = (target: string) => {
    const from = dragFolder.current;
    dragFolder.current = null;
    // (the Mastero section keeps its own order: its folders don't move into or among the Projects list)
    if (!from || from === target || from.startsWith("mastero:") || target.startsWith("mastero:")) return;
    const keys = studioFolders.map((f) => f.key).filter((k) => k !== from);
    keys.splice(Math.max(0, keys.indexOf(target)), 0, from);
    setFolderOrder(keys);
    try { localStorage.setItem("cg_studio_folder_order", JSON.stringify(keys)); } catch { /* storage blocked */ }
    setOpt({ sortProjects: "custom" });
  };
  // Mastero projects (owner, 2026-11-07): their own section under Pinned and Conversations, on the website and in the
  // app, each with all its chats (the same project on this computer and in the cloud); they leave the Projects list
  // below. Only finished ones (masteroIds above): a project still in its Mastero steps stays in Projects, as before.
  const masteroFolders = React.useMemo(() => {
    const byId = new Map<string, (typeof studioFolders)[number]>();
    for (const f of studioFolders) {
      if (!f.id || !masteroIds.has(f.id)) continue;
      const had = byId.get(f.id);
      // (desktop app: its This PC and Cloud folders become one, its chats in the list's order again)
      if (had) byId.set(f.id, { ...had, chats: sortChats([...had.chats, ...f.chats]), groups: [...had.groups, ...f.groups] });
      else byId.set(f.id, { ...f, key: `mastero:${f.id}` });
    }
    return [...byId.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studioFolders, masteroIds]);
  // Conversations (the chats with no project) are their own section at the top, above every project, never a folder
  // among the projects (owner, 2026-12-03): Pinned, Conversations, Mastero projects, Projects. A project's chats are
  // never listed with them, and a conversation is never listed under a project. Archived Only keeps one list, with
  // Conversations as its first folder; Classgrid Code keeps its list as it was (the folder after the projects).
  const conversationsFolder = studioFoldersAll.find((f) => !f.id) || null;
  const conversationsApart = !IN_EDITOR && !opts.archivedOnly;
  // Desktop app: This PC and Cloud are two lists, never one
  const studioFolderSections = (() => {
    // (a Mastero project's folder is in its own section above; with Archived Only, which has no such section, it is
    // in this one list with the others, or its archived chats would be listed nowhere. Classgrid Code: as before)
    const studioFolders = studioFoldersAll.filter((f) => (!f.id && !conversationsApart) || (!!f.id && (!masteroIds.has(f.id) || (opts.archivedOnly && !IN_EDITOR))));
    const none = studioFolders.filter((f) => !f.id);
    if (!onDesktop()) return [{ key: "all", label: "", list: IN_EDITOR ? studioFolders : [...none, ...studioFolders.filter((f) => f.id)] }];
    const pc = studioFolders.filter((f) => f.id && f.place === "pc");
    const cloud = studioFolders.filter((f) => f.id && f.place === "cloud");
    return [
      ...(IN_EDITOR ? [] : [{ key: "none", label: "", list: none }]),
      { key: "pc", label: "This PC", list: pc },
      { key: "cloud", label: "Cloud", list: cloud },
      ...(IN_EDITOR ? [{ key: "none", label: "", list: none }] : []),
    ].filter((s) => s.list.length);
  })();
  const [newProjectOpen, setNewProjectOpen] = React.useState(false);
  const [showAllStudio, setShowAllStudio] = React.useState(false);

  // A new chat in this folder's project (the project opens, like picking it above the chat input)
  const newChatIn = (projectId: string | null) => {
    navigate(baseAgentPath);
    window.dispatchEvent(new Event("agent:new-chat"));
    if (projectId === openProjectId()) return;
    try {
      if (projectId) { localStorage.setItem("cg_project_open", projectId); sessionStorage.setItem("cg_project_open", projectId); }
      else { localStorage.removeItem("cg_project_open"); sessionStorage.removeItem("cg_project_open"); }
    } catch { /* storage blocked */ }
    window.dispatchEvent(new Event("agent:refresh-sessions"));
    window.dispatchEvent(new CustomEvent("studio:project-changed", { detail: { projectId } }));
  };

  const shortAge = (at: string) => {
    const mins = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000));
    if (mins < 60) return `${Math.max(1, mins)}m`;
    if (mins < 60 * 24) return `${Math.floor(mins / 60)}h`;
    if (mins < 60 * 24 * 30) return `${Math.floor(mins / (60 * 24))}d`;
    if (mins < 60 * 24 * 365) return `${Math.floor(mins / (60 * 24 * 30))}mo`;
    return `${Math.floor(mins / (60 * 24 * 365))}y`;
  };

  const loadProjects = () => {
    fetchWithRescue(`${endpointPrefix}/api/ide/projects`, { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        const list: SidebarProject[] = Array.isArray(data.projects)
          ? data.projects.map((p: any) => ({ id: String(p.id), name: String(p.name || "Untitled"), logo: p.logo || null, location: p.location, localPath: p.localPath || null, localCopies: p.localCopies, mastero: !!p.mastero, masteroPending: !!p.masteroPending && !p.mastero }))
          : [];
        // Website: folder projects (This PC) are never listed; they live only in the desktop app
        localProjectIds.current = new Set(list.filter((p) => p.location === "local").map((p) => p.id));
        setProjects(onDesktop() ? list : list.filter((p) => p.location !== "local"));
      })
      .catch(() => setProjects([]));
  };

  /** Move a chat into a project: it then leaves this list and opens on Studio's Project page (the old Agent list's
   *  "Move to project"; in Studio a conversation is given a project by picking one above the chat box) */
  const moveChatToProject = async (sessionId: string, project: { id: string; name: string }) => {
    setIsMovingChat(true);
    const before = sessions;
    setSessions((list) => list.filter((s) => s.id !== sessionId)); // leaves this list at once
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ide/projects/${project.id}/chats`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSessions(before);
        toast.error(data.error === "chat_in_other_project" ? "This chat is already in another project." : data.error || "Could not move the chat.");
        return false;
      }
      // Go straight to Project Mode with this chat. No project is marked open, so the editor does not start;
      // the user opens the editor from the project when they want it.
      const projectPath = location.pathname.startsWith("/superadmin") ? "/superadmin/studio/project" : "/c/studio/project";
      toast.success(`Moved to ${project.name}`);
      try { localStorage.removeItem("cg_project_open"); sessionStorage.removeItem("cg_project_open"); } catch { /* storage blocked */ }
      navigate(`${projectPath}/${sessionId}`);
      return true;
    } catch {
      setSessions(before);
      toast.error("Could not move the chat.");
      return false;
    } finally {
      setIsMovingChat(false);
    }
  };

  const createProjectAndMove = async () => {
    const name = newProjectName.trim();
    if (!name || !newProjectFor) return;
    setIsMovingChat(true);
    try {
      const res = await fetchWithRescue(`${endpointPrefix}/api/ide/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.project) { toast.error(data.error || "Could not create the project."); return; }
      const project = { id: String(data.project.id), name: String(data.project.name) };
      setProjects((list) => (list ? [project, ...list] : [project]));
      if (await moveChatToProject(newProjectFor, project)) {
        setNewProjectFor(null);
        setNewProjectName("");
      }
    } catch {
      toast.error("Could not create the project.");
    } finally {
      setIsMovingChat(false);
    }
  };

  // Two sources: the server's list (answers running anywhere, checked every few seconds) and this window's own chat
  // (told at once by the chat panel); a chat shows the dots while either says it's answering
  const [serverWorking, setServerWorking] = React.useState<Set<string>>(() => new Set());
  const [hereWorking, setHereWorking] = React.useState<Set<string>>(() => new Set());
  const workingIds = React.useMemo(() => new Set([...serverWorking, ...hereWorking]), [serverWorking, hereWorking]);
  React.useEffect(() => {
    if (!isStudioMode) return;
    let off = false;
    const check = () => {
      if (document.hidden) return;
      fetchWithRescue(`${endpointPrefix}/api/ai/working`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (off || !Array.isArray(d?.working)) return;
          const next = new Set<string>(d.working.filter((w: any) => !w.helpersOnly).map((w: any) => String(w.sessionId)));
          setServerWorking((old) => (old.size === next.size && [...next].every((id) => old.has(id)) ? old : next));
        })
        .catch(() => {});
    };
    check();
    const t = setInterval(check, 3000);
    // (at once when an answer starts or ends in this window)
    window.addEventListener("agent:refresh-sessions", check);
    const onChat = (e: Event) => {
      const { sessionId, working } = (e as CustomEvent<{ sessionId?: string; working?: boolean }>).detail || {};
      if (!sessionId) return;
      setHereWorking((old) => {
        if (old.has(sessionId) === !!working) return old;
        const next = new Set(old);
        if (working) next.add(sessionId); else next.delete(sessionId);
        return next;
      });
    };
    window.addEventListener("studio:chat-working", onChat);
    return () => { off = true; clearInterval(t); window.removeEventListener("agent:refresh-sessions", check); window.removeEventListener("studio:chat-working", onChat); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudioMode]);

  // Archive a chat from its row: it leaves the list (Archived Only shows it again); the open chat goes to a new chat
  // (the row goes at once; the server archives it behind, and the row comes back if that fails)
  const archiveChat = async (id: string) => {
    const before = sessions;
    setSessions((list) => list.filter((s) => s.id !== id));
    if (id === activeSessionId) { navigate(baseAgentPath); window.dispatchEvent(new Event("agent:new-chat")); }
    const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${id}/archive`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: true }),
    }).catch(() => null);
    if (!res?.ok) { setSessions(before); toast.error("Could not archive the chat"); return; }
    window.dispatchEvent(new Event("agent:refresh-sessions"));
  };

  const renderSessionItem = (session: ChatSession) => {
    const isEditing = editingSessionId === session.id;

    // Clean up AI hallucinations anywhere in the string, fallback to empty string if title is null
    let displayTitle = (session.title || "New Chat")
      .replace(/\*\*Title:\*\*/gi, '')
      .replace(/Title:/gi, '')
      .replace(/["']/g, '')
      .trim();

    return (
      <SidebarMenuItem key={session.id}>
        <div className="relative group w-full flex items-center min-w-0">
          {isEditing ? (
            <div className="flex-1 px-2 py-1 min-w-0">
              <Input
                autoFocus
                className="h-7 text-xs px-2 w-full bg-background"
                value={editingTitle}
                onChange={(e) => setEditingTitle(e.target.value)}
                onBlur={() => handleRenameSubmit(session.id)}
                onKeyDown={(e) => e.key === "Enter" && handleRenameSubmit(session.id)}
              />
            </div>
          ) : (
            <SidebarMenuButton
              isActive={session.id === activeSessionId}
              onClick={() => handleLoadChat(session.id)}
              className={cn("h-auto cursor-pointer flex-1 min-w-0", isStudioMode && opts.compact ? "py-1" : "py-1.5")}
              render={
                <div className={cn("flex items-center gap-2.5 w-full min-w-0 pr-8", false && "group-hover:pr-[4.75rem]")}>
                  {session.pinned && (
                    <ChatBubbleIcon className="w-[15px] h-[15px] shrink-0 text-muted-foreground/80" />
                  )}
                  {isStudioMode && session.id !== activeSessionId && isUnread(session) && (
                    <span className="size-1.5 shrink-0 rounded-full bg-sky-400" aria-label="Unread" />
                  )}
                  <span className="truncate block min-w-0 flex-1">{displayTitle}</span>
                  {/* Share Grid: this chat is shared with other people */}
                  {(session as any).grid && (
                    <Star className="w-3 h-3 shrink-0 fill-current text-foreground" aria-label="Shared chat" />
                  )}
                  {isStudioMode && workingIds.has(session.id) ? (
                    <span className="shrink-0 -mr-6 group-hover:opacity-0 transition-opacity" aria-label="Answering"><WorkingDots /></span>
                  ) : isStudioMode && !session.pinned && opts.showTime && (
                    <span className="shrink-0 -mr-6 text-xs text-muted-foreground group-hover:opacity-0 transition-opacity">{shortAge((opts.sortChats === "updated" && session.updated_at) || session.created_at)}</span>
                  )}
                </div>
              }
            />
          )}

          {/* Studio: Archive and Pin right on the row when the pointer is over it (like the ⋯ menu's items).
              Not on the website: there a row shows only its ⋯ menu, which holds both (owner, 2026-12-03) */}
          {/* (never now: a row shows only its ⋯ menu everywhere, Classgrid Code's panel too) */ false && !isEditing && isStudioMode && !(session as any).shared && (
            <div className="absolute right-8 flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); void archiveChat(session.id); }}
                className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground cursor-pointer"
                title="Archive chat"
                aria-label="Archive chat"
              >
                <Archive className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!session.pinned && pinnedSessions.length >= 5) { toast.error("You can only pin up to 5 chats."); return; }
                  handleUpdateSession(session.id, { pinned: !session.pinned });
                }}
                className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground cursor-pointer"
                title={session.pinned ? "Unpin chat" : "Pin chat"}
                aria-label={session.pinned ? "Unpin chat" : "Pin chat"}
              >
                {session.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}

          {!isEditing && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="absolute right-2 opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100 transition-opacity p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground cursor-pointer">
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="right"
                align="start"
                sideOffset={8}
                className="w-[180px] z-[100] bg-white dark:bg-[#202123] text-slate-700 dark:text-[#ececf1] border border-slate-200 dark:border-white/10 rounded-2xl p-2 shadow-2xl"
              >
                <DropdownMenuItem
                  className="gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] rounded-xl transition-colors"
                  onClick={() => {
                    setPinnedOpen(false);
                    setRecentOpen(false);
                    setShareSessionId(session.id);
                    setShareModalOpen(true);
                  }}
                >
                  <Share className="w-4 h-4 text-slate-500 dark:text-white/70" strokeWidth={2} />
                  Share
                </DropdownMenuItem>

                {!(session as any).shared && (<>
                <DropdownMenuItem
                  className="gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] rounded-xl transition-colors"
                  onClick={() => {
                    setPinnedOpen(false);
                    setRecentOpen(false);
                    setEditingSessionId(session.id);
                    setEditingTitle(session.title);
                  }}
                >
                  <Pencil className="w-4 h-4 text-slate-500 dark:text-white/70" strokeWidth={2} />
                  Rename
                </DropdownMenuItem>
                </>)}

                <DropdownMenuItem
                  className="gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] rounded-xl transition-colors"
                  onClick={() => {
                    setPinnedOpen(false);
                    setRecentOpen(false);
                    if (!session.pinned && pinnedSessions.length >= 5) {
                      toast.error("You can only pin up to 5 chats.");
                      return;
                    }
                    handleUpdateSession(session.id, { pinned: !session.pinned });
                  }}
                >
                  <Pin className="w-4 h-4 text-slate-500 dark:text-white/70" strokeWidth={2} />
                  {session.pinned ? "Unpin chat" : "Pin chat"}
                </DropdownMenuItem>

                {isStudioMode && !(session as any).shared && (
                  <DropdownMenuItem
                    className="gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] rounded-xl transition-colors"
                    onClick={() => { setPinnedOpen(false); setRecentOpen(false); void archiveChat(session.id); }}
                  >
                    <Archive className="w-4 h-4 text-slate-500 dark:text-white/70" strokeWidth={2} />
                    Archive chat
                  </DropdownMenuItem>
                )}

                {!isProjectMode && !isStudioMode && !(session as any).shared && (
                  <DropdownMenuSub onOpenChange={(open) => { if (open && projects === null) loadProjects(); }}>
                    <DropdownMenuSubTrigger className="gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] rounded-xl transition-colors data-popup-open:bg-slate-100 dark:data-popup-open:bg-[#343541]">
                      <FolderInput className="w-4 h-4 text-slate-500 dark:text-white/70" strokeWidth={2} />
                      Move to project
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent
                      sideOffset={8}
                      className="w-[200px] max-h-[320px] overflow-y-auto z-[101] bg-white dark:bg-[#202123] text-slate-700 dark:text-[#ececf1] border border-slate-200 dark:border-white/10 rounded-2xl p-2 shadow-2xl"
                    >
                      <DropdownMenuItem
                        className="gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] rounded-xl transition-colors"
                        onClick={() => { setPinnedOpen(false); setRecentOpen(false); setNewProjectName(""); setNewProjectFor(session.id); }}
                      >
                        <FolderPlus className="w-4 h-4 text-slate-500 dark:text-white/70" strokeWidth={2} />
                        New project
                      </DropdownMenuItem>
                      {projects === null ? (
                        <div className="flex items-center gap-2 px-3 py-2 text-[13px] text-slate-400"><Spinner className="size-3.5" />Loading…</div>
                      ) : projects.length > 0 && (
                        // Desktop app: This PC and Cloud are two lists, never one (the website lists cloud projects only)
                        (onDesktop()
                          ? [{ key: "pc", label: "This PC", list: projects.filter(onThisPc) }, { key: "cloud", label: "Cloud", list: projects.filter((p) => !onThisPc(p)) }]
                          : [{ key: "cloud", label: "", list: projects }]
                        ).filter((s) => s.list.length).map((s) => (
                          <React.Fragment key={s.key}>
                            <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1.5 mx-1" />
                            {s.label && (
                              <div className="flex items-center gap-1.5 px-3 pt-1 pb-1 text-[12px] text-muted-foreground">
                                {s.key === "pc" ? <Laptop className="size-3.5" /> : <Cloud className="size-3.5" />} {s.label}
                              </div>
                            )}
                            {s.list.map((p) => (
                              <DropdownMenuItem
                                key={p.id}
                                disabled={isMovingChat}
                                className="gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] rounded-xl transition-colors"
                                onClick={() => { setPinnedOpen(false); setRecentOpen(false); moveChatToProject(session.id, p); }}
                              >
                                <Folder className="w-4 h-4 shrink-0 text-slate-500 dark:text-white/70" strokeWidth={2} />
                                <span className="break-words min-w-0">{p.name}</span>
                              </DropdownMenuItem>
                            ))}
                          </React.Fragment>
                        ))
                      )}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}

                <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1.5 mx-1" />

                <DropdownMenuItem
                  className="gap-3 py-2 px-3 text-[14px] cursor-pointer text-[#ef4444] hover:bg-red-50 dark:hover:bg-red-500/10 focus:bg-red-50 dark:focus:bg-red-500/10 focus:text-[#ef4444] rounded-xl transition-colors"
                  onClick={() => {
                    setPinnedOpen(false);
                    setRecentOpen(false);
                    setDeleteSessionId(session.id);
                  }}
                >
                  <Trash2 className="w-4 h-4 text-[#ef4444]" strokeWidth={2} />
                  {(session as any).shared ? "Leave chat" : "Delete"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </SidebarMenuItem>
    );
  };

  const menuItem = "gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] rounded-xl transition-colors";
  const menuIcon = "w-4 h-4 text-slate-500 dark:text-white/70";
  const menuBox = (w: string) => `${w} z-[100] bg-white dark:bg-[#202123] text-slate-700 dark:text-[#ececf1] border border-slate-200 dark:border-white/10 rounded-2xl p-2 shadow-2xl`;
  // Display Options: a row that turns on / off, and a row that opens its choices
  // (keepOpen: a row that is ticked and unticked, in Show, Filter, Display, Auto Pin and Archived Only, leaves the
  // menu and its submenu open, so several can be changed in a row; it closes on a click outside, Escape or its
  // button. A row that picks one of several, Group By and the two sorts, closes on the pick, as before)
  const optionRow = (label: string, on: boolean, run: () => void, title?: string, keepOpen = false) => (
    <DropdownMenuItem key={label} className={cn(menuItem, "justify-between")} onClick={run} title={title} closeOnClick={!keepOpen}>
      {label}{on && <Check className="w-4 h-4" />}
    </DropdownMenuItem>
  );
  const optionSub = (label: string, value: string, choices: [string, boolean, () => void][], keepOpen = false) => (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className="gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] rounded-xl transition-colors data-popup-open:bg-slate-100 dark:data-popup-open:bg-[#343541]">
        <span className="flex-1">{label}</span>
        {value && <span className="text-[13px] text-muted-foreground">{value}</span>}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent sideOffset={8} className={menuBox("w-[210px] z-[101]")}>
        {choices.map(([l, on, run]) => optionRow(l, on, run, undefined, keepOpen))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );

  // One group: its row (icon, name, ⋯ menu, open / closed arrow) and its chats under it
  const renderGroup = (g: ChatGroup) => {
    // Studio: a group lists only the chats that belong where the group is, the chats of its own project, or, for a
    // group of Conversations, the chats with no project. A chat keeps its group when it is given a project, and it
    // then showed under Conversations as if it were a conversation (owner, 2026-12-03: a project's chats under the
    // Conversations header with only Conversations shown). A chat this list does not hold (archived, or another
    // place's) is left out too, once the list is here. Classgrid Code and the old Project mode list keep theirs.
    const strict = isStudioMode && !IN_EDITOR && sessions.length > 0;
    const chats: ChatSession[] = g.chats
      .map((c): ChatSession | null => sessions.find((s) => s.id === c.id) || (strict ? null : c))
      .filter((s): s is ChatSession => !!s && (!strict || (s.project_id || null) === (g.projectId || null)))
      .filter((s) => !hiddenChat(s) && (s.title || "").toLowerCase().includes(searchQuery.toLowerCase()));
    if (searchQuery && chats.length === 0) return null;
    // (a group whose chats all belong elsewhere has nothing to show here: only a group that is empty shows as empty)
    if (strict && g.chats.length > 0 && chats.length === 0) return null;
    const isOpen = !collapsedGroups.includes(g.id);
    const Icon = groupIcon(g.icon);
    return (
      <div key={g.id}>
        <div className="group/grp relative flex items-center">
          <button
            type="button"
            onClick={() => toggleGroup(g.id)}
            className="flex-1 min-w-0 flex items-center gap-2.5 h-8 pl-2 pr-16 rounded-md text-sm text-sidebar-foreground hover:bg-sidebar-accent transition-colors cursor-pointer"
          >
            <Icon className="w-4 h-4 shrink-0 text-muted-foreground" strokeWidth={2} />
            <span className="truncate">{g.name}</span>
            {g.pinned && <Pin className="w-3 h-3 shrink-0 text-muted-foreground/60" />}
          </button>
          <div className="absolute right-1 flex items-center">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="opacity-0 group-hover/grp:opacity-100 data-[state=open]:opacity-100 transition-opacity p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground cursor-pointer" aria-label="Group options">
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="right" align="start" sideOffset={8} className="w-[190px] z-[100] bg-white dark:bg-[#202123] text-slate-700 dark:text-[#ececf1] border border-slate-200 dark:border-white/10 rounded-2xl p-2 shadow-2xl">
                <DropdownMenuItem className={menuItem} onClick={() => setGroupDialog({ project: g.projectId, group: g })}>
                  <Pencil className={menuIcon} strokeWidth={2} /> Rename & icon
                </DropdownMenuItem>
                <DropdownMenuItem
                  className={menuItem}
                  onClick={() => groupsApi.update(g.id, { pinned: !g.pinned }).then(() => toast.success(g.pinned ? "Group unpinned" : "Group pinned")).catch((e) => toast.error(e?.message || "Could not pin the group"))}
                >
                  {g.pinned ? <PinOff className={menuIcon} strokeWidth={2} /> : <Pin className={menuIcon} strokeWidth={2} />}
                  {g.pinned ? "Unpin group" : "Pin group"}
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1.5 mx-1" />
                <DropdownMenuItem
                  className={`${menuItem} text-[#ef4444] hover:bg-red-50 dark:hover:bg-red-500/10 focus:bg-red-50 dark:focus:bg-red-500/10 focus:text-[#ef4444] dark:focus:text-[#ef4444]`}
                  onClick={() => setDeleteGroup(g)}
                >
                  <Trash2 className="w-4 h-4 text-[#ef4444]" strokeWidth={2} /> Delete group
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <button type="button" onClick={() => toggleGroup(g.id)} className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer" aria-label={isOpen ? "Close group" : "Open group"}>
              <ChevronDown className={cn("w-3.5 h-3.5 transition-transform duration-200", !isOpen && "-rotate-90")} />
            </button>
          </div>
        </div>
        {isOpen && (
          <SidebarMenu className="pl-4 mt-0.5 mb-1">
            {chats.length ? chats.map(renderSessionItem) : <div className="px-2 py-1.5 text-xs text-muted-foreground">No chats yet. Use a chat's ⋯ menu to add one.</div>}
          </SidebarMenu>
        )}
      </div>
    );
  };

  // A folder's chats: its groups, then its chats (the first five, the rest on "Show more"). A project's folder and
  // the Conversations section both list theirs with it
  const folderChats = (f: (typeof studioFolders)[number]) => {
    const full = fullFolders.includes(f.key);
    const shown = full || searchQuery ? f.chats : f.chats.slice(0, 5);
    return (
      <>
        {f.groups.map(renderGroup)}
        <SidebarMenu>
          {shown.length ? shown.map(renderSessionItem) : !f.groups.length && <div className="px-2 py-1.5 text-xs text-muted-foreground">No chats yet</div>}
          {!full && !searchQuery && f.chats.length > shown.length && (
            <button
              type="button"
              onClick={() => setFullFolders((prev) => [...prev, f.key])}
              className="w-full px-2 py-1.5 text-left text-xs font-medium text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition-colors cursor-pointer"
            >
              Show {f.chats.length - shown.length} more
            </button>
          )}
        </SidebarMenu>
      </>
    );
  };

  // Studio: the projects list (header with Display Options, then each project). The open sidebar and the icon
  // strip's chats popover both show it
  const renderFolder = (f: (typeof studioFolders)[number]) => {
                const isOpen = !closedFolders.includes(f.key) || !!searchQuery;
                const isCurrent = (f.id || null) === (openProject || null);
                // A Mastero project (finished or still in its steps) gets no "Open in the cloud / on this computer":
                // it is in both places, and switching off this computer's copy would take its Push away
                const fresh = f.id ? (projects || []).find((p) => p.id === f.id) : null;
                const actions = fresh?.mastero || fresh?.masteroPending ? [] : placeActions(savedProject(f.id));
                return (
                  <div
                    key={f.key}
                    className="mb-1"
                    onDragOver={(e) => { if (dragFolder.current) e.preventDefault(); }}
                    onDrop={(e) => { e.preventDefault(); dropFolder(f.key); }}
                  >
                    {/* The project's row: same look as a group row (icon, name, + new chat, open / closed arrow) */}
                    <div className="group/fld relative flex items-center" draggable onDragStart={() => { dragFolder.current = f.key; }} onDragEnd={() => { dragFolder.current = null; }}>
                      <button
                        type="button"
                        onClick={() => toggleFolder(f.key)}
                        className={cn("flex-1 min-w-0 flex items-center gap-2.5 h-8 pl-2 pr-16 rounded-md text-sm hover:bg-sidebar-accent transition-colors cursor-pointer", isCurrent ? "text-sidebar-foreground" : "text-muted-foreground")}
                      >
                        {f.logo && opts.showLogos
                          ? <img src={f.logo} alt="" className="w-4 h-4 shrink-0 rounded object-cover" />
                          : <Folder className="w-4 h-4 shrink-0" strokeWidth={2} />}
                        <span className="truncate">{f.name}</span>
                      </button>
                      <div className="absolute right-1 flex items-center">
                        {/* Desktop app: the project's menu, to get a copy on this computer or switch between it and the cloud */}
                        {actions.length > 0 && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button type="button" className="opacity-0 group-hover/fld:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 transition-opacity p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground cursor-pointer" title="Project menu" aria-label={`${f.name} menu`}>
                                <MoreHorizontal className="w-3.5 h-3.5" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent side="right" align="start" sideOffset={8} className={menuBox("w-[240px]")}>
                              {actions.map((a) => (
                                <DropdownMenuItem key={a.label} className={menuItem} onClick={() => { a.run(); }}>{a.label}</DropdownMenuItem>
                              ))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                        <button
                          type="button"
                          onClick={() => newChatIn(f.id)}
                          className="opacity-0 group-hover/fld:opacity-100 focus-visible:opacity-100 transition-opacity p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground cursor-pointer"
                          title={f.id ? "New chat in this project" : "New chat with no project"}
                          aria-label={f.id ? `New chat in ${f.name}` : "New chat with no project"}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => toggleFolder(f.key)} className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer" aria-label={isOpen ? "Close project" : "Open project"}>
                          <ChevronDown className={cn("w-3.5 h-3.5 transition-transform duration-200", !isOpen && "-rotate-90")} />
                        </button>
                      </div>
                    </div>
                    {isOpen && <div className="pl-4 mt-0.5">{folderChats(f)}</div>}
                  </div>
                );
  };

  // The list's two controls: Display Options (the filter and sort menu, which governs the whole list: Conversations,
  // Mastero projects and Projects) and the new project / open folder button. They sit on the first header of the list
  // so they are reached without scrolling (owner, 2026-12-03): one header row at the top (listHeader below), named
  // "Conversations", or "Chats" / "Archived" with Group By: None / Archived Only. The row is always in the same place,
  // whatever is listed under it, so the open menu stays open while its rows are ticked. In Classgrid Code the
  // controls are on the "Projects" header, as before
  const headerOnTop = isStudioMode && !IN_EDITOR;
  const controlsOnTop = headerOnTop && conversationsApart && opts.groupBy === "project"; // (the header is Conversations')
  const listControls = (
                <div className="flex items-center gap-0.5">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="p-0.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer" aria-label="Display options" title="Display options">
                        <ListFilter className="w-3.5 h-3.5" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent side="bottom" align="end" sideOffset={6} className={menuBox("w-[250px]")}>
                      {optionSub("Group By", opts.groupBy === "project" ? "Project" : "None", [
                        ["Project", opts.groupBy === "project", () => setOpt({ groupBy: "project" })],
                        ["None", opts.groupBy === "none", () => setOpt({ groupBy: "none" })],
                      ])}
                      {optionSub("Sort Conversations", { updated: "Last Updated", created: "Created", title: "Name" }[opts.sortChats], [
                        ["Last Updated", opts.sortChats === "updated", () => setOpt({ sortChats: "updated" })],
                        ["Created", opts.sortChats === "created", () => setOpt({ sortChats: "created" })],
                        ["Name", opts.sortChats === "title", () => setOpt({ sortChats: "title" })],
                      ])}
                      {optionSub("Sort Projects", { custom: "Custom Order", recent: "Recent", name: "Name" }[opts.sortProjects], [
                        ["Custom Order", opts.sortProjects === "custom", () => setOpt({ sortProjects: "custom" })],
                        ["Recent", opts.sortProjects === "recent", () => setOpt({ sortProjects: "recent" })],
                        ["Name", opts.sortProjects === "name", () => setOpt({ sortProjects: "name" })],
                      ])}
                      <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1.5 mx-1" />
                      {/* Show: the three kinds of chats, each on or off (All puts the three back; the last one on
                          stays on). Not in Classgrid Code, whose list stays as it was */}
                      {!IN_EDITOR && optionSub("Show", shownKinds.length === 3 ? "All" : shownKinds.length === 1 ? SHOW_NAMES[shownKinds[0]!] : `${shownKinds.length} of 3`, [
                        ["All", shownKinds.length === 3, () => setOpt({ showConversations: true, showMastero: true, showProjects: true })],
                        ...(Object.keys(SHOW_KEYS) as ChatKind[]).map((k): [string, boolean, () => void] => [SHOW_NAMES[k], showsKind(k), () => toggleKind(k)]),
                      ], true)}
                      {optionSub("Filter", "", [
                        ["Unread only", opts.unreadOnly, () => setOpt({ unreadOnly: !opts.unreadOnly })],
                        ["Hide empty projects", opts.hideEmpty, () => setOpt({ hideEmpty: !opts.hideEmpty })],
                        ["Only the open project", opts.openOnly, () => setOpt({ openOnly: !opts.openOnly })],
                      ], true)}
                      {optionSub("Display", "", [
                        ["Show time", opts.showTime, () => setOpt({ showTime: !opts.showTime })],
                        ["Show project logos", opts.showLogos, () => setOpt({ showLogos: !opts.showLogos })],
                        ["Compact", opts.compact, () => setOpt({ compact: !opts.compact })],
                      ], true)}
                      {optionRow("Auto Pin", opts.autoPin, () => setOpt({ autoPin: !opts.autoPin }), "The open project stays at the top", true)}
                      {optionRow("Archived Only", opts.archivedOnly, () => setOpt({ archivedOnly: !opts.archivedOnly }), undefined, true)}
                      <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1.5 mx-1" />
                      {optionRow("Mark All as Read", false, () => { markRead("all"); toast.success("All chats marked as read"); })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {/* Desktop app: open a folder from this computer as a project (like Antigravity); website: new cloud project */}
                  <button
                    type="button"
                    onClick={async () => {
                      if (!(window as any).classgridDesktop?.isDesktop) return setNewProjectOpen(true);
                      const made = await openLocalFolder();
                      if (made) { openStudioProject(made.id); window.dispatchEvent(new Event("studio:projects-changed")); }
                    }}
                    className="p-0.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                    aria-label={(window as any).classgridDesktop?.isDesktop ? "Open folder" : "New project"}
                    title={(window as any).classgridDesktop?.isDesktop ? "Open folder from this computer" : "New project"}
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>
                </div>
  );

  // The list's first header. Conversations: a small heading with an arrow that opens and closes it (kept with the
  // folders' open / closed state, under the key the "No project" folder had), and the row stays when there is no
  // conversation to list (none yet, or the "Show" choice or a filter leaves them out). With Group By: None or
  // Archived Only it is the one list's heading instead
  const conversationsOpen = !closedFolders.includes("none") || !!searchQuery;
  const listHeader = headerOnTop && (
    <div className="cg-side-label group/conv flex items-center justify-between px-2 py-1.5">
      {controlsOnTop && !showsKind("conversations") ? (
        // (Conversations left out by the "Show" choice: no heading for it, only the list's controls stay on top)
        <span />
      ) : controlsOnTop ? (
        <button
          type="button"
          onClick={() => toggleFolder("none")}
          aria-expanded={conversationsOpen}
          className="flex items-center gap-1 text-xs font-medium text-muted-foreground/70 hover:text-muted-foreground transition-colors cursor-pointer"
        >
          {CONVERSATIONS_LABEL}
          <ChevronDown className={cn("w-3 h-3 transition-transform duration-200", !conversationsOpen && "-rotate-90")} />
        </button>
      ) : (
        <span className="text-xs font-medium text-muted-foreground/70">{opts.archivedOnly ? "Archived" : "Chats"}</span>
      )}
      <div className="flex items-center gap-0.5">
        {controlsOnTop && showsKind("conversations") && (
          <button
            type="button"
            onClick={() => newChatIn(null)}
            className="p-0.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted opacity-0 group-hover/conv:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
            title="New chat with no project"
            aria-label="New chat with no project"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
        {listControls}
      </div>
    </div>
  );
  // Conversations' chats, right under that header, no folder row: its groups and its chats, and nothing else. A
  // project's folder is never listed here (folderChats lists a folder's own groups and chats; this is the folder of
  // the chats with no project)
  const conversationsSection = controlsOnTop && (
    <div className="cg-side-section mb-2">
      {conversationsOpen && conversationsFolder && folderChats(conversationsFolder)}
    </div>
  );

  // Mastero projects: under Pinned, before the Projects list
  // (not with Group By: None, which has no folders: the one list already holds these chats, and its header, with
  // the list's controls, is then first)
  const masteroSection = isStudioMode && masteroFolders.length > 0 && !opts.archivedOnly && (IN_EDITOR || opts.groupBy === "project") && (
    // (opens and closes like Pinned: the arrow shows on hover)
    <Accordion defaultValue={["mastero"]} multiple className="w-full">
      <AccordionItem value="mastero" className="cg-side-section border-none mb-2">
        <AccordionTrigger className="cg-side-label px-2 py-1.5 hover:no-underline group/acc-trigger [&_[data-slot=accordion-trigger-icon]]:opacity-0 hover:[&_[data-slot=accordion-trigger-icon]]:opacity-100 flex items-center h-auto min-h-0 border-transparent focus-visible:ring-0 cursor-pointer">
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground/70"><MasteroMark className="size-3.5" /> Mastero projects</span>
        </AccordionTrigger>
        <AccordionContent className="cg-side-rows pb-0 pt-1 px-0">
          {masteroFolders.map(renderFolder)}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );

  // (Projects left out by the "Show" choice: the section is not drawn at all, no "Projects" heading either; owner,
  // 2026-12-03. Group By: None and Archived Only are one list, which this same block draws, so it stays then)
  const projectsShown = !controlsOnTop || showsKind("projects");
  const studioProjects = (
            <div className={cn("cg-side-section", headerOnTop && !controlsOnTop ? "" : "mt-1")}>
              {/* (its own heading only when it is the Projects section under Conversations; Group By: None and Archived
                  Only are one list, whose heading is the list's first header above. Classgrid Code: as before) */}
              {(!headerOnTop || controlsOnTop) && (
              <div className="cg-side-label group/projects flex items-center justify-between px-2 py-1.5">
                <span className="text-xs font-medium text-muted-foreground/70">{opts.archivedOnly ? "Archived" : opts.groupBy === "none" ? "Chats" : "Projects"}</span>
                {!headerOnTop && listControls}
              </div>
              )}
              {loading && !sessions.length ? (
                <div className="px-2 py-1.5 space-y-3">
                  <div className="h-4 w-[80%] rounded-md bg-muted animate-pulse" />
                  <div className="h-4 w-[60%] rounded-md bg-muted animate-pulse" />
                  <div className="h-4 w-[70%] rounded-md bg-muted animate-pulse" />
                </div>
              ) : opts.groupBy === "none" ? (
                <SidebarMenu>
                  {!studioChats.length && <div className="px-2 py-1.5 text-xs text-muted-foreground">{opts.archivedOnly ? "No archived chats" : "No chats yet"}</div>}
                  {(showAllStudio || searchQuery ? studioChats : studioChats.slice(0, PREVIOUS_PAGE)).map(renderSessionItem)}
                  {!showAllStudio && !searchQuery && studioChats.length > PREVIOUS_PAGE && (
                    <button type="button" onClick={() => setShowAllStudio(true)} className="w-full px-2 py-1.5 text-left text-xs font-medium text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition-colors cursor-pointer">
                      Show {studioChats.length - PREVIOUS_PAGE} more
                    </button>
                  )}
                </SidebarMenu>
              ) : !studioFolderSections.length ? (
                // (Conversations and Mastero projects have their own sections above: this list is only the projects)
                !IN_EDITOR && (opts.archivedOnly || projects !== null) && <div className="px-2 py-1.5 text-xs text-muted-foreground">{opts.archivedOnly ? "No archived chats" : "No projects yet"}</div>
              ) : studioFolderSections.map((s, i) => (
                <div key={s.key} className={i ? "mt-1 pt-1 border-t border-black/10 dark:border-white/[0.08]" : ""}>
                  {s.label && (
                    <p className="flex items-center gap-1.5 px-2 pt-1 pb-1 text-[12px] text-muted-foreground">
                      {s.key === "pc" ? <Laptop className="size-3.5" /> : <Cloud className="size-3.5" />} {s.label}
                    </p>
                  )}
                  {s.list.map(renderFolder)}
                </div>
              ))}
            </div>
  );

  // The website's icon strip: the sections, each with the icon and the action its sidebar row has
  const stripPath = location.pathname;
  const onLibraryPage = /\/library(\/|$)/.test(stripPath);
  const onCallsPage = /\/calls(\/|$)/.test(stripPath);
  const pageOpen = (to?: string) => !!to && (stripPath === to || stripPath.startsWith(`${to}/`));
  const onOtherPage = (pages || []).some((p) => pageOpen(p.to));
  const stripSection = onOtherPage ? "page" : onCallsPage ? "calls" : onLibraryPage ? "library" : onProjectPage ? "project" : "home";
  // Home shows the chat list on whatever page is open, and the page stays (the Library stays the Library, Grids stays
  // Grids): on the pages that hide the list (chat-dark.css) it is shown while this is on. Leaving the page for another
  // section puts it back to that section's own way (owner, 2026-12-03).
  const [chatsShownHere, setChatsShownHere] = React.useState(false);
  React.useEffect(() => { setChatsShownHere(false); }, [stripSection]);
  // The strip says what it is showing with marks on <html>, and the page's styles read them there (chat-dark.css):
  // data-cg-strip (the open section), data-cg-strip-chats (Home is showing the chat list on this page) and
  // data-cg-strip-filled (the open section has put its own actions into the strip).
  // From 2026-12-03 to 2026-12-04 the styles asked the browser instead, with "html:has(#cg-icon-strip ...)". With
  // that question standing on <html>, the browser worked out the styles of the whole page again every time any
  // element anywhere was added or taken away: measured in the app, one word added to the chat cost about 60 ms
  // where it costs 1 ms without those rules. Every message, every line of a PDF, every step of the chat list or
  // the right pane moving paid that, on the website and in the desktop app (owner: "it works but everything lags").
  // The marks are written before anything on the page is measured (an insertion effect runs before every layout
  // effect), and they are changed in place, never taken off and put back: the chat list's place and the room kept
  // for it slide when their styles change, and a mark arriving a moment late made the list slide 52px sideways each
  // time the page opened.
  const stripOn = ICON_STRIP && isStudioMode;
  const chatListShown = state === "expanded" && (stripSection === "home" || stripSection === "project" || chatsShownHere);
  // The strip itself can be dragged away, beside the chat (owner, 2026-12-22: "add drag so I can hide that black
  // strip ... the old one remains as it is, it hides the conversations ... now add a second that hides the black
  // strip"): with the chat list already hidden, the same edge dragged to the left once more hides the strip, and the
  // chat takes the whole width. Dragged to the right from the window's left edge it is back. Showing the chat list
  // (its button in the top bar) brings the strip back with it: the list is never shown without the strip, which
  // holds the account's picture and the bell. Kept on this computer. <html> carries data-cg-strip-off meanwhile
  // (chat-dark.css, section 18).
  // (a refresh keeps it: the page left with the strip away starts with the chat list closed, lib/stripHidden.ts)
  const [stripHidden, setStripHidden] = React.useState(stripHiddenSaved);
  React.useEffect(() => { if (chatListShown) setStripHidden(false); }, [chatListShown]);
  React.useEffect(() => { saveStripHidden(stripHidden); }, [stripHidden]);
  const stripAway = stripOn && stripHidden && !chatListShown && stripSection === "home";
  React.useInsertionEffect(() => {
    const root = document.documentElement;
    if (stripOn) root.setAttribute("data-cg-strip", stripSection); else root.removeAttribute("data-cg-strip");
    root.toggleAttribute("data-cg-strip-chats", stripOn && chatsShownHere);
    root.toggleAttribute("data-cg-strip-off", stripAway);
  }, [stripOn, stripSection, chatsShownHere, stripAway]);
  // (the sidebar leaves the page: the marks go with it)
  React.useInsertionEffect(() => () => {
    const root = document.documentElement;
    root.removeAttribute("data-cg-strip");
    root.removeAttribute("data-cg-strip-chats");
    root.removeAttribute("data-cg-strip-off");
  }, []);
  React.useLayoutEffect(() => {
    if (!stripOn) return;
    const slot = document.getElementById("cg-strip-slot");
    if (!slot) return;
    const root = document.documentElement;
    const tell = () => root.toggleAttribute("data-cg-strip-filled", slot.childElementCount > 0);
    tell();
    const watch = new MutationObserver(tell);
    watch.observe(slot, { childList: true });
    return () => { watch.disconnect(); root.removeAttribute("data-cg-strip-filled"); };
  }, [stripOn]);
  const stripButton =(key: string, label: string, active: boolean, onClick: () => void, icon: React.ReactNode) => (
    <button
      key={key}
      type="button"
      title={label}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cn(
        "flex size-9 items-center justify-center rounded-[10px] transition-colors cursor-pointer",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
      )}
    >
      {icon}
    </button>
  );
  // The edge between the chat list and the page: dragged to the left it closes the list, as the sidebar's button
  // does; with the list closed (or not shown on this page), dragged to the right from the strip's edge it shows it.
  // Here, with the strip, so it works on every page: the chat, the Library, Grids, Requests... (owner, 2026-12-03)
  // Beside the chat the same edge has a second step (2026-12-22): with the list closed, dragged to the left it takes
  // the strip away too; then it lies on the window's left edge and, dragged to the right, brings the strip back.
  const [edgeHeld, setEdgeHeld] = React.useState(false);
  const startEdgeDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const wasShown = chatListShown;
    const wasAway = stripAway;
    const stripCanGo = stripSection === "home";
    let done = false;
    setEdgeHeld(true);
    const move = (ev: PointerEvent) => {
      if (done) return;
      const moved = ev.clientX - startX;
      if (wasShown && moved < -40) { done = true; setSidebarOpen(false); }
      // (the strip is 52px wide: the edge has that much room to go left)
      else if (!wasShown && !wasAway && stripCanGo && moved < -24) { done = true; setStripHidden(true); }
      else if (wasAway && moved > 40) { done = true; setStripHidden(false); }
      else if (!wasShown && !wasAway && moved > 40) {
        done = true;
        setSidebarOpen(true);
        if (stripSection !== "home" && stripSection !== "project") setChatsShownHere(true);
      }
    };
    const up = () => {
      setEdgeHeld(false);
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
  const iconStrip = ICON_STRIP && isStudioMode && typeof document !== "undefined" && createPortal(
    <>
    <div
      onPointerDown={startEdgeDrag}
      title={chatListShown ? "Drag left to hide the chat list" : stripAway ? "Drag right to show the menu" : "Drag right to show the chat list"}
      className="cg-strip-edge group fixed inset-y-0 z-30 hidden w-2 cursor-col-resize touch-none md:block"
      style={{ left: chatListShown ? "calc(52px + 18rem - 4px)" : stripAway ? "0px" : "48px" }}
    >
      <div className={cn("mx-auto h-full transition-all duration-200", edgeHeld ? "w-[2px] bg-foreground/40" : "w-px bg-transparent group-hover:w-[2px] group-hover:bg-foreground/25")} />
    </div>
    {edgeHeld && <div className="fixed inset-0 z-[200] cursor-col-resize select-none" />}
    <nav id="cg-icon-strip" aria-label="Sections" data-section={stripSection} data-chats={chatsShownHere ? "1" : undefined} className="fixed inset-y-0 left-0 z-20 hidden w-[52px] flex-col items-center gap-4 py-2 md:flex">
      {stripButton("home", "Home", !onProjectPage && !onLibraryPage && !onCallsPage && !onOtherPage, () => { /* (Home shows the chat list where you are: a closed or hidden sidebar opens, the page does not change) */ setSidebarOpen(true); if (stripSection !== "home") setChatsShownHere(true); }, <House className="size-[18px]" strokeWidth={2} />)}
      {showLibrary && stripButton("library", "Library", onLibraryPage, () => navigate(`${toolsBase}/library`), <Library className="size-[18px]" strokeWidth={1.75} />)}
      {/* (Calls and Project step aside, like the other pages, while the open section fills the strip with its own
          actions: in the Library the strip is Home, Library and the Library's own views) */}
      <div className="cg-strip-pages contents">
        {showCalls && stripButton("calls", "Calls", onCallsPage, () => navigate(`${toolsBase}/calls`), <Phone className="size-[18px]" strokeWidth={1.75} />)}
        {showProject && stripButton("project", "Project", onProjectPage, goToProjectMode, <CodeXml className="size-[18px]" strokeWidth={1.75} />)}
      </div>
      {/* The open section's own actions (the Library puts its Gallery, Albums, Favorites... here: LibraryRail.tsx).
          While a section fills this, the other pages below make room for it (chat-dark.css) */}
      <div id="cg-strip-slot" className="contents" />
      <div className="cg-strip-pages contents">
        {!!pages?.length && <div className="my-1 h-px w-6 shrink-0 bg-black/10 dark:bg-white/15" />}
        {pages?.map((page) => stripButton(page.label, page.label, pageOpen(page.to), () => page.to && navigate(page.to), page.icon ? <page.icon size={18} /> : null))}
      </div>
      {/* The foot of the strip: the bell and the account's picture (SidebarFooterUser.tsx puts them here on the
          website; the picture opens the same account menu as the sidebar's row did) */}
      <div className="flex-1" />
      <div id="cg-strip-foot" className="flex flex-col items-center gap-3 pb-1" />
    </nav>
    </>,
    document.body,
  );

  return (
    <>
      {iconStrip}
      {/* Both layouts stay mounted and are only shown/hidden, so opening the sidebar never rebuilds the chat list */}
      <div className={isCollapsed ? "contents" : "hidden"}>
      <SidebarGroup className="pt-1">
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton 
                tooltip="New Chat" 
                onClick={handleNewChat}
                isActive={!activeSessionId && !onProjectPage}
                render={
                  <div className="flex items-center gap-3 w-full cursor-pointer">
                    <SquarePen size={20} />
                    <span className="truncate font-medium">New Chat</span>
                  </div>
                }
              />
            </SidebarMenuItem>

            {showSchedule && (
              <SidebarMenuItem>
                <SidebarMenuButton 
                  tooltip="Schedule"
                  onClick={() => navigate(`${toolsBase}/schedule`)}
                  render={
                    <div className="flex items-center gap-3 w-full cursor-pointer">
                      <Calendar size={20} />
                      <span className="truncate font-medium">Schedule</span>
                    </div>
                  }
                />
              </SidebarMenuItem>
            )}

            {showLibrary && (
            <SidebarMenuItem className={IN_STRIP}>
              <SidebarMenuButton
                tooltip="Library"
                onClick={() => navigate(`${toolsBase}/library`)}
                render={
                  <div className="flex items-center gap-3 w-full cursor-pointer">
                    <Library size={20} />
                    <span className="truncate font-medium">Library</span>
                  </div>
                }
              />
            </SidebarMenuItem>
            )}

            {showCalls && (
            <SidebarMenuItem className={IN_STRIP}>
              <SidebarMenuButton
                tooltip="Calls"
                onClick={() => navigate(`${toolsBase}/calls`)}
                render={
                  <div className="flex items-center gap-3 w-full cursor-pointer">
                    <Phone size={20} />
                    <span className="truncate font-medium">Calls</span>
                  </div>
                }
              />
            </SidebarMenuItem>
            )}

            {showProject && (
            <SidebarMenuItem className={IN_STRIP}>
              <SidebarMenuButton
                tooltip="Project"
                onClick={goToProjectMode}
                isActive={onProjectPage}
                render={
                  <div className="flex items-center gap-3 w-full cursor-pointer">
                    <CodeXml size={20} />
                    <span className="truncate font-medium">Project</span>
                  </div>
                }
              />
            </SidebarMenuItem>
            )}

            {pages?.map((page) => (
              <SidebarMenuItem key={page.label} className={IN_STRIP}>
                <SidebarMenuButton
                  tooltip={page.label}
                  onClick={() => page.to && navigate(page.to)}
                  render={
                    <div className="flex items-center gap-3 w-full cursor-pointer">
                      {page.icon && <page.icon size={20} />}
                      <span className="truncate font-medium">{page.label}</span>
                    </div>
                  }
                />
              </SidebarMenuItem>
            ))}

            <SidebarMenuItem>
              <SidebarMenuButton 
                tooltip="Search"
                onClick={(e) => {
                  e.preventDefault();
                  window.dispatchEvent(new Event("agent:open-search-palette"));
                }}
                render={
                  <div className="flex items-center gap-3 w-full cursor-pointer">
                    <Search size={20} />
                    <span className="truncate">Search</span>
                  </div>
                }
              />
            </SidebarMenuItem>

            <SidebarMenuItem>
              <Popover open={pinnedOpen} onOpenChange={setPinnedOpen}>
                <PopoverTrigger asChild>
                  <div className="w-full">
                    <SidebarMenuButton 
                      tooltip="Pinned Chats"
                      render={
                        <div className="flex items-center gap-3 w-full cursor-pointer">
                          <Pin size={20} />
                          <span className="truncate">Pinned Chats</span>
                        </div>
                      }
                    />
                  </div>
                </PopoverTrigger>
                <PopoverContent side="right" align="start" sideOffset={10} className="w-[280px] p-2 bg-white dark:bg-[#202123] border border-slate-200 dark:border-white/10 rounded-2xl shadow-xl">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 px-2">Pinned</div>
                  <SidebarMenu>
                    {pinnedSessions.length === 0 && <div className="px-2 text-sm text-slate-400">No pinned chats</div>}
                    {pinnedSessions.map(renderSessionItem)}
                  </SidebarMenu>
                </PopoverContent>
              </Popover>
            </SidebarMenuItem>

            <SidebarMenuItem>
              <Popover open={recentOpen} onOpenChange={setRecentOpen}>
                <PopoverTrigger asChild>
                  <div className="w-full">
                    <SidebarMenuButton 
                      tooltip={isStudioMode ? "Projects" : "Recent Chats"}
                      render={
                        <div className="flex items-center gap-3 w-full cursor-pointer">
                          <ChatBubbleIcon className="w-[20px] h-[20px]" />
                          <span className="truncate">{isStudioMode ? "Projects" : "Recent Chats"}</span>
                        </div>
                      }
                    />
                  </div>
                </PopoverTrigger>
                <PopoverContent side="right" align="start" sideOffset={10} className={cn("p-2 bg-white dark:bg-[#202123] border border-slate-200 dark:border-white/10 rounded-2xl shadow-xl max-h-[70vh] overflow-y-auto", isStudioMode ? "w-[300px]" : "w-[280px]")}>
                  {isStudioMode ? <>{listHeader}{conversationsSection}{masteroSection}{projectsShown && studioProjects}</> : (<>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 px-2">Today</div>
                  <SidebarMenu className="mb-4">
                    {loading && (
                      <>
                        <div className="px-2 py-1.5 space-y-3">
                          <div className="h-4 w-[85%] rounded-md bg-muted animate-pulse" />
                          <div className="h-4 w-[65%] rounded-md bg-muted animate-pulse" />
                          <div className="h-4 w-[75%] rounded-md bg-muted animate-pulse" />
                        </div>
                      </>
                    )}
                    {!loading && todaySessions.length === 0 && <div className="px-2 text-sm text-slate-400">No chats today</div>}
                    {todaySessions.map(renderSessionItem)}
                  </SidebarMenu>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 px-2 mt-4">Previous</div>
                  <SidebarMenu>
                    {!loading && previousSessions.length === 0 && <div className="px-2 text-sm text-slate-400">No previous chats</div>}
                    {visiblePreviousSessions.map(renderSessionItem)}
                  </SidebarMenu>
                  </>)}
                </PopoverContent>
              </Popover>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
      </div>
      <div className={isCollapsed ? "hidden" : "contents"}>
      <SidebarGroup className="pt-1">
        <div className="cg-side-top px-2 pb-3 mb-3 border-b border-border/50">{/* (cg-side-top, cg-side-label, cg-side-section, cg-side-rows: the names styles/chat-dark.css section 14 gives the reference's sizes to) */}
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton 
                onClick={handleNewChat}
                isActive={!activeSessionId && !onProjectPage}
                render={
                  <div className="flex items-center gap-3 w-full cursor-pointer">
                    <SquarePen size={20} />
                    <span className="font-medium text-sm">New Chat</span>
                  </div>
                }
              />
            </SidebarMenuItem>

            {showSchedule && (
              <SidebarMenuItem>
                <SidebarMenuButton 
                  onClick={() => navigate(`${toolsBase}/schedule`)}
                  render={
                    <div className="flex items-center gap-3 w-full cursor-pointer">
                      <Calendar size={20} />
                      <span className="font-medium text-sm">Schedule</span>
                    </div>
                  }
                />
              </SidebarMenuItem>
            )}

            {showLibrary && (
            <SidebarMenuItem className={IN_STRIP}>
              <SidebarMenuButton
                onClick={() => navigate(`${toolsBase}/library`)}
                render={
                  <div className="flex items-center gap-3 w-full cursor-pointer">
                    <Library size={20} />
                    <span className="font-medium text-sm">Library</span>
                  </div>
                }
              />
            </SidebarMenuItem>
            )}

            {showCalls && (
            <SidebarMenuItem className={IN_STRIP}>
              <SidebarMenuButton
                onClick={() => navigate(`${toolsBase}/calls`)}
                render={
                  <div className="flex items-center gap-3 w-full cursor-pointer">
                    <Phone size={20} />
                    <span className="font-medium text-sm">Calls</span>
                  </div>
                }
              />
            </SidebarMenuItem>
            )}

            {showProject && (
            <SidebarMenuItem className={IN_STRIP}>
              <SidebarMenuButton
                onClick={goToProjectMode}
                isActive={onProjectPage}
                render={
                  <div className="flex items-center gap-3 w-full cursor-pointer">
                    <CodeXml size={20} />
                    <span className="font-medium text-sm">Project</span>
                  </div>
                }
              />
            </SidebarMenuItem>
            )}

            {pages?.map((page) => (
              <SidebarMenuItem key={page.label} className={IN_STRIP}>
                <SidebarMenuButton
                  onClick={() => page.to && navigate(page.to)}
                  render={
                    <div className="flex items-center gap-3 w-full cursor-pointer">
                      {page.icon && <page.icon size={20} />}
                      <span className="font-medium text-sm flex-1 min-w-0 truncate">{page.label}</span>
                      {page.badge && (
                        <span className="bg-secondary text-secondary-foreground text-[10px] font-bold px-1.5 py-0.5 rounded">{page.badge}</span>
                      )}
                    </div>
                  }
                />
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </div>

        <SidebarGroupContent>
          {offlineList && <div className="px-2 pb-2 text-xs text-muted-foreground">{OFFLINE_CHAT_NOTE}</div>}
          {inCodeMode && !isStudioMode && (
            <div className="mb-3">
              <div className="cg-side-label group/groups flex items-center justify-between px-2 py-1.5">
                <span className="text-xs font-medium text-muted-foreground/70">Groups</span>
                <button
                  type="button"
                  onClick={() => setGroupDialog({ project: openProject })}
                  className="p-0.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted opacity-0 group-hover/groups:opacity-100 transition-opacity cursor-pointer"
                  aria-label="New group"
                  title="New group"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {sortedGroups.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setGroupDialog({ project: openProject })}
                  className="w-full flex items-center gap-2.5 h-8 px-2 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4" strokeWidth={2} />
                  New group
                </button>
              ) : (
                sortedGroups.map(renderGroup)
              )}
            </div>
          )}
          <Accordion defaultValue={["pinned", "today", "previous"]} multiple className="w-full">
            {pinnedSessions.length > 0 && (
              <AccordionItem value="pinned" className="cg-side-section border-none mb-2">
                <AccordionTrigger className="cg-side-label px-2 py-1.5 hover:no-underline group/acc-trigger [&_[data-slot=accordion-trigger-icon]]:opacity-0 hover:[&_[data-slot=accordion-trigger-icon]]:opacity-100 flex items-center h-auto min-h-0 border-transparent focus-visible:ring-0 cursor-pointer">
                  <span className="text-xs font-medium text-muted-foreground/70">Pinned</span>
                </AccordionTrigger>
                <AccordionContent className="cg-side-rows pb-0 pt-1 px-0">
                  <SidebarMenu>
                    {pinnedSessions.map(renderSessionItem)}
                  </SidebarMenu>
                </AccordionContent>
              </AccordionItem>
            )}

            {!isStudioMode && (loading || todaySessions.length > 0 || filtering) && (
            <AccordionItem value="today" className="cg-side-section border-none mb-2">
              <AccordionTrigger className="cg-side-label px-2 py-1.5 hover:no-underline group/acc-trigger [&_[data-slot=accordion-trigger-icon]]:opacity-0 hover:[&_[data-slot=accordion-trigger-icon]]:opacity-100 flex items-center h-auto min-h-0 border-transparent focus-visible:ring-0 cursor-pointer justify-between w-full">
                <span className="text-xs font-medium text-muted-foreground/70 truncate mr-2">
                  {dateFilter && (dateFilter.from || dateFilter.to) ? 
                    (dateFilter.to && dateFilter.from && dateFilter.to.getTime() !== dateFilter.from.getTime() 
                      ? `${format(dateFilter.from, 'MMM d')} - ${format(dateFilter.to, 'MMM d')}` 
                      : format(dateFilter.from || dateFilter.to!, 'MMM d')) 
                    : "Today"}
                </span>
                <div onClick={(e) => e.stopPropagation()} className={`pointer-events-auto shrink-0 flex items-center gap-1 justify-end transition-opacity ${filtering ? "" : "opacity-0 group-hover/acc-trigger:opacity-100 focus-within:opacity-100"}`}>
                  {dateFilter && (dateFilter.from || dateFilter.to) && (
                    <button 
                      onClick={() => setDateFilter(undefined)}
                      className="p-1 rounded-md hover:bg-muted text-muted-foreground"
                    >
                      <X size={14} />
                    </button>
                  )}
                  <NikhilDateCalendar 
                     value={dateFilter} 
                     onChange={setDateFilter}
                     iconOnly={true}
                     className="h-6 w-7 p-1.5 flex items-center justify-center border-none shadow-none bg-transparent hover:bg-muted text-[11px]"
                     placeholder=""
                  />
                </div>
              </AccordionTrigger>
              <AccordionContent className="cg-side-rows pb-0 pt-1 px-0">
                <SidebarMenu>
                  {loading && (
                    <div className="px-2 py-1.5 space-y-3">
                      <div className="h-4 w-[80%] rounded-md bg-muted animate-pulse" />
                      <div className="h-4 w-[60%] rounded-md bg-muted animate-pulse" />
                      <div className="h-4 w-[70%] rounded-md bg-muted animate-pulse" />
                    </div>
                  )}
                  {!loading && todaySessions.length === 0 && <div className="px-2 text-xs text-muted-foreground py-2">{dateFilter && (dateFilter.from || dateFilter.to) ? "No chats in this period" : "No chats today"}</div>}
                  {todaySessions.map(renderSessionItem)}
                </SidebarMenu>
              </AccordionContent>
            </AccordionItem>
            )}

            {!isStudioMode && (previousSessions.length > 0 || filtering) && (
            <AccordionItem value="previous" className="border-none">
              <AccordionTrigger className="cg-side-label px-2 py-1.5 hover:no-underline group/acc-trigger [&_[data-slot=accordion-trigger-icon]]:opacity-0 hover:[&_[data-slot=accordion-trigger-icon]]:opacity-100 flex items-center h-auto min-h-0 border-transparent focus-visible:ring-0 cursor-pointer justify-between w-full">
                <span className="text-xs font-medium text-muted-foreground/70 truncate mr-2">Previous</span>
                <div onClick={(e) => e.stopPropagation()} className={`pointer-events-auto shrink-0 flex items-center gap-1 justify-end transition-opacity ${filtering ? "" : "opacity-0 group-hover/acc-trigger:opacity-100 focus-within:opacity-100"}`}>
                  {dateFilter && (dateFilter.from || dateFilter.to) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setDateFilter(undefined);
                      }}
                      className="h-5 w-5 rounded-full flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <NikhilDateCalendar 
                     value={dateFilter} 
                     onChange={setDateFilter}
                     iconOnly={true}
                     className="h-6 w-7 p-1.5 flex items-center justify-center border-none shadow-none bg-transparent hover:bg-muted text-[11px]"
                     placeholder=""
                  />
                </div>
              </AccordionTrigger>
              <AccordionContent className="cg-side-rows pb-0 pt-1 px-0">
                <SidebarMenu>
                  {!loading && previousSessions.length === 0 && <div className="px-2 text-xs text-muted-foreground py-2">{dateFilter && (dateFilter.from || dateFilter.to) ? "No chats in this period" : "No previous chats"}</div>}
                  {visiblePreviousSessions.map(renderSessionItem)}
                  {hiddenPreviousCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllPrevious(true)}
                      className="w-full px-2 py-1.5 text-left text-xs font-medium text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition-colors cursor-pointer"
                    >
                      Show {hiddenPreviousCount} more
                    </button>
                  )}
                </SidebarMenu>
              </AccordionContent>
            </AccordionItem>
            )}
          </Accordion>
          {/* Studio: Pinned (above), then the list's header with its controls, Conversations, Mastero projects and
              Projects (owner, 2026-12-03) */}
          {listHeader}
          {conversationsSection}
          {isStudioMode && masteroSection}
          {isStudioMode && projectsShown && studioProjects}
          {/* Desktop app: chats the other accounts on this computer had; opening one lets this account go on with it */}
          {otherChats.some((a) => a.chats.some((c) => c.title.toLowerCase().includes(searchQuery.toLowerCase()))) && (
            <div className="mt-3">
              <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground/70">From your other accounts on this computer</div>
              {otherChats.map((a) => {
                const chats = a.chats.filter((c) => c.title.toLowerCase().includes(searchQuery.toLowerCase()));
                if (!chats.length) return null;
                const full = fullOther.includes(a.userId) || !!searchQuery;
                const shown = full ? chats : chats.slice(0, 5);
                return (
                  <div key={a.userId} className="mb-1">
                    <div className="px-2 pt-1 pb-0.5 text-xs text-muted-foreground break-all">{a.email || "Another account"}</div>
                    <SidebarMenu>
                      {shown.map((c) => (
                        <SidebarMenuItem key={c.id}>
                          <SidebarMenuButton
                            isActive={activeOther === `${a.userId}/${c.id}`}
                            onClick={() => openOtherChat(a, c)}
                            className="h-auto cursor-pointer flex-1 min-w-0 py-1.5"
                            render={
                              <div className="flex items-center gap-2.5 w-full min-w-0">
                                <span className="truncate block min-w-0 flex-1">{c.title}</span>
                              </div>
                            }
                          />
                        </SidebarMenuItem>
                      ))}
                      {!full && chats.length > shown.length && (
                        <button
                          type="button"
                          onClick={() => setFullOther((prev) => [...prev, a.userId])}
                          className="w-full px-2 py-1.5 text-left text-xs font-medium text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition-colors cursor-pointer"
                        >
                          Show {chats.length - shown.length} more
                        </button>
                      )}
                    </SidebarMenu>
                  </div>
                );
              })}
            </div>
          )}
        </SidebarGroupContent>
      </SidebarGroup>
      </div>

      {/* Share Modal - Exact ChatGPT Replica (Light & Dark Mode Support) */}
      {shareModalOpen && shareSessionId && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/20 dark:bg-black/60 backdrop-blur-sm" onClick={() => { setShareModalOpen(false); setPublicShareUrl(null); setLinkCopied(false); }}>
          <div className="bg-white dark:bg-[#212121] text-slate-900 dark:text-[#ececf1] rounded-3xl w-[760px] max-w-[95vw] shadow-2xl overflow-hidden font-sans border-0 dark:border dark:border-white/10" onClick={(e) => e.stopPropagation()}>

            {/* Header */}
            <div className="flex items-center justify-between px-8 pt-8 pb-5 border-b border-gray-100 dark:border-white/10">
              <h3 className="text-[26px] font-bold truncate pr-4 text-slate-900 dark:text-white tracking-tight">
                {sessions.find(s => s.id === shareSessionId)?.title || "Share Chat"}
              </h3>
              <button
                onClick={() => { setShareModalOpen(false); setPublicShareUrl(null); setLinkCopied(false); }}
                className="text-slate-500 hover:text-slate-800 dark:text-white/70 dark:hover:text-white rounded-lg p-2 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" strokeWidth={2} />
              </button>
            </div>

            {/* Preview Card */}
            <div className="px-8 pt-6 pb-2">
              <div className="bg-white dark:bg-[#2f2f2f] rounded-2xl p-6 shadow-[0_0_0_1px_rgba(0,0,0,0.08)] dark:shadow-none dark:border dark:border-white/10 relative overflow-hidden flex flex-col h-[380px]">
                
                {/* Simulated Chat Content - Using Exact Classgrid Chat Styling */}
                <div className="flex flex-col gap-6">
                  {isLoadingPreview ? (
                    <div className="flex items-center justify-center h-full pt-16">
                      <Spinner className="size-8 text-slate-300 dark:text-white/20" />
                    </div>
                  ) : (
                    sharePreviewMessages
                      .filter((msg: any) => {
                        let contentStr = typeof msg.content === 'object' && msg.content !== null ? msg.content.content || JSON.stringify(msg.content) : String(msg.content || '');
                        if (typeof contentStr === 'string' && contentStr.trim().startsWith('{')) {
                           try {
                             const parsed = JSON.parse(contentStr);
                             if (parsed && typeof parsed.content === 'string') contentStr = parsed.content;
                           } catch(e) {}
                        }
                        if (msg.role === 'user') {
                            if (contentStr.trim().startsWith('[SYSTEM:')) return false;
                            return true;
                        }
                        const textOnly = contentStr.replace(/```[\s\S]*?```/g, "").trim();
                        return textOnly.length > 0;
                      })
                      .slice(0, 4)
                      .map((msg: any, idx: number) => {
                      const isUser = msg.role === 'user';
                      let safeContent = typeof msg.content === 'object' && msg.content !== null ? msg.content.content || JSON.stringify(msg.content) : String(msg.content || '');
                      if (typeof safeContent === 'string' && safeContent.trim().startsWith('{')) {
                           try {
                             const parsed = JSON.parse(safeContent);
                             if (parsed && typeof parsed.content === 'string') safeContent = parsed.content;
                           } catch(e) {}
                      }
                      return (
                        <div key={idx} className={isUser ? "bg-[#f1f1ef] dark:bg-[#2C2C2C] px-[14px] py-[6px] rounded-[16px] max-w-[85%] self-end" : "text-[15px] leading-[1.6] text-[#2C2C2B] dark:text-[#F0EFED] w-full"}>
                          {isUser ? (
                            <p className="text-[16px] leading-[24px] text-[#37352f] dark:text-[#F0EFED] break-words whitespace-pre-wrap">{safeContent}</p>
                          ) : (
                            <div className="whitespace-pre-wrap text-[14px]">{
                              safeContent
                                .replace(/```[\s\S]*?```/g, "")
                                .trim()
                            }</div>
                          )}
                        </div>
                      )
                    })
                  )}
                </div>
                
                {/* The Fade Out Gradient (Adapts to Light/Dark) */}
                <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-white via-white/90 dark:from-[#2f2f2f] dark:via-[#2f2f2f]/90 to-transparent flex items-end justify-end p-5">
                  {/* Classgrid Watermark */}
                  <span className="font-bold text-slate-900 dark:text-white text-xl tracking-tight select-none">CLASSGRID</span>
                </div>
              </div>
            </div>

            {/* Actions Grid (4 HUGE BUTTONS) */}
            <div className="px-8 pb-10 pt-6 flex items-center justify-center gap-7">
              
              {/* Copy Link */}
              <button
                className="flex flex-col items-center gap-3 group cursor-pointer"
                onClick={async () => {
                  if (publicShareUrl) {
                    await navigator.clipboard.writeText(publicShareUrl);
                    setLinkCopied(true);
                    toast.success("Link copied!");
                    setTimeout(() => setLinkCopied(false), 2000);
                  } else {
                    handleCreatePublicLink(shareSessionId);
                  }
                }}
                disabled={isCreatingLink}
              >
                <div className="w-[56px] h-[56px] rounded-full bg-primary text-primary-foreground flex items-center justify-center transition-transform hover:scale-105 shadow-sm">
                  {isCreatingLink ? <Spinner className="size-6" /> : linkCopied ? <Check className="w-6 h-6" /> : <Link2 className="w-6 h-6" />}
                </div>
                <span className="text-[12px] text-slate-400 dark:text-white/60 font-medium">Copy link</span>
              </button>

              {/* WhatsApp */}
              <button
                className="flex flex-col items-center gap-3 group cursor-pointer"
                onClick={() => handleSharePlatform('whatsapp')}
                disabled={isCreatingLink}
              >
                <div className={`w-[56px] h-[56px] rounded-full flex items-center justify-center transition-transform shadow-sm bg-primary text-primary-foreground hover:scale-105`}>
                  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                  </svg>
                </div>
                <span className="text-[12px] text-slate-400 dark:text-white/60 font-medium">WhatsApp</span>
              </button>

              {/* LinkedIn */}
              <button
                className="flex flex-col items-center gap-3 group cursor-pointer"
                onClick={() => handleSharePlatform('linkedin')}
                disabled={isCreatingLink}
              >
                <div className={`w-[56px] h-[56px] rounded-full flex items-center justify-center transition-transform shadow-sm bg-primary text-primary-foreground hover:scale-105`}>
                  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                  </svg>
                </div>
                <span className="text-[12px] text-slate-400 dark:text-white/60 font-medium">LinkedIn</span>
              </button>

              {/* Email */}
              <button
                className="flex flex-col items-center gap-3 group cursor-pointer"
                onClick={() => handleShareEmail(shareSessionId)}
                disabled={isSharingEmail || sharedEmailSuccess}
              >
                <div className={`w-[56px] h-[56px] rounded-full flex items-center justify-center transition-transform shadow-sm ${sharedEmailSuccess ? 'bg-green-600 text-white hover:scale-105' : 'bg-primary text-primary-foreground hover:scale-105'}`}>
                  {sharedEmailSuccess ? <Check className="w-6 h-6" /> : isSharingEmail ? <Spinner className="size-6" /> : <Mail className="w-6 h-6" />}
                </div>
                <span className="text-[12px] text-slate-400 dark:text-white/60 font-medium">Email</span>
              </button>

            </div>
          </div>
        </div>,
        document.body
      )}
      <Dialog open={newProjectFor !== null} onOpenChange={(open) => { if (!open) setNewProjectFor(null); }}>
        <DialogContent className="sm:max-w-[440px]" overlayClassName="supports-backdrop-filter:backdrop-blur-none !backdrop-blur-none !bg-black/40">
          <DialogHeader>
            <DialogTitle>Create project</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <label className="text-[13px] font-medium text-muted-foreground" htmlFor="move-new-project-name">Project name</label>
            <div className="relative">
              <Folder className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                id="move-new-project-name"
                autoFocus
                className="pl-9"
                placeholder="My project"
                maxLength={80}
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") createProjectAndMove(); }}
              />
            </div>
            <p className="text-[12.5px] text-muted-foreground">The chat moves into this project and continues in Project.</p>
          </div>
          <DialogFooter>
            <Button variant="secondary" disabled={!newProjectName.trim() || isMovingChat} onClick={createProjectAndMove}>
              {isMovingChat && <Spinner className="size-4 mr-2" />}
              Create project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <DangerConfirmDialog
        open={deleteSessionId !== null}
        onOpenChange={(open) => { if (!open) setDeleteSessionId(null); }}
        title={deleteIsShared ? "Leave chat" : "Delete chat"}
        description={deleteIsShared ? "This removes the shared chat from your list. It stays for the other people in it." : "This will permanently delete this chat and all its messages. This action cannot be undone."}
        warningMessage={deleteIsShared ? "You will leave this shared chat." : "This chat will be permanently deleted."}
        actionLabel={deleteIsShared ? "Leave chat" : "Delete chat"}
        onConfirm={() => { if (deleteSessionId) handleDeleteSession(deleteSessionId); }}
      />
      {isStudioMode && <NewProjectDialog open={newProjectOpen} onOpenChange={setNewProjectOpen} onCreated={(p) => openStudioProject(p.id)} />}
      <GroupDialog
        open={groupDialog !== null}
        project={groupDialog?.project || null}
        group={groupDialog?.group}
        sessionId={groupDialog?.sessionId}
        onClose={() => setGroupDialog(null)}
      />
      <DangerConfirmDialog
        open={deleteGroup !== null}
        onOpenChange={(open) => { if (!open && !isDeletingGroup) setDeleteGroup(null); }}
        title="Delete group"
        description={deleteGroup ? `"${deleteGroup.name}" will be deleted. Its chats are kept and go back to your chat list.` : ""}
        warningMessage="Only the group is deleted, not its chats."
        actionLabel="Delete group"
        isLoading={isDeletingGroup}
        onConfirm={async () => {
          if (!deleteGroup) return;
          setDeleteGroup(null); // the group goes at once (groupsApi); the server deletes it behind
          toast.success("Group deleted");
          setIsDeletingGroup(true);
          try { await groupsApi.remove(deleteGroup.id); }
          catch (e: any) { toast.error(e?.message || "Could not delete the group"); }
          finally { setIsDeletingGroup(false); }
        }}
      />
    </>
  );
}
