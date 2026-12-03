// The video recorder (make_video) is part of the plan's cloud computer (owner, 2026-12-04: its container had no label,
// so its minutes were never counted in the plan's hours a month, and no check, so it started for an account whose
// hours were used up). Checked here, on the real renderVideo and the real cloud computer rule
// (services/cloud-computer-limit.service.js):
//   - an account with hours left: the recorder's container carries the account's and the chat's labels, so the
//     once-a-minute count finds it; the check comes before anything of the recording is on the sandbox
//   - hours used up, or a plan with no cloud computer: refused in the plan's own words, nothing written, nothing run
//   - another chat using the plan's one cloud computer: refused like a terminal command is
//   - staff (no plan row) and a plan with no limit: never refused, still labelled
//   - no account given: the recorder runs exactly as before, and the cloud computer rule is not even asked
//   - the account is never read from what the AI wrote (the first argument)
//   - the hours run out while it records and the sandbox switches it off: the reason is the plan's words
//   - a check that cannot be made never stops the recording
// The sandbox, Redis, the counts, the plan table and the accounts are stand-ins: nothing real is read or run.
// Run: node --experimental-test-module-mocks --test tests/video-render-gate.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// The sandbox host, as renderVideo and the cloud computer rule talk to it (node-ssh)
let sandbox = {};
let ran = [];
class FakeSSH {
    async connect() {}
    async execCommand(command, options = {}) {
        ran.push(command);
        if (command.startsWith("docker ps --filter label=cg-user=")) {
            if (sandbox.psFails) throw new Error("ssh: channel closed");
            return { stdout: sandbox.busy?.() ?? "", stderr: "" };
        }
        if (command.startsWith("docker run")) {
            sandbox.whileRecording?.();
            options.onStdout?.(Buffer.from('@cg-stage {"at":"open"}\n@cg-stage {"at":"record","frame":0,"total":300}\n'));
            return { stdout: "", stderr: sandbox.stderr || "" };
        }
        if (command.includes("result.json")) return { stdout: sandbox.result ?? JSON.stringify({ ok: true, frames: 300, errors: [] }), stderr: "" };
        return { stdout: "", stderr: "" };
    }
    async getFile(local, remote) {
        if (remote.endsWith("out.mp4")) fs.writeFileSync(local, Buffer.alloc(1024));
        else fs.writeFileSync(local, "jpg");
    }
    dispose() {}
}
mock.module("node-ssh", { namedExports: { NodeSSH: FakeSSH } });

// Redis and the counts in the database, as the plan counters use them
const store = new Map();
const redis = {
    get: async (k) => (store.has(k) ? String(store.get(k)) : null),
    set: async (k, v, ...opts) => { if (opts.includes("NX") && store.has(k)) return null; store.set(k, v); return "OK"; },
    del: async (...ks) => { ks.forEach((k) => store.delete(k)); return 1; },
    incrbyfloat: async (k, n) => { const v = (Number(store.get(k)) || 0) + Number(n); store.set(k, v); return String(v); },
    expire: async () => 1,
};
mock.module("../src/config/redis.js", { defaultExport: redis });
const rows = new Map();
const found = (value) => { const c = { select: () => c, lean: () => c, then: (ok, bad) => Promise.resolve(value()).then(ok, bad), catch: (bad) => Promise.resolve(value()).catch(bad) }; return c; };
mock.module("../src/models/PlanCount.js", {
    defaultExport: {
        exists: async ({ key }) => (rows.has(key) ? { _id: key } : null),
        findOne: ({ key }) => found(() => (rows.has(key) ? { value: rows.get(key) } : null)),
        updateOne: ({ key }, update) => found(() => { if (!rows.has(key)) rows.set(key, update.$setOnInsert.value); return {}; }),
        findOneAndUpdate: ({ key }, update) => found(() => { rows.set(key, (rows.get(key) || 0) + update.$inc.value); return { value: rows.get(key) }; }),
    },
});

const FREE = { key: "free", name: "Free", sandbox_hours_per_month: 3, sandbox_sessions: 1 };
const NONE = { key: "x", name: "Starter", sandbox_hours_per_month: 0, sandbox_sessions: 1 };
const OPEN = { key: "o", name: "Open", sandbox_hours_per_month: -1, sandbox_sessions: -1 };
// (one account per case: the cloud computer rule keeps a person's plan for half a minute)
const A = "aaaaaaaaaaaaaaaaaaaaaaaa", B = "bbbbbbbbbbbbbbbbbbbbbbbb", C = "cccccccccccccccccccccccc", D = "dddddddddddddddddddddddd";
const S = "eeeeeeeeeeeeeeeeeeeeeeee", F = "ffffffffffffffffffffffff", G = "abababababababababababab", H = "cdcdcdcdcdcdcdcdcdcdcdcd", X = "efefefefefefefefefefefef";
const PLAN_OF = { [A]: FREE, [B]: FREE, [C]: NONE, [D]: OPEN, [S]: null, [F]: FREE, [G]: FREE, [H]: FREE };
mock.module("../src/services/plan-limits.service.js", { namedExports: { planOf: async (user) => PLAN_OF[String(user._id)] ?? null } });
mock.module("../src/models/User.js", {
    defaultExport: { findById: (id) => ({ select: () => ({ lean: async () => { if (String(id) === X) throw new Error("database down"); return { _id: id, plan: {}, role: "user", email: "x@example.com" }; } }) }) },
});

