// The file preview's .pptx viewer, everywhere (owner, 2026-11-29): the bytes are fetched the same way the PDF viewer
// fetches them (EditorPdfPreview), so the website, the desktop app and Classgrid Code's panel all work, then PptxView
// draws the slides. Nothing is uploaded and no outside viewer is used.
import { useEffect, useState } from "react";
import { Spinner } from "@/components/marketing_ui/spinner";
import { fetchWithRescue } from "@/lib/rescue";
import PptxView from "./PptxView";

type EditorDesktop = { fetchFile?: (url: string) => Promise<{ type: string; data: string } | null> };
const desk = () => (window as unknown as { classgridDesktop?: EditorDesktop }).classgridDesktop;

export default function PptxPreview({ src, contentUrl, onOpenNative }: { src: string; contentUrl?: string; onOpenNative?: () => void }) {
  const [data, setData] = useState<Uint8Array | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    setData(null);
    setFailed(false);
    (async () => {
      try {
        let bytes: Uint8Array;
        if (/^(blob|data):/i.test(src)) bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
        else {
          const fetchFile = desk()?.fetchFile;
          if (fetchFile) {
            const got = await fetchFile(src);
            if (!got?.data) throw new Error("the file couldn't be loaded");
            const raw = atob(got.data);
            bytes = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
          } else {
            // (the link itself first; a site that doesn't allow it, through our own server when we have its address)
            let res = await fetch(src).catch(() => null);
            if ((!res || !res.ok) && contentUrl) res = await fetchWithRescue(contentUrl, { credentials: "include" }).catch(() => null);
            if (!res || !res.ok) throw new Error("the file couldn't be loaded");
            bytes = new Uint8Array(await res.arrayBuffer());
          }
        }
        if (!gone) setData(bytes);
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => { gone = true; };
  }, [src, contentUrl]);

  return (
    <div className="relative w-full max-w-5xl h-[80vh] max-h-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
      {failed ? (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-sm text-muted-foreground">This presentation couldn't be shown here. Download it to open it.</div>
      ) : data ? (
        <PptxView data={data} onOpenNative={onOpenNative} />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center"><Spinner className="size-5" /></div>
      )}
    </div>
  );
}
