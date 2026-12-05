// A Mastero project (one project on the user's computer and in the Classgrid cloud, GitHub its master copy) works in
// the copy the chat belongs to, and its work is saved. Owner, 2026-12-05: "it mixes both ... sometimes the AI works on
// the cloud for a Mastero project even when it is local ... you must push without the user telling you, so it does
// not get removed". What was found in the code that day, and is checked here:
//   - a turn the server starts by itself in a chat (a background job ended, a helper reported) named no computer, so
//     the chat was put on the cloud copy: it now carries the computer the chat's last message came from, and only a
//     desktop chat's (services/chat-wake.service.js, with the real wake-up; the model call and Redis are stand-ins)
//   - a message from the website or the phone app drops the chat's link to a computer's copy before the project is
//     looked up, also when it names no project (services/ide-project.service.js putChatOnCloudCopy)
//   - a path on the user's computer is refused in a cloud copy (it was taken as a folder named "C:" in the project)
//   - a pull into the cloud copy that could not be made is said to the AI
//   - the before-picture of a cloud answer is taken after the pull, never while it runs
//   - a stopped or failed answer saves and pushes its work like a finished one, once, and not when a newer message
//     took its place
// Run: node --experimental-test-module-mocks --test tests/mastero-copy.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(here, "..", "src", ...p), "utf8");

// ── Redis and the model call: stand-ins ──
const lists = new Map();
const keys = new Map();
const list = (k) => lists.get(k) || [];
const redis = {
    get: async (k) => (keys.has(k) ? keys.get(k) : null),
    set: async (k, v, ...rest) => { if (rest.includes("NX") && keys.has(k)) return null; keys.set(k, String(v)); return "OK"; },
    del: async (...ks) => { let n = 0; for (const k of ks) { if (keys.delete(k)) n++; if (lists.delete(k)) n++; } return n; },
    exists: async () => 0,
    hexists: async () => 0,
    llen: async (k) => list(k).length,
    lpop: async (k) => { const l = list(k); if (!l.length) return null; const v = l.shift(); lists.set(k, l); return v; },
    multi: () => {
        const ops = [];
        const chain = { rpush: (k, ...vs) => { ops.push(() => lists.set(k, [...list(k), ...vs])); return chain; }, expire: () => chain, exec: async () => { ops.forEach((f) => f()); return []; } };
        return chain;
    },
};
mock.module("../src/config/redis.js", { defaultExport: redis });
mock.module("../src/models/User.js", { defaultExport: { findById: () => ({ select: async () => ({ _id: "u1" }) }) } });
mock.module("../src/services/socket.service.js", { namedExports: { getIO: () => ({ to: () => ({ emit() {} }) }) } });
mock.module("../src/services/remote-pc.service.js", { namedExports: { remoteChatOn: async () => false } });
const sent = []; // the body each woken turn was started with
mock.module("../src/services/whatsapp-call.service.js", { namedExports: { runAgentTask: async (_user, _question, _projectId, _onSession, sessionId, _onStep, extraBody) => { sent.push({ sessionId, ...extraBody }); return { answer: "ok" }; } } });

const wake = await import("../src/services/chat-wake.service.js");
const settle = () => new Promise((r) => setTimeout(r, 30));

test("a woken turn carries the computer the chat's last message came from", async () => {
    await wake.rememberChatMeta("chat-pc", { clientApp: "desktop", appMode: "studio", permissionMode: "auto", deviceId: "device-A", selectedModel: "kimi-k3" });
    await wake.wakeChat("u1", "chat-pc", "The background command has just ended.");
    await settle();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].deviceId, "device-A", "the woken turn names the computer, so the chat stays in that computer's copy");
    assert.equal(sent[0].clientApp, "desktop");
    assert.equal(sent[0].wakeUp, true);
    assert.equal(sent[0].selectedModel, "kimi-k3");
});

