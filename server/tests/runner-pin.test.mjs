// Owner, 2026-12-25: with the desktop app, its test copy and the editor extension open on one account, a chat's steps
// went to whichever app answered first ("check job job22-tox5 ... Error: no background command"). A chat's steps now
// go to the app the chat is open in, and a background command's steps to the app that started it.
import test from "node:test";
import assert from "node:assert/strict";
import { appOf, socketApp, jobIdOf, jobStartedIn, pinnedFirst, mayBorrow } from "../src/utils/runner-pin.js";

const MAIN = "aaaaaaaaaaaaaaaaaaaaaaaa";
const TEST = "bbbbbbbbbbbbbbbbbbbbbbbb";
const sock = (name, { auth, learnt } = {}) => ({ name, data: learnt ? { appId: learnt } : {}, handshake: { auth: auth ? { appId: auth } : {} } });

test("an app's id is read from its reply, and nothing else is taken for one", () => {
    assert.equal(appOf({ text: "ok", appId: MAIN }), MAIN);
    assert.equal(appOf({ text: "ok" }), null);
    assert.equal(appOf({ text: "ok", appId: "../etc" }), null);
    assert.equal(appOf({ text: "ok", appId: 5 }), null);
    assert.equal(appOf(null), null);
});

test("a connection's app: learnt from its replies, else as it said when connecting; an older app has none", () => {
    assert.equal(socketApp(sock("a", { auth: MAIN })), MAIN);
    assert.equal(socketApp(sock("a", { auth: MAIN, learnt: TEST })), TEST);
    assert.equal(socketApp(sock("old")), null);
});

test("the background command a step started is the one the app names on its reply", () => {
    assert.equal(jobStartedIn("execute_terminal_command", { text: "building...", startedJobId: "job22-tox5" }), "job22-tox5");
    assert.equal(jobStartedIn("run_code", { text: "(no output yet)", startedJobId: "job1-kszs" }), "job1-kszs");
    assert.equal(jobStartedIn("start_background_command", { text: "Started", startedJobId: "job23-t96j" }), "job23-t96j");
});

test("what a command prints is never taken for the background command it started", () => {
    // (the app's own sentence, printed by a command, or left in the text by an older app: no field, so no command)
    const printed = { text: "Started in the background on the user's computer. job_id: job23-t96j. Check it with check_background_command." };
    assert.equal(jobStartedIn("start_background_command", printed), null);
    assert.equal(jobStartedIn("execute_terminal_command", { text: "it keeps running in the background as job_id job1-abcd.\n[exit code 0]" }), null);
});

test("a step that started no background command, or is not a command, names none", () => {
    assert.equal(jobStartedIn("execute_terminal_command", { text: "done\n[exit code 0]" }), null);
    assert.equal(jobStartedIn("check_background_command", { text: "still running", startedJobId: "job3-abcd" }), null);
    assert.equal(jobStartedIn("start_background_command", { text: "x", startedJobId: "../../etc" }), null);
    assert.equal(jobStartedIn("start_background_command", null), null);
    assert.equal(jobIdOf("job22-tox5"), "job22-tox5");
    assert.equal(jobIdOf("job22-tox5:x"), null);
    assert.equal(jobIdOf(22), null);
});

test("the step's own app is asked first, the others after it in their old order", () => {
    const vscode = sock("vscode"), main = sock("main", { auth: MAIN }), copy = sock("test", { auth: TEST });
    const oldestFirst = [vscode, main, copy];
    assert.deepEqual(pinnedFirst(oldestFirst, TEST).map((s) => s.name), ["test", "vscode", "main"]);
    assert.deepEqual(pinnedFirst(oldestFirst, MAIN).map((s) => s.name), ["main", "vscode", "test"]);
});

test("no app known for the step, or its app not connected: the order is as it was", () => {
    const list = [sock("vscode"), sock("main", { auth: MAIN })];
    assert.equal(pinnedFirst(list, null), list);
    assert.deepEqual(pinnedFirst(list, TEST).map((s) => s.name), ["vscode", "main"]);
});

test("another chat's answer runs this chat's step only on this step's own app", () => {
    assert.equal(mayBorrow(MAIN, TEST), false); // the test copy's chat, woken while the main app answers another chat
    assert.equal(mayBorrow(undefined, TEST), false); // an older app answering: not the step's app either
    assert.equal(mayBorrow(TEST, TEST), true);
    assert.equal(mayBorrow(MAIN, null), true); // nothing known about the step: as before
});
