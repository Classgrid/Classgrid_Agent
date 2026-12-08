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
import mongoose from 'mongoose';

const aiLibraryFileSchema = new mongoose.Schema({
  user_email: { type: String, required: true },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  organization_id: { type: String },
  original_name: { type: String, required: true },
  file_key: { type: String }, // R2 key or null for generated
  cdn_url: { type: String, required: true },
  mime_type: { type: String },
  file_type: { type: String, enum: ['image', 'video', 'pdf', 'pptx', 'doc', 'audio', 'other'], default: 'other' },
  size_bytes: { type: Number, default: 0 },
  // When the file's real size was read from storage (owner, 2026-12-04). A file attached in the chat is uploaded
  // straight to storage, so size_bytes starts as the size the app stated; the first time a message carries the file
  // the real size is read and kept (controllers/ai-library.controller.js checkRealSizes). null = not read yet.
  size_checked_at: { type: Date, default: null },
  // When storage was seen to hold the file (owner, 2026-12-08). A file attached in the chat gets its row when the app
  // asks for the upload link, before a byte is sent: when the sending then broke, the row stayed and was counted as an
  // upload. Storage is asked whether the file is there (controllers/ai-library.controller.js settleArrivals): a file
  // that is there gets this date and is never asked about again, one that is not there loses its row uncounted.
  // null = not asked yet.
  arrived_at: { type: Date, default: null },
  source: { type: String, enum: ['uploaded', 'generated'], default: 'uploaded' },
  // The This PC folder it was added into with "Add a folder" (AiLibraryFolder); null = under Uploaded
  folder_id: { type: mongoose.Schema.Types.ObjectId, ref: 'AiLibraryFolder', default: null },
  thumbnail_url: { type: String },
  created_at: { type: Date, default: Date.now },
  // In the Trash since (an AI-generated file only: owner, 2026-11-19, "trash only for AI-generated files; a file you
  // uploaded is deleted right away"). It can be restored for 30 days, then it is deleted for good. null = not deleted.
  deleted_at: { type: Date, default: null },
  // Photos-style Library: starred files, and the image's pixel size (saved at upload; older files have none)
  is_favorite: { type: Boolean, default: false },
  width: { type: Number, default: null },
  height: { type: Number, default: null },
  // Info panel: the file's description and tags (set by the user)
  description: { type: String, default: '', maxlength: 2000 },
  tags: { type: [String], default: [] }
});

export default mongoose.model('AiLibraryFile', aiLibraryFileSchema);
