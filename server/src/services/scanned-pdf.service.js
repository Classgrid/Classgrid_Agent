// A PDF with no text inside (a scan, photos of paper, pictures printed to PDF): parse_document can't copy text out of
// it, so it hands the model the pages as pictures in the same step, as read_local_file does for such a PDF on the
// user's computer (local-runner.service.js).
//
// Until 2026-12-06 the step failed and told the model to make the pictures itself in the Sandbox, so a red step stood
// in the chat and the model needed three more steps. Owner, on a 3-page marks sheet: "why did it not take images of
// the PDF and see them, it keeps on showing failed".

// (how many pictures one step's result may carry: llm-stream-anthropic.js MAX_IMAGES_PER_TOOL_RESULT for Claude,
// MAX_CF_IMAGES_PER_TOOL_RESULT for every other model that sees. A model that can't see reads each page through
// view_image, so it gets the same few at a time.)
export const PAGES_PER_STEP_CLAUDE = 20;
export const PAGES_PER_STEP_OTHERS = 4;

export const pagesPerStep = ({ sees = false, claude = false } = {}) => (sees && claude ? PAGES_PER_STEP_CLAUDE : PAGES_PER_STEP_OTHERS);

export function firstPageAsked(value) {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** What the model is told with the pages. `links`: each shown page's picture on Classgrid's storage, in page order. */
export function scannedPdfNote({ name = "The PDF", pages, first, shown, sees, links = [] }) {
    const last = first + shown - 1;
    const count = `${pages} page${pages === 1 ? "" : "s"}`;
    const which = shown === pages ? (pages === 1 ? "Its page" : `Its ${pages} pages`) : shown === 1 ? `Page ${first} of ${pages}` : `Pages ${first}-${last} of ${pages}`;
    const linkList = links.map((l, n) => `page ${first + n}: ${l}`).join(", ");
    const more = last < pages ? ` For the next pages, call parse_document again with the same url and start_page: ${last + 1}.` : "";
    const noSandbox = " Don't use the Sandbox or the terminal to read this PDF.";
    const head = `${name} is a scanned PDF: its pages are pictures, with no text inside (${count}).`;
    if (!sees) {
        return `${head} You can't see pictures, so read ${shown === 1 ? "the page" : "each page"} with view_image, its link as url (ask it to write out all the text and every row of every table on the page): ${linkList}.${more}${noSandbox}`;
    }
    const asLinks = linkList ? ` The same pictures as links (to show a page to the user, or to look at one again later with view_image): ${linkList}` : "";
    return `${head} ${which} ${shown === 1 ? "is" : "are"} attached below as ${shown === 1 ? "a picture; read it" : "pictures; read them"} yourself.${more}${noSandbox}${asLinks}`;
}

/**
 * The pages of a text-less PDF for the model: { text, images } for one that sees (the result shape of view_image),
 * a text with each page's link for one that can't. null when no page could be drawn (or, for a model that can't
 * see, none could be stored): the caller then answers as it did before.
 * `render` and `upload` are given by tests; by default the pages are drawn by pdfPageImages and stored on R2.
 */
export async function scannedPdfPages(buffer, { name, startPage, sees = false, claude = false, render, upload } = {}) {
    const draw = render || (await import("./llm-stream-anthropic.js")).pdfPageImages;
    const { images, pages, first } = await draw(buffer, pagesPerStep({ sees, claude }), firstPageAsked(startPage));
    if (!images.length) return null;
    let links = [];
    try {
        const put = upload || (await import("../config/r2Client.js")).uploadBufferToR2;
        links = await Promise.all(images.map((jpg, n) => put(jpg, `pdf-page-${first + n}.jpg`, "image/jpeg")));
    } catch (e) {
        console.warn(`[parse_document] could not store the scanned PDF's pages: ${e.message}`);
        links = [];
    }
    if (!sees && !links.length) return null;
    const text = scannedPdfNote({ name, pages, first, shown: images.length, sees, links });
    return sees ? { text, images: images.map((jpg) => ({ data: jpg.toString("base64") })) } : text;
}
