// The owner's accounts (utils/owner-emails.js; owner 2026-12-09: his own Gmail account is an owner and master account).
// Checked here:
//   - the two company addresses and the owner's Gmail are owners; any other address is not, a look-alike too
//   - the Gmail counts as a Classgrid staff address; another Gmail does not
//   - the AI's staff-only tool groups open for the Gmail whatever its role, and stay shut for a normal account and
//     for a staff role on an outside address (the old double lock is unchanged for everyone else)
// Run: node --test tests/owner-emails.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { OWNER_EMAILS, isOwnerEmail, isMasterEmail, isClassgridEmail } from "../src/utils/owner-emails.js";
import { TOOL_GROUPS, planToolsForMessage } from "../src/services/ai-tool-groups.js";

const GMAIL = "nikhilsubsun123@gmail.com";

test("the owner's accounts are owners, nobody else", () => {
    for (const e of ["nikhil.shinde@classgrid.in", "support@classgrid.in", GMAIL, "  NikhilSubSun123@Gmail.com "]) assert.equal(isOwnerEmail(e), true, e);
    for (const e of ["agent@classgrid.in", "nikhilsubsub123@gmail.com", "nikhilsubsun123@gmail.com.evil.io", "xnikhilsubsun123@gmail.com", "", null, undefined]) assert.equal(isOwnerEmail(e), false, String(e));
    assert.equal(OWNER_EMAILS.length, 3);
});

test("the Gmail is a master account and a staff address; the company addresses are not master", () => {
    assert.equal(isMasterEmail(GMAIL), true);
    assert.equal(isMasterEmail("nikhil.shinde@classgrid.in"), false);
    assert.equal(isClassgridEmail(GMAIL), true);
    assert.equal(isClassgridEmail("someone@classgrid.in"), true);
    assert.equal(isClassgridEmail("someone@gmail.com"), false);
});

test("staff-only tool groups: open for the Gmail, shut for others as before", () => {
    const staffGroups = TOOL_GROUPS.filter((g) => g.staffOnly);
    assert.ok(staffGroups.length > 0, "there are staff-only groups");
    const allTools = TOOL_GROUPS.flatMap((g) => g.tools).map((name) => ({ type: "function", function: { name } }));
    const open = (who) => {
        const plan = planToolsForMessage({ allTools, text: "hello", hasOrg: true, loadAll: true, ...who });
        return plan.staff;
    };
    assert.equal(open({ role: "user", email: GMAIL }), true);
    assert.equal(open({ role: "user", email: "someone@gmail.com" }), false);
    assert.equal(open({ role: "super_admin", email: "someone@gmail.com" }), false);
    assert.equal(open({ role: "user", email: "someone@classgrid.in" }), false);
    assert.equal(open({ role: "super_admin", email: "nikhil.shinde@classgrid.in" }), true);
});
