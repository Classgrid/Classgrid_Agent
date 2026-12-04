// The small pictures of an account: the profile picture and banner, the platform logo and a project's logo. Each is
// uploaded straight to storage through a link (routes/user.routes.js, POST /api/user/upload-url) and then its link is
// saved on the profile or the project.
// Every screen that uploads one stops at 5 MB, but that was only the screen's own rule: the link was made without
// knowing the size, and saving the link asked nothing, so a file of any size could be put there and used (owner,
// 2026-12-04: "the profile picture and banner are on our side", after the plans audit found the gap). The real size
// is now asked of storage at the moment the link is saved, here, so the 5 MB holds for every app, the ones already
// installed too: no app has to send anything new.
import { r2KeyOfUrl, r2ObjectSize, deleteFromR2 } from "../config/r2Client.js";

/** The most one account picture may weigh (the limit every screen that uploads one has) */
export const ACCOUNT_PICTURE_MAX_BYTES = 5 * 1024 * 1024;
export const ACCOUNT_PICTURE_TOO_BIG = "The picture is bigger than 5 MB. Pick a smaller one.";

/** Is a picture of this real size too big to be an account picture? (a size that is not known is never too big) */
export const accountPictureTooBig = (bytes) => Number.isFinite(bytes) && bytes > ACCOUNT_PICTURE_MAX_BYTES;

/**
 * May this link be saved as one of the person's account pictures? { ok: true }, or { ok: false, status: 413,
 * message } for a picture in our storage that really is over 5 MB; that picture is then removed from storage, since
 * nothing will ever point at it.
 * Only a picture in the person's own folder of our storage ("<userId>/...", where the upload link puts it) can be
 * asked its size. Any other value (no picture, a picture kept inside the profile itself, a link somewhere else) is
 * left to the rule the caller already has. When storage does not answer, the picture is let through as before: a
 * check that fails never stops someone changing their picture.
 * `ask` and `remove` are storage's two calls, passed in so the rule can be tested without storage.
 */
export async function accountPictureAllowed(link, userId, { ask = r2ObjectSize, remove = deleteFromR2 } = {}) {
    const key = typeof link === "string" && link ? r2KeyOfUrl(link) : null;
    if (!key || !userId || !key.startsWith(`${userId}/`)) return { ok: true };
    let bytes;
    try { bytes = await ask(key); } catch { return { ok: true }; }
    if (!accountPictureTooBig(bytes)) return { ok: true };
    await Promise.resolve().then(() => remove(key)).catch((e) => console.error("[account picture] a picture over the limit could not be removed:", e?.message || e));
    return { ok: false, status: 413, message: ACCOUNT_PICTURE_TOO_BIG };
}
