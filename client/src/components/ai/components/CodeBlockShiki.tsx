// A code block in the AI's answer, coloured with Shiki (VS Code's grammars and themes), the same as the Files tab.
// While the answer is still being typed, or until Shiki has loaded, the code shows plain; the colours come in place.
import React, { useEffect, useState, useRef } from "react";
import { CodeBlockClient } from "./CodeBlockClient";
import { escapeHtml, shikiLangForFence, shikiLines } from "@/lib/shikiCode";
import { useShikiTheme } from "@/lib/useShikiTheme";

const PRE = 'class="text-[13px] py-4 px-4 !m-0 flex flex-col"';
const plainHtml = (code: string) => `<pre ${PRE}><code class="font-mono">${escapeHtml(code)}</code></pre>`;

export function CodeBlockShiki({ rawCode, language = "javascript", isTyping = false }: { rawCode: string; language?: string; isTyping?: boolean }) {
  const [html, setHtml] = useState<string | null>(null);
  const [near, setNear] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const theme = useShikiTheme(); // (coloured again when light / dark mode switches)

  useEffect(() => {
    if (isTyping) { setNear(true); return; }
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) { setNear(true); io.disconnect(); }
    }, { rootMargin: '1000px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [isTyping]);

  useEffect(() => {
    if (isTyping || !rawCode.trim() || !near) { setHtml(null); return; }
    let gone = false;
    let plain = false;
    shikiLangForFence(language)
      .then((lang) => { plain = lang === "text"; return shikiLines(rawCode, lang, theme); })
      .then(({ style, lines }) => {
        if (gone) return;
        const colour = plain ? (theme === "dark-plus" ? "#D7BA7D" : "#A31515") : (style.match(/(?:^|;)\s*color:\s*([^;]+)/) || [])[1];
        setHtml(`<pre ${PRE}${colour ? ` style="color:${colour}"` : ""}><code class="font-mono">${lines.join("\n")}</code></pre>`);
      })
      .catch(() => { if (!gone) setHtml(null); });
    return () => { gone = true; };
  }, [rawCode, language, isTyping, theme, near]);

  return <div ref={ref}><CodeBlockClient language={language} rawCode={rawCode} html={html ?? plainHtml(rawCode)} /></div>;
}
