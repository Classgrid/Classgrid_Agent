// Classgrid desktop app. Our screens (client/, built into ./app) are served from this computer at
// http://localhost:47821 and talk to the live backend (api.classgrid.in). A fixed port keeps the login saved.
// (Notification: the Windows notification of "cg:notify" below. It was missing from this line from the day that
// handler was added, 2026-11-04, so `new Notification` threw inside its try and no notification ever reached Windows:
// only the page's sound was heard, and Windows' notification list never had Classgrid in it. Owner, 2026-12-14.)
const { app, BrowserWindow, shell, Menu, ipcMain, dialog, Notification } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

// A log line written after the terminal that started the app has closed (the test copy, started from a terminal)
// fails with EPIPE, and with nobody listening that was an uncaught error: a "JavaScript error in the main process"
// box at every logged step. A closed log pipe is not a fault of the app: it is ignored. Any other write error is
// ignored too (there is nowhere left to report it). Owner, 2026-12-25.
for (const stream of [process.stdout, process.stderr]) {
  try { stream?.on("error", () => {}); } catch { /* no such stream in this start */ }
}

const runner = require("./runner");
const codeEditor = require("./codeeditor");
const terminal = require("./terminal"); // the user's own terminals in Studio's Terminal tab
const browser = require("./browser");
const chats = require("./chats");
const uploads = require("./uploads");
const memory = require("./memory");
const editors = require("./editors"); // the Classgrid extension in VS Code, Cursor, Windsurf, VSCodium
const remotepc = require("./remotepc"); // Remote PC: the tray, keeping the computer awake while the AI works, its settings

// The release's start test (scripts/release.mjs): started with --smoke-test, the packed app ends here with code 0
// once every part above has loaded. A part left out of the installer (electron-builder.yml lists the files one by
// one) throws before this line, so the release stops before anything is uploaded. 1.0.14 shipped without editors.js
// and died at start on every computer (2026-11-12).
if (process.argv.includes("--smoke-test")) app.exit(0);

const PORT = Number(process.env.CG_PORT) || 47821; // CG_PORT: a second copy while testing
const APP_URL = `http://localhost:${PORT}`;
const APP_DIR = path.join(__dirname, "app");
const OUR_HOSTS = new Set(["api.classgrid.in"]); // (the app's own localhost address is told apart by its port: isOurs)

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
  ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".webm": "video/webm", ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".webmanifest": "application/manifest+json",
};

// index.html with the welcome screen (splash/) at the top of the page. The app's own script waits until the welcome
// screen has played (window.cgStartApp; it is preloaded meanwhile), and the website's outside styles and payment
// script no longer hold up the first paint, so the window never shows blank.
let pageCache = null;
let pageStamp = 0;
function appPage() {
  // (kept until a new build of the screens lands in app/: then Ctrl+R or F5 loads the new build, without restarting
  // the app or signing in again; owner, 2026-11-29)
  let stamp = 0;
  try { stamp = fs.statSync(path.join(APP_DIR, "index.html")).mtimeMs; } catch { /* no build yet */ }
  if (pageCache && stamp === pageStamp) return pageCache;
  pageStamp = stamp;
  let html = fs.readFileSync(path.join(APP_DIR, "index.html"), "utf8");
  const entry = (html.match(/<script type="module" crossorigin src="([^"]+)"><\/script>/) || [])[1];
  if (entry && fs.existsSync(path.join(APP_DIR, "cg-splash.js"))) {
    html = html.replace(/<script type="module" crossorigin src="[^"]+"><\/script>/, `<link rel="modulepreload" crossorigin href="${entry}">`);
    html = html.replace(/<link\b(?=[^>]*rel="stylesheet")(?=[^>]*href="https:)([^>]*)>/g, `<link$1 media="print" onload="this.media='all'">`);
    html = html.replace(/<script src="(https:[^"]+)"><\/script>/g, `<script async src="$1"></script>`);
    const start = `<script>window.cgStartApp=function(){if(window.cgAppStarted)return;window.cgAppStarted=1;var s=document.createElement("script");s.type="module";s.crossOrigin="anonymous";s.src=${JSON.stringify(entry)};document.head.appendChild(s)};`
      + `setTimeout(function(){if(!window.cgSplashOn){window.cgStartApp();var s=document.getElementById("cg-splash");if(s)s.remove()}},10000)</script>`;
    const splash = fs.readFileSync(path.join(__dirname, "splash", "splash.html"), "utf8");
    html = html.replace(/<body([^>]*)>/, `<body$1>\n${splash}${start}<script src="/cg-splash.js?v=${fs.statSync(path.join(APP_DIR, "cg-splash.js")).mtimeMs | 0}"></script>`);
  }
  return (pageCache = html);
}

// Files on this computer shown in Studio's tabs (the PDF viewer, pictures, sheets, text): our screens ask for them at
// /__file/<secret>/<path>. The secret is new each time the app starts, so other pages can't read files this way.
const FILE_PREFIX = `/__file/${require("node:crypto").randomBytes(16).toString("hex")}/`;
const FILE_MIME = { ...MIME, ".pdf": "application/pdf", ".bmp": "image/bmp", ".wav": "audio/wav", ".ogg": "audio/ogg", ".mov": "video/quicktime" };
function serveLocalFile(req, res) {
  let full;
  try { full = path.resolve(decodeURIComponent(new URL(req.url, APP_URL).pathname.slice(FILE_PREFIX.length))); } catch { res.writeHead(400); return res.end(); }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": FILE_MIME[path.extname(full).toLowerCase()] || "application/octet-stream", "Content-Length": st.size, "Cache-Control": "no-store" });
    fs.createReadStream(full).pipe(res);
  });
}

// "Export as PDF" (a file's menu in Studio's Files tab): the page our screens made for the open file is handed to the
// window that prints it at /__pdf/<secret>/<id>, on the app's own address, so its styles, fonts and pictures load as
// they do in the app. The secret is new each time the app starts, a page is there only while it is being printed,
// and nothing in it may run (script-src 'none').
const PDF_PREFIX = `/__pdf/${require("node:crypto").randomBytes(16).toString("hex")}/`;
const pdfPages = new Map();
function servePdfPage(req, res) {
  let html;
  try { html = pdfPages.get(new URL(req.url, APP_URL).pathname.slice(PDF_PREFIX.length)); } catch { html = undefined; }
  if (html === undefined) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-store", "Content-Security-Policy": "script-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'self'" });
  res.end(html);
}

