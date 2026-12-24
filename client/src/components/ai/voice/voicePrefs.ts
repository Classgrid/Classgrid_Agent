import { useSyncExternalStore } from "react";

/**
 * The language the person speaks in voice mode, kept on this computer (the phone keeps its own the same way:
 * classgrid-mobile/src/lib/voice/voicePrefs.ts, with the same list and the same default). Settings > Voice sets it;
 * voice mode reads it.
 */

const LANGUAGE_KEY = "classgrid.voice.language";
export const DEFAULT_LANGUAGE = "en-IN";

export const LANGUAGES: { code: string; label: string }[] = [
  { code: "en-IN", label: "English (India)" },
  { code: "en-US", label: "English (US)" },
  { code: "en-GB", label: "English (UK)" },
  { code: "hi-IN", label: "Hindi" },
  { code: "mr-IN", label: "Marathi" },
  { code: "gu-IN", label: "Gujarati" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "kn-IN", label: "Kannada" },
  { code: "bn-IN", label: "Bengali" },
  { code: "es-ES", label: "Spanish" },
  { code: "fr-FR", label: "French" },
  { code: "de-DE", label: "German" },
  { code: "ja-JP", label: "Japanese" },
];

const known = (code: string | null): code is string => !!code && LANGUAGES.some((l) => l.code === code);
const read = () => {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    return known(saved) ? saved : DEFAULT_LANGUAGE;
  } catch { return DEFAULT_LANGUAGE; }
};

let language = read();
const listeners = new Set<() => void>();

export const getSpokenLanguage = () => language;
export const subscribeSpokenLanguage = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const setSpokenLanguage = (code: string) => {
  if (!known(code) || code === language) return;
  language = code;
  try { localStorage.setItem(LANGUAGE_KEY, code); } catch { /* storage blocked: for now only */ }
  listeners.forEach((fn) => fn());
};
export const useSpokenLanguage = () => useSyncExternalStore(subscribeSpokenLanguage, getSpokenLanguage, getSpokenLanguage);
