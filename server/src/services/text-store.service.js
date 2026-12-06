// Big text is kept in file storage (R2), not in the database.
//
// A published page's HTML (up to 15 MB), the HTML a video was made from (up to 8 MB) and a live doc's text with its
// old versions (up to 9 MB) were each saved inside their MongoDB record. So a person who made many big pages could
// fill the database, and then Classgrid stops for everyone: owner, 2026-12-07, "if one person makes 50 then the full
// database is full, you did not think about it", then "take all to R2".
//
// Now the record keeps only the text's key (its name in storage) and its size. The text is one object in R2:
//   page-html/<page id>/<time>-<32 random letters>.html
//   video-source/<page id>/<time>-<32 random letters>.html
//   doc-text/<doc id>/<time>-<32 random letters>.md
// An object is never changed: a new version is a new object, and the old one is deleted once the record points to
// the new one. So two people saving at the same moment can never mix their texts.
// The key is never sent to an app. Only the server reads the object and sends the text, after its usual access
// check, so a private page stays private: nobody can guess 32 random letters.
import crypto from "crypto";
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";

const KINDS = {
    page: { folder: "page-html", ext: "html" },
    video: { folder: "video-source", ext: "html" },
    doc: { folder: "doc-text", ext: "md" },
};
const KEY_RE = /^(page-html|video-source|doc-text)\/[a-f0-9]{24}\/[a-z0-9]+-[a-f0-9]{32}\.(html|md)$/;
const STORAGE_MS = 30000; // how long storage is given to answer

export const textBytes = (text) => Buffer.byteLength(String(text ?? ""), "utf8");
/** Whether this is the key of a text kept here (and nothing else in storage) */
export const isTextKey = (key) => typeof key === "string" && KEY_RE.test(key);

const storage = async () => {
    const { r2Client, R2_BUCKET_NAME } = await import("../config/r2Client.js");
    return { client: r2Client, Bucket: R2_BUCKET_NAME };
};

/**
 * Puts a text in storage as a new object. `kind` is "page", "video" or "doc"; `id` the id of the page or the doc it
 * belongs to. Answers { key, bytes }. Throws when storage does not take it (nothing is kept then).
 */
export async function putText(kind, id, text) {
    const where = KINDS[kind];
    if (!where) throw new Error(`putText: unknown kind "${kind}"`);
    const owner = String(id ?? "").toLowerCase();
    if (!/^[a-f0-9]{24}$/.test(owner)) throw new Error("putText needs the id of the page or the doc");
    const body = Buffer.from(String(text ?? ""), "utf8");
    const key = `${where.folder}/${owner}/${Date.now().toString(36)}-${crypto.randomBytes(16).toString("hex")}.${where.ext}`;
    const { client, Bucket } = await storage();
    // (plain text, whatever it is: a browser that was ever given the object would show it, never run it as a page)
    await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: "text/plain; charset=utf-8" }), { abortSignal: AbortSignal.timeout(STORAGE_MS) });
    return { key, bytes: body.length };
}

/** The text of a key. Throws when the key is not one of ours, or storage does not have it or does not answer. */
export async function getText(key) {
    if (!isTextKey(key)) throw new Error("getText: this is not the key of a stored text");
    const { client, Bucket } = await storage();
    const got = await client.send(new GetObjectCommand({ Bucket, Key: key }), { abortSignal: AbortSignal.timeout(STORAGE_MS) });
    return got.Body.transformToString("utf-8");
}

/**
 * Deletes texts from storage (keys that are empty or not ours are passed over). Never throws: the record that
 * pointed to them is already gone or already points elsewhere, so a text that could not be deleted is only logged.
 * Answers how many were deleted.
 */
export async function dropText(...keys) {
    const mine = [...new Set(keys.flat().filter(isTextKey))];
    if (!mine.length) return 0;
    const { client, Bucket } = await storage();
    const done = await Promise.all(mine.map((Key) => client.send(new DeleteObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(STORAGE_MS) })
        .then(() => 1)
        .catch((e) => { console.error(`[text store] ${Key} could not be deleted:`, e?.message || e); return 0; })));
    return done.reduce((a, b) => a + b, 0);
}