// Serves ./app; any path that isn't a file gets index.html (the screens do their own routing)
function startScreenServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.url.startsWith(FILE_PREFIX)) return serveLocalFile(req, res);
      if (req.url.startsWith(PDF_PREFIX)) return servePdfPage(req, res);
      let urlPath;
      try { urlPath = decodeURIComponent(new URL(req.url, APP_URL).pathname); } catch { urlPath = "/"; }
      let file = path.normalize(path.join(APP_DIR, urlPath));
      if (!file.startsWith(APP_DIR)) { res.writeHead(403); return res.end(); }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(APP_DIR, "index.html");
      if (file === path.join(APP_DIR, "index.html")) {
        res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-cache" });
        return res.end(appPage());
      }
      const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
      res.writeHead(200, { "Content-Type": type, "Cache-Control": file.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable" });
      fs.createReadStream(file).pipe(res);
    });
    server.once("error", reject);
    server.listen(PORT, "127.0.0.1", () => resolve(server));
  });
}

let win = null;

// Where the user was when the app closed (Studio or its Project page, and the open chat): the app opens there again
// instead of a new chat. Login, sign-up and other pages that aren't a place to come back to are not kept.
const lastPlaceFile = () => path.join(app.getPath("userData"), "last-place.json");
// The saved place as a Studio address, or "/" when it is not a place to open on.
// Agent mode is part of Studio (owner, 2026-12-03): Studio is the one mode. A place saved under an Agent address
// (/agent/<chat>, /c/agent/<chat>, /c/<chat>, /superadmin/agent/<chat>, with what follows the chat: schedule/<id>,
// calls/<id>, the query) is still read, and opens the same chat in Studio. Until that day it was dropped and the app
// opened on a new chat. Settings, Profile and Grids also sit under /agent and are not places to open on.
const NOT_A_CHAT = new Set(["settings", "profile", "chat", "agent", "studio", "project"]);
function studioPlace(p) {
  if (typeof p !== "string") return "/";
  // A Studio place already: the app never opens on Grids or another page
  if (/^\/(c|superadmin)\/(studio|project)(\/|\?|$)/.test(p)) return p;
  const old = p.match(/^\/(superadmin\/agent|c\/agent|agent|c)(?:\/([^/?#]+)((?:\/[^?#]*)?))?\/?(\?[^#]*)?$/);
  if (!old) return "/";
  const [, base, chat = "", rest = "", query = ""] = old;
  if (NOT_A_CHAT.has(chat)) return "/";
  return `${base.startsWith("superadmin") ? "/superadmin/studio" : "/c/studio"}${chat ? `/${chat}${rest.replace(/\/$/, "")}` : ""}${query}`;
}
function lastPlace() {
  try { return studioPlace(JSON.parse(fs.readFileSync(lastPlaceFile(), "utf8")).path); }
  catch { return "/"; }
}
function rememberPlace(url) {
  try {
    const u = new URL(url);
    if (u.origin !== APP_URL) return;
    const where = u.pathname + u.search;
    if (where === "/" || /^\/(login|signin|signup|register|auth|oauth|verify|reset|forgot|logout|offline|public-chat-login|test-full-login|superadmin\/login)/i.test(u.pathname)) return;
    fs.writeFileSync(lastPlaceFile(), JSON.stringify({ path: where, at: Date.now() }));
  } catch { /* not a page of ours */ }
}
// A page of the app itself: the app's own address (localhost on the app's own port), or api.classgrid.in (sign-in and
// plugin pop-ups). Localhost on ANOTHER port is not the app: it is a program on the user's computer, like the dev
// server the AI just started ("Open it here: http://localhost:3000"), and it opens in the user's own browser like any
// other website. Until 1.0.75 every localhost address counted as ours, and one on another port was taken for the old
// built-in editor asking for a new window (the editor was a page on a localhost port then; Classgrid Code is its own
// program now, codeeditor.js). So a click on such a link opened a whole new Classgrid window with the welcome screen,
// once for every click (owner's recording, 2026-12-02: "why is the same thing happening again, many times").
const isOurs = (url) => {
  try {
    const u = new URL(url);
    if (u.hostname === "localhost") return u.protocol === "http:" && Number(u.port) === PORT;
    return OUR_HOSTS.has(u.hostname);
  } catch { return false; }
};

// The window buttons' colours, the same as our top bar (Studio's greys)
// (light #efefea since 2026-12-01, with the light side panels' new grey; it was #f8f8f4)
const TITLE_BAR = { dark: { color: "#181818", symbolColor: "#ffffff" }, light: { color: "#efefea", symbolColor: "#000000" } };
// ...and the welcome screen's (splash/), which every window opens with
const SPLASH_BAR = { dark: { color: "#000000", symbolColor: "#ffffff" }, light: { color: "#ffffff", symbolColor: "#000000" } };

const appWindowOptions = () => ({
  minWidth: 900,
  minHeight: 600,
  title: "Classgrid",
  backgroundColor: "#000000",
  icon: path.join(__dirname, "build", "icon.png"),
  autoHideMenuBar: true,
  // No Windows title bar: our own top bar (client/src/main.tsx) sits in that row, with the window buttons on its right
  titleBarStyle: "hidden",
  titleBarOverlay: { ...SPLASH_BAR.dark, height: 40 },
  // backgroundThrottling off: voice mode keeps listening, sending and playing with the window minimized or behind
  // another (Chromium otherwise slows the timers and audio work of a hidden window)
  webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
});
// (Here stood the handling of the old built-in editor's pages: editorFolder, editorLinks and openAppWindow. That
// editor was a page on a localhost port inside this window, and its "New Window" and "Open Folder" were caught by
// their localhost address. Classgrid Code is its own program now and no page of this app is on another localhost
// port, so the only thing they still caught was the user's own localhost links: see isOurs above. Taken out
// 2026-12-02.)

// The "Classgrid Code" icon runs the app with --code: the app's window stays hidden, Classgrid Code opens signed in with
// the app's login (one login for both), then the app closes. Not signed in yet: the app's window shows to sign in first,
// and Classgrid Code opens once the user has signed in.
let codeOnly = process.argv.includes("--code");
let codeWaiting = codeOnly;
function showMain() {
  codeOnly = false;
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}
async function startCodeEditor() {
  if (!codeEditor.hasLogin()) { codeWaiting = true; return showMain(); }
  codeWaiting = false;
  try { await codeEditor.start(); }
  catch (err) { showMain(); dialog.showMessageBox(win, { type: "error", title: "Classgrid Code", message: "Classgrid Code didn't start.", detail: String(err.message || err) }); return; }
  if (codeOnly) setTimeout(() => { if (codeOnly) app.quit(); }, 1000);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    show: false, // shown once the welcome screen has painted (no blank window)
    ...appWindowOptions(),
  });

  // Our pages stay in the app; other websites open in the user's own browser. Pop-ups (plugin logins) stay as
  // child windows so they can tell the app when the login is done.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "about:blank" || isOurs(url)) return { action: "allow", overrideBrowserWindowOptions: { width: 600, height: 720, autoHideMenuBar: true } };
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    // Google / GitHub sign-in: Google blocks its login inside apps, so it runs in the user's own browser. It is marked
    // desktop=1 and comes back through a classgrid://login link with a one-time code (see handleDeepLink).
    if (/^https:\/\/api\.classgrid\.in\/api\/auth\/(chat\/)?(google|github)\b/.test(url)) {
      e.preventDefault();
      const u = new URL(url);
      u.searchParams.set("host", "chat.classgrid.in");
      u.searchParams.set("desktop", "1");
      shell.openExternal(u.href);
      return;
    }
    if (!isOurs(url)) { e.preventDefault(); shell.openExternal(url); }
  });
  // No floating reCAPTCHA badge in the app window
  win.webContents.on("dom-ready", () => { win.webContents.insertCSS(".grecaptcha-badge { visibility: hidden !important; }").catch(() => {}); });
  // Back / forward / reload keys (the app has no menu bar)
  win.webContents.on("before-input-event", (e, input) => {
    if (input.type !== "keyDown") return;
    // Typing in the built-in code editor (an inner frame): its own keys win (Ctrl+R there is "Open Recent")
    const frame = win.webContents.focusedFrame;
    if (frame && frame !== win.webContents.mainFrame) return;
    const nav = win.webContents.navigationHistory;
    if (input.alt && input.key === "ArrowLeft" && nav.canGoBack()) { nav.goBack(); e.preventDefault(); }
    else if (input.alt && input.key === "ArrowRight" && nav.canGoForward()) { nav.goForward(); e.preventDefault(); }
    else if (input.key === "F5" || (input.control && input.key.toLowerCase() === "r")) { win.loadURL(APP_URL); e.preventDefault(); }
  });
  win.webContents.on("did-fail-load", (_e, code, _desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3) win.loadFile(path.join(__dirname, "offline.html"));
  });
  // The welcome screen is at the top of the page, so the window can show as soon as the page is read (the black
  // background matches it). ready-to-show comes too late here.
  // (started by Windows at sign-in, Remote PC's "Start Classgrid with Windows": no window, the tray only)
  const hidden = remotepc.startHidden();
  if (hidden) remotepc.showInTray();
  win.webContents.once("dom-ready", () => { if (!codeOnly && !hidden) win.show(); });
  setTimeout(() => { if (win && !win.isDestroyed() && !win.isVisible() && !codeOnly && !hidden) win.show(); }, 4000);
  remotepc.attachWindow(win); // the close button hides to the tray (Remote PC), the work goes on
  // (--code: the page sends its login as soon as it starts; none a few seconds after it loaded means the user has to
  // sign in first)
  if (codeOnly) win.webContents.once("did-finish-load", () => setTimeout(() => { if (codeWaiting && !codeEditor.hasLogin()) showMain(); }, 4000));
  browser.attach(win); // the AI's browser (Studio's Browser tab) lives in this window
  win.webContents.on("did-navigate", (_e, url) => rememberPlace(url));
  win.webContents.on("did-navigate-in-page", (_e, url, isMainFrame) => { if (isMainFrame) rememberPlace(url); });
  win.loadURL(APP_URL + lastPlace());
}

