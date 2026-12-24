// The language a person picked in "Language you speak" (a BCP-47 tag such as "mr-IN"), as the code ElevenLabs
// Scribe's `language_code` takes: the base ISO 639-1 code ("mr"). Only the languages the apps offer are passed on;
// anything else (nothing picked, "auto", an unknown or malformed value) is null, and the speech to text is asked
// exactly as before, with the language left for it to find. The phone app's list (classgrid-mobile
// src/lib/voice/voicePrefs.ts) and the desktop app's are these twelve.
const STT_LANGUAGES = new Set(["en", "hi", "mr", "gu", "ta", "te", "kn", "bn", "es", "fr", "de", "ja"]);

/** "mr-IN" -> "mr"; null for anything that is not on the list. Untrusted input: never throws. */
export function sttLanguage(code) {
    if (typeof code !== "string") return null;
    const tag = code.trim();
    if (!tag || tag.length > 20 || !/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(tag)) return null;
    const base = tag.split("-")[0].toLowerCase();
    return STT_LANGUAGES.has(base) ? base : null;
}
