// A long page is published in parts.
//
// publish_page takes the whole page in one tool call, and a model can write only about 8,000 tokens in one step
// (about 30,000 characters, 600 to 800 lines of HTML). A longer page was cut off in the middle: an unfinished page
// was published, the model tried again, was cut again, built the page in pieces in the Sandbox and still had to send
// it whole. Owner, 2026-12-06, with DeepSeek and Gemini going round on a 1,000-line page: "why not take 1000 and how
// can it take 1000".
// (The same day one step's room went up to 32,000 tokens for every model, about 2,500 lines: services/answer-meter.js
// ROUND_OUTPUT_CAP, and then to 64,000, about 4,000 lines, with parts of that size and at most 20 of them: owner,
// "one part 4000, total max 20".)
// (2026-12-07, owner: "in anger last night I told to make 4000 and 16 MB, reduce: max 8 MB and out 1200, and then
// into parts, 1200, 1200, so the AI does not go into a complete loop". So a part is up to about 1,200 lines, a page
// past that is sent in parts, there are still at most 20 of them, and a page is 8 MB at the most. This is the
// page's own number: what one step may write, for a file on the computer or anything else, is 32,000 tokens, about
// 2,500 lines, for every model (owner, the same day: "the desktop limit has nothing to do with publish at all").
// A part of 1,200 lines is well inside one step, so a part is never cut off on the way.)
//
// Now the page can come over several calls, in every app (no Sandbox or file is needed):
//   1. publish_page({ title, html: <the first part>, more: true })      -> the part is kept, a draft_id comes back
//   2. publish_page({ draft_id, html: <the next part>, more: true })    -> kept too
//   3. publish_page({ draft_id, html: <the last part> })                -> the parts are joined and the page is published
// A page sent whole that ends before </html> is not published any more: the model is told to send it in parts.
//
// The parts wait in Redis for an hour under the person's own id, so one person's draft is never another's.
import crypto from "crypto";

export const DRAFT_TTL_SECONDS = 3600;
export const MAX_PARTS = 20; // (owner, 2026-12-06: "total max 20")
export const PART_LINES = 1200; // (about; owner, 2026-12-07: "1200 for publish")
// (the same size a whole page may have: share-page.helpers.js PAGE_HTML_MAX_BYTES)
export const MAX_DRAFT_CHARS = 8 * 1024 * 1024;

/** What the model is told when a page did not fit in one call */
export const SEND_IN_PARTS = `A long page does not fit in one call, so send it in parts: call publish_page with html = the first part (up to about ${PART_LINES.toLocaleString("en-US")} lines, ending at the end of a line) and more: true;`
    + ' then each next part with the draft_id you are given and more: true; and the last part with that draft_id and without more. Each part goes on exactly where the one before ended: repeat nothing and skip nothing.';

const isTrue = (v) => v === true || String(v ?? "").trim().toLowerCase() === "true";

/** A whole HTML document that never reaches its closing tag was cut off on the way */
export function looksCutOff(html) {
    const text = String(html ?? "");
    return /<!doctype html|<html[\s>]/i.test(text.slice(0, 3000)) && !/<\/html\s*>/i.test(text);
}

/** The parts as one page: each part starts on a new line (a model ends a part at the end of a line) */
export function joinParts(parts) {
    return (parts || []).reduce((page, part) => (page && !/\n$/.test(page) ? `${page}\n${part}` : page + part), "");
}

/**
 * publish_page for the chat: a page sent whole is published as before; a page sent in parts is kept part by part and
 * published with its last part. `redis` (get, set, del) holds the drafts and `publish(user, args)` publishes the
 * finished page (share-page.service.js runPublishPage).
 */
export async function publishPageInParts(user, args = {}, { redis, publish }) {
    const more = isTrue(args.more);
    const draftId = String(args.draft_id ?? "").trim();
    if (!more && !draftId) {
        if (looksCutOff(args.html)) return `FAILED to publish the page: its HTML ends before </html>, so it was cut off on the way and nothing was published. ${SEND_IN_PARTS}`;
        return publish(user, args);
    }
    if (!user?._id) return "FAILED to publish the page: no signed-in user.";
    const part = typeof args.html === "string" ? args.html : "";
    if (!part.trim()) return "FAILED to publish the page: this part has no html. Send the part's HTML in html.";

    const keyOf = (id) => `ai:page-draft:${user._id}:${id}`;
    let draft;
    if (draftId) {
        if (!/^[a-f0-9]{6,32}$/i.test(draftId)) return `FAILED to publish the page: "${draftId}" is not a draft_id. Use the draft_id the first part's result gave you.`;
        let kept = null;
        try { kept = JSON.parse((await redis.get(keyOf(draftId))) || "null"); } catch { kept = null; }
        if (!kept || !Array.isArray(kept.parts)) return `FAILED to publish the page: draft ${draftId} was not found (a draft is kept for one hour, and it is gone once its page is published). Start again from the first part, without draft_id.`;
        draft = kept;
    } else {
        draft = { id: crypto.randomBytes(4).toString("hex"), parts: [], title: "", visibility: "", page_id: "" };
    }
    // (the title, who may see it and the page it replaces may come with any part; the newest one given counts)
    for (const field of ["title", "visibility", "page_id"]) {
        const given = String(args[field] ?? "").trim();
        if (given) draft[field] = given;
    }
    draft.parts.push(part);
    const count = draft.parts.length;
    const chars = draft.parts.reduce((n, p) => n + p.length, 0);
    if (count > MAX_PARTS || chars > MAX_DRAFT_CHARS) {
        await redis.del(keyOf(draft.id)).catch(() => {});
        return `FAILED to publish the page: it is too big (${count} parts, ${(chars / 1048576).toFixed(1)} MB). The limit is 8 MB in at most ${MAX_PARTS} parts. The draft was thrown away.`;
    }
    const keep = () => redis.set(keyOf(draft.id), JSON.stringify(draft), "EX", DRAFT_TTL_SECONDS);
    const soFar = `Part ${count} kept (${part.length.toLocaleString("en-IN")} characters, ${chars.toLocaleString("en-IN")} so far). Nothing is published yet.`;
    if (more) {
        await keep();
        return `${soFar} Send the next part now: publish_page with draft_id "${draft.id}", html = the page from exactly where this part ended (repeat nothing, skip nothing), and more: true if another part follows after it.`;
    }
    const html = joinParts(draft.parts);
    // (the last part did not finish the page: the draft stays, so only the missing end has to be sent)
    if (looksCutOff(html)) {
        await keep();
        return `${soFar} The page still ends before </html>, so it is not complete. Send the rest: publish_page with draft_id "${draft.id}" and html = the page from exactly where this part ended, to its closing </html>.`;
    }
    await redis.del(keyOf(draft.id)).catch(() => {});
    const result = await publish(user, { title: draft.title, html, ...(draft.visibility ? { visibility: draft.visibility } : {}), ...(draft.page_id ? { page_id: draft.page_id } : {}) });
    return typeof result === "string" && !/^FAILED/.test(result) ? `${result}\n(The page was sent in ${count} parts and joined: ${chars.toLocaleString("en-IN")} characters.)` : result;
}
