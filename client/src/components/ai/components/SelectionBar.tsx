import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, Plus, Reply, Volume2 } from "lucide-react";
import { closeReading, getReading, isSelectionReading } from "../reading";

/**
 * Words selected in an answer (owner, 2026-12-22, with pictures): a small bar over them with Reply and Read aloud.
 * Reply turns the bar into a small box with the words quoted and a line to write in: the arrow sends it, "+" moves the
 * quote (and what was written) to the chat box, for a longer message or one with files. Read aloud reads only those
 * words, in the same player as a whole answer (ReadingBar.tsx). The website and the desktop app's own chat, not
 * Classgrid Code or the extension (AskAiPanel's READ_ALOUD).
 *
 * An answer's text is marked with data-answer-id. A selection counts when it is inside one answer.
 */

type Picked = { messageId: string; text: string; range: Range };
type Place = { left: number; top: number; bottom: number };

const MARK = "classgrid-reply"; // (the words stay marked while the box has the keyboard: CSS Custom Highlight)
const EDGE = 8;

// The chat box's own colours (owner, 2026-12-22: "use input colours"): its grey, its text and its buttons' hover
// (global.css, .cg-composer and .cg-composer-box). The bar is drawn on the page's body, outside .studio-chat, where the
// box's own rule does not reach, so its background is repeated here. A solid hairline keeps the edge sharp over text.
const LOOK = `
.cg-selection-box { background-color: #ffffff; color: var(--foreground); box-shadow: 0 0 0 1px rgba(0,0,0,0.12), 0 4px 12px rgba(0,0,0,0.12); }
.dark .cg-selection-box { background-color: #0f0f0f; box-shadow: 0 0 0 1px rgba(255,255,255,0.16), 0 4px 12px rgba(0,0,0,0.5); }
html.dark:is(.studio-colors, .desktop-app) .cg-selection-box { background-color: #212121; color: #ededed; }
::highlight(${MARK}) { background-color: Highlight; color: HighlightText; }`;

const answerOf = (node: Node | null) =>
  (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>("[data-answer-id]") ?? null;

/** The words selected inside one answer, or null. */
function readSelection(): Picked | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const text = selection.toString().trim();
  if (!text) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const answer = answerOf(range.startContainer);
  if (!answer?.dataset.answerId) return null;
  if (!answer.contains(range.endContainer)) {
    // A triple click on the last paragraph ends at the start of what follows the answer, with no word of it selected
    const whole = range.toString().trim();
    range.setEnd(answer, answer.childNodes.length);
    if (range.toString().trim() !== whole) return null;
  }
  return { messageId: answer.dataset.answerId, text, range };
}

/** Where the selected words are on the screen, or null when they are not on it. */
function placeOf(range: Range): Place | null {
  const r = range.getBoundingClientRect();
  if ((!r.width && !r.height) || r.bottom < 0 || r.top > window.innerHeight) return null;
  return { left: r.left + r.width / 2, top: r.top, bottom: r.bottom };
}

const highlights = () => (typeof CSS !== "undefined" ? (CSS as any).highlights : undefined) as Map<string, unknown> | undefined;
function mark(range: Range | null) {
  const all = highlights();
  const Highlight = (window as any).Highlight;
  if (!all || !Highlight) return;
  if (range) all.set(MARK, new Highlight(range));
  else all.delete(MARK);
}

