// The file tools on the user's own computer show their step in the chat (utils/computer-file-steps.js).
// Owner, 2026-12-04: in a conversation on the computer (no project open) the AI made and changed files and the chat
// showed only its commands: "only command and bash is shown but his edit and file making work is not shown".
// The handlers were made after the step wrapper had gone over the first ones and were never given to it.
// Run: node --test tests/computer-file-steps.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

const { askedThenShown } = await import("../src/utils/computer-file-steps.js");

// The chat's step wrapper as ai-chat.controller.js showStep works: the step is listed and sent to the chat while the
// tool runs and again with its result; a helper's call ({ fromHelper: true }) shows no step of the main AI's
function chat() {
    const steps = [];
    const events = [];
    const show = (tool, handler) => async (args, ...rest) => {
        const silent = rest[0]?.fromHelper === true;
        let own = null;
        if (!silent) {
            own = { type: "tool", tool, args, status: "loading" };
            steps.push(own);
            events.push({ type: "tool_start", tool, args });
        }
        let result;
        try { result = await handler(args, ...rest); } catch (e) { result = `Error: ${e.message}`; }
        if (own) {
            own.status = String(result).startsWith("Error:") ? "error" : "success";
            own.result = result;
            events.push({ type: "tool_result", tool, result });
        }
        return result;
    };
    return { steps, events, show };
}

const allow = async () => null;
const NOTES = "C:\\Users\\name\\Documents\\notes.txt";

test("a file made on the computer shows its step: the tool, the full path and the answer with the lines changed", async () => {
    const { steps, events, show } = chat();
    const ran = [];
    const write = askedThenShown("write_project_file", { show, ask: allow, run: async (args) => { ran.push(args); return `Created ${args.path} (+3 -0).`; } });

    const out = await write({ path: NOTES, content: "one\ntwo\nthree" });

    assert.equal(out, `Created ${NOTES} (+3 -0).`);
    assert.equal(ran.length, 1);
    assert.equal(steps.length, 1, "the chat has the step (it had none)");
    assert.deepEqual(steps[0], { type: "tool", tool: "write_project_file", args: { path: NOTES, content: "one\ntwo\nthree" }, status: "success", result: `Created ${NOTES} (+3 -0).` });
    assert.deepEqual(events.map((e) => e.type), ["tool_start", "tool_result"]);
    // (the app's "Created notes.txt +3 -0" row reads exactly this from the step)
    assert.deepEqual(String(steps[0].result).match(/\+(\d+) -(\d+)\)\./).slice(1), ["3", "0"]);
});

test("every file tool of a computer chat shows its step: edits, searches, lists, notebooks", async () => {
    for (const tool of ["write_project_file", "edit_project_file", "search_project", "find_project_files", "list_project_files", "notebook_edit"]) {
        const { steps, show } = chat();
        const handler = askedThenShown(tool, { show, ask: allow, run: async () => "Done." });
        await handler({ path: NOTES });
        assert.equal(steps.length, 1, tool);
        assert.equal(steps[0].tool, tool);
        assert.equal(steps[0].status, "success");
    }
});

test("the step shows while the file is being written, before the answer comes", async () => {
    const { steps, show } = chat();
    let seenWhileRunning = null;
    const edit = askedThenShown("edit_project_file", { show, ask: allow, run: async () => { seenWhileRunning = { ...steps[0] }; return "Edited (+1 -1)."; } });
    await edit({ path: NOTES, edits: [{ old_text: "one", new_text: "1" }] });
    assert.equal(seenWhileRunning?.status, "loading");
    assert.equal(steps[0].status, "success");
});

test("a change the user did not allow has no step and is not made; the AI gets the reason", async () => {
    const { steps, events, show } = chat();
    let ran = 0;
    const refused = "The user did not allow this (Create notes.txt); it did not run. Do not try it another way; ask them what to do.";
    const write = askedThenShown("write_project_file", { show, ask: async () => refused, run: async () => { ran++; return "Created."; } });

    const out = await write({ path: NOTES, content: "x" });

    assert.equal(out, refused);
    assert.equal(ran, 0, "nothing was written");
    assert.equal(steps.length, 0, "no \"Created notes.txt\" row for a file that was not made");
    assert.equal(events.length, 0);
});

