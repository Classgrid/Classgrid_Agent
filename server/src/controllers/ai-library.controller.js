/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO BLOCKS RULE (owner's order, 2026-10-23) 🚫
 * Claude and every AI model are FORBIDDEN to add any kind of block, restriction, allowlist or
 * "only for X" rule (owner-only, super-admin-only, email checks, test-number-only, role checks)
 * unless the owner explicitly asks for that exact limit.
 * Every feature is for ALL users. Project Mode is for all users, never super-admin only.
 * ─────────────────────────────────────────────────────────
 */
/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO DISK BLAME RULE (owner's order, 2026-10-27) 🚫
 * Claude and every AI model are FORBIDDEN to say an error comes from a full disk or low disk space.
 * The owner's disks are not full. Never guess the cause of an error: read the real logs and code first,
 * and only name a cause that was actually seen.
 * ─────────────────────────────────────────────────────────
 */
/*
 * ─────────────────────────────────────────────────────────
 * 🚨 ERP SHUT DOWN 🚨
 * The Classgrid ERP is shut down and will never work or be worked on again.
 * The org admin dashboard and every dashboard other than chat.classgrid.in and the
 * super admin dashboard are banned, and so is all ERP backend code.
 * Any issue or bug in the ERP or the org admin dashboard is banned too: do not look
 * for it, report it or fix it.
 * Do not build, fix, test or talk about ERP features. Only chat.classgrid.in and the
 * super admin dashboard are live.
 * ─────────────────────────────────────────────────────────
 */
// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
import AiLibraryFile from '../models/AiLibraryFile.js';
import AiLibraryAlbum from '../models/AiLibraryAlbum.js';
import AiLibraryFolder from '../models/AiLibraryFolder.js';
import { dropLibraryShares } from '../services/share-page.service.js';
import mongoose from 'mongoose';
import UserStorageQuota from '../models/UserStorageQuota.js';
import { libraryStorageFor } from '../services/plan-limits.service.js';
import { uploadBufferToR2, deleteFromR2 } from '../config/r2Client.js';
import { AI_FILES_BUCKET, deleteFromS3 } from '../config/s3Client.js';
import { aiMadeFileKey } from '../utils/library-file-key.js';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { getIO } from '../services/socket.service.js';
import { renamedFileName } from '../utils/library-file-name.js';

function getFileType(mimeType) {
  if (!mimeType) return 'other';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType.includes('presentation') || mimeType.includes('powerpoint')) return 'pptx';
  if (mimeType.includes('word') || mimeType.includes('document')) return 'doc';
  return 'other';
}

// A pixel size sent by the client (form fields width / height): a whole number from 1 to 100000, else null
function cleanDimension(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= 100000 ? n : null;
}

export const uploadToLibrary = async (req, res) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    const userId = req.user._id;
    const userEmail = req.user.email;
    const organizationId = req.user.organization_id;
    const fileSizeBytes = file.size;

    // Plans on: the plan's upload limits (largest file, files per session window, Library storage)
    const { checkUploadAllowed } = await import('../services/plan-limits.service.js');
    const uploadCheck = await checkUploadAllowed(req.user, fileSizeBytes).catch(() => ({ ok: true }));
    if (!uploadCheck.ok) {
      return res.status(uploadCheck.status).json({ error: uploadCheck.error, code: uploadCheck.code, reason: uploadCheck.reason, plan: uploadCheck.plan });
    }

    // The Library's room is the user's plan (not a fixed 600 MB for everyone: owner, 2026-11-19)
    const storage = await libraryStorageFor(req.user);
    if (!storage.unlimited && storage.used_bytes + fileSizeBytes > storage.max_bytes) {
      return res.status(400).json({
        error: 'quota_exceeded',
        reason: 'library_full',
        used: storage.used_bytes,
        max: storage.max_bytes
      });
    }
    // (the old per-user counter is still kept up to date for anything that reads it)
    let quota = await UserStorageQuota.findOne({ user_id: userId });
    if (!quota) {
      quota = new UserStorageQuota({ user_id: userId, user_email: userEmail });
    }

    // "Add a folder": the This PC folder it goes into (only one of the person's own folders; else under Uploaded)
    let folderId = null;
    if (req.body?.folder_id) {
      if (!mongoose.isValidObjectId(req.body.folder_id)) return res.status(400).json({ error: 'Folder not found' });
      const folder = await AiLibraryFolder.findOne({ _id: req.body.folder_id, user_id: userId }).select('_id').lean();
      if (!folder) return res.status(400).json({ error: 'Folder not found' });
      folderId = folder._id;
    }

    const fileType = getFileType(file.mimetype);
    const ext = path.extname(file.originalname);
    const customKey = `ai-library/${userId}/${uuidv4()}${ext}`;

    const publicUrl = await uploadBufferToR2(file.buffer, file.originalname, file.mimetype, customKey);

    const libraryFile = new AiLibraryFile({
      user_email: userEmail,
      user_id: userId,
      organization_id: organizationId,
      original_name: file.originalname,
      file_key: customKey,
      cdn_url: publicUrl,
      mime_type: file.mimetype,
      file_type: fileType,
      size_bytes: fileSizeBytes,
      source: 'uploaded',
      folder_id: folderId,
      // image size, measured by the client (no image library on the server)
      width: fileType === 'image' ? cleanDimension(req.body?.width) : null,
      height: fileType === 'image' ? cleanDimension(req.body?.height) : null
    });

    await libraryFile.save();

    quota.used_bytes += fileSizeBytes;
    quota.updated_at = new Date();
    await quota.save();

    try {
      getIO().to(userId.toString()).emit("ai_library_updated");
    } catch (err) {
      console.error("Failed to emit socket event:", err);
    }

    return res.status(201).json({ file: libraryFile, quota: await libraryStorageFor(req.user) });
  } catch (error) {
    console.error('Error in uploadToLibrary:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// The Trash (AI-generated files only, see the model): kept 30 days, then deleted for good. Cleared whenever the Library
// is listed, so nothing older than that is ever shown or restored.
const TRASH_DAYS = 30;
const inTrash = { source: 'generated', deleted_at: { $ne: null } };

// A file the AI made has its own object on the CDN bucket (utils/library-file-key.js): deleting the file for good
// deletes that object too, as deleting an uploaded file deletes its R2 object. Until 2026-11-25 only the record went
// and the object stayed on the CDN for ever. A failure is logged and the rest go on.
// Called after the files' records are deleted: an object goes only when no Library record is left that points to it
// (a record of the same object in another account, or a second one in this account, keeps it).
async function deleteAiMadeObjects(files) {
  for (const file of files) {
    const key = aiMadeFileKey(file);
    if (!key) continue;
    try {
      const stillKept = await AiLibraryFile.find({ file_key: key }).select('_id').lean();
      if (stillKept.length) continue;
      await deleteFromS3(key, AI_FILES_BUCKET);
    } catch (err) {
      console.error('Error deleting from S3:', err);
    }
  }
}

// Deletes the Trash files matching `filter` for good: the records, then the objects of the ones that are really gone
// (a file restored in the same moment keeps its record, so it keeps its object; when the records cannot be read
// back, no object is deleted). Resolves how many records went; the objects are deleted afterwards, without the
// request waiting for them.
async function deleteTrashed(filter) {
  const rows = await AiLibraryFile.find(filter).select('file_key source').lean();
  if (!rows.length) return 0;
  const ids = rows.map((r) => r._id);
  const { deletedCount } = await AiLibraryFile.deleteMany({ ...filter, _id: { $in: ids } });
  AiLibraryAlbum.updateMany({}, { $pull: { file_ids: { $in: ids } } }).catch(() => {});
  AiLibraryFile.find({ _id: { $in: ids } }).select('_id').lean()
    .then((left) => { const stillThere = new Set(left.map((r) => String(r._id))); return dropLibraryShares(ids.filter((i) => !stillThere.has(String(i)))); })
    .catch(() => {});
  AiLibraryFile.find({ _id: { $in: ids } }).select('_id').lean()
    .then((left) => {
      const stillThere = new Set(left.map((r) => String(r._id)));
      return deleteAiMadeObjects(rows.filter((r) => !stillThere.has(String(r._id))));
    })
    .catch((err) => console.error('Error deleting Trash files from S3:', err));
  return deletedCount || 0;
}

async function purgeOldTrash(userId) {
  const before = new Date(Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000);
  await deleteTrashed({ user_id: userId, ...inTrash, deleted_at: { $ne: null, $lt: before } }).catch(() => {});
}
const libraryChanged = (userId) => {
  try { getIO().to(userId.toString()).emit("ai_library_updated"); } catch (err) { console.error("Failed to emit socket event:", err); }
};

export const getLibrary = async (req, res) => {
  try {
    const userId = req.user._id;
    const { type, sort } = req.query;
    await purgeOldTrash(userId);

    // ?trash=1: the files in the Trash; otherwise the files not in it
    let query = req.query.trash === '1' ? { user_id: userId, ...inTrash } : { user_id: userId, deleted_at: null };
    if (type && type !== 'all') {
      query.file_type = type;
    }
    // ?favorites=1: only the starred files
    if (req.query.favorites === '1') query.is_favorite = true;

    let sortQuery = { created_at: -1 }; // newest by default
    if (sort === 'oldest') sortQuery = { created_at: 1 };
    else if (sort === 'largest') sortQuery = { size_bytes: -1 };
    else if (sort === 'smallest') sortQuery = { size_bytes: 1 };

    const [files, quota] = await Promise.all([
      AiLibraryFile.find(query).sort(sortQuery),
      libraryStorageFor(req.user),
    ]);

    return res.status(200).json({ files, quota });
  } catch (error) {
    console.error('Error in getLibrary:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// Deletes one Library file for good: its object, its record, its place in albums, its share link, and its bytes in
// the old per-user counter. Used by Delete in the Library and by the real-size check (checkRealSizes below).
// counted (owner, 2026-12-04): a file the person uploaded still counts in the plan's "files you can upload" window
// after it is deleted (deleting a file gave its place back), so it leaves an upload mark dated when it was uploaded
// (models/UsageMark.js). The mark is written just before the record goes, never after: an upload made in the moment
// between the two would be counted without this file. When the record then cannot be deleted, the mark is taken
// back. A mark that cannot be written never stops the delete. counted: false for a file that is taken away because
// it was never allowed (bigger than the plan's largest upload): it is as if it had been refused when it was sent.
async function deleteForGood(file, userId, { counted = true } = {}) {
  if (file.file_key && file.source === 'uploaded') {
    try {
      await deleteFromR2(file.file_key);
    } catch (err) {
      console.error('Error deleting from R2:', err);
    }
  }
  let marked = [];
  if (counted && file.source === 'uploaded' && file.created_at) {
    marked = await import('../models/UsageMark.js')
      .then((m) => m.recordUsageMarks([{ kind: 'upload', who: String(userId), at: file.created_at, key: String(file._id) }]))
      .catch((err) => { console.error('Error writing the upload mark:', err?.message || err); return []; });
  }
  try {
    await AiLibraryFile.deleteOne({ _id: file._id });
  } catch (err) {
    if (marked.length) await import('../models/UsageMark.js').then((m) => m.forgetUsageMarks('upload', marked)).catch(() => {});
    throw err;
  }
  await AiLibraryAlbum.updateMany({ user_id: userId }, { $pull: { file_ids: file._id } }).catch(() => {});
  // (its share link goes with it: it would open nothing)
  await dropLibraryShares([file._id]);
  // (a file in the Trash deleted for good: the AI-made file's own object on the CDN bucket goes too, once its
  // record is gone)
  await deleteAiMadeObjects([file]);

  let quota = await UserStorageQuota.findOne({ user_id: userId });
  if (quota) {
    quota.used_bytes = Math.max(0, quota.used_bytes - (file.size_bytes || 0));
    quota.updated_at = new Date();
    await quota.save();
  }
}

// The key of a file the chat's attach button uploaded (ai-chat.controller.js uploadChatImage)
const CHAT_UPLOAD_KEY = /^ai-chat-uploads\/[^/]+$/;
/**
 * The real size of the files a chat message carries (owner, 2026-12-04). A file attached in the chat is uploaded
 * straight to storage (POST /api/ai/upload gives the app a link to put it at), so the plan's largest file was only
 * ever checked against the size the app stated, and the Library kept that stated size as the file's size. Here, the
 * first time a message carries such a file, storage is asked how big the object really is (a HEAD request, nothing is
 * downloaded) and services/plan-limits.service.js realSizeDecision says what follows:
 *   - bigger than the plan's largest upload: the object and its Library row are deleted and the message is refused
 *     with the sentence the upload check gives for a file that is too large;
 *   - another size than the one kept: the Library row gets the real size, so the Library's storage counts what is
 *     really there;
 *   - storage does not answer (or has no such object yet): the file goes through as before, and is asked about
 *     again the next time a message carries it.
 * A file is asked about once: its row then has size_checked_at. Only the sender's own files made by the chat's attach
 * button (key "ai-chat-uploads/...") are looked at: a Library page upload goes through this server, which measures it.
 * `urls`: the links the message carries. Returns { ok: true } or { ok: false, status: 413, error, code: "plan_limit",
 * reason: "file_size", plan }. Anything that fails here lets the message through (a check that fails never blocks the person).
 */
export async function checkRealSizes(user, urls) {
  const userId = user?._id;
  const keys = [...new Set((Array.isArray(urls) ? urls : []).map((u) => {
    try { return /^https?:\/\//i.test(u) ? decodeURIComponent(new URL(u).pathname.replace(/^\/+/, '')) : ''; } catch { return ''; }
  }).filter((k) => CHAT_UPLOAD_KEY.test(k)))];
  if (!userId || !keys.length) return { ok: true };
  await countLateArrivals(userId, keys);
  try {
    const rows = await AiLibraryFile.find({ user_id: userId, source: 'uploaded', file_key: { $in: keys }, size_checked_at: null })
      .select('file_key size_bytes source created_at').lean();
    if (!rows.length) return { ok: true };
    const [{ planOf, realSizeDecision }, { r2ObjectSize }] = await Promise.all([import('../services/plan-limits.service.js'), import('../config/r2Client.js')]);
    const plan = await planOf(user).catch(() => null);
    const sizes = await Promise.all(rows.map((row) => r2ObjectSize(row.file_key).catch(() => null)));
    let refusal = null;
    let changed = false;
    for (const [i, row] of rows.entries()) {
      const decision = realSizeDecision(plan, row.size_bytes, sizes[i]);
      if (decision.action === 'unknown') continue;
      if (decision.action === 'refuse') {
        await deleteForGood(row, userId, { counted: false });
        changed = true;
        refusal = refusal || { ok: false, status: 413, error: decision.error, code: 'plan_limit', reason: 'file_size', plan: plan.key };
        continue;
      }
      const set = { size_checked_at: new Date() };
      if (decision.action === 'resize') {
        set.size_bytes = decision.size;
        changed = true;
        // (the old per-user counter follows the real size too)
        await UserStorageQuota.updateOne({ user_id: userId }, { $inc: { used_bytes: decision.size - (row.size_bytes || 0) }, $set: { updated_at: new Date() } }).catch(() => {});
      }
      await AiLibraryFile.updateOne({ _id: row._id }, { $set: set });
    }
    if (changed) libraryChanged(userId);
    return refusal || { ok: true };
  } catch (err) {
    console.error('Error in checkRealSizes:', err);
    return { ok: true };
  }
}

// ── An attached file that never reached storage is not an upload (owner, 2026-12-08) ──
// A file attached in the chat gets its Library row when the app asks for the upload link (ai-chat.controller.js
// uploadChatImage), before a byte is sent, and the plan's "files you can upload" counts those rows. When the sending
// then broke (the connection dropped, the app was closed), the row stayed: a file that was never uploaded used one of
// the plan's places and showed in the Library as a file that opens nothing. Storage is the one that knows, so it is
// asked:
//   - the app says an upload did not go through (POST /api/ai/upload/not-sent, uploadNotSent below);
//   - an app that could not say so (closed in the middle, or an older version): the person's unsettled rows are asked
//     about when the plan's window would refuse them (dropUploadsThatNeverArrived below), once the file can no longer
//     be on its way.
// How long after the link was given a file can still be on its way: the link lives an hour, and a big file begun in
// its last minutes is given half an hour more to finish.
const UPLOAD_ON_ITS_WAY_MS = 90 * 60 * 1000;
// (storage is asked about this many files at a time, and about this many in one go)
const ARRIVALS_AT_ONCE = 20;
const ARRIVALS_IN_ONE_GO = 100;

/**
 * Asks storage whether these attached files are really there and settles each row:
 *   there      the row gets arrived_at and is never asked about again
 *   not there  the row is taken away without being counted (it is as if the upload had never been asked for), and an
 *              "upload_gone" mark keeps its key: should a message carry that very file later and storage have it then
 *              (the link was used after all), it is counted as the upload it was (countLateArrivals below)
 *   not known  (storage did not answer) nothing changes: a file is never taken away on a guess
 * rows: the person's own rows made by the chat's attach button. Resolves how many rows were taken away.
 */
async function settleArrivals(userId, rows) {
  if (!userId || !rows?.length) return 0;
  const [{ r2ObjectExists }, { recordUsageMarks, forgetUsageMarks }] = await Promise.all([import('../config/r2Client.js'), import('../models/UsageMark.js')]);
  if (typeof r2ObjectExists !== 'function') return 0;
  let removed = 0;
  for (let i = 0; i < rows.length; i += ARRIVALS_AT_ONCE) {
    const batch = rows.slice(i, i + ARRIVALS_AT_ONCE);
    const there = await Promise.all(batch.map((row) => r2ObjectExists(row.file_key).catch(() => null)));
    // (storage is not answering: the rest is left for another time)
    if (there.every((t) => t === null)) break;
    for (const [j, row] of batch.entries()) {
      if (there[j] === true) {
        await AiLibraryFile.updateOne({ _id: row._id }, { $set: { arrived_at: new Date() } }).catch(() => {});
        continue;
      }
      if (there[j] !== false) continue;
      await recordUsageMarks([{ kind: 'upload_gone', who: String(userId), at: row.created_at || new Date(), key: row.file_key }]);
      try {
        await deleteForGood(row, userId, { counted: false });
        removed += 1;
      } catch (err) {
        // (the row is still there and still counted: nothing is remembered about it)
        await forgetUsageMarks('upload_gone', [row.file_key]);
        console.error('Error taking away an upload that never arrived:', err?.message || err);
      }
    }
  }
  if (removed) libraryChanged(userId);
  return removed;
}

/**
 * The person's attached files that never arrived are taken away uncounted: the rows since `since` (the start of the
 * plan's upload window) that nobody settled yet and whose file can no longer be on its way. Asked by the plan's upload
 * check when it would refuse (services/plan-limits.service.js checkUploadAllowed), so nobody is locked out by files
 * that were never uploaded. Resolves how many rows were taken away. Never throws.
 */
export async function dropUploadsThatNeverArrived(userId, since) {
  if (!userId) return 0;
  try {
    const rows = await AiLibraryFile.find({
      user_id: userId, source: 'uploaded', arrived_at: null, size_checked_at: null, file_key: /^ai-chat-uploads\//,
      created_at: { $gte: new Date(since || 0), $lte: new Date(Date.now() - UPLOAD_ON_ITS_WAY_MS) },
    }).select('file_key size_bytes source created_at').limit(ARRIVALS_IN_ONE_GO).lean();
    return await settleArrivals(userId, rows);
  } catch (err) {
    console.error('Error in dropUploadsThatNeverArrived:', err?.message || err);
    return 0;
  }
}

/**
 * A file that was taken away as never arrived ("upload_gone") and that a message carries after all: when storage has
 * it now, it is counted as the upload it was (an upload mark dated when it was asked for), so saying "it was not sent"
 * and then using the link anyway is never a way around the plan's count. Never throws.
 */
async function countLateArrivals(userId, keys) {
  try {
    const { default: UsageMark, recordUsageMarks, forgetUsageMarks } = await import('../models/UsageMark.js');
    const gone = await UsageMark.find({ kind: 'upload_gone', who: String(userId), key: { $in: keys } }).select('key at').lean();
    if (!gone.length) return;
    const { r2ObjectExists } = await import('../config/r2Client.js');
    if (typeof r2ObjectExists !== 'function') return;
    for (const mark of gone) {
      if ((await r2ObjectExists(mark.key).catch(() => null)) !== true) continue;
      await recordUsageMarks([{ kind: 'upload', who: String(userId), at: mark.at, key: `late:${mark.key}` }]);
      await forgetUsageMarks('upload_gone', [mark.key]);
    }
  } catch (err) {
    console.error('Error in countLateArrivals:', err?.message || err);
  }
}

/**
 * POST /api/ai/upload/not-sent { url } (or { fileKey }): the app says an attached file's upload did not go through
 * (the connection dropped, it was stopped). Storage is asked: a file that is not there loses its row uncounted, one
 * that is there after all stays and counts. Answers { ok: true, counted }: whether the file still counts as an upload.
 */
export const uploadNotSent = async (req, res) => {
  try {
    const userId = req.user?._id;
    const given = String(req.body?.url || req.body?.publicUrl || req.body?.fileKey || '');
    let key = '';
    try { key = /^https?:\/\//i.test(given) ? decodeURIComponent(new URL(given).pathname.replace(/^\/+/, '')) : given; } catch { key = ''; }
    if (!userId || !CHAT_UPLOAD_KEY.test(key)) return res.status(400).json({ error: 'No such upload' });
    const row = await AiLibraryFile.findOne({ user_id: userId, source: 'uploaded', file_key: key }).select('file_key size_bytes source created_at').lean();
    const removed = row ? await settleArrivals(userId, [row]) : 0;
    return res.status(200).json({ ok: true, counted: !!row && !removed });
  } catch (error) {
    console.error('Error in uploadNotSent:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

export const deleteFromLibrary = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user._id;

    const file = await AiLibraryFile.findOne({ _id: id, user_id: userId });
    if (!file) return res.status(404).json({ error: 'File not found' });

    // An AI-generated file goes to the Trash first (restorable for 30 days); deleting it from the Trash, or deleting a
    // file the user uploaded, deletes it for good
    if (file.source === 'generated' && !file.deleted_at) {
      file.deleted_at = new Date();
      await file.save();
      libraryChanged(userId);
      return res.status(200).json({ success: true, trashed: true, quota: await libraryStorageFor(req.user) });
    }

    await deleteForGood(file, userId);

    try {
      getIO().to(userId.toString()).emit("ai_library_updated");
    } catch (err) {
      console.error("Failed to emit socket event:", err);
    }

    return res.status(200).json({ success: true, quota: await libraryStorageFor(req.user) });
  } catch (error) {
    console.error('Error in deleteFromLibrary:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// POST /api/ai/library/:id/restore: a file in the Trash goes back to the Library
export const restoreFromTrash = async (req, res) => {
  try {
    const userId = req.user._id;
    const file = await AiLibraryFile.findOneAndUpdate({ _id: req.params.id, user_id: userId, ...inTrash }, { $set: { deleted_at: null } }, { new: true });
    if (!file) return res.status(404).json({ error: 'This file is no longer in the Trash' });
    libraryChanged(userId);
    return res.status(200).json({ success: true, file, quota: await libraryStorageFor(req.user) });
  } catch (error) {
    console.error('Error in restoreFromTrash:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// DELETE /api/ai/library/trash: every file in the Trash is deleted for good
export const emptyTrash = async (req, res) => {
  try {
    const userId = req.user._id;
    const deletedCount = await deleteTrashed({ user_id: userId, ...inTrash });
    libraryChanged(userId);
    return res.status(200).json({ success: true, deleted: deletedCount || 0, quota: await libraryStorageFor(req.user) });
  } catch (error) {
    console.error('Error in emptyTrash:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// POST /api/ai/library/:id/favorite: star / unstar a file. Body is optional ({ is_favorite: true|false } sets it; without it
// the star is toggled). Responds { is_favorite }.
export const toggleFavorite = async (req, res) => {
  try {
    const userId = req.user._id;
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'File not found' });
    const file = await AiLibraryFile.findOne({ _id: req.params.id, user_id: userId, deleted_at: null });
    if (!file) return res.status(404).json({ error: 'File not found' });
    file.is_favorite = typeof req.body?.is_favorite === 'boolean' ? req.body.is_favorite : !file.is_favorite;
    await file.save();
    libraryChanged(userId);
    return res.status(200).json({ is_favorite: file.is_favorite });
  } catch (error) {
    console.error('Error in toggleFavorite:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// GET /api/ai/library/:id/content: the user's own file, streamed through the server, so the page can read it
// (PDF first-page previews need the bytes, and the CDN sends no CORS headers). Only the owner's files; no other URLs.
const PREVIEW_MAX_BYTES = 60 * 1024 * 1024;
export const getFileContent = async (req, res) => {
  try {
    const userId = req.user._id;
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'File not found' });
    const file = await AiLibraryFile.findOne({ _id: req.params.id, user_id: userId }).select('cdn_url mime_type size_bytes original_name').lean();
    if (!file || !/^https:\/\//i.test(file.cdn_url || '')) return res.status(404).json({ error: 'File not found' });
    // ?download=1: the Library's Download button (a real file download, any size, saved under its own name)
    const asDownload = req.query.download === '1';
    if (!asDownload && file.size_bytes && file.size_bytes > PREVIEW_MAX_BYTES) return res.status(413).json({ error: 'File too large to preview' });
    if (asDownload) {
      const name = String(file.original_name || 'file').replace(/[\r\n"]/g, '');
      res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    }
    const upstream = await fetch(file.cdn_url, { redirect: 'error' });
    if (!upstream.ok || !upstream.body) return res.status(502).json({ error: 'Could not read the file' });
    res.setHeader('Content-Type', file.mime_type || upstream.headers.get('content-type') || 'application/octet-stream');
    const len = upstream.headers.get('content-length');
    if (len) res.setHeader('Content-Length', len);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    const { Readable } = await import('stream');
    Readable.fromWeb(upstream.body).pipe(res);
  } catch (error) {
    console.error('Error in getFileContent:', error);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
};

// GET /api/ai/library/by-url/content?url=<the file's link>: the same as /:id/content, found by the file's link (owner,
// 2026-11-30: a PDF the AI made opened in the Studio pane but couldn't be shown on the website, because
// cdn.classgrid.in lets no page read a file directly). Only one of the person's own Library files; any other link is
// "not found".
export const getFileContentByUrl = async (req, res) => {
  try {
    const url = String(req.query.url || '');
    if (!/^https:\/\//i.test(url) || url.length > 2000) return res.status(404).json({ error: 'File not found' });
    // (the link as written in an answer can differ only in letter case or encoding from the one saved)
    const plain = (() => { try { return decodeURI(url); } catch { return url; } })();
    const same = new RegExp(`^${plain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    const file = await AiLibraryFile.findOne({ user_id: req.user._id, cdn_url: url }).select('_id').lean()
      || await AiLibraryFile.findOne({ user_id: req.user._id, cdn_url: { $in: [plain, encodeURI(plain)] } }).select('_id').lean()
      || await AiLibraryFile.findOne({ user_id: req.user._id, cdn_url: same }).select('_id').lean();
    if (!file) return res.status(404).json({ error: 'File not found' });
    req.params.id = String(file._id);
    return getFileContent(req, res);
  } catch (error) {
    console.error('Error in getFileContentByUrl:', error);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
};

// PATCH /api/ai/library/:id: the viewer's Info panel saves a file's description and tags, and Rename its name.
// Body: { description?: string, tags?: string[], name?: string }. Responds { description, tags, original_name }.
// A name keeps the file's own ending (utils/library-file-name.js); a name with nothing usable in it is refused.
export const updateFileDetails = async (req, res) => {
  try {
    const userId = req.user._id;
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'File not found' });
    const file = await AiLibraryFile.findOne({ _id: req.params.id, user_id: userId, deleted_at: null });
    if (!file) return res.status(404).json({ error: 'File not found' });
    if (req.body?.name !== undefined) {
      const name = renamedFileName(req.body.name, file.original_name);
      if (!name) return res.status(400).json({ error: 'Type a name for the file' });
      file.original_name = name;
    }
    if (typeof req.body?.description === 'string') file.description = req.body.description.slice(0, 2000);
    if (Array.isArray(req.body?.tags)) {
      const seen = new Set();
      file.tags = req.body.tags
        .filter((t) => typeof t === 'string')
        .map((t) => t.trim().slice(0, 40))
        .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
        .slice(0, 30);
    }
    await file.save();
    libraryChanged(userId);
    return res.status(200).json({ description: file.description, tags: file.tags, original_name: file.original_name });
  } catch (error) {
    console.error('Error in updateFileDetails:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// ───────────── Albums ─────────────
const liveFiles = (userId, ids) => ({ _id: { $in: ids }, user_id: userId, deleted_at: null });

function cleanAlbumName(v) {
  const name = typeof v === 'string' ? v.trim().slice(0, 100) : '';
  return name || null;
}

// The album's icon: a short name from the app's icon list ('' = none)
function cleanAlbumIcon(v) {
  return typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : '';
}

// ids from a request body ({ file_ids: [...] }): valid, unique ObjectIds
function idsFromBody(body) {
  const raw = Array.isArray(body?.file_ids) ? body.file_ids : [];
  return [...new Set(raw.map(String).filter((x) => mongoose.isValidObjectId(x)))];
}

async function findAlbum(req) {
  if (!mongoose.isValidObjectId(req.params.albumId)) return null;
  return AiLibraryAlbum.findOne({ _id: req.params.albumId, user_id: req.user._id });
}

// The album as the client sees it: file_count (files still in the Library, not in the Trash) and cover_url
async function albumsView(userId, albums) {
  const allIds = albums.flatMap((a) => a.file_ids);
  const files = allIds.length
    ? await AiLibraryFile.find(liveFiles(userId, allIds)).select('cdn_url thumbnail_url file_type created_at').lean()
    : [];
  const byId = new Map(files.map((f) => [String(f._id), f]));
  return albums.map((a) => {
    const live = a.file_ids.map((i) => byId.get(String(i))).filter(Boolean);
    let cover = a.cover ? byId.get(String(a.cover)) : null;
    if (!cover) {
      const newest = (list) => list.reduce((best, f) => (!best || f.created_at > best.created_at ? f : best), null);
      cover = newest(live.filter((f) => f.file_type === 'image')) || newest(live);
    }
    return {
      _id: a._id,
      name: a.name,
      icon: a.icon || '',
      // (the ids of the files in it that are still in the Library, so the app can show them: before, only the count
      // was sent and an opened album always looked empty)
      file_ids: live.map((f) => f._id),
      file_count: live.length,
      cover_id: cover ? cover._id : null,
      cover_url: cover ? (cover.thumbnail_url || cover.cdn_url) : null,
      created_at: a.created_at,
      updated_at: a.updated_at
    };
  });
}

// POST /api/ai/library/albums  { name, file_ids? }  ->  201 { album }
export const createAlbum = async (req, res) => {
  try {
    const userId = req.user._id;
    const name = cleanAlbumName(req.body?.name);
    if (!name) return res.status(400).json({ error: 'Album name is required' });
    const ids = idsFromBody(req.body);
    const owned = ids.length ? await AiLibraryFile.find(liveFiles(userId, ids)).select('_id').lean() : [];
    const album = await AiLibraryAlbum.create({ user_id: userId, name, icon: cleanAlbumIcon(req.body?.icon), file_ids: owned.map((f) => f._id) });
    return res.status(201).json({ album: (await albumsView(userId, [album]))[0] });
  } catch (error) {
    console.error('Error in createAlbum:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// GET /api/ai/library/albums  ->  { albums: [{ _id, name, file_count, cover_url, cover_id, created_at, updated_at }] }
export const listAlbums = async (req, res) => {
  try {
    const userId = req.user._id;
    const albums = await AiLibraryAlbum.find({ user_id: userId }).sort({ updated_at: -1 }).lean();
    return res.status(200).json({ albums: await albumsView(userId, albums) });
  } catch (error) {
    console.error('Error in listAlbums:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// GET /api/ai/library/albums/:albumId  ->  { album, files }  (files: same shape as the list endpoint, newest first)
export const getAlbum = async (req, res) => {
  try {
    const userId = req.user._id;
    const album = await findAlbum(req);
    if (!album) return res.status(404).json({ error: 'Album not found' });
    const files = await AiLibraryFile.find(liveFiles(userId, album.file_ids)).sort({ created_at: -1 });
    return res.status(200).json({ album: (await albumsView(userId, [album]))[0], files });
  } catch (error) {
    console.error('Error in getAlbum:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// PATCH /api/ai/library/albums/:albumId  { name?, cover? (a file id in the album, or null) }  ->  { album }
export const renameAlbum = async (req, res) => {
  try {
    const userId = req.user._id;
    const album = await findAlbum(req);
    if (!album) return res.status(404).json({ error: 'Album not found' });
    if (req.body && 'name' in req.body) {
      const name = cleanAlbumName(req.body.name);
      if (!name) return res.status(400).json({ error: 'Album name is required' });
      album.name = name;
    }
    if (req.body && 'icon' in req.body) album.icon = cleanAlbumIcon(req.body.icon);
    if (req.body && 'cover' in req.body) {
      const c = req.body.cover;
      if (c === null) album.cover = null;
      else if (mongoose.isValidObjectId(c) && album.file_ids.some((i) => String(i) === String(c))) album.cover = c;
      else return res.status(400).json({ error: 'Cover must be a file in the album' });
    }
    album.updated_at = new Date();
    await album.save();
    return res.status(200).json({ album: (await albumsView(userId, [album]))[0] });
  } catch (error) {
    console.error('Error in renameAlbum:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// DELETE /api/ai/library/albums/:albumId  ->  { success: true }  (the files stay in the Library)
export const deleteAlbum = async (req, res) => {
  try {
    const album = await findAlbum(req);
    if (!album) return res.status(404).json({ error: 'Album not found' });
    await AiLibraryAlbum.deleteOne({ _id: album._id });
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Error in deleteAlbum:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// POST /api/ai/library/albums/:albumId/files  { file_ids: [...] }  ->  { album, added }
export const addFilesToAlbum = async (req, res) => {
  try {
    const userId = req.user._id;
    const album = await findAlbum(req);
    if (!album) return res.status(404).json({ error: 'Album not found' });
    const ids = idsFromBody(req.body);
    if (!ids.length) return res.status(400).json({ error: 'file_ids is required' });
    const owned = await AiLibraryFile.find(liveFiles(userId, ids)).select('_id').lean();
    const have = new Set(album.file_ids.map(String));
    const fresh = owned.map((f) => f._id).filter((i) => !have.has(String(i)));
    if (fresh.length) {
      album.file_ids.push(...fresh);
      album.updated_at = new Date();
      await album.save();
    }
    return res.status(200).json({ album: (await albumsView(userId, [album]))[0], added: fresh.length });
  } catch (error) {
    console.error('Error in addFilesToAlbum:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// DELETE /api/ai/library/albums/:albumId/files  { file_ids: [...] }  ->  { album, removed }  (the files stay in the Library)
export const removeFilesFromAlbum = async (req, res) => {
  try {
    const userId = req.user._id;
    const album = await findAlbum(req);
    if (!album) return res.status(404).json({ error: 'Album not found' });
    const ids = idsFromBody(req.body);
    if (!ids.length) return res.status(400).json({ error: 'file_ids is required' });
    const drop = new Set(ids);
    const before = album.file_ids.length;
    album.file_ids = album.file_ids.filter((i) => !drop.has(String(i)));
    if (album.cover && drop.has(String(album.cover))) album.cover = null;
    album.updated_at = new Date();
    await album.save();
    return res.status(200).json({ album: (await albumsView(userId, [album]))[0], removed: before - album.file_ids.length });
  } catch (error) {
    console.error('Error in removeFilesFromAlbum:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// ───────────── This PC folders ("Add a folder") ─────────────
const folderView = (f) => ({ _id: f._id, name: f.name, created_at: f.created_at, updated_at: f.updated_at });

// GET /api/ai/library/folders  ->  { folders: [{ _id, name, created_at, updated_at }] }  (oldest first)
export const listFolders = async (req, res) => {
  try {
    const folders = await AiLibraryFolder.find({ user_id: req.user._id }).sort({ created_at: 1 }).lean();
    return res.status(200).json({ folders: folders.map(folderView) });
  } catch (error) {
    console.error('Error in listFolders:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// POST /api/ai/library/folders  { name }  ->  201 { folder }  (a folder of the same name, any case, is used as it is:
// 200 { folder, existing: true }, so adding to "Holiday" again puts the files in the same folder)
export const createFolder = async (req, res) => {
  try {
    const userId = req.user._id;
    const name = cleanAlbumName(req.body?.name);
    if (!name) return res.status(400).json({ error: 'Folder name is required' });
    const same = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    const existing = await AiLibraryFolder.findOne({ user_id: userId, name: same });
    if (existing) return res.status(200).json({ folder: folderView(existing), existing: true });
    const folder = await AiLibraryFolder.create({ user_id: userId, name });
    libraryChanged(userId);
    return res.status(201).json({ folder: folderView(folder) });
  } catch (error) {
    console.error('Error in createFolder:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

export const getQuota = async (req, res) => {
  try {
    const userId = req.user._id;
    return res.status(200).json(await libraryStorageFor(req.user));
  } catch (error) {
    console.error('Error in getQuota:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};
