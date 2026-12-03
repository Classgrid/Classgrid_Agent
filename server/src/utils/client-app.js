// Which app sent a request: the website (chat.classgrid.in in a browser, or the Classgrid phone app) or the Classgrid desktop app.
// Folder projects (location "local", a folder on the user's computer) and their chats, groups and folder paths are
// shown only in the desktop app. The desktop app's screens are served from http://localhost:47821 (or CG_PORT), and
// its main process and built-in editor send no Origin or another one, so only a known website origin counts as the
// website. Everything else is treated as the desktop app: hiding a folder project from the desktop app is worse than
// showing one.
const WEBSITE_ORIGINS = new Set([
  "https://classgrid.in",
  "https://classgridplatform.vercel.app",
  "https://nikhil.quantumchem.site",
]);
const CLASSGRID_SUBDOMAIN = /^https:\/\/[a-z0-9-]+\.classgrid\.in$/; // chat., www., api., tenant portals

export const isWebsiteOrigin = (origin) => {
  const o = String(origin || "").toLowerCase().replace(/\/$/, "");
  return WEBSITE_ORIGINS.has(o) || CLASSGRID_SUBDOMAIN.test(o);
};

// The Classgrid phone app (X-Platform-App: android / ios, sent with every request from src/api/client.ts) is not a
// browser, so it has no website origin, but like the website it can never reach a folder on the user's computer:
// it sees the same chats and projects as the website (a cloud project's chats listed, folder projects left out).
// It uploads files instead of sending data: pictures, so the website's rule on those fits it too.
export const isPhoneApp = (req) => {
  const app = String(req?.headers?.["x-platform-app"] || "").toLowerCase();
  return app === "android" || app === "ios";
};

// The website run on a developer's own computer (vite dev, client/vite.config.js: port 5173, or 5180 as the owner
// runs it) is the website too. Its pages ask the live server directly (client/.env.local names api.classgrid.in),
// so their origin is http://localhost:<port>; taken for the desktop app, the local site was sent the desktop app's
// chat lists while a chat started there was filed as a website chat, so a new chat never showed in its own sidebar
// (owner, 2026-12-03: "why that four dot is late"). The desktop app's own pages are on other ports (47821, or
// CG_PORT), so they are not touched.
// Only for telling the two apps apart: NOT in isWebsiteOrigin above, which also decides where a password reset link
// may point (auth.controller.js resetLinkBase) and must name Classgrid's real sites only.
const LOCAL_WEBSITE_ORIGINS = new Set(["http://localhost:5173", "http://localhost:5180", "http://127.0.0.1:5173", "http://127.0.0.1:5180"]);
const isLocalWebsiteOrigin = (origin) => LOCAL_WEBSITE_ORIGINS.has(String(origin || "").toLowerCase().replace(/\/$/, ""));

export const isWebsite = (req) => isWebsiteOrigin(req?.headers?.origin) || isLocalWebsiteOrigin(req?.headers?.origin) || isPhoneApp(req);
