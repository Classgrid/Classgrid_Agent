// A message that names no project, in a chat that already belongs to one (utils/chat-own-project.js). On 2026-12-02
// the owner's chat in a Mastero project ran in the cloud copy while he worked on his computer, because the app had
// stopped sending the project with his messages. Checked here:
//   - which messages are given their chat's own project: the desktop app's, in an existing chat, with no project
//     named; never the website's, never a chat made just now, never an Incognito or Share Grid chat, never WhatsApp
//     work, never a message that names a project already
//   - the lookup: the chat's project or null, one read a minute per chat, kept apart per person and per chat, read
//     again after forget, nothing kept when the read fails, and only a real project id is ever given
import { test } from "node:test";
import assert from "node:assert/strict";
import { takesChatProject, makeChatOwnProject } from "../src/utils/chat-own-project.js";

const P = "6b0fb2101917eb88e936fbe7";
const desktop = { clientApp: "desktop", fromWebsite: false, hidden: false, grid: null, taskOrigin: undefined, projectId: undefined, sessionId: "fbd0c8f3-8666-4029-b78a-0444a13dbdb4", userId: "u1" };

test("the owner's case: a desktop message with no project, in an existing chat", () => {
  assert.equal(takesChatProject(desktop), true);
  assert.equal(takesChatProject({ ...desktop, projectId: "" }), true);
  assert.equal(takesChatProject({ ...desktop, projectId: null }), true);
  assert.equal(takesChatProject({ ...desktop, projectId: "not-an-id" }), true);
});

test("a message that names a project keeps it", () => {
  assert.equal(takesChatProject({ ...desktop, projectId: P }), false);
});

test("the website and the phone are left as they were (they work in the cloud copy)", () => {
  assert.equal(takesChatProject({ ...desktop, clientApp: "web", fromWebsite: true }), false);
  assert.equal(takesChatProject({ ...desktop, fromWebsite: true }), false);
  assert.equal(takesChatProject({ ...desktop, clientApp: undefined }), false);
});

test("a chat made just now belongs to no project yet", () => {
  assert.equal(takesChatProject({ ...desktop, sessionId: null }), false);
  assert.equal(takesChatProject({ ...desktop, sessionId: "" }), false);
});

test("an Incognito chat, a Share Grid chat and WhatsApp work are never linked this way", () => {
  assert.equal(takesChatProject({ ...desktop, hidden: true }), false);
  assert.equal(takesChatProject({ ...desktop, grid: { email: "a@example.com" } }), false);
  assert.equal(takesChatProject({ ...desktop, taskOrigin: "whatsapp" }), false);
});

test("nobody signed in, or nothing given: no", () => {
  assert.equal(takesChatProject({ ...desktop, userId: null }), false);
  assert.equal(takesChatProject(), false);
});

test("the lookup gives the chat's project, or null for a chat in none", async () => {
  const lookup = makeChatOwnProject(async (_u, s) => (s === "in-project" ? P : null));
  assert.equal(await lookup("u1", "in-project"), P);
  assert.equal(await lookup("u1", "no-project"), null);
});

test("one read a minute per chat, then read again", async () => {
  let reads = 0;
  let now = 1000;
  const lookup = makeChatOwnProject(async () => { reads++; return P; }, { keepMs: 60000, now: () => now });
  await lookup("u1", "c1");
  await lookup("u1", "c1");
  now += 59999;
  await lookup("u1", "c1");
  assert.equal(reads, 1);
  now += 2;
  await lookup("u1", "c1");
  assert.equal(reads, 2);
});

test("a chat with no project is kept too (most Studio chats sent with none)", async () => {
  let reads = 0;
  const lookup = makeChatOwnProject(async () => { reads++; return null; });
  assert.equal(await lookup("u1", "c1"), null);
  assert.equal(await lookup("u1", "c1"), null);
  assert.equal(reads, 1);
});

test("kept apart per person and per chat", async () => {
  const asked = [];
  const lookup = makeChatOwnProject(async (u, s) => { asked.push(`${u}|${s}`); return u === "u1" && s === "c1" ? P : null; });
  assert.equal(await lookup("u1", "c1"), P);
  assert.equal(await lookup("u2", "c1"), null);
  assert.equal(await lookup("u1", "c2"), null);
  assert.deepEqual(asked, ["u1|c1", "u2|c1", "u1|c2"]);
});

test("forget makes the next message read again (the chat was just moved into a project)", async () => {
  let answer = null;
  let reads = 0;
  const lookup = makeChatOwnProject(async () => { reads++; return answer; });
  assert.equal(await lookup("u1", "c1"), null);
  answer = P;
  assert.equal(await lookup("u1", "c1"), null); // still the kept answer
  lookup.forget("u1", "c1");
  assert.equal(await lookup("u1", "c1"), P);
  assert.equal(reads, 2);
});

test("a read that fails gives null and keeps nothing", async () => {
  let broken = true;
  let reads = 0;
  const lookup = makeChatOwnProject(async () => { reads++; if (broken) throw new Error("database down"); return P; });
  assert.equal(await lookup("u1", "c1"), null);
  broken = false;
  assert.equal(await lookup("u1", "c1"), P);
  assert.equal(reads, 2);
});

test("only a real project id is ever given", async () => {
  const lookup = makeChatOwnProject(async (_u, s) => (s === "odd" ? "../../etc" : s === "object" ? { toString: () => P } : undefined));
  assert.equal(await lookup("u1", "odd"), null);
  assert.equal(await lookup("u1", "object"), P);
  assert.equal(await lookup("u1", "nothing"), null);
});

test("no person or no chat: null, and nothing is read", async () => {
  let reads = 0;
  const lookup = makeChatOwnProject(async () => { reads++; return P; });
  assert.equal(await lookup(null, "c1"), null);
  assert.equal(await lookup("u1", ""), null);
  assert.equal(reads, 0);
});

test("the kept list never grows without end", async () => {
  const lookup = makeChatOwnProject(async () => null, { max: 3 });
  for (let i = 0; i < 10; i++) assert.equal(await lookup("u1", `c${i}`), null);
});
