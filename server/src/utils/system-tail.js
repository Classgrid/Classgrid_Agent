// The part of the system prompt that is about one person (their name, saved notes, memory notes, skills, connected
// apps, where they work) comes after the fixed rules and in front of the conversation. When a line of it changes in
// the middle of a chat (the AI saved a memory note, a skill was added, an app was connected), a Claude model reads
// the whole chat again from that line on: its prompt cache is a prefix match (utils/tool-markers.js), and the chat
// can be 100,000 tokens.
//
// So a chat keeps the text it started with for as long as the model's cache can still hold the chat (the same
// history window, used in the last 50 minutes, the same model), and what changed since goes with the person's
// message as a short note ("this part is out of date / it now reads"), which costs only its own few words. When
// the window moves or the chat was left for an hour, the cache is gone anyway and the chat takes the new text.
// A change too big for a note (more than CHANGE_MAX characters) takes the new text at once.

export const tailKey = (sessionId) => `ai:systail:${sessionId}`;
export const TAIL_KEEP_MS = 50 * 60 * 1000;
const CHANGE_MAX = 6000;

/** The lines that differ between the kept text and the text of now, or null when more than a note can carry. */
export function tailChange(kept, fresh) {
    const a = String(kept ?? "").split("\n");
    const b = String(fresh ?? "").split("\n");
    let head = 0;
    while (head < a.length && head < b.length && a[head] === b[head]) head++;
    let tail = 0;
    while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    const was = a.slice(head, a.length - tail).join("\n").trim();
    const now = b.slice(head, b.length - tail).join("\n").trim();
    return was.length + now.length > CHANGE_MAX ? null : { was, now };
}

/** The note that goes with the person's message while the chat keeps its older text. */
export function tailChangeNote({ was, now }) {
    if (!was && !now) return "";
    return "\n\n--- YOUR INSTRUCTIONS CHANGED ---\nSince this chat began, part of the notes in your instructions above (about the user, your memory, skills, connected apps or where you work) changed."
        + (was ? `\nThis part is out of date, do not go by it any more:\n${was}` : "")
        + (now ? `\n${was ? "It now reads" : "This was added"}:\n${now}` : "\nNothing replaces it: it was taken out.");
}

/**
 * The text the chat sends as this part of the system prompt, and what to keep for the next message.
 * @param kept      what Redis holds for the chat: { text, windowAt, at, model } or null
 * @param fresh     the text as it is now
 * @param windowAt  the place in the stored history of the first message the model gets (not a number: not known)
 * @param model     the model answering
 * @param nowMs     Date.now()
 * @returns {{ text: string, note: string, keep: object | null }}
 */
export function pickTail({ kept, fresh, windowAt, model, nowMs }) {
    if (!Number.isInteger(windowAt)) return { text: fresh, note: "", keep: null };
    const start = { text: fresh, note: "", keep: { text: fresh, windowAt, at: nowMs, model } };
    const usable = kept && typeof kept.text === "string" && kept.windowAt === windowAt && kept.model === model && nowMs - Number(kept.at || 0) <= TAIL_KEEP_MS;
    if (!usable || kept.text === fresh) return start;
    const change = tailChange(kept.text, fresh);
    if (!change) return start;
    return { text: kept.text, note: tailChangeNote(change), keep: { ...kept, at: nowMs } };
}
