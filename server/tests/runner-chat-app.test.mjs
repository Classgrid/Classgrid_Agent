// Owner, 2026-12-25: the desktop app, its test copy and the editor extension were open on one account. A chat's
// step with no app on its stream (a woken chat) went to the oldest connection, or down another chat's answer:
// "check job job22-tox5 ... Error: no background command", and in the test copy "its output was lost".
// services/local-runner.service.js now sends a chat's steps to the app the chat is open in, and a background
// command's steps to the app that started it and to no other (utils/runner-pin.js).
// Run: node --experimental-test-module-mocks --test tests/runner-chat-app.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const kv = new Map();
let redisDown = false;
let redisStalled = false; // connected, but the questions about a chat's or a command's app get no answer
const up = () => { if (redisDown) throw new Error("Redis is away"); };
const redis = {
    async get(k) { up(); if (redisStalled && String(k).startsWith("runner")) return new Promise(() => {}); return kv.has(k) ? kv.get(k) : null; },
    async set(k, v) { up(); kv.set(k, String(v)); return "OK"; },
    async del(...ks) { up(); for (const k of ks) kv.delete(k); return 1; },
};
let connections = []; // the person's apps connected to this server process
let elsewhere = []; // and the ones connected to another server process
const everywhere = () => [...connections, ...elsewhere];
const io = {
    local: { in: () => ({ fetchSockets: async () => connections }) },
    in: () => ({ fetchSockets: async () => everywhere() }),
    // (a connection's own room: only that connection gets it; one that is gone answers nothing)
    to: (id) => ({ timeout: () => ({ emitWithAck: async (_name, payload) => { const s = everywhere().find((c) => c.id === id); return s ? [s.app.run(payload)] : []; } }) }),
};
mock.module("../src/config/redis.js", { defaultExport: redis });
mock.module("../src/services/socket.service.js", { namedExports: { getIO: () => io } });
mock.module("../src/services/ide-project.service.js", { namedExports: { projectForChat: async () => null } });

const runner = await import("../src/services/local-runner.service.js");
runner.JOB_APP_WAIT.forMs = 400;
runner.JOB_APP_WAIT.everyMs = 50;

const USER = "6ac5203d6091c6351ac25efa";
let ids = 0;
let sockets = 0;
// One Classgrid app on the computer: its own background commands, and the steps it was asked
const app = (name, { old = false } = {}) => {
    const a = { name, id: old ? null : `${(++ids).toString(16).padStart(2, "0")}`.repeat(12), jobs: new Set(), steps: [] };
    a.run = (payload) => {
        const tag = (text, more = {}) => (a.id ? { text, appId: a.id, ...more } : { text });
        if (payload.tool === "ping") return tag("ok"); // (the quick question before a step: not a step)
        a.steps.push(payload.tool);
        if (payload.args?.prints) return tag(payload.args.prints);
        if (payload.tool === "start_background_command") {
            const job = `job${a.jobs.size + 1}-${name}`;
            a.jobs.add(job);
            return tag(`Started in the background on the user's computer. job_id: ${job}. Check it with check_background_command.`, { startedJobId: job });
        }
        if (payload.tool === "check_background_command") {
            return tag(a.jobs.has(payload.args.job_id) ? `npm run build\nfinished (exit code 0), started 9s ago. Last output:\nbuilt by ${name}` : `Error: no background command ${payload.args.job_id} (the desktop app may have been restarted).`);
        }
        return tag(`ran in ${name}`);
    };
    // its runner connection, as the server holds it (made a moment ago: not asked the quick question)
    a.connection = () => ({
        id: `s${++sockets}`,
        app: a,
        data: {},
        handshake: { issued: Date.now() - 1000 + sockets, auth: a.id ? { appId: a.id } : {} },
        timeout: () => ({ emitWithAck: async (_name, payload) => a.run(payload) }),
        disconnect: () => {},
    });
    // the same, connected to another server process: this process can only reach it through its room
    a.connectionElsewhere = () => ({ id: `s${++sockets}`, app: a, data: {}, handshake: { issued: Date.now() - 1000 + sockets, auth: a.id ? { appId: a.id } : {} } });
    // an answer of one of its chats in progress: the steps go down its stream and the app posts the reply back
    a.answering = (chat) => runner.registerPcExecutor({
        userId: USER,
        sessionId: chat,
        alive: () => true,
        send: (ev) => { setTimeout(() => runner.storePcToolReply(USER, ev.id, a.run(ev)), 5); return true; },
    });
    return a;
};
const step = (tool, args, chat) => runner.callRunner(USER, tool, args, chat).then((r) => r?.text);
// A background command started from a chat's own answer in that app; the answer has ended when this returns
const startJob = async (a, chat) => {
    const done = a.answering(chat);
    const job = (await step("start_background_command", { command: "npm run build" }, chat)).match(/job_id (job\S+?)\./)[1];
    done();
    return job;
};
const settle = () => new Promise((r) => setTimeout(r, 20));

