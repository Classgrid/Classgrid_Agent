// Agent mode is merged into Studio, on the website and in the desktop app (owner, 2026-12-03): Studio is the one mode,
// and a chat that belongs to no project is a "Conversation".
// The server still keeps two lists: Studio's (?project=all&studio=1: the project chats, Studio's own no-project chats
// and the chats of calls) and Agent mode's (?mode=agent: the chats with no project, the list the phone app asks for,
// and the chats shared with the user).
// Website (chat.classgrid.in): conversations are ONE list shared with the phone app, so Studio shows both lists as
// one: its own, plus every chat of the other list it does not have yet, as a chat with no project. Each chat once, by
// its id (the two lists overlap once the server lists Studio's no-project chats under ?mode=agent too).
// Desktop app, Classgrid Code and the extension: they keep their OWN conversations (owner, 2026-12-03: "desktop never
// goes anywhere"). A chat with no project started there is listed only there, and the website's and the phone's
// conversations never show there. The other list is added there only when the server says it has split that list by
// place (its answer carries by_place: true): the list of a server that does not say so holds the website's and the
// phone's chats, and is not shown.
import { fetchWithRescue } from "@/lib/rescue";
import { byActivity } from "@/lib/chatOrder";

const API = import.meta.env.VITE_API_URL || "https://api.classgrid.in";
const IN_EDITOR = import.meta.env.VITE_EDITOR === "1";
// The website's build (the desktop app's and Classgrid Code's builds both have VITE_DESKTOP)
const ON_WEBSITE = import.meta.env.VITE_DESKTOP !== "1" && !IN_EDITOR;

/** The name of the place for chats with no project (a section, a folder, a filter, the "project / chat" bar) */
export const CONVERSATIONS_LABEL = "Conversations"; // (Classgrid Code's panel too since 2026-12-03)

type ListChat = { id: string; created_at: string; updated_at?: string };

/** The three kinds of chats Studio lists (the sidebar's "Show" choice turns each on or off) */
export type ChatKind = "conversations" | "mastero" | "projects";
/** The one rule for a kind, used wherever a chat, a group or a folder is sorted into one: no project is a
 *  conversation; a project that is a Mastero project is "mastero"; any other project is "projects". The project
 *  decides, never where the chat or its group happens to be listed. */
export function kindOfProject(projectId: string | null | undefined, masteroProjects: ReadonlySet<string>): ChatKind {
  if (!projectId) return "conversations";
  return masteroProjects.has(projectId) ? "mastero" : "projects";
}

// A list, and whether the server split it by place (by_place: true: only the asking app's own chats are in it)
async function readAnswer<T>(query: string): Promise<{ sessions: T[]; byPlace: boolean }> {
  const res = await fetchWithRescue(`${API}/api/ai/sessions${query}`, { credentials: "include" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return { sessions: Array.isArray(data?.sessions) ? data.sessions : [], byPlace: data?.by_place === true };
}
const readList = async <T,>(query: string): Promise<T[]> => (await readAnswer<T>(query)).sessions;

/** The chats with no project from the other list (archived: the archived ones). On the website always; in the desktop
 *  app and Classgrid Code only from a server that split the list by place, else none (see the top of this file).
 *  Empty when it can't be read: Studio's own list still shows. */
export function loadConversations<T extends ListChat>(archived = false): Promise<T[]> {
  return readAnswer<T>(`?mode=agent${archived ? "&archived=1" : ""}`)
    .then((answer) => (ON_WEBSITE || answer.byPlace ? answer.sessions : []))
    .catch(() => []);
}

/** Studio's list with those conversations added: each chat once (Studio's own row wins, it names the project),
 *  newest activity first again */
export function withConversations<T extends ListChat>(studio: T[], conversations: T[]): T[] {
  const have = new Set(studio.map((c) => c.id));
  const added = conversations.filter((c) => c?.id && !have.has(c.id));
  return added.length ? byActivity([...studio, ...added]) : studio;
}

/** Every chat Studio lists: the project chats and all the conversations. Throws when Studio's own list can't be read. */
export async function loadStudioChats<T extends ListChat>(archived = false): Promise<T[]> {
  const [studio, conversations] = await Promise.all([
    readList<T>(`?project=all&studio=1${archived ? "&archived=1" : ""}`),
    loadConversations<T>(archived),
  ]);
  return withConversations(studio, conversations);
}
