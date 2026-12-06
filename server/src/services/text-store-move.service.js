// Text saved inside the database before 2026-12-07 is moved to file storage, a few records at a time.
//
// New pages, videos and live docs keep their text in storage from the start (services/text-store.service.js). The
// ones saved before that still hold it in their record, and they open as before. This moves them too, so the
// database holds no big text at all (owner, 2026-12-07: "take all to R2"):
//   - a page's HTML                     SharePage.html              -> htmlKey
//   - the HTML a video was made from    SharePage.video.sourceHtml  -> video.sourceKey
//   - a live doc's text and versions    LiveDoc.markdown, versions[].markdown -> textKey, versions[].key
//
// How one record is moved, so that nothing can be lost:
//   1. its text is put in storage and read back; it must be the same, letter for letter
//   2. the record is changed only if nobody changed it meanwhile (its version number is in the filter); when
//      somebody did, what was put in storage is taken out again and the record is tried again later
//   3. only then is the text taken out of the record, in the same change that writes its key
// A record that could not be moved keeps its text and still opens as before.
//
// It starts ten minutes after the server does, runs on one server at a time (a lock in Redis), and stops when
// there is nothing left to move.
import SharePage from "../models/SharePage.js";
import LiveDoc from "../models/LiveDoc.js";
import { putText, getText, dropText } from "./text-store.service.js";

const BATCH = 10;
const quiet = { timestamps: false }; // (moving a text is not a change of the page or the doc: its "updated" time stays)
// A filter for "this number is still what it was when the record was read" (a record from long ago may have none)
const still = (value) => (value === undefined || value === null ? { $exists: false } : value);

// Puts a text in storage and checks that what storage has is the text. Answers { key, bytes }.
async function putChecked(kind, id, text) {
    const kept = await putText(kind, id, text);
    let same = false;
    try { same = (await getText(kept.key)) === text; } catch { same = false; }
    if (!same) {
        await dropText(kept.key);
        throw new Error("the text read back from storage is not the text that was put there");
    }
    return kept;
}

/** Moves one page's HTML to storage. true: moved. false: nothing to move, or somebody changed the page meanwhile. */
export async function movePageHtml(id) {
    const page = await SharePage.findById(id).select("html htmlKey versions").lean();
    if (!page || page.htmlKey || typeof page.html !== "string") return false;
    const kept = await putChecked("page", page._id, page.html);
    const res = await SharePage.updateOne(
        { _id: page._id, htmlKey: { $exists: false }, versions: still(page.versions) },
        { $set: { htmlKey: kept.key, htmlBytes: kept.bytes }, $unset: { html: "" } },
        quiet,
    );
    if (res.modifiedCount) return true;
    await dropText(kept.key);
    return false;
}

/** Moves the HTML one video was made from to storage. */
export async function moveVideoSource(id) {
    const page = await SharePage.findById(id).select("video.sourceHtml video.sourceKey versions").lean();
    const source = page?.video?.sourceHtml;
    if (!page || page.video?.sourceKey || typeof source !== "string" || !source) return false;
    const kept = await putChecked("video", page._id, source);
    const res = await SharePage.updateOne(
        { _id: page._id, "video.sourceKey": { $exists: false }, versions: still(page.versions) },
        { $set: { "video.sourceKey": kept.key, "video.sourceHtml": "" } },
        quiet,
    );
    if (res.modifiedCount) return true;
    await dropText(kept.key);
    return false;
}

