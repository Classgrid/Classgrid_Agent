// Find in the open file (Studio's Files tab; owner, 2026-12-25: "search the file inside ... it shows highlighted").
// The words to look for, as a pattern for one line of text, and where it is found. Nothing here touches the page:
// the code view finds in the file's own lines (a long file has only the lines near the view on the page), the
// markdown page finds in the words it shows (studioFileFindDom.ts).

export type FindOptions = { query: string; matchCase: boolean; wholeWord: boolean; regex: boolean };
/** A place in a file's lines: `line` and `col` count from 0, `len` in characters. */
export type LineMatch = { line: number; col: number; len: number };

/** More places than this are not kept (the bar then says "10000+"). */
export const FIND_MOST = 10_000;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The pattern for one line, or null when there is nothing to look for or the regular expression is not a valid one.
 * A whole word has no letter, digit or underscore next to it (in any script, not only a to z).
 */
export function findPattern(o: FindOptions): RegExp | null {
  if (!o.query) return null;
  const body = o.regex ? o.query : escapeRegExp(o.query);
  const flags = `g${o.matchCase ? "" : "i"}`;
  try {
    return new RegExp(o.wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])` : body, `${flags}u`);
  } catch {
    // (a regular expression written the older way, like "\-", is not valid with the "u" flag: read it without)
    if (!o.regex) return null;
    try { return new RegExp(o.wholeWord ? `\\b(?:${body})\\b` : body, flags); } catch { return null; }
  }
}

/** Where the pattern is found in one line: [start, length] each, in order. A match of no characters is not one. */
export function findInLine(text: string, pattern: RegExp): [number, number][] {
  const out: [number, number][] = [];
  const re = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[0].length) out.push([m.index, m[0].length]);
    else re.lastIndex += 1; // (an empty match, like "a*" on "b": step on, or this never ends)
    if (re.lastIndex > text.length) break;
  }
  return out;
}

/** Every place in the file's lines, top to bottom, `most` at the most (`more`: there were others). */
export function findInLines(lines: string[], pattern: RegExp, most = FIND_MOST): { matches: LineMatch[]; more: boolean } {
  const matches: LineMatch[] = [];
  for (let line = 0; line < lines.length; line++) {
    const text = lines[line]!;
    if (!text) continue;
    for (const [col, len] of findInLine(text.endsWith("\r") ? text.slice(0, -1) : text, pattern)) {
      if (matches.length >= most) return { matches, more: true };
      matches.push({ line, col, len });
    }
  }
  return { matches, more: false };
}

/** The first place at or after line `from` (counted from 0), by halving: the places are in order. */
export function firstMatchFrom(matches: LineMatch[], from: number): number {
  let lo = 0, hi = matches.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (matches[mid]!.line < from) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** What the bar says: "No Results", "3 of 12", "3 of 10000+". */
export function findLabel(count: number, at: number, more: boolean): string {
  if (!count) return "No Results";
  return `${Math.min(at, count - 1) + 1} of ${count}${more ? "+" : ""}`;
}
