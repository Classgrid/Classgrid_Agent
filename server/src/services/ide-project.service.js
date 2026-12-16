/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO BLOCKS RULE (owner's order, 2026-10-23) 🚫
 * Claude and every AI model are FORBIDDEN to add any kind of block, restriction, allowlist or
 * "only for X" rule (owner-only, super-admin-only, email checks, test-number-only, role checks)
 * unless the owner explicitly asks for that exact limit.
 * Every feature is for ALL users. Project Mode is for all users, never super-admin only.
 * ─────────────────────────────────────────────────────────
 */
/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO DISK BLAME RULE (owner's order, 2026-10-27) 🚫
 * Claude and every AI model are FORBIDDEN to say an error comes from a full disk or low disk space.
 * The owner's disks are not full. Never guess the cause of an error: read the real logs and code first,
 * and only name a cause that was actually seen.
 * ─────────────────────────────────────────────────────────
 */
/*
 * ─────────────────────────────────────────────────────────
 * 🚨 ERP SHUT DOWN 🚨
 * The Classgrid ERP is shut down and will never work or be worked on again.
 * The org admin dashboard and every dashboard other than chat.classgrid.in and the
 * super admin dashboard are banned, and so is all ERP backend code.
 * Any issue or bug in the ERP or the org admin dashboard is banned too: do not look
 * for it, report it or fix it.
 * Do not build, fix, test or talk about ERP features. Only chat.classgrid.in and the
 * super admin dashboard are live.
 * ─────────────────────────────────────────────────────────
 */
import path from "path";
import { NodeSSH } from "node-ssh";
import IdeProject from "../models/IdeProject.js";
import User from "../models/User.js";
import { githubUser } from "./github-token.service.js";
import { guideFiles, GUIDE_PROJECT_DIR } from "./classgrid-guide.service.js";
import { githubAppReady, githubAppInstallUrl, repoAppToken, classgridAuthor, userCoAuthorLine } from "./github-app.service.js";
import connectDB from "../../config/db.js";
import redis from "../config/redis.js";
import { cfAiFetch, isCfNeuronCapError } from "./cf-neuron-cap.service.js";
import { makeChatOwnProject } from "../utils/chat-own-project.js";
import { MASTER_EMAILS } from "../utils/owner-emails.js";

// File tools for a Project Mode project (the code the user and the AI share). Everything runs on the sandbox as
// the normal user, inside the project folder only. Pushing adds the owner's GitHub key just for that one command,
// so the key never ends up in the sandbox.

// Editing loads the whole file into the server's memory, so it stops at 50 MB (more could crash the live server);
// reading streams any part of a file up to 300 MB
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const VIEW_MAX_BYTES = 300 * 1024 * 1024;

export async function sandboxSsh() {
  const ssh = new NodeSSH();
  const isProd = process.env.NODE_ENV === "production";
  await ssh.connect({
    host: isProd ? "172.31.6.98" : "13.63.34.197",
    username: "ubuntu",
    ...(process.env.AGENT_SSH_KEY
      ? { privateKey: process.env.AGENT_SSH_KEY.replace(/\\n/g, "\n") }
      : { privateKeyPath: "C:\\Users\\nikhi\\Downloads\\Nikhil.pem" }),
  });
  return ssh;
}

export const projectHostDir = (p) => `/home/ubuntu/ide_users/${p.owner}/projects/${p._id}`;
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
// Shell: keep Classgrid's guide folder out of the repo (its .git/info/exclude), so "git add -A" never commits it
const excludeGuide = (dir) => `([ ! -d ${q(dir)}/.git ] || grep -qxF ${q(`/${GUIDE_PROJECT_DIR}/`)} ${q(`${dir}/.git/info/exclude`)} 2>/dev/null || (mkdir -p ${q(`${dir}/.git/info`)} && echo ${q(`/${GUIDE_PROJECT_DIR}/`)} >> ${q(`${dir}/.git/info/exclude`)}))`;

// Newest file change on disk (node_modules and .git skipped), as a Date, or null if there is nothing to read.
// Used to persist the real "last edited" time before the project code leaves the sandbox.
async function newestFileEdit(ssh, project) {
  const dir = projectHostDir(project);
  const { stdout } = await ssh.execCommand(
    `[ -d ${q(dir)} ] && find ${q(dir)} \\( -name node_modules -o -name .git \\) -prune -o -type f -printf '%T@\\n' 2>/dev/null | sort -n | tail -1`
  );
  const secs = parseFloat(String(stdout).trim());
  return Number.isFinite(secs) ? new Date(Math.round(secs * 1000)) : null;
}

// The project a chat works on: the one on the user's screen (sent with their latest message and checked to be
// theirs), so files, commands and pushes never land in another project when a chat started elsewhere;
// else the project the chat belongs to.
// website: the caller works for the website, which only ever reaches the cloud copy: a project in both places is the
// cloud project there, even when this chat's last desktop message left it marked "On this computer"
// One answer asks for its chat's project several times while it is prepared (editor context, checkpoint, where the
// chat works): the lookup is made once and shared for 3 seconds, so those are one set of database reads, not three
// (answers must start at once, owner 2026-11-09). linkChatToProject forgets it, since it changes the answer.
const projectLookups = new Map(); // `${sessionId}|${website}` -> { at, promise }
const PROJECT_LOOKUP_MS = 60000; // (the database is 150 ms away per read; linkChatToProject forgets the lookup on a change)
export function forgetProjectLookup(sessionId) {
  for (const key of projectLookups.keys()) if (key.startsWith(`${sessionId}|`)) projectLookups.delete(key);
}
// hint: the project the app says is open with this message ({ projectId, userId, deviceId }: a chat made just now, a
// message typed in the desktop app, a message sent from the phone into a Remote PC chat), so the lookup doesn't wait
// for the chat to be linked to it first: the link happens meanwhile (linkChatToProject) and gives the same answer.
// A lookup with a hint is never answered from one made without it, or with another one: the chat's link in Redis may be
// from before this message (2026-11-18: a desktop message in a chat whose link was gone ran in the project's cloud copy,
// its file tools went to the sandbox and timed out, and the AI read the project from GitHub instead).
const hintKey = (hint) => (hint?.projectId && hint?.userId ? `${hint.projectId}|${hint.userId}|${hint.deviceId || ""}` : "");
export async function projectForChat(sessionId, { website = false, hint = null } = {}) {
  const key = `${sessionId}|${website ? 1 : 0}`;
  const sig = hintKey(hint);
  const kept = projectLookups.get(key);
  if (kept && Date.now() - kept.at < PROJECT_LOOKUP_MS && (!sig || kept.sig === sig)) return kept.promise;
  const promise = lookupProjectForChat(sessionId, website, hint);
  projectLookups.set(key, { at: Date.now(), promise, sig });
  promise.catch(() => {}).finally(() => setTimeout(() => { if (projectLookups.get(key)?.promise === promise) projectLookups.delete(key); }, PROJECT_LOOKUP_MS).unref?.());
  return promise;
}
async function lookupProjectForChat(sessionId, website, hint) {
  await connectDB();
  const [onScreen, here] = await Promise.all([
    redis.get(UI_PROJECT(sessionId)).catch(() => null),
    website ? null : redis.get(CHAT_HERE(sessionId)).catch(() => null),
  ]);
  // The project the message names comes first: it is what the link made with this message puts on screen
  // (linkChatToProject: the project named, in the copy of the computer the message came from when that computer holds
  // one "here"; a message from no known computer puts the chat on the cloud copy, as the link does)
  if (hint?.projectId && hint?.userId) {
    const p = await IdeProject.findOne({ _id: hint.projectId, owner: hint.userId }).lean().catch(() => null);
    if (p && !(website && p.location === "local")) return onComputerCopy(p, website ? null : hint.deviceId || null);
  }
  if (onScreen) {
    const p = await IdeProject.findById(onScreen).lean().catch(() => null);
    if (p) return onComputerCopy(p, here);
  }
  return onComputerCopy(await IdeProject.findOne({ chatSessionIds: sessionId }).lean(), here);
}

// One project in both places: a cloud project the user opened "On this computer" in their desktop app has this chat's
// tools run in that computer's copy, exactly like a folder project (bothPlaces marks it). Set with each message from
// that app (linkChatToProject); a message from the website or another computer puts the chat back on the cloud.
const CHAT_HERE = (sessionId) => `ide:chatHere:${sessionId}`;
function onComputerCopy(project, deviceId) {
  if (!project || !deviceId || project.location === "local") return project;
  const copy = (project.localCopies || []).find((c) => c.deviceId === deviceId && c.here);
  return copy ? { ...project, location: "local", localPath: copy.path, bothPlaces: true } : project;
}

// Paths may be given relative to the project, or as /data/... or /home/workspace/projects/<id>/...
function resolveInProject(project, givenPath = "") {
  const root = projectHostDir(project);
  let rel = String(givenPath || "").trim().replace(/\\/g, "/");
  for (const prefix of [`/home/workspace/projects/${project._id}`, "/data"]) {
    if (rel === prefix) rel = "";
    else if (rel.startsWith(prefix + "/")) rel = rel.slice(prefix.length + 1);
  }
  // A path on the user's own computer (C:/Users/...) is not a path in this copy. It used to be taken as a folder
  // named "C:" inside the project: the file was made there, the tool said "Created", and it was pushed to GitHub.
  if (/^[a-z]:\//i.test(rel)) throw new Error(`"${String(givenPath).slice(0, 200)}" is a path on the user's own computer, and this chat works in the project's copy on Classgrid's cloud. Nothing was done. Give a path inside the project (relative, like src/app.js)`);
  if (rel.startsWith("/")) throw new Error(`Path must be inside the project (relative, /data/... or /home/workspace/projects/${project._id}/...)`);
  const full = path.posix.normalize(path.posix.join(root, rel || "."));
  if (full !== root && !full.startsWith(root + "/")) throw new Error("Path must stay inside the project");
  if (full.split("/").includes(".git")) throw new Error("The .git folder can't be changed directly");
  return { root, full, rel: path.posix.relative(root, full) || "." };
}

// The project tools that work only on the project's copy on the cloud computer (the sandbox), never in a folder on the
// user's computer: a chat working on the computer doesn't get them at all (streamAskAi), and withProject refuses them
// there (owner, 2026-11-18: "using the sandbox locally is not allowed, it is forbidden")
export const CLOUD_COPY_PROJECT_TOOLS = ["search_project_by_meaning", "create_github_repo_for_project", "update_project_github_repo"];
export const CLOUD_ONLY_TOOL_TEXT = "Error: this project is a folder on the user's own computer, and this tool works only on a project's copy on Classgrid's cloud. Nothing was done. Do it on their computer instead, with the terminal (for example git and the GitHub CLI gh) and search_project.";

async function withProject(sessionId, fn) {
  const project = await projectForChat(sessionId);
  if (!project) return "No project is open in this chat. The user opens one with Project in the left sidebar, or with the project picker above the chat box.";
  // A folder on the user's computer (or the chat's copy of the project there): its files are not on the cloud computer,
  // and the sandbox is never opened for it
  if (project.location === "local") return CLOUD_ONLY_TOOL_TEXT;
  let ssh;
  try {
    ssh = await sandboxSsh();
    return await fn(project, ssh);
  } catch (e) {
    return `Error: ${e.message}`;
  } finally {
    ssh?.dispose();
  }
}

async function readText(ssh, full) {
  const { stdout: size } = await ssh.execCommand(`[ -f ${q(full)} ] && stat -c %s ${q(full)}`);
  if (!size.trim()) throw new Error("File not found");
  if (Number(size) > MAX_FILE_BYTES) throw new Error("File is too big to change here (over 50 MB); read parts of it with view_project_file start_line / end_line");
  const { stdout, code } = await ssh.execCommand(`base64 -w0 ${q(full)}`);
  if (code) throw new Error("Could not read the file");
  return Buffer.from(stdout, "base64").toString("utf8");
}

async function writeText(ssh, full, content) {
  const res = await ssh.execCommand(`mkdir -p ${q(path.posix.dirname(full))} && base64 -d > ${q(full)}`, { stdin: Buffer.from(content, "utf8").toString("base64") });
  if (res.code) throw new Error(res.stderr || "Could not write the file");
}

// Real change between two versions of a file: lines added and removed (each line counted as many times as it appears)
function lineChange(before, after) {
  const count = new Map();
  for (const l of before.split("\n")) count.set(l, (count.get(l) || 0) + 1);
  let added = 0;
  for (const l of after.split("\n")) {
    const n = count.get(l) || 0;
    if (n > 0) count.set(l, n - 1);
    else added++;
  }
  let removed = 0;
  for (const n of count.values()) removed += n;
  return { added, removed };
}

// The file's exact text for every place where old_text's lines appear with only spaces at line starts/ends different
function findLooseLines(text, oldText) {
  const lines = text.split("\n");
  const want = oldText.split("\n").map((l) => l.trim());
  while (want.length && !want[want.length - 1]) want.pop();
  while (want.length && !want[0]) want.shift();
  if (!want.length) return [];
  const found = [];
  for (let s = 0; s + want.length <= lines.length; s++) {
    if (want.every((w, j) => lines[s + j].trim() === w)) found.push(lines.slice(s, s + want.length).join("\n"));
  }
  return found;
}

// When old_text isn't in the file: the file's lines that look most like its first line, to copy from
function closestLines(text, oldText) {
  const first = oldText.split("\n").map((l) => l.trim()).find(Boolean);
  if (!first) return "";
  const words = first.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  if (!words.length) return "";
  const scored = text.split("\n").map((l, i) => ({ n: i + 1, l, score: words.filter((w) => l.toLowerCase().includes(w)).length }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 3).sort((a, b) => a.n - b.n);
  return scored.length ? ` Closest lines in the file: ${scored.map((x) => `${x.n}: ${x.l.trim().slice(0, 160)}`).join(" | ")}` : " The file has no similar line; read it with view_project_file first.";
}

// After the AI changes a file: the errors the user's editor now shows in it (TypeScript, ESLint...). The editor
// re-checks a moment after the file changes; when it hasn't reported anything new, nothing is added.
async function problemsAfterWrite(ssh, project, full) {
  const since = Date.now();
  const ctxFile = `/home/ubuntu/ide_users/${project.owner}/.classgrid/context.json`;
  const inBox = full.replace(`/home/ubuntu/ide_users/${project.owner}`, "/home/workspace");
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 900));
    const { stdout } = await ssh.execCommand(`cat ${q(ctxFile)} 2>/dev/null`);
    let ctx = null;
    try { ctx = JSON.parse(stdout); } catch {}
    if (!ctx || (ctx.updatedAt || 0) < since) continue;
    const mine = (ctx.problems || []).filter((p) => p.file === inBox);
    if (!mine.length) return "";
    return `\nEditor problems in this file now (${mine.length}):\n${mine.slice(0, 15).map((p) => `- line ${p.line} ${p.severity}: ${p.message}`).join("\n")}`;
  }
  return "";
}

// Folders the searches skip (like the desktop app's)
const SEARCH_SKIP = ["node_modules", ".git", "dist", "build", ".next", ".turbo", ".cache", "__pycache__", ".venv", "venv"];
export const projectTools = {
  list_project_files: (sessionId, { path: dir = "", depth = 2 }) => withProject(sessionId, async (project, ssh) => {
    const { full, rel } = resolveInProject(project, dir);
    const d = Math.min(Math.max(Number(depth) || 2, 1), 6);
    const { stdout } = await ssh.execCommand(
      `cd ${q(full)} && find . -mindepth 1 -maxdepth ${d} \\( -name node_modules -o -name .git \\) -prune -o -printf '%y %P\\n' | sort -k2 | head -500`
    );
    const lines = stdout.trim().split("\n").filter(Boolean).map((l) => (l.startsWith("d ") ? `${l.slice(2)}/` : l.slice(2)));
    return `Project folder: ${rel === "." ? "/" : rel} (also /data${rel === "." ? "" : "/" + rel})\n${lines.join("\n") || "(empty)"}${lines.length >= 500 ? "\n… (first 500 entries)" : ""}`;
  }),

  // Up to 3000 lines at a time (like the desktop app's; 2000 until 2026-12-16); a file up to 300 MB is read in pieces, streamed by awk on the
  // cloud computer (never loaded whole), and a very long line is cut at 2000 characters
  view_project_file: (sessionId, { path: file, start_line, end_line }) => withProject(sessionId, async (project, ssh) => {
    const { full, rel } = resolveInProject(project, file);
    const { stdout: size } = await ssh.execCommand(`[ -f ${q(full)} ] && stat -c %s ${q(full)}`);
    if (!size.trim()) throw new Error("File not found");
    if (Number(size) > VIEW_MAX_BYTES) throw new Error("File is too big to open here (over 300 MB)");
    const start = Math.max(1, Number(start_line) || 1);
    const last = Number(end_line) || start + 2999;
    const { stdout } = await ssh.execCommand(
      `awk -v s=${start} -v e=${last} 'NR>=s && NR<=e { l=$0; sub(/\\r$/, "", l); if (length(l) > 2000) l = substr(l, 1, 2000) "… (line cut)"; print NR ": " l } END { print "TOTAL " NR }' ${q(full)}`
    );
    const out = stdout.split("\n");
    const total = Number(out.pop()?.replace("TOTAL ", "")) || 0;
    const end = Math.min(total, last);
    const more = end < total ? `\n… ${total - end} more lines: read on with start_line ${end + 1}` : "";
    return `${rel} (lines ${start}-${end} of ${total})\n${out.join("\n")}${more}`;
  }),

  // Like Claude Code's Grep: ripgrep when the cloud computer has it (it also skips what .gitignore skips), else grep.
  // A folder or one file (path), only some files (glob), lines around each match (context), or only the file names
  // The same options as the desktop app's search: query is a regular expression by default (a bad one is searched as
  // plain text); output_mode "content" / "files" / "count"; before / after / context; multiline; type; offset pages
  search_project: (sessionId, { query, path: dir = "", regex = true, ignore_case = false, glob, context, before, after, files_only, output_mode, multiline, type, offset, max_results }) => withProject(sessionId, async (project, ssh) => {
    if (!query) return "Error: query is empty";
    // "getChatSession|copyInfo|chatInfo" with regex false: still any of those words, not the whole text with the bars
    const words = regex ? [] : String(query).split("|");
    if (words.length > 1 && words.every((w) => /^[\w.$-]+$/.test(w.trim()))) {
      query = words.map((w) => w.trim().replace(/[.$]/g, "\\$&")).join("|");
      regex = true;
    }
    let note = "";
    if (regex) { try { new RegExp(String(query)); } catch { regex = false; note = " (not a valid regular expression, so it was searched as plain text)"; } }
    const { full } = resolveInProject(project, dir);
    const where = q(path.posix.relative(projectHostDir(project), full) || ".");
    const mode = files_only || output_mode === "files" || output_mode === "files_with_matches" ? "files" : output_mode === "count" ? "count" : "content";
    const limit = Math.min(Math.max(Number(max_results) || 200, 1), 2000);
    const skip = Math.max(Number(offset) || 0, 0);
    const upTo50 = (n) => (mode === "content" ? Math.min(Math.max(Number(n) || 0, 0), 50) : 0);
    const [b, a] = [upTo50(before ?? context), upTo50(after ?? context)];
    const globs = String(Array.isArray(glob) ? glob.join(",") : glob || "").split(/[,\s]+/).filter(Boolean);
    const types = String(Array.isArray(type) ? type.join(",") : type || "").split(/[,\s]+/).filter((t) => /^[\w+-]+$/.test(t));
    const around = `${b ? ` -B ${b}` : ""}${a ? ` -A ${a}` : ""}`;
    const rg = `rg ${mode === "files" ? "-l" : mode === "count" ? "--count-matches -H" : `-nH --no-heading${around}`} --color never --no-require-git --hidden --max-columns 2000 --max-columns-preview --max-filesize 300M ` +
      `${SEARCH_SKIP.map((d) => `-g ${q(`!${d}`)}`).join(" ")} ${globs.map((g) => `-g ${q(g)}`).join(" ")} ${types.map((t) => `-t ${q(t)}`).join(" ")} ` +
      `${multiline ? "-U --multiline-dotall" : ""} ${ignore_case ? "-i" : "-s"} ${regex ? "" : "-F"} -f -`;
    // (no ripgrep: grep, without multiline and type)
    const grep = `grep -rI${mode === "files" ? "l" : mode === "count" ? "c" : "nH"}${around} ${regex ? "-E" : "-F"}${ignore_case ? " -i" : ""} ` +
      `${SEARCH_SKIP.map((d) => `--exclude-dir=${q(d)}`).join(" ")} ` +
      `${globs.map((g) => (g.startsWith("!") ? `--exclude=${q(g.slice(1).split("/").pop())}` : `--include=${q(g.split("/").pop())}`)).join(" ")} -f -`;
    // The full list goes to a temp file: the real totals are counted from it, and the page asked for is shown
    const { stdout } = await ssh.execCommand(
      `cd ${q(projectHostDir(project))} && t=$(mktemp) && { if command -v rg >/dev/null 2>&1; then ${rg} -- ${where}; else ${grep} -- ${where}${mode === "count" ? " | grep -v ':0$'" : ""}; fi; } | sed 's#^\\./##' > $t; ` +
      `echo "TOTAL $(grep -cE '^[^:]+:[0-9]+:' $t) $(grep -oE '^[^:]+:[0-9]+:' $t | cut -d: -f1 | sort -u | wc -l) $(grep -c '' $t) $(awk -F: '{s+=$NF} END{print s+0}' $t)"; ` +
      `tail -n +${skip + 1} $t | head -${limit} | cut -c1-2000; rm -f $t`,
      { stdin: String(query) }
    );
    const [first, ...rest] = stdout.split("\n");
    const [, lines = "0", files = "0", all = "0", sum = "0"] = (first || "").split(" ");
    const shown = rest.join("\n").trim();
    const page = skip ? ` (from result ${skip + 1})` : "";
    const next = Number(all) > skip + limit ? `; there are more: use offset ${skip + limit} for the next ${limit}, or narrow it with path, glob or type` : "";
    if (Number(all) === 0) return `No matches.${note}`;
    if (!shown) return `No more results after ${skip} (there were ${all}).${note}`;
    if (mode === "files") return `Found in ${all} file${all === "1" ? "" : "s"}${page}${next}.${note}\n${shown}`;
    if (mode === "count") return `Found in ${all} file${all === "1" ? "" : "s"} (${sum} matches)${page}${next}.${note}\n${shown}`;
    return `Found in ${files} file${files === "1" ? "" : "s"} (${lines} matching line${lines === "1" ? "" : "s"})${page}${next}.${note}\n${shown}`;
  }),

  // Like Claude Code's Glob: files by name ("Settings", "**/*.yml", "src/**/use*.ts"), newest first
  find_project_files: (sessionId, { pattern, path: dir = "", max_results }) => withProject(sessionId, async (project, ssh) => {
    if (!pattern) return "Error: pattern is empty";
    const { full } = resolveInProject(project, dir);
    const where = q(path.posix.relative(projectHostDir(project), full) || ".");
    const limit = Math.min(Math.max(Number(max_results) || 200, 1), 2000);
    const pats = String(pattern).split(/[,\s]+/).filter(Boolean).map((g) => (/[/*?[]/.test(g) ? g : `**/*${g}*`)); // a bare word finds names containing it
    const rg = `rg --files --no-require-git --hidden --sortr modified ${SEARCH_SKIP.map((d) => `-g ${q(`!${d}`)}`).join(" ")} ${pats.map((g) => `--iglob ${q(g)}`).join(" ")} ${where}`;
    const find = `find ${where} \\( ${SEARCH_SKIP.map((d) => `-name ${q(d)}`).join(" -o ")} \\) -prune -o -type f \\( ${pats.map((g) => `-iname ${q(g.split("/").pop())}`).join(" -o ")} \\) -print`;
    const { stdout } = await ssh.execCommand(
      `cd ${q(projectHostDir(project))} && t=$(mktemp) && { if command -v rg >/dev/null 2>&1; then ${rg}; else ${find}; fi; } 2>/dev/null | sed 's#^\\./##' > $t; ` +
      `echo "TOTAL $(grep -c '' $t)"; head -${limit} $t; rm -f $t`
    );
    const [first, ...rest] = stdout.split("\n");
    const total = Number((first || "").split(" ")[1]) || 0;
    if (!total) return `No file matches ${pats.join(", ")}.`;
    return `Found ${total} file${total === 1 ? "" : "s"}${total > limit ? ` (first ${limit}; narrow the pattern)` : ""}:\n${rest.join("\n").trim()}`;
  }),

  // New files only. A file that already exists is always changed with edit_project_file, never replaced whole.
  // A new file, or with overwrite a whole existing file replaced (like Claude Code's Write)
  write_project_file: (sessionId, { path: file, content = "", overwrite = false }) => withProject(sessionId, async (project, ssh) => {
    const { full, rel } = resolveInProject(project, file);
    const { stdout: exists } = await ssh.execCommand(`[ -d ${q(full)} ] && echo dir || { [ -e ${q(full)} ] && echo yes; }`);
    if (exists.trim() === "dir") return `Error: ${rel} is a folder.`;
    if (exists.trim() && !overwrite) return `Error: ${rel} already exists, so it was not changed. Change it with edit_project_file, or replace the whole file with overwrite: true (after reading it).`;
    await writeText(ssh, full, String(content));
    const total = String(content).split("\n").length;
    return `${exists.trim() ? "Replaced" : "Created"} ${rel} (${total} lines${exists.trim() ? "" : `, +${total} -0`}).${await problemsAfterWrite(ssh, project, full)}`;
  }),

  // One or more edits in one file. Each edit replaces old_text (which must be found exactly, once unless
  // allow_multiple) with new_text; start_line/end_line, when given, limit where old_text is looked for.
  // Line endings never matter (the file keeps its own); when the exact text isn't there, the same lines with
  // different spaces at their start/end are accepted if they appear exactly once.
  edit_project_file: (sessionId, { path: file, edits = [] }) => withProject(sessionId, async (project, ssh) => {
    const { full, rel } = resolveInProject(project, file);
    if (!Array.isArray(edits) || !edits.length) return "Error: edits is empty";
    const raw = await readText(ssh, full);
    const eol = raw.includes("\r\n") ? "\r\n" : "\n";
    let text = raw.replace(/\r\n/g, "\n");
    const original = text;
    const done = [];
    for (const [i, e] of edits.entries()) {
      let oldText = String(e?.old_text ?? "").replace(/\r\n/g, "\n");
      const newText = String(e?.new_text ?? "").replace(/\r\n/g, "\n");
      if (!oldText) return `Error in edit ${i + 1}: old_text is empty`;
      if (!text.includes(oldText)) {
        const loose = findLooseLines(text, oldText);
        if (loose.length === 1) oldText = loose[0];
        else if (loose.length > 1) return `Error in edit ${i + 1}: old_text matches ${loose.length} places (ignoring spaces). Add more surrounding text or a line range. Nothing was changed.`;
        else return `Error in edit ${i + 1}: old_text was not found${e.start_line || e.end_line ? " in that line range" : ""}. Nothing was changed.${closestLines(text, oldText)}`;
      }
      let from = 0;
      let to = text.length;
      if (e.start_line || e.end_line) {
        const lines = text.split("\n");
        const s = Math.max(1, Number(e.start_line) || 1);
        const en = Math.min(lines.length, Number(e.end_line) || lines.length);
        from = lines.slice(0, s - 1).reduce((n, l) => n + l.length + 1, 0);
        to = lines.slice(0, en).reduce((n, l) => n + l.length + 1, 0);
      }
      const part = text.slice(from, to);
      const count = part.split(oldText).length - 1;
      if (!count) return `Error in edit ${i + 1}: old_text was not found${e.start_line || e.end_line ? " in that line range" : ""}. Nothing was changed.`;
      if (count > 1 && !e.allow_multiple) return `Error in edit ${i + 1}: old_text was found ${count} times. Add more surrounding text, a line range, or set allow_multiple. Nothing was changed.`;
      text = text.slice(0, from) + part.split(oldText).join(newText) + text.slice(to);
      done.push(`edit ${i + 1}: ${count} place${count > 1 ? "s" : ""}`);
    }
    await writeText(ssh, full, eol === "\n" ? text : text.replace(/\n/g, eol));
    const { added, removed } = lineChange(original, text);
    return `Edited ${rel} (${done.join(", ")}, +${added} -${removed}).${await problemsAfterWrite(ssh, project, full)}`;
  }),

  push_project_to_github: (sessionId, { message, direct_to_main }) => withProject(sessionId, (project, ssh) => pushProject(project, ssh, message, { direct: direct_to_main === true || direct_to_main === "true" })),

  create_github_repo_for_project: (sessionId, args) => withProject(sessionId, (project, ssh) => createRepoForProject(project, ssh, args || {})),

  search_project_by_meaning: (sessionId, { query, max_results }) => withProject(sessionId, (project, ssh) => searchByMeaning(project, ssh, query, max_results)),

  // Long commands (dev servers, builds, test suites) run in the background while the AI keeps working
  start_background_command: (sessionId, { command }) => withProject(sessionId, (project, ssh) => startBackgroundJob(project, ssh, sessionId, command)),
  check_background_command: (sessionId, { job_id, run_inside }) => withProject(sessionId, (project, ssh) => checkBackgroundJob(ssh, sessionId, job_id, run_inside)),
  stop_background_command: (sessionId, { job_id }) => withProject(sessionId, (project, ssh) => stopBackgroundJob(ssh, sessionId, job_id)),

  update_project_github_repo: (sessionId, args) => withProject(sessionId, (project, ssh) => updateProjectRepo(project, ssh, args || {})),

  mastero_ask: (sessionId, args) => masteroAsk(sessionId, args || {}),

  // The Classgrid project's own name (what the user sees in Project Mode); same check as renaming it on the website
  rename_project: async (sessionId, { new_name }) => {
    const project = await projectForChat(sessionId);
    if (!project) return "No project is open in this chat. The user opens one with Project in the left sidebar, or with the project picker above the chat box.";
    const name = String(new_name || "").trim().slice(0, 80);
    if (!name) return "Error: give the new project name.";
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const taken = await IdeProject.findOne({ owner: project.owner, _id: { $ne: project._id }, name: new RegExp(`^${escaped}$`, "i") }).select("_id").lean();
    if (taken) return `The user already has a project called "${name}", so the project was not renamed.`;
    await IdeProject.updateOne({ _id: project._id }, { $set: { name } });
    const { default: AgentTask } = await import("../models/AgentTask.js");
    await AgentTask.updateMany({ project_id: String(project._id) }, { $set: { project_name: name } }).catch(() => {});
    return `Project renamed from "${project.name}" to "${name}".`;
  },
};

// Mastero, after the user's folder was put on GitHub (Studio's Mastero button): a card in the chat asks the user for the
// project's name or its photo. The card saves the answer itself; the answer comes back as the user's next message.
export async function masteroAsk(sessionId, { ask, suggestion }) {
  const project = await projectForChat(sessionId);
  if (!project) return "No project is open in this chat.";
  // The cards come only between the Mastero button and Finish (one step at a time, in order): never on a project that
  // isn't being made a Mastero project, and never again once it is one
  if (project.mastero) return `"${project.name}" is a Mastero project already (on GitHub: ${project.repo}). No card was shown; there is nothing left to finish.`;
  if (!project.masteroPending || !project.repo) return "No card was shown: Mastero hasn't started for this project. The user starts it with the Mastero button in the Project tab of the side pane.";
  const kind = ask === "logo" ? "logo" : ask === "confirm" ? "confirm" : "name";
  return JSON.stringify({
    shown: kind,
    project_id: String(project._id),
    project_name: project.name,
    repo: project.repo || null,
    logo: project.logo || null,
    suggestion: kind === "name" ? String(suggestion || "").trim().slice(0, 80) || null : null,
    note: "The card is on the user's screen now. End your answer here with one short line; their answer comes as their next message.",
  });
}

// Rename the project's GitHub repo or change its description, website or public/private setting.
// A new name is also saved on the project and in the downloaded code, so pushing keeps working.
export async function updateProjectRepo(project, ssh, { new_name, description, homepage, private: isPrivate }) {
  if (!project.repo) return "This project has no GitHub repo yet. Create one with create_github_repo_for_project.";
  const body = {};
  if (new_name !== undefined) {
    const n = String(new_name).trim();
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(n)) return "Error: the repo name can only use letters, numbers, dots, dashes and underscores.";
    body.name = n;
  }
  if (description !== undefined) body.description = String(description).slice(0, 300);
  if (homepage !== undefined) body.homepage = String(homepage).slice(0, 300);
  if (isPrivate !== undefined) body.private = !!isPrivate;
  if (!Object.keys(body).length) return "Error: nothing to change. Give new_name, description, homepage or private.";
  await connectDB();
  const owner = await githubUser(project.owner);
  // Through the Classgrid app when it is installed on the repo (needs its Administration permission),
  // else with the user's key as before
  const appKey = await repoAppToken(project.repo).catch(() => null);
  if (!appKey && !owner?.github_access_token) return "GitHub is not connected. The user connects it in AI Hub, then tries again.";

  const patch = (key) => fetch(`https://api.github.com/repos/${project.repo}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${key}`, Accept: "application/vnd.github+json", "User-Agent": "Classgrid", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let ghRes = await patch(appKey || owner.github_access_token);
  if (appKey && ghRes.status === 403 && owner?.github_access_token) ghRes = await patch(owner.github_access_token);
  const gh = await ghRes.json().catch(() => ({}));
  if (ghRes.status === 401) return "GitHub refused the saved key. The user reconnects GitHub in AI Hub, then tries again.";
  if (!ghRes.ok) return `Could not change the repo: ${gh.errors?.[0]?.message || gh.message || ghRes.status}`;

  const old = project.repo;
  if (gh.full_name && gh.full_name !== old) {
    await IdeProject.updateOne({ _id: project._id }, { $set: { repo: gh.full_name } });
    project.repo = gh.full_name;
    const dir = projectHostDir(project);
    await ssh.execCommand(`[ -d ${q(dir)}/.git ] && git -C ${q(dir)} remote set-url origin ${q(`https://github.com/${gh.full_name}.git`)}`);
  }
  const changed = [
    gh.full_name !== old && `renamed ${old} to ${gh.full_name}`,
    body.description !== undefined && "description updated",
    body.homepage !== undefined && "website updated",
    body.private !== undefined && `now ${gh.private ? "private" : "public"}`,
  ].filter(Boolean);
  return `Repo ${gh.full_name} (${gh.html_url}): ${changed.join(", ")}.`;
}

// A project made without a repo: make a new repo on the user's GitHub account, link it to the project and push the
// project's files to it, so it can be downloaded again later.
export async function createRepoForProject(project, ssh, { name, private: isPrivate = true, description, organization }) {
  if (project.repo) return `This project is already linked to ${project.repo}.`;
  const repoName = String(name || "").trim();
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(repoName)) return "Error: the repo name can only use letters, numbers, dots, dashes and underscores.";
  const org = organization ? String(organization).trim() : "";
  if (org && !/^[A-Za-z0-9-]{1,39}$/.test(org)) return "Error: that is not a GitHub organization name.";
  await connectDB();
  const owner = await githubUser(project.owner, "github_name github_email");

  // A new repo is always made with the user's own GitHub key, so GitHub itself checks that the user may make repos
  // there. Never with the Classgrid app: the app is installed on many accounts (Classgrid's own included), and
  // making repos with it would let any user add repos to an organization they don't belong to.
  if (!owner?.github_access_token) return "GitHub is not connected. The user connects it in AI Hub, then tries again.";
  const ghRes = await fetch(org ? `https://api.github.com/orgs/${org}/repos` : "https://api.github.com/user/repos", {
    method: "POST",
    headers: { Authorization: `Bearer ${owner.github_access_token}`, Accept: "application/vnd.github+json", "User-Agent": "Classgrid", "Content-Type": "application/json" },
    body: JSON.stringify({ name: repoName, private: isPrivate !== false, description: description ? String(description).slice(0, 300) : undefined }),
  });
  const gh = await ghRes.json().catch(() => ({}));
  if (ghRes.status === 401) return "GitHub refused the saved key. The user reconnects GitHub in AI Hub, then tries again.";
  if (!ghRes.ok) return `Could not create the repo: ${gh.errors?.[0]?.message || gh.message || ghRes.status}`;

  await IdeProject.updateOne({ _id: project._id }, { $set: { repo: gh.full_name } });
  project.repo = gh.full_name;

  const dir = projectHostDir(project);
  const branch = gh.default_branch || "main";
  await ssh.execCommand(`mkdir -p ${q(dir)} && cd ${q(dir)} && ([ -d .git ] || git init -q -b ${q(branch)})`);
  await ssh.execCommand(`git -C ${q(dir)} remote remove origin 2>/dev/null; git -C ${q(dir)} remote add origin ${q(`https://github.com/${gh.full_name}.git`)}`);
  await ssh.execCommand(`git -C ${q(dir)} config user.name ${q(owner?.github_name || "Classgrid")} && git -C ${q(dir)} config user.email ${q(owner?.github_email || "code@classgrid.in")}`);
  // The first push goes through the Classgrid app when the app is installed on the new repo (e.g. installed
  // for all the account's repos), else with the user's key as before
  const appKey = await repoAppToken(gh.full_name).catch(() => null);
  await ssh.execCommand(`${excludeGuide(dir)}; git -C ${q(dir)} add -A`);
  const { stdout: staged } = await ssh.execCommand(`git -C ${q(dir)} diff --cached --stat | tail -1`);
  const me = classgridAuthor(); // GitHub lists only main authors as contributors: Classgrid AI is the author, the user co-author
  const userLine = userCoAuthorLine(owner);
  if (staged.trim()) await ssh.execCommand(`git -C ${q(dir)} -c user.name=${q(me.name)} -c user.email=${q(me.email)} commit -q -F -`, { stdin: `First version${userLine ? `\n\n${userLine}` : ""}\n` });
  const { stdout: hasCommit } = await ssh.execCommand(`git -C ${q(dir)} rev-parse -q --verify HEAD`);
  if (!hasCommit.trim()) return `Created ${gh.private ? "private" : "public"} repo ${gh.full_name} (${gh.html_url}) and linked it to this project. The project has no files yet, so nothing was pushed.`;
  const auth = Buffer.from(`x-access-token:${appKey || owner.github_access_token}`).toString("base64");
  const push = await ssh.execCommand(
    `GIT_TERMINAL_PROMPT=0 GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic ${auth}" ` +
    `git -C ${q(dir)} push -u origin HEAD:${q(branch)} 2>&1 | tail -5`
  );
  const out = (push.stdout || push.stderr || "").split(auth).join("***");
  if (/rejected|error|fatal/i.test(out)) return `Created and linked ${gh.full_name}, but the first push failed: ${out.slice(0, 800)}`;
  return `Created ${gh.private ? "private" : "public"} repo ${gh.full_name} (${gh.html_url}), linked it to this project and pushed the project's files${staged.trim() ? ` (${staged.trim()})` : ""}.`;
}

// One open PR per project: the branch of the repo's open Classgrid pull request (into base), if there is one.
// New work goes on top of it and is pushed to it, so a change that is not merged yet is never left out of the next.
export async function openClassgridPrBranch(repo, key, base) {
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/pulls?state=open&per_page=50${base ? `&base=${encodeURIComponent(base)}` : ""}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/vnd.github+json", "User-Agent": "Classgrid" },
    });
    if (!r.ok) return null;
    const prs = (await r.json()).filter((p) => String(p?.head?.ref || "").startsWith("classgrid/")
      && String(p?.head?.repo?.full_name || "").toLowerCase() === String(repo).toLowerCase());
    prs.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
    return prs[0]?.head?.ref || null;
  } catch {
    return null;
  }
}

// The user asked for it: the changes go straight to the repo's main (default) branch with the user's own GitHub
// account, with no pull request. GitHub's newest main is taken first and the changes are put on top of it.
async function pushStraightToMain(project, ssh, dir, key, staged, as) {
  const auth = Buffer.from(`x-access-token:${key}`).toString("base64");
  const gitAuth = `GIT_TERMINAL_PROMPT=0 GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic ${auth}"`;
  const hide = (s) => String(s || "").split(auth).join("***");
  const r = await fetch(`https://api.github.com/repos/${project.repo}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/vnd.github+json", "User-Agent": "Classgrid" },
  }).catch(() => null);
  if (r?.status === 404) return `The user's GitHub account can't see ${project.repo}, so it can't push there.`;
  const info = r?.ok ? await r.json().catch(() => ({})) : {};
  if (info.permissions && !info.permissions.push) return `The user's GitHub account has no write access to ${project.repo}, so it can't push there.`;
  const main = info.default_branch || "main";
  // The download keeps only recent history: get all of it, so GitHub's main and these changes can be joined
  await ssh.execCommand(`${gitAuth} git -C ${q(dir)} fetch -q --unshallow origin 2>/dev/null`);
  const got = await ssh.execCommand(`${gitAuth} git -C ${q(dir)} fetch -q origin ${q(`+refs/heads/${main}:refs/remotes/origin/${main}`)}`);
  if (got.code) return `Could not get the latest ${main} branch: ${hide(got.stderr || got.stdout).slice(0, 300)}`;
  const { stdout: ahead } = await ssh.execCommand(`git -C ${q(dir)} rev-list --count ${q(`origin/${main}`)}..HEAD`);
  if (ahead.trim() === "0") return `Nothing new to push: ${project.repo} (${main}) already has all of this project's changes.`;
  const rebase = await ssh.execCommand(`git -C ${q(dir)} ${as} rebase -q ${q(`origin/${main}`)}`);
  if (rebase.code) {
    await ssh.execCommand(`git -C ${q(dir)} rebase --abort 2>/dev/null`);
    const { stdout: files } = await ssh.execCommand(`git -C ${q(dir)} diff --name-only ${q(`origin/${main}`)} HEAD 2>/dev/null | head -20 | paste -sd, -`);
    return `Push stopped: ${main} on GitHub changes the same lines as this project's changes, so they could not be joined by themselves. Nothing was lost. Files that differ: ${files.trim() || "unknown"}.`;
  }
  const push = await ssh.execCommand(`${gitAuth} git -C ${q(dir)} push origin ${q(`HEAD:refs/heads/${main}`)} 2>&1 | tail -5`);
  const out = hide(push.stdout || push.stderr);
  if (/rejected|error|fatal/i.test(out)) return `Push failed: ${out.slice(0, 800)}`;
  return `${staged.trim() ? `Committed (${staged.trim()}) and pushed` : "Pushed"} straight to ${project.repo} (${main}) with the user's own GitHub account. No pull request: https://github.com/${project.repo}/tree/${main}`;
}

// Accounts whose pushes always go straight to main with their own GitHub account, never a pull request (the owner
// asked for this for his own account, 2026-10-31)
const ALWAYS_DIRECT_PUSH_EMAILS = new Set(["nikhil.shinde@classgrid.in", ...MASTER_EMAILS]);

export async function pushProject(project, ssh, message, { direct: askedDirect = false } = {}) {
  if (!project.repo) return "This project has no GitHub repo yet. Create one with create_github_repo_for_project.";
  const msg = String(message || "").trim().slice(0, 500);
  if (!msg) return "Error: a commit message is needed";
  await connectDB();
  // With the Classgrid GitHub app set up, the push goes through the app installed on the repo (never the user's
  // own GitHub key). The commit is in the user's name with Classgrid AI as co-author, so both show as contributors.
  const owner = await githubUser(project.owner, "github_name github_email email");
  // A Mastero project (owner, 2026-11-07): GitHub's main branch is the one master copy both places work on, so its
  // pushes go straight there, never to a classgrid/ branch and pull request (the computer copy pulls them)
  const directToMain = askedDirect || !!project.mastero || ALWAYS_DIRECT_PUSH_EMAILS.has(String(owner?.email || "").toLowerCase());
  let key;
  if (directToMain) {
    // Straight to main with the user's own GitHub account (only when the user asks for it)
    if (!owner?.github_access_token) return "GitHub is not connected. The user connects it in AI Hub, then tries again.";
    key = owner.github_access_token;
  } else if (githubAppReady()) {
    key = await repoAppToken(project.repo).catch(() => null);
    if (!key) return `The Classgrid app is not installed on ${project.repo}. The user installs it on this repo (${githubAppInstallUrl()}), then tries again.`;
  } else {
    if (!owner?.github_access_token) return "GitHub is not connected. The user connects it in AI Hub, then tries again.";
    key = owner.github_access_token;
  }
  const me = classgridAuthor(); // GitHub lists only main authors as contributors: Classgrid AI is the author, the user co-author
  const as = `-c user.name=${q(me.name)} -c user.email=${q(me.email)}`;
  const userLine = userCoAuthorLine(owner);

  const dir = projectHostDir(project);
  const { stdout: isRepo } = await ssh.execCommand(`[ -d ${q(dir)}/.git ] && echo yes`);
  if (!isRepo.trim()) return "The project code is not downloaded. Open the project first (Project in the left sidebar).";

  await ssh.execCommand(`${excludeGuide(dir)}; git -C ${q(dir)} add -A`);
  const { stdout: staged } = await ssh.execCommand(`git -C ${q(dir)} diff --cached --stat | tail -1`);
  if (staged.trim()) {
    const commit = await ssh.execCommand(`git -C ${q(dir)} ${as} commit -q -F -`, { stdin: `${msg}${userLine ? `\n\n${userLine}` : ""}\n` });
    if (commit.code) return `Commit failed: ${(commit.stderr || commit.stdout).slice(0, 500)}`;
  }
  if (directToMain) return pushStraightToMain(project, ssh, dir, key, staged, as);
  // Owner's rule: the AI never pushes straight to the repo's main branch. Its work goes on a classgrid/ branch
  // with a pull request, and the repo owner merges it. GITHUB_DIRECT_PUSH=1 in the server .env allows direct pushes.
  const direct = process.env.GITHUB_DIRECT_PUSH === "1";
  const auth = Buffer.from(`x-access-token:${key}`).toString("base64");
  const gitAuth = `GIT_TERMINAL_PROMPT=0 GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic ${auth}"`;
  let branch = (await ssh.execCommand(`git -C ${q(dir)} rev-parse --abbrev-ref HEAD`)).stdout.trim() || "main";
  let base = null;
  if (!direct && branch.startsWith("classgrid/")) {
    // The pull request of this branch was merged (or closed): the new work goes to a new pull request made from
    // the latest main branch, never to the old branch
    const r = await fetch(`https://api.github.com/repos/${project.repo}/pulls?state=all&head=${encodeURIComponent(`${project.repo.split("/")[0]}:${branch}`)}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/vnd.github+json", "User-Agent": "Classgrid" },
    }).catch(() => null);
    const prs = r?.ok ? await r.json().catch(() => []) : [];
    if (Array.isArray(prs) && prs.length && !prs.some((p) => p.state === "open")) {
      const oldBranch = branch;
      base = prs[0].base?.ref || "main";
      const ref = (name) => q(`+refs/heads/${name}:refs/remotes/origin/${name}`);
      const got = await ssh.execCommand(`${gitAuth} git -C ${q(dir)} fetch -q --depth=200 origin ${ref(base)} ${ref(oldBranch)}`);
      if (got.code) return `Could not get the latest ${base} branch: ${(got.stderr || got.stdout).split(auth).join("***").slice(0, 300)}`;
      const { stdout: ahead } = await ssh.execCommand(`git -C ${q(dir)} rev-list --count ${q(`origin/${oldBranch}`)}..HEAD`);
      if (ahead.trim() === "0") return `Nothing new to push: the pull request of ${oldBranch} is already ${prs[0].merged_at ? "merged" : "closed"} and there are no new changes.`;
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
      branch = `classgrid/${stamp}`;
      const sw = await ssh.execCommand(`git -C ${q(dir)} checkout -q -B ${q(branch)}`);
      if (sw.code) return `Could not make the pull request branch: ${(sw.stderr || sw.stdout).slice(0, 300)}`;
      const moved = await ssh.execCommand(`git -C ${q(dir)} ${as} rebase -q --onto ${q(`origin/${base}`)} ${q(`origin/${oldBranch}`)}`);
      if (moved.code) {
        await ssh.execCommand(`git -C ${q(dir)} rebase --abort 2>/dev/null; git -C ${q(dir)} checkout -q ${q(oldBranch)}`);
        return `Push stopped: ${base} has changes to the same lines as this project's new changes, so they could not be joined by themselves. Nothing was lost.`;
      }
    }
  } else if (!direct) {
    const { stdout: ahead } = await ssh.execCommand(`git -C ${q(dir)} rev-list --count ${q(`origin/${branch}`)}..HEAD 2>/dev/null || echo 1`);
    if (ahead.trim() === "0") return `Nothing new to push: ${project.repo} (${branch}) already has all of this project's changes.`;
    base = branch;
    // A Classgrid pull request that is still open gets these commits too (one open PR per project); else a new one
    const openBranch = await openClassgridPrBranch(project.repo, key, base);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
    const prBranch = openBranch || `classgrid/${stamp}`;
    const sw = await ssh.execCommand(`git -C ${q(dir)} checkout -q -B ${q(prBranch)}`);
    if (sw.code) return `Could not make the pull request branch: ${(sw.stderr || sw.stdout).slice(0, 300)}`;
    branch = prBranch;
    if (openBranch) {
      // The download keeps only recent history: fetch enough of both branches, then put only the new commits on top of the open PR
      const ref = (name) => q(`+refs/heads/${name}:refs/remotes/origin/${name}`);
      const got = await ssh.execCommand(`${gitAuth} git -C ${q(dir)} fetch -q --depth=200 origin ${ref(base)} ${ref(openBranch)}`);
      if (got.code) return `Could not get the open pull request branch ${openBranch}: ${(got.stderr || got.stdout).split(auth).join("***").slice(0, 300)}`;
      const moved = await ssh.execCommand(`git -C ${q(dir)} ${as} rebase -q --onto ${q(`origin/${openBranch}`)} ${q(`origin/${base}`)}`);
      if (moved.code) {
        await ssh.execCommand(`git -C ${q(dir)} rebase --abort 2>/dev/null; git -C ${q(dir)} checkout -q ${q(base)}`);
        const { stdout: files } = await ssh.execCommand(`git -C ${q(dir)} diff --name-only ${q(`origin/${openBranch}`)} HEAD 2>/dev/null | head -20 | paste -sd, -`);
        return `Push stopped: the open pull request (branch ${openBranch}) changes the same lines as this project's new changes, so they could not be joined by themselves. Nothing was lost. Files that differ: ${files.trim() || "unknown"}.`;
      }
    }
  }
  // Someone else may have pushed to the same branch since the project was downloaded: take their commits
  // first and put ours on top, so the push is not rejected. If the same lines were changed, stop and say so.
  const b = q(branch);
  const pulled = await ssh.execCommand(`${gitAuth} git -C ${q(dir)} fetch -q origin ${b}`);
  if (!pulled.code) { // the branch is on GitHub (a brand-new empty repo or a new PR branch has nothing to take)
    const rebase = await ssh.execCommand(`git -C ${q(dir)} ${as || "-c user.name=Classgrid -c user.email=code@classgrid.in"} rebase -q FETCH_HEAD`);
    if (rebase.code) {
      await ssh.execCommand(`git -C ${q(dir)} rebase --abort 2>/dev/null`);
      const { stdout: files } = await ssh.execCommand(`git -C ${q(dir)} diff --name-only HEAD FETCH_HEAD 2>/dev/null | head -20 | paste -sd, -`);
      return `Push stopped: GitHub has new commits that change the same lines as this project's changes, so they could not be joined by themselves. Nothing was lost. Files that differ: ${files.trim() || "unknown"}.`;
    }
  }
  const push = await ssh.execCommand(`${gitAuth} git -C ${q(dir)} push -u origin HEAD 2>&1 | tail -5`);
  const out = (push.stdout || push.stderr || "").split(auth).join("***");
  if (/rejected|error|fatal/i.test(out)) return `Push failed: ${out.slice(0, 800)}`;
  const done = staged.trim() ? `Committed (${staged.trim()}) and pushed` : "Nothing new to commit; pushed";
  if (direct) return `${done} to ${project.repo} (${branch}).`;

  // The pull request for this branch: the open one if it exists (new pushes update it), else a new one
  const ghApi = async (path, init = {}) => {
    const r = await fetch(`https://api.github.com/repos/${project.repo}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${key}`, Accept: "application/vnd.github+json", "User-Agent": "Classgrid", "Content-Type": "application/json" },
    });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
  };
  const repoOwner = project.repo.split("/")[0];
  const open = await ghApi(`/pulls?state=open&head=${encodeURIComponent(`${repoOwner}:${branch}`)}`);
  let pr = Array.isArray(open.data) ? open.data[0] : null;
  if (!pr) {
    if (!base) base = (await ghApi("")).data.default_branch || "main";
    const made = await ghApi("/pulls", {
      method: "POST",
      body: JSON.stringify({ title: msg.split("\n")[0].slice(0, 200), head: branch, base, body: msg }),
    });
    if (!made.ok) return `${done} to the branch ${branch} of ${project.repo}, but the pull request could not be opened: ${made.data.errors?.[0]?.message || made.data.message || made.status}`;
    pr = made.data;
  }
  return `${done} to the branch ${branch} of ${project.repo} (not to ${pr.base?.ref || base || "the main branch"}). Pull request #${pr.number}: ${pr.html_url}. It is not merged: the repo owner reviews and merges it on GitHub.`;
}

// Open a project file in the owner's code editor at given lines (or at the given text). The Classgrid add-on in
// the editor box watches /home/workspace/.classgrid/open.json and opens what it names.
// With plan: true (the plan card's "View Plan"), the plan file is picked from the plan/ folder: the .md file whose
// name shares the most words with planTitle, else the newest one.
async function findPlanFile(project, ssh, planTitle) {
  const { full } = resolveInProject(project, "plan");
  const { stdout } = await ssh.execCommand(`ls -t ${q(full)}/*.md 2>/dev/null | head -50`);
  const names = stdout.trim().split("\n").filter(Boolean).map((p) => p.split("/").pop());
  if (!names.length) throw new Error("There is no plan file in the plan/ folder yet");
  const words = String(planTitle || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  let best = names[0], bestScore = 0; // names are newest first
  for (const n of names) {
    const score = words.filter((w) => n.toLowerCase().includes(w)).length;
    if (score > bestScore) { best = n; bestScore = score; }
  }
  return `plan/${best}`;
}

export async function revealInEditor(project, ssh, { path: file, startLine, endLine, find, plan, planTitle }) {
  if (plan && !file) file = await findPlanFile(project, ssh, planTitle);
  let { full, rel } = resolveInProject(project, file);
  let { stdout: kind } = await ssh.execCommand(`if [ -d ${q(full)} ]; then echo folder; elif [ -f ${q(full)} ]; then echo file; fi`);
  if (!kind.trim()) {
    // Often only the file name is written (e.g. "ApprovalCard.tsx"): look for it by name in the whole project,
    // and open the match with the shortest path
    const name = String(file || "").replace(/\\/g, "/").split("/").filter(Boolean).pop() || "";
    if (/^[\w.@-]+$/.test(name)) {
      const root = projectHostDir(project);
      const { stdout: hits } = await ssh.execCommand(
        `find ${q(root)} \\( -name node_modules -o -name .git \\) -prune -o -name ${q(name)} -print 2>/dev/null | awk '{ print length, $0 }' | sort -n | head -1 | cut -d' ' -f2-`
      );
      if (hits.trim()) {
        ({ full, rel } = resolveInProject(project, hits.trim().slice(root.length + 1)));
        ({ stdout: kind } = await ssh.execCommand(`if [ -d ${q(full)} ]; then echo folder; elif [ -f ${q(full)} ]; then echo file; fi`));
      }
    }
  }
  if (!kind.trim()) throw new Error(`${rel} is not in this project`);
  const folder = kind.trim() === "folder";
  const inBox = full.replace(`/home/ubuntu/ide_users/${project.owner}`, "/home/workspace");
  const req = JSON.stringify({
    path: inBox,
    folder: folder || undefined,
    startLine: Number(startLine) || undefined,
    endLine: Number(endLine) || undefined,
    find: find ? String(find).slice(0, 2000) : undefined,
    stamp: Date.now(),
  });
  const dir = `/home/ubuntu/ide_users/${project.owner}/.classgrid`;
  const res = await ssh.execCommand(`mkdir -p ${q(dir)} && cat > ${q(dir)}/open.tmp && mv ${q(dir)}/open.tmp ${q(dir)}/open.json`, { stdin: req });
  if (res.code) throw new Error("Could not open the file in the editor");
}

// Which project files a code/terminal run changed: a snapshot of the whole folder (as a git tree, without touching
// the user's git index) before and after the run, then the difference between the two.
// Downloaded packages and build output are never the user's work, even when the project has no .gitignore
// for them: thousands of their files would fill "files changed" and make every snapshot slow.
const SNAPSHOT_SKIP = ["node_modules", "dist", "build", ".next", ".venv", "venv", "__pycache__", ".cache"]
  .map((d) => `':(exclude,glob)**/${d}/**'`).join(" ");

export async function projectSnapshot(ssh, project) {
  const dir = projectHostDir(project);
  const idx = `/tmp/cg-index-${project._id}-${Date.now()}`;
  const { stdout, code } = await ssh.execCommand(
    `[ -d ${q(dir)}/.git ] && cd ${q(dir)} && GIT_INDEX_FILE=${idx} git add -A -- . ${SNAPSHOT_SKIP} 2>/dev/null && GIT_INDEX_FILE=${idx} git write-tree; rm -f ${idx}`
  );
  return code === 0 && /^[0-9a-f]{40}$/.test(stdout.trim()) ? stdout.trim() : null;
}

export async function projectChangesBetween(ssh, project, before, after) {
  if (!before || !after || before === after) return [];
  const { stdout } = await ssh.execCommand(`git -C ${q(projectHostDir(project))} diff --numstat ${before} ${after} | head -50`);
  return stdout.trim().split("\n").filter(Boolean).map((l) => {
    const [a, r, ...file] = l.split("\t");
    return { file: file.join("\t"), added: Number(a) || 0, removed: Number(r) || 0 };
  });
}

export const formatProjectChanges = (changes) =>
  changes.length ? `\n\nFILES CHANGED IN PROJECT:\n${changes.map((c) => `+${c.added} -${c.removed} ${c.file}`).join("\n")}` : "";

// ── What the user sees in the editor, for the AI ─────────────────────────────────────────────────────────
// Read from the user's own editor box (the Classgrid add-on keeps .classgrid/context.json up to date), plus the
// changes the user made themselves since the AI's last answer (project snapshot at the end of each answer).
const LAST_SNAPSHOT = (sessionId) => `ide:lastsnap:${sessionId}`;

export async function rememberProjectSnapshot(sessionId) {
  const project = await projectForChat(sessionId);
  if (!project) return;
  let ssh;
  try {
    ssh = await sandboxSsh();
    const snap = await projectSnapshot(ssh, project);
    if (snap) await redis.set(LAST_SNAPSHOT(sessionId), snap, "EX", 7 * 24 * 60 * 60);
  } finally {
    ssh?.dispose();
  }
}

// Only sent in Project Mode chats (a chat linked to a project); chats with no project (conversations) never get these
// --- Search by meaning ---------------------------------------------------------------------------------------
// Code is cut into chunks and turned into meaning vectors (Cloudflare embeddings). The vectors live in one index
// file per project on the sandbox (infra/ide/files/semindex.py), never in a database; only changed files are
// sent again, so later searches are fast. The first search on a big project takes a minute or two.
const SEM_MODEL = "@cf/baai/bge-small-en-v1.5";
const SEM_SCRIPT = "/home/ubuntu/ide_branding/semindex.py";

async function embedTexts(texts) {
  // Batches of 100, 4 at a time (the first index of a big project has thousands of chunks)
  const batches = [];
  for (let i = 0; i < texts.length; i += 100) batches.push(texts.slice(i, i + 100));
  const results = new Array(batches.length);
  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const n = next++;
      for (let attempt = 1; ; attempt++) {
        const res = await cfAiFetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${SEM_MODEL}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_WORKERS_AI_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({ text: batches[n] }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(data?.result?.data)) { results[n] = data.result.data; break; }
        if (res.status === 429 && attempt < 4) { await new Promise((r) => setTimeout(r, 3000 * attempt)); continue; }
        throw new Error(`embedding failed (${res.status})`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, batches.length) }, worker));
  return results.flat();
}

// What search_project_by_meaning answers when Cloudflare's daily cap refuses its embeddings (a search by meaning has
// no Claude stand-in: Claude makes no embeddings). Read by the model, which tells the user what it does next: plain
// words and the way on, not the cap's own wording ("Cloudflare AI is paused for today: 9512 of 9500 Neurons used"),
// which the model used to repeat to the person.
export const MEANING_SEARCH_PAUSED = "Search by meaning is not available right now. Use search_project (text search for names and words) or find_project_files instead.";
// The embeddings of a search by meaning, or MEANING_SEARCH_PAUSED when the cap refuses them (any other failure goes up)
export async function meaningVectors(texts, embed = embedTexts) {
  try {
    return { vectors: await embed(texts) };
  } catch (e) {
    if (isCfNeuronCapError(e)) return { paused: MEANING_SEARCH_PAUSED };
    throw e;
  }
}

// One search at a time per project: two at once (the AI and its helpers) wrote the same index file together and broke it
const SEM_RUNS = new Map();
function searchByMeaning(project, ssh, query, maxResults) {
  const key = String(project._id);
  const run = (SEM_RUNS.get(key) || Promise.resolve()).catch(() => {}).then(() => searchByMeaningNow(project, ssh, query, maxResults));
  SEM_RUNS.set(key, run);
  run.finally(() => { if (SEM_RUNS.get(key) === run) SEM_RUNS.delete(key); }).catch(() => {});
  return run;
}

async function searchByMeaningNow(project, ssh, query, maxResults) {
  const question = String(query || "").trim();
  if (!question) return "Error: query is empty";
  const k = Math.min(Math.max(Number(maxResults) || 8, 1), 15);
  const dir = projectHostDir(project);
  const { stdout: hasCode } = await ssh.execCommand(`[ -n "$(ls -A ${q(dir)} 2>/dev/null)" ] && echo yes`);
  if (!hasCode.trim()) return "The project's code is not downloaded right now. The user opens the project first (Project in the left sidebar).";
  const index = `/home/ubuntu/ide_users/${project.owner}/.classgrid/semindex/${project._id}.json`;

  const planned = await ssh.execCommand(`python3 ${SEM_SCRIPT} plan ${q(dir)} ${q(index)}`);
  let plan;
  try { plan = JSON.parse(planned.stdout); } catch { return `Error: could not read the project (${(planned.stderr || "").trim().slice(-300)})`; }
  const todo = plan.todo || [];
  if (todo.length) {
    const made = await meaningVectors(todo.map((c) => c.text));
    if (made.paused) return made.paused;
    const vectors = made.vectors;
    for (let i = 0; i < todo.length; i += 1000) {
      // A chunk the embedding service gave no vector for is left out (it would break the index file)
      const part = todo.slice(i, i + 1000).map((c, j) => ({ file: c.file, start: c.start, end: c.end, sha: c.sha, vec: vectors[i + j] })).filter((c) => Array.isArray(c.vec) && c.vec.length);
      if (!part.length) continue;
      const added = await ssh.execCommand(`python3 ${SEM_SCRIPT} add ${q(index)}`, { stdin: JSON.stringify(part) });
      // The real error is the last line of Python's message
      if (added.code) return `Error: could not save the search index (${(added.stderr || "").trim().slice(-300)})`;
    }
  }
  const asked = await meaningVectors([question]);
  if (asked.paused) return asked.paused;
  const [qvec] = asked.vectors;
  const found = await ssh.execCommand(`python3 ${SEM_SCRIPT} search ${q(index)} ${k}`, { stdin: JSON.stringify(qvec) });
  let hits;
  try { hits = JSON.parse(found.stdout); } catch { return "Error: the search failed"; }
  if (!hits.length) return "Nothing found (the project has no searchable code files).";

  // A short look at each match: its first lines
  const lines = [`Best matches for "${question}" (by meaning, ${plan.total} code chunks searched${plan.capped ? ", big project: only part of it is indexed" : ""}):`];
  for (const [n, h] of hits.entries()) {
    const { stdout: preview } = await ssh.execCommand(`sed -n '${h.start},${Math.min(h.end, h.start + 7)}p' ${q(`${dir}/${h.file}`)} 2>/dev/null | head -c 600`);
    lines.push(`${n + 1}. ${h.file}:${h.start}-${h.end} (match ${h.score})\n${preview.split("\n").map((l) => `   ${l}`).join("\n").trimEnd()}`);
  }
  return lines.join("\n");
}

// --- Background jobs ---------------------------------------------------------------------------------------
// One container per job on the sandbox, with the same walls as a terminal run (the project at /data, the owner's
// package cache, no server secrets), its own memory and CPU limits, and a 30-minute limit. Output is read with
// docker logs. Stopped jobs are cleared by the box reaper. At most 3 running jobs per chat.
const BG_MAX_RUNNING = 3;
const bgPrefix = (sessionId) => `ai-bg-${String(sessionId).replace(/[^a-zA-Z0-9]/g, "").slice(0, 12)}-`;
const bgName = (sessionId, jobId) => `${bgPrefix(sessionId)}${jobId}`;
const userNet = (userId) => `cg-user-${String(userId).replace(/[^a-f0-9]/gi, "").slice(0, 24)}`;

// Studio's browser: the address on the user's private network of this chat's newest running background job (where
// its dev server runs), or null
export async function chatServerAddress(userId, sessionId) {
  if (!sessionId) return null;
  const ssh = await sandboxSsh();
  try {
    const net = userNet(userId);
    const { stdout } = await ssh.execCommand(`docker ps -q -f name=^${bgPrefix(sessionId)} | head -1`);
    const id = stdout.trim();
    if (!/^[a-f0-9]{6,64}$/.test(id)) return null;
    await ssh.execCommand(`docker network create --internal ${net} >/dev/null 2>&1; docker network connect ${net} ${id} >/dev/null 2>&1; docker network connect ${net} studio-b-${userId} >/dev/null 2>&1; true`);
    const { stdout: ip } = await ssh.execCommand(`docker inspect -f '{{with index .NetworkSettings.Networks "${net}"}}{{.IPAddress}}{{end}}' ${id}`);
    return /^\d+\.\d+\.\d+\.\d+$/.test(ip.trim()) ? ip.trim() : null;
  } finally {
    ssh.dispose();
  }
}

async function startBackgroundJob(project, ssh, sessionId, command) {
  const cmd = String(command || "").trim();
  if (!cmd) return "Error: command is empty";
  const { stdout: running } = await ssh.execCommand(`docker ps -q -f name=^${bgPrefix(sessionId)} | wc -l`);
  if (Number(running.trim()) >= BG_MAX_RUNNING) return `Error: ${BG_MAX_RUNNING} background commands are already running in this chat. Stop one with stop_background_command first.`;
  const { stdout: freeMb } = await ssh.execCommand(`awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo`);
  if (Number(freeMb) < 1200) return "Error: the sandbox is busy right now (not enough free memory). Try again in a few minutes.";

  // The plan's cloud computer hours and how many chats run at once; the labels say whose job this is
  const { cloudComputerGate } = await import("./cloud-computer-limit.service.js");
  const cloud = await cloudComputerGate(ssh, { userId: String(project.owner), sessionId });
  if (!cloud.allowed) return `Error: ${cloud.error}`;

  const jobId = Math.random().toString(16).slice(2, 10);
  const userDir = `/home/ubuntu/ide_users/${project.owner}`;
  const dir = `${userDir}/projects/${project._id}`;
  const chatDir = `/home/ubuntu/sandbox_data/${sessionId}`;
  const script = `${chatDir}/bg-${jobId}.sh`;
  const write = await ssh.execCommand(`mkdir -p ${q(chatDir)} ${q(userDir)}/.cache && cat > ${q(script)}`, { stdin: cmd + "\n" });
  if (write.code) return "Error: could not prepare the command";
  const run = await ssh.execCommand(
    `docker run -d --name ${bgName(sessionId, jobId)} --label classgrid-bg=1 ${cloud.label} --memory 1g --memory-swap 1g --cpus 1 --pids-limit 512 ` +
    `-v ${q(dir)}:/data -v ${q(dir)}:/home/workspace/projects/${project._id} -v ${q(chatDir)}:/cg:ro ` +
    `-v ${q(userDir)}/.cache:/home/workspace/.cache -e npm_config_cache=/home/workspace/.cache/npm -e PIP_CACHE_DIR=/home/workspace/.cache/pip ` +
    `-w /data classgrid-ai-sandbox timeout 1800 bash /cg/bg-${jobId}.sh`
  );
  if (run.code) return `Error: could not start it: ${(run.stderr || run.stdout).slice(0, 300)}`;
  // Studio: the user's own private network joins this job and their live browser, so the browser can open a server
  // the job starts (http://localhost:<port> in browser_open). Nobody else's containers are on it.
  const net = userNet(project.owner);
  await ssh.execCommand(`docker network create --internal ${net} >/dev/null 2>&1; docker network connect ${net} ${bgName(sessionId, jobId)} >/dev/null 2>&1; docker network connect ${net} studio-b-${project.owner} >/dev/null 2>&1; true`);
  return `Started background command ${jobId}. It keeps running while you work (up to 30 minutes). Check it with check_background_command (job_id "${jobId}"); to test a server it started, pass run_inside, e.g. "curl -s localhost:3000". Stop it with stop_background_command.`;
}

async function checkBackgroundJob(ssh, sessionId, jobId, runInside) {
  if (!/^[a-f0-9]{8}$/.test(String(jobId || ""))) return "Error: unknown job_id";
  const name = bgName(sessionId, jobId);
  const { stdout: state, code } = await ssh.execCommand(`docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' ${name}`);
  if (code) return `No background command ${jobId} in this chat (it may have finished long ago and been cleared).`;
  const [status, exitCode] = state.trim().split(" ");
  const { stdout: logs, stderr: errLogs } = await ssh.execCommand(`docker logs --tail 60 ${name} 2>&1`);
  let out = `Background command ${jobId}: ${status === "running" ? "still running" : `finished (exit code ${exitCode})`}.\nLast output:\n${(logs || errLogs || "(no output yet)").slice(-4000)}`;
  if (runInside && status === "running") {
    const r = await ssh.execCommand(`timeout 25 docker exec ${name} bash -c ${q(String(runInside))} 2>&1 | head -c 3000`);
    out += `\n\nOutput of "${String(runInside).slice(0, 200)}" inside it:\n${r.stdout || r.stderr || "(nothing)"}`;
  }
  return out;
}

async function stopBackgroundJob(ssh, sessionId, jobId) {
  if (!/^[a-f0-9]{8}$/.test(String(jobId || ""))) return "Error: unknown job_id";
  const { code } = await ssh.execCommand(`docker rm -f ${bgName(sessionId, jobId)}`);
  return code ? `No background command ${jobId} in this chat.` : `Stopped background command ${jobId}.`;
}

// The project's own instructions for AI agents, if the repo has them (first one found), read every turn
const RULES_FILES = ["AGENTS.md", "CLAUDE.md", ".classgrid/rules.md", ".cursorrules", ".github/copilot-instructions.md"];
async function projectRulesFile(ssh, project) {
  const dir = projectHostDir(project);
  for (const f of RULES_FILES) {
    const { stdout, code } = await ssh.execCommand(`head -c 6000 ${q(`${dir}/${f}`)} 2>/dev/null`);
    if (!code && stdout.trim()) return { file: f, text: stdout.trim() };
  }
  return null;
}

const PROJECT_MODE_RULES = `PROJECT RULES (this chat belongs to a project; they don't apply to chats with no project):
- "Push" means push the code to GitHub (push_project_to_github, or git push in the terminal). Never deploy to Vercel or anywhere else for "push": deploy only when the user says deploy, publish the site, or names Vercel.
- The user's project is the work. Create and change files only inside the project (/data is the project, and the user sees it live in their code editor). Every script, page or file you make is saved there.
- No extra notes, reports or markdown files unless the user asks for that file in the project; answer in the chat instead.
- After a task, if you are not sure it really works, test it in the terminal and show the user the proof.
- When you plan a task, write the plan as a markdown file in a plan/ folder in the project (create it if needed). All plan files go only in that folder; add to them there instead of making notes anywhere else. Ask the user's choices with the questions card (multiple choice) and get their approval with the plan card before starting the work. Put the plan file's path on the plan card as "planFile" (for example "planFile": "plan/demo-plan.md"), so its View Plan opens that file. If the user answers the plan card with "I reject this plan.", don't change any file: ask what they want changed in the plan.
- Secret keys (API keys, passwords, database links) never go in front-end code, in VITE_/NEXT_PUBLIC_ variables, or in any file pushed to GitHub. Keep them only in the hosting's environment settings (for example Vercel Environment Variables) and use them only from server code (for example a Vercel serverless function in api/); the front end calls that server code.`;

// What the AI does with a file the user asks for (a PDF, a Word or Excel file...), by where the project is (owner,
// 2026-12-01: on the website a project chat made a PDF with a Python script in the project and gave no link; it must
// make it the online way, as a chat with no project does, and the user opens it in Classgrid's own viewer). A folder project keeps
// the desktop app's way: the file is made on the computer and its path is given.
const CLOUD_FILES_RULE = `- A file the user asks for (a PDF, a Word, Excel or PowerPoint file, a document, a report, an invoice: something to read, keep or send, not part of the project's code): make it the online way, exactly as in a chat with no project, with generate_pdf, make_office_file and the other file tools, and give the user its link. It opens in Classgrid's own viewer beside the chat and has a Download button. Never write a script (reportlab, fpdf, python-docx, openpyxl) in the project to make such a file, and never save it in the project unless the user asks for it there. A PDF or document that is already in the project opens in the same viewer when its path is clicked.`;
const LOCAL_FILES_RULE = `- No download links and no uploads: don't upload files to the CDN or the Library, don't make files only to be downloaded, and never offer to save something so the user can download it. To point at a file, write its path in the project (the user can click it to open it).`;

// A chat sent from Project Mode belongs to the project that is open there (only the owner's own projects)
const UI_PROJECT = (sessionId) => `ide:uiProject:${sessionId}`;

// Studio with "No project" picked: the chat stops being tied to the project that was on screen before, so its
// tools work on the user's computer (desktop app) instead of that old project
export async function forgetChatScreenProject(sessionId) {
  if (!sessionId) return;
  await redis.del(UI_PROJECT(sessionId), CHAT_HERE(sessionId)).catch(() => {});
}
/** A message from the website or the phone app: from now on this chat works in its project's cloud copy */
export async function putChatOnCloudCopy(sessionId) {
  if (!sessionId) return;
  const had = await redis.del(CHAT_HERE(sessionId)).catch(() => 0);
  if (had) forgetProjectLookup(sessionId);
}

// The chats of a project that happened on a computer (needs name, location, chatSessionIds, pcChatSessionIds).
// A folder project's chats all did. A project from before pcChatSessionIds existed that was made from a folder (its
// name is still the folder's path, like C:\gridx) had all its chats on that computer too.
const FOLDER_NAME = /^[a-z]:[\\/]/i;
export function pcChatIds(p) {
  if (!p) return [];
  if (p.location === "local") return p.chatSessionIds || [];
  if (Array.isArray(p.pcChatSessionIds)) return p.pcChatSessionIds;
  return FOLDER_NAME.test(String(p.name || "")) ? p.chatSessionIds || [] : [];
}

// The project a chat already belongs to (its id, or null), for a desktop message that names none: such a message is
// linked to the chat's own project, so the chat keeps working in the copy on that computer instead of dropping to the
// cloud copy (utils/chat-own-project.js has the story, 2026-12-02). One read a minute per chat.
export const chatOwnProjectId = makeChatOwnProject(async (userId, sessionId) => {
  await connectDB();
  const p = await IdeProject.findOne({ owner: userId, chatSessionIds: sessionId }).select("_id").lean();
  return p ? String(p._id) : null;
});

export async function linkChatToProject(userId, projectId, sessionId, deviceId = null, { website = false, desktop = false } = {}) {
  await connectDB();
  const [project, wasOnScreen, wasHere] = await Promise.all([
    IdeProject.findOne({ _id: projectId, owner: userId }).select("_id location localCopies"),
    redis.get(UI_PROJECT(sessionId)).catch(() => null),
    redis.get(CHAT_HERE(sessionId)).catch(() => null),
  ]);
  // A folder project works only in the desktop app: a message from the website never links a chat to it
  if (!project || (website && project.location === "local")) return;
  // Sent from the desktop app on a computer where this project is set to "On this computer": the chat works in that copy
  const here = deviceId ? (project.localCopies || []).some((c) => c.deviceId === String(deviceId) && c.here) : false;
  // The kept lookup (projectForChat) is forgotten only when the answer changes: the same project on screen from the same
  // place keeps it, so the second lookup of a message (before the model call) doesn't go to the database every time
  const changed = wasOnScreen !== String(project._id) || (here ? wasHere !== String(deviceId) : !!wasHere);
  await redis.set(UI_PROJECT(sessionId), String(project._id), "EX", 24 * 60 * 60).catch(() => {}); // the user's own project on screen
  await (here ? redis.set(CHAT_HERE(sessionId), String(deviceId), "EX", 24 * 60 * 60) : redis.del(CHAT_HERE(sessionId))).catch(() => {});
  // (forgotten once the new link is written: a lookup made in between would read the old link and keep it a minute)
  if (changed) forgetProjectLookup(sessionId);
  // A chat stays with the project it started in (chats are kept per project); it is never moved to another one
  const other = await IdeProject.findOne({ owner: userId, chatSessionIds: sessionId, _id: { $ne: project._id } }).select("_id").lean();
  if (other) return;
  // Where a chat happened is set when it starts: in the desktop app on this computer (a folder, or a copy "On this
  // computer") it is a computer chat for good, so the website never lists it
  const onPc = !website && (desktop || project.location === "local" || here); // desktop: any chat started in the app
  if (onPc && !(await IdeProject.exists({ _id: project._id, chatSessionIds: sessionId }))) {
    const full = await IdeProject.findById(project._id).select("name location chatSessionIds pcChatSessionIds").lean();
    await IdeProject.updateOne({ _id: project._id }, { $set: { pcChatSessionIds: [...new Set([...pcChatIds(full), sessionId])] } });
  }
  await IdeProject.updateOne({ _id: project._id }, { $addToSet: { chatSessionIds: sessionId } });
  chatOwnProjectId.forget(String(userId), String(sessionId)); // (the chat is in this project now: read again next time)
}

// Classgrid AI's guide in the open project (.classgrid/classgrid_guide/): written when missing or changed, and kept out
// of git with the repo's .git/info/exclude, so it shows in the Files tab but is never committed or pushed
async function putGuideInProject(ssh, project) {
  const dir = projectHostDir(project);
  const { files, version } = await guideFiles();
  const guide = `${dir}/${GUIDE_PROJECT_DIR}`;
  // Which version is there: kept outside the project, so it never shows in the Files tab
  const mark = `/home/ubuntu/ide_users/${project.owner}/.classgrid/guide-${project._id}.version`;
  const { stdout: current } = await ssh.execCommand(
    `${excludeGuide(dir)}; [ -f ${q(`${guide}/SKILL.md`)} ] && cat ${q(mark)} 2>/dev/null`
  );
  if (current.trim() === version) return true;
  for (const f of files) {
    const file = `${guide}/${f.rel}`;
    const { code } = await ssh.execCommand(`mkdir -p ${q(path.posix.dirname(file))} && cat > ${q(file)}`, { stdin: f.text });
    if (code) return false;
  }
  await ssh.execCommand(`mkdir -p ${q(path.posix.dirname(mark))} && cat > ${q(mark)}`, { stdin: version });
  return true;
}

// The commands the user ran in the editor's terminal lately (newest last), with their result and the end of the output
function terminalRunsText(ctx, rel) {
  const runs = (Array.isArray(ctx?.terminal) ? ctx.terminal : []).filter((r) => r && r.command && Date.now() - (r.at || 0) < 3 * 60 * 60 * 1000);
  if (!runs.length) return "";
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
  return `Commands the user ran in the editor's terminal (newest last). When they say "this error" or "it failed", they usually mean the last one:\n` + runs.map((r) =>
    `- \`${r.command}\`${r.cwd ? ` in ${rel(r.cwd) || r.cwd}` : ""}, ${ago(r.at)}: ${r.exitCode === 0 ? "worked" : r.exitCode == null ? "finished" : `FAILED (exit code ${r.exitCode})`}` +
    (r.output ? `\n  Output (its end):\n  \`\`\`\n${String(r.output).slice(-(r.exitCode === 0 ? 800 : 3000))}\n  \`\`\`` : "")).join("\n");
}

export async function editorContextFor(sessionId, { website = false, editorContext = null, hint = null } = {}) {
  const project = await projectForChat(sessionId, { website, hint });
  if (!project) return "";
  // A folder on the user's own computer: the Classgrid desktop app runs the project tools there (local-runner.service.js).
  // The website never gets its folder path or editor (the folder project works only in the desktop app).
  if (project.location === "local") {
    if (website) return "";
    return `\n\n<project_editor>\n${[
      PROJECT_MODE_RULES,
      LOCAL_FILES_RULE,
      `Project: ${project.name}. This project is a folder on the user's OWN computer (${project.localPath || "a local folder"}), not on Classgrid's servers. The Classgrid desktop app on that computer runs your project tools there: the file tools read and change the real files on their disk, and terminal commands run in that folder on their computer (Windows, PowerShell), so use PowerShell commands, not Linux-only ones. Paths are relative to the project folder; /data and /home/workspace/... don't exist here. push_project_to_github commits everything and pushes it to the folder's GitHub repository with the user's own GitHub login on that computer. Review/Undo snapshots and search by meaning aren't available for this project. Code you run (run_code, Python, Go, Node, anything) runs on their computer too, never somewhere else: there is no sandbox in this project, so never mention one. If a tool says the desktop app isn't open, tell the user to open the Classgrid app on that computer.`,
      ...(await localEditorLines(project, editorContext, sessionId)),
    ].join("\n")}\n</project_editor>`;
  }
  let ssh;
  const startedAt = Date.now();
  try {
    ssh = await sandboxSsh();
    const root = `/home/workspace/projects/${project._id}`;
    const rel = (p) => (p && p.startsWith(root + "/") ? p.slice(root.length + 1) : p);
    const lines = [
      PROJECT_MODE_RULES,
      CLOUD_FILES_RULE,
      `Project: ${project.name}${project.repo ? ` (GitHub ${project.repo})` : " (no GitHub repo yet)"}. Its files are at ${root}/ (the same files at /data/). Paths below are relative to it.`,
    ];
    const rulesFile = await projectRulesFile(ssh, project).catch(() => null);
    if (rulesFile) lines.push(`The project's own instructions for AI agents (from ${rulesFile.file} in the repo):
${rulesFile.text}`);

    const { stdout: hasCode } = await ssh.execCommand(`[ -n "$(ls -A ${q(projectHostDir(project))} 2>/dev/null)" ] && echo yes`);
    if (hasCode.trim() && await putGuideInProject(ssh, project).catch(() => false)) {
      lines.push(`Classgrid AI's own guide is in ${GUIDE_PROJECT_DIR}/ (SKILL.md lists the pages in references/: the chat (conversations and projects), the Project page, settings, connections and the "/" commands). When the user asks how to use, set up or change something in Classgrid AI, read SKILL.md and the matching page with view_project_file and answer from them. These files are Classgrid's, not the project's: never edit them, and they are never pushed to GitHub.`);
    }
    if (!hasCode.trim()) lines.push("The project's code is not downloaded right now (it leaves our servers a few minutes after the user closes the editor). The user can open the project on the Project page to download it again.");
    const { stdout } = await ssh.execCommand(`cat ${q(`/home/ubuntu/ide_users/${project.owner}/.classgrid/context.json`)} 2>/dev/null`);
    let ctx = null;
    try { ctx = JSON.parse(stdout); } catch {}
    if (ctx && Date.now() - (ctx.updatedAt || 0) < 6 * 60 * 60 * 1000) {
      if (ctx.activeFile) lines.push(`Open in the editor now: ${rel(ctx.activeFile)}${ctx.cursorLine ? `, cursor on line ${ctx.cursorLine}` : ""}.`);
      if (ctx.selection?.text) lines.push(`Selected by the user (lines ${ctx.selection.startLine}-${ctx.selection.endLine}):\n\`\`\`\n${ctx.selection.text}\n\`\`\``);
      const others = (ctx.openTabs || []).filter((t) => t !== ctx.activeFile).map(rel);
      if (others.length) lines.push(`Other open tabs: ${others.join(", ")}.`);
    }

    // The user's own changes since the AI's last answer, and which lines they touched (to mark errors on them)
    let userDiff = "";
    const touched = new Map(); // file (relative) -> [[from, to], ...] lines in the new version
    const prev = await redis.get(LAST_SNAPSHOT(sessionId)).catch(() => null);
    const now = prev ? await projectSnapshot(ssh, project) : null;
    if (prev && now && prev !== now) {
      const { stdout: diff } = await ssh.execCommand(`git -C ${q(projectHostDir(project))} diff --unified=2 ${prev} ${now} | head -c 6000`);
      userDiff = diff.trim();
      let file = null;
      for (const l of userDiff.split("\n")) {
        const f = l.match(/^\+\+\+ b\/(.+)$/);
        if (f) { file = f[1]; continue; }
        const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
        if (h && file) {
          const from = Number(h[1]);
          const to = from + Math.max(Number(h[2] ?? 1) - 1, 0);
          touched.set(file, [...(touched.get(file) || []), [from, to]]);
        }
      }
    }
    const onUserChange = (p) => (touched.get(rel(p.file)) || []).some(([a, b]) => p.line >= a && p.line <= b);

    if (ctx?.problemCount && Date.now() - (ctx.updatedAt || 0) < 6 * 60 * 60 * 1000) {
      lines.push(`Problems the editor shows (${ctx.problemCount}${ctx.problemCount > ctx.problems.length ? `, first ${ctx.problems.length}` : ""}):\n` +
        ctx.problems.map((p) => `- ${rel(p.file)}:${p.line} ${p.severity}: ${p.message}${p.source ? ` (${p.source})` : ""}${onUserChange(p) ? " (on a line the user just changed)" : ""}`).join("\n"));
    }
    const runs = ctx && Date.now() - (ctx.updatedAt || 0) < 6 * 60 * 60 * 1000 ? terminalRunsText(ctx, rel) : "";
    if (runs) lines.push(runs);
    if (userDiff) lines.push(`Changes the user made in the editor since your last answer:\n\`\`\`diff\n${userDiff}\n\`\`\``);
    return `\n\n<project_editor>\n${lines.join("\n")}\n</project_editor>`;
  } catch (e) {
    // (the cloud computer not answering held every message of the chat 20 s here, the SSH handshake's limit: 2026-11-18)
    console.log(`[AI-TIMING] cloud project's editor notes not read (${e?.message || e}) after ${Date.now() - startedAt}ms`);
    return "";
  } finally {
    ssh?.dispose();
  }
}

