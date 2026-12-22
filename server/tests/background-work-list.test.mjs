// The desktop app's "Background work" tab (owner, 2026-12-22: "show the background work the AI starts locally, the
// command that keeps running, like localhost running or a build running ... running time, start time, end time, all
// of it, started by the AI or by the user's Run in background"). desktop/runner.js: listJobs, readJob, stopJob,
// clearEndedJobs and onJobEvent, which the app's screen uses.
// Checked here, with real commands on this computer:
//   - a command the AI starts in the background is listed while it runs (start time, folder, shell, who started it)
//     and after it ends (end time, exit code), and its news reaches a listener: its start, what it prints, its end
//   - every piece of output says where it ends in the count of all it printed, so a screen never shows a piece twice
//   - a command moved with "Run in background" is listed as started by the user
//   - Stop from the list ends the command, the list says the user stopped it, and so does the AI's next check
//   - a command the AI stops stays in the list as stopped by the AI, and the AI's own check is as it always was
//   - "Clear ended" takes the ended ones out of the list and leaves the running ones; with a chat named, that chat's
//   - the chat that started a command is told when it finishes, and the same way when the person stops it in the
//     list ("when the user stops it by hand, the agent is notified too"); a command the AI stops tells nobody
//   - an ended command leaves the list by itself 5 minutes after its end; a running one stays
// The runner is loaded as the editor extension loads it (no Electron); its connection is a stand-in.
// Run: node --test tests/background-work-list.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import Module, { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const realLoad = Module._load;
Module._load = function (request, ...rest) {
    if (request === "socket.io-client") return { io: () => ({ on() {}, emit() {}, disconnect() {} }) };
    if (request === "xlsx") return {};
    return realLoad.call(this, request, ...rest);
};
const require = createRequire(import.meta.url);
const runner = require(path.resolve(here, "../../desktop/runner.js"));

