// The icon strip dragged away beside the chat (AgentSidebar.tsx; owner, 2026-12-22): the choice is kept on this
// computer and a refresh keeps it ("that hide and the top hide too do not stay after a refresh ... why is the hide
// not saved locally, so a refresh does not kill it").
//
// The first build did save it, and a refresh still brought the strip back: the chat list always starts OPEN when
// the page loads (marketing_ui/sidebar.tsx, defaultOpen), and an open chat list brings the strip back with it. So
// the page that was left with the strip away starts with the chat list closed (DashboardLayout.tsx reads this).
// Only that: a chat list the person merely closed still starts open, as it always has.

export const STRIP_HIDDEN_KEY = "cg_strip_hidden";

export const stripHiddenSaved = (): boolean => {
  try { return import.meta.env.VITE_EDITOR !== "1" && localStorage.getItem(STRIP_HIDDEN_KEY) === "1"; } catch { return false; }
};

export const saveStripHidden = (hidden: boolean): void => {
  try { localStorage.setItem(STRIP_HIDDEN_KEY, hidden ? "1" : "0"); } catch { /* storage blocked: kept for this visit only */ }
};
