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
// Streaming chat loop for Claude models on the Anthropic API.
// Same contract as streamChat in llm-stream.js (the Cloudflare / OpenAI-style path, which this file
// does not touch): takes OpenAI-style messages and tools, streams thinking and answer text live,
// runs tool calls with the same duplicate-call guard, and returns { answer, usage, toolsRun }.
//
// Claude specifics:
// - Adaptive thinking with display "summarized" so the reasoning streams to the UI.
// - No temperature: Claude 5.x models reject non-default sampling parameters.
// - Prompt caching: tools and the fixed part of the system prompt are cached; the per-request
//   tail of the system prompt (time, memory, user context) comes after the cache breakpoint.
// - Within one answer the assistant turns are passed back unchanged (thinking blocks included);
//   history from earlier answers is plain text, so no thinking block is ever replayed out of context.
//   "drop_block" makes a prefix mismatch degrade instead of failing the request.

import Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";
import { stopAnswerText } from "../utils/stop-answer.js";
import { StreamChatError, CONTINUE_PROMPT, THINKING_CUT_PROMPT, budgetStopAnswer, makeRepeatGuard, REFUSED_RESULT, MAX_REFUSED_ROUNDS } from "./llm-stream.js";

export const CLAUDE_CHAT_MODELS = new Set([
    "claude-haiku-5-5",
    "claude-sonnet-5-5",
    "claude-opus-5-5",
    "claude-fable-5-1",
    "claude-fable-5-2",
]);

// Models that accept the server-side refusal fallback in its "default" form on the Claude API.
const FALLBACK_MODELS = new Set(["claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2"]);

const DEFAULT_EFFORT = {
    "claude-haiku-5-5": "low",
    "claude-sonnet-5-5": "medium",
    "claude-opus-5-5": "medium",
    "claude-fable-5-1": "medium",
    "claude-fable-5-2": "medium",
};

// Thinking tokens count toward max_tokens, so Claude gets more room than the Cloudflare default -
// but only when the caller's cap (derived from the user's remaining tokens) is already at its normal size.
const MIN_MAX_TOKENS = 32000;
const NORMAL_CALLER_CAP = 8192;

// After a mid-response server-side fallback, blocks before the last `fallback` block belong to the
// model that declined: only its text is kept; its thinking and tool calls are neither run nor re-sent.
function contentAfterFallback(content) {
    let lastFallback = -1;
    content.forEach((b, i) => { if (b.type === "fallback") lastFallback = i; });
    if (lastFallback < 0) return content;
    return [...content.slice(0, lastFallback).filter((b) => b.type === "text"), ...content.slice(lastFallback)];
}

// The key comes from the server's .env, which every deploy writes from the GitHub secret PRODUCTION_ENV
// (deploy-backend.yml): a key changed on the server by hand lasts only until the next push. Change the secret,
// then a deploy runs it in at the next quiet minute (server/scripts/deploy-when-idle.sh).
let client = null;
function getClient() {
    if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2 });
    return client;
}

// The explicit cache markers (tools, the fixed system prompt, the user's text) keep their entries for an hour instead
// of 5 minutes: a message 5-60 minutes after the previous one read nothing from the cache and wrote the whole prompt
// again (14 of 116 Claude requests in one day, 1.15M tokens written, 2026-11-10). The automatic marker on the newest
// message stays at 5 minutes (the API wants the one-hour entries in front of the 5-minute one).
const CACHE_1H = { type: "ephemeral", ttl: "1h" };
// Tools switched on inside the conversation (utils/tool-markers.js): the API's "mid-conversation tool changes"
const TOOL_CHANGES_BETA = "mid-conversation-tool-changes-2026-07-01";
// Keep-alive. The automatic cache point (the rounds of the answer in progress) lasts 5 minutes from the START of the
// request that wrote or read it. A round that writes for longer than that, or whose tools run for longer (a build, a
// wait for the person's "Allow"), let it run out, and the next round read every earlier round of the answer again at
// the write price. So the request last sent is sent again every KEEP_ALIVE_MS with max_tokens 0: it writes nothing,
// answers nothing and costs one cache read, and the entry lives another 5 minutes (checked on the real API,
// 2026-12-02: read everything, wrote 0, 0 output tokens). Only while that is cheaper than letting the entry go:
// a read of the whole prompt each time, against one write of the answer's own rounds (READ_RATE: a cache read's
// price as a share of the input price; a 5-minute write is 1.25).
const KEEP_ALIVE_MS = Number(process.env.CLAUDE_KEEP_ALIVE_MS) || 240000;
const KEEP_ALIVE_MOST = 14; // (about an hour: then the answer's rounds are left to run out)
const READ_RATE = { "claude-haiku-5-5": 0.1, "claude-sonnet-5-5": 0.05, "claude-opus-5-5": 0.05, "claude-fable-5-1": 0.025, "claude-fable-5-2": 0.025 };
// At the cap of pictures in one answer the oldest ones are taken out this many at a time, not one for every new
// picture: taking one out changes an early part of the answer, and the model then reads everything after it again
// (a long browser run past 40 screenshots re-read its whole answer on every step).
const TOOL_IMAGE_DROP_BATCH = 8;
// A stream that goes quiet: the SDK's timeout covers only the wait for the headers, so a stream that stalls after
// message_start would hang for ever (an Opus answer sat 6+ minutes after its first thought with nothing arriving,
// 2026-11-10). The API sends ping events while the model thinks, so a quiet stream is a dead one: it is closed and
// the round is tried again on the same model, twice, before the error goes up (and the answer moves to a fallback).
const STREAM_IDLE_MS = 150000;
const IDLE_RETRIES = 2;
function toSystemBlocks(systemText, cacheBoundary) {
    if (!systemText) return undefined;
    const boundary = Number.isInteger(cacheBoundary) && cacheBoundary > 0 && cacheBoundary < systemText.length
        ? cacheBoundary
        : systemText.length;
    const blocks = [{ type: "text", text: systemText.slice(0, boundary), cache_control: CACHE_1H }];
    const tail = systemText.slice(boundary);
    if (tail.trim()) blocks.push({ type: "text", text: tail });
    return blocks;
}