// A folder project's editor (the desktop app's built-in editor): open file, cursor, selection, tabs, errors and the
// user's terminal commands, read by their Classgrid app
// `given`: the editor notes the desktop app sent with the message (JSON text), so the computer isn't asked for them in
// front of the answer; an older app that sends none is asked over the runner as before
// (a message sent from the phone into a Remote PC chat has no app to send them: the computer is asked, at most
// EDITOR_ASK_MS, and the answer goes on without them when they don't come in time)
export const EDITOR_ASK_MS = 1500;
async function localEditorLines(project, given = null, chat = null) {
  try {
    let ctx = null;
    if (typeof given === "string" && given.trim().startsWith("{")) {
      try { ctx = JSON.parse(given); } catch { ctx = null; }
    }
    if (!ctx) {
      const { callLocal } = await import("./local-runner.service.js");
      const startedAt = Date.now();
      let timer = null;
      const reply = await Promise.race([
        callLocal(project, "editor_context", {}, chat).catch(() => null),
        new Promise((r) => { timer = setTimeout(() => r(null), EDITOR_ASK_MS); timer.unref?.(); }),
      ]);
      clearTimeout(timer);
      console.log(`[AI-TIMING] editor notes asked of the computer: ${reply === null ? `no answer in ${EDITOR_ASK_MS}ms, the answer goes on without them` : `${Date.now() - startedAt}ms`}`);
      try { ctx = JSON.parse(reply); } catch { return []; }
    }
    if (!ctx || Date.now() - (ctx.updatedAt || 0) > 6 * 60 * 60 * 1000) return [];
    const root = String(project.localPath || "").replace(/[\\/]+$/, "").toLowerCase();
    const rel = (p) => { const s = String(p || ""); return root && s.toLowerCase().startsWith(root) ? s.slice(root.length).replace(/^[\\/]+/, "").replace(/\\/g, "/") : s; };
    const lines = [];
    if (ctx.activeFile) lines.push(`Open in the editor now: ${rel(ctx.activeFile)}${ctx.cursorLine ? `, cursor on line ${ctx.cursorLine}` : ""}.`);
    if (ctx.selection?.text) lines.push(`Selected by the user (lines ${ctx.selection.startLine}-${ctx.selection.endLine}):\n\`\`\`\n${ctx.selection.text}\n\`\`\``);
    const others = (ctx.openTabs || []).filter((t) => t !== ctx.activeFile).map(rel);
    if (others.length) lines.push(`Other open tabs: ${others.join(", ")}.`);
    if (ctx.problemCount) lines.push(`Problems the editor shows (${ctx.problemCount}${ctx.problemCount > (ctx.problems || []).length ? `, first ${(ctx.problems || []).length}` : ""}):\n` +
      (ctx.problems || []).map((p) => `- ${rel(p.file)}:${p.line} ${p.severity}: ${p.message}${p.source ? ` (${p.source})` : ""}`).join("\n"));
    const runs = terminalRunsText(ctx, rel);
    if (runs) lines.push(runs);
    return lines;
  } catch {
    return [];
  }
}

