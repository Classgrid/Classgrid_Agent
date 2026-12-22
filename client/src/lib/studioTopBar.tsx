// Studio's chat: the top bar (the sidebar button, "project / chat" and the chat's buttons) can be
// hidden, so the chat takes the whole height (owner, 2026-12-22, with the icon as a picture: "that SVG icon goes
// up where open project, the three dot button etc. are ... by clicking it hides that top stuck bar ... two buttons
// floating at the right corner stay: that SVG to bring the top bar back, and the right sidebar's").
//
// The button is on the bar, beside the chat's buttons (StudioModePage.tsx). While the bar is hidden <html> carries
// data-cg-topbar="off" and the styles take the bar's parts away (chat-dark.css, section 17); the button and the right
// pane's button stay, floating at the chat's top right corner, and the left sidebar's button stays at the top left
// ("why you removed our left sidebar button, it stays as it is"). The choice is kept on this computer.
//
// The website and the desktop app (owner, the same day: "build desktop app test app too"); Classgrid Code's panel
// has its own header and none of this.

export const TOP_BAR_HIDES = import.meta.env.VITE_EDITOR !== "1";

const KEY = "cg_studio_topbar_hidden";
export const topBarHiddenSaved = (): boolean => {
  try { return TOP_BAR_HIDES && localStorage.getItem(KEY) === "1"; } catch { return false; }
};
export const saveTopBarHidden = (hidden: boolean): void => {
  try { localStorage.setItem(KEY, hidden ? "1" : "0"); } catch { /* storage blocked: kept for this visit only */ }
};

/** The owner's icon: two lines with an arrow head above and one below */
export function TopBarIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M9.5 5.5 12 3l2.5 2.5" />
      <path d="M5 10h14" />
      <path d="M5 14h14" />
      <path d="M9.5 18.5 12 21l2.5-2.5" />
    </svg>
  );
}
