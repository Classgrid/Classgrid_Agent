// A shared link opened by a signed-out visitor (a published page chat.classgrid.in/p/<id>, a doc
// chat.classgrid.in/docs/<id>) is opened once they have signed in. Password, email code, Google and GitHub sign-in all
// finish on "/", which opened the chat, so the person had to go back and press the link again (owner, 2026-12-25).
// The link is kept in this tab's sessionStorage (the same way as the consent page's, features/oauth/lib/oauthReturn.ts)
// and RequireAuth opens it after the sign-in.

const STORAGE_KEY = "cg_after_sign_in";
// A link asked for long ago is not opened out of the blue after a later sign-in in the same tab
const MAX_AGE_MS = 60 * 60 * 1000;

// Only a shared page or doc of ours, as a same-site path (never "//host", a full URL or any other page)
export function isSharedLinkPath(value: unknown): value is string {
  return typeof value === "string"
    && value.length <= 2048
    && /^\/(?:p|docs)\/[A-Za-z0-9_-]+(?:[?#].*)?$/.test(value);
}

export function rememberAfterSignIn(pathWithSearch: unknown, now: number = Date.now()) {
  if (!isSharedLinkPath(pathWithSearch)) return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ path: pathWithSearch, at: now }));
  } catch {
    // storage blocked: the sign-in ends on the chat, as before
  }
}

// The saved link, or null. Read-only (safe to call while rendering): RequireAuth clears it when it opens the link.
export function peekAfterSignIn(now: number = Date.now()): string | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved.at !== "number" || now - saved.at > MAX_AGE_MS) return null;
    return isSharedLinkPath(saved.path) ? saved.path : null;
  } catch {
    return null;
  }
}

export function clearAfterSignIn() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage blocked: nothing was saved
  }
}
