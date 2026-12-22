// Settings → General → Input box → Queued messages: what happens to a message sent while the AI works. "queue": it
// waits until the answer has ended. "now": it is sent at once and joins the running answer ("Send immediately",
// utils/user-notes.js).
//
// The choice is kept with the account (User.input_settings.follow_up; owner, 2026-12-22: "send immediately is not
// saved for good: after an update or a change of account it goes back to queue ... save it to the database, not
// only locally ... the same on web"). Before that day it lived only in the app's own storage on the computer, which
// signing out empties and an update of the extension can lose.

export const FOLLOW_UP_MODES = ["queue", "now"];

/** The choice as it is saved: "queue" or "now"; null for anything else (never chosen, or not a choice) */
export const followUpChoice = (value) => (FOLLOW_UP_MODES.includes(value) ? value : null);

/** The account's saved choice (null until the person has picked one; the app then keeps showing its own) */
export const savedFollowUp = (user) => followUpChoice(user?.input_settings?.follow_up);
