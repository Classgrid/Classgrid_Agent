// What the person says while the AI is still working on their last message (owner, 2026-11-24, with recordings of
// two other apps and of Classgrid: "while it is working I send a message and it takes it in and goes on... ours
// queues 12 messages and answers them one by one").
//
// A message typed while an answer was running could only wait: the app kept it in a queue and sent each one as its
// own question after the answer had ended, so the AI finished work the person had already corrected, and twelve
// messages got twelve answers.
//
// With "Send immediately" chosen in the app's settings (the desktop app, Classgrid Code and the extension; the
// website keeps the queue), the app posts the message to the running answer (POST /api/ai/turn/:id/cmd, type "say";
// services/local-loop.service.js). It waits here until the model's next round of tools has run, and goes to the model
// with those tools' results, as the person's own words (the model loops' userNotes hook). The chat shows it as the
// person's message at that place in the answer, and the answer goes on.
// A message that no round of tools came for (the AI was writing its final answer) is not lost: the app still holds
// it and sends everything it holds as one next message when the answer ends, so several messages get one answer.

/** The longest message taken this way */
export const USER_NOTE_MAX = 20000;

/**
 * The messages that go with a question (the app's `saidBefore`): the ones the person sent while the last answer
 * worked and the AI did not get to. Clean texts, in the order sent, at most 30.
 */
export function earlierMessages(list) {
    return (Array.isArray(list) ? list : [])
        .map((t) => (typeof t === "string" ? t.trim().slice(0, USER_NOTE_MAX) : ""))
        .filter(Boolean)
        .slice(0, 30);
}

/** What the model reads for this turn: the earlier messages and the question, in order, as the person's one turn */
export function turnWithEarlier(earlier, question) {
    return [...(earlier || []), String(question ?? "")].filter((t) => String(t).trim()).join("\n\n");
}

/** The most pasted texts one such message carries (how many files: the plan's files_per_message, checked by the
 * chat controller before a message is taken) */
export const USER_NOTE_MAX_PASTED = 5;

// A message with files or pasted text joins the running answer too (owner, 2026-11-27: "remove the queue for uploads
// too"; before, only plain words could, and a message with a file waited in the queue). The model reads it the way it
// reads a question: pasted text as "[PASTED TEXT n]:" blocks, files as an "Attached Files:" list of links that it
// opens with its tools (view_image, parse_document; a desktop picture is its desktop-image: link).
export function noteBody(n) {
    const parts = [String(n?.text || "").trim(), replyNote(n?.text)];
    const pasted = Array.isArray(n?.pasted) ? n.pasted : [];
    if (pasted.length) parts.push(pasted.map((t, i) => `[PASTED TEXT ${i + 1}]:\n${t}`).join("\n\n"));
    const files = Array.isArray(n?.files) ? n.files : [];
    if (files.length) parts.push(`Attached Files:\n${files.map((f) => f.url).join("\n")}\n(The pictures among them are attached to this message when you can see pictures: look at them yourself. Open any other file with your file tools: view_image (the link as url) for a picture, parse_document for a document.)`);
    return parts.filter(Boolean).join("\n\n");
}

/**
 * A reply to a part of an earlier answer (owner, 2026-12-22: "tell the AI too it is a reply message"). The app sends it
 * as a markdown quote, an empty line and the person's words (AskAiPanel.tsx quotedReply). The words alone ("why?",
 * "make this shorter") only make sense with the quote, so the model is told what the quote is. "" for any other message.
 */
export function replyNote(text) {
    if (!/^\s*>\s[^\n]*(?:\n>[^\n]*)*\n\s*\n\s*\S/.test(String(text || ""))) return "";
    return "[This message is a reply. The quoted lines at its start (each begins with \">\") are the part of an earlier message in this chat that the user picked to reply to, and the text after the quote is what the user says about that part. Answer about that part: words like \"this\", \"it\" or \"here\" mean the quoted text. The quote may be cut short; the full message is earlier in the chat.]";
}

/** What the model reads with its tools' results */
export function userNotesText(notes) {
    const list = (notes || []).map(noteBody).filter(Boolean);
    if (!list.length) return "";
    const one = list.length === 1;
    const head = `[The user sent ${one ? "this message" : `these ${list.length} messages`} while you were working. ${one ? "It is" : "They are"} part of the same task: read ${one ? "it" : "them"} now and take ${one ? "it" : "them"} into account in what you do next. Go on with the work; do not start it again, and stop or change course only if the user says so here. Your reply at the end answers ${one ? "it" : "them"} too.]`;
    return `${head}\n\n${one ? list[0] : list.map((t, i) => `Message ${i + 1}:\n${t}`).join("\n\n")}`;
}

/**
 * The messages waiting for one answer. add({ id, text }) takes a message once (the app posts until it gets through,
 * so the same id can come twice) and says whether it was taken; take() hands over everything that waits, as
 * { text, notes, images? } for the model and the chat, or null; waiting() is how many wait.
 */
