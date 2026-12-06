// What the model wrote before a step the user can't see stays in the answer (utils/hidden-step-text.js).
//   - the owner's case, 2026-12-06: a full card, then a silently saved note, then only the follow-up questions: the
//     saved answer is the card and the follow-ups, not the follow-ups alone
//   - text before a step the user sees is working talk, as before: only the last round is the answer
//   - a step the user sees after a hidden one makes everything before it working talk
//   - nothing written before the hidden step, or no step at all: the answer is left exactly as it is (null too)
//   - an answer that already holds the kept text is not doubled
import test from "node:test";
import assert from "node:assert/strict";
import { hiddenStepText } from "../src/utils/hidden-step-text.js";

const CARD = "## Your NNFLC result\n\n| Unit | Marks |\n|---|---|\n| I | 3 |\n| II | 4 |\n\nSA 13/30, FA 4/20.";
const FOLLOWUPS = "```followups\n{ \"title\": \"What next?\", \"questions\": [\"Write an email\"] }\n```";

test("an answer written before a silently saved note is kept, with what came after it", () => {
    const t = hiddenStepText();
    for (const piece of CARD.match(/[\s\S]{1,7}/g)) t.wrote(piece);
    t.stepStarts({ hidden: true }); // save_note
    t.wrote(FOLLOWUPS);
    assert.equal(t.answer(FOLLOWUPS), `${CARD}\n\n${FOLLOWUPS}`);
});

test("text that already ends with a line break is joined without another blank line", () => {
    const t = hiddenStepText();
    t.wrote("The card.\n\n");
    t.stepStarts({ hidden: true });
    assert.equal(t.answer("More."), "The card.\n\nMore.");
});

test("text before a step the user sees is working talk: the last round alone is the answer", () => {
    const t = hiddenStepText();
    t.wrote("Let me open the file.");
    t.stepStarts({ hidden: false }); // parse_document
    t.wrote("Here is what it says.");
    assert.equal(t.answer("Here is what it says."), "Here is what it says.");
});

test("a step the user sees after a hidden one makes the earlier text working talk too", () => {
    const t = hiddenStepText();
    t.wrote("I'll note that down first.");
    t.stepStarts({ hidden: true });
    t.wrote("Now the file.");
    t.stepStarts({ hidden: false });
    assert.equal(t.answer("Done: the file has 3 pages."), "Done: the file has 3 pages.");
});

test("two hidden steps in one round, and two rounds of hidden steps, keep every part once", () => {
    const t = hiddenStepText();
    t.wrote("Part one.");
    t.stepStarts({ hidden: true });
    t.stepStarts({ hidden: true }); // a second call of the same round: nothing new was written
    t.wrote("Part two.");
    t.stepStarts({ hidden: true });
    assert.equal(t.answer("Part three."), "Part one.\n\nPart two.\n\nPart three.");
});

test("nothing written before the hidden step, or no step at all, leaves the answer as it is", () => {
    const a = hiddenStepText();
    a.stepStarts({ hidden: true });
    a.wrote("The answer.");
    assert.equal(a.answer("The answer."), "The answer.");
    const b = hiddenStepText();
    b.wrote("The answer.");
    assert.equal(b.answer("The answer."), "The answer.");
    assert.equal(hiddenStepText().answer(null), null);
});

test("the model ended after the hidden step without another word: what it wrote before is the answer", () => {
    const t = hiddenStepText();
    t.wrote(CARD);
    t.stepStarts({ hidden: true });
    assert.equal(t.answer(null), CARD);
    assert.equal(t.answer(""), CARD);
});

test("an answer that already holds the kept text is not doubled", () => {
    const t = hiddenStepText();
    t.wrote(CARD);
    t.stepStarts({ hidden: true });
    assert.equal(t.answer(`${CARD}\n\n${FOLLOWUPS}`), `${CARD}\n\n${FOLLOWUPS}`);
});
