// Where the spoken lines of voice mode are drawn among the chat's messages (owner, 2026-12-25).
//
// A spoken line is never saved in the chat: it lives in the open window, and remembers the message it was said after
// by that message's id. Message ids change: a chat loaded again from the server has the saved rows' ids in place of
// the ones this window gave its messages while they were sent. A line whose message id was gone used to be put at
// the very end of the list, so after a talk every new message and its answer were drawn ABOVE the whole talk, out of
// view ("the message goes but where it goes is not shown", "the answer shows, then hides"), and the answer being
// written was not the last one on the screen, so "Thinking" and its steps were not drawn.
//
// Now a line also remembers how many messages the chat had before it. Its place:
//   - after the message it was said after, while that message's id is still in the chat
//   - else after that many messages (never past the end of the chat as it was then)
// and never above a line that was said before it. So a line is never below a message that came after it.

/** A spoken line's place: the message it was said after (null: before every message) and how many came before it. */
export type PlacedLine = { after: string | null; count?: number };

/**
 * The chat's messages with the spoken lines among them. `lines` in the order they were said; `asMessage` makes the
 * list's own item from a line.
 */
export function placeVoiceLines<M extends { id: string }, L extends PlacedLine>(messages: M[], lines: L[], asMessage: (line: L) => M): M[] {
  if (!lines.length) return messages;
  const at = new Map<string, number>();
  messages.forEach((m, i) => { at.set(m.id, i); });
  // slots[n]: the lines drawn after the first n messages
  const slots: L[][] = Array.from({ length: messages.length + 1 }, () => []);
  let floor = 0;
  for (const line of lines) {
    const known = line.after !== null ? at.get(line.after) : undefined;
    const counted = Number.isFinite(line.count) ? Math.max(0, Math.floor(line.count as number)) : line.after === null ? 0 : messages.length;
    const slot = Math.max(floor, Math.min(messages.length, known !== undefined ? known + 1 : counted));
    floor = slot;
    slots[slot]!.push(line);
  }
  const out: M[] = [];
  for (let n = 0; n <= messages.length; n++) {
    if (n > 0) out.push(messages[n - 1]!);
    for (const line of slots[n]!) out.push(asMessage(line));
  }
  return out;
}

/**
 * Where a line said now goes: how many of the chat's messages come before it. While the chat's answer is still being
 * written, what is said goes above that answer, so the answer stays last on the screen.
 */
export function voicePlaceNow<M extends { id: string; role: string }>(messages: M[], generating: boolean): { lastId: string | null; lastCount: number } {
  const last = messages[messages.length - 1];
  if (!last) return { lastId: null, lastCount: 0 };
  const count = generating && last.role === "assistant" ? messages.length - 1 : messages.length;
  return { lastId: count > 0 ? messages[count - 1]?.id ?? null : null, lastCount: count };
}
