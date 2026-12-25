// "Export as PDF" for the open file (Studio's Files tab, desktop app; owner, 2026-12-25).
// This makes the page the desktop app prints (desktop/main.js "cg:savePdf"): a markdown file as the page the person
// reads, any other text file as its code in colour with line numbers. The paper is always white: the page is drawn
// with the app's light look whatever mode the app is in, and a code block inside a markdown page keeps the look it
// has on the screen (in dark mode: a dark block on the white page, so its colours stay readable).
import { escapeHtml, shikiLangForFence, shikiLangForFile, shikiLines, shikiTheme } from "@/lib/shikiCode";

const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The app's own styles for the printed page: the same stylesheets, by their full address, and the page's style tags. */
function appStyles(): string {
  const out: string[] = [];
  for (const el of document.head.querySelectorAll<HTMLElement>('link[rel="stylesheet"], style')) {
    if (el instanceof HTMLLinkElement) { if (el.href) out.push(`<link rel="stylesheet" href="${attr(el.href)}">`); }
    else if (el.textContent) out.push(`<style>${el.textContent.replace(/<\/style/gi, "<\\/style")}</style>`);
  }
  return out.join("\n");
}

// What every printed page needs over the app's styles: the app's own page is one fixed screen that scrolls inside,
// paper is as long as the words are
const PAPER = `
@page { size: A4; margin: 16mm 14mm; }
html, body { height: auto !important; min-height: 0 !important; max-height: none !important; overflow: visible !important; position: static !important; background: #fff !important; }
body { margin: 0 !important; padding: 0 !important; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
* { animation: none !important; transition: none !important; }
`;
const PAGE = `
article { max-width: none !important; margin: 0 !important; }
article pre { white-space: pre-wrap !important; overflow-wrap: anywhere; }
article .overflow-auto, article .overflow-x-auto { overflow: visible !important; }
article img, article svg { max-width: 100% !important; height: auto; }
article h1, article h2, article h3, article h4 { break-after: avoid; }
article tr, article img, article svg { break-inside: avoid; }
.cg-pdf-dark { background: #0f0f0f; border-radius: 12px; }
`;
const CODE = `
.cg-pdf-path { font: 600 11px/1.4 ui-sans-serif, system-ui, "Segoe UI", sans-serif; color: #555; padding-bottom: 6px; margin-bottom: 8px; border-bottom: 1px solid #ddd; overflow-wrap: anywhere; }
pre.cg-pdf-code { margin: 0; font: 10px/1.5 ui-monospace, "Cascadia Code", Consolas, "Courier New", monospace; color: #000; counter-reset: cgline; }
pre.cg-pdf-code .line { display: block; position: relative; padding-left: 4.2em; min-height: 1.5em; white-space: pre-wrap; overflow-wrap: anywhere; counter-increment: cgline; }
pre.cg-pdf-code .line::before { content: counter(cgline); position: absolute; left: 0; width: 3.4em; text-align: right; color: #237893; }
`;

function page(title: string, styles: string, body: string): string {
  const root = document.documentElement;
  const font = root.getAttribute("data-font");
  return `<!doctype html>
<html lang="${attr(root.lang || "en")}"${font ? ` data-font="${attr(font)}"` : ""}>
<head>
<meta charset="utf-8">
<base href="${attr(`${location.origin}/`)}">
<title>${escapeHtml(title)}</title>
${appStyles()}
<style>${PAPER}${styles}</style>
</head>
<body>
${body}
</body>
</html>`;
}

const asDataUrl = (blob: Blob) => new Promise<string | null>((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
  reader.onerror = () => resolve(null);
  reader.readAsDataURL(blob);
});

