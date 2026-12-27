// "Open in the Classgrid app": on an Android phone that already has the Classgrid app, the website shows one small
// bar that opens the same chat in the app (owner, 2026-12-27). It shows only when the browser says the app is
// installed (navigator.getInstalledRelatedApps: Chrome on Android), so nobody without the app ever sees it.
// What that check needs: "related_applications" in public/site.webmanifest, and in the phone app the
// "asset_statements" entry that names this website (classgrid-mobile: AndroidManifest.xml and res/values/strings.xml).
// The link is an Android intent for the app's package: the app's own link filter opens it (a chat, or the chat home).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

const APP_PACKAGE = "com.classgrid.mobile";
const APP_HOST = "chat.classgrid.in";
const DISMISSED_KEY = "cg-open-in-app-dismissed";
const CHAT_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

type RelatedApp = { platform?: string; id?: string };

/** The app's link for the page that is open: the chat when the address has one, the chat home otherwise. */
function appLink(): string {
  const chatId = window.location.pathname.match(CHAT_ID)?.[0];
  const path = chatId ? `/c/${chatId}` : "/c";
  // (if Android cannot open it after all, the browser stays on this page)
  const fallback = encodeURIComponent(window.location.href);
  return `intent://${APP_HOST}${path}#Intent;scheme=https;package=${APP_PACKAGE};S.browser_fallback_url=${fallback};end`;
}

function wasDismissed(): boolean {
  try { return sessionStorage.getItem(DISMISSED_KEY) === "1"; } catch { return false; }
}

export function OpenInAppBar() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (wasDismissed() || !/Android/i.test(navigator.userAgent)) return;
    const ask = (navigator as Navigator & { getInstalledRelatedApps?: () => Promise<RelatedApp[]> }).getInstalledRelatedApps;
    if (typeof ask !== "function") return;
    let gone = false;
    ask.call(navigator)
      .then((apps) => { if (!gone && apps.some((a) => a.id === APP_PACKAGE)) setShow(true); })
      .catch(() => {});
    return () => { gone = true; };
  }, []);

  if (!show) return null;

  const dismiss = () => {
    try { sessionStorage.setItem(DISMISSED_KEY, "1"); } catch { /* (private mode: it just shows again next time) */ }
    setShow(false);
  };

  return createPortal(
    <div className="fixed inset-x-0 top-14 z-[60] flex justify-center px-3 pointer-events-none">
      <div className="pointer-events-auto flex items-center gap-1 max-w-full rounded-full border border-border bg-card text-foreground shadow-md pl-4 pr-1 py-1">
        <span className="min-w-0 truncate text-[13px]">Open in the Classgrid app</span>
        <a href={appLink()} className="shrink-0 ml-2 h-8 px-3 inline-flex items-center rounded-full bg-foreground text-background text-[13px] font-medium">
          Open
        </a>
        <button type="button" onClick={dismiss} aria-label="Close" className="shrink-0 size-8 inline-flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground cursor-pointer">
          <X size={16} />
        </button>
      </div>
    </div>,
    document.body,
  );
}