const win = process.platform === "win32";
const slow = (seconds, word) => (win ? `Write-Host start-${word}; Start-Sleep -Seconds ${seconds}; Write-Host ${word}` : `echo start-${word}; sleep ${seconds}; echo ${word}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = check(); if (v) return v; await sleep(100); } return check(); };
const T = { timeout: 90000 };
const root = os.tmpdir();
const idIn = (text) => (String(text).match(/job_id:? (job\d+-[a-z0-9]+)/i) || [])[1];
const listed = (id) => runner.listJobs().find((j) => j.id === id);
// What the app tells the server when a command ends (POST /api/ai/local-job-done wakes the chat): kept here, and
// nothing leaves this computer
const told = [];
globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/api/ai/local-job-done")) told.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({}), text: async () => "" };
};
runner.setToken("a-test-sign-in");
const toldOf = (id) => told.find((n) => n.jobId === id);

test.after(() => runner.stopAll());

test("a command started in the background is listed with its times, and its news reaches the screen", T, async () => {
    const news = [];
    const off = runner.onJobEvent((ev) => news.push(ev));
    const before = Date.now();
    const id = idIn(runner.tools.start_background_command(root, { command: slow(3, "list-done"), description: "A slow test command", __chat: "chat-list" }));
    assert.ok(id, "the AI got a job id");

    const running = listed(id);
    assert.ok(running, "it is in the list at once");
    assert.equal(running.running, true);
    assert.equal(running.endedAt, null);
    assert.equal(running.exitCode, null);
    assert.equal(running.startedBy, "ai");
    assert.equal(running.title, "A slow test command");
    assert.equal(running.chat, "chat-list");
    assert.equal(running.cwd, root);
    assert.equal(running.shell, win ? "powershell" : "bash");
    assert.ok(running.startedAt >= before && running.startedAt <= Date.now());
    assert.ok(typeof running.pid === "number" && running.pid > 0);

    const ended = await until(() => { const j = listed(id); return j && !j.running ? j : null; });
    assert.ok(ended, "it ended");
    assert.equal(ended.exitCode, 0);
    assert.ok(ended.endedAt >= ended.startedAt, "it has an end time");
    assert.match(ended.output, /list-done/);
    off();

    const mine = news.filter((ev) => (ev.type === "job" && ev.job.id === id) || (ev.type === "output" && ev.id === id));
    assert.equal(mine[0].type, "job", "the first news is the command itself");
    assert.equal(mine[0].job.running, true);
    const last = mine.filter((ev) => ev.type === "job").at(-1);
    assert.equal(last.job.running, false, "the last news says it ended");
    assert.ok(last.job.endedAt);
    // The pieces of output, put together by the count each one carries, are what the command printed: nothing twice
    let seen = 0;
    let text = "";
    for (const ev of mine.filter((e) => e.type === "output")) {
        const from = ev.printed - ev.chunk.length;
        assert.ok(from <= seen, "no piece is missing");
        text += ev.chunk.slice(Math.max(0, seen - from));
        seen = ev.printed;
    }
    assert.equal(text, runner.readJob(id).output);
    assert.equal(seen, runner.readJob(id).printed);
    // Its chat is told that it ended
    const note = await until(() => toldOf(id), 5000);
    assert.ok(note, "the chat is told");
    assert.equal(note.chat, "chat-list");
    assert.equal(note.exitCode, 0);
    assert.equal(note.stoppedByUser, undefined, "it ended by itself");
});

test("a command moved with Run in background is listed as started by the user", T, async () => {
    const step = runner.runTool({ tool: "execute_terminal_command", args: { command: slow(4, "moved-done") }, chat: "chat-moved", call: "call-moved" });
    await sleep(1200);
    assert.equal(runner.backgroundCommand("call-moved"), true);
    const id = idIn((await step).text ?? (await step));
    assert.ok(id, "the step answered with a job id");
    const job = listed(id);
    assert.equal(job.startedBy, "user");
    assert.equal(job.running, true);
    assert.ok(job.movedAt >= job.startedAt);
    assert.equal(job.chat, "chat-moved");
    const ended = await until(() => { const j = listed(id); return j && !j.running ? j : null; });
    assert.equal(ended.exitCode, 0);
    assert.ok(ended.endedAt);
});

test("Stop from the list ends the command, and the AI's next check says the user stopped it", T, async () => {
    const id = idIn(runner.tools.start_background_command(root, { command: slow(40, "never-printed"), __chat: "chat-stop" }));
    await sleep(800);
    assert.equal(runner.stopJob(id), true);
    assert.equal(runner.stopJob("job999-none"), false, "an unknown command: nothing happens");
    const ended = await until(() => { const j = listed(id); return j && !j.running ? j : null; });
    assert.ok(ended, "it ended well before its 40 seconds");
    assert.equal(ended.stoppedBy, "user");
    assert.ok(ended.endedAt);
    assert.doesNotMatch(ended.output, /^never-printed/m, "its last line never came");
    assert.equal(runner.stopJob(id), false, "already ended: nothing happens");
    const check = await runner.tools.check_background_command(root, { job_id: id });
    assert.match(check, /finished \(exit code -?\d+\), stopped by the user in the app's Background work list/);
});

test("the chat is told when the person stops its command, the same way as when one finishes", T, async () => {
    const id = idIn(runner.tools.start_background_command(root, { command: slow(40, "never-printed"), __chat: "chat-told" }));
    await sleep(800);
    assert.equal(toldOf(id), undefined, "nothing is told while it runs");
    assert.equal(runner.stopJob(id), true);
    const note = await until(() => toldOf(id));
    assert.ok(note, "the chat that started it is told");
    assert.equal(note.chat, "chat-told");
    assert.equal(note.jobId, id);
    assert.ok(!note.stopped, "told as an end the chat is woken for");
    assert.equal(note.stoppedByUser, true, "and that the person stopped it");
    assert.equal(told.filter((n) => n.jobId === id).length, 1, "told once");
});

test("a command the AI stops stays in the list as stopped by the AI", T, async () => {
    const id = idIn(runner.tools.start_background_command(root, { command: slow(40, "never-printed"), __chat: "chat-ai-stop" }));
    await sleep(800);
    assert.equal(runner.tools.stop_background_command(root, { job_id: id }), `Stopped ${id}.`);
    const job = await until(() => { const j = listed(id); return j && !j.running ? j : null; });
    assert.ok(job, "still in the list, ended");
    assert.equal(job.stoppedBy, "ai");
    // (for the AI nothing changed: a command it stopped is gone)
    assert.match(await runner.tools.check_background_command(root, { job_id: id }), /^Error: no background command/);
    // (and its own stop wakes nobody)
    assert.ok(job.endedAt, "it has ended");
    await sleep(500);
    assert.equal(toldOf(id), undefined);
});

test("Clear ended takes the ended ones out of the list and leaves the running ones", T, async () => {
    const id = idIn(runner.tools.start_background_command(root, { command: slow(20, "still-going"), __chat: "chat-clear" }));
    assert.ok(runner.listJobs().some((j) => !j.running), "there are ended commands from the tests above");
    const news = [];
    const off = runner.onJobEvent((ev) => news.push(ev));
    // With a chat named, only that chat's ended ones go
    assert.ok(runner.listJobs().some((j) => !j.running && j.chat === "chat-list"));
    assert.ok(runner.clearEndedJobs("chat-list") > 0);
    assert.ok(!runner.listJobs().some((j) => j.chat === "chat-list"), "that chat's ended commands are gone");
    assert.ok(runner.listJobs().some((j) => !j.running && j.chat === "chat-moved"), "another chat's are still there");
    assert.ok(runner.clearEndedJobs() > 0);
    off();
    assert.ok(news.some((ev) => ev.type === "list"), "the screen is told the list changed");
    const left = runner.listJobs();
    assert.deepEqual(left.map((j) => j.id), [id]);
    assert.equal(left[0].running, true);
    // (the AI can still check a cleared command that it did not stop)
    assert.equal(runner.readJob(id).id, id);
    runner.stopJob(id);
});

test("an ended command leaves the list by itself 5 minutes after its end, and a running one stays", T, async () => {
    const id = idIn(runner.tools.start_background_command(root, { command: slow(1, "hour-done"), __chat: "chat-hour" }));
    const ended = await until(() => { const j = listed(id); return j && !j.running ? j : null; });
    assert.ok(ended, "it ended");
    const going = idIn(runner.tools.start_background_command(root, { command: slow(30, "hour-going"), __chat: "chat-hour" }));
    const realNow = Date.now;
    try {
        Date.now = () => ended.endedAt + 4 * 60 * 1000;
        assert.ok(listed(id), "4 minutes after its end it is still listed");
        Date.now = () => ended.endedAt + 5 * 60 * 1000 + 1000;
        assert.equal(listed(id), undefined, "after 5 minutes it has left the list");
        assert.equal(runner.readJob(id), null);
        assert.equal(listed(going)?.running, true, "a running command stays, however long it runs");
    } finally {
        Date.now = realNow;
    }
    // (the AI can still check a command the list no longer shows)
    assert.match(await runner.tools.check_background_command(root, { job_id: id }), /finished \(exit code 0\)/);
    runner.stopJob(going);
});