/** A markdown file, as the page the Files tab shows it (`article`: that page on the screen). */
export async function pdfPageOfMarkdown(article: HTMLElement, title: string): Promise<string> {
  const copy = article.cloneNode(true) as HTMLElement;
  // Only what is read goes on paper: no buttons or boxes, nothing that could run
  for (const el of copy.querySelectorAll("script, button, textarea, input, select, iframe, object, embed, [data-cg-find]")) el.remove();
  for (const el of copy.querySelectorAll<HTMLElement>("*")) {
    for (const a of [...el.attributes]) if (/^on/i.test(a.name)) el.removeAttribute(a.name);
    if (el instanceof HTMLAnchorElement && /^\s*javascript:/i.test(el.getAttribute("href") || "")) el.removeAttribute("href");
  }
  // A picture read from the cloud project is a link only this window can open: it goes into the page itself.
  // (and a picture far down the page is loaded at once, not when it is scrolled to: paper is never scrolled)
  await Promise.all([...copy.querySelectorAll("img")].map(async (img) => {
    img.removeAttribute("loading");
    const src = img.getAttribute("src") || "";
    if (!src.startsWith("blob:")) return;
    try {
      const data = await asDataUrl(await (await fetch(src)).blob());
      if (data) img.setAttribute("src", data); else img.remove();
    } catch { img.remove(); }
  }));
  // The page colours a code block only when it comes near the view: one far below is still plain, and is coloured
  // here the way the page does it (CodeBlockShiki), so the whole PDF is in colour
  const theme = shikiTheme();
  await Promise.all([...copy.querySelectorAll<HTMLElement>("[data-code-lang]")].map(async (block) => {
    const code = block.querySelector<HTMLElement>("pre > code");
    const raw = code?.textContent || "";
    if (!code || code.querySelector(".line") || !raw.trim()) return;
    try {
      const lang = await shikiLangForFence(block.dataset.codeLang || "text");
      const { style, lines } = await shikiLines(raw, lang, theme);
      const colour = lang === "text" ? (theme === "dark-plus" ? "#D7BA7D" : "#A31515") : (style.match(/(?:^|;)\s*color:\s*([^;]+)/) || [])[1];
      code.innerHTML = lines.join("\n");
      if (colour && code.parentElement) code.parentElement.style.color = colour;
    } catch { /* it stays plain */ }
  }));
  // In dark mode a code block's colours are the dark theme's (light letters): it keeps its dark look on the paper
  if (document.documentElement.classList.contains("dark")) {
    for (const block of copy.querySelectorAll<HTMLElement>("div.not-prose")) {
      if (!block.querySelector("pre, svg") || block.closest(".dark")) continue;
      const wrap = document.createElement("div");
      wrap.className = block.querySelector("pre") ? "dark" : "dark cg-pdf-dark";
      block.replaceWith(wrap);
      wrap.appendChild(block);
    }
  }
  return page(title, PAGE, copy.outerHTML);
}

/** Any other text file: its code in colour (the light theme, for white paper) with line numbers; long lines wrap. */
export async function pdfPageOfCode(path: string, content: string): Promise<string> {
  const code = content.replace(/\r\n/g, "\n");
  let lines: string[] | null = null;
  // (a very big file is printed plain: colouring all of it at once would hold the app up)
  if (code.length <= 300_000) {
    try {
      const lang = await shikiLangForFile(path);
      if (lang !== "text") lines = (await shikiLines(code, lang, "light-plus")).lines;
    } catch { lines = null; }
  }
  if (!lines) lines = code.split("\n").map((l) => `<span class="line">${escapeHtml(l)}</span>`);
  const name = path.split("/").pop() || path;
  return page(name, CODE, `<div class="cg-pdf-path">${escapeHtml(path)}</div>\n<pre class="cg-pdf-code"><code>${lines.join("")}</code></pre>`);
}

/** The name the PDF is saved under: the file's own name with ".pdf" in place of its ending ("notes.md" -> "notes.pdf"). */
export function pdfNameOf(path: string): string {
  const name = path.split("/").pop() || "file";
  const dot = name.lastIndexOf(".");
  return `${dot > 0 ? name.slice(0, dot) : name}.pdf`;
}