/** Moves one live doc's text and its versions' texts to storage. */
export async function moveDocText(id) {
    const doc = await LiveDoc.findById(id).select("markdown textKey textBytes versions rev __v").lean();
    if (!doc) return false;
    const inline = (v) => !v.key && typeof v.markdown === "string" && v.markdown !== "";
    const versions = doc.versions || [];
    if (doc.textKey && !versions.some(inline)) return false;
    const put = [];
    try {
        const moved = [];
        for (const v of versions) {
            if (!inline(v)) { moved.push(v); continue; }
            const kept = await putChecked("doc", doc._id, v.markdown);
            put.push(kept.key);
            moved.push({ _id: v._id, key: kept.key, bytes: kept.bytes, at: v.at, by: v.by });
        }
        const set = { versions: moved };
        const update = { $set: set };
        if (!doc.textKey) {
            const text = String(doc.markdown || "");
            // (the text as it is now is nearly always its newest version: then both are one object in storage)
            const newest = versions.length ? versions[versions.length - 1] : null;
            const same = newest && inline(newest) && newest.markdown === text ? moved[moved.length - 1] : null;
            const kept = same || await putChecked("doc", doc._id, text);
            if (!same) put.push(kept.key);
            set.textKey = kept.key;
            set.textBytes = kept.bytes;
            update.$unset = { markdown: "" };
        }
        // (rev goes up with every change of the text, __v with every change of the versions or the comments)
        const res = await LiveDoc.updateOne({ _id: doc._id, rev: still(doc.rev), __v: still(doc.__v), textKey: still(doc.textKey) }, update, quiet);
        if (res.modifiedCount) return true;
    } catch (e) {
        await dropText(put);
        throw e;
    }
    await dropText(put);
    return false;
}

const WORK = [
    {
        name: "page HTML",
        find: (skip) => SharePage.find({ _id: { $nin: skip }, htmlKey: { $exists: false }, html: { $type: "string" } }).select("_id").limit(BATCH).lean(),
        move: movePageHtml,
    },
    {
        name: "video source HTML",
        find: (skip) => SharePage.find({ _id: { $nin: skip }, kind: "video", "video.sourceKey": { $exists: false }, "video.sourceHtml": { $type: "string", $ne: "" } }).select("_id").limit(BATCH).lean(),
        move: moveVideoSource,
    },
    {
        name: "live doc text",
        find: (skip) => LiveDoc.find({
            _id: { $nin: skip },
            $or: [{ textKey: { $exists: false } }, { versions: { $elemMatch: { key: { $exists: false }, markdown: { $type: "string", $ne: "" } } } }],
        }).select("_id").limit(BATCH).lean(),
        move: moveDocText,
    },
];

/**
 * Moves everything that is still in the database, batch by batch. `keepGoing()` is asked before each batch (the
 * lock is renewed there); `pause(ms)` waits between batches. Answers { moved: { <name>: n }, left: n } where `left`
 * counts the records that could not be moved this time (they keep their text and are tried again next time).
 */
export async function moveAllText({ keepGoing = async () => true, pause = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log } = {}) {
    const moved = {};
    let left = 0;
    for (const work of WORK) {
        moved[work.name] = 0;
        const skip = [];
        for (;;) {
            if (!(await keepGoing())) return { moved, left: left + skip.length, stopped: true };
            const rows = await work.find(skip);
            if (!rows.length) break;
            for (const row of rows) {
                let done = false;
                try { done = await work.move(row._id); } catch (e) { console.error(`[text move] ${work.name} of ${row._id} was not moved:`, e?.message || e); }
                if (done) moved[work.name] += 1;
                else skip.push(row._id);
            }
            await pause(500);
        }
        left += skip.length;
        if (moved[work.name] || skip.length) log(`[text move] ${work.name}: ${moved[work.name]} moved to storage, ${skip.length} left for the next time`);
    }
    return { moved, left };
}

const LOCK = "text-move:lock";
const LOCK_SECONDS = 300;
const START_AFTER_MS = 10 * 60 * 1000;
const AGAIN_AFTER_MS = 60 * 60 * 1000;

/** Called once when the server starts: the move runs in the background and ends when nothing is left. */
export function startTextMove() {
    const run = async () => {
        let again = false;
        try {
            const { default: redis } = await import("../config/redis.js");
            if (!(await redis.set(LOCK, String(process.pid), "EX", LOCK_SECONDS, "NX"))) {
                again = true; // (another server is moving them: this one looks again later, in case that one stopped)
            } else {
                try {
                    const out = await moveAllText({ keepGoing: async () => { await redis.expire(LOCK, LOCK_SECONDS); return true; } });
                    again = out.left > 0;
                } finally {
                    await redis.del(LOCK).catch(() => {});
                }
            }
        } catch (e) {
            console.error("[text move] stopped:", e?.message || e);
            again = true;
        }
        if (again) setTimeout(run, AGAIN_AFTER_MS).unref?.();
    };
    setTimeout(run, START_AFTER_MS).unref?.();
}
