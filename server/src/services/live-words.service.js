// The words of what a person is saying, while they say it (owner, 2026-12-20: "ChatGPT shows it as soon as I speak
// the first word ... why do you not show it"; his words came on the screen only after his sentence was over, because
// Amazon's Sonic gives words only then). ElevenLabs' live speech-to-text is listened to beside Sonic: it sends the
// words so far about three times a second (measured that day with our key: the first word 0.75 s after the sound
// began, in English, Hindi and Marathi). These words are only SHOWN. Sonic still says when the person began and
// stopped, gives the words the answer is made from, and handles the interrupting.
//
// ElevenLabs' side (elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime, read that day):
//   wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=&audio_format=pcm_16000&commit_strategy=manual
//   [&language_code=], header xi-api-key
//   we send  { message_type: "input_audio_chunk", audio_base_64, commit, sample_rate }
//   it sends { message_type: "session_started" }, { message_type: "partial_transcript", text } (all the words since
//            the last commit, each time), { message_type: "committed_transcript", text }, and errors by their name
// A commit ends what was being said: the words after it start from nothing. It needs at least 0.3 s of sound since
// the last one, or ElevenLabs closes the hearing ("commit_throttled", measured); a commit of quiet is fine.
import WebSocket from "ws";
import { elevenLabsKeys } from "./elevenlabs.service.js";
import { spokenWords } from "./voice-heard.js";

const URL_BASE = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";
// The hearing models, the faster one first (measured: words about every 0.3 s; the older one about every second).
// ELEVENLABS_LIVE_WORDS_MODEL puts another one in front without a code change.
const models = () => [...new Set([String(process.env.ELEVENLABS_LIVE_WORDS_MODEL || "").trim(), "scribe_v3_live", "scribe_v2_realtime"].filter(Boolean))];
const SAMPLE_RATE = 16000;
const OPEN_WAIT_MS = 4000;
const WAITING_MAX_BYTES = SAMPLE_RATE * 2 * 3; // sound that came while the connection was being made: three seconds of it
const AFTER_CUT_MS = 1500; // words that still come this long after a cut are of what was said before it
const QUIET = Buffer.alloc(640).toString("base64"); // 20 ms of quiet: what keeps the line open
const CUT_QUIET = Buffer.alloc(SAMPLE_RATE * 2 * 0.32).toString("base64"); // what a commit carries: by itself enough sound for one
// What the hearing writes for the first moment of a sound before it knows the words ("Mm-hmm." came before "How
// does the internet work" in three of five tries): a sound of agreement alone is not shown
const ONLY_A_HUM = /^(m+[- ]?h+m+|m+h+m+|h+m+|u+h+|u+m+|e+r+m*)[.!?…]*$/i;
// ElevenLabs closes a hearing that got no sound for 15 seconds (measured); a little quiet now and then keeps it, so
// the next thing said is heard from its first word with no connection to make
const KEEP_OPEN_EVERY_MS = 8000;
let works = null; // the model and key that opened last: tried first the next time

/** "hi-IN" → "hi": the language picked in voice mode, as ElevenLabs names it; "" lets it find the language itself. */
export const liveWordsLanguage = (picked) => {
    const code = String(picked || "").trim().toLowerCase().split(/[-_]/)[0];
    return /^[a-z]{2,3}$/.test(code) && code !== "auto" ? code : "";
};

export const liveWordsEnabled = () => elevenLabsKeys().length > 0 && String(process.env.LIVE_WORDS || "").trim().toLowerCase() !== "off";

/**
 * Opens the live hearing. `onWords(text)` gets the words so far of what is being said since the last cut();
 * `onClosed(reason)` is called once when it ends by itself ("failed": it could not be opened with any key or model;
 * "closed": ElevenLabs ended it, a new one can be opened).
 * Returns { audio(chunk), cut(), close(), alive(), seconds() }: 16 kHz 16-bit mono sound as bytes or base64.
 * `connect(url, headers)` gives the socket (a test gives its own).
 */
