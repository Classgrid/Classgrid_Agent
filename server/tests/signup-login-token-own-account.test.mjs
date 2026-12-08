// A login token used as the proof in the last step of sign-up (POST /api/auth/chat/finalize-onboarding) proves its own
// account only (owner, 2026-12-08). The step takes either the email ticket (bound to the email by the code sent to
// it) or, for an account that is already signed in and only finishing its setup, that account's login token. With
// the login token nothing tied the email in the request to the token when no account had that email yet: a signed-in
// person could have an account made in an address they never proved was theirs, marked verified, with a password of
// their choice, and the address's real owner was later signed into that same account.
// (the handler is read here, as tests/min-age.test.mjs reads it: it cannot be run without the whole server)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const src = fs.readFileSync(new URL("../src/controllers/auth.controller.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const start = src.indexOf("export const chatFinalizeOnboarding = async");
const body = src.slice(start, src.indexOf("\nexport const ", start + 10));

test("the handler was found", () => {
    assert.ok(start > 0 && body.length > 1000);
});

test("which proof was given is decided once, from the ticket's purpose", () => {
    assert.ok(body.includes("const byLoginToken = ticket?.purpose !== CHAT_EMAIL_TICKET_PURPOSE;"));
    // (the email ticket is still bound to the email it was sent to)
    assert.ok(body.includes("} else if (ticket.email !== email.toLowerCase()) {"));
});

test("with a login token the email must be the token's own account's, and no account is ever made", () => {
    const guard = "if (byLoginToken && (!user || user._id.toString() !== String(ticket.id))) {";
    const at = body.indexOf(guard);
    assert.ok(at > 0, "the check is there");
    // it answers like every other failed proof here
    assert.ok(body.slice(at, at + 220).includes("return res.status(401).json({ message: 'Email verification expired. Please verify your email again.' });"));
    // after the account under that email was read, and before anything is made, changed or sent
    assert.ok(at > body.indexOf("let user = await findByAnyEmail(User, email, '+password');"), "after the account is read");
    for (const later of ["new User(", "gateNewAccount(", "existingPhoneUser", "user.save("]) {
        const where = body.indexOf(later);
        assert.ok(where > 0, `${later} is in the handler`);
        assert.ok(at < where, `before ${later}`);
    }
});

test("the same decision, acted out: who gets through", () => {
    // (the two lines of the handler that decide, with the values they see)
    const refused = ({ byLoginToken, user, tokenId, ticketUid }) =>
        (!!user && !!ticketUid && String(user._id) !== String(ticketUid)) || (byLoginToken && (!user || String(user._id) !== String(tokenId)));
    const mine = { _id: "aaaaaaaaaaaaaaaaaaaaaaaa" }, theirs = { _id: "bbbbbbbbbbbbbbbbbbbbbbbb" };
    // A signed-in account finishing its own setup
    assert.equal(refused({ byLoginToken: true, user: mine, tokenId: mine._id, ticketUid: mine._id }), false);
    // A signed-in person naming an email no account has yet: was let through and an account made, now refused
    assert.equal(refused({ byLoginToken: true, user: null, tokenId: mine._id, ticketUid: mine._id }), true);
    // A signed-in person naming somebody else's account's email
    assert.equal(refused({ byLoginToken: true, user: theirs, tokenId: mine._id, ticketUid: mine._id }), true);
    // The email ticket (the code sent to that email was typed): a new account is made, an existing one finishes
    assert.equal(refused({ byLoginToken: false, user: null, tokenId: undefined, ticketUid: undefined }), false);
    assert.equal(refused({ byLoginToken: false, user: mine, tokenId: undefined, ticketUid: undefined }), false);
});
