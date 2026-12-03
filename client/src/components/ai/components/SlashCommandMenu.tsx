// The "/" commands of the chat box (Project Mode and Studio; the ones marked anyMode in Agent mode too): typed at the
// start of a message, sent as body.command
import { motion, AnimatePresence } from "framer-motion";
import { AppWindow, BookOpen, CalendarClock, CodeXml, Globe, GraduationCap, LayoutGrid, ListChecks, MessageCircleQuestion, Minimize2, Puzzle, Target, Users, Zap, type LucideIcon, ClipboardCheck, ShieldCheck, Sparkles, Telescope, FileText, Play, Download, MonitorSmartphone, PanelsTopLeft, NotebookPen } from "lucide-react";
import { cn } from "../utils";

// desktopOnly: only in the desktop app and Classgrid Code (a chat on this computer); anyMode: also in Agent mode
export type SlashCommand = { id: string; description: string; icon: LucideIcon; studioOnly?: boolean; desktopOnly?: boolean; anyMode?: boolean };
const onComputer = () => typeof window !== "undefined" && !!(window as unknown as { classgridDesktop?: unknown }).classgridDesktop;

export const SLASH_COMMANDS: SlashCommand[] = [
  { id: "classgrid-guide", description: "Answer from the Classgrid AI guide", icon: BookOpen },
  { id: "studio-guide", description: "Answer from the chat and side pane guide", icon: AppWindow },
  { id: "project-guide", description: "Answer from the Project guide", icon: CodeXml },
  // What to make, by its name (owner, 2026-11-21: a model asked for "a /p page" made a picture instead): an artifact
  // is a web page in HTML that opens beside the chat (publish_page), a doc is writing to keep editing (create_doc)
  { id: "artifact", description: "Make an HTML page that opens beside the chat", icon: PanelsTopLeft, anyMode: true },
  { id: "docs", description: "Write a doc you keep editing, share and comment on", icon: NotebookPen, anyMode: true },
  { id: "plan", description: "Plan first, build after you approve", icon: ListChecks },
  { id: "goal", description: "Keep working until it is done", icon: Target },
  { id: "schedule", description: "Make a schedule or reminder", icon: CalendarClock },
  { id: "browser", description: "Use the live browser", icon: Globe, studioOnly: true },
  { id: "generative_ui", description: "Answer with interactive cards", icon: LayoutGrid },
  { id: "grill-me", description: "Ask me questions before starting", icon: MessageCircleQuestion },
  { id: "init", description: "Write the project's rules file for the AI", icon: FileText },
  { id: "run", description: "Start the app and check it really works", icon: Play },
  { id: "import-memory", description: "Bring in memory from another AI", icon: Download },
  { id: "review", description: "Review the code changes and fix the problems", icon: ClipboardCheck },
  { id: "security-review", description: "Look for security holes in the changes", icon: ShieldCheck },
  { id: "simplify", description: "Clean up and simplify the changed code", icon: Sparkles },
  { id: "research", description: "Deep research with helpers and a full report", icon: Telescope },
  { id: "plugin", description: "Open plugins", icon: Puzzle },
  { id: "teamwork", description: "Split the job across helpers", icon: Users },
  { id: "boost", description: "Think harder for this message", icon: Zap },
  { id: "learn", description: "Save this as a skill for future chats", icon: GraduationCap },
  { id: "compact", description: "Shrink the chat memory now", icon: Minimize2 },
  // Remote PC (owner, 2026-11-18): the server turns it on for this chat ("/remote off" turns it off)
  { id: "remote", description: "Follow and answer this chat from your phone", icon: MonitorSmartphone, desktopOnly: true },
];

// codeMode: Project Mode or Studio (every command); otherwise Agent mode (only the anyMode ones)
export const slashCommandsFor = (inStudio: boolean, query: string, codeMode = true) =>
  SLASH_COMMANDS.filter((c) => (codeMode || c.anyMode) && (inStudio || !c.studioOnly) && (!c.desktopOnly || onComputer()) && c.id.includes(query.toLowerCase()));

// The command a message starts with ("/plan fix the header" -> "plan"), or undefined
export function leadingSlashCommand(text: string, inStudio: boolean, codeMode = true): string | undefined {
  const m = /^\/([a-z_-]+)(?=\s|$)/.exec(text.trimStart());
  return m && m[1] !== "plugin" && SLASH_COMMANDS.some((c) => c.id === m[1] && (codeMode || c.anyMode) && (inStudio || !c.studioOnly)) ? m[1] : undefined;
}

// The popover, drawn like the "@" menu (above the chat box, or below it in the empty chat)
export function SlashCommandMenu({ open, items, selectedIndex, onHover, onPick, below }: {
  open: boolean;
  items: SlashCommand[];
  selectedIndex: number;
  onHover: (index: number) => void;
  onPick: (command: SlashCommand) => void;
  below?: boolean;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: below ? -10 : 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: below ? -10 : 10 }}
          transition={{ duration: 0.15 }}
          className={cn(
            "absolute left-0 w-full overflow-y-auto bg-popover rounded-2xl border border-border shadow-2xl z-50 flex flex-col p-1.5",
            below ? "top-[100%] mt-2 max-h-[160px] custom-scrollbar" : "bottom-[100%] mb-2 max-h-[350px]"
          )}
        >
          {items.map((item, index) => {
            const Icon = item.icon;
            return (
              <button
                type="button"
                key={item.id}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPick(item)}
                onMouseEnter={() => onHover(index)}
                className={cn(
                  "flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-left transition-colors",
                  index === selectedIndex ? "bg-accent" : "hover:bg-accent/50"
                )}
              >
                <Icon className="w-5 h-5 text-popover-foreground/70 shrink-0" />
                <div className="flex items-center gap-2 truncate">
                  <span className="text-[14px] text-popover-foreground font-medium whitespace-nowrap">/{item.id}</span>
                  <span className="text-[14px] text-muted-foreground truncate">{item.description}</span>
                </div>
              </button>
            );
          })}
          {items.length === 0 && (
            <div className="px-4 py-3 text-sm text-muted-foreground text-center">No results found</div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