// The shared system prompt asks every model for inline <think>...</think> reasoning. Claude has native
// thinking, but may still follow that rule, so such spans are routed to the thought stream instead of the
// answer. Tags can be split across chunks, so a possible partial tag is held back until resolved.
function createThinkSplitter(emitText, emitThought) {
    const OPEN = "<think>";
    const CLOSE = "</think>";
    let inThink = false;
    let pending = "";
    const partialTagLength = (str, tag) => {
        for (let len = Math.min(tag.length - 1, str.length); len > 0; len--) {
            if (tag.startsWith(str.slice(-len))) return len;
        }
        return 0;
    };
    return {
        push(piece) {
            pending += piece;
            for (;;) {
                const tag = inThink ? CLOSE : OPEN;
                const emit = inThink ? emitThought : emitText;
                const idx = pending.indexOf(tag);
                if (idx >= 0) {
                    if (idx > 0) emit(pending.slice(0, idx));
                    pending = pending.slice(idx + tag.length);
                    inThink = !inThink;
                    continue;
                }
                const hold = partialTagLength(pending, tag);
                const ready = pending.slice(0, pending.length - hold);
                if (ready) emit(ready);
                pending = pending.slice(pending.length - hold);
                return;
            }
        },
        flush() {
            if (pending) (inThink ? emitThought : emitText)(pending);
            pending = "";
        },
    };
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp"]);

// Limits apply to the base64 that is sent (4/3 of the file size): 5 MB per image, 32 MB per request.
const MAX_IMAGE_BYTES = Math.floor(3.75 * 1024 * 1024);
const MAX_PDF_BYTES = 20 * 1024 * 1024;

// The real image type from the file's first bytes; the browser's mimeType can be wrong or empty.
function sniffImageType(buf) {
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
    if (buf.slice(0, 3).toString("ascii") === "GIF") return "image/gif";
    if (buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "image/webp";
    return null;
}

// Only files from Classgrid's own storage are downloaded, so a user can't make the server fetch arbitrary
// URLs: the Classgrid CDN (CloudFront over S3), the public R2 bucket URL used for chat uploads
// (config/r2Client.js), and the two Classgrid S3 buckets, including signed (presigned) links to them.
const TRUSTED_S3_BUCKETS = [
    { bucket: "erp-classgrid", region: "eu-north-1" },
    { bucket: "classgrid-student-docs-prod", region: "ap-south-1" },
];

function isTrustedAttachmentUrl(url) {
    try {
        const u = new URL(url);
        if (u.protocol !== "https:") return false;
        const trusted = new Set(["cdn.classgrid.in", "pub-96a564393c0440f2bab37ad8bbe92398.r2.dev"]);
        if (process.env.R2_PUBLIC_URL) {
            try { trusted.add(new URL(process.env.R2_PUBLIC_URL.replace(/^["']|["']$/g, "")).hostname); } catch { /* ignore a malformed value */ }
        }
        if (trusted.has(u.hostname)) return true;
        return TRUSTED_S3_BUCKETS.some(({ bucket, region }) =>
            // virtual-hosted style: <bucket>.s3.<region>.amazonaws.com / <bucket>.s3.amazonaws.com
            u.hostname === `${bucket}.s3.${region}.amazonaws.com` || u.hostname === `${bucket}.s3.amazonaws.com` ||
            // path style: s3.<region>.amazonaws.com/<bucket>/...
            ((u.hostname === `s3.${region}.amazonaws.com` || u.hostname === "s3.amazonaws.com") && u.pathname.startsWith(`/${bucket}/`))
        );
    } catch {
        return false;
    }
}

// A picture sent inside the chat request by the desktop app (utils/inline-images.js): already here, nothing to fetch
const DATA_IMAGE_URL = /^data:image\/[a-z0-9.+-]+;base64,/i;
const isDataImageUrl = (url) => typeof url === "string" && DATA_IMAGE_URL.test(url);
// The attachment's bytes: decoded from a data URL, or downloaded from trusted Classgrid storage
async function attachmentBytes(url, signal) {
    if (isDataImageUrl(url)) return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    return fetchTrustedFile(url, signal);
}
// For logs: never the base64 itself
const urlForLog = (url) => (isDataImageUrl(url) ? "inline picture from the desktop app" : String(url).slice(0, 80));

function nativeAttachmentKind(a) {
    const type = String(a?.mimeType || "").toLowerCase();
    if (isDataImageUrl(a?.url)) return "image"; // the bytes are checked (sniffImageType) before use
    if (!isTrustedAttachmentUrl(typeof a?.url === "string" ? a.url : "")) return null;
    if (IMAGE_TYPES.has(type)) return "image";
    if (type === "application/pdf") return "pdf";
    // Browsers sometimes send no type at all; fall back to the file extension (the bytes are checked later).
    if (!type && /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.url)) return "image";
    if (!type && /\.pdf(\?|$)/i.test(a.url)) return "pdf";
    return null;
}

// Downloads a file from trusted Classgrid storage; redirects are followed by hand, and only to another
// trusted URL. Returns null when the file can't be fetched.
async function fetchTrustedFile(startUrl, signal) {
    const fetchSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000);
    let url = startUrl;
    let res;
    for (let hop = 0; hop < 3; hop++) {
        res = await fetch(url, { signal: fetchSignal, redirect: "manual" });
        if (res.status < 300 || res.status >= 400) break;
        const next = res.headers.get("location");
        const nextUrl = next ? new URL(next, url).toString() : "";
        if (!nextUrl || !isTrustedAttachmentUrl(nextUrl)) { res = null; break; }
        url = nextUrl;
    }
    if (!res || !res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
}

function imageBlockFromBuffer(buf) {
    if (!buf || buf.length === 0 || buf.length > MAX_IMAGE_BYTES) return null;
    const mediaType = sniffImageType(buf);
    if (!mediaType) return null;
    return { type: "image", source: { type: "base64", media_type: mediaType, data: buf.toString("base64") } };
}

// Images that come back from tools (view_image, a Classgrid image link in a tool's output, analyze_image on
// a Classgrid link) are shown to Claude as real images. Every image is re-sent with the rest of the chat on
// later rounds, so a run is capped by count and size (the API allows 32 MB per request).
const TRUSTED_IMAGE_URL = /https:\/\/[^\s"'<>()\]]+?\.(?:png|jpe?g|gif|webp)(?:\?[^\s"'<>()\]]*)?/gi;
// Only tools that make or upload an image have their image links shown; database, log, web and other
// results stay text (their links are just data, and fetching them would cost tokens on every query).
const IMAGE_LINK_TOOLS = new Set(["upload_sandbox_file_to_cdn", "upload_file_to_cdn", "generate_image", "edit_image", "make_video"]);
const MAX_IMAGES_PER_TOOL_RESULT = 20; // a scanned PDF from the user's computer comes as up to 20 page pictures in one step
const MAX_CF_IMAGES_PER_TOOL_RESULT = 4; // Cloudflare models that see pictures take fewer
const MAX_TOOL_IMAGES_PER_RUN = 40;
const MAX_TOOL_IMAGE_BYTES_PER_RUN = 26 * 1024 * 1024; // under Claude's own 32 MB per request, with room for the chat

// Attachments Claude can read natively: images (vision) and PDFs. The server downloads them and sends the
// bytes (base64), so Claude never has to reach the URL itself. A file that can't be fetched is skipped
// and stays a link in the message text.
async function toAttachmentBlocks(attachments, signal) {
    const blocks = [];
    for (const a of attachments || []) {
        const kind = nativeAttachmentKind(a);
        if (!kind) continue;
        try {
            const buf = await attachmentBytes(a.url, signal);
            if (!buf) continue;
            if (buf.length === 0 || buf.length > (kind === "image" ? MAX_IMAGE_BYTES : MAX_PDF_BYTES)) continue;
            const data = buf.toString("base64");
            if (kind === "image") {
                const mediaType = sniffImageType(buf);
                if (!mediaType) continue; // not a format Claude reads (e.g. HEIC): stays a link for analyze_image
                blocks.push({ type: "image", source: { type: "base64", media_type: mediaType, data } });
            } else {
                blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data }, ...(a.name ? { title: String(a.name).slice(0, 200) } : {}) });
            }
        } catch (e) {
            if (signal?.aborted) throw e;
            console.warn(`[claude] could not load attachment for native vision (${urlForLog(a.url)}): ${e.message}`);
        }
    }
    return blocks;
}

// Tool images for Cloudflare models that see images, the same ones Claude gets (OpenAI-style image parts with
// data URLs): images a handler returned (view_image), Classgrid image links in the output of image tools, and
// analyze_image on a Classgrid link shown as the image itself. Same caps as Claude per result and per run.
export function makeToolImageCollector(signal, conversation = null) {
    let sent = 0;
    let bytes = 0;
    const seen = new Set();
    // At the per-run cap, the oldest image already in the chat gives way to the new one (as for Claude)
    const dropOldest = () => {
        for (const m of conversation || []) {
            if (m.role !== "user" || !Array.isArray(m.content)) continue;
            const k = m.content.findIndex((p) => p?.type === "image_url");
            if (k === -1) continue;
            const freed = String(m.content[k].image_url?.url || "").length;
            m.content[k] = { type: "text", text: "(An older screenshot was taken out here to make room for newer ones.)" };
            sent = Math.max(0, sent - 1);
            bytes = Math.max(0, bytes - freed);
            return true;
        }
        return false;
    };
    const take = (out, buf) => {
        if (!buf || buf.length === 0 || buf.length > MAX_IMAGE_BYTES) return;
        const mediaType = sniffImageType(buf);
        if (!mediaType) return;
        const b64 = buf.toString("base64");
        if (out.length >= MAX_CF_IMAGES_PER_TOOL_RESULT) return;
        while ((sent >= MAX_TOOL_IMAGES_PER_RUN || bytes + b64.length > MAX_TOOL_IMAGE_BYTES_PER_RUN) && dropOldest()) { /* made room */ }
        if (sent >= MAX_TOOL_IMAGES_PER_RUN || bytes + b64.length > MAX_TOOL_IMAGE_BYTES_PER_RUN) return;
        sent++;
        bytes += b64.length;
        out.push({ type: "image_url", image_url: { url: `data:${mediaType};base64,${b64}` } });
    };
    return {
        async nativeImage(url) {
            if (!isTrustedAttachmentUrl(String(url || ""))) return null;
            const out = [];
            take(out, await fetchTrustedFile(String(url), signal).catch(() => null));
            return out[0] || null;
        },
        async fromResult(toolName, result, text) {
            const out = [];
            for (const img of result?.images || []) {
                try { take(out, Buffer.from(String(img?.data || ""), "base64")); } catch { /* skip a bad image */ }
            }
            for (const url of IMAGE_LINK_TOOLS.has(toolName) ? String(text || "").match(TRUSTED_IMAGE_URL) || [] : []) {
                if (seen.has(url) || !isTrustedAttachmentUrl(url)) continue;
                seen.add(url);
                try { take(out, await fetchTrustedFile(url, signal)); } catch (e) { if (signal?.aborted) throw e; }
            }
            return out;
        },
    };
}

// Cloudflare models take pictures, not PDF files, so a PDF's pages are drawn as pictures here (Claude reads
// the PDF itself). This lets a model that sees images read a scanned PDF, which has no text to pull out.
const MAX_PDF_PAGE_IMAGES = 20;
const PDF_PAGE_LONG_SIDE = 1600;

export async function pdfPageImages(buf, maxPages, fromPage = 1) {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0 }).promise;
    try {
        const images = [];
        const first = Math.min(Math.max(1, Math.floor(Number(fromPage) || 1)), doc.numPages);
        for (let n = first; n <= Math.min(doc.numPages, first + maxPages - 1); n++) {
            const page = await doc.getPage(n);
            const base = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: Math.min(2, PDF_PAGE_LONG_SIDE / Math.max(base.width, base.height)) });
            const { canvas, context } = doc.canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
            await page.render({ canvasContext: context, canvas, viewport }).promise;
            const jpg = canvas.toBuffer("image/jpeg", 80);
            page.cleanup();
            if (jpg.length <= MAX_IMAGE_BYTES) images.push(jpg);
        }
        return { images, pages: doc.numPages, first };
    } finally {
        await doc.destroy();
    }
}