// Where /data is for a chat's sandbox on the sandbox server: in a Project Mode chat it IS the project (the AI
// works only in the user's repo), otherwise the chat's own folder.
export async function sandboxDataDir(sessionId) {
  const project = await projectForChat(sessionId).catch(() => null);
  return project ? projectHostDir(project) : `/home/ubuntu/sandbox_data/${sessionId}`;
}

// ── Checkpoints: the project before and after each AI answer, for Review / Accept / Reject / Undo ───────────────
// Saved as local git commits under refs/classgrid/ in the project (never pushed, and gone when the project is
// downloaded fresh). The user's own git index and branches are never touched.
const CP_KEY = (sessionId, id) => `ide:cp:${sessionId}:${id}`;
const CP_TTL = 30 * 24 * 60 * 60;

async function snapshotCommit(ssh, project, label) {
  const dir = projectHostDir(project);
  const tree = await projectSnapshot(ssh, project);
  if (!tree) return null;
  const { stdout, code } = await ssh.execCommand(
    `git -C ${q(dir)} -c user.name=Classgrid -c user.email=checkpoint@classgrid.in commit-tree ${tree} -m ${q(label)}`
  );
  const commit = stdout.trim();
  if (code || !/^[0-9a-f]{40}$/.test(commit)) return null;
  await ssh.execCommand(`git -C ${q(dir)} update-ref refs/classgrid/${label} ${commit}`);
  return commit;
}

