// A password reset email is never sent for a test account or to an address that can be no real mailbox
// (utils/reset-mail.js). Run: node --test tests/reset-mail.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { noResetMail } from "../src/utils/reset-mail.js";

test("a test account gets no reset email, whatever its address", () => {
    assert.equal(noResetMail({ isSandbox: true }, "play-review@example.com"), true);
    assert.equal(noResetMail({ isSandbox: true }, "mcptest@gmail.com"), true, "its address is someone else's real mailbox");
});

test("an address on a reserved name gets none, a real one does", () => {
    for (const email of ["openai-review@example.com", "a@EXAMPLE.org", "a@mail.example.net", "a@something.test", "a@x.invalid", "a@localhost", " claude-review@example.com "]) assert.equal(noResetMail({}, email), true, email);
    for (const email of ["someone@gmail.com", "a@classgrid.in", "a@myexample.com", "a@example.co.in", "a@contest.io", "a@classgridtest.ac.in"]) assert.equal(noResetMail({ isSandbox: false }, email), false, email);
    assert.equal(noResetMail(null, ""), false);
    assert.equal(noResetMail(undefined, undefined), false);
});