test("a chat last used on the website, or one with no computer remembered, names none", async () => {
    sent.length = 0;
    // (the website's message is the last one: its meta has no computer, whatever an older one said)
    await wake.rememberChatMeta("chat-web", { clientApp: "web", appMode: "", permissionMode: "", deviceId: "" });
    await wake.wakeChat("u1", "chat-web", "A helper finished.");
    await settle();
    assert.equal("deviceId" in sent[0], false);
    // (a computer's id kept under another app's name is never sent: only a desktop chat works on a computer)
    await wake.rememberChatMeta("chat-odd", { clientApp: "web", deviceId: "device-A" });
    await wake.wakeChat("u1", "chat-odd", "A helper finished.");
    await settle();
    assert.equal("deviceId" in sent[1], false);
    // (a desktop chat from before the computer was remembered)
    await wake.rememberChatMeta("chat-old", { clientApp: "desktop", appMode: "studio" });
    await wake.wakeChat("u1", "chat-old", "A helper finished.");
    await settle();
    assert.equal("deviceId" in sent[2], false);
    assert.equal(sent[2].clientApp, "desktop");
});

test("the chat remembers the computer of a desktop message, and none for the website", () => {
    const controller = read("controllers", "ai-chat.controller.js");
    const at = controller.indexOf("m.rememberChatMeta(sessionId, {");
    assert.ok(at > 0);
    const call = controller.slice(at, at + 900);
    assert.match(call, /deviceId: body\.clientApp === "desktop" && !fromWebsite && body\.deviceId \? String\(body\.deviceId\)\.slice\(0, 200\) : ""/);
    // (a sleeping task's wake-up names no app and no computer: it must not wipe what the chat remembers)
    assert.match(controller.slice(at - 120, at),/if \(!body\.taskOrigin\) import\("\.\.\/services\/chat-wake\.service\.js"\)\.then\(\(m\) => $/);
});

test("a message from the website or the phone puts the chat on the cloud copy before its project is looked up", () => {
    const controller = read("controllers", "ai-chat.controller.js");
    const drop = controller.indexOf("if (fromWebsite && sessionId) await putChatOnCloudCopy(sessionId);");
    const lookup = controller.indexOf("contextP = Promise.all([");
    assert.ok(drop > 0 && lookup > drop && lookup - drop < 400, "dropped first, then looked up");
    const service = read("services", "ide-project.service.js");
    const fn = service.slice(service.indexOf("export async function putChatOnCloudCopy"), service.indexOf("export async function putChatOnCloudCopy") + 400);
    assert.match(fn, /redis\.del\(CHAT_HERE\(sessionId\)\)/);
    assert.match(fn, /if \(had\) forgetProjectLookup\(sessionId\)/, "a lookup kept from before the message is forgotten");
    assert.doesNotMatch(fn, /UI_PROJECT/, "the project on screen stays: only the place changes");
});

test("a path on the user's computer is refused in a cloud copy", () => {
    const service = read("services", "ide-project.service.js");
    const fn = service.slice(service.indexOf("function resolveInProject"), service.indexOf("function resolveInProject") + 1800);
    const refuse = fn.indexOf("if (/^[a-z]:\\//i.test(rel)) throw new Error(");
    const join_ = fn.indexOf("path.posix.join(root, rel");
    assert.ok(refuse > 0 && join_ > refuse, "refused before it can be joined under the project");
    // (the rule itself, on the forms a Windows path arrives in; backslashes are made forward slashes first)
    const isComputerPath = (given) => /^[a-z]:\//i.test(String(given).trim().replace(/\\/g, "/"));
    for (const p of ["C:\\Users\\nikhi\\Desktop\\notes.txt", "c:/Users/x/a.txt", "D:\\work\\app.js", " E:/x"]) assert.equal(isComputerPath(p), true, p);
    for (const p of ["src/app.js", "/data/src/app.js", "notes.txt", "C", "c-drive/file.txt", "docs/C:/x"]) assert.equal(isComputerPath(p), false, p);
});

test("a pull into the cloud copy that could not be made is said to the AI", () => {
    const service = read("services", "ide-project.service.js");
    const fn = service.slice(service.indexOf("export async function pullMastero"), service.indexOf("export async function pullMastero") + 4200);
    assert.match(fn, /const NOT_PULLED = \(why\) => `The newest code could NOT be fetched from GitHub into the cloud copy/);
    assert.match(fn, /if \(!key\) return NOT_PULLED\(/);
    assert.match(fn, /if \(!ssh\) return NOT_PULLED\(/);
    assert.match(fn, /if \(got\.code\) return NOT_PULLED\(/);
    // (a copy that is not downloaded yet is not a failed pull: opening it downloads the newest)
    assert.match(fn, /if \(!isRepo\.trim\(\)\) return "";/);
});

test("a cloud answer's before-picture is taken after the pull, never while it runs", () => {
    const controller = read("controllers", "ai-chat.controller.js");
    const first = controller.indexOf("let checkpointP = sessionId && !isIncognito ? startCheckpoint(");
    const wait = controller.indexOf("if (masteroCloudCopy) await checkpointP;");
    const pull = controller.indexOf("const masteroNews = whereProject?.mastero ? await pullMastero(whereProject)");
    const again = controller.indexOf("if (masteroCloudCopy && /^Got \\d+ new change/.test(masteroNews) && sessionId && !isIncognito) checkpointP = startCheckpoint(");
    const used = controller.indexOf("let checkpointId = await checkpointP;");
    assert.ok(first > 0 && wait > first && pull > wait && again > pull && used > again, "snapshot, wait, pull, snapshot again when the pull brought changes, then use");
    assert.match(controller.slice(wait - 200, wait), /const masteroCloudCopy = !!whereProject\?\.mastero && whereProject\.location !== "local";/, "only where the snapshot and the pull share a folder: the cloud copy");
});

test("a stopped or failed answer saves and pushes its work, once, and not when a newer message took its place", () => {
    const controller = read("controllers", "ai-chat.controller.js");
    assert.match(controller, /let endCheckpoint = null;\r?\n\s+let replacedByNewer = false;/);
    assert.match(controller, /endCheckpoint = \(\) => finishCheckpoint\(sessionId, cloudCheckpointId, \{ website: fromWebsite, onlyRead: answerOnlyRead\(\) \}\)\.catch\(\(\) => \{\}\);/);
    // (stopped)
    const stopped = controller.indexOf("if (!replacedByNewer) endCheckpoint?.();");
    const kept = controller.indexOf("return keepUnfinishedAnswer(STOPPED_NOTE);", stopped);
    assert.ok(stopped > 0 && kept > stopped && kept - stopped < 200, "saved before the stopped answer returns");
    assert.match(controller, /replacedByNewer = true;\r?\n\s+requestAborted = true;/);
    // (failed)
    const failed = controller.indexOf("try { endCheckpoint?.(); } catch {");
    const caught = controller.lastIndexOf('console.error("API Route Error:", err);', failed);
    assert.ok(caught > 0 && failed - caught < 700, "saved in the answer's error path");
    // (a finished answer saves the normal way and switches the other two off)
    const normal = controller.indexOf("endCheckpoint = null; // (saved here, once");
    const save = controller.indexOf("Promise.all(helpersWorking).then(() => finishCheckpoint(sessionId, cloudCheckpointId, { website: fromWebsite, onlyRead:", normal);
    assert.ok(normal > 0 && save > normal && save - normal < 300);
    assert.equal(controller.split("finishCheckpoint(sessionId, cloudCheckpointId").length - 1, 2, "one definition for stopped and failed answers, one call for finished ones");
});

test("a Mastero chat on the computer is not told that its code runs in the cloud", () => {
    const controller = read("controllers", "ai-chat.controller.js");
    assert.match(controller, /\$\{p\.bothPlaces \? "In this chat everything happens in the folder on the user's computer, running the code included, whatever kind of project it is: never work in the cloud copy from here\." : "Code runs in the Classgrid cloud only for Node\.js/);
});

// ── The second set (the same day, at his "fix all, then only push") ──
test("a task that began in a desktop chat wakes where that chat works; a website chat's task as before", async () => {
    await wake.rememberChatMeta("chat-sleep", { clientApp: "desktop", appMode: "studio", permissionMode: "review", deviceId: "device-A", selectedModel: "kimi-k3" });
    assert.deepEqual(await wake.chatPlace("chat-sleep"), { clientApp: "desktop", appMode: "studio", permissionMode: "review", deviceId: "device-A" });
    await wake.rememberChatMeta("chat-sleep-web", { clientApp: "web", appMode: "studio", permissionMode: "turbo", deviceId: "device-A" });
    assert.deepEqual(await wake.chatPlace("chat-sleep-web"), {}, "a website chat's task works in the cloud, as before");
    assert.deepEqual(await wake.chatPlace("chat-never-seen"), {});
    assert.deepEqual(await wake.chatPlace(""), {});
    // (the wake-up sends it, for a task that began in a chat only, and does not open the cloud copy for a chat that
    // works in that computer's own copy)
    const task = read("services", "agent-task.service.js");
    assert.match(task, /const place = task\.session_id && task\.origin === "chat" \? await import\("\.\/chat-wake\.service\.js"\)\.then\(\(m\) => m\.chatPlace\(task\.session_id\)\)/);
    assert.match(task, /\{ \.\.\.modelChoice, \.\.\.place, taskOrigin: task\.origin \}/);
    assert.match(task, /localCopies: \{ \$elemMatch: \{ deviceId: String\(place\.deviceId\), here: true \} \}/);
    assert.match(task, /if \(task\.project_id && !onThatComputer\) \{\r?\n\s+const opened = await openProject\(user, task\.project_id\);/);
});

test("only a task away from the app (WhatsApp, a call) switches the desktop's rules off", () => {
    const controller = read("controllers", "ai-chat.controller.js");
    assert.match(controller, /const awayTask = !!body\.taskOrigin && body\.taskOrigin !== "chat";/);
    for (const line of [
        'const chatProject = body.clientApp === "desktop" && !awayTask ? await projectForChat(sessionId)',
        'const onComputer = body.clientApp === "desktop" && !awayTask && !chatProject;',
        'if (body.clientApp === "desktop" && !awayTask) {',
        "task: awayTask, masteroAutoPush: masteroPush });",
    ]) assert.ok(controller.includes(line), line);
    assert.equal(controller.includes('body.clientApp === "desktop" && !body.taskOrigin ?'), false, "no place rule left that every task switches off");
    // (a task's turn never overwrites where the chat is used, and its permission mode comes with the wake-up)
    assert.match(controller, /if \(!body\.taskOrigin\) import\("\.\.\/services\/chat-wake\.service\.js"\)/);
});

test("an answer that only read and talked pushes nothing from the computer; a worktree chat's main folder is left alone", () => {
    const controller = read("controllers", "ai-chat.controller.js");
    const set = /const READ_ONLY_STEP_TOOLS = new Set\(\[([^\]]+)\]\);/.exec(controller);
    assert.ok(set, "the list of steps that cannot change a file");
    const names = set[1].split(",").map((s) => s.trim().replace(/"/g, ""));
    for (const reads of ["read_local_file", "view_project_file", "search_project", "list_project_files", "check_background_command"]) assert.ok(names.includes(reads), reads);
    for (const writes of ["write_project_file", "edit_project_file", "execute_terminal_command", "computer_terminal", "run_code", "start_background_command", "run_project_helpers", "push_project_to_github", "use_worktree", "notebook_edit", "computer"]) assert.equal(names.includes(writes), false, `${writes} can change files`);
    assert.match(controller, /const answerOnlyRead = \(\) => !accSteps\.some\(\(s\) => s\?\.type === "tool" && !READ_ONLY_STEP_TOOLS\.has\(s\.tool\)\);/);
    assert.equal(controller.split("{ website: fromWebsite, onlyRead:").length - 1, 2, "the stopped or failed answer's save, and the finished answer's");
    const service = read("services", "ide-project.service.js");
    const save = service.slice(service.indexOf("async function saveBothPlaces"), service.indexOf("async function saveBothPlaces") + 2600);
    const both = save.indexOf("if (project.bothPlaces) {");
    const skipRead = save.indexOf("if (onlyRead) return;", both);
    const skipTree = save.indexOf("if (await chatWorktree(sessionId).catch(() => null)) return;", both);
    const push = save.indexOf('callLocal(project, "sync_repo", { mode: "push"', both);
    assert.ok(both > 0 && skipRead > both && skipTree > skipRead && push > skipTree, "both are decided before the computer is asked to push");
    assert.equal(service.split("{ website, onlyRead }").length - 1, 2, "both roads of finishCheckpoint pass it on");
});

test("the push setting that cannot be read is not taken as on; unpushed commits stop a fresh download; parked work is said once", () => {
    const service = read("services", "ide-project.service.js");
    const fn = service.slice(service.indexOf("export async function masteroAutoPush"), service.indexOf("export async function masteroAutoPush") + 700);
    assert.match(fn, /try \{ u = await User\.findById\(userId\)\.select\("mastero_settings"\)\.lean\(\); \} catch \{ return false; \}/);
    assert.match(fn, /if \(!u\) return false;/);
    assert.match(fn, /return u\.mastero_settings\?\.auto_push !== false;/, "on by default for a person who never chose");
    assert.equal(read("controllers", "ai-chat.controller.js").includes("masteroAutoPush(whereProject.owner).catch(() => true)"), false);
    const routes = read("routes", "ide.routes.js");
    assert.ok(routes.includes("git -C ${dir} status --porcelain; git -C ${dir} log --oneline '@{u}..HEAD' 2>/dev/null; } | head -1"), "changes not committed and commits not pushed");
    const note = service.slice(service.indexOf("export async function parkedWorkNote"), service.indexOf("export async function parkedWorkNote") + 1300);
    assert.match(note, /findOneAndUpdate\(\{ _id: project\._id, "parkedWork\.branch": \{ \$exists: true \} \}, \{ \$unset: \{ parkedWork: 1 \} \}\)/, "read and cleared in one step: said once");
    assert.match(note, /if \(!project\?\._id \|\| project\.location === "local"\) return "";/);
    assert.ok(service.includes("parkedWork: { branch: backupBranch, at: new Date() }"), "kept when the cloud copy is cleaned up");
    assert.match(read("models", "IdeProject.js"), /parkedWork: \{ branch: \{ type: String \}, at: \{ type: Date \} \},/);
});

test("a project that was online before the Mastero press stays on the website's list; \"Open in the cloud\" stays chosen", () => {
    const routes = read("routes", "ide.routes.js");
    assert.ok(routes.includes('$or: [{ masteroPending: { $ne: true } }, { masteroWasListed: true }]'), "the website's list");
    assert.match(routes, /project\.masteroPending = true;\r?\n\s+\/\/ [^\n]+\r?\n\s+project\.masteroWasListed = project\.location !== "local";/, "set at the press, for a cloud project only");
    assert.match(routes, /project\.masteroPending = false;\r?\n\s+project\.masteroWasListed = false;/, "cleared at Finish");
    assert.match(read("models", "IdeProject.js"), /masteroWasListed: \{ type: Boolean, default: false \},/);
    // (opening a project takes this computer's copy only while it is set to open here; a Mastero project always does)
    assert.ok(routes.includes("const copy = found && (found.here !== false || project.mastero || project.masteroPending) ? found : null;"));
});
