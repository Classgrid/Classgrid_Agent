import { useEffect, useSyncExternalStore } from "react";
import { fetchWithRescue } from "@/lib/rescue";

/**
 * The voice Classgrid speaks in: one choice for the account, the same in the phone app, the website and the desktop
 * app (owner, 2026-12-24). It is kept with the account (GET / PUT /api/ai/voice-choice); this computer keeps a copy so
 * it is there at once and without internet. Voice mode, Read aloud and Settings > Voice all use it from here.
 *
 * The list of voices is the server's (GET /api/ai/voices); the one below only fills the screen until it arrives.
 *
 * As on the phone (classgrid-mobile/src/lib/voice/voiceChoice.ts): a pick that could not be sent yet is kept as "unsent"
 * on this computer, so a restart does not lose it, and `owner` is the account it belongs to, so another account signing
 * in here never gets it and never sends it.
 */

export type VoiceChoice = { key: string; name: string; accent?: string; gender?: string; description?: string };

const VOICE_KEY = "classgrid.voice.choice"; // (the phone app's name for it)
const SYNC_KEY = "classgrid.voice.sync";
const SPEAK_KEY = "classgrid.voice.speak";
const DEFAULT_VOICE = "classgrid";
const REFRESH_MS = 30_000;

const BUILT_IN: VoiceChoice[] = [
  { key: "classgrid", name: "Classgrid", accent: "Classgrid", description: "Classgrid's own voice" },
  { key: "anika", name: "Anika", accent: "Indian", description: "Friendly and helpful" },
  { key: "ranbir", name: "Ranbir", accent: "Indian", description: "Neutral and clear" },
  { key: "alisha", name: "Alisha", accent: "Indian", description: "Soft and engaging" },
  { key: "raju", name: "Raju", accent: "Indian", description: "Natural and conversational" },
  { key: "tara", name: "Tara", accent: "Indian", description: "Conversational and expressive" },
  { key: "mark", name: "Mark", accent: "American", description: "Relaxed and natural" },
  { key: "hope", name: "Hope", accent: "American", description: "Upbeat and clear" },
  { key: "zara", name: "Zara", accent: "American", description: "Warm and real" },
  { key: "jessica", name: "Jessica", accent: "American", description: "Chatty and friendly" },
  { key: "adam", name: "Adam", accent: "American", description: "Bright and engaging" },
];

const saved = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const save = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage blocked: for now only */ } };

