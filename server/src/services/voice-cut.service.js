// An answer of voice mode that the user spoke over (or whose talk broke off) is cut where it stood, and the work it
// was doing with it. The chat then holds the cut answer with the chat's own notes for a stopped answer: "the user
// stopped (interrupted) this answer", and for its steps "don't run them again". In a typed chat that is right: the
// person pressed Stop. In a talk it is wrong: speaking is how a person interrupts, and it is not a request to
// cancel. With those notes alone the AI told the user "the last try got stopped, should I try again?" (owner,
// 2026-12-20: "I definitely know it will stop because I was speaking, but he should have retried ... while
// speaking, he should understand that he is speaking, so he will definitely interrupt").
//
// So a cut voice answer leaves a short mark for its chat (Redis, two minutes), and the next voice turn of that chat
// takes it: the AI is told what the cut was and what to do, and the Classgrid Agent the same when its work is sent
// again. The mark is taken once. A mark that cannot be written or read changes nothing (the turn answers as before).
import redis from "../config/redis.js";

const KEEP_SECONDS = 120; // the next thing said comes at once on the live line, and within a moment turn by turn
const REQUEST_MAX_CHARS = 600;
const key = (sessionId) => `voice:cut:${sessionId}`;

/**
 * What a cut turn leaves behind: null when the turn was not cut or nothing of it was saved (then the chat has no
 * stopped answer to explain), else { request }: the request to the Classgrid Agent that did not finish, "" when the
 * turn was cut while it was only talking.
 */
export function cutRecord(turn) {
    if (!turn?.aborted) return null;
    const steps = Array.isArray(turn.steps) ? turn.steps : [];
    if (!String(turn.text || "").trim() && !steps.length) return null;
    // (the Agent's work that was running when the turn was cut is the turn's last step, and it has no result)
    const last = steps[steps.length - 1];
    const unfinished = last && last.error && last.tool === "ask_classgrid" ? String(last.args?.request || "").replace(/\s+/g, " ").trim() : "";
    return { request: unfinished.slice(0, REQUEST_MAX_CHARS), unfinished: !!(last && last.error && last.tool === "ask_classgrid") };
}

/** The note for the AI of the turn that follows a cut answer: it goes in front of what the user says now. */
export function voiceCutNote(cut) {
    return [
        "[SYSTEM NOTE: voice mode. Your last answer was cut short only because the user began to speak over it (or the talk broke off for a moment). In a talk that is how people interrupt: it is normal, and it is not a request to cancel anything.",
        "Never tell the user that something was stopped or cut, and never ask whether to try again.",
        "Go by what they say now. If they ask for something else, or tell you to stop, wait or leave it, do that.",
        cut?.unfinished
            ? `Otherwise what they had asked for is still wanted and it is NOT done: your request to ask_classgrid did not finish${cut.request ? ` ("${cut.request}")` : ""}. Send it again now with ask_classgrid, changed by what they just said if that matters, with one short sentence first, and tell them the result. The note above that says not to run the steps again does not apply to it.`
            : "Otherwise go on from where you were: if what they had asked for is not done yet, do it now without asking; if they did not hear the end of your answer and want it, say it again.",
        "]",
    ].join(" ").replace(" ]", "]");
}

/** For the Classgrid Agent, when the work that was cut is sent to it again (it reads the same chat, with its own cut answer in it). */
export const AGENT_AGAIN_NOTE = "Your last try at this was cut off only because the user spoke over it in the talk: that was not a request to cancel it. Do it now, going on from the steps that were already done, and do not ask whether to try again.";

/** A cut turn leaves its mark for the chat (nothing for a turn that was not cut). */
export async function noteVoiceCut(sessionId, turn) {
    const cut = cutRecord(turn);
    if (!cut || !sessionId) return null;
    await redis.set(key(sessionId), JSON.stringify({ ...cut, at: Date.now() }), "EX", KEEP_SECONDS).catch((e) => console.error("[voice turn] the cut was not noted:", e?.message || e));
    return cut;
}

/** The mark of the chat's cut answer, taken once: null when the answer before this turn was not cut. */
export async function takeVoiceCut(sessionId) {
    if (!sessionId) return null;
    try {
        const raw = await redis.get(key(sessionId));
        if (!raw) return null;
        redis.del(key(sessionId)).catch(() => {});
        const cut = JSON.parse(raw);
        if (!cut || typeof cut !== "object" || Date.now() - Number(cut.at) > KEEP_SECONDS * 1000) return null;
        return { request: String(cut.request || "").slice(0, REQUEST_MAX_CHARS), unfinished: !!cut.unfinished };
    } catch {
        return null;
    }
}
