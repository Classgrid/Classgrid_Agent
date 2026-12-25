// Find in the open file (studioFileFind.ts): the pattern and where it is found in a file's lines.
// Checked:
//   - plain words: every place, in order; capitals do not matter unless "match case" is on
//   - signs of a regular expression in plain words are looked for as they are written ("a.b", "(x)")
//   - whole word: "cat" is not found in "concat" or "cats", also not next to letters of another script or a digit
//   - regular expression: found as written; one that is not valid finds nothing and never throws; the older way
//     ("\-") still works; a pattern that matches nothing ("a*") never loops for ever
//   - a line that ends in "\r" (a Windows file) is searched without it
//   - no more than the most are kept, and it says there were more
//   - the first place at or after a line; what the bar says
// Run: node --test client/src/features/superadmin/components/studioFileFind.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { findPattern, findInLine, findInLines, firstMatchFrom, findLabel } from "./studioFileFind.ts";

const opts = (query, more = {}) => ({ query, matchCase: false, wholeWord: false, regex: false, ...more });

test("plain words: every place in order, capitals do not matter", () => {
  const re = findPattern(opts("the"));
  assert.deepEqual(findInLine("The cat and the other THE", re), [[0, 3], [12, 3], [17, 3], [22, 3]]);
});

test("match case", () => {
  const re = findPattern(opts("The", { matchCase: true }));
  assert.deepEqual(findInLine("The cat and the other THE", re), [[0, 3]]);
});

test("nothing to look for", () => {
  assert.equal(findPattern(opts("")), null);
});

test("signs of a regular expression in plain words are looked for as written", () => {
  assert.deepEqual(findInLine("a.b axb a.b", findPattern(opts("a.b"))), [[0, 3], [8, 3]]);
  assert.deepEqual(findInLine("call(x) (x)", findPattern(opts("(x)"))), [[4, 3], [8, 3]]);
  assert.deepEqual(findInLine("C:\\Users\\a [1] $5 a+b?", findPattern(opts("\\a [1] $5 a+b?"))), [[8, 14]]);
});

test("whole word", () => {
  const re = findPattern(opts("cat", { wholeWord: true }));
  assert.deepEqual(findInLine("cat concat cats cat_1 (cat) cat.", re), [[0, 3], [23, 3], [28, 3]]);
  // (letters of another script and digits are part of a word too)
  assert.deepEqual(findInLine("catа 9cat cat", re), [[10, 3]]);
});

test("regular expression", () => {
  const re = findPattern(opts("v\\d+\\.\\d+", { regex: true }));
  assert.deepEqual(findInLine("from v1.0 to v12.34", re), [[5, 4], [13, 6]]);
});

test("a regular expression that is not valid finds nothing and does not throw", () => {
  assert.equal(findPattern(opts("(", { regex: true })), null);
  assert.equal(findPattern(opts("[a-", { regex: true })), null);
});

test("a regular expression written the older way still works", () => {
  const re = findPattern(opts("a\\-b", { regex: true }));
  assert.ok(re);
  assert.deepEqual(findInLine("a-b", re), [[0, 3]]);
});

test("a pattern that can match nothing never loops for ever", () => {
  const re = findPattern(opts("a*", { regex: true }));
  assert.deepEqual(findInLine("baab", re), [[1, 2]]);
  assert.deepEqual(findInLine("", re), []);
  assert.deepEqual(findInLine("bbb", findPattern(opts("^", { regex: true }))), []);
});

test("the pattern's own place is not moved by a search", () => {
  const re = findPattern(opts("a"));
  findInLine("aaa", re);
  assert.equal(re.lastIndex, 0);
  assert.deepEqual(findInLine("aaa", re), [[0, 1], [1, 1], [2, 1]]);
});

test("a file's lines: line and column from 0, a Windows line end is not part of the line", () => {
  const lines = ["const a = 1;\r", "", "let b = a + a;\r", "end"];
  assert.deepEqual(findInLines(lines, findPattern(opts("a"))).matches, [
    { line: 0, col: 6, len: 1 },
    { line: 2, col: 8, len: 1 },
    { line: 2, col: 12, len: 1 },
  ]);
  // ("$" is the end of the words, not the "\r")
  assert.deepEqual(findInLines(lines, findPattern(opts(";$", { regex: true }))).matches, [{ line: 0, col: 11, len: 1 }, { line: 2, col: 13, len: 1 }]);
});

test("no more than the most are kept", () => {
  const lines = Array.from({ length: 50 }, () => "x x x");
  const got = findInLines(lines, findPattern(opts("x")), 100);
  assert.equal(got.matches.length, 100);
  assert.equal(got.more, true);
  const all = findInLines(lines, findPattern(opts("x")), 150);
  assert.equal(all.matches.length, 150);
  assert.equal(all.more, false);
});

test("the first place at or after a line", () => {
  const matches = [{ line: 1 }, { line: 1 }, { line: 4 }, { line: 9 }].map((m) => ({ ...m, col: 0, len: 1 }));
  assert.equal(firstMatchFrom(matches, 0), 0);
  assert.equal(firstMatchFrom(matches, 1), 0);
  assert.equal(firstMatchFrom(matches, 2), 2);
  assert.equal(firstMatchFrom(matches, 9), 3);
  assert.equal(firstMatchFrom(matches, 10), 4);
  assert.equal(firstMatchFrom([], 3), 0);
});

test("what the bar says", () => {
  assert.equal(findLabel(0, 0, false), "No Results");
  assert.equal(findLabel(12, 2, false), "3 of 12");
  assert.equal(findLabel(10000, 0, true), "1 of 10000+");
  // (a place past the end, for a moment while the count changes)
  assert.equal(findLabel(3, 7, false), "3 of 3");
});
