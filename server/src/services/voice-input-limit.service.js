// The plan's voice input minutes per day (plans on, India time), for every place that turns a user's voice into
// text: voice notes in chats (routes/voice.routes.js) and the phone's voice mode (controllers/ai-voice.controller.js).
// A count that cannot be read never blocks. Past the day's minutes, each started minute is paid from top-up credits
// (extra-usage.service.js): the check says so with { extra: true } and countVoiceInput charges once the audio was heard
// (a voice-mode turn, whose seconds come in two parts, charges through voiceTurnInput: once for the whole turn).
import { planOf } from "./plan-limits.service.js";
import { usedToday, addToday, nextDayText } from "./plan-usage.service.js";
import { canPayExtra, chargeExtra, extraOfferText } from "./extra-usage.service.js";
import { deductTokens } from "./ai-credits.service.js";
import { listenCredits } from "./ai-token-pricing.js";
import redis from "../config/redis.js";

/** { allowed: true, extra?, price? } or { allowed: false, error } */
export async function voiceInputAllowed(user) {
    const plan = await planOf(user).catch(() => null);
    if (!plan) return { allowed: true };
    const cap = Number(plan.voice_input_minutes_per_day);
    if (cap < 0) return { allowed: true };
    const used = await usedToday(String(user._id), "voiceinput");
    if (cap > 0 && used / 60 < cap) return { allowed: true };
    const extra = await canPayExtra(user, "voiceinput");
    if (extra.allowed) return { allowed: true, extra: true, price: extra.price };
    if (cap === 0) return { allowed: false, error: `Voice input is not included in the ${plan.name} plan. Upgrade your plan, or type instead.${extraOfferText("voiceinput", extra.price, plan.key)}` };
    return { allowed: false, error: `You've used the ${cap} minutes of voice input a day of your ${plan.name} plan. It refills on ${nextDayText()}. Upgrade your plan, or type instead.${extraOfferText("voiceinput", extra.price, plan.key)}` };
}

/** The minutes one use of voice input costs past the day's minutes: every started minute, at least one */
export const extraVoiceMinutes = (seconds) => Math.max(1, Math.ceil((Number(seconds) || 0) / 60));

/** Counts the seconds that were heard on the day's minutes (and charges the extra minutes when the day's are used) */
export function countVoiceInput(user, gate, seconds) {
    addToday(String(user._id), "voiceinput", seconds).catch(() => {});
    if (gate?.extra) chargeExtra(user, "voiceinput", extraVoiceMinutes(seconds), gate.price).catch(() => {});
}

/**
 * The voice input of one voice-mode turn (ai-voice.controller.js), charged once (owner, 2026-12-04). A turn sent as
 * sound counts its seconds in two parts: the words when they are heard, and the rest of the turn (the quiet time
 * before it, the answer and its reading) when it is over. Each part went through countVoiceInput, which charges at
 * least one minute every time it runs: past the day's minutes one short turn paid the price of two minutes.
 * Now every part is counted on the day's minutes the moment it is known, as before, so the day's count stays right
 * also for a turn that is refused after it was heard; and the extra minutes are charged one time, when the turn is
 * over, for its whole length (every started minute of the turn, at least one for the turn).
 *   check(gate)     the day's check of this turn (voiceInputAllowed); a turn sent as text has none and pays nothing
 *   count(seconds)  a part of the turn: on the day's minutes now, and on the turn's length
 *   settle()        the turn is over, however it ended: charges once (a second call does nothing). Returns the minutes
 *                   charged, 0 when the turn pays nothing
 * Nothing here is waited for, and a count or a charge that fails never stops the turn.
 */
export function voiceTurnInput(user) {
    let gate = null, total = 0, settled = false;
    return {
        check(g) { gate = g || null; },
        count(seconds) {
            const s = Number(seconds) || 0;
            if (!user?._id || !(s > 0)) return;
            total += s;
            addToday(String(user._id), "voiceinput", s).catch(() => {});
        },
        settle() {
            if (settled) return 0;
            settled = true;
            if (!user?._id || !gate?.extra || !(total > 0)) return 0;
            const minutes = extraVoiceMinutes(total);
            chargeExtra(user, "voiceinput", minutes, gate.price).catch(() => {});
            return minutes;
        },
    };
}

/**
 * The seconds of sound that were really turned into text are cut as credits, like a model's answer: counted on the
 * session and the week, and past them on the person's credits (ai-token-pricing.js listenCredits). Only for sound
 * that went to speech-to-text, not for the quiet time voice mode also counts on the day's minutes. Not for extra
 * minutes past the day's number: those have their own fixed price (countVoiceInput). Never waited for.
 */
export function chargeListening(user, gate, seconds) {
    if (!user?._id || gate?.extra) return;
    const credits = listenCredits(seconds);
    if (!(credits > 0)) return;
    deductTokens(user._id, user.organization_id || null, credits, "weekly_free", { label: { model: "Classgrid Speech", what: "Voice input" } })
        .catch((e) => console.error("[voice input] the listening's credits could not be cut:", e.message));
}

// Voice mode counts the whole time it is in use, like a call (owner, 2026-11-15: "talked 45 minutes, it shows 1%";
// only the seconds of speech counted, so pauses, listening and waiting for the answer were free). Each turn counts
// from the end of the previous turn's reading to the end of its own: the quiet time the phone listened, the user's
// words, the answer and its reading. A quiet time longer than VOICE_GAP_MAX_S is taken as voice mode having been
// closed in between, and counts as VOICE_GAP_MAX_S.
export const VOICE_GAP_MAX_S = 120;
const clockKey = (userId) => `plan:voiceclock:${userId}`;

/** Seconds of quiet time before a turn that began at startedAtMs (0 for the first turn of a while) */
export async function voiceGapSeconds(userId, startedAtMs) {
    try {
        const last = Number(await redis.get(clockKey(userId)));
        if (!last || startedAtMs <= last) return 0;
        return Math.min((startedAtMs - last) / 1000, VOICE_GAP_MAX_S);
    } catch {
        return 0;
    }
}

/** A turn's reading ends at endMs: the next turn's quiet time is measured from there */
export async function setVoiceClock(userId, endMs) {
    try { await redis.set(clockKey(userId), String(Math.round(endMs)), "EX", 6 * 3600); } catch (e) { console.warn("[voice clock] could not set:", e.message); }
}

/** Raw 16-bit little-endian mono PCM as a WAV file (what the speech-to-text services take) */
export function pcmToWav(pcm, sampleRate = 16000) {
    const n = pcm.length - (pcm.length % 2);
    const b = Buffer.alloc(44 + n);
    b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVE", 8); b.write("fmt ", 12);
    b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sampleRate, 24);
    b.writeUInt32LE(sampleRate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
    pcm.copy(b, 44, 0, n);
    return b;
}