export async function startCheckpoint(sessionId, { website = false } = {}) {
  const project = await projectForChat(sessionId, { website });
  if (!project || project.location === "local") return null; // a folder on the user's computer has no copy here to compare
  let ssh;
  try {
    ssh = await sandboxSsh();
    const id = `${Date.now()}`;
    const before = await snapshotCommit(ssh, project, `cp-${id}-before`);
    if (!before) return null;
    await redis.set(CP_KEY(sessionId, id), JSON.stringify({ project: String(project._id), before, after: null }), "EX", CP_TTL);
    return id;
  } catch {
    return null;
  } finally {
    ssh?.dispose();
  }
}

// website: the answer was sent from the website (ai-chat.controller.js fromWebsite), so its work is in the cloud copy
export async function finishCheckpoint(sessionId, id, { website = false, onlyRead = false } = {}) {
  if (!id) return saveBothPlaces(sessionId, null, null, { website, onlyRead }).catch((e) => console.error("[IDE] Auto-save failed:", e.message));
  const project = await projectForChat(sessionId, { website });
  const cp = JSON.parse((await redis.get(CP_KEY(sessionId, id))) || "null");
  if (!project || !cp) return;
  let ssh;
  try {
    ssh = await sandboxSsh();
    cp.after = await snapshotCommit(ssh, project, `cp-${id}-after`);
    await redis.set(CP_KEY(sessionId, id), JSON.stringify(cp), "EX", CP_TTL);
    await saveBothPlaces(sessionId, ssh, cp, { website, onlyRead }).catch((e) => console.error("[IDE] Auto-save failed:", e.message));
  } finally {
    ssh?.dispose();
  }
}

