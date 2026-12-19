// The mark a cut voice answer leaves for its chat's next voice turn (services/voice-cut.service.js). Redis is a
// stand-in here.
// Checked:
//   - a turn that was not cut, and one cut before it wrote anything, leave nothing
//   - a turn cut while the Classgrid Agent was working leaves the request that did not finish; one cut while it was
//     only talking, or after the Agent's result was in, leaves none
//   - the note says it was the user speaking and no request to cancel, never to say it was stopped or ask to try
//     again, and what to do: the unfinished request again, or go on
//   - the mark is taken once, only by its own chat, and a Redis that fails changes nothing
// Run: node --experimental-test-module-mocks --test tests/voice-cut.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const kept = new Map();
let broken = false;
mock.module("../src/config/redis.js", {
    defaultExport: {
        set: async (k, v, ex, seconds) => { if (broken) throw new Error("no redis"); kept.set(k, { v, ex, seconds }); return "OK"; },
        get: async (k) => { if (broken) throw new Error("no redis"); return kept.get(k)?.v ?? null; },
        del: async (k) => (kept.delete(k) ? 1 : 0),
    },
});
const { cutRecord, voiceCutNote, noteVoiceCut, takeVoiceCut, AGENT_AGAIN_NOTE } = await import("../src/services/voice-cut.service.js");

const agentStep = (result, error) => ({ tool: "ask_classgrid", args: { request: "Check  the user's Gmail\nfor new emails" }, result, error });

test("what a turn leaves: nothing unless it was cut with something of it saved", () => {
    assert.equal(cutRecord(null), null);
    assert.equal(cutRecord({ aborted: false, text: "Tokyo.", steps: [] }), null);
    assert.equal(cutRecord({ aborted: true, text: "  ", steps: [] }), null, "cut before it wrote anything: the chat has no stopped answer");
    assert.deepEqual(cutRecord({ aborted: true, text: "Tokyo is the", steps: [] }), { request: "", unfinished: false });
    assert.deepEqual(cutRecord({ aborted: true, text: "Let me check that.", steps: [agentStep("Stopped.", true)] }), { request: "Check the user's Gmail for new emails", unfinished: true });
    // (the Agent's result was in and the turn was cut while saying it: nothing is unfinished)
    assert.deepEqual(cutRecord({ aborted: true, text: "You have three", steps: [agentStep("Three new emails.", false)] }), { request: "", unfinished: false });
    // (an earlier request failed and a later one answered)
    assert.deepEqual(cutRecord({ aborted: true, text: "x", steps: [agentStep("Classgrid could not answer.", true), agentStep("Done.", false)] }), { request: "", unfinished: false });
    assert.equal(cutRecord({ aborted: true, text: "", steps: [{ tool: "ask_classgrid", args: { request: "x".repeat(2000) }, result: "Stopped.", error: true }] }).request.length, 600);
});

test("the note: the user spoke, nothing is cancelled, never ask to try again, and what to do", () => {
    const working = voiceCutNote({ request: "Check the user's Gmail for new emails", unfinished: true });
    assert.match(working, /^\[SYSTEM NOTE: voice mode\. Your last answer was cut short only because the user began to speak over it/);
    assert.match(working, /it is not a request to cancel anything/);
    assert.match(working, /Never tell the user that something was stopped or cut, and never ask whether to try again\./);
    assert.match(working, /If they ask for something else, or tell you to stop, wait or leave it, do that\./);
    assert.match(working, /is NOT done: your request to ask_classgrid did not finish \("Check the user's Gmail for new emails"\)\. Send it again now with ask_classgrid/);
    assert.match(working, /The note above that says not to run the steps again does not apply to it\.\]$/);
    const talking = voiceCutNote({ request: "", unfinished: false });
    assert.doesNotMatch(talking, /ask_classgrid/);
    assert.match(talking, /Otherwise go on from where you were: if what they had asked for is not done yet, do it now without asking/);
    assert.match(talking, /\]$/);
    // (a request whose words were lost is still sent again)
    assert.match(voiceCutNote({ request: "", unfinished: true }), /did not finish\. Send it again now/);
    assert.match(AGENT_AGAIN_NOTE, /not a request to cancel it\. Do it now, going on from the steps that were already done, and do not ask whether to try again\./);
});

test("the mark is kept two minutes, taken once, and only by its own chat", async () => {
    kept.clear();
    assert.equal(await noteVoiceCut("chat-1", { aborted: false, text: "Tokyo.", steps: [] }), null);
    assert.equal(kept.size, 0);
    assert.equal(await noteVoiceCut("", { aborted: true, text: "x", steps: [] }), null);
    await noteVoiceCut("chat-1", { aborted: true, text: "Let me check that.", steps: [agentStep("Stopped.", true)] });
    assert.deepEqual([...kept.keys()], ["voice:cut:chat-1"]);
    assert.deepEqual([kept.get("voice:cut:chat-1").ex, kept.get("voice:cut:chat-1").seconds], ["EX", 120]);
    assert.equal(await takeVoiceCut("chat-2"), null);
    assert.deepEqual(await takeVoiceCut("chat-1"), { request: "Check the user's Gmail for new emails", unfinished: true });
    assert.equal(await takeVoiceCut("chat-1"), null, "taken once");
    // An old mark (Redis kept it too long) and a broken one are no mark
    kept.set("voice:cut:chat-3", { v: JSON.stringify({ request: "", unfinished: false, at: Date.now() - 10 * 60 * 1000 }) });
    assert.equal(await takeVoiceCut("chat-3"), null);
    kept.set("voice:cut:chat-4", { v: "{not json" });
    assert.equal(await takeVoiceCut("chat-4"), null);
});

test("a Redis that fails changes nothing: the turn answers as before", async () => {
    broken = true;
    const error = console.error;
    console.error = () => {};
    try {
        assert.deepEqual(await noteVoiceCut("chat-5", { aborted: true, text: "x", steps: [] }), { request: "", unfinished: false });
        assert.equal(await takeVoiceCut("chat-5"), null);
    } finally {
        console.error = error;
        broken = false;
    }
});
