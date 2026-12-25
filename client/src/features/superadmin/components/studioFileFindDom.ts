// Find in the open file: marking the found words on the page (studioFileFind.ts finds them).
// The marks are the browser's own highlights (CSS.highlights): nothing is put into the page, so the coloured code and
// the markdown page are left exactly as React and Shiki drew them. The colours are VS Code's own find colours, like
// the code view's Dark+ and Light+ themes.
import { findInLine, type LineMatch } from "./studioFileFind";

const ALL = "cg-find";
const NOW = "cg-find-now";

type Registry = { set: (name: string, h: unknown) => void; delete: (name: string) => void };
const registry = (): Registry | null => (typeof CSS !== "undefined" && (CSS as unknown as { highlights?: Registry }).highlights) || null;
const HighlightClass = (): (new (...r: Range[]) => unknown) | null => (typeof window !== "undefined" && (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight) || null;

let styled = false;
function style() {
  if (styled || typeof document === "undefined") return;
  styled = true;
  const el = document.createElement("style");
  el.dataset.cgFind = "";
  // (VS Code: editor.findMatchHighlightBackground, and editor.findMatchBackground of Light+ and Dark+)
  el.textContent = `::highlight(${ALL}){background-color:#ea5c0055}::highlight(${NOW}){background-color:#a8ac94}.dark ::highlight(${NOW}){background-color:#515c6a}`;
  document.head.appendChild(el);
}

/** Mark these places, and the one the person is at. */
export function paintFind(all: Range[], now: Range | null): void {
  const reg = registry();
  const H = HighlightClass();
  if (!reg || !H) return;
  style();
  if (all.length) reg.set(ALL, new H(...all)); else reg.delete(ALL);
  if (now) reg.set(NOW, new H(now)); else reg.delete(NOW);
}

export function clearFind(): void {
  const reg = registry();
  if (!reg) return;
  reg.delete(ALL);
  reg.delete(NOW);
}

/** The text under an element as one string, and which text node holds each place of it. */
type TextIndex = { nodes: Text[]; starts: number[]; text: string };
function indexText(nodes: Text[]): TextIndex {
  const starts: number[] = [];
  let text = "";
  for (const n of nodes) { starts.push(text.length); text += n.data; }
  return { nodes, starts, text };
}
function textNodes(root: Node, skip?: (el: Element) => boolean): Text[] {
  const out: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = (n as Text).parentElement;
    if (!parent || (skip && skip(parent))) continue;
    if ((n as Text).data) out.push(n as Text);
  }
  return out;
}
/** The node and place inside it for a place in the whole text (`end`: a place at a node's edge stays in the earlier node). */
function at(index: TextIndex, offset: number, end: boolean): [Text, number] | null {
  let lo = 0, hi = index.nodes.length - 1;
  if (hi < 0) return null;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (index.starts[mid]! <= offset) lo = mid; else hi = mid - 1;
  }
  if (end && lo > 0 && index.starts[lo] === offset) lo -= 1;
  const node = index.nodes[lo]!;
  return [node, Math.min(Math.max(offset - index.starts[lo]!, 0), node.data.length)];
}
function rangeOf(index: TextIndex, start: number, length: number): Range | null {
  const a = at(index, start, false);
  const b = at(index, start + length, true);
  if (!a || !b) return null;
  const r = document.createRange();
  try { r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]); } catch { return null; }
  return r;
}

/**
 * The code view: `block` shows the file's lines from `firstLine` (counted from 0) on, one line of text per file line.
 * The marks for the places among `matches` (from index `from` on, in order) that are in those lines; `nowIndex` is
 * the place the person is at.
 */
export function rangesInCode(block: HTMLElement, firstLine: number, matches: LineMatch[], from: number, nowIndex: number): { all: Range[]; now: Range | null; next: number } {
  const index = indexText(textNodes(block));
  // where each shown line starts in the block's text
  const lineStarts = [0];
  for (let i = index.text.indexOf("\n"); i !== -1; i = index.text.indexOf("\n", i + 1)) lineStarts.push(i + 1);
  const all: Range[] = [];
  let now: Range | null = null;
  let i = from;
  for (; i < matches.length; i++) {
    const m = matches[i]!;
    const row = m.line - firstLine;
    if (row < 0) continue;
    if (row >= lineStarts.length) break;
    const r = rangeOf(index, lineStarts[row]! + m.col, m.len);
    if (!r) continue;
    if (i === nowIndex) now = r; else all.push(r);
  }
  return { all, now, next: i };
}

// The parts of a page whose words are read together: a match never runs from one of them into the next
const BLOCK = "p,li,h1,h2,h3,h4,h5,h6,td,th,pre,dt,dd,summary,figcaption,blockquote";
// Not words of the page: styles, scripts, the copy of a formula that is only there for screen readers, and what a
// closed "details" part keeps folded away
const NOT_SHOWN = "style,script,.katex-mathml,details:not([open]) > :not(summary)";

/** The markdown page: every place the pattern is found in the words the page shows, top to bottom. */
export function rangesInPage(root: HTMLElement, pattern: RegExp, most: number): { ranges: Range[]; more: boolean } {
  const ranges: Range[] = [];
  const nodes = textNodes(root, (el) => !!el.closest(NOT_SHOWN));
  let group: Text[] = [];
  let groupBlock: Element | null = null;
  let more = false;
  const flush = () => {
    if (!group.length || more) { group = []; return; }
    const index = indexText(group);
    group = [];
    let lineStart = 0;
    for (const line of index.text.split("\n")) {
      for (const [col, len] of findInLine(line, pattern)) {
        if (ranges.length >= most) { more = true; return; }
        const r = rangeOf(index, lineStart + col, len);
        if (r) ranges.push(r);
      }
      lineStart += line.length + 1;
    }
  };
  for (const n of nodes) {
    const block = n.parentElement!.closest(BLOCK);
    if (block !== groupBlock) { flush(); groupBlock = block; }
    group.push(n);
  }
  flush();
  return { ranges, more };
}

/**
 * Bring a mark into view inside its scroll box (only that box moves), when it is not already in view.
 * `left`: how much of the box's left side is covered (the code view's line numbers stay there while it scrolls).
 */
export function showRange(box: HTMLElement, range: Range, left = 0): void {
  const r = range.getBoundingClientRect();
  if (!r.width && !r.height) return;
  const b = box.getBoundingClientRect();
  if (r.top < b.top + 8 || r.bottom > b.bottom - 8) box.scrollTop = Math.max(0, box.scrollTop + (r.top - b.top) - box.clientHeight / 3);
  if (r.left < b.left + left + 8 || r.right > b.right - 24) box.scrollLeft = Math.max(0, box.scrollLeft + (r.left - b.left - left) - (box.clientWidth - left) / 3);
}
