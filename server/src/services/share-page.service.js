// Share pages: database work used by the /api/pages routes and by the AI tools publish_page and page_comments, and
// the saving of a video the AI made with make_video as a page of kind "video" (saveVideoArtifact).
import crypto from "crypto";
import mongoose from "mongoose";
import SharePage from "../models/SharePage.js";
import User from "../models/User.js";
import {
    pageLink, isOwner, canView, cleanTitle, checkHtml, checkVisibility, checkCommentText, checkDataWrite, dataEntries, COMMENTS_MAX,
    cleanQuote, pageForClient, copyPageTitle, kindOf, commentPlace, clockTime, byteSize, VIDEO_SOURCE_MAX_BYTES, canShare,
} from "./share-page.helpers.js";
import { profilesOf } from "./live-doc-share.service.js";
import { normEmail } from "./live-doc.helpers.js";
import { putText, getText, dropText } from "./text-store.service.js";

// A page's HTML and the HTML a video was made from are kept in file storage (services/text-store.service.js); a
// record saved before 2026-12-07 that was not moved there yet still holds its own.
/** The page's HTML */
export const htmlOf = async (page) => (page?.htmlKey ? getText(page.htmlKey) : String(page?.html || ""));
/** The HTML a video was made from ("" when none was kept) */
export const videoSourceOf = async (video) => (video?.sourceKey ? getText(video.sourceKey) : String(video?.sourceHtml || ""));
/** The keys in storage of everything this page keeps there */
export const textKeysOf = (page) => [page?.htmlKey, page?.video?.sourceKey].filter(Boolean);

// A new page with its HTML in storage, or a new video with the HTML it was made from there. The text is put in
// storage first; when the record then can't be saved, the text is taken out again, so nothing is left behind.
async function createPage(fields, html) {
    const _id = new mongoose.Types.ObjectId();
    const kept = await putText("page", _id, html);
    try {
        return await SharePage.create({ ...fields, _id, htmlKey: kept.key, htmlBytes: kept.bytes });
    } catch (e) {
        await dropText(kept.key);
        throw e;
    }
}
async function createVideo(fields, video, source) {
    const _id = new mongoose.Types.ObjectId();
    const kept = source ? await putText("video", _id, source) : null;
    try {
        return await SharePage.create({ ...fields, _id, kind: "video", video: { ...video, sourceHtml: "", ...(kept ? { sourceKey: kept.key } : {}) } });
    } catch (e) {
        await dropText(kept?.key);
        throw e;
    }
}
// (a video as it is saved, without the HTML it was made from: that goes to storage)
const withoutSource = ({ sourceHtml: _html, sourceKey: _key, ...video }) => video;

export const newCommentId = () => crypto.randomBytes(8).toString("hex");

export async function findPage(id, select) {
    if (!mongoose.isValidObjectId(id)) return null;
    const q = SharePage.findById(id);
    if (select) q.select(select);
    return q;
}

// `seconds`: a video's length now (a comment written on a longer version is sent inside it, commentPlace)
export function commentView(c, seconds) {
    return { id: c.id, userId: c.userId ? String(c.userId) : null, name: c.name, email: c.email, text: c.text, quote: c.quote || "", ...commentPlace(c, seconds), at: c.at, resolved: !!c.resolved, replyTo: c.replyTo || null, byAi: !!c.byAi };
}

/** The page as the signed-in user gets it, with everyone's current name and photo. */
export async function pageFor(page, user, extra = {}) {
    const profiles = await profilesOf(page).catch(() => ({}));
    return { ...pageForClient(page, user, profiles), ...extra };
}

/** Removes a comment with its replies. Answers whether it was there. */
export async function removeComment(pageId, commentId) {
    const res = await SharePage.updateOne({ _id: pageId, "comments.id": commentId }, { $pull: { comments: { $or: [{ id: commentId }, { replyTo: commentId }] } } }, { timestamps: false });
    return res.modifiedCount > 0;
}

