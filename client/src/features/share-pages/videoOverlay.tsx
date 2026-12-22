// A video the AI made, opened from its card in the chat, plays OVER the chat: the chat stays as it is underneath,
// and the video's X (or Esc, or the browser's Back) shows it again exactly as it was left (owner, 2026-12-22: "when
// I open the video player and click the close button the whole page refreshes, why does the page not stay").
//
// Until that day the card went to the video's own page (/p/<id>). That is another screen of the app, so the chat's
// screen was put away, and coming back built it again from nothing: the chat loaded again, its place in the
// conversation and whatever was open in it were gone. Nothing was reloaded by the browser; it only looked like it.
//
// How it is kept simple: the video being shown is written in the browser's own history entry (state.cgVideoOver),
// at the SAME address as the chat. Opening adds such an entry; closing steps back over it. So the address the chat
// reads never changes, the browser's Back and Forward close and reopen the video, a refresh keeps it open, and a
// move to another screen of the app (the video's "Chat" button, a copy of it) leaves it behind by itself.
// The video's own page (/p/<id>) stays for a link opened from outside, a new tab, and a person who is not signed in.
import { useEffect, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { useCurrentUser } from "@/features/auth/queries/useCurrentUser";
import { SharePageView } from "./SharePageView";

const MARK = "cgVideoOver";
const BODY_MARK = "cg-video-over";

const inHistory = (): string | null => {
  try {
    const id = (window.history.state as Record<string, unknown> | null)?.[MARK];
    return typeof id === "string" && id ? id : null;
  } catch { return null; }
};

let shown: string | null = typeof window === "undefined" ? null : inHistory();
const watchers = new Set<() => void>();
const show = (id: string | null) => {
  if (id === shown) return;
  shown = id;
  watchers.forEach((tell) => tell());
};
const watch = (tell: () => void) => { watchers.add(tell); return () => { watchers.delete(tell); }; };

/** Opens the video over the screen that is open now. */
export function openVideoOver(id: string): void {
  if (!id || shown === id) return;
  // (the router's own notes of this entry are kept, so it still knows where in the history it is)
  try { window.history.pushState({ ...((window.history.state as object | null) || {}), [MARK]: id }, "", window.location.href); } catch { /* history blocked: shown without an entry of its own */ }
  show(id);
}

/** Closes it: back over the entry made at opening (the screen under it was never left). */
export function closeVideoOver(): void {
  if (inHistory()) window.history.back();
  else show(null);
}

/** Once in the app, inside the router: draws the video that is open, over everything of the app's own screen. */
export function VideoOverlayHost() {
  const id = useSyncExternalStore(watch, () => shown, () => null);
  const location = useLocation();
  const { data: user } = useCurrentUser();

  // The video shown is the one this history entry names: read again after the browser's Back or Forward, and after
  // the app moved to another screen (that new entry names none)
  useEffect(() => {
    const read = () => show(inHistory());
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  useEffect(() => { show(inHistory()); }, [location.key, location.pathname]);

  const open = !!id && !!user;
  // (the icon strip is drawn outside the app's own layer: it steps aside while the video covers the screen)
  useEffect(() => {
    document.body.classList.toggle(BODY_MARK, open);
    return () => document.body.classList.remove(BODY_MARK);
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[46] overflow-auto bg-background" role="dialog" aria-modal="true" aria-label="Video">
      <SharePageView key={id} id={id} onClose={closeVideoOver} />
    </div>
  );
}
