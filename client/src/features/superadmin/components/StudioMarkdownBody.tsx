// A markdown file drawn as a page to read, the same in Studio's Files tab (StudioFilesView) and in the file tab of a
// file on this computer (StudioLocalFileView): headings a "#section" link can jump to, coloured code blocks and
// flowcharts (the chat's own parts), GitHub alerts, the HTML many READMEs use for logos and badges (made safe first),
// pictures from the project or the web, and wide tables that scroll. Front matter at the top is left out.
import { Children, isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkGithubAlerts from "remark-github-alerts";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import "katex/dist/katex.min.css";
import { CodeBlockShiki } from "@/components/ai/components/CodeBlockShiki";
import { MermaidViewer } from "@/components/ai/components/MermaidViewer";

/** A file over this many characters opens as code first: the page view draws the whole file at once */
export const MARKDOWN_PAGE_UP_TO = 400_000;

type PictureUrl = string | null | Promise<string | null>;
type Props = {
  text: string;
  /** false = HTML inside the file is shown as text */
  html?: boolean;
  /** true for .mdx: its import / export lines, JSX comments and component tags are left out, the words inside stay */
  mdx?: boolean;
  /** A link to another file ("docs/a.md", "../b.md", "/c.md"), without its #part or ?query, already decoded */
  onOpenFile: (rel: string) => void;
  /** The address of a picture of the project ("./logo.png"), without its #part or ?query, already decoded */
  pictureUrl: (rel: string) => PictureUrl;
};

// HTML inside a markdown file is shown, but nothing in it may run or load a page: these are taken out, with every
// on* attribute and every javascript: address
const UNSAFE_TAGS = new Set(["script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "form", "input", "button", "textarea", "select", "link", "meta", "base", "noscript", "template", "dialog", "audio", "video", "source", "track"]);
const ADDRESS_PROPS = ["href", "src", "xLinkHref", "action", "formAction", "poster", "srcSet"];
function rehypeSafeHtml() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clean = (node: any) => {
    if (!Array.isArray(node?.children)) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    node.children = node.children.filter((child: any) => {
      if (child?.type !== "element") return true;
      const tag = String(child.tagName || "").toLowerCase();
      // (a task list's tick box, "- [x] done", stays: it is switched off and only shows the tick)
      if (tag === "input" && child.properties?.type === "checkbox") { child.properties.disabled = true; return true; }
      return !UNSAFE_TAGS.has(tag);
    });
    for (const child of node.children) {
      if (child?.type === "element" && child.properties) {
        for (const key of Object.keys(child.properties)) {
          if (/^on/i.test(key) || key === "style" || key === "srcDoc") delete child.properties[key];
        }
        for (const key of ADDRESS_PROPS) {
          const v = child.properties[key];
          if (typeof v === "string" && /^\s*(javascript|vbscript):/i.test(v)) delete child.properties[key];
        }
      }
      clean(child);
    }
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (tree: any) => clean(tree);
}

// Every part of the page carries the lines of the file it was written on (data-ls first, data-le last), so words
// selected on the page can be commented on or quoted by their lines, as in the code view. `offset` is the number of
// lines left out above the page (front matter).
function rehypeSourceLines(offset: number) {
  return () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const walk = (node: any) => {
      if (node?.type === "element" && node.position?.start?.line && node.position?.end?.line) {
        node.properties = node.properties || {};
        node.properties.dataLs = String(node.position.start.line + offset);
        node.properties.dataLe = String(node.position.end.line + offset);
      }
      if (Array.isArray(node?.children)) for (const child of node.children) walk(child);
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (tree: any) => walk(tree);
  };
}

// An .mdx file as plain markdown: import and export blocks, {/* comments */} and component tags (<Tabs>, </Tabs>,
// <Demo />) are emptied, the words between the tags stay. Code blocks are left alone, and every line keeps its
// number (what is taken out leaves its line breaks).
const blank = (s: string) => s.replace(/[^\n]/g, "");
function mdxAsMarkdown(src: string): string {
  const parts = src.split(/(^[ \t]*(?:```|~~~)[^\n]*\n[\s\S]*?^[ \t]*(?:```|~~~)[ \t]*$)/m);
  return parts.map((part, i) => (i % 2 ? part : part
    .replace(/^(?:import|export)\s[^\n]*(?:\n[^\n]+)*/gm, blank)
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, blank)
    .replace(/<\/?[A-Z][\w.]*(?:\s+(?:[^<>{}"']|"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})*)?\s*\/?>/g, blank)
    .replace(/<\/?>/g, ""))).join("");
}

const textOf = (node: ReactNode): string => {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
};
// A heading's id, made the way GitHub makes it, so a README's own "#getting-started" links work
const slugOf = (text: string) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

const WEB = /^(https?:|mailto:|tel:)/i;
const cleanRel = (raw: string) => {
  let rel = raw.split(/[?#]/)[0] || "";
  try { rel = decodeURIComponent(rel); } catch { /* keep as is */ }
  return rel;
};

function Picture({ src, alt, title, width, height, pictureUrl }: { src: string; alt?: string; title?: string; width?: string | number; height?: string | number; pictureUrl: Props["pictureUrl"] }) {
  const direct = useMemo(() => {
    const s = String(src || "").trim();
    if (!s) return null;
    if (/^(https?:|data:image\/|blob:)/i.test(s)) return s;
    if (s.startsWith("//")) return `https:${s}`;
    return undefined; // (a picture of the project)
  }, [src]);
  const [url, setUrl] = useState<string | null | undefined>(direct);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
    if (direct !== undefined) { setUrl(direct); return; }
    let off = false;
    const rel = cleanRel(String(src || "").trim());
    if (!rel) { setUrl(null); return; }
    let got: PictureUrl = null;
    try { got = pictureUrl(rel); } catch { got = null; }
    if (got && typeof got !== "string") { setUrl(undefined); got.then((u) => { if (!off) setUrl(u); }).catch(() => { if (!off) setUrl(null); }); }
    else setUrl(got as string | null);
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, direct]);
  if (url === undefined) return <span className="inline-block size-4 rounded bg-black/[0.06] dark:bg-white/[0.08] align-middle" aria-hidden />;
  if (!url || broken) return <span className="text-muted-foreground text-[13px]">{alt || "picture"}</span>;
  return <img src={url} alt={alt || ""} title={title} width={width} height={height} loading="lazy" onError={() => setBroken(true)} className="inline-block max-w-full rounded-md" />;
}

const ALERTS: Record<string, { bar: string; text: string }> = {
  note: { bar: "border-sky-500", text: "text-sky-600 dark:text-sky-400" },
  tip: { bar: "border-emerald-500", text: "text-emerald-600 dark:text-emerald-400" },
  important: { bar: "border-violet-500", text: "text-violet-600 dark:text-violet-400" },
  warning: { bar: "border-amber-500", text: "text-amber-600 dark:text-amber-400" },
  caution: { bar: "border-red-500", text: "text-red-600 dark:text-red-400" },
};

const remarkPlugins = [remarkGfm, remarkMath, remarkGithubAlerts];

// A dollar sign of a price ("US$25", "$5 and $10") is not maths: without this, everything from one price to the next
// dollar sign was drawn as a broken formula, in red. A "$" starts maths only the way GitHub reads it: not right after
// a letter or digit, with no space after it, and with a closing "$" on the same line that has no space before it and
// no letter or digit after it. Every other "$" is written as "\$". Code and "$$" blocks are left as they are, and no
// line is added or removed.
const WORD = /[\p{L}\p{N}]/u;
function dollarsOfPrices(text: string): string {
  if (!text.includes("$")) return text;
  let fence = "";
  let mathBlock = false;
  return text.split("\n").map((line) => {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) { if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length).trim()) fence = ""; return line; }
    if (mark) { fence = mark; return line; }
    if (/^(?: {4}|\t)/.test(line) && !mathBlock) return line; // (an indented code block)
    const doubles = line.split("$$").length - 1;
    if (doubles || mathBlock) { if (doubles % 2) mathBlock = !mathBlock; return line; }
    if (!line.includes("$")) return line;
    return line.split(/(`+[^`]*`+)/).map((part, i) => {
      if (i % 2) return part; // (inline code)
      let out = "";
      for (let at = 0; at < part.length; at++) {
        const ch = part[at];
        if (ch === "\\") { out += ch + (part[at + 1] ?? ""); at++; continue; }
        if (ch !== "$") { out += ch; continue; }
        const opens = !(at > 0 && WORD.test(part.charAt(at - 1))) && at + 1 < part.length && !/\s/.test(part.charAt(at + 1));
        let close = -1;
        if (opens) {
          for (let k = at + 1; k < part.length; k++) {
            if (part[k] === "\\") { k++; continue; }
            if (part[k] === "$" && k > at + 1 && !/\s/.test(part.charAt(k - 1)) && !(k + 1 < part.length && WORD.test(part.charAt(k + 1)))) { close = k; break; }
          }
        }
        if (close < 0) { out += "\\$"; continue; }
        out += part.slice(at, close + 1);
        at = close;
      }
      return out;
    }).join("");
  }).join("\n");
}

export function StudioMarkdownBody({ text, html = true, mdx = false, onOpenFile, pictureUrl }: Props) {
  const boxRef = useRef<HTMLElement>(null);
  // (the byte order mark and the front matter block, "--- title: … ---", are not part of the page; `offset` is how
  // many lines of the file the front matter took)
  const { body, offset } = useMemo(() => {
    const whole = text.replace(/^\uFEFF/, "");
    const front = /^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(whole)?.[0] || "";
    const rest = whole.slice(front.length);
    return { body: dollarsOfPrices(mdx ? mdxAsMarkdown(rest) : rest), offset: front ? front.split("\n").length - 1 : 0 };
  }, [text, mdx]);
  const rehypePlugins = useMemo(() => [rehypeSourceLines(offset), ...(html ? [rehypeRaw, rehypeSafeHtml] : []), rehypeKatex], [offset, html]);
  // The newest handlers, without drawing the whole page again when they change
  const handlers = useRef({ onOpenFile, pictureUrl });
  handlers.current = { onOpenFile, pictureUrl };

  const components = useMemo(() => {
    const follow = (href: string) => {
      const h = String(href || "").trim();
      if (!h) return;
      if (h.startsWith("#")) {
        let id = h.slice(1);
        try { id = decodeURIComponent(id); } catch { /* keep as is */ }
        const box = boxRef.current;
        if (!box || !id) return;
        const esc = typeof CSS !== "undefined" && CSS.escape ? CSS.escape : (s: string) => s.replace(/["\\]/g, "\\$&");
        const target = box.querySelector(`[id="${esc(id)}"], [id="${esc(id.toLowerCase())}"], a[name="${esc(id)}"]`);
        if (!target) return;
        // Only the page's own scroll box moves. scrollIntoView also scrolls every box above it (the side pane, the
        // window), which pushed the pane's tabs out of sight.
        let scroller: HTMLElement | null = box;
        while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
        if (!scroller) return;
        const top = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8;
        scroller.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
        return;
      }
      if (WEB.test(h) || h.startsWith("//")) {
        const address = h.startsWith("//") ? `https:${h}` : h;
        const d = (window as unknown as { classgridDesktop?: { openExternal?: (u: string) => void } }).classgridDesktop;
        if (d?.openExternal) d.openExternal(address); else window.open(address, "_blank", "noopener");
        return;
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(h) && !/^[A-Za-z]:[\\/]/.test(h)) return; // (another kind of address: not opened)
      const rel = cleanRel(h);
      if (rel) handlers.current.onOpenFile(rel);
    };
    const heading = (Tag: "h1" | "h2" | "h3" | "h4" | "h5" | "h6") =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      function Heading({ children, id, node: _node, ...rest }: any) {
        return <Tag id={id || slugOf(textOf(children)) || undefined} className="scroll-mt-4" {...rest}>{children}</Tag>;
      };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const alertBox = (className: string, children: ReactNode, props: any) => {
      const type = (/markdown-alert-([a-z]+)/.exec(className)?.[1] || "note").toLowerCase();
      const tone = ALERTS[type] || ALERTS.note!;
      const rest = Children.toArray(children).filter((ch) => !(isValidElement(ch) && String((ch.props as { className?: string }).className || "").includes("markdown-alert-title")));
      return (
        <div className={`not-prose border-l-[3px] ${tone.bar} pl-4 my-4 text-[14px] leading-relaxed text-foreground/90`} {...props}>
          <div className={`text-[12.5px] font-semibold uppercase tracking-wide ${tone.text}`}>{type}</div>
          <div className="[&>p]:m-0 [&>p]:mt-1">{rest}</div>
        </div>
      );
    };
    return {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      a: ({ href, children, node: _node, ...rest }: any) => <a {...rest} href={href} target={undefined} onClick={(e) => { e.preventDefault(); follow(String(href || "")); }}>{children}</a>,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      img: ({ src, alt, title, width, height }: any) => <Picture src={String(src || "")} alt={alt} title={title} width={width} height={height} pictureUrl={(rel) => handlers.current.pictureUrl(rel)} />,
      h1: heading("h1"), h2: heading("h2"), h3: heading("h3"), h4: heading("h4"), h5: heading("h5"), h6: heading("h6"),
      // A code block: coloured like the chat's, and a flowchart drawn as the chart
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      pre: ({ children, ...rest }: any) => {
        const lines = { "data-ls": rest["data-ls"], "data-le": rest["data-le"] };
        const el = Children.toArray(children).find((ch) => isValidElement(ch));
        const cls = isValidElement(el) ? String((el.props as { className?: string }).className || "") : "";
        const lang = (/language-([^\s]+)/.exec(cls)?.[1] || "").toLowerCase();
        const raw = textOf(isValidElement(el) ? (el.props as { children?: ReactNode }).children : children).replace(/\n$/, "");
        if (lang === "mermaid") return <div className="not-prose my-4" {...lines}><MermaidViewer chart={raw} plainError /></div>;
        // (data-code-lang: "Export as PDF" colours a block the page has not coloured yet, one far below the view)
        return <div className="not-prose my-4" data-code-lang={lang || "text"} {...lines}><CodeBlockShiki language={lang || "text"} rawCode={raw} /></div>;
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      table: ({ children, node: _node, ...rest }: any) => <div className="w-full overflow-x-auto"><table {...rest}>{children}</table></div>,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      div: ({ className, children, node: _node, ...rest }: any) => (String(className || "").split(/\s+/).includes("markdown-alert") ? alertBox(String(className), children, rest) : <div className={className} {...rest}>{children}</div>),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      blockquote: ({ className, children, node: _node, ...rest }: any) => (String(className || "").includes("markdown-alert") ? alertBox(String(className), children, rest) : <blockquote className={className} {...rest}>{children}</blockquote>),
    };
  }, []);

  return (
    <article ref={boxRef} className="mx-auto max-w-3xl prose prose-sm dark:prose-invert prose-headings:font-semibold prose-a:text-sky-600 dark:prose-a:text-sky-400 prose-table:text-sm">
      <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={components}>
        {body}
      </ReactMarkdown>
    </article>
  );
}