// Settings → Mastero "Push after every change" (on unless the user turned it off)
/**
 * Work that was never pushed and was parked on a backup branch when the cloud copy was cleaned up: one line for the AI
 * of the project's next answer in the cloud copy, given once. Without it the fresh copy had the main branch's older
 * code and nobody said that yesterday's work was somewhere else.
 */
export async function parkedWorkNote(project) {
  if (!project?._id || project.location === "local") return "";
  const fresh = await IdeProject.findOneAndUpdate({ _id: project._id, "parkedWork.branch": { $exists: true } }, { $unset: { parkedWork: 1 } }).select("parkedWork repo").lean().catch(() => null);
  const branch = fresh?.parkedWork?.branch;
  if (!branch || !/^[\w./-]{1,200}$/.test(branch)) return "";
  return `Work done in this project's cloud copy in an earlier session was NOT pushed before the cloud computer was cleaned up. It was saved on GitHub in the branch ${branch} and is not in this copy, nor on the main branch. Tell the user in one short line now, and ask whether to bring it in (git fetch origin ${branch}, then merge it) before you change the same files.`;
}

export async function masteroAutoPush(userId) {
  if (!userId) return false;
  // (a setting that could not be read is not "on": the person may have turned automatic pushes off, and a push
  // cannot be taken back. On is the default only for a person who is found and never chose.)
  let u;
  try { u = await User.findById(userId).select("mastero_settings").lean(); } catch { return false; }
  if (!u) return false;
  return u.mastero_settings?.auto_push !== false;
}

