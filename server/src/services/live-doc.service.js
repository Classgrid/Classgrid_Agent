// Live docs: saving, comments and Word/PDF export, shared by the /api/docs routes and the AI tools.
import crypto from "crypto";
import mongoose from "mongoose";
import LiveDoc from "../models/LiveDoc.js";
import {
    MAX_COMMENT, MAX_QUOTE, cleanMarkdown, cleanTitle, tooBig, pushVersion, fileBase,
} from "./live-doc.helpers.js";
import { putText, getText, dropText } from "./text-store.service.js";

export const isDocId = (id) => mongoose.Types.ObjectId.isValid(String(id || "")) && /^[0-9a-f]{24}$/i.test(String(id));
export const findDoc = (id) => (isDocId(id) ? LiveDoc.findById(id) : Promise.resolve(null));
export const userName = (user) => String(user?.name || user?.email || "Someone").slice(0, 100);
const newId = () => crypto.randomBytes(6).toString("hex");

// ── The doc's text is kept in file storage (services/text-store.service.js; owner, 2026-12-07) ──
// The doc's record keeps the key of its text (textKey) and each version the key of its own (versions[].key). The
// text as it is now and its newest version are the same object in storage. A doc saved before that day that was not
// moved to storage yet still has its text in `markdown`, and its old versions theirs.

// (storage did not give the text: the person is told in words, the reason is logged)
async function fromStorage(key, what) {
    try {
        return await getText(key);
    } catch (e) {
        console.error(`[live-docs] ${what} ${key} could not be read:`, e?.message || e);
        throw new Error("The doc's text could not be loaded just now. Please try again.");
    }
}
/** The doc's text as it is now. (read once for a doc in hand, however often it is asked for) */
export async function docText(doc) {
    if (!doc?.textKey) return String(doc?.markdown || "");
    const had = doc.$locals?.docText;
    if (had && had.key === doc.textKey) return had.text;
    const text = await fromStorage(doc.textKey, "the text");
    if (doc.$locals) doc.$locals.docText = { key: doc.textKey, text };
    return text;
}
/** The text of one of the doc's versions */
export const versionText = async (version) => (version?.key ? fromStorage(version.key, "the version") : String(version?.markdown || ""));
/** The keys in storage of everything this doc keeps there */
export const textKeysOf = (doc) => [...new Set([doc?.textKey, ...(doc?.versions || []).map((v) => v?.key)].filter(Boolean))];

export async function createDoc({ user, title, markdown, by = "ai" }) {
    const text = cleanMarkdown(markdown);
    if (tooBig(text)) throw new Error("The doc is too big (max about 1 MB of text).");
    const _id = new mongoose.Types.ObjectId();
    const kept = await putText("doc", _id, text);
    try {
        const doc = await LiveDoc.create({
            _id,
            owner: user._id,
            ownerName: userName(user),
            title: cleanTitle(title),
            textKey: kept.key,
            textBytes: kept.bytes,
            versions: [{ key: kept.key, bytes: kept.bytes, at: new Date(), by }],
            rev: 1,
            lastBy: by,
        });
        if (doc?.$locals) doc.$locals.docText = { key: kept.key, text };
        return doc;
    } catch (e) {
        // (the record was not saved: the text is taken out of storage again)
        await dropText(kept.key);
        throw e;
    }
}

// Saves new text (and/or title) and keeps a version when the text changed. The new text is put in storage first,
// then the record is pointed to it; the versions that are no longer kept are deleted from storage after that.
export async function saveDoc(doc, { title, markdown, by = "user" }) {
    if (title !== undefined) doc.title = cleanTitle(title);
    let kept = null;
    let gone = [];
    if (markdown !== undefined) {
        const text = cleanMarkdown(markdown);
        if (tooBig(text)) throw new Error("The doc is too big (max about 1 MB of text).");
        if (text !== await docText(doc)) {
            kept = await putText("doc", doc._id, text);
            const before = doc.versions.map((v) => (v.toObject ? v.toObject() : v));
            const after = pushVersion(before, { key: kept.key, bytes: kept.bytes, at: new Date(), by });
            const stays = new Set(after.map((v) => v.key).filter(Boolean));
            gone = before.map((v) => v.key).filter((key) => key && !stays.has(key));
            doc.versions = after;
            doc.textKey = kept.key;
            doc.textBytes = kept.bytes;
            doc.markdown = undefined;
            doc.rev = (doc.rev || 0) + 1;
            doc.lastBy = by;
            if (doc.$locals) doc.$locals.docText = { key: kept.key, text };
        }
    }
    try {
        await doc.save();
    } catch (e) {
        await dropText(kept?.key);
        throw e;
    }
    await dropText(gone);
    return doc;
}

/** Deletes the doc, and its text and versions from storage */
export async function deleteDoc(doc) {
    const keys = textKeysOf(doc);
    await doc.deleteOne();
    await dropText(keys);
}

export async function addComment(doc, { user, text, quote }) {
    const body = String(text || "").trim().slice(0, MAX_COMMENT);
    if (!body) throw new Error("Write a comment first.");
    const comment = { id: newId(), userId: user._id, name: userName(user), text: body, quote: String(quote || "").trim().slice(0, MAX_QUOTE), at: new Date(), resolved: false, replies: [] };
    doc.comments.push(comment);
    await doc.save();
    return comment;
}

