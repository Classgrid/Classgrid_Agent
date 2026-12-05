// In Studio, a tool a model loads during its answer reaches that model (utils/studio-tool-list.js
// setStudioBrowserTools). Owner, 2026-12-05: Gemini 3.1 Pro had a video's frame in the sandbox, loaded the tools to
// send it on, could not find them and tried public upload sites; "all models get all tools, all means all".
// The answer's tool list is one array: load_tools adds to it and the model loop reads it again every round. Studio
// made a filtered copy of it for the model, so what load_tools added went to the other array.
// Run: node --test tests/studio-tool-list.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

const { setStudioBrowserTools } = await import("../src/utils/studio-tool-list.js");

const tool = (name) => ({ type: "function", function: { name } });
const names = (list) => list.map((t) => t.function.name);
// What the model loop does each round (llm-stream.js currentTools): it reads the array it was given
const modelSees = (tools) => names(tools.filter((t) => t.function.name !== "internal_thought_process"));

// Studio's browser tools as services/studio-browser-tools.js makes them: the scratchpad, looking and clicking
const SCRATCHPAD = [tool("scratchpad_read"), tool("scratchpad_write")];
const LOOK = [tool("browser_read"), tool("browser_screenshot")];
const ACT = [tool("browser_open"), tool("browser_click"), tool("browser_type")];
const FULL = [...SCRATCHPAD, ...LOOK, ...ACT]; // a main AI that sees
const BLIND = [...SCRATCHPAD, LOOK[0]]; // a main AI that can't see images
const BROWSER_NAMES = new Set(names(FULL));

test("the list the model reads is the same array load_tools adds to, so a tool loaded mid-answer reaches the model", () => {
    const activeToolList = [tool("run_code"), tool("analyze_image"), tool("load_tools")];
    const given = setStudioBrowserTools(activeToolList, FULL, BROWSER_NAMES);
    assert.equal(given, activeToolList, "the same array, not a copy");

    // load_tools (ai-chat.controller.js) adds the group's tools to activeToolList while the answer runs
    activeToolList.push(tool("upload_sandbox_file_to_cdn"), tool("read_sandbox_file"));

    assert.ok(modelSees(given).includes("upload_sandbox_file_to_cdn"), "the model finds the tool it just loaded");
    assert.ok(modelSees(given).includes("read_sandbox_file"));
});

test("the copy that was made before: the tool loaded mid-answer never reached the model", () => {
    const activeToolList = [tool("run_code"), tool("analyze_image"), tool("load_tools")];
    // (the lines this replaces)
    const given = activeToolList.filter((t) => !BROWSER_NAMES.has(t.function.name) || FULL.includes(t));
    for (const t of FULL) if (!given.includes(t)) given.push(t);
    activeToolList.push(tool("upload_sandbox_file_to_cdn"));
    assert.ok(!modelSees(given).includes("upload_sandbox_file_to_cdn"));
});

test("Studio's browser tools are added; nothing else in the list is touched and no tool is there twice", () => {
    const list = [tool("run_code"), tool("view_image"), tool("analyze_image")];
    setStudioBrowserTools(list, FULL, BROWSER_NAMES);
    for (const n of ["run_code", "view_image", "analyze_image"]) assert.ok(names(list).includes(n), n);
    for (const t of FULL) assert.ok(list.includes(t), t.function.name);
    assert.equal(new Set(names(list)).size, list.length);
    setStudioBrowserTools(list, FULL, BROWSER_NAMES);
    assert.equal(new Set(names(list)).size, list.length, "set twice: still once each");
});

test("the browser tools not in this model's set are taken out, the rest of the list stays", () => {
    const list = [tool("run_code"), ...FULL];
    setStudioBrowserTools(list, BLIND, BROWSER_NAMES);
    assert.ok(names(list).includes("run_code"));
    for (const t of BLIND) assert.ok(list.includes(t), t.function.name);
    for (const t of ACT) assert.ok(!list.includes(t), t.function.name);
});

test("set again for the next model tried in the same answer: still the same array, and what was loaded stays", () => {
    const list = [tool("run_code")];
    setStudioBrowserTools(list, FULL, BROWSER_NAMES);
    list.push(tool("upload_sandbox_file_to_cdn"));
    const again = setStudioBrowserTools(list, BLIND, BROWSER_NAMES);
    assert.equal(again, list);
    assert.ok(names(list).includes("upload_sandbox_file_to_cdn"));
    assert.equal(list.filter((t) => BROWSER_NAMES.has(t.function.name)).length, BLIND.length);
});