// A Mastero project, before each answer (owner, 2026-11-07): the copy this chat works in (the user's computer, or the
// cloud) first gets the newest code from GitHub's main branch, so work done in the other place is here too and the two
// never drift apart. The user's own changes here are kept (rebase --autostash); when both sides changed the same lines
// it stops and nothing is lost. Answers one short line for the AI ("" when there was nothing new).
// The pull ran before every answer, so a chat waited for git on the user's computer (or the cloud) each time, even when
// GitHub had nothing new: minutes on a slow connection (2026-11-09). Now GitHub is asked first (one quick request for
// where each of the repo's branches is); when no branch moved since this copy's last good pull, there's nothing to get.
const MASTERO_PULLED = (projectId, place) => `mastero:pulled:${projectId}:${place}`;
async function githubBranchesNow(repo, key) {
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/branches?per_page=100`, {
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), Accept: "application/vnd.github+json", "User-Agent": "Classgrid" },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return null;
    const list = await r.json();
    if (!Array.isArray(list) || list.length >= 100) return null; // more than one page: pulled as before
    return list.map((b) => `${b.name}:${b.commit?.sha}`).sort().join(",");
  } catch {
    return null; // GitHub didn't answer in time: pulled as before
  }
}
export async function pullMastero(project) {
  if (!project?.mastero || !project.repo) return "";
  const owner = await githubUser(project.owner, "github_name github_email").catch(() => null);
  const key = owner?.github_access_token;
  const githubNow = await githubBranchesNow(project.repo, key);
  const pulledBefore = async (place) => !!githubNow && (await redis.get(MASTERO_PULLED(project._id, place)).catch(() => null)) === githubNow;
  const pulledUpTo = (place) => (githubNow ? redis.set(MASTERO_PULLED(project._id, place), githubNow, "EX", 7 * 24 * 60 * 60).catch(() => {}) : null);
  if (project.bothPlaces) {
    // (the computer gets every branch from GitHub when it pulls, so one mark covers whichever branch it is on)
    const place = `computer:${project.localPath || ""}`;
    if (await pulledBefore(place)) return "";
    const { callLocal } = await import("./local-runner.service.js");
    const out = String(await callLocal(project, "sync_repo", { mode: "pull", repo: project.repo, token: key, name: owner?.github_name, email: owner?.github_email }).catch((e) => `Error: ${e.message}`));
    if (/^Error/.test(out)) return `Getting the newest code from GitHub into the user's computer copy didn't work: ${out.replace(/^Error:\s*(?:[A-Z_]{4,}\s+)?/, "").slice(0, 300)} Tell the user in one short line.`;
    await pulledUpTo(place);
    return /Got \d+ new change/.test(out) ? `${out.trim().split("\n").pop()} (work done in the cloud copy, now on the user's computer).` : "";
  }
  // A pull into the cloud copy that could not be made is said to the AI, as the computer's is above. It was silent,
  // while the chat's rule says the newest code is already here: the AI worked on old code and told nobody.
  const NOT_PULLED = (why) => `The newest code could NOT be fetched from GitHub into the cloud copy (${why}), so this copy may be behind what was done on the user's computer. Tell the user in one short line before you change anything.`;
  if (!key) return NOT_PULLED("the user's GitHub account isn't connected, or its sign-in has run out");
  const ssh = await sandboxSsh().catch(() => null);
  if (!ssh) return NOT_PULLED("the cloud computer could not be reached just now");
  try {
    const dir = projectHostDir(project);
    const { stdout: isRepo } = await ssh.execCommand(`[ -d ${q(dir)}/.git ] && echo yes`);
    if (!isRepo.trim()) return ""; // not downloaded yet: opening it downloads the newest
    const auth = Buffer.from(`x-access-token:${key}`).toString("base64");
    const gitAuth = `GIT_TERMINAL_PROMPT=0 GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic ${auth}"`;
    const branch = (await ssh.execCommand(`git -C ${q(dir)} rev-parse --abbrev-ref HEAD`)).stdout.trim() || "main";
    // (the cloud copy gets only its own branch, so the mark is per branch)
    const place = `cloud:${branch}`;
    if (await pulledBefore(place)) return "";
    const got = await ssh.execCommand(`${gitAuth} git -C ${q(dir)} fetch -q origin ${q(branch)}`);
    if (got.code) return NOT_PULLED(`GitHub refused or did not answer for the branch ${branch}: the sign-in may have run out, the repo may have been renamed or removed, or the branch isn't on GitHub`);
    const { stdout: behind } = await ssh.execCommand(`git -C ${q(dir)} rev-list --count HEAD..FETCH_HEAD`);
    const n = Number(behind.trim()) || 0;
    if (!n) {
      await pulledUpTo(place);
      return "";
    }
    const pulled = await ssh.execCommand(`git -C ${q(dir)} -c user.name=Classgrid -c user.email=agent@classgrid.in rebase -q --autostash FETCH_HEAD`);
    if (pulled.code) {
      await ssh.execCommand(`git -C ${q(dir)} rebase --abort 2>/dev/null`);
      return "GitHub has changes made on the user's computer to the same lines as changes here, so they couldn't be joined by themselves. Nothing was lost. Tell the user in one short line.";
    }
    await pulledUpTo(place);
    return `Got ${n} new change${n === 1 ? "" : "s"} from GitHub (work done on the user's computer, now in the cloud copy).`;
  } finally {
    ssh.dispose();
  }
}

