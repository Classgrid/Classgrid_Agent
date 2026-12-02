// Moving to another page of the app WITHOUT loading the app again (the desktop app).
//
// The app has two ways to go to another page: its own router (the page changes at once) and a full page load (the
// window throws everything away and starts the app from nothing). In the desktop app a full page load shows the
// welcome screen again, about 7 seconds each time (owner's recording, 2026-12-02: "why is it reloading... it happens
// many, many times"). Two things did a full page load for a page of the app itself:
//   - every button that opens Settings from the chat (Usage, Billing, Upgrade, Buy credits: lib/settingsPath.ts);
//   - a plain link to one of the app's own pages, like a link in an AI answer written as "/agent/settings".
// Both now go through the router. Only in the desktop app (the website keeps its page loads; Classgrid Code's panel
// has its own way to open Settings).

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

// Addresses that are not pages of the app: the server's own routes and files
const NOT_A_PAGE = /^\/(api|uploads|assets|static)(\/|$)|^\/[^?#]*\.[a-z0-9]{2,5}$/i;

/**
 * The address inside the app a clicked link leads to ("/agent/settings?section=billing"), or null when the click
 * must be left alone: another website, a new tab, a download, a file or a server route, a jump inside the same page.
 */
export function inAppPathOf(link: ClickedLink): string | null {
  const raw = String(link.href || "").trim();
  if (!raw || raw.startsWith("#")) return null;
  if (link.download || link.editable) return null;
  if (link.target && link.target !== "_self") return null;
  if (link.url.origin !== link.origin) return null;
  if (!/^https?:$/.test(link.url.protocol)) return null;
  if (NOT_A_PAGE.test(link.url.pathname)) return null;
  return `${link.url.pathname}${link.url.search}${link.url.hash}`;
}
