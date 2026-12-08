// The parts of "a message sent while the AI works" that need nothing from the app (no React, no network), so they
// can be checked on their own (server/tests/follow-up-parts.test.mjs). The rest, and the story, is lib/followUps.ts.

/** A file sent with such a message (already uploaded: its link; a desktop picture: its data: URL) */
export type NoteFile = { url: string; name: string; mimeType?: string };
/** A message that waits for the running answer's next step, with the files and pasted text that came with it */
export type SentNote = { id: string; text: string; files?: NoteFile[]; pasted?: string[] };

/**
 * What can join a running answer: words, files and pasted text (owner, 2026-11-27: "remove the queue for uploads
 * too"; until then a message with a file or pasted text waited in the queue). Code comments and a "/" command still
 * take the queue, and so does a message whose file is still uploading.
 */
export function plainFollowUp(m: { text: string; files?: number; pasted?: number; codeNotes?: number; uploading?: number }): boolean {
  const text = String(m.text || "").trim();
  if (text.startsWith("/") || m.codeNotes || m.uploading) return false;
  return !!(text || m.files || m.pasted);
}

/**
 * The messages that waited for the answer to end go out together, and stay separate messages: the last one is the
 * message that is sent, the ones before it go with it (`earlier`) and are drawn and saved as their own messages in
 * front of it. The AI reads them all and gives one answer. (They were joined into one bubble at first: owner,
 * 2026-11-24, "they were separate messages, you are merging them into one".) Their files and pasted text all go
 * with the message that is sent.
 */
export function waitedMessages(notes: SentNote[]): { earlier: string[]; last: string; files: NoteFile[]; pasted: string[] } | null {
  const texts = notes.map((n) => n.text.trim()).filter(Boolean);
  const files = notes.flatMap((n) => n.files || []);
  const pasted = notes.flatMap((n) => n.pasted || []);
  if (!texts.length && !files.length && !pasted.length) return null;
  return { earlier: texts.slice(0, -1), last: texts[texts.length - 1] ?? "", files, pasted };
}

/**
 * The id of the running command a command's box stands for, or null. The box has the command as the AI wrote it;
 * the computer got it from the server, which puts its own words in front of a PowerShell command
 * ("$ProgressPreference='SilentlyContinue'; ", server local-runner.service.js withQuietProgress). So the running
 * command is the same when it is the box's text, or ends with it. (Compared for the exact text only, the box never
 * found its command and went on showing "Waiting for output...": owner's test, 2026-11-24.)
 */
export function runningCommandFor(running: { id: string; command: string }[], shown: string): string | null {
  const text = String(shown || "").trim();
  if (!text) return null;
  const exact = running.find((r) => r.command === text);
  if (exact) return exact.id;
  return running.find((r) => r.command.endsWith(text))?.id ?? null;
}

/** The step an answer keeps for a message the person sent while it worked (the server saves the same one) */
export const USER_NOTE_TOOL = "user_message";
type StepLike = { id: string; type: string; tool?: string; args?: any };
export const isUserNoteStep = (s: StepLike | null | undefined): boolean => !!s && s.type === "tool" && s.tool === USER_NOTE_TOOL && typeof s.args?.message === "string";

/**
 * An answer's steps and thinking, cut where the person's messages came in: each part is the work up to a message
 * (`said`), the last part the work after the last one. The chat draws work, message, work, message, work, the way it
 * happened. `thoughtAt` on a message's step is how much of the thinking was written when it was read.
 * An answer with no such message is one part with everything (drawn as before).
 */
// The last cut for each steps array: an old answer gets the same steps array and thinking on every redraw of the
// chat, so it gets the same parts back and its steps are not drawn again (desktop lag fix, 2026-12-08). The
// result is only read, never changed.
const partsCache = new WeakMap<object, { thought: string; parts: any[] }>();
export function partsAtUserNotes<S extends StepLike>(steps: S[] | undefined, thought: string | undefined): { steps: S[]; thought: string; said?: string; saidId?: string; saidFiles?: NoteFile[]; saidPasted?: number }[] {
  const all = steps || [];
  const whole = String(thought || "");
  if (!all.some(isUserNoteStep)) return [{ steps: all, thought: whole }];
  const cached = steps ? partsCache.get(steps) : undefined;
  if (cached && cached.thought === whole) return cached.parts;
  const parts: { steps: S[]; thought: string; said?: string; saidId?: string; saidFiles?: NoteFile[]; saidPasted?: number }[] = [];
  let work: S[] = [];
  let from = 0;
  for (const s of all) {
    if (!isUserNoteStep(s)) { work.push(s); continue; }
    const at = Math.max(from, Math.min(whole.length, Number.isFinite(Number(s.args?.thoughtAt)) ? Number(s.args.thoughtAt) : whole.length));
    parts.push({ steps: work, thought: whole.slice(from, at), said: String(s.args.message), saidId: s.id, ...(Array.isArray(s.args?.files) && s.args.files.length ? { saidFiles: s.args.files } : {}), ...(Number(s.args?.pasted) > 0 ? { saidPasted: Number(s.args.pasted) } : {}) });
    work = [];
    from = at;
  }
  parts.push({ steps: work, thought: whole.slice(from) });
  if (steps) partsCache.set(steps, { thought: whole, parts });
  return parts;
}
