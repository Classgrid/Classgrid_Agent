// A background job on the user's computer, checked from a cloud project's chat (owner, 2026-12-05: "I started one
// job which was running in the background but it shows expired"). In such a chat in the desktop app the AI has the
// project's own terminal (the cloud copy) and computer_terminal (the user's computer). A computer_terminal command
// that goes on in the background gets the desktop app's job id; the chat's check_background_command was the cloud
// project's and answered "Error: unknown job_id" for it, so the AI never saw the result. Checked here:
//   - the two kinds of id are told apart (utils/computer-job-id.js), and the ids the desktop app really makes
//     (desktop/runner.js) are the computer's kind, the cloud's 8 hex characters never
//   - only a check or a stop of a computer id is sent to the computer
//   - the chat's project tools send such a call to the computer before the cloud project is asked, only in the
//     desktop app, never for a task that came from somewhere else (ai-chat.controller.js)
// Run: node --test tests/computer-job-id.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isComputerJobId, isComputerJobCall, COMPUTER_JOB_TOOLS } from "../src/utils/computer-job-id.js";

const here = dirname(fileURLToPath(import.meta.url));

test("a computer's job id and a cloud project's job id are told apart", () => {
    for (const id of ["job2-k72h", "job1-ojfa", "job12-0a9z", "JOB3-AB12", " job4-zz00 "]) assert.equal(isComputerJobId(id), true, id);
    for (const id of ["3fa9c1d2", "deadbeef", "", "job", "job-k72h", "job2", "job2-", "job2-k72h-extra", "xjob2-k72h", "job2_k72h", null, undefined, 42, {}]) assert.equal(isComputerJobId(id), false, String(id));
});

test("the ids the desktop app makes are the computer's kind", () => {
    const runner = readFileSync(join(here, "..", "..", "desktop", "runner.js"), "utf8");
    // (the line that names a job, as it is written in the app)
    // (8 random letters or digits since 2026-12-25: the clock's last 4 gave two apps the same id)
    assert.match(runner, /const newJobId = \(\) => `job\$\{jobs\.size \+ 1\}-\$\{Array\.from\(require\("node:crypto"\)\.randomBytes\(8\), \(b\) => \(b % 36\)\.toString\(36\)\)\.join\(""\)\}`;/);
    assert.equal((runner.match(/const id = newJobId\(\);/g) || []).length, 2, "both places that name a job use it");
    assert.doesNotMatch(runner, /Date\.now\(\)\.toString\(36\)\.slice\(-4\)/);
    for (let n = 1; n <= 40; n++) assert.equal(isComputerJobId(`job${n}-${(Date.now() + n * 7919).toString(36).slice(-4)}`), true); // (the ids of apps from before)
    for (let n = 1; n <= 40; n++) assert.equal(isComputerJobId(`job${n}-${Array.from({ length: 8 }, (_, i) => ((n * 31 + i * 7) % 36).toString(36)).join("")}`), true);
    // (a cloud project's job id: 8 hex characters, as its own check requires)
    const cloud = readFileSync(join(here, "..", "src", "services", "ide-project.service.js"), "utf8");
    assert.match(cloud, /\/\^\[a-f0-9\]\{8\}\$\/\.test\(String\(jobId \|\| ""\)\)/);
});

test("only a check or a stop of a computer's job goes to the computer", () => {
    assert.deepEqual([...COMPUTER_JOB_TOOLS].sort(), ["check_background_command", "stop_background_command"]);
    assert.equal(isComputerJobCall("check_background_command", { job_id: "job2-k72h" }), true);
    assert.equal(isComputerJobCall("stop_background_command", { job_id: "job1-ojfa" }), true);
    assert.equal(isComputerJobCall("check_background_command", { job_id: "3fa9c1d2" }), false, "a cloud job stays in the cloud");
    assert.equal(isComputerJobCall("start_background_command", { job_id: "job2-k72h", command: "npm run dev" }), false, "starting a job is the project's own");
    assert.equal(isComputerJobCall("view_project_file", { job_id: "job2-k72h" }), false);
    assert.equal(isComputerJobCall("check_background_command", {}), false);
    assert.equal(isComputerJobCall("check_background_command", null), false);
});

test("the chat's project tools send a computer job to the computer before the cloud project is asked", () => {
    const source = readFileSync(join(here, "..", "src", "controllers", "ai-chat.controller.js"), "utf8");
    const at = source.indexOf("isComputerJobCall(toolName, args)");
    assert.ok(at > 0, "the project tools look at the job id");
    const line = source.slice(at, source.indexOf("\n", at));
    assert.match(line, /body\.clientApp === "desktop"/, "only in the desktop app");
    assert.match(line, /!awayTask/, "never for a task from WhatsApp or a call (a task that began in this chat works where the chat works)");
    assert.match(line, /!fromWebsite/, "never from the website");
    assert.match(line, /return runOnComputer\(req\.user\?\._id \|\| req\.user\?\.id, toolName, args, sessionId\)/);
    // (it comes before the cloud project's own handler in the same function)
    const cloudCall = source.indexOf("handleToolCall(toolName, args, { sessionId, desktop: !fromWebsite })", at);
    assert.ok(cloudCall > at && cloudCall - at < 600, "the computer is asked first, in the same handler");
});