test("a woken chat's step goes to the app the chat is open in, not to the oldest connection", async () => {
    const vscode = app("vscode", { old: true }), main = app("main"), copy = app("copy");
    connections = [vscode.connection(), main.connection(), copy.connection()];
    const done = copy.answering("chat-in-copy");
    assert.equal(await step("execute_terminal_command", { command: "dir" }, "chat-in-copy"), "ran in copy");
    done(); // the answer ended; later the chat is woken (no app on its stream)
    assert.equal(await step("execute_terminal_command", { command: "dir" }, "chat-in-copy"), "ran in copy");
    assert.deepEqual(vscode.steps, [], "the oldest connection was never asked");
    assert.deepEqual(main.steps, []);
});

test("a chat nothing is known about goes as before: the oldest connection first", async () => {
    const vscode = app("vscode", { old: true }), main = app("main");
    connections = [vscode.connection(), main.connection()];
    assert.equal(await step("execute_terminal_command", { command: "dir" }, "chat-from-whatsapp"), "ran in vscode");
});

test("a woken chat's step is not sent down another chat's answer in another app", async () => {
    const main = app("main"), copy = app("copy");
    connections = [main.connection(), copy.connection()];
    const first = copy.answering("chat-b");
    await step("execute_terminal_command", { command: "dir" }, "chat-b");
    first();
    const other = main.answering("chat-a"); // the only answer running now, in the main app
    assert.equal(await step("execute_terminal_command", { command: "dir" }, "chat-b"), "ran in copy");
    assert.deepEqual(main.steps, []);
    other();
});

test("a chat that moved to an older app is no longer sent to the app it was open in before", async () => {
    const vscode = app("vscode", { old: true }), main = app("main"), copy = app("copy");
    connections = [vscode.connection(), main.connection(), copy.connection()];
    const inCopy = copy.answering("chat-moved");
    await step("execute_terminal_command", { command: "dir" }, "chat-moved");
    inCopy();
    const inOld = vscode.answering("chat-moved"); // the person opened the chat in the older app and wrote there
    assert.equal(await step("execute_terminal_command", { command: "dir" }, "chat-moved"), "ran in vscode");
    inOld();
    await settle();
    assert.equal(kv.has("runnerchat:chat-moved"), false, "the old app's mark is gone");
    copy.steps.length = 0;
    assert.equal(await step("execute_terminal_command", { command: "dir" }, "chat-moved"), "ran in vscode"); // woken: as before, oldest first
    assert.deepEqual(copy.steps, []);
});

test("a chat's app changed by another server process is followed here", async () => {
    const main = app("main"), copy = app("copy");
    connections = [main.connection(), copy.connection()];
    const inMain = main.answering("chat-two-servers");
    await step("execute_terminal_command", { command: "dir" }, "chat-two-servers");
    inMain();
    await settle();
    const before = runner.PIN_TIMES.readMs;
    runner.PIN_TIMES.readMs = 0; // (the seconds what is known here is trusted have passed)
    kv.set("runnerchat:chat-two-servers", copy.id); // the other process saw the chat answer in the test copy
    assert.equal(await step("execute_terminal_command", { command: "dir" }, "chat-two-servers"), "ran in copy");
    runner.PIN_TIMES.readMs = before;
});

test("a background command is checked in the app that started it, and in no other", async () => {
    const vscode = app("vscode", { old: true }), main = app("main"), copy = app("copy");
    connections = [vscode.connection(), copy.connection(), main.connection()];
    const job = await startJob(main, "chat-c");
    assert.match(await step("check_background_command", { job_id: job }, "chat-c"), /built by main/);
    assert.deepEqual(vscode.steps, [], "no other app was asked about it");
    assert.deepEqual(copy.steps, []);
});

test("the chat's own answer running in another app is not asked about a command that app doesn't have", async () => {
    const main = app("main"), copy = app("copy");
    connections = [main.connection(), copy.connection()];
    const job = await startJob(copy, "chat-both");
    const inMain = main.answering("chat-both"); // the same chat, now answering in the main app
    assert.match(await step("check_background_command", { job_id: job }, "chat-both"), /built by copy/);
    assert.deepEqual(main.steps, []);
    inMain();
});

test("a command that prints a job id does not change which app has that job", async () => {
    const main = app("main"), copy = app("copy");
    connections = [main.connection(), copy.connection()];
    const job = await startJob(copy, "chat-print");
    const inMain = main.answering("chat-other");
    await step("execute_terminal_command", { command: "echo", prints: `Started in the background on the user's computer. job_id: ${job}. Check it with check_background_command.` }, "chat-other");
    inMain();
    main.steps.length = 0;
    assert.match(await step("check_background_command", { job_id: job }, "chat-print"), /built by copy/);
    assert.deepEqual(main.steps, []);
});