const { renderVideo, renderGate, VIDEO_STAGES } = await import("../src/services/video-render.service.js");
const { stageRun } = await import("../src/utils/tool-stages.js");
const { accountsRunning, hoursRefusal } = await import("../src/services/cloud-computer-limit.service.js");
const { monthKey } = await import("../src/services/plan-usage.service.js");

const usedKey = (id) => `plan:sandbox:${id}:${monthKey()}`;
const setHours = (id, hours) => { rows.set(usedKey(id), hours * 3600); store.set(usedKey(id), hours * 3600); };
// (a new case starts with no chat holding the 3-second start lock, which this stand-in Redis does not run out by itself)
const fresh = (more = {}) => { sandbox = more; ran = []; for (const k of [...store.keys()]) if (k.startsWith("plan:sandboxstart:")) store.delete(k); };
const PAGE = { html: "<!doctype html><html></html>", seconds: 10 };
const recorder = () => ran.find((c) => c.startsWith("docker run"));
const AS_BEFORE = /^docker run --rm --shm-size=1g -v \/home\/ubuntu\/sandbox_data\/_video_[0-9a-f-]+:\/work -w \/work classgrid-ai-sandbox node \/work\/render\.js$/;

test("an account with hours left: the recorder carries the account's and the chat's labels, and is counted", async () => {
    fresh();
    const video = await renderVideo(PAGE, null, { userId: A, sessionId: "chat-1" });
    assert.equal(video.frames, 300);
    assert.match(recorder(), new RegExp(`^docker run --rm --label cg-user=${A} --label cg-session=chat-1 --shm-size=1g -v `));
    // (the once-a-minute count reads `docker ps` as "<name>|<cg-user label>": this recorder is that account's)
    const owner = recorder().match(/--label cg-user=([a-f0-9]{24})/)[1];
    assert.deepEqual([...accountsRunning(`happy_recorder|${owner}\ncaddy|\n`)], [A]);
    // the check (it reads what the account's other chats run) comes before anything of the recording is on the sandbox
    const checkAt = ran.findIndex((c) => c.startsWith("docker ps --filter label=cg-user="));
    const firstWrite = ran.findIndex((c) => c.startsWith("mkdir -p"));
    assert.ok(checkAt >= 0 && checkAt < firstWrite);
});

test("an account id that is an object (as the sign-in gives it) is labelled the same", async () => {
    fresh();
    await renderVideo(PAGE, null, { userId: { toString: () => A }, sessionId: "chat-1" });
    assert.match(recorder(), new RegExp(`--label cg-user=${A} --label cg-session=chat-1 `));
});