test("the user is asked with what the AI wants to do, before anything runs", async () => {
    const { show } = chat();
    const order = [];
    const edit = askedThenShown("edit_project_file", { show, ask: async (args) => { order.push(["ask", args.path]); return null; }, run: async (args) => { order.push(["run", args.path]); return "Edited."; } });
    await edit({ path: NOTES, edits: [] });
    assert.deepEqual(order, [["ask", NOTES], ["run", NOTES]]);
});

test("a helper's own call does the work and shows no step of the main AI's (the helper lists its own)", async () => {
    const { steps, events, show } = chat();
    let ran = 0;
    const write = askedThenShown("write_project_file", { show, ask: allow, run: async () => { ran++; return "Created (+1 -0)."; } });

    const out = await write({ path: NOTES, content: "x" }, { fromHelper: true });

    assert.equal(out, "Created (+1 -0).");
    assert.equal(ran, 1);
    assert.equal(steps.length, 0);
    assert.equal(events.length, 0);
});

test("a tool that fails still shows its step, as failed", async () => {
    const { steps, show } = chat();
    const edit = askedThenShown("edit_project_file", { show, ask: allow, run: async () => { throw new Error("the Classgrid desktop app isn't open"); } });
    const out = await edit({ path: NOTES, edits: [] });
    assert.equal(out, "Error: the Classgrid desktop app isn't open");
    assert.equal(steps.length, 1);
    assert.equal(steps[0].status, "error");
});

// ── view_project_file reads a file that is not in the project's folder (owner, 2026-12-08) ──
// In a project's chat a full path outside the project's folder was refused and the chat showed "Could not open".
const { outsideFolder, relativeInFolder, inFolderOrOutside } = await import("../src/utils/computer-file-steps.js");
const ROOT = "C:\\Users\\name\\Lovable";

test("which paths are outside the project's folder", () => {
    // inside: paths with no drive letter, the folder itself, anything under it (any case, either slash, quoted)
    for (const p of ["src/app.js", "./src/app.js", "", undefined, ROOT, ROOT + "\\\\", "c:/users/NAME/lovable/src/app.js", `"${ROOT}\\readme.md"`]) assert.equal(outsideFolder(ROOT, p), false, String(p));
    // outside: another folder, another drive, a folder whose name only starts the same
    for (const p of ["C:\\CLASSGRIDPLATFORM\\server\\src\\controllers\\auth.controller.js", "D:\\notes.txt", "C:\\Users\\name\\Lovable-old\\a.js", "C:/Users/name/Desktop/a.png"]) assert.equal(outsideFolder(ROOT, p), true, p);
    // a cloud project has no folder on the computer: every full path is on the computer, a project path is not
    assert.equal(outsideFolder("", "C:\\Users\\name\\Desktop\\a.png"), true);
    assert.equal(outsideFolder("", "src/app.js"), false);
    assert.equal(outsideFolder("", "/data/project/src/app.js"), false);
});

test("a full path inside the folder becomes the project's own path; every other path stays as it is", () => {
    assert.equal(relativeInFolder(ROOT, ROOT + "\\src\\app.js"), "src/app.js");
    assert.equal(relativeInFolder(ROOT + "\\\\", "c:/users/name/lovable/src/pages/Home.tsx"), "src/pages/Home.tsx");
    assert.equal(relativeInFolder(ROOT, ROOT), ".");
    assert.equal(relativeInFolder(ROOT, "src/app.js"), "src/app.js");
    assert.equal(relativeInFolder(ROOT, "D:\\notes.txt"), "D:\\notes.txt");
    assert.equal(relativeInFolder("", "C:\\a.txt"), "C:\\a.txt");
});