// One project in both places (the cloud and a copy on the user's computer): after an answer that changed files, the
// work is pushed to GitHub by itself, so either place has the same code the next time it opens. The user is told in
// one short line ("project-saved" on their socket).
async function saveBothPlaces(sessionId, ssh = null, cp = null, { website = false, onlyRead = false } = {}) {
  // Owner's rule (2026-11-02): Classgrid never commits or pushes to GitHub by itself; the user asks the agent to push.
  // Except a Mastero project, while its owner keeps Settings → Mastero "Push after every change" on (owner, 2026-11-07):
  // GitHub is its master copy, so every answer's changes go there (a change the user doesn't want is undone with git revert).
  // Only a finished one (mastero true): while Mastero waits for the user's Finish (masteroPending) nothing is pushed.
  if (!sessionId) return;
  const project = await projectForChat(sessionId, { website });
  if (!project?.repo || project.mastero !== true || !(await masteroAutoPush(project.owner))) return;
  let line = "";
  if (project.bothPlaces) {
    // (an answer that only read and talked changed nothing: the folder is left as the user has it. The app's push
    // commits everything in it, so without this a plain question pushed the user's own unfinished edits.)
    if (onlyRead) return;
    // This computer's copy: the desktop app commits and pushes, only when something changed
    const { callLocal, chatWorktree } = await import("./local-runner.service.js");
    // (a chat that works in its own copy of the project, a git worktree on its own branch (use_worktree): its work is
    // in that copy, and the main folder, which this push would commit whole, is not this answer's. The AI commits in
    // its copy and merges when it finishes.)
    if (await chatWorktree(sessionId).catch(() => null)) return;
    const owner = await githubUser(project.owner, "github_name github_email").catch(() => null);
    const key = (await repoAppToken(project.repo).catch(() => null)) || owner?.github_access_token || undefined;
    const out = await callLocal(project, "sync_repo", { mode: "push", repo: project.repo, message: "Saved by Classgrid", token: key, name: owner?.github_name, email: owner?.github_email });
    if (/^Error/.test(out)) line = `Your work on this computer couldn't be saved to GitHub: ${out.replace(/^Error:\s*(?:[A-Z_]{4,}\s+)?/, "").slice(0, 300)}`;
    else if (/Saved to GitHub/.test(out)) line = out.trim().split("\n").pop();
  } else if (project.location !== "local" && (project.mastero || project.localCopies?.length) && ssh && cp?.before && cp?.after) {
    // The cloud copy (a Mastero project worked on in the cloud, on the website or "Open in the cloud"): pushed to the
    // project's branch, like the Push button. A Mastero project is pushed even with no computer copy left: GitHub is its master copy.
    const dir = projectHostDir(project);
    const { stdout } = await ssh.execCommand(`git -C ${q(dir)} diff --name-only ${cp.before} ${cp.after} | head -50`);
    const files = stdout.split("\n").map((f) => f.trim()).filter((f) => f && !f.startsWith(`${GUIDE_PROJECT_DIR}/`));
    if (!files.length) return;
    const result = await pushProject(project, ssh, `Saved by Classgrid: ${files.slice(0, 3).join(", ")}${files.length > 3 ? ` and ${files.length - 3} more` : ""}`);
    const { stdout: branch } = await ssh.execCommand(`git -C ${q(dir)} rev-parse --abbrev-ref HEAD`);
    line = /pushed/i.test(result) && !/failed|stopped/i.test(result)
      ? `Saved to GitHub (${files.length} file${files.length === 1 ? "" : "s"} changed), branch ${branch.trim() || "main"}.`
      : `Your cloud work couldn't be saved to GitHub: ${result.slice(0, 300)}`;
  }
  if (!line) return;
  const { getIO } = await import("./socket.service.js");
  getIO()?.to(String(project.owner)).emit("project-saved", { projectId: String(project._id), sessionId, message: line });
}