export function openLiveWords({ language = "", onWords, onClosed = null, connect = (url, headers) => new WebSocket(url, { headers }) }) {
    const code = liveWordsLanguage(language);
    const tries = [];
    for (const model of models()) for (const key of elevenLabsKeys()) tries.push({ model, key });
    if (works) tries.sort((a, b) => Number(b.model === works.model && b.key === works.key) - Number(a.model === works.model && a.key === works.key));
    let socket = null, ready = false, ended = false, attempt = 0;
    let waiting = [], waitingBytes = 0;
    let skipUntil = 0, sentBytes = 0, sinceCut = 0, openTimer = null, lastSentAt = 0;
    const keepOpen = setInterval(() => { if (ready && !ended && Date.now() - lastSentAt >= KEEP_OPEN_EVERY_MS) push(QUIET); }, KEEP_OPEN_EVERY_MS);
    keepOpen.unref?.();

    const finish = (reason) => {
        if (ended) return;
        ended = true;
        clearTimeout(openTimer);
        clearInterval(keepOpen);
        waiting = [];
        try { socket?.close(); } catch { /* already closed */ }
        if (reason) { try { onClosed?.(reason); } catch { /* the talk goes on without these words */ } }
    };
    const push = (base64, commit = false) => {
        lastSentAt = Date.now();
        try { socket.send(JSON.stringify({ message_type: "input_audio_chunk", audio_base_64: base64, commit, sample_rate: SAMPLE_RATE })); } catch { /* the close that follows is handled */ }
    };
    const open = () => {
        if (ended) return;
        const mine = tries[attempt++];
        if (!mine) { finish("failed"); return; }
        ready = false;
        const url = `${URL_BASE}?model_id=${encodeURIComponent(mine.model)}&audio_format=pcm_${SAMPLE_RATE}&commit_strategy=manual${code ? `&language_code=${code}` : ""}`;
        let ws, over = false;
        // (this key or model cannot: the next one; one that was already hearing has ended, and a new one can be opened)
        const gone = (why) => {
            if (over || ended) return;
            over = true;
            clearTimeout(openTimer);
            try { ws?.terminate?.(); } catch { /* gone */ }
            if (why) console.warn(`[live words] ${mine.model}: ${String(why).slice(0, 160)}`);
            if (ready) { finish("closed"); return; }
            open();
        };
        try { ws = connect(url, { "xi-api-key": mine.key }); } catch (e) { gone(e?.message || e); return; }
        socket = ws;
        clearTimeout(openTimer);
        openTimer = setTimeout(() => gone("no answer"), OPEN_WAIT_MS);
        openTimer.unref?.();
        ws.on("unexpected-response", (_request, response) => gone(`refused (${response?.statusCode})`));
        ws.on("error", (e) => gone(e?.message || "connection error"));
        ws.on("close", () => gone(""));
        ws.on("message", (raw) => {
            if (over || ended) return;
            let message;
            try { message = JSON.parse(String(raw)); } catch { return; }
            const type = message?.message_type;
            if (type === "session_started") {
                ready = true;
                works = mine;
                clearTimeout(openTimer);
                for (const kept of waiting.splice(0)) push(kept.base64);
                waitingBytes = 0;
            } else if (type === "partial_transcript") {
                if (Date.now() < skipUntil) return;
                const words = spokenWords(String(message.text || ""), "elevenlabs");
                if (words && !ONLY_A_HUM.test(words.trim())) { try { onWords(words); } catch { /* the talk goes on */ } }
            } else if (type === "committed_transcript" || type === "committed_transcript_with_timestamps") {
                skipUntil = 0; // (what was said before the cut is closed: the words from here are new)
            } else if (typeof message?.error === "string" || /error|exceeded|throttled|overflow|exhausted|limited|unaccepted|invalid/.test(String(type))) {
                // (too little sound for a cut, or a cut too soon after the last: nothing is wrong with the hearing)
                if (type === "commit_throttled" || type === "insufficient_audio_activity") { skipUntil = 0; return; }
                gone(`${type}: ${message.error || ""}`);
            }
        });
    };
    open();

    return {
        audio(chunk) {
            if (ended) return;
            const base64 = typeof chunk === "string" ? chunk : Buffer.isBuffer(chunk) ? chunk.toString("base64") : "";
            if (!base64) return;
            const bytes = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(base64, "base64");
            sentBytes += bytes;
            sinceCut += bytes;
            if (ready) { push(base64); return; }
            waiting.push({ base64, bytes });
            waitingBytes += bytes;
            while (waiting.length > 1 && waitingBytes > WAITING_MAX_BYTES) waitingBytes -= waiting.shift().bytes;
        },
        /** What was being said is over (its words were heard, or it was only a sound): the words after it are new. */
        cut() {
            if (ended) return;
            waiting = [];
            waitingBytes = 0;
            // (nothing was given since the last cut: there is nothing to end)
            const nothing = sinceCut === 0;
            sinceCut = 0;
            if (!ready || nothing) return;
            skipUntil = Date.now() + AFTER_CUT_MS;
            push(CUT_QUIET, true);
        },
        close() { finish(null); },
        alive: () => !ended,
        /** How much sound was given to it, in seconds. */
        seconds: () => sentBytes / (SAMPLE_RATE * 2),
    };
}
