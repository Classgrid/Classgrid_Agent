// Tools that join a chat part-way on a Claude model (utils/tool-markers.js): the front of the request never follows
// the chat's words, and a group the chat needs joins inside the conversation, so the model's prompt cache is kept.
// Checked here:
//   - a group new to the chat is placed at the message being answered, and keeps that place on every later message
//   - a place past the message being answered (the chat was cut back) moves to it
//   - a marker follows the user message of its place; once the window has moved past it, the window's first user message
//   - the rules a marker carries are the ones that start to apply with its groups, never ones the front or an
//     earlier marker already gave; a tool two groups share is switched on once
//   - the same chat on the next message gives the same markers at the same messages (what the cache needs)
// Run: node --test tests/tool-markers.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { anchorGroups, placeMarkers, markerContents } from "../src/utils/tool-markers.js";
import { promptBlock } from "../src/services/ai-tool-groups.js";

const user = (text) => ({ role: "user", content: text });
const ai = (text) => ({ role: "assistant", content: text });

test("a group new to the chat is placed at the message being answered and stays there", () => {
    const first = anchorGroups({ stored: {}, groupIds: ["files_docs"], currentAt: 4 });
    assert.deepEqual(first, { anchors: { files_docs: 4 }, changed: true });
    const later = anchorGroups({ stored: first.anchors, groupIds: ["files_docs", "image_media"], currentAt: 8 });
    assert.deepEqual(later, { anchors: { files_docs: 4, image_media: 8 }, changed: true });
    assert.equal(anchorGroups({ stored: later.anchors, groupIds: ["files_docs", "image_media"], currentAt: 10 }).changed, false);
});

test("a place past the message being answered moves to it; a place that is not a number is dropped", () => {
    const out = anchorGroups({ stored: { files_docs: 40, schedules: "x", image_media: 2 }, groupIds: ["files_docs"], currentAt: 6 });
    assert.deepEqual(out, { anchors: { files_docs: 6, image_media: 2 }, changed: true });
    // (the message's place is not known: nothing new is placed)
    assert.deepEqual(anchorGroups({ stored: { image_media: 2 }, groupIds: ["files_docs"], currentAt: null }), { anchors: { image_media: 2 }, changed: false });
});

test("a group new to the chat joins after the user message before the one being answered, when there is one", () => {
    // (a chat's first message has no earlier one)
    assert.deepEqual(anchorGroups({ stored: {}, groupIds: ["files_docs"], currentAt: 0, joinAt: undefined }).anchors, { files_docs: 0 });
    const later = anchorGroups({ stored: { files_docs: 0 }, groupIds: ["files_docs", "image_media"], currentAt: 6, joinAt: 4 });
    assert.deepEqual(later, { anchors: { files_docs: 0, image_media: 4 }, changed: true });
    // its marker then sits in front of the last answer, in the middle of the conversation
    const u4 = user("thanks"), a5 = ai("welcome"), u6 = user("now a picture");
    const places = new Map([[u4, 4], [a5, 5]]);
    assert.deepEqual(placeMarkers({ messages: [u4, a5, u6], indexOf: (m) => places.get(m), anchors: { image_media: 4 }, groupIds: ["image_media"], currentAt: 6 }), [{ after: u4, groupIds: ["image_media"] }]);
    // (a place that is not before the message being answered is not taken)
    assert.deepEqual(anchorGroups({ stored: {}, groupIds: ["schedules"], currentAt: 6, joinAt: 9 }).anchors, { schedules: 6 });
});

test("a marker follows the user message of its place", () => {
    const u0 = user("make a pdf"), a1 = ai("done"), u2 = user("now a picture"), a3 = ai("here"), u4 = user("thanks");
    const places = new Map([[u0, 0], [a1, 1], [u2, 2], [a3, 3]]);
    const placed = placeMarkers({ messages: [{ role: "system", content: "S" }, u0, a1, u2, a3, u4], indexOf: (m) => places.get(m), anchors: { files_docs: 0, image_media: 2 }, groupIds: ["image_media", "files_docs"], currentAt: 4 });
    assert.deepEqual(placed, [{ after: u0, groupIds: ["files_docs"] }, { after: u2, groupIds: ["image_media"] }]);
});

test("a group with no place yet goes with the message being answered; groups of one message keep the fixed order", () => {
    const u0 = user("hello"), a1 = ai("hi"), u2 = user("pdf and picture");
    const places = new Map([[u0, 0], [a1, 1]]);
    const placed = placeMarkers({ messages: [u0, a1, u2], indexOf: (m) => places.get(m), anchors: { image_media: 2, files_docs: 2 }, groupIds: ["image_media", "files_docs", "schedules"], currentAt: 2 });
    assert.deepEqual(placed, [{ after: u2, groupIds: ["files_docs", "image_media", "schedules"] }]);
});