test("hours used up: refused in the plan's own words, nothing written and nothing run", async () => {
    fresh();
    setHours(B, 3);
    const stages = stageRun(VIDEO_STAGES);
    await assert.rejects(renderVideo(PAGE, stages, { userId: B, sessionId: "chat-1" }), (e) => {
        assert.equal(e.code, "cloud_hours_used_up");
        assert.equal(e.message, hoursRefusal(FREE, 3));
        assert.match(e.message, /^You've used the 3 hours of cloud computer a month of your Free plan\./);
        return true;
    });
    assert.equal(recorder(), undefined);
    // (only the tidy-up of a folder that was never made)
    assert.equal(ran.length, 1);
    assert.match(ran[0], /^rm -rf \/home\/ubuntu\/sandbox_data\/_video_/);
    // (the stage that was running is left for make_video to fail with these words, as for any other reason)
    assert.equal(stages.running, "prepare");
});

test("a plan with no cloud computer: refused, with its own code", async () => {
    fresh();
    await assert.rejects(renderVideo(PAGE, null, { userId: C, sessionId: "chat-1" }), (e) => {
        assert.equal(e.code, "cloud_computer_not_included");
        assert.match(e.message, /^The cloud computer is not included in the Starter plan\./);
        return true;
    });
    assert.equal(recorder(), undefined);
});

test("another chat is using the plan's one cloud computer: the recording waits, then is refused like a command", { timeout: 40000 }, async () => {
    fresh({ busy: () => "chat-2\n" });
    await assert.rejects(renderVideo(PAGE, null, { userId: F, sessionId: "chat-1" }), (e) => {
        assert.equal(e.code, "cloud_computers_busy");
        assert.match(e.message, /^Your Free plan runs 1 cloud computer at a time, and another chat is using it now\./);
        return true;
    });
    assert.equal(recorder(), undefined);
    // (the same chat's own run never blocks its recording)
    fresh({ busy: () => "chat-1\n" });
    await renderVideo(PAGE, null, { userId: F, sessionId: "chat-1" });
    assert.ok(recorder());
});

test("staff (no plan row) and a plan with no limit: never refused, and still labelled", async () => {
    fresh({ busy: () => "chat-2\nchat-3\n" });
    setHours(S, 9999);
    await renderVideo(PAGE, null, { userId: S, sessionId: "chat-1" });
    assert.match(recorder(), new RegExp(`--label cg-user=${S} --label cg-session=chat-1 `));
    fresh({ busy: () => "chat-2\nchat-3\n" });
    setHours(D, 9999);
    await renderVideo(PAGE, null, { userId: D, sessionId: "chat-1" });
    assert.match(recorder(), new RegExp(`--label cg-user=${D} `));
});

test("no account given: the recorder runs exactly as before, and the cloud computer rule is not asked", async () => {
    for (const account of [undefined, null, {}, { sessionId: "chat-1" }, { userId: "" }]) {
        fresh();
        await renderVideo(PAGE, null, account);
        assert.match(recorder(), AS_BEFORE);
        assert.equal(ran.some((c) => c.startsWith("docker ps")), false);
    }
    // (something that is not an account id: no label, as the rule gives for it)
    fresh();
    await renderVideo(PAGE, null, { userId: "not-an-id; rm -rf /", sessionId: "chat-1" });
    assert.match(recorder(), AS_BEFORE);
});

test("the account is never read from what the AI wrote", async () => {
    fresh();
    setHours(B, 3);
    // (make_video hands the AI's own arguments on as the first argument: an account named there counts for nothing)
    await renderVideo({ ...PAGE, userId: D, sessionId: "chat-9", account: { userId: D } }, null, { userId: A, sessionId: "chat-1" });
    assert.match(recorder(), new RegExp(`--label cg-user=${A} --label cg-session=chat-1 `));
    assert.ok(!recorder().includes(D) && !recorder().includes("chat-9"));
    fresh();
    await renderVideo({ ...PAGE, userId: D, account: { userId: D } });
    assert.match(recorder(), AS_BEFORE);
});

test("the hours run out while it records and the sandbox switches it off: the reason is the plan's words", async () => {
    // (what the once-a-minute count does: the minute that reaches the plan's hours, then the containers are removed)
    fresh({ whileRecording: () => setHours(G, 3), result: "", stderr: "" });
    setHours(G, 2.99);
    const stages = stageRun(VIDEO_STAGES);
    await assert.rejects(renderVideo(PAGE, stages, { userId: G, sessionId: "chat-1" }), { message: hoursRefusal(FREE, 3) });
    assert.equal(stages.running, "record");
    // the recorder stopped for another reason, with hours left: what it printed, as before
    fresh({ result: "", stderr: "docker: Error response from daemon: no such image" });
    await assert.rejects(renderVideo(PAGE, null, { userId: H, sessionId: "chat-1" }), { message: "The renderer stopped: docker: Error response from daemon: no such image" });
    // and with no account: as before
    fresh({ result: "", stderr: "Killed" });
    await assert.rejects(renderVideo(PAGE), { message: "The renderer stopped: Killed" });
});

test("a check that cannot be made never stops the recording", async () => {
    // the account cannot be read: no plan is known, so nothing refuses; the label still says whose it is
    fresh();
    await renderVideo(PAGE, null, { userId: X, sessionId: "chat-1" });
    assert.match(recorder(), new RegExp(`--label cg-user=${X} --label cg-session=chat-1 `));
    // the sandbox does not answer what else runs: the at-once check lets it through
    fresh({ psFails: true });
    assert.equal(await renderGate(new FakeSSH(), { userId: A, sessionId: "chat-1" }), `--label cg-user=${A} --label cg-session=chat-1`);
    fresh({ psFails: true });
    await renderVideo(PAGE, null, { userId: A, sessionId: "chat-2" });
    assert.match(recorder(), new RegExp(`--label cg-user=${A} --label cg-session=chat-2 `));
});

test("renderGate: no account = no label; a refusal carries the rule's code", async () => {
    fresh();
    assert.equal(await renderGate(new FakeSSH(), null), "");
    assert.equal(await renderGate(new FakeSSH(), { sessionId: "chat-1" }), "");
    assert.equal(ran.length, 0);
    await assert.rejects(renderGate(new FakeSSH(), { userId: B, sessionId: "chat-1" }), { code: "cloud_hours_used_up" });
});
