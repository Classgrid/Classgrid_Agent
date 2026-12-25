// Voice mode inside an editor (Classgrid Code, VS Code, Cursor, Antigravity): the editor's panel refused to start
// sound by itself, long after the click on the voice button (owner's test, 2026-12-25: "The voice could not play").
// So the one player and the one audio clock voice mode uses there are started inside that click, with a moment of
// silence, and used again for every answer after it. Outside an editor none of this is used.

const IN_EDITOR = import.meta.env.VITE_EDITOR === "1";

let audio: HTMLAudioElement | null = null;
let ctx: AudioContext | null = null;

/** A line in the editor's "Classgrid" log (Output panel), so a talk that went wrong there can be read afterwards. */
export function voiceLog(text: string) {
  if (!IN_EDITOR) return;
  try {
    (window as unknown as { classgridDesktop?: { log?: (kind: string, text: string) => void } }).classgridDesktop?.log?.("voice", text);
  } catch { /* no log */ }
}

/** A tenth of a second of silence, as a WAV address. */
const silence = () => {
  const samples = 800; // 8 kHz, 8-bit mono
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const put = (at: number, s: string) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  put(0, "RIFF"); view.setUint32(4, 36 + samples, true); put(8, "WAVE"); put(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  put(36, "data"); view.setUint32(40, samples, true);
  bytes.fill(128, 44);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i] ?? 0);
  return `data:audio/wav;base64,${btoa(s)}`;
};

/** Call inside the click that starts voice mode. */
export function unlockEditorSound() {
  if (!IN_EDITOR) return;
  try {
    if (!audio) audio = new Audio();
    audio.src = silence();
    audio.play().then(() => voiceLog("sound: the player started inside the click"), (e) => voiceLog(`sound: the player was refused inside the click (${e?.name || e})`));
  } catch (e) { voiceLog(`sound: no player (${e instanceof Error ? e.message : e})`); }
  try {
    if (!ctx || ctx.state === "closed") ctx = new AudioContext();
    const c = ctx;
    void c.resume().then(() => voiceLog(`sound: the audio clock is ${c.state}`), (e) => voiceLog(`sound: the audio clock was refused (${e?.name || e})`));
  } catch (e) { voiceLog(`sound: no audio clock (${e instanceof Error ? e.message : e})`); }
}

/** The player started inside the click (null outside an editor, or before any click). */
export const editorAudio = () => (IN_EDITOR ? audio : null);
/** The audio clock started inside the click (null outside an editor, or before any click). */
export const editorContext = () => (IN_EDITOR && ctx && ctx.state !== "closed" ? ctx : null);
