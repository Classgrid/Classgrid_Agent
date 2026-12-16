// Steps on the person's computer, faster (owner, 2026-12-16: "increase speed"). services/local-runner.service.js.
//  - A connection that answered within the last minute is not asked the quick question before a step.
//  - A step waiting for the app's reply is woken the moment the reply lands on this server process.
// Run: node --experimental-test-module-mocks --test tests/runner-quick-check.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const kv = new Map();
const redis = {
    async get(k) { return kv.has(k) ? kv.get(k) : null; },
    async set(k, v) { kv.set(k, String(v)); return "OK"; },
    async del(...ks) { for (const k of ks) kv.delete(k); return 1; },
};
mock.module("../src/config/redis.js", { defaultExport: redis });
mock.module("../src/services/socket.service.js", { namedExports: { getIO: () => ({}) } });
mock.module("../src/services/ide-project.service.js", { namedExports: { projectForChat: async () => null } });

const runner = await import("../src/services/local-runner.service.js");

// A runner connection as the server holds it: what it last answered, and how it answers the quick question
const connection = ({ answeredAgoMs = null, connectedAgoMs = 10 * 60 * 1000, answers = true } = {}) => {
    const s = {
        asked: 0,
        cut: false,
        data: answeredAgoMs === null ? {} : { lastAnswerAt: Date.now() - answeredAgoMs },
        handshake: { issued: Date.now() - connectedAgoMs },
        timeout: () => ({
            emitWithAck: async (name, payload) => {
                assert.equal(name, "local-tool");
                assert.equal(payload.tool, "ping");
                s.asked += 1;
                if (!answers) throw new Error("operation has timed out");
                return { text: "ok" };
            },
        }),
        disconnect: () => { s.cut = true; },
    };
    return s;
};

test("a connection that answered within the last minute is not asked the quick question", async () => {
    const fresh = connection({ answeredAgoMs: 5000 });
    assert.equal(runner.needsQuickCheck(fresh), false);
    assert.deepEqual(await runner.liveSockets([fresh]), [fresh]);
    assert.equal(fresh.asked, 0, "no round trip to the computer before the step");
    // a connection made a moment ago counts as heard from, as it always did
    const justConnected = connection({ connectedAgoMs: 2000 });
    assert.equal(runner.needsQuickCheck(justConnected), false);
    // right at the edge it is asked again
    assert.equal(runner.needsQuickCheck(connection({ answeredAgoMs: runner.FRESH_MS + 1 })), true);
    assert.ok(runner.FRESH_MS <= runner.BUSY_GRACE_MS, "never longer than a silent connection is kept anyway");
});

test("a connection silent for longer is still asked, kept while it may be busy, and dropped when it is dead", async () => {
    // silent for 90 s and it answers: kept, and marked as heard from
    const quiet = connection({ answeredAgoMs: 90 * 1000 });
    assert.deepEqual(await runner.liveSockets([quiet]), [quiet]);
    assert.equal(quiet.asked, 1);
    assert.equal(runner.needsQuickCheck(quiet), false, "it has just answered");
    // silent for 90 s and it misses the quick question: busy with a step, kept
    const busy = connection({ answeredAgoMs: 90 * 1000, answers: false });
    assert.deepEqual(await runner.liveSockets([busy]), [busy]);
    assert.equal(busy.cut, false);
    // silent for longer than the grace and no answer: the line is dead, it is cut and not asked for the step
    const dead = connection({ answeredAgoMs: runner.BUSY_GRACE_MS + 1000, answers: false });
    const live = connection({ answeredAgoMs: 1000 });
    assert.deepEqual(await runner.liveSockets([dead, live]), [live]);
    assert.equal(dead.cut, true);
    assert.equal(live.asked, 0);
});

test("a step waiting for the app's reply is woken the moment the reply lands here", async () => {
    let call = null;
    const off = runner.registerPcExecutor({ userId: "u1", sessionId: "chat-1", alive: () => true, send: (event) => { call = event; return true; } });
    try {
        const started = Date.now();
        const step = runner.callRunner("u1", "view_project_file", { path: "a.txt" }, "chat-1");
        // (the step has looked once, found nothing, and waits; the app's reply comes 40 ms later)
        while (!call) await new Promise((r) => setTimeout(r, 5));
        await new Promise((r) => setTimeout(r, 40));
        assert.equal(call.type, "pc_tool_call");
        assert.equal(await runner.storePcToolReply("u1", call.id, { text: "file text" }), "ok");
        const reply = await step;
        assert.equal(reply.text, "file text");
        assert.ok(Date.now() - started < 200, `woken at once, not at the next 300 ms look (took ${Date.now() - started} ms)`);
        // another person's reply to that step is not taken
        assert.equal(await runner.storePcToolReply("u2", call.id, { text: "x" }), "unknown");
    } finally {
        off();
    }
});
