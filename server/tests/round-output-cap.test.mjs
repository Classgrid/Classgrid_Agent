// Two numbers that are not tied together (owner, 2026-12-07: "it is 2500 for all models and 1200 for publish; the
// desktop limit has nothing to do with publish at all"):
//   1. how much one round of an answer may write, in every app and for every model (services/answer-meter.js
//      ROUND_OUTPUT_CAP): 32,000 tokens, about 2,500 lines; a file written on the computer is written in such rounds
//   2. how a long page is published (services/page-parts.service.js): parts of about 1,200 lines, at most 20, and a
//      page of 8 MB at the most
// What a round gets, as the request works it out: the cap when there is no limit or plenty left, what is left when
// that is less, and the first round's room when almost nothing is left.
import test from "node:test";
import assert from "node:assert/strict";
import { ROUND_OUTPUT_CAP, FIRST_ROUND_OUTPUT } from "../src/services/answer-meter.js";
import { SEND_IN_PARTS, MAX_PARTS, MAX_DRAFT_CHARS } from "../src/services/page-parts.service.js";
import { PAGE_HTML_MAX_BYTES, checkHtml } from "../src/services/share-page.helpers.js";
import { SHARE_PAGE_TOOLS } from "../src/services/share-page.service.js";

// (the line the request uses for it, ai-chat.controller.js)
const roundRoom = (left) => (left === undefined ? ROUND_OUTPUT_CAP : Math.max(FIRST_ROUND_OUTPUT, Math.min(ROUND_OUTPUT_CAP, left)));
const TOKENS_A_LINE = 12.8; // (32,000 tokens are about 2,500 lines of code or HTML)

test("one round may write 32,000 tokens, about 2,500 lines, for every model", () => {
    assert.equal(ROUND_OUTPUT_CAP, 32000);
    assert.equal(FIRST_ROUND_OUTPUT, 8192);
    assert.equal(Math.round(ROUND_OUTPUT_CAP / TOKENS_A_LINE), 2500);
    assert.ok(ROUND_OUTPUT_CAP > FIRST_ROUND_OUTPUT * 3);
});

test("what a round gets: the cap, what is left when that is less, and never under the first round's room", () => {
    assert.equal(roundRoom(undefined), 32000, "no limit on the person");
    assert.equal(roundRoom(5_000_000), 32000, "plenty left");
    assert.equal(roundRoom(20_000), 20_000, "less than the cap left: what is left");
    assert.equal(roundRoom(3_000), 8192, "almost nothing left: the first round is still a normal round");
    assert.equal(roundRoom(0), 8192);
});

test("a published page has its own numbers: parts of about 1,200 lines, at most 20, and 8 MB at the most", () => {
    assert.match(SEND_IN_PARTS, /the first part \(up to about 1,200 lines, ending at the end of a line\)/);
    assert.equal(MAX_PARTS, 20);
    assert.equal(PAGE_HTML_MAX_BYTES, 8 * 1024 * 1024);
    assert.equal(MAX_DRAFT_CHARS, PAGE_HTML_MAX_BYTES, "the parts together may be as big as a page, not bigger");
    // (what the AI is told about publish_page says the same numbers)
    const tool = SHARE_PAGE_TOOLS.find((t) => t.function.name === "publish_page").function;
    assert.match(tool.description, /A LONG PAGE \(more than about 1,200 lines\) does not fit in one call, so send it in parts/);
    assert.match(tool.parameters.properties.html.description, /Max 8 MB\. For a long page: one part of it, up to about 1,200 lines \(at most 20 parts\)/);
    for (const old of ["4,000", "2,500", "15 MB"]) assert.equal(JSON.stringify(tool).includes(old), false, old);
    // (a page of 8 MB is taken, one byte more is refused in words)
    assert.equal(checkHtml("x".repeat(8 * 1024 * 1024)).ok, true);
    assert.deepEqual(checkHtml("x".repeat(8 * 1024 * 1024 + 1)), { ok: false, error: "The page is too big (8.0 MB). The limit is 8 MB." });
});

test("the two are not tied: a part of a page is well inside one step, so a part is never cut off on the way", () => {
    const partTokens = 1200 * TOKENS_A_LINE;
    assert.ok(partTokens < ROUND_OUTPUT_CAP / 2, `a 1,200-line part is about ${Math.round(partTokens)} tokens of the ${ROUND_OUTPUT_CAP} one step may write`);
    // (the step's number is not written anywhere in what the AI is told about pages, and the page's not in the step's)
    assert.equal(SEND_IN_PARTS.includes("2,500"), false);
    assert.equal(/1,?200/.test(String(ROUND_OUTPUT_CAP)), false);
});
