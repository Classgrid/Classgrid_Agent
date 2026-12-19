// When a person was last here, for the "Last seen" line on a profile in Grids chat (routes/org_chat.routes.js).
// Two times are kept on the user: lastSeen, written each time one of the person's connections closes
// (services/socket.service.js), and lastLoginAt, the last sign-in. A profile used to show the sign-in alone, so a
// person who stays signed in for days showed a "Last seen" days old a minute after leaving (owner, 2026-12-14).
// The answer is the later of the two; null when neither is known.
// lastSeen is also written while the person is using Classgrid (dueToNote below), so it no longer waits for a
// connection to close: a server restart writes nothing, a phone's chat opens no connection, and a connection that
// died silently is found hours later (owner, 2026-12-19: "last seen has issues").

/** @returns {string|null} ISO time, or null */
export function lastSeenOf(user) {
    const times = [user?.lastSeen, user?.lastLoginAt]
        .map((t) => (t ? new Date(t).getTime() : NaN))
        .filter((t) => !Number.isNaN(t));
    return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

// The time a person left, when one of their connections has closed. A connection answers the server's ping every
// 25 seconds; one that died without a goodbye (PC asleep, network gone, app killed) is only found much later, and
// the time it was found is not the time the person left: the last answered ping is.
export const QUIET_MS = 60 * 1000;
/** @returns {Date} */
export function leftAt(lastBeat, now = Date.now()) {
    const beat = Number(lastBeat) || 0;
    return new Date(beat && now - beat > QUIET_MS ? beat : now);
}

// A request from a signed-in person means they are here now: true at most once every 5 minutes a person (and a
// server process), and the caller then writes lastSeen.
export const NOTE_EVERY_MS = 5 * 60 * 1000;
const noted = new Map();
export function dueToNote(userId, now = Date.now(), kept = noted) {
    const id = String(userId || "");
    if (!id) return false;
    if (now - (kept.get(id) || 0) < NOTE_EVERY_MS) return false;
    if (kept.size > 50000) kept.clear();
    kept.set(id, now);
    return true;
}
