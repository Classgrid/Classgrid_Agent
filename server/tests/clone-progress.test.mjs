// How far a git clone has come, read from git's own progress lines (utils/clone-progress.js). The phone app shows
// this number while a project's code is downloaded to the cloud computer (owner, 2026-12-02). Checked here:
//   - each kind of line has its own part of the whole, in git's order, so the number only goes up
//   - a line cut in two between pieces of output is still read
//   - text with no progress line changes nothing; 100 is never given (the route says "ready" itself)
import { test } from "node:test";
import assert from "node:assert/strict";
import { cloneProgressPercent, makeCloneProgress } from "../src/utils/clone-progress.js";

test("no progress line: nothing", () => {
  assert.equal(cloneProgressPercent(""), 0);
  assert.equal(cloneProgressPercent("Cloning into '/home/ubuntu/ide_users/a/projects/b'...\n"), 0);
  assert.equal(cloneProgressPercent(null), 0);
});

test("each kind of line has its own part", () => {
  assert.equal(cloneProgressPercent("remote: Counting objects:   0% (0/20)"), 2);
  assert.equal(cloneProgressPercent("remote: Counting objects: 100% (20/20), done."), 5);
  assert.equal(cloneProgressPercent("remote: Compressing objects: 100% (18/18), done."), 10);
  assert.equal(cloneProgressPercent("Receiving objects:   0% (0/1000)"), 10);
  assert.equal(cloneProgressPercent("Receiving objects:  50% (500/1000), 1.20 MiB | 2.00 MiB/s"), 45);
  assert.equal(cloneProgressPercent("Receiving objects: 100% (1000/1000), 2.40 MiB | 2.00 MiB/s, done."), 80);
  assert.equal(cloneProgressPercent("Resolving deltas:  50% (5/10)"), 86);
  assert.equal(cloneProgressPercent("Resolving deltas: 100% (10/10), done."), 92);
  assert.equal(cloneProgressPercent("Updating files: 100% (4000/4000), done."), 99);
});

test("many lines rewritten with \r: the furthest one counts", () => {
  const out = "Receiving objects:   1% (10/1000)\rReceiving objects:  20% (200/1000)\rReceiving objects:  37% (370/1000), 900 KiB | 1.7 MiB/s\r";
  assert.equal(cloneProgressPercent(out), 36);
});

test("never 100, never over a part's end, odd numbers kept in range", () => {
  assert.equal(cloneProgressPercent("Updating files: 100% (1/1), done."), 99);
  assert.equal(cloneProgressPercent("Receiving objects: 250% (1/1)"), 80);
});

test("following a clone piece by piece: the number only goes up", () => {
  const p = makeCloneProgress(1);
  assert.equal(p.percent, 1);
  assert.equal(p.add("Cloning into 'x'...\n"), 1);
  assert.equal(p.add("remote: Counting objects: 100% (20/20), done.\n"), 5);
  assert.equal(p.add("Receiving objects:  50% (500/1000)\r"), 45);
  // (an older line arriving again does not take the number back)
  assert.equal(p.add("remote: Counting objects:  10% (2/20)\r"), 45);
  assert.equal(p.add("Resolving deltas: 100% (10/10), done.\n"), 92);
  assert.equal(p.percent, 92);
});

test("a line cut in two between pieces is still read", () => {
  const p = makeCloneProgress(1);
  assert.equal(p.add("Receiving obj"), 1);
  assert.equal(p.add("ects:  90% (900/1000)\r"), 73);
  const q = makeCloneProgress(1);
  q.add("Resolving deltas:  ");
  assert.equal(q.add("100% (10/10)"), 92);
});

test("pieces that are not text do not break it", () => {
  const p = makeCloneProgress(1);
  assert.equal(p.add(undefined), 1);
  assert.equal(p.add(Buffer.from("Receiving objects: 100% (1/1)")), 80);
});
