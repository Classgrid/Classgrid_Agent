// How much of a tool's result the AI gets (src/utils/tool-result-cut.js). Run: node --test tests/tool-result-cut.test.mjs
//
// The owner's AI asked for lines 1-2000 of a file, the first line said "(lines 1-2000 of 11025)", and the text
// stopped in the middle of line 949 with nothing said (the loops cut a read at 100,000 characters). What is checked:
//   - a result under its number comes back as it is
//   - a file read that is too long ends on a whole line and names the next start_line
//   - a command keeps its beginning and its end
//   - any other tool says how much was not given
import test from "node:test";
import assert from "node:assert/strict";
import { cutToolResult, cutFileRead, toolResultLimit, FILE_READ_CHARS, TERMINAL_CHARS, OTHER_CHARS, HELPERS_CHARS } from "../src/utils/tool-result-cut.js";

const fileRead = (lines, width) => `src/a.js (lines 1-${lines} of ${lines})\n${Array.from({ length: lines }, (_, i) => `${i + 1}: ${"x".repeat(width)}`).join("\n")}`;

test("a read of 2,000 lines of about 105 characters comes back whole (it was cut in line 949)", () => {
    const text = fileRead(2000, 105);
    assert.ok(text.length > 100000 && text.length < FILE_READ_CHARS);
    assert.equal(cutToolResult("view_project_file", text), text);
});

test("a read that is too long ends on a whole line and says where to read on", () => {
    const text = fileRead(4000, 105);
    const out = cutToolResult("view_project_file", text);
    assert.ok(out.length <= FILE_READ_CHARS + 200);
    const lines = out.split("\n");
    const note = lines.pop();
    const last = lines.pop();
    assert.match(last, /^\d+: x{105}$/); // a whole line, never half of one
    const n = Number(last.match(/^(\d+): /)[1]);
    assert.equal(note, `… (cut here: this read was too long to give in one go. Read on with start_line ${n + 1})`);
});

test("a file outside the project has the same room as a project file (it had 20,000 characters)", () => {
    assert.equal(toolResultLimit("read_local_file"), FILE_READ_CHARS);
    const text = "y".repeat(50000);
    assert.equal(cutToolResult("read_local_file", text), text);
});

test("a read with no numbered lines still says it was cut", () => {
    const out = cutFileRead("z".repeat(1000), 100);
    assert.match(out, /cut here: this read was too long to give in one go\. Read a smaller range/);
});

test("a command that is too long keeps its beginning and its end", () => {
    const text = `START${"a".repeat(TERMINAL_CHARS * 2)}THE ERROR AT THE END`;
    const out = cutToolResult("execute_terminal_command", text);
    assert.ok(out.startsWith("START"));
    assert.ok(out.endsWith("THE ERROR AT THE END"));
    assert.match(out, /\d+ characters in the middle were left out: the output was too long/);
    assert.ok(out.length <= TERMINAL_CHARS + 200);
});

test("every other tool: whole under its number, and told how much is missing over it", () => {
    const small = "p".repeat(40000); // (a plugin's answer of 40,000 characters was cut at 6,000)
    assert.equal(cutToolResult("gmail_search", small), small);
    const big = "q".repeat(OTHER_CHARS + 500);
    const out = cutToolResult("gmail_search", big);
    assert.ok(out.endsWith("… (cut here: 500 more characters were not given. Ask for a smaller part)"));
});

test("five helpers' reports of 80,000 characters fit", () => {
    assert.ok(HELPERS_CHARS >= 5 * 80000);
    const text = "r".repeat(5 * 80000);
    assert.equal(cutToolResult("run_project_helpers", text), text);
});

test("nothing given is an empty text, never the word undefined", () => {
    assert.equal(cutToolResult("view_project_file", undefined), "");
    assert.equal(cutToolResult("anything", null), "");
});
