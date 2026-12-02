// Links in the desktop app: a click on a link NEVER loads the app again and never takes the app's window somewhere else.
//
// The app has two ways to go to another page: its own router (the page changes at once) and a full page load (the
// window throws everything away and starts the app from nothing). In the desktop app a full page load shows the
// welcome screen again, about 7 seconds each time, and the window forgets what was open in it: on 2026-12-02 one
// such load, from a link to the owner's own localhost site, left his chat without its open project, and the AI then
// worked in the project's online copy instead of on his computer. He had said it many times that day: "when I open a
// link it reloads the full window... fix all types of link".
//
// So in the desktop app EVERY click on a link is decided here (app/router.tsx listens for all of them), and none of
// the answers is "let the window load it":
//
//   a page of the app itself          "/agent/settings", "http://localhost:<the app's port>/c/studio/..."
//                                     -> the router moves there in place (kind "page")
//   a file or a server path on the    "/files/report.pdf", "/uploads/a.png", "/api/..."
//   app's own address                 -> the user's own browser (kind "outside"). The app's address answers every
//                                        unknown path with the app itself, so loading it here would only start the
//                                        app again
//   another website, written as a     "https://github.com/...", "http://localhost:3000", "https://api.classgrid.in/..."
//   plain link (no new-window mark)   -> opened as a new window request (kind "window"): the app's main process then
//                                        sends a website to the user's browser and keeps a Classgrid sign-in pop-up
//                                        as a small window (desktop/main.js), and this window stays where it is
//   a link that already asks for a    target="_blank" (every web link in an AI answer is written this way)
//   new window                        -> left alone: it reaches the main process the same way by itself
//   a jump inside the page, a         "#section-2", <a download>, a mention in the message box, mailto: and other
//   download, text being typed,       non-web links
//   a mail or phone link              -> left alone: none of them loads a page in this window
//
// Only in the desktop app (the website keeps its page loads; Classgrid Code's panel has its own way to open Settings).

type Go = (to: string, options?: { replace?: boolean }) => void;

/** The desktop app (not Classgrid Code's panel, not the website). */
export const IN_APP_MOVES = import.meta.env.VITE_DESKTOP === "1" && import.meta.env.VITE_EDITOR !== "1";

let go: Go | null = null;

/** The router's own way to move, given by the app once its router is up (app/router.tsx). */
export function setAppNavigate(fn: Go | null) {
  go = fn;
}

/** Opens a page of the app. In the desktop app the page changes in place; everywhere else it is a page load, as before. */
export function appNavigate(to: string, options?: { replace?: boolean }) {
  if (IN_APP_MOVES && go) {
    go(to, options);
    return;
  }
  if (options?.replace) window.location.replace(to);
  else window.location.assign(to);
}

/** What is known of a clicked link. */
export type ClickedLink = {
  /** the address as written in the link ("/agent/settings", "#top", "https://...") */
  href: string;
  /** the address as the browser reads it */
  url: URL;
  /** the page's own origin */
  origin: string;
  target?: string | null;
  download?: boolean;
  /** the link sits in a text the person is typing in (a mention in the message box) */
  editable?: boolean;
};

/** What a click on a link does in the desktop app (null: nothing is done here, the link does not load a page in this window). */
export type LinkMove =
  | { kind: "page"; to: string }
  | { kind: "outside"; url: string }
  | { kind: "window"; url: string }
  | null;

// Addresses on the app's own address that are not pages of the app: the server's own routes and files
const NOT_A_PAGE = /^\/(api|uploads|assets|static|__file)(\/|$)|^\/[^?#]*\.[a-z0-9]{2,5}$/i;
// A link that asks for another window already (anything but this window or its frames' parents)
const OWN_WINDOW = new Set(["", "_self", "_top", "_parent"]);

/** Where a click on this link goes in the desktop app (see the table at the top of this file). */
export function linkMove(link: ClickedLink): LinkMove {
  const raw = String(link.href || "").trim();
  if (!raw || raw.startsWith("#")) return null;
  if (link.download || link.editable) return null;
  if (!OWN_WINDOW.has(String(link.target || "").toLowerCase())) return null; // a new window: the main process decides
  if (!/^https?:$/.test(link.url.protocol)) return null; // mailto:, tel:, blob: and the like
  if (link.url.origin !== link.origin) return { kind: "window", url: link.url.href };
  if (NOT_A_PAGE.test(link.url.pathname)) return { kind: "outside", url: link.url.href };
  return { kind: "page", to: `${link.url.pathname}${link.url.search}${link.url.hash}` };
}

/**
 * The address inside the app a clicked link leads to ("/agent/settings?section=billing"), or null when it is not a
 * page of the app. (linkMove says what happens to the other links.)
 */
export function inAppPathOf(link: ClickedLink): string | null {
  const move = linkMove(link);
  return move?.kind === "page" ? move.to : null;
}

type DesktopBridge = { openExternal?: (url: string) => unknown };

/**
 * Carries out a link's move. True when the click was taken care of here (the caller then stops the browser from
 * loading the link); false when the link is left to do what it does by itself.
 */
export function followLink(move: LinkMove): boolean {
  if (!move) return false;
  if (move.kind === "page") {
    appNavigate(move.to);
    return true;
  }
  if (move.kind === "outside") {
    const desktop = (window as unknown as { classgridDesktop?: DesktopBridge }).classgridDesktop;
    if (desktop?.openExternal) desktop.openExternal(move.url);
    else window.open(move.url, "_blank", "noopener,noreferrer");
    return true;
  }
  // (a new window request: desktop/main.js sends a website to the user's browser)
  window.open(move.url, "_blank", "noopener,noreferrer");
  return true;
}
