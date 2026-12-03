// Classgrid Code's right side (classgrid-editor/extension): only the Agent panel, the same one as Project Mode's right
// side, filling the editor's panel. The login comes from the Classgrid app (Project Mode opens the editor signed in),
// so there's no login form here.
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/marketing_ui/button";
import { useNavigate, useParams } from "react-router-dom";
import { AskAiPanel } from "@/components/ai";
import { apiClient } from "@/lib/apiClient";
import { StudioSearchPalette } from "@/features/superadmin/components/StudioSearchPalette";
import { StudioReviewModal } from "@/features/superadmin/components/StudioReviewModal";
import { FileBadge } from "@/features/superadmin/components/StudioFilesView";
import { OPEN_PROJECT_FILE_EVENT, REVIEW_CHECKPOINT_EVENT } from "@/components/ai/components/stepper/ProjectToolSteps";
import { remember } from "@/features/superadmin/utils/projectCopies";
import { ChatImageViewer } from "@/components/ai/components/ChatImageViewer";

type EditorDesktop = {
  editorFolder?: string | null;
  openChat?: (id: string | null) => void;
  activeChat?: (id: string | null) => void;
  onOpenChat?: (fn: (id: string | null) => void) => () => void;
  onActiveChat?: (fn: (id: string | null) => void) => () => void;
  setStripWidth?: (width: number) => void;
  onToggleSidebar?: (fn: () => void) => () => void;
  openInEditor?: (folder: string, file?: string, line?: number) => Promise<unknown>;
  openPath?: (path: string) => Promise<unknown>;
  // The editor's Review tab (EditorReviewPage): opened for an answer, and told of a later press
  openReview?: (chat: string, cp: string) => Promise<unknown>;
  onReviewAnswer?: (fn: (d: { chat?: string; cp?: string | null }) => void) => () => void;
};
// classgrid-editor/extension/bridge.js
export const editorDesktop = (): EditorDesktop | undefined => (window as unknown as { classgridDesktop?: EditorDesktop }).classgridDesktop;

export const editorSignedIn = () => {
  try { const t = localStorage.getItem("token"); return !!t && t !== "null"; } catch { return false; }
};

// The editor's folder is the Agent's project, like the open project in Project Mode: its folder project (the same
// one the Classgrid app opened, or a new one) is saved as the open project before the page shows. The Agent panel and
// the chats sidebar both do this, so both list and use the same project.
// The call is automatic (auto: true): a folder whose project the user deleted is not made a project again by itself
// (owner, 2026-12-01: a deleted project kept coming back); `dismissed` is then true and the panel offers to make it
// one again on purpose (`reopen`, the same call without auto).
export function useEditorProject(signedIn: boolean) {
  const folder = editorDesktop()?.editorFolder || null;
  const [ready, setReady] = useState(!folder);
  const [dismissed, setDismissed] = useState(false);
  const [asked, setAsked] = useState(0); // bumped by reopen: the call again, on purpose
  useEffect(() => {
    if (!folder || !signedIn) return;
    let gone = false;
    apiClient.post("/api/ide/projects/local", { localPath: folder, ...(asked ? {} : { auto: true }) })
      .then(({ data }) => {
        if (gone) return;
        if (data?.dismissed) {
          // (the deleted project's id must not stay as the open project)
          try { localStorage.removeItem("cg_project_open"); sessionStorage.removeItem("cg_project_open"); } catch { /* storage blocked */ }
          setDismissed(true);
          return;
        }
        setDismissed(false);
        const p = data?.project;
        if (!p?.id) return;
        try {
          localStorage.setItem("cg_project_open", String(p.id));
          sessionStorage.setItem("cg_project_open", String(p.id));
          // The saved list gets the project as the server says it is (a Mastero project is a cloud project with its copy here)
          remember({ ...p, id: String(p.id), localPath: p.location === "cloud" ? null : p.localPath || folder });
        } catch { /* storage blocked */ }
      })
      .catch(() => { /* the page still opens */ })
      .finally(() => { if (!gone) setReady(true); });
    return () => { gone = true; };
  }, [folder, signedIn, asked]);
  const reopen = useCallback(() => setAsked((n) => n + 1), []);
  return { ready, dismissed, folder, reopen };
}

/** Classgrid Code's folder had its project deleted: the Agent is not on it until the user makes it a project again */
function DeletedFolderNotice({ folder, onReopen }: { folder: string | null; onReopen: () => void }) {
  const name = String(folder || "").split(/[\\/]/).filter(Boolean).pop() || "This folder";
  return (
    <div className="h-[100dvh] flex items-center justify-center bg-background p-6 text-center">
      <div className="max-w-[280px] space-y-3">
        <p className="text-[15px] font-medium text-foreground">{name} isn't a project now</p>
        <p className="text-[13px] leading-relaxed text-muted-foreground">You deleted its project, so the Agent isn't working on this folder. It won't come back by itself.</p>
        <Button size="sm" onClick={onReopen}>Use this folder as a project</Button>
      </div>
    </div>
  );
}

