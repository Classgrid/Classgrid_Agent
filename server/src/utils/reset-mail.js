// A password reset email is never sent for a test account (owner, 2026-12-11: "every day I get 50 emails the same").
// The accounts given to app reviewers (play-review@example.com and the others, made with isSandbox) have addresses
// that are no real mailbox. Each "Forgot password" for one, pressed by a store's automatic test of the app, made
// Amazon SES refuse the email and send a notice of it to support@classgrid.in. For such an account nothing is sent
// and no reset link is made; the person asking gets the same answer as for any address, so nothing is told about
// the account.
//
// The reserved names (RFC 2606 and RFC 6761) can never be a real mailbox, whoever the account belongs to.
const RESERVED = /(^|\.)(example\.(com|org|net)|example|invalid|test|localhost)$/i;

/** True when no password reset email is to be sent to this account at this address. */
export function noResetMail(user, email) {
    if (user?.isSandbox === true) return true;
    const domain = String(email || "").trim().toLowerCase().split("@").pop() || "";
    return RESERVED.test(domain);
}
