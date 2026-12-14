// Builds our screens (client/) for the desktop app into desktop/app/: the same Vite build as the website,
// with VITE_DESKTOP=1 (desktop switches in client/src/main.tsx) and the live API address. Then the welcome screen's
// animation (splash/splash.js, GSAP + Framer Motion from client/) is bundled into app/cg-splash.js.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(here, "..", "..", "client");

// Who is online (client features/chat/context/PresenceContext.tsx) needs the chat's Supabase address and its public
// key built into the screens, as the website's build has them (deploy-web-cloudflare.yml). Without them the app
// neither shows itself online nor sees anyone online (owner, 2026-12-14: "desktop app not showing online").
// On GitHub the build's own step gives both (build-desktop-app.yml); on a computer they are read from the server
// settings beside this repo. Only the public key (role "anon") is ever built in: any other key stops the build.
function chatSettings() {
  let url = process.env.VITE_SUPABASE_CHAT_URL || "";
  let key = process.env.VITE_SUPABASE_CHAT_KEY || "";
  if (!key) {
    let text = "";
    try { text = fs.readFileSync(path.resolve(here, "..", "..", "server", ".env"), "utf8"); } catch { text = ""; }
    const get = (name) => {
      const line = text.split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
      return line ? line.slice(name.length + 1).trim().replace(/^(["'])(.*)\1$/, "$2") : "";
    };
    url = url || get("SUPABASE_CHAT_URL");
    key = get("SUPABASE_CHAT_KEY");
  }
  if (!key) {
    console.warn("No SUPABASE_CHAT_KEY for this build: the app will not show who is online.");
    return {};
  }
  let role = "";
  try { role = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role || ""; } catch { role = ""; }
  if (role !== "anon") {
    console.error("SUPABASE_CHAT_KEY is not the public (anon) key: it must never be built into the app.");
    process.exit(1);
  }
  return { ...(url ? { VITE_SUPABASE_CHAT_URL: url } : {}), VITE_SUPABASE_CHAT_KEY: key };
}
// --editor: the build for Classgrid Code's Agent panel (classgrid-editor/extension), loaded from the editor's own files,
// so its paths are relative (--base ./) and it goes to app-editor/
const forEditor = process.argv.includes("--editor");
const outDir = path.resolve(here, "..", forEditor ? "app-editor" : "app");

const res = spawnSync("npx", ["vite", "build", "--outDir", outDir, "--emptyOutDir", ...(forEditor ? ["--base", "./"] : [])], {
  cwd: clientDir,
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, ...chatSettings(), VITE_DESKTOP: "1", ...(forEditor ? { VITE_EDITOR: "1" } : {}), VITE_API_URL: process.env.CG_API || "https://api.classgrid.in", VITE_API_BASE_URL: process.env.CG_API || "https://api.classgrid.in" }, // CG_API: a local backend when testing
});
if (res.status !== 0) process.exit(res.status ?? 1);
if (forEditor) {
  console.log("Built our screens for Classgrid Code (app-editor/)");
  process.exit(0);
}

const { build } = await import(pathToFileURL(path.join(clientDir, "node_modules", "esbuild", "lib", "main.js")).href);
await build({
  entryPoints: [path.resolve(here, "..", "splash", "splash.js")],
  outfile: path.join(outDir, "cg-splash.js"),
  bundle: true,
  minify: true,
  format: "iife",
  target: "chrome130",
  nodePaths: [path.join(clientDir, "node_modules")],
  logLevel: "warning",
});
console.log("Built the welcome screen (app/cg-splash.js)");