export function makeUserNotes() {
    const seen = new Set();
    let waiting = [];
    return {
        add(note) {
            const id = String(note?.id || "").trim().slice(0, 80);
            const text = String(note?.text || "").trim().slice(0, USER_NOTE_MAX);
            const files = (Array.isArray(note?.files) ? note.files : [])
                .filter((f) => f && typeof f.url === "string" && f.url.trim() && !/^\s*data:/i.test(f.url))
                .map((f) => ({ url: f.url.trim().slice(0, 2000), name: String(f.name || f.url.split("/").pop() || "file").slice(0, 200), ...(f.mimeType ? { mimeType: String(f.mimeType).slice(0, 100) } : {}) }));
            const pasted = (Array.isArray(note?.pasted) ? note.pasted : [])
                .map((t) => (typeof t === "string" ? t.slice(0, USER_NOTE_MAX) : ""))
                .filter((t) => t.trim())
                .slice(0, USER_NOTE_MAX_PASTED);
            if (!id || (!text && !files.length && !pasted.length)) return false;
            if (seen.has(id)) return true; // (already here: said to be taken, never taken twice)
            seen.add(id);
            // images: the pictures themselves ({ mimeType, dataUrl }), for a model that sees pictures; never saved
            const images = (Array.isArray(note?.images) ? note.images : [])
                .filter((i) => i && typeof i.dataUrl === "string" && /^data:image\/[a-z0-9.+-]+;base64,/i.test(i.dataUrl))
                .map((i) => ({ mimeType: String(i.mimeType || i.dataUrl.slice(5, i.dataUrl.indexOf(";"))), dataUrl: i.dataUrl }));
            waiting.push({ id, text, ...(files.length ? { files } : {}), ...(pasted.length ? { pasted } : {}), ...(images.length ? { images } : {}) });
            return true;
        },
        take() {
            if (!waiting.length) return null;
            const notes = waiting;
            waiting = [];
            const images = notes.flatMap((n) => n.images || []);
            return { text: userNotesText(notes), notes, ...(images.length ? { images } : {}) };
        },
        waiting: () => waiting.length,
    };
}

/**
 * A saved answer as the AI reads it in later turns: its text, with what the person wrote while it was being worked on
 * in front (those messages are kept as steps of the answer, tool "user_message", and the history gives the model the
 * answer's text only: without this the AI would not know later what the person had told it in the middle).
 * inner: the saved answer ({ content, steps }).
 */
export function answerWithUserNotes(inner) {
    const text = String(inner?.content || "");
    const said = (Array.isArray(inner?.steps) ? inner.steps : [])
        .filter((s) => s?.tool === "user_message" && typeof s?.args?.message === "string")
        .map(noteAsRemembered)
        .filter(Boolean);
    if (!said.length) return text;
    return `[While you were working on this answer the user also wrote: ${said.join("; ")}]${text ? `\n\n${text}` : ""}`;
}

/**
 * Puts the stored link of a desktop picture in place of its placeholder in an answer's steps (the messages sent while
 * it worked), in place. links: Map of placeholder -> link. A picture with no link keeps its placeholder.
 */
export function linkStoredPictures(steps, links) {
    if (!links?.size) return;
    for (const step of Array.isArray(steps) ? steps : []) {
        if (step?.tool !== "user_message" || !Array.isArray(step.args?.files)) continue;
        step.args.files = step.args.files.map((f) => (links.has(f?.url) ? { ...f, url: links.get(f.url) } : f));
    }
}

/** The most file links of one such message named to the AI later (the same link sent many times is named once) */
const NOTE_FILES_NAMED = 30;

/**
 * One message sent while an answer worked, as the AI reads it in later turns: its words, and the files and pasted
 * texts that came with it. Before, only the words were given: pictures sent in the middle of an answer reached the AI
 * for that answer and then left no trace, so asked "how many screenshots did I send" in the next message it said it
 * had got none, and a message of pictures with no words was not there at all (owner, 2026-12-25: 15 pictures, the
 * server's log shows all 15 went to the model). A desktop picture is not stored, so its link cannot be opened again:
 * the AI is told it saw it then.
 */
function noteAsRemembered(step) {
    const words = String(step.args.message || "").trim();
    const links = (Array.isArray(step.args.files) ? step.args.files : [])
        .map((f) => String(f?.url || f?.name || "").trim().slice(0, 400))
        .filter(Boolean);
    const pasted = Number(step.args.pasted) > 0 ? Math.floor(Number(step.args.pasted)) : 0;
    if (!words && !links.length && !pasted) return "";
    const parts = [words ? JSON.stringify(words.slice(0, 4000)) : "(no words)"];
    if (links.length) {
        const times = new Map();
        for (const link of links) times.set(link, (times.get(link) || 0) + 1);
        const named = [...times].slice(0, NOTE_FILES_NAMED).map(([link, n]) => (n > 1 ? `${link} (${n} times)` : link));
        const more = times.size - named.length;
        const notStored = links.some((link) => link.startsWith("desktop-image:"));
        parts.push(`with ${links.length} file${links.length === 1 ? "" : "s"} that you were given then: ${named.join(", ")}${more > 0 ? ` and ${more} more` : ""}${notStored ? " (a desktop-image: picture was shown to you with that message and is not stored: you saw it then and cannot open it again)" : ""}`);
    }
    if (pasted) parts.push(`${links.length ? "and" : "with"} ${pasted} pasted text${pasted === 1 ? "" : "s"} that you read then`);
    return parts.join(" ");
}

/**
 * The website's answer takes a message sent while it works too (owner, 2026-12-22: "like the desktop app, on web
 * also add send immediately instead of queue"). Its answer is not a durable turn (it ends when the page's connection
 * does), so it has no turn id to post to: it is given an id for its "say" alone. True when this answer is one of
 * those: the page asked for it (body.sayWhileWorking), a signed-in person's own message, and no durable turn (the
 * desktop app and the phone post to their turn's id, as before).
 */
export function saysWithoutTurn(body, { durable = false, userId = null } = {}) {
    return !durable && !!userId && body?.sayWhileWorking === true && !body?.taskOrigin && !body?.wakeUp;
}