/**
 * A copy of the page for this person: theirs, private, with the same HTML (not its comments or its saved data). A
 * video's copy is a video with the same video. The HTML the video was made from goes with the copy only when the
 * person copying is its owner or an editor (the people read_page gives it to): anyone else's copy has none.
 */
export async function duplicatePage(page, user) {
    const base = { owner: user._id, title: copyPageTitle(page.title), visibility: "private" };
    // (a shared Library file's copy points to the same file)
    if (kindOf(page) === "file") return SharePage.create({ ...base, kind: "file", file: typeof page.file?.toObject === "function" ? page.file.toObject() : { ...page.file } });
    // (the copy has its own text in storage: deleting one of the two never takes the other's)
    if (kindOf(page) !== "video") return createPage(base, await htmlOf(page));
    const video = typeof page.video?.toObject === "function" ? page.video.toObject() : { ...page.video };
    return createVideo(base, withoutSource(video), canShare(page, user) ? await videoSourceOf(video) : "");
}

/** The pages this person owns and the pages shared with them by name (not the ones only a link opens). */
export async function pagesOf(user) {
    const email = normEmail(user.email);
    const fields = "title kind video.poster video.seconds video.url file visibility linkRole owner members pinnedBy versions comments.resolved comments.replyTo createdAt updatedAt";
    const [mine, shared] = await Promise.all([
        SharePage.find({ owner: user._id }).select(fields).sort({ updatedAt: -1 }).limit(200).lean(),
        SharePage.find({ owner: { $ne: user._id }, $or: [{ "members.userId": user._id }, ...(email ? [{ "members.email": email }] : [])] }).select(fields).sort({ updatedAt: -1 }).limit(200).lean(),
    ]);
    const owners = [...new Set(shared.map((p) => String(p.owner)))];
    const people = owners.length ? await User.find({ _id: { $in: owners } }).select("name email profilePicture").lean() : [];
    const byId = {};
    for (const u of people) byId[String(u._id)] = { name: u.name || u.email || "", photo: u.profilePicture || "" };
    return { mine, shared, profiles: { byId } };
}

export function summaryView(p) {
    const open = (p.comments || []).filter((c) => !c.resolved).length;
    return { id: String(p._id), title: p.title, kind: kindOf(p), visibility: p.visibility, versions: p.versions, openComments: open, link: pageLink(p._id), createdAt: p.createdAt, updatedAt: p.updatedAt };
}

// `place`: where on a video the comment is ({ time, timeEnd, area }, from checkCommentPlace); a reply has none.
// `version`: on a video, the version of the video the comment was written on
export async function addComment(pageId, { user, text, replyTo = null, byAi = false, quote = "", place = null, version = null }) {
    const comment = {
        id: newCommentId(),
        userId: user?._id,
        name: byAi ? "Classgrid AI" : String(user?.name || ""),
        email: byAi ? "" : String(user?.email || ""),
        text,
        quote: replyTo ? "" : cleanQuote(quote),
        at: new Date(),
        resolved: false,
        replyTo: replyTo || null,
        byAi,
    };
    if (place && !replyTo) {
        comment.time = place.time;
        if (place.timeEnd != null) comment.timeEnd = place.timeEnd;
        if (place.area) comment.area = place.area;
    }
    if (version != null) comment.version = version;
    const res = await SharePage.updateOne(
        { _id: pageId, [`comments.${COMMENTS_MAX - 1}`]: { $exists: false } },
        { $push: { comments: comment } },
    );
    if (!res.modifiedCount) return null;
    return comment;
}

export async function setCommentResolved(pageId, commentId, resolved) {
    const res = await SharePage.updateOne({ _id: pageId, "comments.id": commentId }, { $set: { "comments.$.resolved": !!resolved } });
    return res.matchedCount > 0;
}

/** Saves one key of the page data (value undefined = delete). Returns { ok, error? }. */
export async function writeData(page, key, value) {
    const check = checkDataWrite(page.data, key, value);
    if (!check.ok) return check;
    const update = value === undefined ? { $unset: { [`data.${key}`]: "" } } : { $set: { [`data.${key}`]: value } };
    // (the page working is not the page changing: its "updated" time stays, so the people who have it open are
    // not sent the whole page again each time it saves something)
    await SharePage.updateOne({ _id: page._id }, update, { timestamps: false });
    return { ok: true };
}