export async function addReply(doc, commentId, { user, text, byAI = false }) {
    const comment = doc.comments.find((c) => c.id === String(commentId));
    if (!comment) throw new Error("That comment was not found.");
    const body = String(text || "").trim().slice(0, MAX_COMMENT);
    if (!body) throw new Error("Write a reply first.");
    comment.replies.push({ userId: user?._id, name: byAI ? "Classgrid AI" : userName(user), text: body, at: new Date(), byAI });
    await doc.save();
    return comment;
}

export async function setResolved(doc, commentId, resolved = true) {
    const comment = doc.comments.find((c) => c.id === String(commentId));
    if (!comment) throw new Error("That comment was not found.");
    comment.resolved = !!resolved;
    await doc.save();
    return comment;
}

/** Removes a comment with its replies. */
export async function removeComment(doc, commentId) {
    const before = doc.comments.length;
    doc.comments = doc.comments.filter((c) => c.id !== String(commentId));
    if (doc.comments.length === before) throw new Error("That comment was not found.");
    await doc.save();
}

// A first "# Title" line already shows the title, so it isn't added twice
const startsWithTitle = (md) => /^\s*#\s+\S/.test(String(md || ""));

export async function exportDocx(doc) {
    const { makeOfficeFile } = await import("./office-files.service.js");
    const text = await docText(doc);
    const file = await makeOfficeFile({
        type: "word",
        file_name: doc.title,
        word: { title: startsWithTitle(text) ? undefined : doc.title, content: text || " " },
    });
    return { buffer: file.buffer, fileName: file.fileName, mime: file.mime };
}

const escapeHtml = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Markdown -> clean HTML page (scripts and odd tags removed) for the PDF. With `screen` it is a page to read in a
// browser (the downloaded web page): the text in a column with room around it.
export async function docHtml(doc, { screen = false } = {}) {
    const { marked } = await import("marked");
    const sanitizeHtml = (await import("sanitize-html")).default;
    const text = await docText(doc);
    const body = sanitizeHtml(marked.parse(text, { gfm: true }), {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "h1", "h2", "del", "input"]),
        allowedAttributes: { ...sanitizeHtml.defaults.allowedAttributes, img: ["src", "alt", "title"], input: ["type", "checked", "disabled"], td: ["align"], th: ["align"] },
        allowedSchemes: ["http", "https", "mailto"],
        allowedSchemesByTag: { img: ["https", "data"] },
    });
    const title = startsWithTitle(text) ? "" : `<h1>${escapeHtml(doc.title)}</h1>`;
    return `<!DOCTYPE html><html><head><meta charset="utf-8">${screen ? '<meta name="viewport" content="width=device-width, initial-scale=1">' : ""}<title>${escapeHtml(doc.title)}</title><style>
body { font-family: Arial, 'Noto Sans Devanagari', 'Noto Color Emoji', sans-serif; color: #1f2328; font-size: 12pt; line-height: 1.55; margin: ${screen ? "0 auto; max-width: 820px; padding: 40px 24px 80px" : "0"}; }
h1, h2, h3, h4 { color: #111; line-height: 1.25; margin: 1.2em 0 0.5em; }
h1 { font-size: 22pt; } h2 { font-size: 17pt; } h3 { font-size: 14pt; }
p, ul, ol, table, pre, blockquote { margin: 0 0 0.8em; }
table { width: 100%; border-collapse: collapse; font-size: 10.5pt; }
th, td { border: 1px solid #d0d7de; padding: 6px 8px; text-align: left; vertical-align: top; }
th { background: #f3f4f6; }
code { font-family: Consolas, monospace; background: #f3f4f6; padding: 1px 4px; border-radius: 3px; font-size: 10pt; }
pre { background: #f3f4f6; padding: 10px; border-radius: 6px; white-space: pre-wrap; }
pre code { background: none; padding: 0; }
blockquote { border-left: 3px solid #d0d7de; padding-left: 12px; color: #555; }
img { max-width: 100%; }
a { color: #0969da; }
</style></head><body>${title}${body}</body></html>`;
}

// The doc's own text, as a .md file
export async function exportMarkdown(doc) {
    const own = await docText(doc);
    const text = startsWithTitle(own) ? own : `# ${doc.title}\n\n${own}`;
    return { buffer: Buffer.from(text, "utf8"), fileName: `${fileBase(doc.title)}.md`, mime: "text/markdown; charset=utf-8" };
}

// One web page that opens by itself in any browser
export async function exportHtml(doc) {
    return { buffer: Buffer.from(await docHtml(doc, { screen: true }), "utf8"), fileName: `${fileBase(doc.title)}.html`, mime: "text/html; charset=utf-8" };
}

export async function exportPdf(doc) {
    const puppeteer = (await import("puppeteer")).default;
    const html = await docHtml(doc);
    const browser = await puppeteer.launch({ headless: "new", args: ["--no-sandbox", "--disable-setuid-sandbox"] });
    try {
        const page = await browser.newPage();
        await page.setJavaScriptEnabled(false);
        await page.setContent(html, { waitUntil: "networkidle0", timeout: 30000 });
        const buffer = await page.pdf({ format: "A4", printBackground: true, margin: { top: "18mm", right: "16mm", bottom: "18mm", left: "16mm" } });
        return { buffer: Buffer.from(buffer), fileName: `${fileBase(doc.title)}.pdf`, mime: "application/pdf" };
    } finally {
        await browser.close().catch(() => {});
    }
}
