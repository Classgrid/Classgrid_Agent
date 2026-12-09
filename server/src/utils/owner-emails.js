// The owner's accounts, in one place. Every "only the owner" and "only Classgrid staff" check that goes by the
// account's email reads it from here.
//
// The two company addresses were written out at each check until 2026-12-09. That day the owner added his own Gmail
// account as an owner and master account too ("this email must override every single one, owner and master level"),
// after being told the risk: whoever can sign in to that Gmail account has the owner's power.

const clean = (email) => String(email || "").trim().toLowerCase();

/** The owner's accounts outside @classgrid.in. Each one counts as an owner AND as Classgrid staff, whatever its role. */
export const MASTER_EMAILS = ["nikhilsubsun123@gmail.com"];

/** Every owner account: the checks that only the owner passes (and the accounts nobody may suspend or delete) */
export const OWNER_EMAILS = ["nikhil.shinde@classgrid.in", "support@classgrid.in", ...MASTER_EMAILS];

export const isMasterEmail = (email) => MASTER_EMAILS.includes(clean(email));

export const isOwnerEmail = (email) => OWNER_EMAILS.includes(clean(email));

/** A Classgrid staff address: @classgrid.in, or one of the owner's own accounts outside it */
export const isClassgridEmail = (email) => clean(email).endsWith("@classgrid.in") || isMasterEmail(email);
