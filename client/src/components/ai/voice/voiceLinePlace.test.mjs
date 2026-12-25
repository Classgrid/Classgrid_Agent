// Where the spoken lines of voice mode are drawn among the chat's messages (voiceLinePlace.ts).
// Checked:
//   - a line is drawn after the message it was said after, while that message's id is in the chat
//   - a chat loaded again (every message has a new id): the lines stay where they were said, and a message sent
//     after the talk and its answer are drawn BELOW the talk, the answer last (before: the whole talk was put at the
//     very end, so the new message and "Thinking" were not seen)
//   - a message whose id changed in place (the saved id took the place of the window's own) keeps its lines
//   - a line said before any message stays at the top
//   - a line is never drawn above a line said before it
//   - a chat that came back shorter than it was: the lines go to its end, and later messages still go below them
//   - a line with no count (kept from before this change) and an unknown id goes to the end, as it did
//   - no lines: the very same list
//   - what is said while the answer is being written goes above that answer
// Run: node --test client/src/components/ai/voice/voiceLinePlace.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { placeVoiceLines, voicePlaceNow } from "./voiceLinePlace.ts";

const msg = (id, role = "user") => ({ id, role });
const line = (id, after, count) => ({ id, after, count });
const asMessage = (l) => ({ id: l.id, role: "voice" });
const ids = (list) => list.map((m) => m.id);

test("a line is drawn after the message it was said after", () => {
  const messages = [msg("m1"), msg("m2", "assistant"), msg("m3"), msg("m4", "assistant")];
  const lines = [line("v1", "m2", 2), line("v2", "m2", 2), line("v3", "m4", 4)];
  assert.deepEqual(ids(placeVoiceLines(messages, lines, asMessage)), ["m1", "m2", "v1", "v2", "m3", "m4", "v3"]);
});

test("a chat loaded again: a message sent after the talk and its answer are drawn below the talk", () => {
  // the talk was after two messages; the chat came back from the server with other ids, then "hi" and its answer
  const lines = [line("v1", "m1", 2), line("v2", "m1", 2), line("v3", "m1", 2)];
  const loaded = [msg("s1"), msg("s2", "assistant"), msg("hi"), msg("answer", "assistant")];
  const shown = ids(placeVoiceLines(loaded, lines, asMessage));
  assert.deepEqual(shown, ["s1", "s2", "v1", "v2", "v3", "hi", "answer"]);
  assert.equal(shown[shown.length - 1], "answer", "the answer being written is the last one on the screen");
});

test("a message whose id changed in place keeps its lines", () => {
  const lines = [line("v1", "local-2", 2)];
  const messages = [msg("m1"), msg("saved-2", "assistant"), msg("m3")];
  assert.deepEqual(ids(placeVoiceLines(messages, lines, asMessage)), ["m1", "saved-2", "v1", "m3"]);
});

test("a line said before any message stays at the top", () => {
  const lines = [line("v1", null, 0), line("v2", null, 0)];
  const messages = [msg("m1"), msg("m2", "assistant")];
  assert.deepEqual(ids(placeVoiceLines(messages, lines, asMessage)), ["v1", "v2", "m1", "m2"]);
  assert.deepEqual(ids(placeVoiceLines([], lines, asMessage)), ["v1", "v2"]);
});

test("a line is never drawn above a line said before it", () => {
  // v1 was said after three messages, v2 later; v2's message is unknown and its count is too small
  const lines = [line("v1", "m3", 3), line("v2", "gone", 1)];
  const messages = [msg("m1"), msg("m2"), msg("m3"), msg("m4")];
  assert.deepEqual(ids(placeVoiceLines(messages, lines, asMessage)), ["m1", "m2", "m3", "v1", "v2", "m4"]);
});

test("a chat that came back shorter: the lines go to its end, later messages go below them", () => {
  const lines = [line("v1", "m5", 5)];
  const shorter = [msg("s1"), msg("s2"), msg("s3")];
  assert.deepEqual(ids(placeVoiceLines(shorter, lines, asMessage)), ["s1", "s2", "s3", "v1"]);
  const later = [...shorter, msg("s4"), msg("s5"), msg("new"), msg("answer", "assistant")];
  assert.deepEqual(ids(placeVoiceLines(later, lines, asMessage)), ["s1", "s2", "s3", "s4", "s5", "v1", "new", "answer"]);
});

test("a line with no count and an unknown id goes to the end", () => {
  const lines = [line("v1", "gone", undefined)];
  assert.deepEqual(ids(placeVoiceLines([msg("m1"), msg("m2")], lines, asMessage)), ["m1", "m2", "v1"]);
});

test("no lines: the very same list", () => {
  const messages = [msg("m1")];
  assert.equal(placeVoiceLines(messages, [], asMessage), messages);
});

test("every message and every line is drawn once", () => {
  const messages = Array.from({ length: 12 }, (_, i) => msg(`m${i}`));
  const lines = [line("a", null, 0), line("b", "m3", 4), line("c", "nope", 7), line("d", "m2", 3), line("e", "nope", 40), line("f", "m11", 12)];
  const shown = ids(placeVoiceLines(messages, lines, asMessage));
  assert.equal(shown.length, messages.length + lines.length);
  assert.equal(new Set(shown).size, shown.length);
  assert.deepEqual(shown.filter((id) => id.startsWith("m")), ids(messages), "the messages keep their order");
  assert.deepEqual(shown.filter((id) => !id.startsWith("m")), ["a", "b", "c", "d", "e", "f"], "the lines keep their order");
});

test("what is said now: after the last message, or above the answer being written", () => {
  assert.deepEqual(voicePlaceNow([], false), { lastId: null, lastCount: 0 });
  const done = [msg("m1"), msg("m2", "assistant")];
  assert.deepEqual(voicePlaceNow(done, false), { lastId: "m2", lastCount: 2 });
  // the answer is being written: the line goes above it
  assert.deepEqual(voicePlaceNow(done, true), { lastId: "m1", lastCount: 1 });
  // working, but the answer's message is not in the list yet
  assert.deepEqual(voicePlaceNow([msg("m1")], true), { lastId: "m1", lastCount: 1 });
  // the answer being written is the chat's only message
  assert.deepEqual(voicePlaceNow([msg("a1", "assistant")], true), { lastId: null, lastCount: 0 });
});

test("a line said while the answer is written stays above it, also after the answer's id changes", () => {
  const writing = [msg("m1"), msg("typing", "assistant")];
  const place = voicePlaceNow(writing, true);
  const lines = [line("v1", place.lastId, place.lastCount)];
  assert.deepEqual(ids(placeVoiceLines(writing, lines, asMessage)), ["m1", "v1", "typing"]);
  // loaded again with saved ids
  assert.deepEqual(ids(placeVoiceLines([msg("s1"), msg("s2", "assistant")], lines, asMessage)), ["s1", "v1", "s2"]);
});
