// The login tokens a request carries, in the order they are tried (owner, 2026-12-25).
//
// The website sends two: the token it saved in the browser (the "Authorization: Bearer" header) and the login cookie
// that every site under classgrid.in shares. Only the header's was ever read. A saved token outlives its sign-in (the
// person logged out on another Classgrid site or tab, the token ran out, the password changed), and from then on that
// site answered "not signed in" on every visit although the cookie held a good sign-in. A normal account got out of it
// by signing in again; the super admin's account could not (the chat's login page refuses it), so a page someone
// shared with it never opened.
//
// So: the header's token first, as before, then the cookie's when it is another one. The middleware goes on to the
// second only when the first is dead by itself (middleware/auth.middleware.js isAuthenticated). The cookie's token
// passes every check a token passes, so it gives nothing the cookie alone would not give with an empty header.

const clean = (t) => {
    const s = typeof t === "string" ? t.trim() : "";
    return !s || s === "null" || s === "undefined" ? "" : s;
};

/** [the header's token, the cookie's token when it is another one]: [] when the request carries none. */
export function requestTokens(req) {
    const auth = String(req?.headers?.authorization || "");
    const header = auth.startsWith("Bearer ") ? clean(auth.split(" ")[1]) : "";
    const cookie = clean(req?.cookies?.token) || clean(req?.cookies?.jwt);
    if (!header) return cookie ? [cookie] : [];
    return cookie && cookie !== header ? [header, cookie] : [header];
}

/** The token this request is signed in with: the one the middleware let in, else the first it carries ("" when none). */
export function signedInToken(req) {
    return clean(req?.authToken) || requestTokens(req)[0] || "";
}