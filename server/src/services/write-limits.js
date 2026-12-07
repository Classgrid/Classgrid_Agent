// What the AI is told about how much it can write in one step, so it never tries the same too-long call again and
// again (owner, 2026-12-07: "add a rule into the system prompt: 1200 for an artifact and 2500 on the computer, tell
// what the limit is for a cloud project too; when it is not possible, make it into parts, don't keep writing or
// loop; add it so it is safe").
//
// The numbers themselves live where they are enforced, and are only read here:
//   - one step, every model, every app (a file in a cloud project, on the computer or in the Sandbox, or a reply):
//     services/answer-meter.js ROUND_OUTPUT_CAP, about ROUND_OUTPUT_LINES lines
//   - one part of an artifact, how many parts, and how big a page may be: services/page-parts.service.js and
//     services/share-page.helpers.js
//
// Two places tell the AI:
//   1. WRITE_LIMITS_PROMPT, in the system prompt of every chat: the limits, and what to do with something longer
//   2. cutOffAdvice(tool), the answer to a tool call that was cut off at the step limit: what to do now. Before
//      this, every model but Claude was only told "Invalid JSON arguments", so it sent the same call again.
import { ROUND_OUTPUT_LINES } from "./answer-meter.js";
import { PART_LINES, MAX_PARTS, SEND_IN_PARTS } from "./page-parts.service.js";
import { PAGE_HTML_MAX_BYTES } from "./share-page.helpers.js";

const n = (lines) => lines.toLocaleString("en-US");
// (after a call was cut off, the pieces are made well smaller than the limit: lines can be long)
export const PIECE_LINES = 1000;
const PAGE_MB = PAGE_HTML_MAX_BYTES / (1024 * 1024);

export const WRITE_LIMITS_PROMPT = `

HOW MUCH YOU CAN WRITE IN ONE STEP:
1. One step (one tool call, or one reply) holds at most about ${n(ROUND_OUTPUT_LINES)} lines of code or text. It is the same in a cloud project, on the user's computer and in the Sandbox. Writing less is always fine.
2. An artifact (publish_page) takes at most about ${n(PART_LINES)} lines in one call. A longer artifact is sent in parts: the first part with more: true, each next part with the draft_id you are given and more: true, and the last part with that draft_id and without more (at most ${MAX_PARTS} parts, ${PAGE_MB} MB in all).
3. A file longer than about ${n(ROUND_OUTPUT_LINES)} lines is written in pieces: create it with its first piece (ending at the end of a line), then add each next piece to the end of the file. In a project or on the computer, add a piece with edit_project_file (old_text = the last lines of the file, enough to match only once; new_text = those lines and then the next piece). In the Sandbox, append the piece to the file.
4. A call that was cut off was too long, and nothing of it was saved. Never send the same call again and never keep trying it: send it in smaller parts or pieces, as above. If it still does not fit, make the pieces smaller again and tell the user what you did.`;

/**
 * The answer to a tool call that was cut off at the step limit before its input was complete (it never ran): what
 * happened, and how to send it so that it fits.
 */
export function cutOffAdvice(toolName) {
    const name = String(toolName || "tool");
    const head = `Error: this ${name} call was cut off before its input was complete`;
    const never = "Do not send the same call again.";
    if (name === "publish_page") return `${head}, so nothing was published. ${never} ${SEND_IN_PARTS}`;
    if (name === "write_project_file") {
        return `${head}, so nothing was written. The file is too long for one call. ${never} Write it in pieces of at most about ${n(PIECE_LINES)} lines: create the file with its first piece (ending at the end of a line), then add each next piece to its end with edit_project_file (old_text = the last lines of the file, enough to match only once; new_text = those lines and then the next piece).`;
    }
    if (name === "edit_project_file") {
        return `${head}, so nothing was changed. ${never} Make the change in several smaller calls, each with at most about ${n(PIECE_LINES)} lines of new text.`;
    }
    if (name === "run_code") {
        return `${head}, so nothing was run. ${never} Send shorter code: a long file is written over several calls, the first creating it and each next one appending a piece of at most about ${n(PIECE_LINES)} lines to it.`;
    }
    return `${head}, so it did not run. ${never} Send it with shorter input, or split the work over several calls.`;
}