const url = (path: string) => `${import.meta.env.VITE_API_URL || "https://api.classgrid.in"}${path}`;
const headers = (json = false): Record<string, string> => {
  const token = saved("token");
  return { ...(json ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
};

/** The signed-in account's id, read from its sign-in token; "" when there is none. */
const accountNow = (): string => {
  try {
    const payload = JSON.parse(atob((saved("token")?.split(".")[1] || "").replace(/-/g, "+").replace(/_/g, "/")));
    return payload?.id ? String(payload.id) : "";
  } catch { return ""; }
};

type Sync = { owner: string; unsent: boolean };
const readSync = (): Sync => {
  try {
    const kept = JSON.parse(saved(SYNC_KEY) || "null");
    return { owner: typeof kept?.owner === "string" ? kept.owner : "", unsent: kept?.unsent === true };
  } catch { return { owner: "", unsent: false }; }
};
let sync = readSync();
const setSync = (next: Sync) => { sync = next; save(SYNC_KEY, JSON.stringify(next)); };

let choice = saved(VOICE_KEY) || DEFAULT_VOICE;
let speaks = saved(SPEAK_KEY) !== "0";
let voices = BUILT_IN;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((fn) => fn());
export const subscribeVoice = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export const getVoiceChoice = () => choice;
/** Whether voice mode reads its answers aloud (this computer's own setting, as on the phone). */
export const getSpeaksAnswers = () => speaks;
export const setSpeaksAnswers = (on: boolean) => { speaks = on; save(SPEAK_KEY, on ? "1" : "0"); changed(); };

/** Each pick has a number, so an answer about an older one is never taken over a newer one. */
let picks = 0;
let refreshedAt = 0;
let refreshedFor = "";
let listAsked = false;

async function send() {
  const pick = picks;
  const account = accountNow();
  try {
    const res = await fetchWithRescue(url("/api/ai/voice-choice"), { method: "PUT", credentials: "include", headers: headers(true), body: JSON.stringify({ voice: choice }) });
    // (a 4xx will not get better by sending it again)
    // (401: signed out for now, 404: a server without this route yet, 429: too many; those are tried again)
    const done = res.ok || (res.status >= 400 && res.status < 500 && ![401, 404, 429].includes(res.status));
    if (done && pick === picks && account === accountNow()) setSync({ owner: account, unsent: false });
  } catch { /* no internet: sent with the next refresh */ }
}

export function setVoiceChoice(key: string) {
  if (!key || key === choice) return;
  picks += 1;
  setSync({ owner: accountNow(), unsent: true });
  choice = key;
  save(VOICE_KEY, key);
  changed();
  void send();
}

/** The account's voice and the server's list, at most every 30 seconds. Failures are silent: what is here stays. */
export async function refreshVoice() {
  const account = accountNow();
  if (account === refreshedFor && Date.now() - refreshedAt < REFRESH_MS) return; // (another account is asked at once)
  refreshedAt = Date.now();
  refreshedFor = account;
  if (!listAsked) {
    listAsked = true;
    fetchWithRescue(url("/api/ai/voices"), { credentials: "include", headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!Array.isArray(body?.voices) || !body.voices.length) { listAsked = false; return; }
        voices = body.voices;
        changed();
      })
      .catch(() => { listAsked = false; });
  }
  // (the voice here was picked while another account was signed in)
  const foreign = !!sync.owner && !!account && sync.owner !== account;
  if (sync.unsent && !foreign) { await send(); return; }
  const pick = picks;
  try {
    const res = await fetchWithRescue(url("/api/ai/voice-choice"), { credentials: "include", headers: headers() });
    if (!res.ok) return;
    const body = await res.json();
    if (pick !== picks || account !== accountNow()) return; // (picked meanwhile, or another account: this answer is old)
    const theirs = typeof body?.voice === "string" && body.voice ? body.voice : null;
    // The account never picked: its own earlier pick on this computer goes up; another account's is not taken over
    if (!theirs && !foreign && choice !== DEFAULT_VOICE) { await send(); return; }
    setSync({ owner: account, unsent: false });
    const next = theirs || DEFAULT_VOICE;
    if (next !== choice) { choice = next; save(VOICE_KEY, next); changed(); }
  } catch { /* no internet */ }
}

const getVoices = () => voices;

export function useVoiceChoice(refreshOnFocus = true) {
  const key = useSyncExternalStore(subscribeVoice, getVoiceChoice, getVoiceChoice);
  const list = useSyncExternalStore(subscribeVoice, getVoices, getVoices);
  const speaksAnswers = useSyncExternalStore(subscribeVoice, getSpeaksAnswers, getSpeaksAnswers);
  useEffect(() => {
    if (!refreshOnFocus) return;
    // (picked on the phone meanwhile: the window coming back to the front takes it)
    const again = () => { void refreshVoice(); };
    again();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [refreshOnFocus]);
  return { voice: key, voices: list, speaksAnswers };
}

/** Classgrid's own voice first, then by accent, as the phone groups them. */
export function groupVoices(list: VoiceChoice[]): { title: string; voices: VoiceChoice[] }[] {
  const groups: { title: string; voices: VoiceChoice[] }[] = [];
  for (const v of list) {
    const title = v.key === DEFAULT_VOICE ? "Classgrid" : v.accent || "More voices";
    const group = groups.find((g) => g.title === title);
    if (group) group.voices.push(v);
    else groups.push({ title, voices: [v] });
  }
  return groups;
}

/** The samples fetched so far, kept while the app runs (one that failed is asked for again). */
const samples = new Map<string, Promise<Blob | null>>();
function sampleOf(key: string): Promise<Blob | null> {
  const kept = samples.get(key);
  if (kept) return kept;
  const asked = fetchWithRescue(url("/api/ai/speak"), { method: "POST", credentials: "include", headers: headers(true), body: JSON.stringify({ sample: key }) })
    .then((r) => (r.ok ? r.blob() : null))
    .catch(() => null)
    .then((blob) => { if (!blob) samples.delete(key); return blob; });
  samples.set(key, asked);
  return asked;
}

/** Fetches the samples ahead, one after another, so a voice is heard the moment it is picked. Stops at a failure. */
export async function prefetchSamples(keys: string[]) {
  for (const key of keys) if (!(await sampleOf(key))) return;
}

/** Plays a voice's short sample (not counted as a voice reply). `done` is true when it was heard to its end. */
export function playSample(key: string): { done: Promise<boolean>; stop: () => void } {
  const player = new Audio();
  const abort = new AbortController();
  const stop = () => { abort.abort(); player.pause(); };
  const done = (async () => {
    let sound = "";
    try {
      const blob = await sampleOf(key);
      if (!blob || abort.signal.aborted) return false;
      sound = URL.createObjectURL(blob);
      player.src = sound;
      return await new Promise<boolean>((resolve) => {
        player.onended = () => resolve(true);
        player.onerror = () => resolve(false);
        abort.signal.addEventListener("abort", () => resolve(false));
        player.play().catch(() => resolve(false));
      });
    } catch {
      return false;
    } finally {
      if (sound) URL.revokeObjectURL(sound);
    }
  })();
  return { done, stop };
}