export function EditorPanelPage() {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    // (not while a big window like the AI Hub has the page cover the whole window: the panel keeps its own width, so
    // the chat behind the AI Hub stays as it is instead of being laid out window-wide and cut off)
    const onResize = () => { if (!document.documentElement.classList.contains("cg-want-cover")) setWidth(window.innerWidth); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const signedIn = editorSignedIn();
  const { ready, dismissed, folder: editorFolder, reopen } = useEditorProject(signedIn);

  // A chat picked in the chats sidebar on the left edge opens here, and the chat shown here is marked there
  const navigate = useNavigate();
  const { sessionId } = useParams();
  useEffect(() => editorDesktop()?.onOpenChat?.((id) => {
    navigate(id ? `/editor/project/${id}` : "/editor/project");
    if (!id) window.dispatchEvent(new Event("agent:new-chat"));
  }), [navigate]);
  useEffect(() => { editorDesktop()?.activeChat?.(sessionId || null); }, [sessionId]);
  // A file name clicked in the chat (a step, a link, Files Changed) opens in this editor at its line; a folder or a
  // full path outside the project opens where it is
  useEffect(() => {
    const onOpenFile = (e: Event) => {
      const detail = (e as CustomEvent<{ path?: string; startLine?: number; folder?: boolean }>).detail;
      const d = editorDesktop();
      const path = String(detail?.path || "").trim();
      if (!d || !path) return;
      // (a full path, like C:\\x\\y.ts, opens as it is; a project path opens from the folder open in the editor)
      const full = /^[a-z]:[\\/]/i.test(path);
      const folder = d.editorFolder || "";
      if (full || !folder) { d.openPath?.(path); return; }
      if (detail?.folder) { d.openPath?.(`${folder.replace(/[\\/]+$/, "")}/${path}`); return; }
      d.openInEditor?.(folder, path, detail?.startLine);
    };
    window.addEventListener(OPEN_PROJECT_FILE_EVENT, onOpenFile);
    return () => window.removeEventListener(OPEN_PROJECT_FILE_EVENT, onOpenFile);
  }, []);
  // "Review" under an answer: the editor's Review tab, the same Review as the app's Studio (like the Settings tab)
  useEffect(() => {
    const onReview = (e: Event) => {
      const d = (e as CustomEvent<{ sessionId?: string; checkpoint?: string; mode?: string }>).detail;
      if (d?.mode === "review" && d.sessionId && d.checkpoint) editorDesktop()?.openReview?.(d.sessionId, d.checkpoint);
    };
    window.addEventListener(REVIEW_CHECKPOINT_EVENT, onReview);
    return () => window.removeEventListener(REVIEW_CHECKPOINT_EVENT, onReview);
  }, []);
  // The chat search (the chats sidebar's search box, or Ctrl+K): Studio's search, in the middle of the whole window
  // like the AI Hub (the left sidebar is too narrow for it)
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const open = () => setSearchOpen(true);
    window.addEventListener("agent:open-search-palette", open);
    return () => window.removeEventListener("agent:open-search-palette", open);
  }, []);

  if (!signedIn) {
    return (
      <div className="h-[100dvh] flex items-center justify-center bg-background p-6 text-center">
        <div className="max-w-[260px] space-y-2">
          <p className="text-[15px] font-medium text-foreground">Open your project from Classgrid</p>
          <p className="text-[13px] leading-relaxed text-muted-foreground">Sign in to the Classgrid app and open this project from Project. Your Agent shows up here, already signed in.</p>
        </div>
      </div>
    );
  }
  if (!ready) return <div className="cg-editor-panel h-[100dvh] bg-background" />;
  if (dismissed) return <DeletedFolderNotice folder={editorFolder} onReopen={reopen} />;
  // The editor's folder project, saved by useEditorProject before the page shows (the review window needs its id for
  // an answer the editor kept no copies of, which is on the server)
  const projectId = (() => { try { return sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open"); } catch { return null; } })();
  return (
    <div className="cg-editor-panel h-[100dvh] bg-background">
      <AskAiPanel open onOpenChange={() => {}} variant="overlay" hideClearChat overlayWidth={width} />
      {/* (a picture opened from the chat: the image viewer over the panel, as in Studio) */}
      <ChatImageViewer />
      {/* "Undo" under an answer asks here and puts the files back ("Review" opens the editor's Review tab above) */}
      <StudioReviewModal projectId={projectId} />
      <StudioSearchPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        initialKind="conversations"
        fileIcon={(name) => <FileBadge name={name} />}
        onOpenChat={(id) => navigate(`/editor/project/${id}`)}
        inPanel
      />
    </div>
  );
}
