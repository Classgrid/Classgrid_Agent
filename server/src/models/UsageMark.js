// What still counts against a plan's limit after the thing itself is gone (owner, 2026-12-04). "Chats every 5 hours",
// "Chats a week" and "Files you can upload every 5 hours" were counted from the rows that exist (the chats in
// Supabase, the Library's uploaded files), so deleting a chat or a file gave its place back and the limit never held.
// A mark is written when a counted thing is deleted, dated when that thing was first made, and the counts add the
// marks to the rows. A file that is counted but never gets a row of its own (a picture the desktop app sends inside
// the chat request, a file sent on WhatsApp) gets a mark dated when it arrived.
// A mark is only ever read inside a plan's window, so it removes itself 35 days after its date.
import mongoose from "mongoose";

// ("upload_window": one per person, dated when their running upload window began (plan-limits.service.js
// uploadsInWindow); it is never counted as an upload)
// ("upload_gone": an attached file whose upload never reached storage, so its Library row was taken away without
// being counted (controllers/ai-library.controller.js settleArrivals). Its key is the file's storage key and its date
// is when the upload was asked for. It is never counted; it is only looked up when a message later carries that very
// file: if storage has it then after all, it is counted as the upload it was.)
export const MARK_KINDS = ["chat", "upload", "upload_window", "upload_gone"];
/** How long a mark is kept after its date (longer than any window a plan counts in) */
export const MARK_KEPT_DAYS = 35;
const DAY_MS = 24 * 60 * 60 * 1000;

const usageMarkSchema = new mongoose.Schema({
    // Whose it is, the way the count it belongs to names the person: the email for a chat (chats are kept by email),
    // the user id as text for an upload
    who: { type: String, required: true },
    kind: { type: String, enum: MARK_KINDS, required: true },
    // When the thing was first made (never when it was deleted: it counts from the day it was started)
    at: { type: Date, required: true },
    // The deleted row's id (or, for a file with no row, a name of its own), so the same thing is never marked twice
    key: { type: String, required: true },
});

usageMarkSchema.index({ kind: 1, key: 1 }, { unique: true });
usageMarkSchema.index({ at: 1 }, { expireAfterSeconds: MARK_KEPT_DAYS * 24 * 60 * 60 });
// (the counts ask: this person's marks of one kind since a time)
usageMarkSchema.index({ kind: 1, who: 1, at: 1 });

const UsageMark = mongoose.models.UsageMark || mongoose.model("UsageMark", usageMarkSchema);
export default UsageMark;

/** Could a thing made at `at` still be inside a window that is counted? (older: no mark is needed) */
export function markStillCounts(at, now = Date.now()) {
    const t = at ? new Date(at).getTime() : NaN;
    return Number.isFinite(t) && t > now - MARK_KEPT_DAYS * DAY_MS;
}

/**
 * Writes marks: [{ kind, who, at, key }]. A mark that is already there (the same kind and key) stays as it is, and
 * one with no person, no key or a date too old to count is left out. Resolves the keys of the marks this call
 * wrote (not the ones already there), so a caller can take exactly those back. Never throws: a mark that cannot be
 * written is logged, and what was being done (a delete, a message) goes on.
 */
export async function recordUsageMarks(marks) {
    try {
        const wanted = (Array.isArray(marks) ? marks : [])
            .filter((m) => m && MARK_KINDS.includes(m.kind) && m.who && m.key && markStillCounts(m.at))
            .map((m) => ({ kind: m.kind, who: String(m.who), key: String(m.key), at: new Date(m.at) }));
        if (!wanted.length) return [];
        const written = await UsageMark.bulkWrite(
            wanted.map((m) => ({ updateOne: { filter: { kind: m.kind, key: m.key }, update: { $setOnInsert: { who: m.who, at: m.at } }, upsert: true } })),
            { ordered: false },
        );
        // (upsertedIds: the place in the list of each mark that was not there before)
        return Object.keys(written?.upsertedIds || {}).map((i) => wanted[Number(i)]?.key).filter(Boolean);
    } catch (e) {
        console.error("[usage marks] could not be written:", e?.message || e);
        return [];
    }
}

/**
 * Takes marks back: the thing they were written for was not deleted after all (a mark is written just before its
 * row is deleted, so nothing started in the moment between the two is ever counted short). Never throws.
 */
export async function forgetUsageMarks(kind, keys) {
    try {
        const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean).map(String);
        if (list.length) await UsageMark.deleteMany({ kind, key: { $in: list } });
    } catch (e) {
        console.error("[usage marks] could not be taken back:", e?.message || e);
    }
}

/**
 * This person's marks of one kind since `since`: { count, oldest } (oldest: the earliest mark's time in ms, or null;
 * read only when asked for with { oldest: true }). A database error is thrown: the caller decides what a count that
 * cannot be read means.
 */
export async function usageMarksSince(kind, who, since, { oldest = false } = {}) {
    if (!who) return { count: 0, oldest: null };
    const filter = { kind, who: String(who), at: { $gte: new Date(since) } };
    const [count, first] = await Promise.all([
        UsageMark.countDocuments(filter),
        oldest ? UsageMark.findOne(filter).sort({ at: 1 }).select("at").lean() : null,
    ]);
    return { count: count || 0, oldest: first?.at ? new Date(first.at).getTime() : null };
}