test("its app away for a moment (the server restarted, another app came back first): the step waits for it", async () => {
    const vscode = app("vscode", { old: true }), main = app("main");
    connections = [main.connection()];
    const job = await startJob(main, "chat-d");
    connections = [vscode.connection()]; // only the extension is back so far
    setTimeout(() => { connections = [vscode.connection(), main.connection()]; }, 120);
    assert.match(await step("check_background_command", { job_id: job }, "chat-d"), /built by main/);
    assert.deepEqual(vscode.steps, [], "nothing was sent to the other app while waiting");
    assert.deepEqual(main.steps, ["start_background_command", "check_background_command"], "and the step was sent once");
});

test("nothing connected at all for a moment: the step still waits for its app", async () => {
    const main = app("main");
    connections = [main.connection()];
    const job = await startJob(main, "chat-none");
    connections = [];
    setTimeout(() => { connections = [main.connection()]; }, 120);
    assert.match(await step("check_background_command", { job_id: job }, "chat-none"), /built by main/);
});

test("its app closed for good: the AI is told that, not that the command never existed", async () => {
    const vscode = app("vscode", { old: true }), main = app("main");
    connections = [main.connection()];
    const job = await startJob(main, "chat-e");
    for (const left of [[vscode.connection()], []]) {
        connections = left;
        const at = Date.now();
        const text = await step("check_background_command", { job_id: job }, "chat-e");
        assert.match(text, /was started in another Classgrid app on this computer, and that app isn't connected right now/);
        assert.ok(Date.now() - at < 1500, "one wait, not two");
    }
    assert.deepEqual(vscode.steps, []);
});

test("a command its own app no longer has (the app answered): its answer stands, with no waiting", async () => {
    const main = app("main");
    connections = [main.connection()];
    const job = await startJob(main, "chat-f");
    main.jobs.clear();
    const at = Date.now();
    assert.match(await step("check_background_command", { job_id: job }, "chat-f"), /^Error: no background command/);
    assert.ok(Date.now() - at < 300, "answered at once");
});

test("its app connected to another server process: that connection alone is asked", async () => {
    const vscode = app("vscode", { old: true }), main = app("main"), copy = app("copy");
    connections = [main.connection()];
    const job = await startJob(main, "chat-far");
    connections = [vscode.connection(), copy.connection()];
    elsewhere = [main.connectionElsewhere()];
    assert.match(await step("check_background_command", { job_id: job }, "chat-far"), /built by main/);
    assert.deepEqual(vscode.steps, []);
    assert.deepEqual(copy.steps, []);
    elsewhere = [];
});

test("a person connected only to another server process: a command runs in one app, not in all of them", async () => {
    const main = app("main"), copy = app("copy");
    connections = [];
    elsewhere = [main.connectionElsewhere(), copy.connectionElsewhere()];
    assert.equal(await step("execute_terminal_command", { command: "npm install" }, "chat-far-2"), "ran in main");
    assert.deepEqual(copy.steps, [], "the other app did not run it too");
    elsewhere = [];
});

test("Redis away: the app that has a command is still known here", async () => {
    const vscode = app("vscode", { old: true }), main = app("main");
    connections = [vscode.connection(), main.connection()];
    redisDown = true;
    const done = main.answering("chat-no-redis");
    const reply = main.run({ tool: "start_background_command", args: { command: "npm run build" } });
    done();
    runner.noteJobOwner(USER, reply.startedJobId, reply.appId); // (as the step that started it does)
    main.steps.length = 0;
    await settle();
    // (the step itself goes over the socket here: the stream's replies travel through Redis)
    assert.match(await step("check_background_command", { job_id: reply.startedJobId }, "chat-no-redis"), /built by main/);
    assert.deepEqual(vscode.steps, []);
    redisDown = false;
    await step("check_background_command", { job_id: reply.startedJobId }, "chat-no-redis");
    await settle();
    assert.equal(kv.get(`runnerjob:${USER}:${reply.startedJobId}`), main.id, "and it is written once Redis is back");
});

test("the app that reports a command's end is noted as the one that has it", async () => {
    const vscode = app("vscode", { old: true }), main = app("main");
    connections = [vscode.connection(), main.connection()];
    main.jobs.add("job9-main");
    runner.noteJobOwner(USER, "job9-main", main.id);
    runner.noteJobOwner(USER, "job9-main; rm", main.id); // (not a job id: ignored)
    runner.noteJobOwner(USER, "job8-main", "not an app id");
    assert.match(await step("check_background_command", { job_id: "job9-main" }, "chat-end"), /built by main/);
    assert.deepEqual(vscode.steps, []);
});

test("Redis connected but not answering: the step is not held, it goes as it did before", async () => {
    const main = app("main");
    connections = [main.connection()];
    runner.PIN_TIMES.redisMs = 60;
    redisStalled = true;
    const from = Date.now();
    assert.equal(await step("execute_terminal_command", { command: "dir" }, "chat-stalled"), "ran in main");
    assert.match(await step("check_background_command", { job_id: "job7-none" }, "chat-stalled"), /no background command job7-none/);
    assert.ok(Date.now() - from < 2000, "neither step waited on Redis");
    redisStalled = false;
    runner.PIN_TIMES.redisMs = 1500;
});
