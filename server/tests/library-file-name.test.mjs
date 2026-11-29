// Renaming a Library file (utils/library-file-name.js, used by PATCH /api/ai/library/:id with { name }).
// Checked here:
//   - the file keeps its own ending, typed or not, and it is never doubled
//   - letters a file name cannot have are taken out, spaces tidied
//   - nothing usable typed: no rename
//   - a very long name is cut, the ending kept
// Run: node --test tests/library-file-name.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { renamedFileName } from "../src/utils/library-file-name.js";

test("the file keeps its own ending", () => {
    assert.equal(renamedFileName("Holiday", "IMG_2041.png"), "Holiday.png");
    assert.equal(renamedFileName("Holiday.png", "IMG_2041.png"), "Holiday.png");
    assert.equal(renamedFileName("Holiday.PNG", "IMG_2041.png"), "Holiday.png");
    assert.equal(renamedFileName("report.final", "notes.pdf"), "report.final.pdf");
    assert.equal(renamedFileName("Poster", "poster"), "Poster"); // (a file with no ending gets none)
});

test("letters a file name cannot have are taken out", () => {
    assert.equal(renamedFileName('  my / new: "name"?  ', "a.jpg"), "my new name.jpg");
    assert.equal(renamedFileName("a\\b\\c", "x.png"), "a b c.png");
    assert.equal(renamedFileName("..hidden", "a.jpg"), "hidden.jpg");
    assert.equal(renamedFileName("trailing dots...", "a.jpg"), "trailing dots.jpg");
});

test("nothing usable typed: no rename", () => {
    for (const v of ["", "   ", "///", ".png", "...", null, undefined, 42]) assert.equal(renamedFileName(v, "a.png"), null, String(v));
});

test("a very long name is cut and keeps its ending", () => {
    const out = renamedFileName("x".repeat(500), "a.webp");
    assert.equal(out.length, 200);
    assert.ok(out.endsWith(".webp"));
});