export const dataObject = (page) => Object.fromEntries(dataEntries(page.data));

// ---------------------------------------------------------------------------------------------------------
// AI tools

export const SHARE_PAGE_TOOLS = [
    {
        type: "function",
        function: {
            name: "publish_page",
            description: "Publishes an artifact: a small web page in HTML (report, dashboard, slides, form, mini app, layout or mock-up) the user opens at chat.classgrid.in/p/<id>, and returns its link. Private by default. To change a page you made before, send its page_id: that saves a new version at the same link. A LONG PAGE (more than about 4,000 lines) does not fit in one call, so send it in parts: the first part with more: true, each next part with the draft_id you are given, and the last part without more; the parts are joined and published with the last one.",
            parameters: {
                type: "object",
                properties: {
                    title: { type: "string", description: "Short page name, e.g. \"Sales this month\"." },
                    html: { type: "string", description: "The whole page as one self-contained HTML file (inline CSS and JS; scripts only from cdnjs.cloudflare.com, cdn.jsdelivr.net or unpkg.com with exact versions). Max 15 MB. For a long page: one part of it, up to about 4,000 lines (at most 20 parts), ending at the end of a line and going on exactly where the part before ended." },
                    more: { type: "boolean", description: "true when html is only a part of a long page and more parts follow. The part is kept, nothing is published yet, and the result gives a draft_id for the next part." },
                    draft_id: { type: "string", description: "The draft_id the result of the part before gave you, sent with every part after the first." },
                    visibility: { type: "string", enum: ["private", "link"], description: "private = only the user (default). link = any signed-in Classgrid user with the link can view and comment." },
                    page_id: { type: "string", description: "Id of a page you published before, to update it (new version, same link)." },
                },
                required: ["title", "html"],
            },
        },
    },
    {
        type: "function",
        function: {
            name: "read_page",
            description: "Reads a published page (chat.classgrid.in/p/<id>): its title, version and HTML. Use it before changing a page whose HTML is not in this chat (for example the page open beside the chat), then send the whole changed page to publish_page with its page_id. A long page comes in parts: call again with start set to the number given. On a video artifact it gives the HTML the video was made from.",
            parameters: {
                type: "object",
                properties: {
                    page_id: { type: "string", description: "The page id (the part after /p/ in the link), or the link itself." },
                    start: { type: "number", description: "Character to start reading from, for the next part of a long page (default 0)." },
                },
                required: ["page_id"],
            },
        },
    },
    {
        type: "function",
        function: {
            name: "page_comments",
            description: "Reads and answers comments on a page you published with publish_page. list = all comments, reply = answer a comment (or add a note when comment_id is empty), resolve = mark a comment done. Works on video artifacts too (a comment on a video has its time).",
            parameters: {
                type: "object",
                properties: {
                    page_id: { type: "string", description: "The page id (the part after /p/ in the link)." },
                    action: { type: "string", enum: ["list", "reply", "resolve"] },
                    comment_id: { type: "string", description: "The comment to reply to or resolve." },
                    text: { type: "string", description: "Your reply, for action reply." },
                },
                required: ["page_id", "action"],
            },
        },
    },
];

// What "artifact" and "doc" mean, sent in every chat whatever tools are loaded (owner, 2026-11-21: asked for a Play
// Store layout as a page, DeepSeek made pictures with generate_image; the /artifact and /docs commands use these names)
export const ARTIFACT_DOC_NAMES = `

ARTIFACTS AND DOCS (the words the user uses):
- An ARTIFACT is a web page built in HTML, published with publish_page (chat.classgrid.in/p/<id>; where the chat has the side pane, it opens there beside the chat). "Artifact", "page", "/p page", "HTML page", "web page", "layout", "mock-up", "dashboard" and "mini app" all mean this. Write the HTML yourself; pictures inside it may come from generate_image, but the artifact itself is never a picture.
- A video made with make_video is saved as a video artifact (its own chat.classgrid.in/p/<id> link); to change it, call make_video again with its artifactId.
- A DOC is writing the user keeps editing, shares and comments on (headings, lists, tables, like Markdown or Word), made with create_doc (chat.classgrid.in/docs/<id>). "Doc", "document", "notes", "report to edit" and "Markdown" mean this.
- Use generate_image only when the user asks for a picture itself. When the tool you need is not loaded, load its group with load_tools (share_pages for an artifact, live_docs for a doc).`;

