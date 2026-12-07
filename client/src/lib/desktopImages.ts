// Desktop app only: a chat picture goes to the AI inside the chat request (a data: URL), like Claude Code does, and
// is never uploaded to storage. The server keeps only a placeholder in the chat:
//   desktop-image:<id>/<name> (sent from the desktop app, not stored)
// so the picture itself is kept on this computer (IndexedDB) and shown again from here, also in the offline copy of
// the chat. <id> is the first 16 hex characters of the SHA-256 of the data URL; the server works it out the same
// way (server/src/utils/inline-images.js). On the website pictures are uploaded as before; the one thing here that
// runs there too is making a big picture small before it is uploaded (smallCopyForAi, with shrinkForAi).
import { onDesktop } from "@/features/superadmin/utils/projectCopies";

// The largest picture the AI models are handed: 3.75 MB. The number is the server's (MAX_IMAGE_BYTES in
// server/src/services/llm-stream-anthropic.js and bedrock.service.js, MAX_MODEL_IMAGE_BYTES in
// server/src/utils/inline-images.js): the models take 5 MB of base64, which is 3.75 MB of picture. A picture is made
// small before it is sent (shrinkForAi below); one still over this after that is uploaded like any other file.
export const AI_IMAGE_MAX_BYTES = Math.floor(3.75 * 1024 * 1024);
// Only the picture types the AI models read; other pictures (HEIC, SVG, BMP...) are uploaded as before
const INLINE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const PREFIX = "desktop-image:";
const NOTE = " (sent from the desktop app, not stored)";
/** mimeType given to a placeholder whose picture isn't on this computer: shown as a chip, not as a broken image */
export const LOCAL_IMAGE_MISSING = "application/x-classgrid-local-image";

/**
 * A file the desktop app sends inside the chat request instead of uploading it: a picture of any size the plan allows
 * (the chat box has already left out a file over the plan's size). There was a fixed 5 MB here: a bigger picture was
 * uploaded as it was, and the AI models, which are handed pictures up to AI_IMAGE_MAX_BYTES, answered without seeing
 * it (owner, 2026-12-08). The picture is made small on this computer first (shrinkForAi), so its size before that
 * does not matter here.
 */
export const sendsInline = (file: { type?: string; size?: number }) =>
  onDesktop() && INLINE_TYPES.has(String(file.type || "").toLowerCase()) && Number(file.size) > 0;

// The picture is made small on this computer before it goes into the request: a full-screen PNG screenshot is 1-3 MB
// and took 10-15 s each to send on the owner's connection (two of them: 29 s before the server saw the message,
// 2026-11-10). The AI models read a picture at most 1568 px on its long side anyway, so it is scaled to that and saved
// as JPEG; 1-3 MB becomes 100-250 KB with the text still sharp. GIFs (animated) and pictures that don't get smaller
// stay as they are. The flow is unchanged: the picture still goes inside the request and is never uploaded first.
export const AI_IMAGE_MAX_SIDE = 1568;
export const AI_IMAGE_QUALITY = 0.85;
export async function shrinkForAi(file: File | Blob, maxSide = AI_IMAGE_MAX_SIDE, quality = AI_IMAGE_QUALITY): Promise<{ blob: Blob; converted: boolean }> {
  const type = String(file.type || "").toLowerCase();
  if (type === "image/gif" || typeof createImageBitmap !== "function") return { blob: file, converted: false };
  let bmp: ImageBitmap | null = null;
  try {
    bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { blob: file, converted: false };
    ctx.fillStyle = "#ffffff"; // (a transparent PNG gets a white background, not a black one)
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (out && out.size > 0 && out.size < file.size) return { blob: out, converted: true };
    return { blob: file, converted: false };
  } catch {
    return { blob: file, converted: false };
  } finally {
    bmp?.close?.();
  }
}

// A picture that is UPLOADED (every picture on the website; in the desktop app one that did not go inside the
// request) and is over AI_IMAGE_MAX_BYTES: the AI models are not handed it, so the AI answered without seeing it and
// view_image said "FAILED: the image is 6.2 MB; the limit is 3.75 MB" (owner, 2026-12-08, a 6.2 MB JPG on the website
// and in the desktop app). It is redrawn small on this computer (shrinkForAi) and the small copy is what is uploaded.
// Longest side and JPEG quality to try, in order, until it fits: the first is shrinkForAi's own, which nearly always
// fits; the next two are the steps the desktop app's own tools use (desktop/picture.js).
const SMALL_COPY_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const SMALL_COPY_STEPS: [number, number][] = [[AI_IMAGE_MAX_SIDE, AI_IMAGE_QUALITY], [1200, 0.72], [900, 0.65]];
/**
 * The small copy (a JPEG) of a picture too big for the AI models, or null when the file is to be uploaded as it is:
 * it is not over AI_IMAGE_MAX_BYTES, it is not a PNG, JPEG or WebP picture (a GIF is not redrawn), it cannot be
 * redrawn here (a broken file), or it does not fit even at the smallest step.
 */
