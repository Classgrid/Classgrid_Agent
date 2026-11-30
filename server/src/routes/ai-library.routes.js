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
import express from 'express';
import { isAuthenticated } from '../middleware/auth.middleware.js';
import multer from 'multer';
import { uploadToLibrary, getLibrary, deleteFromLibrary, getQuota, restoreFromTrash, emptyTrash, toggleFavorite, createAlbum, listAlbums, getAlbum, renameAlbum, deleteAlbum, addFilesToAlbum, removeFilesFromAlbum, getFileContent, updateFileDetails, listFolders, createFolder, getFileContentByUrl } from '../controllers/ai-library.controller.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024 } }); // 200MB per file
const router = express.Router();

router.post('/upload', isAuthenticated, upload.single('file'), uploadToLibrary);
router.get('/', isAuthenticated, getLibrary);
// (before /:id, so "trash", "albums" and "quota" are never taken for a file id)
router.delete('/trash', isAuthenticated, emptyTrash);
router.get('/quota', isAuthenticated, getQuota);
router.get('/by-url/content', isAuthenticated, getFileContentByUrl);
router.get('/folders', isAuthenticated, listFolders);
router.post('/folders', isAuthenticated, createFolder);
router.get('/albums', isAuthenticated, listAlbums);
router.post('/albums', isAuthenticated, createAlbum);
router.get('/albums/:albumId', isAuthenticated, getAlbum);
router.patch('/albums/:albumId', isAuthenticated, renameAlbum);
router.delete('/albums/:albumId', isAuthenticated, deleteAlbum);
router.post('/albums/:albumId/files', isAuthenticated, addFilesToAlbum);
router.delete('/albums/:albumId/files', isAuthenticated, removeFilesFromAlbum);
router.get('/:id/content', isAuthenticated, getFileContent);
router.post('/:id/favorite', isAuthenticated, toggleFavorite);
router.patch('/:id', isAuthenticated, updateFileDetails);
router.post('/:id/restore', isAuthenticated, restoreFromTrash);
router.delete('/:id', isAuthenticated, deleteFromLibrary);

export default router;