test("view_project_file: a file of the project is read as before, a file anywhere else with the read-any-file tool", async () => {
    const calls = [];
    const view = inFolderOrOutside(ROOT, {
        inFolder: async (args, ...rest) => { calls.push(["project", args, rest]); return "in the project"; },
        outside: async (args, ...rest) => { calls.push(["computer", args, rest]); return "on the computer"; },
    });
    const other = "C:\\CLASSGRIDPLATFORM\\server\\src\\controllers\\auth.controller.js";
    assert.equal(await view({ path: other, start_line: 10, end_line: 40 }), "on the computer", "it was refused: Could not open");
    assert.equal(await view({ path: "src/app.js" }), "in the project");
    assert.equal(await view({ path: ROOT + "\\src\\app.js", start_line: 5 }, { fromHelper: true }), "in the project");
    assert.equal(await view(undefined), "in the project", "no path: the project tool gives its own error");
    assert.deepEqual(calls, [
        ["computer", { path: other, start_line: 10, end_line: 40 }, []],
        ["project", { path: "src/app.js" }, []],
        ["project", { path: "src/app.js", start_line: 5 }, [{ fromHelper: true }]],
        ["project", undefined, []],
    ]);
    // A cloud project's chat in the desktop app
    const cloud = inFolderOrOutside("", { inFolder: async () => "cloud copy", outside: async () => "on the computer" });
    assert.equal(await cloud({ path: "C:\\Users\\name\\Desktop\\a.png" }), "on the computer");
    assert.equal(await cloud({ path: "src/app.js" }), "cloud copy");
});

test("the chat's view_project_file is set up this way, with both ways showing their step", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync(new URL("../src/controllers/ai-chat.controller.js", import.meta.url), "utf8");
    assert.ok(src.includes('llmConfig.toolHandlers.view_project_file = inFolderOrOutside(chatProject.location === "local" ? chatProject.localPath : "", {'));
    assert.ok(src.includes('outside: showStep("view_project_file", (args, ctx) => readLocalFile(viewUser, { path: args?.path, start_line: args?.start_line, end_line: args?.end_line }'));
});

test("a cloud project's chat in the desktop app: every file tool takes a full path on the computer, asked first", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync(new URL("../src/controllers/ai-chat.controller.js", import.meta.url), "utf8");
    assert.ok(src.includes('if (chatProject && chatProject.location !== "local") {'));
    assert.ok(src.includes('outside: askedThenShown(name, { show: showStep, ask: (args) => askComputerFile(askAs, args), run: (args) => runOnComputer(cloudUser, name, args, sessionId) }),'));
    // acted out with the same parts
    for (const tool of ["write_project_file", "edit_project_file", "search_project", "find_project_files", "list_project_files", "notebook_edit"]) {
        const { steps, show } = chat();
        const asked = [];
        const handler = inFolderOrOutside("", {
            inFolder: show(tool, async () => "cloud copy"),
            outside: askedThenShown(tool, { show, ask: async (a) => { asked.push(a.path); return null; }, run: async () => "on the computer" }),
        });
        assert.equal(await handler({ path: NOTES }), "on the computer", tool);
        assert.equal(await handler({ path: "src/app.js" }), "cloud copy", tool);
        assert.deepEqual(asked, [NOTES], `${tool}: asked only for the file on the computer`);
        assert.equal(steps.length, 2, `${tool}: both show their step`);
    }
});

test("no folder on the computer is closed to the file tools, and a helper in a cloud project reaches the computer too", async () => {
    const fs = await import("node:fs");
    const runner = fs.readFileSync(new URL("../../desktop/runner.js", import.meta.url), "utf8");
    for (const gone of ["function protectedFolders", "function writable", 'throw new Error("Path must', 'throw new Error("The .git folder']) {
        assert.equal(runner.includes(gone), false, `gone from the desktop app: ${gone}`);
    }
    const src = fs.readFileSync(new URL("../src/controllers/ai-chat.controller.js", import.meta.url), "utf8");
    assert.ok(src.includes('const helperCloudOnDesktop = !helperLocal && !onComputer && !h.wt && !fromWebsite && body.clientApp === "desktop" && !awayTask;'));
    assert.ok(src.includes('if (!(helperRoot || helperCloudOnDesktop) || !(COMPUTER_FILE_TOOLS[n] || n === "view_project_file")) return false;'));
    assert.ok(src.includes("return !helperRoot || !(full.toLowerCase() === helperRoot"));
});
