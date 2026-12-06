// parse_document and a PDF with no text inside: the pages go to the model as pictures (services/scanned-pdf.service.js).
//   - the document reader names the reason (NO_TEXT_PDF) for a PDF whose pages hold no text, and only for that
//   - a model that sees gets { text, images } (the shape view_image returns), drawn from the real PDF
//   - Claude gets up to 20 pages in one step, every other model 4: the numbers the chat loops let through
//   - a longer PDF says how to get the next pages, and start_page shows them
//   - a model that can't see gets each page's link to read with view_image, and no pictures
//   - no page drawn, or (for a model that can't see) nothing stored: null, so the caller answers as before
import test from "node:test";
import assert from "node:assert/strict";
import { extractDocumentText, DocumentReadError, NO_TEXT_PDF } from "../src/services/document-text.service.js";
import { scannedPdfPages, scannedPdfNote, pagesPerStep, firstPageAsked, PAGES_PER_STEP_CLAUDE, PAGES_PER_STEP_OTHERS } from "../src/services/scanned-pdf.service.js";
import { MAX_IMAGES_PER_TOOL_RESULT, MAX_CF_IMAGES_PER_TOOL_RESULT } from "../src/services/llm-stream-anthropic.js";

// A PDF whose pages are drawings only (what a scan or "Print to PDF" of photos is to the reader: no text inside).
// Written out by hand, uncompressed and with a plain cross-reference table, so it is the same bytes on every run.
function picturePdf(pages) {
    const objects = ["<< /Type /Catalog /Pages 2 0 R >>", ""];
    const kids = [];
    for (let n = 0; n < pages; n++) {
        const pageId = objects.length + 1;
        kids.push(`${pageId} 0 R`);
        const drawing = `0.1 0.4 0.8 rg ${40 + n * 10} 60 200 120 re f`;
        objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Resources << >> /Contents ${pageId + 1} 0 R >>`);
        objects.push(`<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`);
    }
    objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages} >>`;
    // (comment lines up to a few KB: the text reader, an older one, can't open a PDF of some hundred bytes, and no
    // real scan is that small)
    let out = `%PDF-1.4\n${`% ${"x".repeat(70)}\n`.repeat(40)}`;
    const offsets = [];
    objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
    const xrefAt = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
    return Buffer.from(out, "latin1");
}
const fakeUpload = async (buf, name) => `https://cdn.classgrid.in/assets/${name}`;
const isJpeg = (b64) => { const b = Buffer.from(b64, "base64"); return b[0] === 0xff && b[1] === 0xd8; };

test("the document reader names the reason for a PDF with no text inside", async () => {
    const buf = picturePdf(2);
    await assert.rejects(() => extractDocumentText(buf, { fileName: "marks.pdf" }), (e) => e instanceof DocumentReadError && e.code === NO_TEXT_PDF);
    // (another reason keeps no code: only a text-less PDF is shown as pictures)
    await assert.rejects(() => extractDocumentText(Buffer.alloc(0), { fileName: "x.pdf" }), (e) => e instanceof DocumentReadError && e.code === "");
});

test("the pages per step are the numbers the chat loops let through", () => {
    assert.equal(PAGES_PER_STEP_CLAUDE, MAX_IMAGES_PER_TOOL_RESULT);
    assert.equal(PAGES_PER_STEP_OTHERS, MAX_CF_IMAGES_PER_TOOL_RESULT);
    assert.equal(pagesPerStep({ sees: true, claude: true }), 20);
    assert.equal(pagesPerStep({ sees: true, claude: false }), 4);
    assert.equal(pagesPerStep({ sees: false, claude: true }), 4);
});

test("a model that sees gets the real pages as pictures, in the shape view_image returns", async () => {
    const buf = picturePdf(3);
    const out = await scannedPdfPages(buf, { name: "NNFLC_Marks_-FA-SA-.pdf", sees: true, claude: true, upload: fakeUpload });
    assert.equal(out.images.length, 3);
    assert.ok(out.images.every((i) => isJpeg(i.data)), "each page is a JPEG picture");
    assert.match(out.text, /^NNFLC_Marks_-FA-SA-\.pdf is a scanned PDF: its pages are pictures, with no text inside \(3 pages\)\. Its 3 pages are attached below as pictures; read them yourself\./);
    assert.match(out.text, /Don't use the Sandbox or the terminal to read this PDF\./);
    assert.match(out.text, /page 1: https:\/\/cdn\.classgrid\.in\/assets\/pdf-page-1\.jpg, page 2: .*pdf-page-2\.jpg, page 3: .*pdf-page-3\.jpg$/);
    assert.doesNotMatch(out.text, /start_page/);
    assert.doesNotMatch(out.text, /FAILED|pdftoppm/);
});

test("a longer PDF comes a few pages at a time, and start_page shows the next ones", async () => {
    const buf = picturePdf(6);
    const first = await scannedPdfPages(buf, { name: "scan.pdf", sees: true, claude: false, upload: fakeUpload });
    assert.equal(first.images.length, 4);
    assert.match(first.text, /Pages 1-4 of 6 are attached below as pictures; read them yourself\. For the next pages, call parse_document again with the same url and start_page: 5\./);
    const rest = await scannedPdfPages(buf, { name: "scan.pdf", sees: true, claude: false, startPage: 5, upload: fakeUpload });
    assert.equal(rest.images.length, 2);
    assert.match(rest.text, /Pages 5-6 of 6 are attached below/);
    assert.match(rest.text, /page 5: .*pdf-page-5\.jpg, page 6: .*pdf-page-6\.jpg$/);
    assert.doesNotMatch(rest.text, /start_page/);
    // (Claude takes all six in one step)
    const all = await scannedPdfPages(buf, { name: "scan.pdf", sees: true, claude: true, upload: fakeUpload });
    assert.equal(all.images.length, 6);
});

test("a model that can't see gets each page's link to read with view_image, and no pictures", async () => {
    const buf = picturePdf(1);
    const out = await scannedPdfPages(buf, { name: "scan.pdf", sees: false, upload: fakeUpload });
    assert.equal(typeof out, "string");
    assert.match(out, /scan\.pdf is a scanned PDF: its pages are pictures, with no text inside \(1 page\)\. You can't see pictures, so read the page with view_image, its link as url/);
    assert.match(out, /page 1: https:\/\/cdn\.classgrid\.in\/assets\/pdf-page-1\.jpg\./);
});

test("no page drawn, or nothing stored for a model that can't see, gives null; a model that sees still gets its pictures", async () => {
    const buf = picturePdf(1);
    const noPages = async () => ({ images: [], pages: 3, first: 1 });
    assert.equal(await scannedPdfPages(buf, { sees: true, render: noPages, upload: fakeUpload }), null);
    const noStore = async () => { throw new Error("storage is down"); };
    assert.equal(await scannedPdfPages(buf, { sees: false, upload: noStore }), null);
    const seen = await scannedPdfPages(buf, { name: "scan.pdf", sees: true, upload: noStore });
    assert.equal(seen.images.length, 1);
    assert.match(seen.text, /Its page is attached below as a picture; read it yourself\. Don't use the Sandbox or the terminal to read this PDF\.$/);
});

test("the first page asked for is a whole number from 1, and the note names one page of many plainly", () => {
    assert.equal(firstPageAsked(undefined), 1);
    assert.equal(firstPageAsked("5"), 5);
    assert.equal(firstPageAsked(0), 1);
    assert.equal(firstPageAsked(-3), 1);
    assert.equal(firstPageAsked("abc"), 1);
    assert.equal(firstPageAsked(2.9), 2);
    assert.match(scannedPdfNote({ name: "a.pdf", pages: 9, first: 9, shown: 1, sees: true }), /Page 9 of 9 is attached below as a picture; read it yourself\./);
});
