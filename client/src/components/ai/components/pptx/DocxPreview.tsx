// The file preview's Word (.docx) viewer, everywhere (owner, 2026-11-30: "use our own viewers, never a third-party
// one"; before this a .docx opened in Microsoft's online viewer). The bytes are fetched the same way the PowerPoint
// and PDF viewers fetch them (PptxPreview, EditorPdfPreview), so the website, the desktop app and Classgrid Code's
// panel all work; then docx-preview draws the pages in the app, like Studio's Word tab. Nothing is sent anywhere.
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/marketing_ui/spinner";
import { fetchWithRescue } from "@/lib/rescue";

type EditorDesktop = { fetchFile?: (url: string) => Promise<{ type: string; data: string } | null> };
const desk = () => (window as unknown as { classgridDesktop?: EditorDesktop }).classgridDesktop;

async function readBytes(src: string, contentUrl?: string): Promise<Uint8Array> {
  if (/^(blob|data):/i.test(src)) return new Uint8Array(await (await fetch(src)).arrayBuffer());
  const fetchFile = desk()?.fetchFile;
  if (fetchFile) {
    const got = await fetchFile(src);
    if (got?.data) {
      const raw = atob(got.data);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      return bytes;
    }
  }
  // (the link itself first; a site that doesn't allow it, through our own server when we have its address)
  let res = await fetch(src).catch(() => null);
  if ((!res || !res.ok) && contentUrl) res = await fetchWithRescue(contentUrl, { credentials: "include" }).catch(() => null);
  if (!res || !res.ok) throw new Error("the file couldn't be loaded");
  return new Uint8Array(await res.arrayBuffer());
}

export default function DocxPreview({ src, contentUrl, onOpenNative }: { src: string; contentUrl?: string; onOpenNative?: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let gone = false;
    setState("loading");
    (async () => {
      try {
        const [bytes, { renderAsync }] = await Promise.all([readBytes(src, contentUrl), import("docx-preview")]);
        if (gone || !boxRef.current) return;
        boxRef.current.innerHTML = "";
        await renderAsync(new Blob([bytes as BlobPart]), boxRef.current, undefined, { className: "cg-docx", inWrapper: true, ignoreLastRenderedPageBreak: true });
        if (!gone) setState("ready");
      } catch {
        if (!gone) setState("failed");
      }
    })();
    return () => { gone = true; };
  }, [src, contentUrl]);

  return (
    <div className="relative h-[85vh] max-h-full w-full max-w-5xl overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900">
      {/* (scrolls both ways: in a narrow place like Studio's right pane the page is wider than the box, so the pages
          sit in a strip as wide as the widest page, centred when there is room, and nothing is cut off on the left) */}
      <div className="absolute inset-0 overflow-auto [scrollbar-width:auto]">
        <div ref={boxRef} className="min-w-full w-max [&_.cg-docx-wrapper]:!bg-transparent [&_.cg-docx-wrapper]:!p-6 [&_.cg-docx-wrapper]:min-w-full [&_.cg-docx-wrapper]:w-max" />
      </div>
      {state === "loading" && <div className="absolute inset-0 flex items-center justify-center"><Spinner className="size-5" /></div>}
      {state === "failed" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
          <span>This document couldn't be shown here. Download it to open it.</span>
          {onOpenNative && <button type="button" onClick={onOpenNative} className="rounded-lg border border-border px-3 py-1.5 text-foreground hover:bg-accent cursor-pointer">Open in Word</button>}
        </div>
      )}
    </div>
  );
}