export const SHARE_PAGE_PROMPT = `

SHARE PAGES (publish_page, read_page, page_comments):
1. WHEN: use publish_page for something the user will look at again or share and that is bigger than a chat answer: a report, dashboard, slides, a form, a tracker or a mini app. Short answers stay in the chat. To change a page you made, call publish_page with its page_id (same link, new version). When the page's HTML is not in this chat (the page open beside the chat, or one made in another chat), read it first with read_page, change only what was asked, and publish the whole page again with its page_id. Put the link in your reply.
2. HOW: one self-contained HTML file: inline CSS and JS; outside scripts only from cdnjs.cloudflare.com, cdn.jsdelivr.net or unpkg.com with an exact version (e.g. chart.js@4.4.1). It must look good in light and dark mode (prefers-color-scheme), fit a phone screen, and use no login, cookies or localStorage for important data.
3. SAVED DATA: the page can keep shared data (everyone who opens it sees the same): await window.classgrid.data.get(key), await window.classgrid.data.set(key, value) (value = any JSON, null deletes), await window.classgrid.data.list() (object of all keys). Keys: letters, numbers, _ - :. Max 200 keys and 500 KB in all. Use it for forms, polls, checklists and trackers. Use page_comments to read and answer comments people leave on the page.`;

// The page id in what the AI sent: the id, or the link itself
export const idFrom = (v) => String(v ?? "").trim().replace(/^.*\/p\//, "").replace(/[/?#].*$/, "");

export async function runPublishPage(user, args = {}) {
    if (!user?._id) return "FAILED to publish the page: no signed-in user.";
    const html = checkHtml(args.html);
    if (!html.ok) return `FAILED to publish the page: ${html.error}`;
    let visibility;
    if (args.visibility != null && args.visibility !== "") {
        const v = checkVisibility(args.visibility);
        if (!v.ok) return `FAILED to publish the page: ${v.error}`;
        visibility = v.value;
    }
    const pageId = idFrom(args.page_id);
    if (pageId) {
        const page = await findPage(pageId, "owner title kind visibility versions");
        if (!page) return `FAILED to publish the page: page ${pageId} was not found.`;
        if (!isOwner(page, user._id)) return "FAILED to publish the page: only the person who owns this page can change it.";
        if (kindOf(page) === "video") return `FAILED to publish the page: ${pageId} is a video, not a web page. To change the video, call make_video with artifactId ${pageId} (read_page gives the HTML it was made from).`;
        if (kindOf(page) === "file") return `FAILED to publish the page: ${pageId} is a Library file shared from the Library, not a web page. Leave page_id out to publish a new page.`;
        // The new version's HTML is put in storage first, then the record is pointed to it, then the HTML of the
        // version before is deleted. (the record as it was before the change is asked for: it has the old key)
        let kept;
        try { kept = await putText("page", page._id, args.html); } catch (e) { return storageFailed(e); }
        const set = { htmlKey: kept.key, htmlBytes: kept.bytes };
        if (String(args.title ?? "").trim()) set.title = cleanTitle(args.title);
        if (visibility) set.visibility = visibility;
        let before;
        try {
            before = await SharePage.findOneAndUpdate({ _id: page._id }, { $set: set, $unset: { html: "" }, $inc: { versions: 1 } }, { new: false }).select("title visibility versions htmlKey");
        } catch (e) {
            await dropText(kept.key);
            throw e;
        }
        if (!before) {
            await dropText(kept.key);
            return `FAILED to publish the page: page ${pageId} was not found.`;
        }
        await dropText(before.htmlKey);
        const saved = { _id: page._id, title: set.title || before.title, visibility: set.visibility || before.visibility, versions: (before.versions || 1) + 1 };
        return `Published "${saved.title}" (version ${saved.versions}, ${saved.visibility === "link" ? "anyone signed in with the link can open it" : "private"}). page_id: ${saved._id}\nLink: ${pageLink(saved._id)}\nPut this link in your reply.`;
    }
    let page;
    try {
        page = await createPage({ owner: user._id, title: cleanTitle(args.title), visibility: visibility || "private" }, args.html);
    } catch (e) {
        return storageFailed(e);
    }
    return `Published "${page.title}" (version 1, ${page.visibility === "link" ? "anyone signed in with the link can open it" : "private"}). page_id: ${page._id}\nLink: ${pageLink(page._id)}\nPut this link in your reply.`;
}
// (what the AI is told when the page could not be saved: nothing was published, and it can send it again)
function storageFailed(e) {
    console.error("[share-pages] the page could not be saved:", e?.message || e);
    return "FAILED to publish the page: it could not be saved just now. Nothing was published. Call publish_page again with the same page.";
}

// How much of a page's HTML one read_page call gives (the chat keeps up to 100,000 characters of its result,
// services/llm-stream.js and llm-stream-anthropic.js); a longer page is read in parts with `start`
export const READ_PAGE_PART = 90000;

/**
 * read_page: the page's HTML, for the AI to change a page whose HTML is not in the chat (owner, 2026-11-21: the AI
 * could not read the page open beside the chat, so it could change it only from a comment). Anyone who may open the
 * page may have their AI read it; only the owner's AI can publish a new version (runPublishPage). A video's HTML it
 * was made from is given only to its owner and editors (readVideoPage).
 */
export async function runReadPage(user, args = {}) {
    if (!user?._id) return "FAILED: no signed-in user.";
    const pageId = idFrom(args.page_id);
    const page = await findPage(pageId, "owner title kind visibility linkRole members versions html htmlKey video file updatedAt");
    if (!page) return `FAILED: page ${pageId || "(empty)"} was not found.`;
    if (!canView(page, user)) return "FAILED: this page is not shared with the user.";
    if (kindOf(page) === "video") return readVideoPage(page, user, args);
    if (kindOf(page) === "file") {
        const f = page.file || {};
        return `Shared Library file "${page.title}" (page_id: ${page._id}): ${f.name || "a file"}, ${f.mime || f.file_type || "unknown type"}, ${Math.round((Number(f.size) || 0) / 1024)} KB. Link: ${pageLink(page._id)}\nFile: ${f.url || ""}\nIt is a file, not HTML: it has no page code to read or publish.`;
    }
    const html = await htmlOf(page);
    const start = Math.max(0, Math.min(html.length, Math.floor(Number(args.start) || 0)));
    const part = html.slice(start, start + READ_PAGE_PART);
    const end = start + part.length;
    const owner = isOwner(page, user._id);
    const head = `Page "${page.title}" (version ${page.versions || 1}, page_id: ${page._id}${owner ? "" : ", shared with the user: only its owner can publish a new version"}). Link: ${pageLink(page._id)}`;
    const range = html.length > READ_PAGE_PART || start > 0 ? `\nHTML characters ${start}-${end} of ${html.length}${end < html.length ? ` (more: call read_page again with start ${end})` : " (the end)"}:` : `\nHTML (${html.length} characters):`;
    return `${head}${range}\n${part}`;
}

// read_page on a video: what the video is, and the HTML it was recorded from (in parts, like a page's HTML). The
// HTML is the owner's work: only the owner and the editors are given it; a person who may only open the video, or
// comment on it, is given what the video is
async function readVideoPage(page, user, args) {
    const v = page.video || {};
    const mayRead = canShare(page, user);
    const html = mayRead ? await videoSourceOf(v) : "";
    const start = Math.max(0, Math.min(html.length, Math.floor(Number(args.start) || 0)));
    const part = html.slice(start, start + READ_PAGE_PART);
    const end = start + part.length;
    const owner = isOwner(page, user._id);
    const scenes = (v.scenes || []).map((s) => `${clockTime(s.start)} ${s.title}`).join(" | ");
    const head = `Video "${page.title}" (version ${page.versions || 1}, artifactId: ${page._id}, ${v.width}x${v.height}, ${v.seconds}s, ${v.fps} fps${owner ? "" : ", shared with the user: only its owner can make a new version"}). Link: ${pageLink(page._id)}\nVideo link: ${v.url}${scenes ? `\nScenes: ${scenes}` : ""}`;
    const how = owner ? "\nTo change it, change this HTML and call make_video with the whole page and artifactId (same link, new version)." : "";
    if (!mayRead) return `${head}\nThe HTML it was made from is given only to its owner and editors. Only its owner's AI can change this video.`;
    if (!html) return `${head}\nThe HTML it was made from was not kept.`;
    const range = html.length > READ_PAGE_PART || start > 0 ? `\nHTML it was made from, characters ${start}-${end} of ${html.length}${end < html.length ? ` (more: call read_page again with start ${end})` : " (the end)"}:` : `\nHTML it was made from (${html.length} characters):`;
    return `${head}${how}${range}\n${part}`;
}

// Where on a video a comment is, for the AI: " at 0:21", " at 0:21-0:30", and the box on the frame
function placeWords(c) {
    if (typeof c.time !== "number") return "";
    const a = c.area;
    const box = a ? `, area x ${a.x} y ${a.y} w ${a.w} h ${a.h} of the frame` : "";
    return ` at ${clockTime(c.time)} (${c.time}s${c.timeEnd != null ? `-${c.timeEnd}s` : ""})${box}`;
}

// Which version of a video a comment was written on, for the AI, when it is not the video as it is now: the times
// of a comment on an older version may not match the scenes now (a comment from before versions were noted has
// none: when the video has had more than one version, that version is not known)
function versionWords(c, page) {
    if (kindOf(page) !== "video") return "";
    const now = page.versions || 1;
    const seconds = Number(page.video?.seconds) || 0;
    const past = typeof c.time === "number" && c.time > seconds ? `, past the end of the video now (it is ${seconds}s)` : "";
    if (typeof c.version === "number") return c.version < now ? `, written on version ${c.version} (the video is now version ${now})${past}` : past;
    return now > 1 ? `, written on a version that is not known (the video is now version ${now})${past}` : past;
}

export async function runPageComments(user, args = {}) {
    if (!user?._id) return "FAILED: no signed-in user.";
    const pageId = idFrom(args.page_id);
    const page = await findPage(pageId, "owner title kind versions video.seconds comments");
    if (!page) return `FAILED: page ${pageId || "(empty)"} was not found.`;
    if (!isOwner(page, user._id)) return "FAILED: you can only read comments on the user's own pages.";
    const action = String(args.action || "list").toLowerCase();
    if (action === "list") {
        // (the times as they were written: versionWords says when one is past the end of the video now)
        const list = (page.comments || []).map((c) => ({ ...commentView(c), version: c.version }));
        if (!list.length) return `"${page.title}" has no comments yet.`;
        return `Comments on "${page.title}" (${list.length}):\n` + list.map((c) =>
            `- [${c.id}]${c.replyTo ? ` (reply to ${c.replyTo})` : ""} ${c.byAi ? "Classgrid AI" : `${c.name || "Someone"} <${c.email}>`}, ${new Date(c.at).toISOString()}${c.resolved ? ", resolved" : ""}${placeWords(c)}${versionWords(c, page)}${c.quote ? `, on "${String(c.quote).slice(0, 300)}"` : ""}: ${c.text}`
        ).join("\n");
    }
    const cid = String(args.comment_id || "").trim();
    if (action === "resolve") {
        if (!cid) return "FAILED: send comment_id to resolve.";
        return (await setCommentResolved(page._id, cid, true)) ? `Comment ${cid} marked resolved.` : `FAILED: comment ${cid} was not found.`;
    }
    if (action === "reply") {
        const text = checkCommentText(args.text);
        if (!text.ok) return `FAILED: ${text.error}`;
        if (cid && !(page.comments || []).some((c) => c.id === cid)) return `FAILED: comment ${cid} was not found.`;
        const c = await addComment(page._id, { user, text: text.value, replyTo: cid || null, byAi: true, version: kindOf(page) === "video" ? page.versions || 1 : null });
        return c ? `Reply added (${c.id}).` : "FAILED: this page has too many comments.";
    }
    return 'FAILED: action must be "list", "reply" or "resolve".';
}

// ---------------------------------------------------------------------------------------------------------
// make_video: the video is an artifact (owner, 2026-11-27)

/**
 * Before a video is made to update an artifact: whether this person may (their own video). Answers the reason it
 * can't, or "" when it can. `artifactId` is the id or the /p/ link.
 */
export async function videoArtifactProblem(user, artifactId) {
    const id = idFrom(artifactId);
    if (!id) return "";
    const page = await findPage(id, "owner kind");
    if (!page) return `artifact ${id} was not found.`;
    if (!isOwner(page, user?._id)) return "only the person who owns this video can change it.";
    if (kindOf(page) !== "video") return `${id} is a web page, not a video. Leave artifactId out to make a new video.`;
    return "";
}

/**
 * Saves a made video as an artifact: a new private page of kind "video" owned by `user`, or (artifactId) a new
 * version of the person's own video at the same link. `video`: { url, poster, stills, seconds, width, height, fps,
 * scenes: [{ title, start, end, thumb }], sourceHtml }. Answers { id, title, versions, link } or throws.
 * The HTML it was made from goes to file storage (the record keeps its key, video.sourceKey).
 */
export async function saveVideoArtifact(user, { artifactId = "", title = "", video }) {
    if (!user?._id) throw new Error("no signed-in user.");
    // (the HTML it was made from is kept for the AI to change the video later; one bigger than the limit is left
    // out and read_page says it was not kept)
    const source = byteSize(video?.sourceHtml) > VIDEO_SOURCE_MAX_BYTES ? "" : String(video?.sourceHtml || "");
    const made = withoutSource(video || {});
    const id = idFrom(artifactId);
    if (id) {
        const problem = await videoArtifactProblem(user, id);
        if (problem) throw new Error(problem);
        const kept = source ? await putText("video", id, source) : null;
        const set = { kind: "video", video: { ...made, sourceHtml: "", ...(kept ? { sourceKey: kept.key } : {}) } };
        if (String(title ?? "").trim()) set.title = cleanTitle(title);
        // (the owner again in the filter: the video changes only while it is still theirs. The record as it was
        // before the change is asked for: it has the key of the HTML the version before was made from)
        let before;
        try {
            before = await SharePage.findOneAndUpdate({ _id: id, owner: user._id }, { $set: set, $inc: { versions: 1 } }, { new: false, runValidators: true }).select("title versions video.sourceKey");
        } catch (e) {
            await dropText(kept?.key);
            throw e;
        }
        if (!before) {
            await dropText(kept?.key);
            throw new Error("only the person who owns this video can change it.");
        }
        await dropText(before.video?.sourceKey);
        return { id: String(before._id), title: set.title || before.title, versions: (before.versions || 1) + 1, link: pageLink(before._id) };
    }
    const page = await createVideo({ owner: user._id, title: cleanTitle(title), visibility: "private" }, made, source);
    return { id: String(page._id), title: page.title, versions: page.versions, link: pageLink(page._id) };
}

// ---------------------------------------------------------------------------------------------------------
// The Library's Share button: a Library file shared like a page (kind "file", owner, 2026-11-30)

/**
 * The share page of one of the person's own Library files: the one already made for it, or a new private one (its
 * title is the file's name). Answers the page id, or throws when the file is not the person's or not in the Library.
 */
export async function libraryFileShare(user, fileId) {
    if (!user?._id || !mongoose.isValidObjectId(fileId)) throw new Error("That file was not found in your Library.");
    const { default: AiLibraryFile } = await import("../models/AiLibraryFile.js");
    const file = await AiLibraryFile.findOne({ _id: fileId, user_id: user._id, deleted_at: null }).lean();
    if (!file) throw new Error("That file was not found in your Library.");
    const had = await SharePage.findOne({ owner: user._id, kind: "file", "file.library_id": file._id }).select("_id").lean();
    if (had) return String(had._id);
    const page = await SharePage.create({
        owner: user._id,
        title: cleanTitle(file.original_name || "Shared file"),
        kind: "file",
        file: {
            library_id: file._id, url: file.cdn_url, thumb: file.thumbnail_url || "", name: file.original_name || "", mime: file.mime_type || "",
            file_type: file.file_type || "other", size: file.size_bytes || 0, width: file.width ?? null, height: file.height ?? null,
        },
        visibility: "private",
    });
    return String(page._id);
}

/**
 * The person's Library files that are shared: [{ fileId, pageId, visibility, people, views, link }] (a file counts
 * as shared once its page is open to the link or to at least one person).
 */
export async function libraryShares(user) {
    const pages = await SharePage.find({ owner: user._id, kind: "file" }).select("file.library_id visibility members views downloads expiresAt updatedAt").sort({ updatedAt: -1 }).lean();
    return pages
        .filter((p) => p.file?.library_id && (p.visibility === "link" || (p.members || []).length > 0))
        .map((p) => ({
            fileId: String(p.file.library_id), pageId: String(p._id), visibility: p.visibility, people: (p.members || []).length, views: p.views || 0,
            downloads: p.downloads || 0, expiresAt: p.expiresAt || null, link: pageLink(p._id), updatedAt: p.updatedAt,
        }));
}

const VIEWERS_MAX = 500;

/**
 * Someone opened (`what` "view") or downloaded (`what` "download") a shared file: their row in its viewers goes up
 * (a new row the first time), and a download counts on the file. Its owner is not counted.
 */
export async function noteFileVisit(page, user, what = "view") {
    if (!user?._id || isOwner(page, user._id)) {
        if (what === "download") await SharePage.updateOne({ _id: page._id }, { $inc: { downloads: 1 } }, { timestamps: false }).catch(() => {});
        return;
    }
    const now = new Date();
    const inc = what === "download" ? { "viewers.$.downloads": 1, downloads: 1 } : { "viewers.$.count": 1 };
    const set = what === "download" ? {} : { "viewers.$.last": now };
    try {
        const hit = await SharePage.updateOne({ _id: page._id, "viewers.userId": user._id }, { $inc: inc, $set: { ...set, "viewers.$.name": userName(user), "viewers.$.email": normEmail(user.email) } }, { timestamps: false });
        if (hit.matchedCount) return;
        await SharePage.updateOne(
            { _id: page._id, [`viewers.${VIEWERS_MAX - 1}`]: { $exists: false } },
            {
                $push: { viewers: { userId: user._id, name: userName(user), email: normEmail(user.email), first: now, last: now, count: 1, downloads: what === "download" ? 1 : 0 } },
                ...(what === "download" ? { $inc: { downloads: 1 } } : {}),
            },
            { timestamps: false },
        );
    } catch (e) {
        console.error("[share-pages] noting a file visit:", e?.message || e);
    }
}
const userName = (u) => String(u?.name || u?.email || "").trim();

/** How long a shared file stays shared: "1d", "7d", "30d", or "never". Answers the date (null: never), or throws. */
export function expiryFrom(v) {
    const days = { "1d": 1, "7d": 7, "30d": 30 }[String(v)];
    if (String(v) === "never") return null;
    if (!days) throw new Error('expiresIn must be "1d", "7d", "30d" or "never".');
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

/** A Library file deleted for good: its share pages go too (their link would point to nothing). */
export async function dropLibraryShares(fileIds) {
    const ids = (fileIds || []).filter(Boolean);
    if (!ids.length) return;
    await SharePage.deleteMany({ kind: "file", "file.library_id": { $in: ids } }).catch((e) => console.error("[share-pages] dropping file shares:", e?.message || e));
}
