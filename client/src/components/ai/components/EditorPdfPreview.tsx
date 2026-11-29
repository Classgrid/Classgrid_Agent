// Our own PDF viewer for the file preview, everywhere (owner, 2026-11-29: "use the PDF viewer we built for Studio
// mode, not Chrome's"): the pages are drawn with pdf.js, like the Classgrid app's file tab. Classgrid Code's panel can't
// load the file itself, so there the editor fetches its bytes; the desktop app and the website fetch it directly (the
// CDN allows it).
import { useEffect, useState } from "react";
import { Spinner } from "@/components/marketing_ui/spinner";
import { fetchWithRescue } from "@/lib/rescue";
import { PdfView, pdfWorkerUrl } from "@/features/superadmin/components/StudioLocalFileView";

type EditorDesktop = { fetchFile?: (url: string) => Promise<{ type: string; data: string } | null> };
const desk = () => (window as unknown as { classgridDesktop?: EditorDesktop }).classgridDesktop;

export default function EditorPdfPreview({ src, contentUrl, className }: { src: string; contentUrl?: string; className?: string }) {
  const [data, setData] = useState<Uint8Array | null>(null);
  const [worker, setWorker] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    let workerUrl = "";
    (async () => {
      try {
        // (Classgrid Code only: the pdf.js worker from a copy of its code, the panel's own files are on another address
        // where a worker can't be started. Everywhere else the app's own worker file: pdf.js keeps ONE worker setting for
        // the whole page, and a copy that is thrown away when this viewer closes broke every other PDF on the page,
        // the Library's PDF tiles too; owner, 2026-11-29: "now no PDF is loading")
        if (import.meta.env.VITE_EDITOR === "1") {
          const code = await fetch(pdfWorkerUrl).then((r) => r.text());
          workerUrl = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
        }
        let bytes: Uint8Array;
        if (/^(blob|data):/i.test(src)) bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
        else {
          const fetchFile = desk()?.fetchFile;
          if (fetchFile) {
            const got = await fetchFile(src);
            if (!got?.data) throw new Error("the PDF couldn't be loaded");
            const raw = atob(got.data);
            bytes = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
          } else {
            // (the link itself first; a site that doesn't allow it, through our own server when we have its address)
            let res = await fetch(src).catch(() => null);
            if ((!res || !res.ok) && contentUrl) res = await fetchWithRescue(contentUrl, { credentials: "include" }).catch(() => null);
            if (!res || !res.ok) throw new Error("the PDF couldn't be loaded");
            bytes = new Uint8Array(await res.arrayBuffer());
          }
        }
        if (!gone) { setWorker(workerUrl || pdfWorkerUrl); setData(bytes); }
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => { gone = true; if (workerUrl) URL.revokeObjectURL(workerUrl); };
  }, [src]);

  return (
    <div className={`relative overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 ${className || "w-full max-w-4xl h-[80vh]"}`}>
      {failed ? (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-sm text-muted-foreground">This PDF couldn't be shown here. Download it to open it.</div>
      ) : data && worker ? (
        <PdfView data={data} workerSrc={worker} />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center"><Spinner className="size-5" /></div>
      )}
    </div>
  );
}