test("once the window has moved past a place, its marker follows the window's first user message", () => {
    const a17 = ai("older answer"), u18 = user("go on"), a19 = ai("ok"), u20 = user("and now");
    const places = new Map([[a17, 17], [u18, 18], [a19, 19]]);
    const placed = placeMarkers({ messages: [a17, u18, a19, u20], indexOf: (m) => places.get(m), anchors: { files_docs: 0, image_media: 6, schedules: 18 }, groupIds: ["schedules", "files_docs", "image_media"], currentAt: 20 });
    assert.deepEqual(placed, [{ after: u18, groupIds: ["files_docs", "image_media", "schedules"] }]);
});

test("the next message of the same chat gives the same markers at the same messages", () => {
    const u0 = user("make a pdf"), a1 = ai("done"), u2 = user("more");
    const turn1 = placeMarkers({ messages: [u0], indexOf: () => undefined, anchors: { files_docs: 0 }, groupIds: ["files_docs"], currentAt: 0 });
    assert.deepEqual(turn1, [{ after: u0, groupIds: ["files_docs"] }]);
    const places = new Map([[u0, 0], [a1, 1]]);
    const turn2 = placeMarkers({ messages: [u0, a1, u2], indexOf: (m) => places.get(m), anchors: { files_docs: 0 }, groupIds: ["files_docs"], currentAt: 2 });
    assert.deepEqual(turn2, [{ after: u0, groupIds: ["files_docs"] }]);
});

test("no user message, or no groups: no markers", () => {
    assert.deepEqual(placeMarkers({ messages: [ai("x")], indexOf: () => 0, anchors: {}, groupIds: ["files_docs"], currentAt: 0 }), []);
    assert.deepEqual(placeMarkers({ messages: [user("x")], indexOf: () => 0, anchors: {}, groupIds: [], currentAt: 0 }), []);
});

const PROMPT = `ALWAYS.${promptBlock("files_docs", "\nPDF RULE.")}${promptBlock("files_docs|image_media", "\nFILE READING RULE.")}${promptBlock("image_media", "\nPICTURE RULE.")}${promptBlock("claude+image_media", "\nCLAUDE SEES PICTURES.")}${promptBlock("cf+image_media", "\nOTHER MODELS OCR.")}${promptBlock("code_project", "\nPROJECT RULE.")}${promptBlock("staff+database", "\nSTAFF DB RULE.")}`;
const TOOLS = { files_docs: ["generate_pdf", "parse_document"], image_media: ["generate_image", "parse_document"], code_project: ["view_project_file"], terminal: [] };

test("a marker carries the rules that start with its groups and switches each tool on once", () => {
    const u0 = user("pdf"), u2 = user("picture");
    const got = markerContents({
        placed: [{ after: u0, groupIds: ["files_docs"] }, { after: u2, groupIds: ["image_media"] }],
        headGroupIds: ["code_project"], promptText: PROMPT, ctx: { isClaude: true, isStaff: false }, toolNamesOf: (id) => TOOLS[id],
    });
    assert.deepEqual(got.get(u0).tools, ["generate_pdf", "parse_document"]);
    assert.equal(got.get(u0).head, "[Classgrid: more tools are loaded for this chat from here on: generate_pdf, parse_document.]");
    assert.equal(got.get(u0).tail, "Rules for the tools just loaded:\nPDF RULE.\n\nFILE READING RULE.");
    // (the file reading rule came with the first marker, parse_document is already on; the other models' rule never comes)
    assert.deepEqual(got.get(u2).tools, ["generate_image"]);
    assert.equal(got.get(u2).head, "[Classgrid: more tools are loaded for this chat from here on: generate_image.]");
    assert.equal(got.get(u2).tail, "Rules for the tools just loaded:\nPICTURE RULE.\n\nCLAUDE SEES PICTURES.");
});

test("a group in the front gives no marker rules again; a group with rules but no tools of its own still gives them", () => {
    const u0 = user("x");
    const none = markerContents({ placed: [{ after: u0, groupIds: ["terminal"] }], headGroupIds: [], promptText: PROMPT, ctx: { isClaude: true, isStaff: false }, toolNamesOf: (id) => TOOLS[id] });
    assert.equal(none.size, 0);
    const rulesOnly = markerContents({ placed: [{ after: u0, groupIds: ["files_docs"] }], headGroupIds: [], promptText: PROMPT, ctx: { isClaude: true, isStaff: false }, toolNamesOf: () => [] });
    assert.deepEqual(rulesOnly.get(u0), { head: "[Classgrid: more rules for your tools apply from here on.]\n\nPDF RULE.\n\nFILE READING RULE.", tail: "", tools: [] });
    const staff = markerContents({ placed: [{ after: u0, groupIds: ["database"] }], headGroupIds: [], promptText: PROMPT, ctx: { isClaude: true, isStaff: false }, toolNamesOf: () => ["unified_db_query"] });
    assert.deepEqual(staff.get(u0), { head: "[Classgrid: more tools are loaded for this chat from here on: unified_db_query.]", tail: "[These tools are ready to use.]", tools: ["unified_db_query"] });
});
