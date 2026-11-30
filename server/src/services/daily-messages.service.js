// The plan's messages a day (PlanConfig.messages_per_day; owner, 2026-11-30, for the launch: the Free plan had "no
// limit inside a chat", so one person could send hundreds of messages a day on Claude Haiku). Counted per person
// from midnight India time, in Redis with one INCR per message (atomic, so messages sent at the same moment can't
// pass the number together). A count that can't be read never blocks, like the plan's other counters.
import redis from "../config/redis.js";

/** Today in India time, as 2026-11-30 */
export function indiaDay(now = Date.now()) {
    return new Date(now + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

const key = (userId, day) => `msgday:${userId}:${day}`;

/**
 * Takes one of today's messages for this person: { ok: true } when there is one left (or the plan has no limit), or
 * { ok: false, limit } when today's are used up. `plan` is the person's plan row (planOf).
 */
export async function takeDailyMessage(userId, plan) {
    const limit = Number(plan?.messages_per_day);
    if (!userId || !Number.isFinite(limit) || limit < 0) return { ok: true };
    if (limit === 0) return { ok: false, limit: 0 };
    try {
        if (redis.status && redis.status !== "ready") return { ok: true };
        const k = key(String(userId), indiaDay());
        const [[, n]] = await redis.multi().incr(k).expire(k, 2 * 86400).exec();
        if (Number(n) <= limit) return { ok: true };
        await redis.decr(k).catch(() => {});
        return { ok: false, limit };
    } catch {
        return { ok: true };
    }
}

/** How many messages this person has sent today (for the Launch page and the plan overview) */
export async function messagesToday(userId) {
    try { return Number(await redis.get(key(String(userId), indiaDay()))) || 0; } catch { return 0; }
}
