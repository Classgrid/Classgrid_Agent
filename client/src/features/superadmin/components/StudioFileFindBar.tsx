// The find bar over the open file (Studio's Files tab; owner, 2026-12-25): the words to find, match case, whole
// word, regular expression, how many were found and which one the person is at, up, down, close.
// Enter goes to the next one, Shift+Enter to the one before, Escape closes.
import { useEffect, useRef, useState } from "react";
import { CaseSensitive, Check, ChevronDown, ChevronUp, Regex, SlidersHorizontal, WholeWord, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/marketing_ui/dropdown-menu";
import { findLabel, type FindOptions } from "./studioFileFind";

export type FindState = FindOptions & { open: boolean };

// A bar narrower than this (the side pane pulled small) has no room for the three choices beside the words: they
// go behind one icon with a menu, and the count is written short ("3/7"), so nothing lies over anything else
// (owner, 2026-12-25).
const NARROW_BELOW = 370;

export function StudioFileFindBar({ find, onChange, count, more, at, onStep, onClose, focusKey }: {
  find: FindState;
  onChange: (patch: Partial<FindOptions>) => void;
  count: number;
  more: boolean;
  at: number;
  onStep: (by: 1 | -1) => void;
  onClose: () => void;
  /** Changes each time "Search" is picked: the box takes the cursor again, its words selected. */
  focusKey: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [focusKey]);

  const bar = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = () => setNarrow(el.clientWidth < NARROW_BELOW);
    read();
    const seen = new ResizeObserver(read);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const choices = [
    { key: "matchCase" as const, name: "Match Case", Icon: CaseSensitive, size: "size-4" },
    { key: "wholeWord" as const, name: "Match Whole Word", Icon: WholeWord, size: "size-4" },
    { key: "regex" as const, name: "Use Regular Expression", Icon: Regex, size: "size-3.5" },
  ];
  const anyOn = find.matchCase || find.wholeWord || find.regex;
  const label = find.query ? findLabel(count, at, more) : "No Results";

  const toggle = "shrink-0 flex items-center justify-center size-6 rounded transition-colors";
  const on = "text-foreground bg-black/[0.08] dark:bg-white/[0.12]";
  const off = "text-muted-foreground hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.06]";
  const step = "shrink-0 flex items-center justify-center size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors disabled:opacity-40 disabled:pointer-events-none";

  return (
    <div ref={bar} className="shrink-0 flex items-center gap-1.5 h-10 px-2 overflow-hidden border-b border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#1e1e1e]">
      <label className="min-w-[84px] flex-1 flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-md border border-black/10 dark:border-white/[0.1] focus-within:border-black/30 dark:focus-within:border-white/25 transition-colors">
        <input
          ref={input}
          data-no-ring
          data-file-find
          value={find.query}
          onChange={(e) => onChange({ query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); onStep(e.shiftKey ? -1 : 1); }
            else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
          }}
          placeholder="Find"
          spellCheck={false}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
        />
        {narrow ? (
          <DropdownMenu>
            <DropdownMenuTrigger className={`${toggle} ${anyOn ? on : off}`} title="Search options" aria-label="Search options">
              <SlidersHorizontal className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} className="z-[100] w-60 bg-white dark:bg-[#202123] text-slate-700 dark:text-[#ececf1] border border-slate-200 dark:border-white/10 rounded-2xl p-2 shadow-2xl data-closed:animate-none">
              {choices.map(({ key, name, Icon, size }) => (
                <DropdownMenuItem key={key} onClick={() => onChange({ [key]: !find[key] })} className="gap-3 py-2 px-3 text-[14px] cursor-pointer hover:bg-slate-100 dark:hover:bg-[#343541] focus:bg-slate-100 dark:focus:bg-[#343541] focus:text-slate-900 dark:focus:text-[#ececf1] rounded-xl transition-colors">
                  <span className="flex items-center justify-center size-4 text-slate-500 dark:text-white/70"><Icon className={size} /></span>
                  <span className="flex-1">{name}</span>
                  {find[key] && <Check className="size-4" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : choices.map(({ key, name, Icon, size }) => (
          <button key={key} type="button" onClick={() => onChange({ [key]: !find[key] })} className={`${toggle} ${find[key] ? on : off}`} title={name} aria-label={name} aria-pressed={find[key]}>
            <Icon className={size} />
          </button>
        ))}
      </label>
      <span className={`shrink-0 px-1 text-[12px] text-muted-foreground whitespace-nowrap ${narrow ? "" : "min-w-[76px]"}`} title={label}>{narrow ? (find.query && count ? label.replace(" of ", "/") : "0") : label}</span>
      <button type="button" onClick={() => onStep(-1)} disabled={!count} className={step} title="Previous Match (Shift+Enter)" aria-label="Previous Match">
        <ChevronUp className="size-4" />
      </button>
      <button type="button" onClick={() => onStep(1)} disabled={!count} className={step} title="Next Match (Enter)" aria-label="Next Match">
        <ChevronDown className="size-4" />
      </button>
      <button type="button" onClick={onClose} className={step} title="Close (Escape)" aria-label="Close">
        <X className="size-4" />
      </button>
    </div>
  );
}
