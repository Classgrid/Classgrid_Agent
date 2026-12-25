// How long a sign-in lasts.
// The website's sign-in lasts a year, and every visit moves it on (/api/auth/me hands back a renewed token), so a
// person stays signed in until they log out themselves (owner, 2026-12-25: "keep it for 1 year ... till not did
// manually"; before, a Google or GitHub sign-in on the website lasted 24 hours and an email one 7 days, so people
// signed in again every day). The phone app already had a year. The desktop app, the editors and the super admin
// dashboard keep their own times: "Remember Me" 7 days, else 24 hours.

const YEAR = "365d";
const WEEK = "7d";
const DAY = "24h";
const SECONDS = { [YEAR]: 365 * 24 * 60 * 60, [WEEK]: 7 * 24 * 60 * 60, [DAY]: 24 * 60 * 60 };

const hostOf = (address) => {
    try { return new URL(String(address || "")).hostname.toLowerCase(); } catch { return ""; }
};

// classgrid.in and its addresses (chat.classgrid.in ...). Never the super admin dashboard.
const isWebsiteHost = (host) => (host === "classgrid.in" || host.endsWith(".classgrid.in")) && host !== "superadmin.classgrid.in";

/**
 * Is this sign-in made on the website?
 * A Google / GitHub sign-in comes back from their site, so its own signed state says where it began (oauthState:
 * { host, desktop }); every other request names its page in Origin, or in Referer when the address is the page's own.
 */
export function fromWebsite({ origin, referer, oauthState } = {}) {
    if (oauthState) return oauthState.desktop !== true && isWebsiteHost(String(oauthState.host || "").trim().toLowerCase());
    return isWebsiteHost(hostOf(origin) || hostOf(referer));
}

/** The token's lifetime: "365d", "7d" or "24h" */
export function signInLifetime({ mobileApp = false, website = false, rememberMe = false } = {}) {
    if (mobileApp || website) return YEAR;
    return rememberMe ? WEEK : DAY;
}

/** The same time for the sign-in cookie, in milliseconds */
export const signInCookieMs = (who) => SECONDS[signInLifetime(who)] * 1000;