export async function smallCopyForAi(file: File | Blob): Promise<Blob | null> {
  if (!SMALL_COPY_TYPES.has(String(file.type || "").toLowerCase()) || !(Number(file.size) > AI_IMAGE_MAX_BYTES)) return null;
  for (const [maxSide, quality] of SMALL_COPY_STEPS) {
    const { blob, converted } = await shrinkForAi(file, maxSide, quality);
    if (!converted) return null;
    if (blob.size <= AI_IMAGE_MAX_BYTES) return blob;
  }
  return null;
}
/** The name of a picture saved as JPEG by shrinkForAi: the same name with a .jpg ending */
export const jpegName = (name: string) => (name || "image").replace(/\.[a-z0-9]{2,5}$/i, "") + ".jpg";

export const readAsDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(r.error || new Error("Could not read the file"));
    r.readAsDataURL(file);
  });

export const isLocalImagePlaceholder = (url: unknown): url is string => typeof url === "string" && url.startsWith(PREFIX);
const idOf = (url: string) => /^desktop-image:([0-9a-f]{16})\//.exec(url)?.[1] || null;
const nameOf = (url: string) => (url.slice(url.indexOf("/") + 1).replace(NOTE, "").trim() || "image");
const MIME_BY_EXT: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

const memory = new Map<string, string>(); // id -> data URL
const looked = new Set<string>(); // ids already looked up on this computer

// ── IndexedDB (kept per computer; the newest MAX_KEPT pictures) ──
const DB_NAME = "classgrid-chat-images";
const STORE = "images";
const MAX_KEPT = 300;
let dbPromise: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const store = req.result.createObjectStore(STORE, { keyPath: "id" });
          store.createIndex("at", "at");
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch { resolve(null); }
    });
  }
  return dbPromise;
}

async function idFor(dataUrl: string): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dataUrl));
    return Array.from(new Uint8Array(digest).slice(0, 8)).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}

/** Keep a picture sent from this computer, so the chat shows it again after the server's copy comes back */
export async function keepLocalImage(dataUrl: string): Promise<void> {
  if (!onDesktop() || !dataUrl.startsWith("data:image/")) return;
  const id = await idFor(dataUrl);
  if (!id) return;
  memory.set(id, dataUrl);
  const d = await db();
  if (!d) return;
  try {
    const tx = d.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    store.put({ id, dataUrl, at: Date.now() });
    const count = store.count();
    count.onsuccess = () => {
      let extra = count.result - MAX_KEPT;
      if (extra <= 0) return;
      const cursor = store.index("at").openKeyCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c || extra-- <= 0) return;
        store.delete(c.primaryKey);
        c.continue();
      };
    };
  } catch { /* storage unavailable: shown as a chip later */ }
}

/** Looks up the pictures of these placeholders on this computer. True when a new one was found */
export async function loadLocalImages(urls: string[]): Promise<boolean> {
  const ids = [...new Set(urls.filter(isLocalImagePlaceholder).map(idOf).filter((id): id is string => !!id && !memory.has(id) && !looked.has(id)))];
  if (ids.length === 0) return false;
  ids.forEach((id) => looked.add(id));
  const d = await db();
  if (!d) return false;
  const found = await Promise.all(ids.map((id) => new Promise<boolean>((resolve) => {
    try {
      const req = d.transaction(STORE, "readonly").objectStore(STORE).get(id);
      req.onsuccess = () => {
        const v = req.result as { dataUrl?: string } | undefined;
        if (v?.dataUrl) { memory.set(id, v.dataUrl); resolve(true); } else resolve(false);
      };
      req.onerror = () => resolve(false);
    } catch { resolve(false); }
  })));
  return found.some(Boolean);
}

/**
 * Attachments as the chat shows them: a placeholder whose picture is on this computer becomes that picture;
 * one that isn't gets LOCAL_IMAGE_MISSING (an "image (only on this PC)" chip). Others are unchanged.
 */
export function showLocalImages<T extends { url: string; name: string; mimeType: string }>(attachments: T[]): T[] {
  if (!attachments.some((a) => isLocalImagePlaceholder(a.url))) return attachments;
  return attachments.map((a) => {
    if (!isLocalImagePlaceholder(a.url)) return a;
    const name = nameOf(a.url);
    const id = idOf(a.url);
    const dataUrl = id ? memory.get(id) : undefined;
    if (dataUrl) return { ...a, url: dataUrl, name, mimeType: /^data:([^;,]+)/.exec(dataUrl)?.[1] || MIME_BY_EXT[name.split(".").pop()?.toLowerCase() || ""] || "image/png" };
    return { ...a, name, mimeType: LOCAL_IMAGE_MISSING };
  });
}