ipcMain.on("cg:version", (e) => { e.returnValue = app.getVersion(); });
// Settings > General > Remote PC (remotepc.js)
ipcMain.handle("cg:remotePcSettings", () => remotepc.get());
ipcMain.handle("cg:saveRemotePcSettings", (_e, patch) => remotepc.save(patch || {}));
// Notification settings: one file on this computer, shared with Classgrid Code (%APPDATA%\Classgrid)
const NOTIFY_FILE = path.join(process.env.APPDATA || app.getPath("appData"), "Classgrid", "notification-settings.json");
ipcMain.handle("cg:getNotificationSettings", () => { try { return JSON.parse(fs.readFileSync(NOTIFY_FILE, "utf8")); } catch { return null; } });
// Settings → General: the Classgrid extension in the other code editors on this computer (editors.js)
ipcMain.handle("cg:editorExtension", () => editors.status());
ipcMain.handle("cg:setEditorExtension", (_e, on) => editors.setChoice(!!on));
ipcMain.handle("cg:saveNotificationSettings", (_e, s) => { try { fs.mkdirSync(path.dirname(NOTIFY_FILE), { recursive: true }); fs.writeFileSync(NOTIFY_FILE, JSON.stringify(s && typeof s === "object" ? s : {})); return true; } catch { return false; } });
// A Windows notification from our screens (a Grids message while the window is in the background). The window comes
// forward when the notification is clicked.
ipcMain.handle("cg:notify", (_e, { title, body } = {}) => {
  if (!title || !body) return false;
  try {
    const n = new Notification({ title: String(title), body: String(body) });
    n.on("click", () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
    n.show();
    return true;
  } catch (err) {
    // (said in the log: a silent failure here is how the missing Notification went unseen for weeks)
    console.warn("[notify] the Windows notification could not be shown:", err?.message || err);
    return false;
  }
});
// This computer's own ID (Windows' MachineGuid, the Mac's platform UUID, Linux's machine-id), scrambled so the real
// ID never leaves the computer: with the super admin dashboard's "One free limit per computer" switch on, the free AI
// limit counts per computer, not per account (more accounts on one PC don't give more free usage)
let deviceId;
const machineId = () => {
  const { execFileSync } = require("node:child_process");
  if (process.platform === "win32") {
    const out = execFileSync("reg", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid", "/reg:64"], { encoding: "utf8", windowsHide: true, timeout: 5000 });
    return (out.match(/MachineGuid\s+REG_SZ\s+([\w-]+)/i) || [])[1];
  }
  if (process.platform === "darwin") {
    const out = execFileSync("ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"], { encoding: "utf8", timeout: 5000 });
    return (out.match(/"IOPlatformUUID"\s*=\s*"([\w-]+)"/i) || [])[1];
  }
  for (const f of ["/etc/machine-id", "/var/lib/dbus/machine-id"]) {
    try { const id = fs.readFileSync(f, "utf8").trim(); if (id) return id; } catch { /* the next place */ }
  }
  return undefined;
};
const computerId = () => {
  if (deviceId === undefined) {
    deviceId = null;
    // CG_DEVICE_ID: a second copy while testing (scripts/start.mjs sets it), so the test copy is not the same computer
    // as the app already running: the server would drop one of the two connections otherwise.
    if (process.env.CG_DEVICE_ID) return (deviceId = process.env.CG_DEVICE_ID);
    try {
      const id = machineId();
      if (id) deviceId = require("node:crypto").createHash("sha256").update(`classgrid-device:${id.toLowerCase()}`).digest("hex");
    } catch { /* the ID can't be read: no computer known, so the free limit is per account */ }
  }
  return deviceId;
};
ipcMain.on("cg:deviceId", (e) => { e.returnValue = computerId(); });
// A file on this computer shown in a Studio tab: its address for our screens, and its size
ipcMain.on("cg:fileUrl", (e, file) => { e.returnValue = APP_URL + FILE_PREFIX + encodeURIComponent(path.resolve(String(file || ""))); });
ipcMain.handle("cg:fileInfo", (_e, file) => {
  try { const st = fs.statSync(path.resolve(String(file || ""))); return { exists: true, isFile: st.isFile(), size: st.size, modified: st.mtimeMs }; } catch { return { exists: false }; }
});
// Open it with the computer's own app (documents, sheets, pictures, media; never programs or scripts), or show it in File Explorer
const OPENABLE = /\.(pdf|docx?|xlsx?|xlsm|csv|pptx?|odt|ods|odp|rtf|txt|md|png|jpe?g|gif|webp|bmp|svg|mp3|wav|ogg|m4a|mp4|webm|mov|mkv|avi|zip)$/i;
// (a folder opens in File Explorer: a folder link in the AI's answer)
ipcMain.handle("cg:openPath", (_e, file) => {
  const full = path.resolve(String(file || ""));
  if (!fs.existsSync(full)) return;
  if (OPENABLE.test(full) || fs.statSync(full).isDirectory()) shell.openPath(full);
});
// The folder with the videos of the AI using the browser
ipcMain.handle("cg:openRecordings", () => shell.openPath(require("./recorder").folder()));
ipcMain.handle("cg:showInFolder", (_e, file) => { const full = path.resolve(String(file || "")); if (fs.existsSync(full)) shell.showItemInFolder(full); });
// File Explorer's own icon, as this Windows draws it (the "Show in File Explorer" row of a file's menu). null on a
// computer that has none.
let explorerIcon;
ipcMain.handle("cg:explorerIcon", async () => {
  if (explorerIcon !== undefined) return explorerIcon;
  if (process.platform !== "win32") return (explorerIcon = null);
  try {
    const img = await app.getFileIcon(path.join(process.env.SystemRoot || process.env.windir || "C:\\Windows", "explorer.exe"), { size: "normal" });
    explorerIcon = img.isEmpty() ? null : img.toDataURL();
  } catch { explorerIcon = null; }
  return explorerIcon;
});
// "Export as PDF" (a file's menu in Studio's Files tab; owner, 2026-12-25): Windows' own Save as window first, then
// the page ({ name, html }, made by our screens: client studioFilePdf.ts) is drawn in a window nobody sees and
// printed to the picked file, on A4 with its colours. Returns { file }, { canceled } or { error }.
ipcMain.handle("cg:savePdf", async (_e, req) => {
  const id = require("node:crypto").randomBytes(8).toString("hex");
  let page = null;
  try {
    const html = String(req?.html || "");
    if (!html) return { error: "nothing to print" };
    const safe = `${(String(req?.name || "file").replace(/\.pdf$/i, "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "").slice(0, 150)) || "file"}.pdf`;
    const r = await dialog.showSaveDialog(win, { title: "Export as PDF", buttonLabel: "Export", defaultPath: path.join(app.getPath("downloads"), safe), filters: [{ name: "PDF file", extensions: ["pdf"] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    pdfPages.set(id, html);
    page = new BrowserWindow({ show: false, width: 900, height: 1200, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    page.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    page.webContents.on("will-navigate", (e) => e.preventDefault());
    await page.loadURL(APP_URL + PDF_PREFIX + id);
    // The fonts and the pictures first, 15 seconds at the most: a picture that never comes does not hold the PDF up
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const ready = await Promise.race([
      page.webContents.executeJavaScript(`Promise.all([document.fonts.ready, ...[...document.images].map((i) => (i.complete ? null : new Promise((ok) => { i.addEventListener("load", ok); i.addEventListener("error", ok); })))]).then(() => true)`).then(() => true, () => false),
      wait(15000).then(() => false),
    ]);
    if (!ready) await wait(1200);
    const pdf = await page.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, pageSize: "A4" });
    fs.writeFileSync(r.filePath, pdf);
    return { file: r.filePath };
  } catch (err) {
    return { error: String(err?.message || err) };
  } finally {
    pdfPages.delete(id);
    try { page?.destroy(); } catch { /* already gone */ }
  }
});
// Library (desktop only): a Library file saved on this computer, in Downloads\Classgrid Library, then opened in its
// default app, in a chosen app (Photos, Paint, or Windows' own "Open with" list), or shown in File Explorer.
// Only https files, only documents/pictures/media (never programs). Returns { file } or { error }.
ipcMain.handle("cg:libraryFile", async (_e, req) => {
  try {
    const url = String(req?.url || "");
    if (!/^https:\/\//i.test(url)) return { error: "bad link" };
    const safe = String(req?.name || "file").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "").slice(0, 150) || "file";
    // Download: Windows' own Save as window, starting in Downloads with the file's name; the file goes where picked
    if (String(req?.action) === "saveAs") {
      const ext = path.extname(safe).replace(".", "");
      const r = await dialog.showSaveDialog(win, { title: `Download ${safe}`, buttonLabel: "Download", defaultPath: path.join(app.getPath("downloads"), safe), filters: ext ? [{ name: `${ext.toUpperCase()} file`, extensions: [ext] }, { name: "All files", extensions: ["*"] }] : [] });
      if (r.canceled || !r.filePath) return { canceled: true };
      const res = await fetch(url, { redirect: "follow" });
      if (!res.ok) return { error: `download failed (${res.status})` };
      fs.writeFileSync(r.filePath, Buffer.from(await res.arrayBuffer()));
      return { file: r.filePath };
    }
    const dir = path.join(app.getPath("downloads"), "Classgrid Library");
    fs.mkdirSync(dir, { recursive: true });
    let full = path.join(dir, safe);
    const size = Number(req?.size) || 0;
    const have = fs.existsSync(full) ? fs.statSync(full).size : -1;
    if (have < 0 || (size && have !== size)) {
      if (have >= 0) { const ext = path.extname(safe); full = path.join(dir, `${path.basename(safe, ext)} (${Date.now()})${ext}`); }
      const res = await fetch(url, { redirect: "follow" });
      if (!res.ok) return { error: `download failed (${res.status})` };
      fs.writeFileSync(full, Buffer.from(await res.arrayBuffer()));
    }
    const action = String(req?.action || "save");
    const openable = OPENABLE.test(full);
    if (action === "show") shell.showItemInFolder(full);
    else if (action === "open" && openable) await shell.openPath(full);
    else if (action === "photos" && openable) await shell.openExternal(`ms-photos:viewer?fileName=${encodeURIComponent(full)}`);
    else if (action === "paint" && /\.(png|jpe?g|gif|bmp)$/i.test(full)) require("node:child_process").spawn("mspaint.exe", [full], { detached: true, stdio: "ignore" }).unref();
    else if (action === "openWith" && openable) require("node:child_process").spawn("rundll32.exe", ["shell32.dll,OpenAs_RunDLL", full], { detached: true, stdio: "ignore" }).unref();
    // Share, like Photos: Windows' own Share window for the file (the "Share" of its right-click menu, run by Windows'
    // shell; the name differs by language, so the canonical Windows.ModernShare is the fallback). The helper stays a
    // minute so the window it owns stays open while the person picks where to send it.
    else if (action === "share") {
      const q = (v) => String(v).replace(/'/g, "''");
      const ps = `$i=(New-Object -ComObject Shell.Application).Namespace('${q(path.dirname(full))}').ParseName('${q(path.basename(full))}'); ` +
        `$v=$i.Verbs() | Where-Object { ($_.Name -replace '&','') -eq 'Share' } | Select-Object -First 1; ` +
        `if ($v) { $v.DoIt() } else { $i.InvokeVerb('Windows.ModernShare') }; Start-Sleep -Seconds 60`;
      require("node:child_process").spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    }
    return { file: full };
  } catch (err) { return { error: String(err?.message || err) }; }
});
ipcMain.handle("cg:openExternal", (_e, url) => { if (/^https?:\/\//.test(String(url))) shell.openExternal(String(url)); });
ipcMain.handle("cg:retry", () => win?.loadURL(APP_URL));
// New project from a repo, downloaded to this computer: a GitHub "owner/name" or any Git address (https or git@).
// The user picks where, then git clone runs with their own Git login on this computer (Git Credential Manager asks
// when needed). Returns { folder } or { error }.
ipcMain.handle("cg:cloneRepo", async (_e, repo) => {
  const given = String(repo || "").trim();
  const isUrl = /^(https:\/\/[\w.-]+(:\d+)?\/[\w./~-]+|git@[\w.-]+:[\w./~-]+)$/.test(given);
  if (!isUrl && !/^[\w.-]+\/[\w.-]+$/.test(given)) return { error: "Paste a repository address (https://… or git@…) or a GitHub owner/name." };
  const url = isUrl ? given : `https://github.com/${given}.git`;
  const name = (url.split(/[/:]/).filter(Boolean).pop() || "repo").replace(/\.git$/i, "") || "repo";
  const r = await dialog.showOpenDialog(win, { title: `Choose where to download ${name}`, buttonLabel: "Download here", properties: ["openDirectory", "createDirectory"] });
  if (r.canceled) return null;
  const target = path.join(r.filePaths[0], name);
  if (fs.existsSync(target)) return { error: `A folder called "${name}" is already there. Pick another place, or open that folder instead.` };
  return new Promise((resolve) => {
    const { spawn } = require("node:child_process");
    const git = spawn("git", ["clone", "--", url, target], { windowsHide: true });
    let err = "";
    git.stderr.on("data", (d) => { err += d.toString(); });
    git.on("error", () => resolve({ error: "Git isn't installed on this computer. Install it from git-scm.com, then try again." }));
    git.on("close", (code) => {
      if (code !== 0) return resolve({ error: err.trim().split("\n").pop() || "git clone failed" });
      runner.allowFolder(target);
      resolve({ folder: target });
    });
  });
});

// Files tab for folder projects
ipcMain.handle("cg:listFiles", (_e, folder) => runner.listForFilesTab(String(folder || "")));
// A folder project's GitHub repo ("owner/name"), read from its git settings
ipcMain.handle("cg:githubRepo", (_e, folder) => runner.githubRepoOf(String(folder || "")));
ipcMain.handle("cg:readFile", (_e, folder, rel) => runner.readForFilesTab(String(folder || ""), String(rel || "")));
// One AI step on this computer, asked by the chat screens for a pc_tool_call on the answer's own stream (the step's
// reply goes back over HTTP, never a separate socket). Only the app's own screens may ask: never the AI browser view
// or any page opened in it
ipcMain.handle("cg:editorContext", () => { try { return runner.tools.editor_context(); } catch { return "{}"; } });
ipcMain.handle("cg:runTool", (e, req) => {
  let from = "";
  try { from = String(e.sender.getURL() || ""); } catch { from = ""; }
  if (!from.startsWith(`${APP_URL}/`) && from !== APP_URL) return { text: "Error: this step can only be asked by the Classgrid app itself." };
  return runner.runTool(req && typeof req === "object" ? req : {});
});
ipcMain.handle("cg:backgroundCommand", (e, id) => {
  let from = "";
  try { from = String(e.sender.getURL() || ""); } catch { from = ""; }
  if (!from.startsWith(`${APP_URL}/`) && from !== APP_URL) return false;
  return runner.backgroundCommand(String(id || ""));
});
// Session-to-session messaging (sessions.js): this app is one running Classgrid session others on this computer can
// list and message. Host -> screens: "cg-peer-message", "cg-peer-notice". Screens -> host: "cg-session-status", "cg-peer-read".
let peerSession = null;
let peerOutbox = null; // answers to other sessions that did not get there yet (sessions.js createOutbox)
let peerReady = false;
const peerQueue = [];
function startPeerSession() {
  try {
    const sessions = require("./sessions");
    // (stableKey: this app on this computer account, so it keeps its session id when it is restarted)
    peerSession = sessions.register({ kind: "desktop", name: "Classgrid desktop", cwd: app.getPath("home"), entrypoint: "classgrid-desktop", stableKey: `desktop|${String(app.getPath("userData")).toLowerCase()}` });
    runner.setSessionHandle(peerSession);
    // (messages and notices that arrive before the chat screen listens wait here, 200 at most, until "cg-peer-ready")
    const toScreens = (channel, payload) => {
      if (peerReady && win && !win.isDestroyed()) win.webContents.send(channel, payload);
      else { peerQueue.push([channel, payload]); if (peerQueue.length > 200) peerQueue.shift(); }
    };
    peerSession.onMessage((m) => toScreens("cg-peer-message", { id: m.id, from: m.from, text: m.text, notifyIdle: m.notifyIdle, receivedAt: m.receivedAt, sessionStatus: m.sessionStatus, ...(m.notice ? { notice: m.notice } : {}), ...(m.replyTo ? { replyTo: m.replyTo } : {}) })); // (notice: "idle" / "exit", a "finished its turn" notice kept like a message)
    peerSession.onNotice((n) => toScreens("cg-peer-notice", n));
  } catch (e) { console.warn("[sessions] not started:", e.message); }
}
ipcMain.on("cg-peer-ready", (e) => {
  if (!fromOurScreens(e)) return;
  peerReady = true;
  for (const [channel, payload] of peerQueue.splice(0)) { try { e.sender.send(channel, payload); } catch { /* window gone */ } }
});
ipcMain.handle("cg-session-status", (e, msg) => { if (fromOurScreens(e) && peerSession) peerSession.setStatus(msg && msg.status); return true; });
ipcMain.handle("cg-peer-read", (e, msg) => { if (fromOurScreens(e) && peerSession) peerSession.markRead(msg && msg.ids); return true; });
ipcMain.handle("cg:peerInbox", (e) => (fromOurScreens(e) && peerSession ? peerSession.peek() : []));
ipcMain.handle("cg:listSessions", async (e) => (fromOurScreens(e) ? require("./sessions").list({ excludeSelf: true }) : []));
ipcMain.handle("cg:sendToSession", async (e, req) => {
  if (!fromOurScreens(e)) return { error: "only the Classgrid app itself may send messages" };
  const lib = require("./sessions");
  const r = { target: req && req.target, text: req && req.text, notifyIdle: !!(req && req.notifyIdle), replyTo: req && req.replyTo };
  // an answer (replyTo) that does not get there now is kept by the app and sent again (sessions.js createOutbox)
  if (r.replyTo) {
    if (!peerOutbox) peerOutbox = lib.createOutbox();
    try { return await peerOutbox.sendAnswer(r); } catch (err) { return { error: err.message }; }
  }
  try { return await lib.send(r); }
  catch (err) { return { error: err.message }; }
});
// Studio's Review tab for a folder on this computer (runner.js keepBefore): an answer's changes, Reject, Undo
const fromOurScreens = (e) => { try { const from = String(e.sender.getURL() || ""); return from.startsWith(`${APP_URL}/`) || from === APP_URL; } catch { return false; } };
ipcMain.handle("cg:listCheckpoints", (e, chat) => (fromOurScreens(e) ? runner.listCheckpoints(chat) : []));
// The "Background work" tab (runner.js listJobs): the commands that keep running on this computer, what each prints
// as it prints ("cg:jobEvent", to the app's own window only), Stop, and "Clear ended"
ipcMain.handle("cg:listJobs", (e) => (fromOurScreens(e) ? runner.listJobs() : []));
ipcMain.handle("cg:readJob", (e, id) => (fromOurScreens(e) ? runner.readJob(String(id || "")) : null));
ipcMain.handle("cg:stopJob", (e, id) => (fromOurScreens(e) ? runner.stopJob(String(id || "")) : false));
ipcMain.handle("cg:clearEndedJobs", (e, chat) => (fromOurScreens(e) ? runner.clearEndedJobs(typeof chat === "string" ? chat : "") : 0));
runner.onJobEvent((ev) => {
  try {
    if (!win || win.isDestroyed()) return;
    const at = String(win.webContents.getURL() || "");
    if (at.startsWith(`${APP_URL}/`) || at === APP_URL) win.webContents.send("cg:jobEvent", ev);
  } catch { /* the window is closing */ }
});
ipcMain.handle("cg:reviewCheckpoint", (e, chat, cp) => (fromOurScreens(e) ? runner.reviewCheckpoint(chat, cp) : null));
ipcMain.handle("cg:rejectCheckpoint", (e, chat, cp, file) => (fromOurScreens(e) ? runner.rejectCheckpoint(chat, cp, file || null) : null));

// Project Mode, folder projects: open the folder in VS Code or File Explorer (only folders picked in this app)
ipcMain.handle("cg:openFolder", (_e, folder) => { if (runner.isAllowed(folder)) shell.openPath(String(folder)); });
// (a file inside the folder, at a line, when given)
ipcMain.handle("cg:openInEditor", (_e, folder, file, line) => {
  if (!runner.isAllowed(folder)) return;
  let target = path.resolve(String(folder));
  if (file) {
    const full = path.resolve(target, String(file));
    if (!full.toLowerCase().startsWith(target.toLowerCase() + path.sep)) return;
    target = full + (Number(line) > 0 ? `:${Number(line)}` : "");
  }
  shell.openExternal("vscode://file/" + encodeURI(target.split("\\").join("/")));
});
// Classgrid Code, our own editor (codeeditor.js): a folder project opens in its own window, signed in, with the
// Agent on the right ({ opened: true } or { error })
ipcMain.handle("cg:startEditor", (_e, folder) => {
  if (!runner.isAllowed(folder)) return { error: "This folder wasn't opened in the Classgrid app on this computer." };
  return codeEditor.open(String(folder)).catch((err) => ({ error: String(err.message || err) }));
});
// (a file clicked in the chat steps, at its lines)
ipcMain.handle("cg:revealInEditor", (_e, folder, file, startLine, endLine) => {
  if (!runner.isAllowed(folder)) return { error: "This folder wasn't opened in the Classgrid app on this computer." };
  return codeEditor.reveal(String(folder), file, startLine, endLine).catch((err) => ({ error: String(err.message || err) }));
});
// (the search box and layout buttons in Project Mode's top bar: they are in Classgrid Code's own window now)
ipcMain.handle("cg:editorCommand", () => ({ ok: false }));
// Light or dark mode: the window buttons follow our top bar's colour
// The Edit menu in our top bar (Studio): undo, cut, copy, paste… on what the user was typing in
const EDIT_ACTIONS = new Set(["undo", "redo", "cut", "copy", "paste", "selectAll"]);
ipcMain.on("cg:edit", (e, action) => { if (EDIT_ACTIONS.has(action)) e.sender[action](); });
// While the welcome screen shows, the window buttons take its colour; the app's colour (sent meanwhile) follows after it
const splashBars = new Map(); // webContents id -> the app's last colour (dark or not) while the welcome screen shows
const setBar = (e, colors) => { try { BrowserWindow.fromWebContents(e.sender)?.setTitleBarOverlay(colors); } catch { /* window closing */ } };
ipcMain.on("cg:titleBar", (e, dark) => {
  if (splashBars.has(e.sender.id)) return void splashBars.set(e.sender.id, dark);
  setBar(e, dark ? TITLE_BAR.dark : TITLE_BAR.light);
});
// File > Close Window in our top bar: the window's own close (its "close" event: Remote PC's tray keeps the app and its
// work running). A page's window.close() would skip that event and end the app.
ipcMain.on("cg:closeWindow", (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && !w.isDestroyed()) w.close();
});
ipcMain.on("cg:splashBar", (e, on, dark) => {
  if (on) {
    if (!splashBars.has(e.sender.id)) splashBars.set(e.sender.id, null);
    return setBar(e, dark ? SPLASH_BAR.dark : SPLASH_BAR.light);
  }
  const appDark = splashBars.get(e.sender.id);
  splashBars.delete(e.sender.id);
  setBar(e, appDark === false ? TITLE_BAR.light : TITLE_BAR.dark);
});
ipcMain.handle("cg:pickFolder", async () => {
  const r = await dialog.showOpenDialog(win, { properties: ["openDirectory"] });
  if (r.canceled) return null;
  runner.allowFolder(r.filePaths[0]); // only folders picked here can be used by the local runner
  return r.filePaths[0];
});
// Studio's Uploads tab: the files the user uploaded, kept on this computer (desktop/uploads.js)
ipcMain.handle("cg:uploadsList", () => uploads.list());
ipcMain.handle("cg:uploadsAdd", (_e, files, chatId) => uploads.add(files, chatId));
ipcMain.handle("cg:uploadsRemove", (_e, id) => uploads.remove(String(id || "")));
ipcMain.handle("cg:uploadsPick", async (_e, chatId) => {
  const r = await dialog.showOpenDialog(win, { title: "Upload files", buttonLabel: "Upload", properties: ["openFile", "multiSelections"] });
  if (r.canceled || !r.filePaths.length) return { files: [] };
  return uploads.add(r.filePaths.map((p) => ({ path: p })), chatId);
});
ipcMain.handle("cg:uploadsFolder", async () => { const dir = uploads.folder(); if (dir) { fs.mkdirSync(dir, { recursive: true }); shell.openPath(dir); } });
// Studio's File → Open File: a code or text file (no pictures, videos, sounds or archives); its folder becomes the project
const NOT_CODE = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg", "tif", "tiff", "heic", "avif", "psd", "mp4", "mov", "avi", "mkv", "webm", "wmv", "flv", "mp3", "wav", "ogg", "flac", "aac", "m4a", "zip", "rar", "7z", "tar", "gz", "exe", "msi", "dll", "iso", "bin"]);
ipcMain.handle("cg:pickFile", async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ["openFile"],
    filters: [
      { name: "Code and text files", extensions: ["js", "jsx", "ts", "tsx", "mjs", "cjs", "json", "html", "htm", "css", "scss", "less", "md", "txt", "py", "java", "kt", "c", "h", "cpp", "hpp", "cs", "go", "rs", "rb", "php", "swift", "dart", "vue", "svelte", "sql", "sh", "ps1", "bat", "yml", "yaml", "toml", "ini", "env", "xml", "csv", "lua", "r", "pl", "gradle", "lock", "log"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  if (r.canceled) return null;
  const file = r.filePaths[0];
  if (NOT_CODE.has(path.extname(file).slice(1).toLowerCase())) return { error: "Pick a code or text file, not a picture, video, sound or archive." };
  runner.allowFolder(path.dirname(file));
  return { file, folder: path.dirname(file) };
});
// The login token arrives from the screens (client/src/main.tsx); the local runner (Day 2) uses it
ipcMain.on("cg:setToken", (_e, t) => {
  runner.setToken(t || null); chats.setToken(t || null); uploads.setToken(t || null); memory.setToken(t || null); codeEditor.setToken(t || null);
  // (the "Classgrid Code" icon was waiting for the login)
  if (t && codeWaiting) startCodeEditor();
});
// The AI's memory of each account used on this computer (desktop/memory.js): switching accounts keeps it
ipcMain.handle("cg:saveMemory", (_e, m) => { try { return memory.saveMine(m); } catch { return false; } });
ipcMain.handle("cg:otherMemory", () => { try { return memory.others(); } catch { return []; } });
// The AI's own memory notes (desktop/aimemory.js): MEMORY.md goes with every question
ipcMain.handle("cg:memoryIndex", () => { try { return require("./aimemory").index(); } catch { return ""; } });
// Chats kept on this computer (desktop/chats.js): read when the internet is down
ipcMain.handle("cg:saveChat", (_e, chat) => chats.saveChat(chat).catch((err) => ({ error: String(err.message || err) })));
ipcMain.handle("cg:listChats", () => chats.listChats().catch(() => []));
ipcMain.handle("cg:readChat", (_e, id) => chats.readChat(String(id || "")).catch(() => null));
ipcMain.handle("cg:removeChat", (_e, id) => chats.removeChat(String(id || "")).catch((err) => ({ error: String(err.message || err) })));
// Chats saved here by the other accounts that logged in on this computer (read only), to go on under this account
ipcMain.handle("cg:listOtherChats", () => chats.listOtherChats().catch(() => []));
ipcMain.handle("cg:readOtherChat", (_e, userId, id) => chats.readOtherChat(String(userId || ""), String(id || "")).catch(() => null));

// classgrid:// links open this app (Windows passes them as a launch argument)
if (process.defaultApp) app.setAsDefaultProtocolClient("classgrid", process.execPath, [path.resolve(process.argv[1])]);
else app.setAsDefaultProtocolClient("classgrid");

// classgrid://login?code=...: swap the one-time code for the signed-in page (it carries the login token)
async function handleDeepLink(link) {
  if (!link || !win || win.isDestroyed()) return;
  let url;
  try { url = new URL(link); } catch { return; }
  // classgrid://payment?ai_payment=success|failed: a top-up paid in the browser; the app comes forward and shows it
  if (url.hostname === "payment") {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    const status = url.searchParams.get("ai_payment") === "failed" ? "failed" : "success";
    const plan = String(url.searchParams.get("plan") || "").toLowerCase().replace(/[^a-z]/g, "").slice(0, 20); // a plan bought (pro, max): the app says Subscribed
    win.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent("classgrid:payment", { detail: ${JSON.stringify(plan ? { status, plan } : status)} }))`).catch(() => {});
    return;
  }
  // classgrid://github-app: the Classgrid app was installed on GitHub in the browser; bring the app back (Project Mode
  // checks the install again when the window comes forward)
  if (url.hostname === "github-app") {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return;
  }
  // classgrid://logout: Classgrid Code logged out (Settings → Log out); one login for both, so the app logs out too
  if (url.hostname === "logout") {
    win.loadURL(APP_URL + "/logout");
    return;
  }
  if (url.hostname !== "login") return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  // classgrid://login?device_verify=true&email=...&provider=...: the sign-in ran in the browser on a device the
  // account has not used before, and the server emailed a code; the in-app login page shows the code step (it reads
  // these same parameters) and finishes the sign-in here, in the app
  if (url.searchParams.get("device_verify") === "true") {
    const q = new URLSearchParams({ device_verify: "true", email: url.searchParams.get("email") || "", provider: url.searchParams.get("provider") || "" });
    win.loadURL(`${APP_URL}/login?${q}`);
    return;
  }
  const code = url.searchParams.get("code") || "";
  try {
    const res = await fetch("https://api.classgrid.in/api/auth/desktop-exchange", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || typeof data.path !== "string" || !data.path.startsWith("/")) throw new Error(data.message || "Sign-in didn't finish.");
    win.loadURL(APP_URL + data.path);
  } catch (err) {
    dialog.showMessageBox(win, { type: "error", title: "Classgrid", message: "Sign-in didn't finish.", detail: String(err.message || err) });
  }
}

// Windows knows an app by its Application User Model ID. The installer gives the Start menu shortcut "in.classgrid.app"
// (electron-builder.yml, appId), and Windows shows a notification properly, with the app's name and icon, kept in the
// notification panel, only when the running app says the same ID. The app never said one, so Windows knew it as
// Electron's stand-in "electron.app.Classgrid", an entry that belongs to no shortcut (owner, 2026-12-04: "only the
// sound is heard, it does not show in Windows' notifications"). Only in the installed app: run from the project
// folder there is no shortcut to match.
if (process.platform === "win32" && app.isPackaged) app.setAppUserModelId("in.classgrid.app");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    // The "Classgrid Code" icon while the app is open: only the editor opens
    if (argv.includes("--code")) return void startCodeEditor();
    // The app opened again: bring its window forward. The window may already be gone (the app is closing, or it is
    // installing an update), so it is only touched while it exists.
    if (win && !win.isDestroyed()) { if (codeOnly) showMain(); if (win.isMinimized()) win.restore(); if (!win.isVisible()) win.show(); win.focus(); }
    handleDeepLink(argv.find((a) => a.startsWith("classgrid://")));
  });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    runner.init(app.getPath("userData"));
    startPeerSession();
    // Remote PC: the runner's connection says which computer it is (read when it connects, after the login arrives)
    runner.setIdentity({ deviceId: computerId, app: "desktop" });
    chats.init(app.getPath("userData"));
    uploads.init(app.getPath("userData"));
    memory.init(app.getPath("userData"));
    remotepc.init(app.getPath("userData"), { getWindow: () => win, runner, icon: path.join(__dirname, "build", "icon.png") });
    if (!fs.existsSync(path.join(APP_DIR, "index.html"))) {
      dialog.showErrorBox("Classgrid", "The app's screens are missing. Run: npm run build:client");
      return app.quit();
    }
    await startScreenServer();
    createWindow();
    handleDeepLink(process.argv.find((a) => a.startsWith("classgrid://")));
    startUpdates();
    // Classgrid Code: unpacked, run once with no window so Windows' first-run check happens now, and put in Windows'
    // "Open with" and right-click menus (codeeditor.js), all in the background
    if (app.isPackaged) setTimeout(() => codeEditor.register().then(() => codeEditor.warmUp()).catch(() => {}), 5000);
    // The Classgrid extension in VS Code / Cursor / Windsurf / VSCodium: asked once, then kept up to date (editors.js)
    editors.init(app.getPath("appData"));
    if (app.isPackaged) setTimeout(() => editors.check({ ask: askAddToEditors }), 30000);
  });
  // (the window hidden in the tray is not closed; a window closed for good with the tray off ends the app)
  app.on("window-all-closed", () => { if (!remotepc.keepsRunning()) app.quit(); });
  app.on("before-quit", () => { try { peerSession && peerSession.close(); } catch { /* closing */ } runner.stopAll(); require("./recorder").stop(); require("./computer").stop(); terminal.stop(); });
}

// One question, once: add the Classgrid extension to the code editors found on this computer
async function askAddToEditors(names) {
  if (!win || win.isDestroyed()) return false;
  const { response } = await dialog.showMessageBox(win, {
    type: "question",
    title: "Classgrid",
    message: `Add Classgrid to ${names}?`,
    detail: "The Classgrid Agent will be in the side panel of your other code editor, signed in with your Classgrid account. You can change this later in Settings → General.",
    buttons: ["Add Classgrid", "No thanks"],
    defaultId: 0,
    cancelId: 1,
  });
  return response === 0;
}

// Updates: the installed app checks our R2 storage (desktop/latest.yml) on start, every hour, and when the computer
// wakes from sleep (owner, 2026-12-03: every app gets a new version within the hour; it was every 6 hours), downloads
// a new version in the background and offers a restart. The screens are packed inside the app, so every website change
// reaches the app this way (scripts/release.mjs publishes a version).
function startUpdates() {
  if (!app.isPackaged) return;
  const { autoUpdater } = require("electron-updater");
  const { powerMonitor } = require("electron");
  autoUpdater.disableDifferentialDownload = true; // R2 public links don't do partial downloads: always the whole file
  // (a version the person already answered "Later" to is not asked about again at every hourly check: it is used the
  // next time Classgrid opens)
  let askedFor = "";
  autoUpdater.on("update-downloaded", async (info) => {
    if (askedFor === info.version) return;
    askedFor = info.version;
    const { response } = await dialog.showMessageBox(win, {
      type: "info",
      title: "Classgrid",
      message: `A new version of Classgrid (${info.version}) is ready.`,
      detail: "Restart now to use it, or it will be used the next time you open Classgrid.",
      buttons: ["Restart now", "Later"],
      defaultId: 0,
      cancelId: 1,
    });
    // (a task running on this computer stops with the restart: asked first, Remote PC)
    if (response === 0 && (await remotepc.okToStop("Restarting to update stops it."))) { remotepc.markQuitting(); autoUpdater.quitAndInstall(); }
  });
  autoUpdater.on("error", (err) => console.log("[updates]", err.message));
  const check = () => autoUpdater.checkForUpdates().catch((err) => console.log("[updates]", err.message));
  check();
  setInterval(check, 60 * 60 * 1000);
  powerMonitor.on("resume", check);
}
