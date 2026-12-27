// Studio's chat top bar, next to the sidebar button (website and desktop app), like Antigravity: "project / chat".
// The project opens the Project tab; the chat's name opens a short list of that project's other chats to switch to.
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/marketing_ui/dropdown-menu";
import { useChatId } from "./StudioShotsView";
import { savedProject } from "../utils/projectCopies";
import { CONVERSATIONS_LABEL, loadStudioChats } from "@/lib/conversations";

type Chat = { id: string; title?: string | null; project_id?: string | null; project_name?: string | null; created_at?: string; updated_at?: string };

// The last list, kept while the app runs, so the bar shows at once when moving between chats
let lastChats: Chat[] = [];
const cleanTitle = (t?: string | null) => String(t || "New chat").replace(/\*\*Title:\*\*|Title:/gi, "").replace(/["']/g, "").trim() || "New chat";
const folderName = (name?: string | null) => String(name || "").split(/[\\/]/).filter(Boolean).pop() || name || "";

export function StudioChatCrumb() {
  const chatId = useChatId();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [chats, setChats] = useState<Chat[]>(lastChats);
  const [openProject, setOpenProject] = useState<string | null>(() => { try { return sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open"); } catch { return null; } });
  // The project picked while this chat is open (it comes before what the list last said about the chat)
  const [picked, setPicked] = useState<{ chat: string | null; project: string | null } | null>(null);

  useEffect(() => {
    let off = false;
    // (Studio's chats and every conversation, so an old Agent mode chat has its name here too: lib/conversations.ts)
    const load = () => loadStudioChats<Chat & { created_at: string }>()
      .then((list) => { if (!off) { lastChats = list; setChats(list); } })
      .catch(() => {});
    load();
    // (a new chat, a new title, or a chat moved to a project)
    window.addEventListener("agent:refresh-sessions", load);
    // Another project was picked or made while this chat is open: the bar shows it at once (`picked`), and the list is
    // read again. The bar used to go on saying "Conversations" for a chat the sidebar already listed under its new
    // project, because the list it had read still had the chat with no project (owner, 2026-12-03).
    setPicked(null);
    const onProject = (e: Event) => {
      const projectId = (e as CustomEvent<{ projectId: string | null }>).detail?.projectId ?? null;
      setOpenProject(projectId);
      setPicked({ chat: chatId || null, project: projectId });
      load();
    };
    window.addEventListener("studio:project-changed", onProject);
    return () => { off = true; window.removeEventListener("agent:refresh-sessions", load); window.removeEventListener("studio:project-changed", onProject); };
  }, [chatId]);

  const chat = chats.find((c) => c.id === chatId) || null;
  const projectId = picked && picked.chat === (chatId || null) ? picked.project : chat ? chat.project_id || null : openProject;
  // (the project's name: the chat's own row when it is of this project, else another chat of the project, else the copy kept here)
  const nameFromList = (chat && (chat.project_id || null) === projectId ? chat.project_name : null) || (projectId ? chats.find((c) => c.project_id === projectId && c.project_name)?.project_name : null);
  const projectName = folderName(nameFromList || (projectId ? savedProject(projectId)?.name : null)) || (projectId ? "Project" : CONVERSATIONS_LABEL);
  // The same project's chats, newest first (or the conversations: the chats with no project)
  const siblings = useMemo(() => chats
    .filter((c) => (c.project_id || null) === projectId)
    .sort((a, b) => new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime())
    .slice(0, 30), [chats, projectId]);

  const base = (() => { const parts = pathname.split("/"); const at = parts.indexOf("studio"); return at === -1 ? "/c/studio" : parts.slice(0, at + 1).join("/"); })();
  // A chat that has not started yet has no place in the bar: "Conversations / New chat" said nothing (owner,
  // 2026-12-03: "don't show conversation / new chat till chat is really started"). It shows from the first message.
  if (!chatId) return null;
  const crumb = "min-w-0 truncate rounded-md px-1.5 py-0.5 text-[13.5px] transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer";

  return (
    <div className="studio-chat-crumb flex items-center gap-0.5 min-w-0 max-w-[min(32rem,calc(100%-3rem))]">
      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("studio:open-tab", { detail: { kind: "project" } }))} className={`${crumb} studio-phone-hide shrink-0 max-w-[12rem] text-muted-foreground hover:text-foreground`} title="Open the Project tab">
        {projectName}
      </button>
      <span className="studio-phone-hide shrink-0 text-muted-foreground/60">/</span>
      {(
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={`${crumb} inline-flex items-center gap-1 text-foreground data-[state=open]:bg-black/[0.05] dark:data-[state=open]:bg-white/[0.06]`}>
              <span className="truncate">{cleanTitle(chat?.title)}</span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          {/* (a short list that stays inside the chat column) */}
          <DropdownMenuContent align="start" sideOffset={6} className="w-72 max-w-[calc(100vw-2rem)] max-h-80 overflow-y-auto z-[100] bg-white dark:bg-[#202123] text-slate-700 dark:text-[#ececf1] border border-slate-200 dark:border-white/10 rounded-2xl p-2 shadow-2xl [scrollbar-width:thin]">
            {/* A new chat in this same project, first in the list (owner, 2026-11-12: like the video's top bar) */}
            <DropdownMenuItem onClick={() => { navigate(base); window.dispatchEvent(new Event("agent:new-chat")); }} className="flex items-center gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] rounded-xl transition-colors">
              <Plus className="size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">New chat</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator className="my-1 bg-slate-200 dark:bg-white/10" />
            {siblings.length ? siblings.map((c) => (
              <DropdownMenuItem key={c.id} onClick={() => { if (c.id !== chatId) navigate(`${base}/${c.id}`); }} className="flex items-center gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] rounded-xl transition-colors">
                <span className="min-w-0 flex-1 truncate">{cleanTitle(c.title)}</span>
                {c.id === chatId && <Check className="size-3.5 shrink-0" />}
              </DropdownMenuItem>
            )) : <div className="px-3 py-2 text-[14px] text-slate-500 dark:text-white/60">No other chats yet</div>}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
