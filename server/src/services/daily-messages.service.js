// The plan's messages a day (PlanConfig.messages_per_day; owner, 2026-11-30, for the launch: the Free plan had "no
// limit inside a chat", so one person could send hundreds of messages a day on Claude Haiku). Counted per person
// from midnight India time, in Redis with one INCR per message (atomic, so messages sent at the same moment can't
// pass the number together). A count that can't be read never blocks, like the plan's other counters.
// Only a message that was really taken uses one up (owner, 2026-12-08): a message the server refuses after its
// place in the day was taken gets that place back (giveBackDailyMessage).
import redis from "../config/redis.js";

/** Today in India time, as 2026-11-30 */
export function indiaDay(now = Date.now()) {
    return new Date(now + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** When today's count goes back to 0: the next midnight India time (the end of indiaDay), as a Date */
export function dailyMessagesResetAt(now = Date.now()) {
    const [y, m, d] = indiaDay(now).split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + 1) - 5.5 * 3600 * 1000);
}

const key = (userId, day) => `msgday:${userId}:${day}`;

/**
 * The plan's messages a day as this count reads it: a number (0: none at all), or null when the plan has no such
 * limit (no plan row, no number, -1). `plan` is the person's plan row (planOf).
 */
export function dailyMessageLimit(plan) {
    const limit = Number(plan?.messages_per_day);
    return !plan || !Number.isFinite(limit) || limit < 0 ? null : limit;
}

/**
 * Takes one of today's messages for this person: { ok: true } when there is one left (or the plan has no limit), or
 * { ok: false, limit } when today's are used up. `plan` is the person's plan row (planOf).
 * When the message was really counted, the answer also says so: { ok: true, taken: true, day } (the India day it
 * was counted on). That answer is what giveBackDailyMessage takes, should the message be refused after all.
 */
export async function takeDailyMessage(userId, plan) {
    const limit = dailyMessageLimit(plan);
    if (!userId || limit === null) return { ok: true };
    if (limit === 0) return { ok: false, limit: 0 };
    try {
        if (redis.status && redis.status !== "ready") return { ok: true };
        const day = indiaDay();
        const k = key(String(userId), day);
        const [[, n]] = await redis.multi().incr(k).expire(k, 2 * 86400).exec();
        if (Number(n) <= limit) return { ok: true, taken: true, day };
        await redis.decr(k).catch(() => {});
        return { ok: false, limit };
    } catch {
        return { ok: true };
    }
}

// One step in Redis: the day's count goes down by one, and never below 0 (a count that is gone or already 0 stays)
const GIVE_BACK = "local n = tonumber(redis.call('GET', KEYS[1])) if n and n > 0 then redis.call('DECR', KEYS[1]) return 1 else return 0 end";

/**
 * Gives back a message takeDailyMessage took, for a message the server then refused for another reason (the chat's
 * project is switched off, the usage limit just before the model is asked): a refused message costs none of the
 * day's. `taken` is the answer takeDailyMessage gave for that message.
 * - Only a message that was really counted is given back (nothing for a plan with no limit, a refused take, or a
 *   count that couldn't be read).
 * - Once: the answer is marked as given back, so a second call for the same message does nothing.
 * - On the day it was counted: a message taken just before midnight is not taken off the next day's count.
 * - The count never goes below 0.
 * Returns true when the count went down by one. Never throws.
 */
export async function giveBackDailyMessage(userId, taken) {
    if (!userId || !taken || taken.taken !== true || !taken.day) return false;
    taken.taken = false; // (first, so two calls at the same moment can't both give it back)
    try {
        if (redis.status && redis.status !== "ready") return false;
        return Number(await redis.eval(GIVE_BACK, 1, key(String(userId), taken.day))) === 1;
    } catch {
        return false;
    }
}

/** How many messages this person has sent today (for the Launch page and the plan overview) */
export async function messagesToday(userId) {
    try { return Number(await redis.get(key(String(userId), indiaDay()))) || 0; } catch { return 0; }
}