// The same attached images for Cloudflare models that can see them (OpenAI-style image parts with data URLs).
// Attached PDFs come as one picture per page, after a line naming the file and the pages shown.
export async function toImageUrlParts(attachments, signal) {
    const parts = [];
    let pdfPagesLeft = MAX_PDF_PAGE_IMAGES;
    for (const a of attachments || []) {
        const kind = nativeAttachmentKind(a);
        if (kind === "pdf") {
            if (pdfPagesLeft <= 0) continue;
            try {
                const buf = await fetchTrustedFile(a.url, signal);
                if (!buf || buf.length === 0 || buf.length > MAX_PDF_BYTES) continue;
                const { images, pages } = await pdfPageImages(buf, pdfPagesLeft);
                if (images.length === 0) continue;
                pdfPagesLeft -= images.length;
                const name = a.name || decodeURIComponent(String(a.url).split(/[?#]/)[0].split("/").pop() || "file.pdf");
                parts.push({ type: "text", text: `PDF "${name}": ${images.length === pages ? `all ${pages} page${pages === 1 ? "" : "s"}` : `pages 1-${images.length} of ${pages}`} shown below as pictures.` });
                for (const jpg of images) parts.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${jpg.toString("base64")}` } });
            } catch (e) {
                if (signal?.aborted) throw e;
                console.warn(`[vision] could not draw PDF pages for native vision (${String(a.url).slice(0, 80)}): ${e.message}`);
            }
            continue;
        }
        if (kind !== "image") continue;
        try {
            const buf = await attachmentBytes(a.url, signal);
            if (!buf || buf.length === 0 || buf.length > MAX_IMAGE_BYTES) continue;
            const mediaType = sniffImageType(buf);
            if (!mediaType) continue;
            parts.push({ type: "image_url", image_url: { url: `data:${mediaType};base64,${buf.toString("base64")}` } });
        } catch (e) {
            if (signal?.aborted) throw e;
            console.warn(`[vision] could not load attachment for native vision (${urlForLog(a.url)}): ${e.message}`);
        }
    }
    return parts;
}

/**
 * `toolMarkers` (utils/tool-markers.js): Map(user message of `messages` -> { head, tools, tail }). Each becomes a
 * system message after that user message: the head text, one tool_addition block per tool that is deferred in this
 * request (`deferredNames`), then the tail text (the rules). The API wants a system message in the conversation to
 * be followed by an assistant message or to end it, so a marker waits until the next assistant message (two user
 * messages in a row).
 *
 * Cache points (the conversation carries at most two of its own; with the fixed system prompt's and the automatic
 * one at the end that is the API's four, see streamClaudeChat):
 *  - the newest user message's text, as before;
 *  - the marker between the last two user messages: its first text. A cache point looks back at most 20 blocks for
 *    what the last request left in the cache, and every tool_addition block counts: behind a marker with 30 tools
 *    the point on the newest message found nothing and the whole chat was read again (the real API, 2026-12-02).
 *    The marker's first text is one block after the last message's cached text.
 * A marker that ends the conversation carries none: the API reads a system message at the end differently from the
 * same message in the middle, so nothing cached there is found again on the next message (the real API, same day).
 * That is why a group joins after the user message BEFORE the one that needs it wherever there is one
 * (ai-chat.controller.js, anchorGroups' joinAt): it is in the middle from its first request and is written once.
 */
export function toClaudeMessages(messages, attachmentBlocks, toolMarkers = null, deferredNames = null) {
    const out = [];
    const markerBlocks = (mk) => [
        { type: "text", text: String(mk.head || "") || "[Classgrid: more tools are loaded for this chat from here on.]" }, // (a text block may not be empty)
        ...(mk.tools || []).filter((n) => !deferredNames || deferredNames.has(n)).map((name) => ({ type: "tool_addition", tool: { type: "tool_reference", name } })),
        ...(mk.tail ? [{ type: "text", text: String(mk.tail) }] : []),
    ];
    let waiting = []; // marker blocks whose place has not come yet
    const systemBefore = new Map(); // position in `out` -> the blocks of the system message in front of it
    // The system notes inside the history (the "[SYSTEM NOTE - YOUR BACKGROUND TOOL MEMORY ...]" note after an answer
    // that ran tools, ai-chat-history.service.js) travel as the first text block of the next user message, in their
    // place in the conversation. They used to be joined into the system prompt: every answer that ran tools then
    // changed the system prompt on the next turn, and the model re-read the whole chat from scratch (prompt cache;
    // 43 of 90 Claude turns in one day, 2026-11-10).
    let leading = true; // the system messages before the first user/assistant one ARE the system prompt (streamClaudeChat)
    let notes = [];
    for (const m of messages) {
        if (m.role === "system") {
            if (!leading) { const t = typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? ""); if (t.trim()) notes.push(t); }
            continue;
        }
        if (m.role !== "user" && m.role !== "assistant") continue;
        leading = false;
        const marker = m.role === "user" && toolMarkers ? toolMarkers.get(m) : null;
        const text = typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "");
        if (!text.trim()) { if (marker) waiting.push(...markerBlocks(marker)); continue; }
        if (out.length === 0 && m.role === "assistant") continue; // the first message must be from the user
        if (m.role === "assistant" && waiting.length) { systemBefore.set(out.length, waiting); waiting = []; }
        const msg = { role: m.role, content: text, ...(m.perMessageNote ? { perMessageNote: String(m.perMessageNote) } : {}) };
        if (m.role === "user" && notes.length) { msg.notes = notes.join("\n\n"); notes = []; }
        out.push(msg);
        if (marker) waiting.push(...markerBlocks(marker));
    }
    const blocks = attachmentBlocks || [];
    for (let i = 0; i < out.length; i++) {
        const m = out[i];
        const isLast = i === out.length - 1;
        const lastWithExtras = isLast && m.role === "user" && (blocks.length > 0 || m.perMessageNote);
        if (!m.notes && !lastWithExtras) { delete m.perMessageNote; continue; }
        // The per-message notes (time, editor notes, model name) are their own block AFTER the message text, and the
        // message text carries a cache breakpoint: on the next turn this same text comes back from the history byte for
        // byte, so the prefix up to and including it is read from the cache, and only the notes and the new message are
        // new. (With the notes mixed into the text, no turn's prefix ever matched the next one's: the whole history was
        // re-read.) Attachments (pictures, PDFs) come after the text too, so a chat with pictures caches the same way.
        const textBlock = lastWithExtras && m.perMessageNote ? { type: "text", text: m.content, cache_control: CACHE_1H } : { type: "text", text: m.content };
        m.content = [
            ...(m.notes ? [{ type: "text", text: m.notes }] : []),
            textBlock,
            ...(lastWithExtras ? blocks : []),
            ...(lastWithExtras && m.perMessageNote ? [{ type: "text", text: m.perMessageNote }] : []),
        ];
        delete m.notes;
        delete m.perMessageNote;
    }
    if (systemBefore.size === 0 && waiting.length === 0) return out;
    // The marker between the last two user messages: a cache point on its first text
    const last = out.length - 1;
    if (last >= 0 && out[last].role === "user") {
        let before = last - 1;
        while (before >= 0 && out[before].role !== "user") before--;
        for (let k = before + 1; k < last; k++) {
            const between = systemBefore.get(k);
            if (!between) continue;
            between[0] = { ...between[0], cache_control: CACHE_1H };
            break;
        }
    }
    const all = [];
    out.forEach((m, k) => {
        if (systemBefore.has(k)) all.push({ role: "system", content: systemBefore.get(k) });
        all.push(m);
    });
    if (waiting.length && all.length) all.push({ role: "system", content: waiting });
    return all;
}

/**
 * A conversation in the OpenAI shape (what streamChat keeps for a Cloudflare model: system / user / assistant with
 * tool_calls / tool messages, pictures as image_url parts) as the conversation this loop keeps (Claude's shape: text,
 * tool_use, tool_result and image blocks), so a Claude model can go on with an answer a Cloudflare model started
 * (llm-stream.js: the stand-in when Cloudflare's daily cap refuses a round). The system messages in front are the
 * system prompt and are left out; a system note further in goes with the next user message.
 * `toolNames`: the tools the Claude model is given. A call to any other tool (one only the first model had) is kept
 * as plain text, because a tool_use block has to name a tool that exists.
 * A call to the thought tool (internal_thought_process, which only some Cloudflare models use) and its "Thought
 * logged" result are left out altogether: the thought was already shown as thinking, and Claude Sonnet declines a
 * conversation that carries them ("I can't help with that request", no output; tested live 2026-11-17, three times
 * out of three, while the same conversation without them is answered).
 */
const LEFT_OUT_TOOLS = new Set(["internal_thought_process"]);
export function toClaudeConversation(messages, { toolNames = null } = {}) {
    const out = [];
    const add = (role, blocks) => {
        const content = blocks.filter(Boolean);
        if (!content.length) return;
        const last = out[out.length - 1];
        if (last && last.role === role) last.content.push(...content);
        else out.push({ role, content });
    };
    const plain = (c) => (typeof c === "string" ? c : c == null ? "" : JSON.stringify(c));
    const textBlock = (t) => { const text = String(t ?? ""); return text.trim() ? { type: "text", text } : null; };
    const imageBlock = (url) => {
        const u = String(url || "");
        const m = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(u);
        if (m) return { type: "image", source: { type: "base64", media_type: m[1].toLowerCase() === "image/jpg" ? "image/jpeg" : m[1].toLowerCase(), data: m[2] } };
        return /^https:\/\//i.test(u) ? { type: "image", source: { type: "url", url: u } } : null;
    };
    const userBlocks = (content) => (Array.isArray(content)
        ? content.map((p) => (p?.type === "image_url" ? imageBlock(p.image_url?.url) : textBlock(p?.type === "text" ? p.text : plain(p))))
        : [textBlock(plain(content))]);
    const usedIds = new Set();
    let leading = true; // the system messages in front are the system prompt
    let notes = []; // system notes further in: they go with the next user message
    let waiting = []; // the last assistant message's tool calls: { given, id (null: kept as text), name, answered, leftOut }
    const answerWaiting = () => {
        // (a call with no result message should not happen; every tool_use needs its result, so it gets one)
        for (const c of waiting) if (!c.answered && c.id) add("user", [{ type: "tool_result", tool_use_id: c.id, content: "(No result was kept for this step.)" }]);
        waiting = [];
    };
    for (const m of messages || []) {
        if (!m || typeof m !== "object") continue;
        if (m.role === "system") {
            if (!leading && plain(m.content).trim()) notes.push(plain(m.content));
            continue;
        }
        leading = false;
        if (m.role === "tool") {
            const call = waiting.find((c) => !c.answered && c.given && c.given === String(m.tool_call_id ?? "")) || waiting.find((c) => !c.answered);
            const result = plain(m.content) || "(no output)";
            if (!call) { add("user", [textBlock(`Result of an earlier step:\n${result}`)]); continue; }
            call.answered = true;
            if (call.leftOut) continue;
            add("user", [call.id ? { type: "tool_result", tool_use_id: call.id, content: result } : textBlock(`Result of ${call.name}:\n${result}`)]);
            continue;
        }
        if (m.role === "user") {
            answerWaiting();
            add("user", [...(notes.length ? [textBlock(notes.join("\n\n"))] : []), ...userBlocks(m.content)]);
            notes = [];
            continue;
        }
        if (m.role !== "assistant") continue;
        answerWaiting();
        const blocks = [textBlock(plain(m.content))];
        const calls = [];
        const first = out.length === 0; // the first message must be from the user: an assistant message in front is left out
        for (const tc of Array.isArray(m.tool_calls) ? m.tool_calls : []) {
            const name = String(tc?.function?.name || "");
            if (!name) continue;
            const given = String(tc?.id ?? "");
            const args = String(tc?.function?.arguments || "");
            if (LEFT_OUT_TOOLS.has(name)) { calls.push({ given, id: null, name, answered: false, leftOut: true }); continue; }
            if (first || (toolNames && !toolNames.has(name))) {
                blocks.push(textBlock(`(I used ${name}${args && args !== "{}" ? ` with ${args.slice(0, 2000)}` : ""}.)`));
                calls.push({ given, id: null, name, answered: false });
                continue;
            }
            let input = {};
            try {
                const parsed = JSON.parse(args || "{}");
                if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) input = parsed;
            } catch { /* not JSON: the tool answered with an error, which follows as its result */ }
            let id = given.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
            if (!id || usedIds.has(id)) {
                let n = usedIds.size + 1;
                while (usedIds.has(`call_${n}`)) n++;
                id = `call_${n}`;
            }
            usedIds.add(id);
            blocks.push({ type: "tool_use", id, name, input });
            calls.push({ given, id, name, answered: false });
        }
        if (!first) add("assistant", blocks);
        waiting = calls;
    }
    answerWaiting();
    if (notes.length) add("user", [textBlock(notes.join("\n\n"))]);
    if (out.length && out[out.length - 1].role === "assistant") add("user", [textBlock(CONTINUE_PROMPT)]);
    // In a user message the tool results come first (the API's rule), then its text and pictures
    for (const m of out) {
        if (m.role !== "user") continue;
        const results = m.content.filter((b) => b.type === "tool_result");
        if (results.length && results.length < m.content.length) m.content = [...results, ...m.content.filter((b) => b.type !== "tool_result")];
    }
    return out;
}

// Tool search: only these frequently used tools are loaded into Claude's context up front. Every other
// tool is sent with defer_loading, so its definition costs no input tokens until Claude finds it with
// the server-side tool search. Deferred tools sit outside the cached prefix, so caching is unaffected.
const ALWAYS_LOADED_TOOLS = new Set(["search_web", "open_url", "get_timezone_time", "run_code", "search_knowledge_base", "generate_pdf"]);
const TOOL_SEARCH_TOOL = { type: "tool_search_tool_bm25_20251119", name: "tool_search_tool_bm25" };
const LOAD_TOOLS_TOOL = "load_tools";

function withToolSearch(claudeTools, loadedToolNames) {
    const keep = loadedToolNames instanceof Set && loadedToolNames.size > 0 ? loadedToolNames : ALWAYS_LOADED_TOOLS;
    if (claudeTools.every((t) => keep.has(t.name))) return claudeTools;
    const loaded = claudeTools.filter((t) => keep.has(t.name));
    const deferred = claudeTools
        .filter((t) => !keep.has(t.name))
        .map(({ cache_control, ...t }) => ({ ...t, defer_loading: true })); // deferred tools can't carry cache_control
    const head = [TOOL_SEARCH_TOOL, ...loaded];
    // The cache breakpoint goes on the last always-loaded tool.
    head[head.length - 1] = { ...head[head.length - 1], cache_control: CACHE_1H };
    return [...head, ...deferred];
}

function toClaudeTools(tools) {
    // The API rejects a request where two tools share a name, so keep the first definition of each.
    const seen = new Set();
    const out = tools
        .filter((t) => {
            const name = t?.function?.name;
            if (!name || name === "internal_thought_process" || seen.has(name)) return false;
            seen.add(name);
            return true;
        })
        .map((t) => {
            const schema = t.function.parameters && typeof t.function.parameters === "object"
                ? t.function.parameters
                : { type: "object", properties: {} };
            return {
                name: t.function.name,
                description: t.function.description || "",
                input_schema: schema.type ? schema : { type: "object", ...schema },
            };
        });
    // Tools render before the system prompt; caching the last one caches the whole tool list.
    if (out.length > 0) out[out.length - 1] = { ...out[out.length - 1], cache_control: CACHE_1H };
    return out;
}

function addUsage(total, u) {
    if (!u) return;
    total.input_tokens += u.input_tokens || 0;
    total.output_tokens += u.output_tokens || 0;
    total.cache_read_input_tokens += u.cache_read_input_tokens || 0;
    total.cache_creation_input_tokens += u.cache_creation_input_tokens || 0;
    total.prompt_tokens = total.input_tokens + total.cache_read_input_tokens + total.cache_creation_input_tokens;
    total.completion_tokens = total.output_tokens;
    total.total_tokens = total.prompt_tokens + total.completion_tokens;
}

/**
 * Runs the tool-calling loop on a Claude model with streaming.
 * Throws StreamChatError on API failures; `error.toolsRun` tells the caller whether
 * any real tool already executed (in which case retrying elsewhere could repeat side effects).
 */
export async function streamClaudeChat({
    model,
    messages,
    tools = [],
    // toolsNow(): the tool list as it is now, read again before every round, every tool loaded and none deferred.
    // For the stand-in that finishes a Cloudflare model's answer (llm-stream.js): that loop's load_tools adds tools to
    // its list in the middle of an answer, and the calls already in the conversation name tools from it.
    toolsNow = null,
    toolHandlers = {},
    maxTokens = MIN_MAX_TOKENS,
    maxToolDepth = 100,
    timeoutMs = 300000,
    systemCacheBoundary,
    loadedToolNames,
    groupNeedingLoad,
    // The front of the request is the same whatever the chat is about, and the tool groups the chat needs join
    // inside the conversation (utils/tool-markers.js): toolMarkers is Map(user message -> { text, tools }).
    // A request the API refuses in this form (status 400 before anything ran) throws with `frozenRefused`, and the
    // caller asks again the older way.
    frozenHead = false,
    toolMarkers = null,
    attachments = [],
    effort,
    // Auto-continue: when the answer hits max_tokens it is continued in the same reply, up to this many times,
    // while outputBudget (the user's remaining tokens; undefined = no limit) still has room
    maxContinuations = 0,
    // At the tool-round limit, ask for an answer from what was found instead of the fixed "couldn't find" text
    answerAtDepthLimit = false,
    outputBudget,
    // Live token check, real numbers only (same as streamChat): onRoundUsage(usage) after each round, tokensLeft(),
    // maxOutputTokens(), and inputTooBig(usage) with the round's real input from its first event
    onRoundUsage,
    tokensLeft,
    maxOutputTokens,
    inputTooBig,
    // beforeRound(): awaited before every round, in front of the token check (same as streamChat)
    beforeRound = null,
    // userNotes(): what the person said while this round's tools ran (same as streamChat): one more text block after
    // the tools' results
    userNotes = null,
    signal,
    onToken,
    onThought,
    onStatus,
    // The desktop app driving the loop (local-loop.service.js): after a round with tool calls it decides which run,
    // in what order; `toolDriver(calls, { run, text })` resolves with Map(callId -> { content, isError })
    toolDriver = null,
    // Going on with an answer after a server restart (turn-state.service.js): the conversation and usage saved after
    // its last round replace a fresh start; onConversation(conversation, usage) is called after every round with tools
    resumeProvider = null, // "claude" for a conversation saved by this loop; another loop's is ignored
    resumeConversation = null,
    resumeUsage = null,
    onConversation = null,
}) {
    if (!CLAUDE_CHAT_MODELS.has(model)) throw new StreamChatError(`Unsupported Claude model: ${model}`);
    if (!process.env.ANTHROPIC_API_KEY) throw new StreamChatError("ANTHROPIC_API_KEY is not set");

    // The system prompt is the system messages in front of the conversation; a system note inside the history goes
    // with the next user message (toClaudeMessages)
    const leadingSystem = [];
    for (const m of messages) { if (m.role !== "system") break; leadingSystem.push(m.content); }
    const systemText = leadingSystem.join("\n\n");
    const system = toSystemBlocks(systemText, systemCacheBoundary);
    const attachmentBlocks = await toAttachmentBlocks(attachments, signal);
    const resumed = resumeProvider === "claude" && Array.isArray(resumeConversation) && resumeConversation.length > 0;
    // (analyze_image stays in the list on picture turns too: a tool list that differs from the last message's empties
    // the prompt cache; Claude looks at an attached picture directly anyway)
    const toolsOfRound = () => { const list = toClaudeTools(toolsNow()); return withToolSearch(list, new Set(list.map((t) => t.name))); };
    let claudeTools = toolsNow ? toolsOfRound() : withToolSearch(toClaudeTools(tools), loadedToolNames);
    const markers = !toolsNow && toolMarkers instanceof Map && toolMarkers.size > 0 ? toolMarkers : null;
    const conversation = resumed ? resumeConversation : toClaudeMessages(messages, attachmentBlocks, markers, new Set(claudeTools.filter((t) => t.defer_loading).map((t) => t.name)));
    // A request may carry 4 cache points: the tools, the fixed system prompt, the newest message's text, and the
    // automatic one at the end. When a marker carries one as well (toClaudeMessages), the tools give theirs up: the
    // system prompt's point comes after the tools and covers them.
    const pointsInConversation = conversation.reduce((n, m) => n + (Array.isArray(m?.content) ? m.content.filter((b) => b?.cache_control).length : 0), 0);
    const fitCachePoints = (list) => (pointsInConversation > 1 ? list.map(({ cache_control, ...t }) => t) : list);
    claudeTools = fitCachePoints(claudeTools);
    // What really went to the model, for the cache log: the two system blocks and the loaded tools (depth 0 only)
    try {
        const h = (t) => createHash("sha1").update(String(t || "")).digest("hex").slice(0, 8);
        const loadedNames = claudeTools.filter((t) => !t.defer_loading).map((t) => t.name);
        console.log(`[AI-CACHE-REAL] sys0 ${h(system?.[0]?.text)} ${system?.[0]?.text?.length || 0} | sys1 ${h(system?.[1]?.text)} ${system?.[1]?.text?.length || 0} | tools ${h(loadedNames.join(","))} ${loadedNames.length} loaded, ${claudeTools.length - loadedNames.length} deferred | turns ${conversation.length}${frozenHead ? ` | frozen head, ${conversation.filter((m) => m?.role === "system").length} tool markers` : ""}`);
    } catch { /* a log line only */ }
    let sentToolNames = new Set(claudeTools.map((t) => t.name));
    let deferredToolNames = new Set(claudeTools.filter((t) => t.defer_loading).map((t) => t.name));
    if (conversation.length === 0) throw new StreamChatError("No user message to send");

    // Images a tool result carries: ones the handler returned ({ images: [{ data, mediaType }] }) and Classgrid
    // image links in its text, within the per-result and per-run caps.
    let toolImagesSent = 0;
    let toolImageBytesSent = 0;
    const seenImageUrls = new Set();
    // At the per-run cap, the oldest tool image in the chat so far gives way to the new one (a long browser run keeps
    // seeing its newest screenshots; the older ones' links stay in the text)
    const dropOldestToolImage = () => {
        for (const m of conversation) {
            if (m.role !== "user" || !Array.isArray(m.content)) continue;
            for (const part of m.content) {
                if (part?.type !== "tool_result" || !Array.isArray(part.content)) continue;
                const k = part.content.findIndex((b) => b?.type === "image");
                if (k === -1) continue;
                const freed = part.content[k].source?.data?.length || 0;
                part.content[k] = { type: "text", text: "(An older screenshot was taken out here to make room for newer ones.)" };
                toolImagesSent = Math.max(0, toolImagesSent - 1);
                toolImageBytesSent = Math.max(0, toolImageBytesSent - freed);
                return true;
            }
        }
        return false;
    };
    // Room for one more picture; at the cap, room for the next few in one go (see TOOL_IMAGE_DROP_BATCH)
    const makeImageRoom = (bytes) => {
        const full = () => toolImagesSent >= MAX_TOOL_IMAGES_PER_RUN || toolImageBytesSent + bytes > MAX_TOOL_IMAGE_BYTES_PER_RUN;
        if (!full()) return true;
        let dropped = 0;
        while ((full() || dropped < TOOL_IMAGE_DROP_BATCH) && dropOldestToolImage()) dropped++;
        return !full();
    };
    const toolResultImages = async (toolName, result, text) => {
        const blocks = [];
        const take = (block) => {
            if (!block || blocks.length >= MAX_IMAGES_PER_TOOL_RESULT) return;
            const bytes = block.source.data.length;
            if (!makeImageRoom(bytes)) return;
            toolImagesSent++;
            toolImageBytesSent += bytes;
            blocks.push(block);
        };
        for (const b of result?.imageBlocks || []) take(b);
        for (const img of result?.images || []) {
            try { take(imageBlockFromBuffer(Buffer.from(String(img?.data || ""), "base64"))); } catch { /* skip a bad image */ }
        }
        for (const url of IMAGE_LINK_TOOLS.has(toolName) ? String(text).match(TRUSTED_IMAGE_URL) || [] : []) {
            if (blocks.length >= MAX_IMAGES_PER_TOOL_RESULT) break;
            if (seenImageUrls.has(url) || !isTrustedAttachmentUrl(url)) continue;
            seenImageUrls.add(url);
            try {
                take(imageBlockFromBuffer(await fetchTrustedFile(url, signal)));
            } catch (e) {
                if (signal?.aborted) throw e;
                console.warn(`[claude] could not load tool image ${url.slice(0, 80)}: ${e.message}`);
            }
        }
        return blocks;
    };

    const usage = {
        prompt_tokens: 0, completion_tokens: 0, total_tokens: 0,
        input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0,
    };
    if (resumed && resumeUsage) addUsage(usage, resumeUsage); // what the rounds before the restart already used
    const betas = ["thinking-binding-controls-2026-08-01"];
    if (FALLBACK_MODELS.has(model)) betas.push("server-side-fallback-2026-07-01");
    // (with every request of a chat that works this way, markers or not yet: the same headers from message to message)
    if (frozenHead || markers) betas.push(TOOL_CHANGES_BETA);

    const params = {
        model,
        max_tokens: (maxTokens || 0) >= NORMAL_CALLER_CAP ? Math.max(maxTokens, MIN_MAX_TOKENS) : Math.max(maxTokens || 0, 1024),
        system,
        tools: claudeTools.length > 0 ? claudeTools : undefined,
        thinking: {
            type: "adaptive",
            display: "summarized",
            block_binding: { prefix_mismatch_behavior: "drop_block" },
        },
        output_config: { effort: effort || DEFAULT_EFFORT[model] || "medium" },
        // Automatic cache point on the newest message: chat history and earlier rounds of this answer (tool
        // calls and results, e.g. a long PDF the model wrote) are read from cache on the next round instead
        // of being paid in full again. Together with the tools and system breakpoints that's 3 of the 4 allowed.
        cache_control: { type: "ephemeral" },
        betas,
        ...(FALLBACK_MODELS.has(model) ? { fallbacks: "default" } : {}),
    };

    // { name, input } of every tool call already handled in this answer (after a restart: the ones in the saved rounds)
    const earlierCalls = resumed
        ? conversation.flatMap((m) => (m.role === "assistant" && Array.isArray(m.content) ? m.content.filter((b) => b?.type === "tool_use").map((b) => ({ name: b.name, input: JSON.stringify(b.input ?? {}) })) : []))
        : [];
    const repeatGuard = makeRepeatGuard(); // the same kind of call again and again, with other numbers
    let depth = 0;
    let toolsRun = 0;
    let hadReasoning = false;
    let thoughtThisRound = false;
    let servedModel = model; // differs from `model` when a server-side fallback answered
    // Usage of the round in progress, read from the stream events; added to `usage` if the round is cut off.
    let roundUsage = null;
    let continuedText = ""; // earlier parts of an answer that was cut off and continued
    let continuations = 0;
    let lastIntro = ""; // start of the previous tool round's text, to catch a model stuck repeating itself
    // Never let one round write more than the user has left
    const roundMaxTokens = () => outputBudget === undefined
        ? params.max_tokens
        : Math.max(1024, Math.min(params.max_tokens, outputBudget - (usage.output_tokens || 0)));

    // One round's Anthropic usage in the same shape as the running total (prompt_tokens includes cached input)
    const roundShape = (u) => {
        const r = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
        addUsage(r, u);
        return r;
    };
    let lastRoundText = "";
    let refusedRounds = 0; // rounds in a row in which every tool call was refused (see MAX_REFUSED_ROUNDS)
    let idleRetries = 0; // rounds closed because nothing arrived for STREAM_IDLE_MS, and tried again
    const budgetStop = (why) => {
        console.log(`[AI-STREAM] Claude stopped: the user's tokens ran out (${why}, toolsRun=${toolsRun})`);
        return { answer: budgetStopAnswer(continuedText + lastRoundText), usage, toolsRun, servedModel, stoppedForBudget: true };
    };
    // What the next round may write: the user's real tokens left at this model's output price
    const budgetMaxTokens = () => {
        const cap = maxOutputTokens?.();
        return cap === undefined || cap === null ? roundMaxTokens() : Math.min(roundMaxTokens(), Math.floor(cap));
    };

    // Keep-alive (see KEEP_ALIVE_MS): `kept` is the request of the round in progress or just finished
    let kept = null; // { timer, request, prompt (its input tokens, from its first event), sends }
    let firstPrompt = null; // the input tokens of this answer's first round: what the cache holds without the answer's own rounds
    let answerOver = false; // (a keep-alive still on its way when the answer ends is not added to what the caller already counted)
    const stopKeepAlive = () => { if (kept) clearTimeout(kept.timer); kept = null; };
    const keepAlive = (request) => {
        stopKeepAlive();
        const mine = { timer: null, request, prompt: 0, sends: 0 };
        kept = mine;
        const again = () => {
            mine.timer = setTimeout(async () => {
                if (kept !== mine || signal?.aborted) return;
                // worth one more read of the whole prompt only while that is less than writing the answer's rounds again
                const ownRounds = firstPrompt === null ? 0 : mine.prompt - firstPrompt;
                const readPrice = mine.prompt * (READ_RATE[model] ?? 0.1);
                if (mine.sends >= KEEP_ALIVE_MOST || ownRounds <= 0 || ownRounds * 1.25 <= readPrice * (mine.sends + 1)) return;
                mine.sends++;
                try {
                    const r = await getClient().beta.messages.create({ ...mine.request, max_tokens: 0 }, { signal, timeout: 60000 });
                    if (r?.usage && !answerOver) {
                        addUsage(usage, r.usage);
                        onRoundUsage?.(roundShape(r.usage), { cut: false, keepAlive: true });
                        console.log(`[AI-CACHE] claude keep-alive ${mine.sends} (cacheRead=${r.usage.cache_read_input_tokens ?? 0}, cacheWrite=${r.usage.cache_creation_input_tokens ?? 0}; the answer's own rounds: ${ownRounds} tokens)`);
                    }
                } catch { return; /* the entry runs out, as it did before */ }
                if (kept === mine) again();
            }, KEEP_ALIVE_MS);
            mine.timer.unref?.();
        };
        again();
    };

    try {
        for (;;) {
            if (signal?.aborted) throw new StreamChatError("Request aborted");
            if (beforeRound) { try { await beforeRound(); } catch { /* the round goes on with what the meter holds */ } }
            const left = tokensLeft?.();
            if (left !== undefined && left !== null && left <= 0) return budgetStop("nothing left");
            const roundMax = budgetMaxTokens();
            if (roundMax < 1) return budgetStop("nothing left to write with");

            if (toolsNow) {
                // (the stand-in's tool list, as it is before this round)
                claudeTools = fitCachePoints(toolsOfRound());
                sentToolNames = new Set(claudeTools.map((t) => t.name));
                deferredToolNames = new Set(claudeTools.filter((t) => t.defer_loading).map((t) => t.name));
                params.tools = claudeTools.length > 0 ? claudeTools : undefined;
            }
            thoughtThisRound = false;
            const emitThought = (piece) => {
                // Keep reasoning from separate rounds visually separate in the thought stream.
                if (hadReasoning && !thoughtThisRound) onThought?.("\n\n");
                thoughtThisRound = true;
                onThought?.(piece);
            };
            let roundText = "";
            const splitter = createThinkSplitter((piece) => { roundText += piece; onToken?.(piece); }, emitThought);
            const sentAt = Date.now();
            const stream = getClient().beta.messages.stream(
                { ...params, max_tokens: roundMax, messages: conversation },
                { signal, timeout: timeoutMs },
            );
            // (the conversation as it is now: it grows after the round)
            keepAlive({ ...params, messages: conversation.slice() });

            // The first event carries this round's real input count: if that alone uses up the user's tokens,
            // the round is cut right there, before anything is written
            let budgetCut = false;
            let idleStop = false;
            let idleTimer = null;
            const armIdle = () => {
                clearTimeout(idleTimer);
                idleTimer = setTimeout(() => { idleStop = true; stream.abort(); }, STREAM_IDLE_MS);
                idleTimer.unref?.();
            };
            armIdle();
            try {
                for await (const event of stream) {
                    armIdle();
                    if (event.type === "message_start") {
                        roundUsage = { ...(event.message?.usage || {}) };
                        if (kept) kept.prompt = (roundUsage.input_tokens || 0) + (roundUsage.cache_read_input_tokens || 0) + (roundUsage.cache_creation_input_tokens || 0);
                        if (firstPrompt === null && kept) firstPrompt = kept.prompt;
                        console.log(`[AI-TIMING] claude message_start after ${Date.now() - sentAt}ms (round ${depth}, cacheRead=${roundUsage.cache_read_input_tokens ?? 0}, cacheWrite=${roundUsage.cache_creation_input_tokens ?? 0}, input=${roundUsage.input_tokens ?? 0})`);
                        if (inputTooBig?.(roundShape(roundUsage))) {
                            budgetCut = true;
                            stream.abort();
                            break;
                        }
                        continue;
                    }
                    if (event.type === "message_delta") {
                        if (roundUsage && event.usage?.output_tokens !== undefined) roundUsage.output_tokens = event.usage.output_tokens;
                        continue;
                    }
                    if (event.type !== "content_block_delta") continue;
                    if (event.delta.type === "thinking_delta" && event.delta.thinking) {
                        emitThought(event.delta.thinking);
                    } else if (event.delta.type === "text_delta" && event.delta.text) {
                        splitter.push(event.delta.text);
                    }
                }
            } catch (e) {
                if (!idleStop) throw e; // (a stream closed by the idle watchdog ends here on purpose)
            }
            clearTimeout(idleTimer);
            if (idleStop) {
                // Nothing came for STREAM_IDLE_MS: the same round again (what this round showed is kept and continued)
                if (idleRetries < IDLE_RETRIES && !signal?.aborted) {
                    idleRetries++;
                    console.warn(`[AI-STREAM] Claude: nothing arrived for ${STREAM_IDLE_MS / 1000}s (round ${depth}); closed the stream, trying the round again (${idleRetries}/${IDLE_RETRIES})`);
                    splitter.flush();
                    if (roundText.trim()) {
                        continuedText += roundText;
                        conversation.push({ role: "assistant", content: [{ type: "text", text: roundText }] });
                        conversation.push({ role: "user", content: CONTINUE_PROMPT });
                    }
                    continue;
                }
                throw new StreamChatError(`Anthropic stream stalled: nothing arrived for ${STREAM_IDLE_MS / 1000} seconds`);
            }
            splitter.flush();
            if (budgetCut) {
                const cutRound = roundShape({ input_tokens: roundUsage.input_tokens, cache_read_input_tokens: roundUsage.cache_read_input_tokens, cache_creation_input_tokens: roundUsage.cache_creation_input_tokens });
                addUsage(usage, cutRound);
                roundUsage = null;
                onRoundUsage?.(cutRound, { cut: true });
                return budgetStop("this round's input alone used up the tokens left");
            }

            const message = await stream.finalMessage();
            roundUsage = null;
            addUsage(usage, message.usage);
            onRoundUsage?.(roundShape(message.usage), { cut: false });
            lastRoundText = roundText;
            if (message.model) servedModel = message.model;
            if (thoughtThisRound) hadReasoning = true;

            const content = contentAfterFallback(message.content);
            // Without a mid-response fallback the streamed text (minus inline <think> spans) is the answer;
            // after one, only the text blocks that survive contentAfterFallback count.
            const hadFallback = content !== message.content;
            const text = hadFallback
                ? content.filter((b) => b.type === "text").map((b) => b.text).join("").replace(/<think>[\s\S]*?<\/think>/g, "").trim()
                : roundText.trim();
            const toolUses = content.filter((b) => b.type === "tool_use");

            if (message.stop_reason === "refusal") {
                // Partial output from a declined response is discarded, not shown as a finished answer.
                return { answer: "I can't help with that request.", usage, toolsRun, servedModel };
            }
            if (message.stop_reason === "pause_turn") {
                conversation.push({ role: "assistant", content });
                continue;
            }
            if (toolUses.length === 0) {
                const piece = hadFallback ? text : roundText;
                const roomLeft = outputBudget === undefined || outputBudget - (usage.output_tokens || 0) >= 2048;
                if (message.stop_reason === "max_tokens" && piece.trim() && continuations < maxContinuations && roomLeft) {
                    continuations++;
                    continuedText += piece;
                    console.log(`[AI-STREAM] Claude answer hit max_tokens, continuing (${continuations}/${maxContinuations})`);
                    conversation.push({ role: "assistant", content });
                    conversation.push({ role: "user", content: CONTINUE_PROMPT });
                    continue;
                }
                // Cut off while still thinking, before any answer: ask for the answer itself
                if (message.stop_reason === "max_tokens" && !piece.trim() && thoughtThisRound && continuations < maxContinuations && roomLeft) {
                    continuations++;
                    console.log(`[AI-STREAM] Claude cut off while thinking, asking for the answer (${continuations}/${maxContinuations})`);
                    conversation.push({ role: "assistant", content: [{ type: "text", text: "(I ran out of room while planning.)" }] });
                    conversation.push({ role: "user", content: THINKING_CUT_PROMPT });
                    continue;
                }
                // Cut at max_tokens, or still without a word, and the user has nothing left to go on with: the answer
                // ends as a stop for the limit (its note and the limit card), not as a silently cut answer or no
                // answer at all
                if (!roomLeft && (message.stop_reason === "max_tokens" || !(continuedText + piece).trim())) {
                    const leftNow = tokensLeft?.();
                    if (leftNow !== undefined && leftNow !== null && leftNow <= 0) {
                        lastRoundText = piece;
                        return budgetStop("cut short with nothing left to continue");
                    }
                }
                return { answer: (continuedText + piece).trim() || null, usage, toolsRun, servedModel };
            }
            if (depth >= maxToolDepth) {
                if (answerAtDepthLimit) {
                    // Same as the Cloudflare path: no more tools, answer from what was found so far
                    conversation.push({ role: "assistant", content });
                    conversation.push({ role: "user", content: [
                        ...toolUses.map((c) => ({ type: "tool_result", tool_use_id: c.id, content: "Not run: no more tool calls are possible.", is_error: true })),
                        { type: "text", text: "No more tool calls are possible. Answer now from what you found so far, and say what you could not check." },
                    ] });
                    const leftNow = tokensLeft?.();
                    if (leftNow !== undefined && leftNow !== null && leftNow <= 0) return budgetStop("nothing left");
                    const lastMax = budgetMaxTokens();
                    if (lastMax < 1) return budgetStop("nothing left to write with");
                    const last = await getClient().beta.messages.stream(
                        { ...params, max_tokens: lastMax, messages: conversation, tool_choice: { type: "none" } },
                        { signal, timeout: timeoutMs },
                    ).finalMessage();
                    addUsage(usage, last.usage);
                    onRoundUsage?.(roundShape(last.usage), { cut: false });
                    const lastText = (last.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
                    if (lastText) onToken?.(lastText);
                    return { answer: (continuedText + lastText).trim() || null, usage, toolsRun, servedModel };
                }
                return { answer: "I searched but couldn't find a clear answer. Could you try rephrasing?", usage, toolsRun, servedModel };
            }

            // The same text again before another tool call means the model is going round in circles:
            // stop here and keep what it wrote, instead of repeating the same paragraph many times
            const intro = (text || "").slice(0, 120);
            if (intro.length >= 40 && intro === lastIntro) {
                console.log(`[AI-STREAM] Claude repeated the same text before a tool call (${toolUses.map((c) => c.name).join(", ")}), stopping the loop`);
                return { answer: (continuedText + text).trim() || null, usage, toolsRun, servedModel };
            }
            lastIntro = intro;

            // Pass the assistant turn back unchanged (apart from a declined model's blocks) so its thinking stays valid.
            conversation.push({ role: "assistant", content });

            const truncated = message.stop_reason === "max_tokens";
            const callsThisRound = [];
            const toolResults = [];
            const extraTexts = [];
            let countsTowardDepth = false;
            let stopAnswer = null;

            // One call: the checks, then the handler. With a toolDriver (the desktop app driving the loop,
            // local-loop.service.js) the app says which calls run and in what order; otherwise they run here in turn.
            const runCall = async (call) => {
                // A stopped answer starts no more steps: the rest of this round never reaches the user's PC (owner's
                // Remote PC work, 2026-11-18; the step already running is stopped by the app)
                if (signal?.aborted) throw new StreamChatError("Request aborted");
                const inputKey = JSON.stringify(call.input ?? {});
                let content;
                let isError = false;

                if (truncated) {
                    content = "Error: this tool call was cut off before its input was complete. Call it again with shorter input.";
                    isError = true;
                } else if ([...earlierCalls, ...callsThisRound].some((c) => c.name === call.name && c.input === inputKey)) {
                    content = `ERROR: You have ALREADY called ${call.name} with these exact arguments. Use the data you already have.`;
                    isError = true;
                } else if (!sentToolNames.has(call.name)) {
                    // Only tools that were actually sent to the model may run.
                    content = `Error: Unknown tool ${call.name}.`;
                    isError = true;
                } else if (!toolHandlers[call.name]) {
                    content = `Error: Unknown tool ${call.name}.`;
                    isError = true;
                } else if (call.name !== LOAD_TOOLS_TOOL && groupNeedingLoad?.(call.name)) {
                    // Found through tool search but its group (and that group's rules) isn't loaded yet.
                    content = `Error: Before using ${call.name}, call load_tools with groups ["${groupNeedingLoad(call.name)}"] to load it and its rules, then call ${call.name} again.`;
                    isError = true;
                } else if ((content = repeatGuard.before(call.name, call.input))) {
                    // the same kind of call again and again (see makeRepeatGuard): not run any more
                    isError = true;
                } else {
                    // load_tools only changes which tools are visible: no status pill, and not counted as an action.
                    const isLoader = call.name === LOAD_TOOLS_TOOL;
                    if (!isLoader) { onStatus?.(call.name.replace(/_/g, " ")); toolsRun++; }
                    try {
                        // analyze_image on a Classgrid image: Claude looks at the image itself instead of
                        // reading another model's description of it.
                        const nativeImage = call.name === "analyze_image" && isTrustedAttachmentUrl(String(call.input?.url || ""))
                            ? imageBlockFromBuffer(await fetchTrustedFile(String(call.input.url), signal).catch(() => null))
                            : null;
                        content = nativeImage
                            ? { text: `The image is attached below; look at it yourself to answer: ${String(call.input?.question || "describe it").slice(0, 500)}`, imageBlocks: [nativeImage] }
                            // (sleep_until is told what the AI wrote in this answer before the call: with nothing
                            // written and no message it does not sleep, it asks for the AI's own words)
                            : await toolHandlers[call.name](call.input ?? {}, call.name === "sleep_until" ? { said: String(text || "").trim() } : undefined);
                    } catch (e) {
                        content = `Tool error: ${e instanceof Error ? e.message : String(e)}`;
                        isError = true;
                    }
                    if (!isLoader) onStatus?.("analyzing");
                    const repeatNote = repeatGuard.after(call.name, call.input);
                    if (repeatNote) content = content && typeof content === "object" && "text" in content ? { ...content, text: String(content.text ?? "") + repeatNote } : String(content ?? "") + repeatNote;
                }
                callsThisRound.push({ name: call.name, input: inputKey });
                return { content, isError };
            };
            const outcomes = toolDriver
                ? await toolDriver(toolUses.map((c) => ({ id: c.id, name: c.name, input: c.input ?? {} })), { run: (id) => runCall(toolUses.find((c) => c.id === id)), text })
                : null;

            let refusedThisRound = 0;
            for (const call of toolUses) {
                const { content, isError } = outcomes ? (outcomes.get(call.id) || { content: "Not run.", isError: true }) : await runCall(call);
                countsTowardDepth = true;
                if (REFUSED_RESULT.test(String((content && typeof content === "object" && "text" in content ? content.text : content) ?? ""))) refusedThisRound++;
                // A handler may return { text, toolReferences }: load_tools hands Claude the deferred tools it
                // asked for as tool_reference blocks, which the API expands into their full definitions.
                const isObjectResult = content && typeof content === "object" && "text" in content;
                if (isObjectResult && typeof content.stopAnswer === "string") {
                    // sleep_until: what the AI wrote before it (often its question to the user) is kept, not lost
                    const said = call.name === "sleep_until" ? String(text || "").trim() : "";
                    stopAnswer = stopAnswerText(said, content);
                }
                const refs = isObjectResult && Array.isArray(content.toolReferences)
                    ? content.toolReferences.filter((n) => deferredToolNames.has(n))
                    : [];
                const resultText = String((isObjectResult ? content.text : content) ?? "").slice(0, call.name === "run_project_helpers" || call.name === "check_helpers" || call.name === "read_whatsapp_messages" || call.name === "wait_for_whatsapp_reply" ? 200000 : ["execute_terminal_command", "computer_terminal", "check_background_command", "start_background_command", "send_background_input", "run_code"].includes(call.name) ? 60000 : ["browser_run_js", "browser_read", "browser_logs", "browser_open"].includes(call.name) ? 40000 : call.name === "view_project_file" || call.name === "search_project" || call.name === "read_page" ? 100000 : call.name === "open_url" || call.name === "read_local_file" ? 20000 : 6000);
                // The tool_result can only hold the references, so a loaded group's rules follow as a text block.
                if (refs.length > 0 && content.instructions) extraTexts.push(String(content.instructions));
                const images = refs.length > 0 || isError ? [] : await toolResultImages(call.name, isObjectResult ? content : null, resultText);
                toolResults.push({
                    type: "tool_result",
                    tool_use_id: call.id,
                    // The API requires a tool_result that carries tool_reference blocks to contain nothing else.
                    content: refs.length > 0
                        ? refs.map((n) => ({ type: "tool_reference", tool_name: n }))
                        : images.length > 0 ? [{ type: "text", text: resultText }, ...images] : resultText,
                    ...(isError ? { is_error: true } : {}),
                });
            }

            // All results go back in one user message, which keeps Claude making parallel calls.
            let saidMeanwhile = null;
            if (userNotes && !stopAnswer) { try { saidMeanwhile = userNotes(); } catch { saidMeanwhile = null; } }
            // (pictures sent with what the person said: shown to Claude as pictures, like a question's pictures)
            const saidText = saidMeanwhile ? (typeof saidMeanwhile === "string" ? saidMeanwhile : String(saidMeanwhile.text || "")) : "";
            const saidPics = saidMeanwhile && typeof saidMeanwhile === "object" ? (saidMeanwhile.images || []).map((p) => {
                const m = /^data:([^;]+);base64,(.*)$/s.exec(String(p?.dataUrl || ""));
                return m ? { type: "image", source: { type: "base64", media_type: m[1].toLowerCase() === "image/jpg" ? "image/jpeg" : m[1].toLowerCase(), data: m[2] } } : null;
            }).filter(Boolean) : [];
            conversation.push({ role: "user", content: [...toolResults, ...extraTexts.map((text) => ({ type: "text", text: `Rules for the tools just loaded:\n${text}` })), ...(saidText ? [{ type: "text", text: saidText }] : []), ...saidPics] });
            earlierCalls.push(...callsThisRound);
            if (onConversation) { try { await onConversation(conversation, usage); } catch { /* the answer goes on without the saved copy */ } }
            if (stopAnswer) return { answer: stopAnswer, usage, toolsRun, servedModel };
            if (countsTowardDepth) depth++;
            // A model that keeps asking for calls that are refused (the same call again and again, or one it already
            // made) is asked to answer from what it has, with no tools, after MAX_REFUSED_ROUNDS such rounds in a row
            refusedRounds = toolUses.length > 0 && refusedThisRound === toolUses.length ? refusedRounds + 1 : 0;
            if (refusedRounds >= MAX_REFUSED_ROUNDS) {
                console.log(`[AI-STREAM] Claude: ${refusedRounds} rounds of refused tool calls in a row (${toolUses.map((c) => c.name).join(", ")}), asking for the answer`);
                conversation.push({ role: "user", content: "No more tool calls are possible. Answer now from what you found so far, and say what you could not check." });
                const leftNow = tokensLeft?.();
                if (leftNow !== undefined && leftNow !== null && leftNow <= 0) return budgetStop("nothing left");
                const lastMax = budgetMaxTokens();
                if (lastMax < 1) return budgetStop("nothing left to write with");
                const last = await getClient().beta.messages.stream(
                    { ...params, max_tokens: lastMax, messages: conversation, tool_choice: { type: "none" } },
                    { signal, timeout: timeoutMs },
                ).finalMessage();
                addUsage(usage, last.usage);
                onRoundUsage?.(roundShape(last.usage), { cut: false });
                const lastText = (last.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
                if (lastText) onToken?.(lastText);
                return { answer: (continuedText + lastText).trim() || null, usage, toolsRun, servedModel };
            }
        }
    } catch (err) {
        // A round that failed or was aborted mid-stream is still billed for what it processed.
        if (roundUsage) addUsage(usage, roundUsage);
        let wrapped;
        if (err instanceof StreamChatError) {
            wrapped = err;
        } else if (err instanceof Anthropic.APIError) {
            wrapped = new StreamChatError(`Anthropic${err.status ? ` ${err.status}` : ""}: ${err.message}`, {
                status: err.status,
                rateLimited: err instanceof Anthropic.RateLimitError,
            });
            // The API refused the request itself before anything ran: if it is the new form it refuses (the tool
            // markers, or their beta header), the caller asks again the older way
            if (err.status === 400 && (frozenHead || markers) && !resumed && depth === 0 && toolsRun === 0) wrapped.frozenRefused = true;
        } else {
            wrapped = new StreamChatError(err?.message || String(err));
        }
        wrapped.toolsRun = toolsRun;
        wrapped.usage = usage;
        wrapped.servedModel = servedModel;
        throw wrapped;
    } finally {
        answerOver = true;
        stopKeepAlive();
    }
}
