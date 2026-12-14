// When a person was last here, for the "Last seen" line on a profile in Grids chat (routes/org_chat.routes.js).
// Two times are kept on the user: lastSeen, written each time one of the person's connections closes
// (services/socket.service.js), and lastLoginAt, the last sign-in. A profile used to show the sign-in alone, so a
// person who stays signed in for days showed a "Last seen" days old a minute after leaving (owner, 2026-12-14).
// The answer is the later of the two; null when neither is known.

/** @returns {string|null} ISO time, or null */
export function lastSeenOf(user) {
    const times = [user?.lastSeen, user?.lastLoginAt]
        .map((t) => (t ? new Date(t).getTime() : NaN))
        .filter((t) => !Number.isNaN(t));
    return times.length ? new Date(Math.max(...times)).toISOString() : null;
}