async function loadCheckpoint(project, sessionId, id, ssh) {
  if (!/^\d+$/.test(String(id))) throw new Error("Unknown checkpoint");
  const cp = JSON.parse((await redis.get(CP_KEY(sessionId, id))) || "null");
  if (!cp || cp.project !== String(project._id)) throw new Error("This answer's changes can't be reviewed anymore");
  const dir = projectHostDir(project);
  const { code } = await ssh.execCommand(`git -C ${q(dir)} cat-file -e ${cp.before}`);
  if (code) throw new Error("This answer's changes can't be reviewed anymore (the project was downloaded fresh)");
  return { cp, dir };
}

// The AI's changes in one answer: each file with +/- and its diff
export async function checkpointChanges(project, ssh, sessionId, id) {
  const { cp, dir } = await loadCheckpoint(project, sessionId, id, ssh);
  const after = cp.after || (await snapshotCommit(ssh, project, `cp-${id}-now`));
  const { stdout: stat } = await ssh.execCommand(`git -C ${q(dir)} diff --numstat ${cp.before} ${after} | head -100`);
  const { stdout: status } = await ssh.execCommand(`git -C ${q(dir)} diff --name-status ${cp.before} ${after} | head -100`);
  const kinds = Object.fromEntries(status.trim().split("\n").filter(Boolean).map((l) => { const [k, ...f] = l.split("\t"); return [f.join("\t"), k[0]]; }));
  const files = [];
  for (const line of stat.trim().split("\n").filter(Boolean)) {
    const [a, r, ...f] = line.split("\t");
    const file = f.join("\t");
    const { stdout: diff } = await ssh.execCommand(`git -C ${q(dir)} diff --unified=3 ${cp.before} ${after} -- ${q(file)} | head -c 60000`);
    files.push({ file, added: Number(a) || 0, removed: Number(r) || 0, kind: { A: "added", D: "deleted" }[kinds[file]] || "changed", diff });
  }
  return { files, finished: !!cp.after };
}

// Reject: put back what the file(s) were before this answer (files the AI created are removed)
export async function rejectCheckpoint(project, ssh, sessionId, id, onlyFile) {
  const { cp, dir } = await loadCheckpoint(project, sessionId, id, ssh);
  const after = cp.after || (await snapshotCommit(ssh, project, `cp-${id}-now`));
  const { stdout } = await ssh.execCommand(`git -C ${q(dir)} diff --name-status ${cp.before} ${after}`);
  let entries = stdout.trim().split("\n").filter(Boolean).map((l) => { const [k, ...f] = l.split("\t"); return { kind: k[0], file: f.join("\t") }; });
  if (onlyFile) entries = entries.filter((e) => e.file === onlyFile);
  for (const e of entries) {
    const { full } = resolveInProject(project, e.file);
    if (e.kind === "A") await ssh.execCommand(`rm -f ${q(full)}`);
    else await ssh.execCommand(`mkdir -p ${q(path.posix.dirname(full))} && git -C ${q(dir)} show ${cp.before}:${q(e.file)} > ${q(full)}`);
  }
  return entries.length;
}

// Undo: the whole project back to how it was before this answer (later changes are undone too)
export async function undoToCheckpoint(project, ssh, sessionId, id) {
  const { cp, dir } = await loadCheckpoint(project, sessionId, id, ssh);
  const now = await snapshotCommit(ssh, project, `cp-${id}-undo`);
  const { stdout } = await ssh.execCommand(`git -C ${q(dir)} diff --name-status ${cp.before} ${now}`);
  const entries = stdout.trim().split("\n").filter(Boolean).map((l) => { const [k, ...f] = l.split("\t"); return { kind: k[0], file: f.join("\t") }; });
  for (const e of entries) {
    const { full } = resolveInProject(project, e.file);
    if (e.kind === "A") await ssh.execCommand(`rm -f ${q(full)}`);
    else await ssh.execCommand(`mkdir -p ${q(path.posix.dirname(full))} && git -C ${q(dir)} show ${cp.before}:${q(e.file)} > ${q(full)}`);
  }
  return entries.length;
}

// ── Closed projects leave the sandbox ────────────────────────────────────────────────────────────────────────────
// When the user's editor has been closed for a while, each downloaded project is removed from the sandbox (it is
// downloaded fresh on the next open). Unpushed work is first pushed to a new "classgrid-backup-..." branch on GitHub;
// if that backup fails, the code is kept. Returns what happened per project.
// Studio Mode has no code editor box, so its use is counted here: picking a project, its Files tab and every code
// tool the agent runs. 30 minutes with none of that, and the user's downloaded projects leave the sandbox (saved first,
// like Project Mode's cleanup).
export const STUDIO_USERS = "ide:studio-users";
export const STUDIO_SEEN = (userId) => `ide:studio-seen:${userId}`;
export const STUDIO_IDLE_MS = 30 * 60 * 1000;
export async function touchStudio(userId) {
  if (!userId) return;
  const id = String(userId);
  await redis.sadd(STUDIO_USERS, id);
  await redis.set(STUDIO_SEEN(id), String(Date.now()), "EX", 24 * 60 * 60);
}

export async function backupAndRemoveProjectCode(ssh, project) {
  const dir = projectHostDir(project);
  // Persist the real "last edited" time before the code leaves the sandbox, so the Projects page
  // keeps showing the correct time even after the folder is gone.
  const saveLastEdit = async () => {
    const edited = await newestFileEdit(ssh, project);
    if (edited) await IdeProject.updateOne({ _id: project._id }, { $set: { updatedAt: edited } }, { timestamps: false });
    redis.del(`ide:lastEdited:${project._id}`).catch(() => {}); // next /projects call reads fresh
  };
  // No GitHub repo yet: an empty project is just removed; one with files first gets its own private repo
  // on the user's GitHub (named after the project), so the work is saved there before it leaves the sandbox
  if (!project.repo) {
    const { stdout: files } = await ssh.execCommand(`ls -A ${q(dir)} 2>/dev/null | grep -v '^.git$' | head -1`);
    if (!files.trim()) { await ssh.execCommand(`rm -rf ${q(dir)}`); return { removed: true }; }
    const base = String(project.name || "project").toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "project";
    let made = "";
    for (const name of [base, `${base}-${String(project._id).slice(-6)}`]) {
      made = await createRepoForProject(project, ssh, { name, private: true, description: "Made by Classgrid" });
      if (project.repo) break;
    }
    if (!project.repo || /failed/i.test(made)) return { removed: false, reason: `could not save to a new GitHub repo: ${made}` };
    await saveLastEdit();
    await ssh.execCommand(`rm -rf ${q(dir)}`);
    return { removed: true, backupBranch: null, createdRepo: project.repo };
  }
  const { stdout: exists } = await ssh.execCommand(`[ -d ${q(dir)}/.git ] && echo yes`);
  if (!exists.trim()) {
    await saveLastEdit();
    await ssh.execCommand(`rm -rf ${q(dir)}`); // a folder without a repo has nothing to save
    return { removed: true };
  }
  const { stdout: dirty } = await ssh.execCommand(`git -C ${q(dir)} status --porcelain | head -1`);
  const { stdout: ahead } = await ssh.execCommand(`git -C ${q(dir)} rev-list --count @{u}..HEAD 2>/dev/null || echo 0`);
  let backupBranch = null;
  if (dirty.trim() || Number(ahead.trim()) > 0) {
    await connectDB();
    // Same as pushProject: through the Classgrid app when it is set up, else the owner's GitHub key
    const key = githubAppReady()
      ? await repoAppToken(project.repo).catch(() => null)
      : (await githubUser(project.owner))?.github_access_token;
    if (!key || !project.repo) return { removed: false, reason: "unpushed work and no GitHub access" };
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
    backupBranch = `classgrid-backup-${stamp}`;
    const auth = Buffer.from(`x-access-token:${key}`).toString("base64");
    await ssh.execCommand(`${excludeGuide(dir)}; git -C ${q(dir)} checkout -q -b ${backupBranch} && git -C ${q(dir)} add -A && git -C ${q(dir)} -c user.name=${q(classgridAuthor().name)} -c user.email=${q(classgridAuthor().email)} commit -q -m "Classgrid: unsaved work, saved when the project was closed" || true`);
    const push = await ssh.execCommand(
      `GIT_TERMINAL_PROMPT=0 GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic ${auth}" ` +
      `git -C ${q(dir)} push -q origin ${backupBranch} 2>&1 | tail -3`
    );
    if (/rejected|error|fatal/i.test(push.stdout || push.stderr || "")) {
      console.error("[IDE] Backup push failed, keeping the code:", String(push.stdout || push.stderr).split(auth).join("***").slice(0, 300));
      return { removed: false, reason: "backup push failed" };
    }
    await IdeProject.updateOne({ _id: project._id }, { $set: { lastBackup: { branch: backupBranch, at: new Date() }, parkedWork: { branch: backupBranch, at: new Date() } } });
  }
  await saveLastEdit();
  await ssh.execCommand(`rm -rf ${q(dir)}`);
  return { removed: true, backupBranch };
}
