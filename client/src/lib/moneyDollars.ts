// A dollar sign of a price is not maths.
//
// The answers are drawn as markdown with maths ($x^2$). The maths reader takes everything from one "$" to the next
// "$" as a formula, so "$850B) and Anthropic ($380B" was drawn letter by letter, and "Pro at $100/$200/$500,
// Business Standard $25" came out as a broken formula in red. `escapeMoneyDollars` writes every "$" that is money
// as "\$", which markdown shows as a plain dollar sign. Code blocks and inline code are left as they are.
//
// Two steps:
// 1. A "$" followed by a number that ends like a price is money (MONEY_DOLLAR_RE).
// 2. What is left is read the way the maths reader pairs dollar signs: a "$" whose partner is a "\$", sits inside
//    inline code, or has a digit right after it ("$20x and $30x") cannot be a formula, so it is money too.

// A "$" is money when a number follows it ($5, $1,200, $0.04; then k/m/b/t/million/billion/trillion/crore/lakh, if
// any) and the number ends at a space, the end, a closing bracket, punctuation, a dash, a quote, a table bar, or a
// "+" that ends the word ("$100M+"). What is before the "$" does not matter ("US$25", "/$200", "\"$25"), but for a
// "\" (already written as money) and another "$" (the "$$" of a maths block).
// Maths such as $2^n$, $2x+1$ or $E=mc^2$ does not match: its number is followed by ^, a letter or the closing "$".
// A "/" after the number is money ("$5/month", "$100/$200") unless the word after it closes with a "$" that ends a
// formula ("$1/\sqrt{a}$" and "$1/2$" are maths; in "$20/mo·$80/yr" the "$" starts the next price).
// Single, non-nested repeats only: a nested repeat can take seconds on a long answer.
const MONEY_DOLLAR_RE = /(^|[^\\$])\$(?=\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|b|bn|t|K|M|B|Bn|T|million|billion|trillion|crore|lakh)\b)?(?:$|[\s).,;:!?\]}*_~\-\u2013\u2014"'\u201C\u201D\u2018\u2019|\u00B7\u2026]|\+(?:$|[\s).,;:!?])|\/(?![^\s$]*\$(?!\d))))/g;

const CODE_SPANS_RE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g;
const PARAGRAPH_END_RE = /\n[ \t]*\n/g;

const isDigit = (ch: string) => ch >= "0" && ch <= "9";

// How many "$" stand together from `at`
function runOfDollars(text: string, at: number): number {
  let n = 0;
  while (text[at + n] === "$") n++;
  return n;
}

// Is the character at `at` written after an odd number of "\" (so markdown shows it as itself)?
function isEscaped(text: string, at: number): boolean {
  let slashes = 0;
  for (let k = at - 1; k >= 0 && text[k] === "\\"; k--) slashes++;
  return slashes % 2 === 1;
}

// Step 2. `codeAt` gives, for a place in the text, the end of the code it is inside (0 when it is not in code) and
// whether that code is a block.
function escapeUnpairedDollars(text: string, codeAt: (at: number) => { end: number; block: boolean } | null): string {
  let out = "";
  let from = 0; // (where the text not yet copied to `out` starts)
  let at = 0;
  // (the end of the paragraph `at` is in: a formula never goes past an empty line or into a code block)
  let paragraphEnd = -1;
  const endOfParagraph = (start: number) => {
    PARAGRAPH_END_RE.lastIndex = start;
    const gap = PARAGRAPH_END_RE.exec(text);
    return gap ? gap.index : text.length;
  };
  while (at < text.length) {
    const code = codeAt(at);
    if (code) { at = code.end; paragraphEnd = -1; continue; }
    const ch = text[at];
    if (ch === "\\") { at += 2; continue; }
    if (ch !== "$") { at++; continue; }
    const run = runOfDollars(text, at);
    if (run > 1) {
      // ("$$ … $$": a maths block or a formula written with two dollar signs. It is left as it is, to its end.)
      let close = at + run;
      while (close < text.length) {
        const next = text.indexOf("$", close);
        if (next < 0) { close = text.length; break; }
        const size = runOfDollars(text, next);
        close = next + size;
        if (size === run) break;
      }
      at = close;
      continue;
    }
    if (paragraphEnd < at) paragraphEnd = endOfParagraph(at);
    // The partner the maths reader would take: the next "$" that stands alone, in this paragraph. A "\" before it
    // does not stop the maths reader, so a "\$" (a price) is taken as the end of the formula too.
    let partner = -1;
    let inCode = false;
    for (let k = at + 1; k < paragraphEnd; ) {
      if (text[k] !== "$") {
        const inside = codeAt(k);
        if (inside?.block) break;
        k++;
        continue;
      }
      const size = runOfDollars(text, k);
      if (size === 1) { partner = k; inCode = !!codeAt(k); break; }
      k += size;
    }
    if (partner < 0) { at++; continue; } // (a "$" alone shows as itself)
    const afterPartner = text[partner + 1] ?? "";
    if (isEscaped(text, partner) || inCode || isDigit(afterPartner)) {
      out += text.slice(from, at) + "\\$";
      from = at + 1;
      at++;
      continue;
    }
    at = partner + 1; // (a formula: both dollar signs stay)
  }
  return from ? out + text.slice(from) : text;
}

export function escapeMoneyDollars(text: string): string {
  if (!text || !text.includes("$")) return text;
  // Step 1, outside code
  const priced = text
    .split(CODE_SPANS_RE)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(MONEY_DOLLAR_RE, "$1\\$")))
    .join("");
  // Step 2: where the code is, in the text as it is now
  const codes: { start: number; end: number; block: boolean }[] = [];
  CODE_SPANS_RE.lastIndex = 0;
  for (let m = CODE_SPANS_RE.exec(priced); m; m = CODE_SPANS_RE.exec(priced)) {
    if (!m[0]) { CODE_SPANS_RE.lastIndex++; continue; }
    codes.push({ start: m.index, end: m.index + m[0].length, block: m[0].startsWith("```") });
  }
  if (!codes.length) return escapeUnpairedDollars(priced, () => null);
  let nextCode = 0;
  let lastAsked = -1;
  const codeAt = (at: number) => {
    if (at < lastAsked) nextCode = 0; // (asked for an earlier place: start again)
    lastAsked = at;
    let c = codes[nextCode];
    while (c && c.end <= at) c = codes[++nextCode];
    return c && c.start <= at ? c : null;
  };
  return escapeUnpairedDollars(priced, codeAt);
}
