// A chat's compaction (owner, 2026-12-06, with the numbers of his own chat: "/compact" took what was sent on each step
// from 1.54 lakh tokens to 1.47 lakh, "do it").
//
// Before that day "/compact" only rewrote the chat's summary: the desktop app still sent the last 20 to 60 messages in
// full after it, each with the notes of its tool steps, up to 400,000 characters. So a compacted chat was nearly as
// heavy as before.
//
// Now a compaction really frees the chat:
//   - the summary is written up to the newest message, and from then on only the messages after it are sent (and the
//     one exchange before it, so the model sees what it was just doing);
//   - the chat stays in that state: every later message sends the summary and the messages since, until the next
//     compaction;
//   - the desktop app compacts by itself when the chat sent with a message grows past AUTO_COMPACT_CHARS, or when
//     more messages came since the summary than the history holds;
//   - how many tokens it freed is counted, shown, and told to the model so it can say it.
// Nothing is deleted: every message stays saved, and the model reads an old one with recall_chat.
//
// Where the pieces are: the mark that a chat is compacted and its count of messages since (services/
// ai-chat-history.service.js), the summary's writer (services/ai-chat.service.js triggerMemoryAgent), the request
// (controllers/ai-chat.controller.js).

/** The chat sent with a desktop message is compacted when it is longer than this (about 80,000 tokens). */
export const AUTO_COMPACT_CHARS = 320000;
/** A chat is not compacted by itself again until this many messages came since the last time (two full exchanges) */
export const AUTO_COMPACT_MIN_SINCE = 4;
/** The messages from before the summary that are still sent word for word: the last exchange. */
export const COMPACT_OVERLAP = 2;

const sizeOf = (m) => (typeof m?.content === "string" ? m.content.length : JSON.stringify(m?.content ?? "").length);
/** The characters of a list of history messages */
export const historyChars = (messages) => (Array.isArray(messages) ? messages.reduce((n, m) => n + sizeOf(m), 0) : 0);
/** About how many tokens that is (4 characters a token, the measure the plan's context window uses) */
export const tokensOf = (chars) => Math.max(0, Math.round((Number(chars) || 0) / 4));

/** How many messages a compacted chat sends: the ones since its summary, and the exchange before it. */
export function compactedDepth(since) {
    return Math.max(0, Math.floor(Number(since) || 0)) + COMPACT_OVERLAP;
}

/**
 * Whether the desktop app compacts the chat now, by itself: the history it is about to send is too long, or (in a
 * chat compacted before) more messages came since the summary than the history holds. Never with nothing to compact.
 */
export function needsCompaction({ desktop, chars, count, since = null, maxDepth }) {
    if (!desktop) return false;
    if (!(Number(count) > COMPACT_OVERLAP)) return false;
    // (just compacted: one very long answer must not make every message wait for a new summary)
    if (since !== null && Number(since) < AUTO_COMPACT_MIN_SINCE) return false;
    if (Number(chars) > AUTO_COMPACT_CHARS) return true;
    return since !== null && compactedDepth(since) > Number(maxDepth);
}

/** What a compaction freed: { before, after, freed } in tokens, from the characters sent before and after it. */
export function freedTokens(beforeChars, afterChars) {
    const before = tokensOf(beforeChars);
    const after = tokensOf(afterChars);
    return { before, after, freed: Math.max(0, before - after) };
}

const number = (n) => Number(n || 0).toLocaleString("en-IN");
/** The line shown while it happens */
// (no dots at its end: owner, 2026-12-06, "don't add ..., I hate dots, keep clean")
export const COMPACTING_LABEL = "Compacting the chat";
/** The line shown, and said, when it is done */
export const compactedLine = (numbers) => `Compacted the chat: about ${number(numbers?.freed)} tokens freed.`;
/** What the model is told after a compaction, so it says the numbers and knows the older messages are a summary now */
export function compactionNote(numbers, { asked }) {
    const said = `The chat sent to you went from about ${number(numbers.before)} to about ${number(numbers.after)} tokens: about ${number(numbers.freed)} tokens were freed.`;
    return asked
        ? ` ${said} Say that to the user in your first line, with the numbers.`
        : `\n\n--- CHAT COMPACTED ---\nThis chat was compacted just before this message, to free room: its earlier messages are now the summary in long_term_memory, and only the newest messages follow it in full. ${said} Start your answer with one short line that tells the user: "${compactedLine(numbers)}" Then go on with the user's message as usual. For the exact text of an older message call recall_chat, and read a file again when you need its current content.`;
}
