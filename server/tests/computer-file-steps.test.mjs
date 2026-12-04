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
