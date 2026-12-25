// The server's Anthropic keys (owner, 2026-12-25: "add this second key ... when the first API key failed then this
// will work"). Two lines of the server's .env, which every deploy writes from the GitHub secret PRODUCTION_ENV:
//   ANTHROPIC_API_KEY     the first key, asked first
//   ANTHROPIC_API_KEY_2   the second key, asked when Anthropic refuses the first one
//
// "Refuses the key" is a refusal for the key or its account, never for what the request asks: a key that is dead or
// not allowed (401, 403), no credit left or the account's own month limit reached (400 "credit balance", "usage
// limits"), too many requests or the spend limit (429). The request then goes out again with the other key, and only
// when no key is left does the answer move to Amazon Bedrock (services/claude-on-bedrock.js), as before. A failure on
// Anthropic's own side (no connection, 500 and above, a stream that went quiet) is not the key's: another key would
// meet the same servers, so those go to Bedrock at once.
//
// A refused key is remembered for a while, so the answers that follow start with the other key instead of each one
// failing on the first key again; after that time the first key is tried again (one quick request that is refused
// costs nothing).
// No key value is ever logged: a key is named "first" or "second".

const KEY_ENVS = ["ANTHROPIC_API_KEY", "ANTHROPIC_API_KEY_2"];
const KEY_NAMES = ["first", "second"];

export const REMEMBER_REFUSED_MS = 10 * 60 * 1000; // dead, not allowed, no credit, the month's limit
export const REMEMBER_BUSY_MS = 60 * 1000; // too many requests (429): it passes by itself

const refusedUntil = new Map(); // key -> the time until which it is not asked first

/** The keys that are set, in the order they are asked (the same key written on both lines counts once). */
export function anthropicKeys() {
    const keys = [];
    for (const name of KEY_ENVS) {
        const key = String(process.env[name] || "").trim();
        if (key && !keys.includes(key)) keys.push(key);
    }
    return keys;
}

/** True when the server has an Anthropic key at all. */
export const hasAnthropicKey = () => anthropicKeys().length > 0;

const remembered = (key, now) => (refusedUntil.get(key) || 0) > now;

/** The key to ask now: the first that was not refused lately; the first one when all were ("" when none is set). */
export function anthropicKey(now = Date.now()) {
    const keys = anthropicKeys();
    return keys.find((k) => !remembered(k, now)) || keys[0] || "";
}

/** "first" or "second": how a key is named in the log (never its value). */
export function anthropicKeyName(key) {
    const at = KEY_ENVS.findIndex((name) => String(process.env[name] || "").trim() === key && !!key);
    return at < 0 ? "unknown" : KEY_NAMES[at];
}

/**
 * True when Anthropic refused the request for the key or its account. `err`: the SDK's error, or
 * { status, message } of a plain fetch's answer.
 */
export function anthropicKeyRefused(err) {
    if (!err) return false;
    if (err?.name === "AbortError" || err?.name === "APIUserAbortError") return false;
    const status = Number(err.status) || 0;
    const type = String(err.type || err.error?.error?.type || "");
    const said = String(err.message || "");
    if (status === 401 || status === 403 || status === 429) return true;
    if (status === 400) return /credit balance|billing|usage limits/i.test(said);
    if (status) return false;
    // (no status: Anthropic's own error event in the middle of a stream names its kind)
    return ["authentication_error", "permission_error", "billing_error", "rate_limit_error"].includes(type);
}

/** A key Anthropic refused is not asked first for a while (a minute for "too many requests", ten for the rest). */
export function noteKeyRefused(key, err = null, now = Date.now()) {
    if (!key) return;
    const busy = Number(err?.status) === 429 || String(err?.type || err?.error?.error?.type || "") === "rate_limit_error";
    refusedUntil.set(key, now + (busy ? REMEMBER_BUSY_MS : REMEMBER_REFUSED_MS));
}

/**
 * The key that takes over from a refused one: the first key this answer has not tried and that was not refused
 * lately ("" when there is none: the answer moves to Bedrock). `tried`: the keys this answer was refused with.
 */
export function nextAnthropicKey(tried, now = Date.now()) {
    const seen = tried instanceof Set ? tried : new Set(tried || []);
    return anthropicKeys().find((k) => !seen.has(k) && !remembered(k, now)) || "";
}

/** For tests: what this process remembers is forgotten. */
export const forgetRefusedKeys = () => { refusedUntil.clear(); };