export function SelectionBar({ chatId, canReply, owns, onSend, onQuote, onRead }: {
  /** The open chat: another chat closes the bar and stops a reading of selected words. */
  chatId: string | null;
  canReply: boolean;
  /** Whether this answer is one of this chat panel's. */
  owns: (messageId: string) => boolean;
  onSend: (messageId: string, quote: string, text: string) => void;
  onQuote: (messageId: string, quote: string, text: string) => void;
  onRead: (messageId: string, text: string) => void;
}) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const [place, setPlace] = useState<Place | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const now = useRef({ replying, text, owns });
  now.current = { replying, text, owns };

  const close = useCallback(() => {
    mark(null);
    setPicked(null);
    setReplying(false);
    setText("");
  }, []);

  useEffect(() => () => {
    close();
    if (isSelectionReading(getReading()?.messageId)) closeReading();
  }, [chatId, close]);

  useEffect(() => {
    let timer = 0;
    // (a moment later: a click on selected words clears the selection only after the button is up)
    const look = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (now.current.replying) return;
        const next = readSelection();
        const at = next && now.current.owns(next.messageId) ? placeOf(next.range) : null;
        setPicked(at ? next : null);
        setPlace(at);
      }, 0);
    };
    const inBox = (event: Event) => event.target instanceof Node && !!boxRef.current?.contains(event.target);
    const onUp = (event: PointerEvent) => { if (!inBox(event)) look(); };
    const onDown = (event: PointerEvent) => {
      if (inBox(event)) return;
      // (a reply that has words in it is not thrown away by a click beside it: Escape closes it)
      if (!now.current.replying || !now.current.text.trim()) close();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.shiftKey || event.key === "Shift" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a")) look();
    };
    const onChange = () => {
      if (!now.current.replying && window.getSelection()?.isCollapsed) setPicked(null);
    };
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("selectionchange", onChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [close]);

  // It stays with the words while the chat scrolls. Words scrolled off the screen hide the bar; an open reply stays
  // where it last was.
  useEffect(() => {
    if (!picked) return;
    const follow = () => {
      const at = placeOf(picked.range);
      if (at || !now.current.replying) setPlace(at);
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [picked]);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (box && (box.offsetWidth !== size.width || box.offsetHeight !== size.height)) setSize({ width: box.offsetWidth, height: box.offsetHeight });
  });

  useEffect(() => { if (replying) inputRef.current?.focus({ preventScroll: true }); }, [replying]);

  if (!picked || !place) return null;

  const above = place.top - size.height - EDGE;
  // (no room over the words: under them)
  const wanted = above >= 56 ? above : place.bottom + EDGE;
  // (whole pixels: between two of them the text and the edge are drawn blurred)
  const top = Math.round(Math.max(EDGE, Math.min(wanted, window.innerHeight - size.height - EDGE)));
  const left = Math.round(Math.max(EDGE, Math.min(place.left - size.width / 2, window.innerWidth - size.width - EDGE)));

  const startReply = () => {
    mark(picked.range);
    setReplying(true);
  };
  const send = () => {
    if (!text.trim()) return;
    onSend(picked.messageId, picked.text, text.trim());
    window.getSelection()?.removeAllRanges();
    close();
  };
  const quote = () => {
    onQuote(picked.messageId, picked.text, text.trim());
    window.getSelection()?.removeAllRanges();
    close();
  };
  const read = () => {
    onRead(picked.messageId, picked.text);
    close();
  };

  const barButton = "flex h-8 items-center gap-2 rounded-lg px-3 text-[14px] font-medium text-inherit transition-colors cursor-pointer hover:bg-[var(--cgc-btn-hover)]";
  const roundButton = "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--cgc-btn)] transition-colors cursor-pointer hover:bg-[var(--cgc-btn-hover)] hover:text-[var(--cgc-btn-on)]"
  const sendButton = "cg-composer-send flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-colors cursor-pointer hover:bg-foreground/90 disabled:cursor-default disabled:opacity-50";

  return createPortal(
    <div ref={boxRef} className="cg-composer fixed z-[60]" style={{ left, top, visibility: size.width ? "visible" : "hidden" }}>
      <style>{LOOK}</style>
      {replying ? (
        <div role="dialog" aria-label="Reply to the selected text" className="w-[min(340px,calc(100vw-16px))] cg-selection-box rounded-2xl p-3">
          <div className="mb-2 line-clamp-2 border-l-2 border-foreground/30 pl-2.5 text-[13px] leading-[18px] text-muted-foreground dark:text-[#afafaf]">{picked.text}</div>
          <div className="flex items-end gap-1">
            <textarea
              ref={inputRef}
              value={text}
              rows={1}
              data-no-ring="true"
              onChange={(e) => {
                setText(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
                else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
              }}
              placeholder="Reply to Classgrid"
              aria-label="Reply to Classgrid"
              className="cg-composer-input min-h-7 flex-1 resize-none !border-none bg-transparent px-0 py-1 text-[14px] leading-5 text-foreground !shadow-none !outline-none !ring-0 placeholder:text-[var(--cgc-placeholder)] placeholder:opacity-[var(--cgc-placeholder-opacity)]"
            />
            <button type="button" onClick={quote} className={roundButton} title="Continue in the chat box" aria-label="Continue in the chat box">
              <Plus className="h-4 w-4" />
            </button>
            <button type="button" onClick={send} disabled={!text.trim()} className={sendButton} title="Send" aria-label="Send">
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        // (the buttons never take the mouse press: the words stay selected)
        <div role="toolbar" aria-label="Selected text" onMouseDown={(e) => e.preventDefault()} className="cg-selection-box flex items-center rounded-xl p-1">
          {canReply && (
            <>
              <button type="button" onClick={startReply} className={barButton}>Reply <Reply className="h-4 w-4" /></button>
              <div className="mx-0.5 h-5 w-px bg-black/15 dark:bg-white/15" />
            </>
          )}
          <button type="button" onClick={read} className={barButton}>Read aloud <Volume2 className="h-4 w-4" /></button>
        </div>
      )}
    </div>,
    document.body
  );
}
