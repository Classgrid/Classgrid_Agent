// The live voice's ears: Amazon's Nova 2 Sonic (owner, 2026-12-19: "make Sonic the model for voice to voice in the
// phone; tool calling passes to the selected model; Sonic handles the interrupts").
//
// The phone sends its microphone as it is heard (16 kHz PCM, about 100 ms a piece) and Sonic says three things, each
// the moment it happens:
//   - the person began to speak (userSpeechStart)
//   - the person stopped (userSpeechEnd)
//   - their words (the USER text; a long sentence comes in several parts while they are still speaking)
// Sonic only listens here. It is told to answer "ok" and that answer is thrown away: the model the person picked
// writes the answer and ElevenLabs speaks it (services/voice-live.service.js, controllers/ai-voice.controller.js).
//
// Read from the real model that day (do not relearn them):
//   - the live address takes a full AWS sign-in only (the server's role), never the Bedrock API key
//   - `audioOutputConfiguration` must be sent even when the sound is not wanted
//   - the person's words come as USER text blocks that all end with PARTIAL_TURN; the turn is over at
//     userSpeechEnd, and the last block arrives in the same millisecond, before or after it
//   - one stream lives about 8 minutes: a new one is opened in a quiet moment after 6
//   - it hears English, Hindi and Hindi mixed with English right; Marathi comes with wrong words, so languages
//     Amazon does not list stay on the phone's own way of hearing (sonicHears)
//   - it is in eu-north-1, where the server is
import crypto from "node:crypto";

const region = () => process.env.SONIC_REGION || "eu-north-1";
const modelId = () => process.env.SONIC_MODEL_ID || "amazon.nova-2-sonic-v1:0";
/** The name Sonic's use is logged under (AiUsageLog). */
export const SONIC_USAGE_MODEL = "nova-2-sonic";

// Amazon's list for Nova 2 Sonic (English, French, Italian, German, Spanish, Portuguese, Hindi)
const SONIC_LANGUAGES = new Set(["en", "hi", "fr", "de", "es", "it", "pt"]);
/** Whether Sonic hears this language ("hi-IN"); nothing picked is English. */
export const sonicHears = (code) => SONIC_LANGUAGES.has(String(code || "en").trim().toLowerCase().split("-")[0]);

// AWS's public price file for eu-north-1, read 2026-12-19 (dollars per 1,000 tokens)
const USD_PER_1K = { speechIn: 0.00291, speechOut: 0.01165, textIn: 0.000363, textOut: 0.002992 };
/** What a count of Sonic's tokens costs, in dollars. `tokens`: { speechIn, speechOut, textIn, textOut }. */
export const sonicUsd = (tokens) =>
    ["speechIn", "speechOut", "textIn", "textOut"].reduce((sum, k) => sum + (Number(tokens?.[k]) || 0) * USD_PER_1K[k], 0) / 1000;

const RENEW_AFTER_MS = 6 * 60 * 1000; // a new stream in the next quiet moment
const RENEW_BY_MS = 7.25 * 60 * 1000; // ... and by now whatever is being said
const QUIET_FILL_MS = 100; // the phone stopped sending (its microphone is closed): Sonic gets silence, so it can end the turn
const REOPENS_A_MINUTE = 2;
const LISTENER_PROMPT = "You are a silent listener. Never answer, never help, never comment. Whatever the person says, in any language, reply with only the single word: ok";
const SILENCE = Buffer.alloc(3200).toString("base64"); // 100 ms at 16 kHz

/**
 * Reads one Sonic stream's events and says what they mean. A plain state machine, no clock but `setTimer`:
 * onSpeechStart(), onSpeechEnd(), onHeard(words), onPartial(wordsSoFar) (a long sentence's words while it is still
 * being said), onUsage({ speechIn, speechOut, textIn, textOut }) (what was used since the last time).
 */
export function sonicEventReader({ onSpeechStart, onSpeechEnd, onHeard, onPartial, onUsage, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
    let role = "", type = "", words = "", over = false, timer = null;
    let seen = { speechIn: 0, speechOut: 0, textIn: 0, textOut: 0 };
    const cancel = () => { if (timer) { clearTimer(timer); timer = null; } };
    const flush = () => {
        cancel();
        over = false;
        const said = words.replace(/\s+/g, " ").trim();
        words = "";
        if (said) onHeard?.(said);
    };
    // (the last part of the words comes within a millisecond of the end of speech, before or after it)
    const soon = (ms) => { cancel(); timer = setTimer(flush, ms); };
    return (ev) => {
        if (!ev || typeof ev !== "object") return;
        if (ev.userSpeechStart) {
            cancel();
            over = false;
            onSpeechStart?.();
        } else if (ev.userSpeechEnd) {
            over = true;
            onSpeechEnd?.();
            if (!(role === "USER" && type === "TEXT")) soon(80);
        } else if (ev.contentStart) {
            role = String(ev.contentStart.role || "");
            type = String(ev.contentStart.type || "");
            if (role === "USER" && type === "TEXT") cancel();
            // Sonic began its own answer: the person's turn is over for it, whatever came before
            else if (role === "ASSISTANT" && words) flush();
        } else if (ev.textOutput) {
            if (role === "USER") {
                const piece = String(ev.textOutput.content || "");
                words += words && piece && !/^\s/.test(piece) && !/\s$/.test(words) ? ` ${piece}` : piece;
            }
        } else if (ev.contentEnd) {
            const mine = role === "USER" && type === "TEXT";
            role = ""; type = "";
            if (mine && over) soon(40);
            // (a part of a sentence that is still being said: shown on the phone, no turn yet)
            else if (mine && words.trim()) onPartial?.(words.replace(/\s+/g, " ").trim());
        } else if (ev.usageEvent) {
            const t = ev.usageEvent.details?.total;
            if (!t) return;
            const now = {
                speechIn: Number(t.input?.speechTokens) || 0, textIn: Number(t.input?.textTokens) || 0,
                speechOut: Number(t.output?.speechTokens) || 0, textOut: Number(t.output?.textTokens) || 0,
            };
            const more = Object.fromEntries(Object.keys(now).map((k) => [k, Math.max(0, now[k] - seen[k])]));
            seen = now;
            if (Object.values(more).some((n) => n > 0)) onUsage?.(more);
        }
    };
}

// ── The connection to Amazon ──
let clientP = null;
async function sonicClient() {
    if (!clientP) {
        clientP = (async () => {
            const [{ BedrockRuntimeClient }, { NodeHttp2Handler }] = await Promise.all([import("@aws-sdk/client-bedrock-runtime"), import("@smithy/node-http-handler")]);
            return new BedrockRuntimeClient({
                region: region(),
                requestHandler: new NodeHttp2Handler({ requestTimeout: 300000, sessionTimeout: 300000, disableConcurrentStreams: false, maxConcurrentStreams: 20 }),
            });
        })();
        clientP.catch(() => { clientP = null; });
    }
    return clientP;
}

let ready = { at: 0, ok: false };
// Amazon refused this server's sign-in for Sonic (no permission for the model, a sign-in that ran out): the live
// line is not offered again for a while, so talks do not each try it and fall back
let refusedUntil = 0;
const REFUSED_MS = 10 * 60 * 1000;
const isRefusal = (e) => e?.$metadata?.httpStatusCode === 403 || e?.$metadata?.httpStatusCode === 401
    || /AccessDenied|UnrecognizedClient|ExpiredToken|InvalidSignature|CredentialsProviderError|not authorized/i.test(`${e?.name || ""} ${e?.message || ""}`);
/**
 * Whether this server can reach Sonic at all: it has an AWS sign-in (on the live server, the machine's role). Without
 * one the live line is not offered and the phone hears its own way. Asked at most every half minute.
 */
export async function sonicReady() {
    if (Date.now() < refusedUntil) return false;
    if (Date.now() - ready.at < (ready.ok ? 5 * 60 * 1000 : 30 * 1000)) return ready.ok;
    let ok = false;
    try {
        const client = await sonicClient();
        const creds = await client.config.credentials();
        ok = !!creds?.accessKeyId;
    } catch (e) {
        console.warn("[sonic] no AWS sign-in for the live voice:", String(e?.message || e).slice(0, 200));
    }
    ready = { at: Date.now(), ok };
    return ok;
}

async function sonicConnect(body, signal) {
    const client = await sonicClient();
    const { InvokeModelWithBidirectionalStreamCommand } = await import("@aws-sdk/client-bedrock-runtime");
    const res = await client.send(new InvokeModelWithBidirectionalStreamCommand({ modelId: modelId(), body }), { abortSignal: signal });
    return res.body;
}

// One stream to Sonic: what is pushed goes out in order, what comes back goes to `onEvent`
function openStream({ connect, onEvent, onClosed }) {
    const promptName = crypto.randomUUID(), audioName = crypto.randomUUID(), systemName = crypto.randomUUID();
    const queue = [];
    let wake = null, done = false, finishing = false;
    const abort = new AbortController();
    const push = (event) => {
        if (done) return;
        queue.push(event);
        const w = wake; wake = null; w?.();
    };
    const body = {
        async *[Symbol.asyncIterator]() {
            for (;;) {
                if (queue.length) { yield { chunk: { bytes: Buffer.from(JSON.stringify({ event: queue.shift() })) } }; continue; }
                if (done) return;
                await new Promise((r) => { wake = r; });
            }
        },
    };
    push({ sessionStart: { inferenceConfiguration: { maxTokens: 5, topP: 0.9, temperature: 0.7 }, turnDetectionConfiguration: { endpointingSensitivity: "MEDIUM" } } });
    push({ promptStart: { promptName, textOutputConfiguration: { mediaType: "text/plain" }, audioOutputConfiguration: { mediaType: "audio/lpcm", sampleRateHertz: 24000, sampleSizeBits: 16, channelCount: 1, voiceId: "matthew", encoding: "base64", audioType: "SPEECH" } } });
    push({ contentStart: { promptName, contentName: systemName, type: "TEXT", interactive: false, role: "SYSTEM", textInputConfiguration: { mediaType: "text/plain" } } });
    push({ textInput: { promptName, contentName: systemName, content: LISTENER_PROMPT } });
    push({ contentEnd: { promptName, contentName: systemName } });
    push({ contentStart: { promptName, contentName: audioName, type: "AUDIO", interactive: true, role: "USER", audioInputConfiguration: { mediaType: "audio/lpcm", sampleRateHertz: 16000, sampleSizeBits: 16, channelCount: 1, audioType: "SPEECH", encoding: "base64" } } });
    const stream = {
        openedAt: Date.now(),
        audio: (base64) => push({ audioInput: { promptName, contentName: audioName, content: base64 } }),
        // (said to Sonic in order, so what it still has to say about the last words arrives before it closes)
        finish() {
            if (finishing) return;
            finishing = true;
            push({ contentEnd: { promptName, contentName: audioName } });
            push({ promptEnd: { promptName } });
            push({ sessionEnd: {} });
            done = true;
            const w = wake; wake = null; w?.();
            const t = setTimeout(() => abort.abort(), 5000); // (Sonic closes by itself; this is for the one that does not)
            t.unref?.();
        },
        kill() { finishing = true; done = true; const w = wake; wake = null; w?.(); abort.abort(); },
    };
    (async () => {
        let failed = null;
        try {
            const out = await connect(body, abort.signal);
            for await (const part of out) {
                if (part?.chunk?.bytes) {
                    let ev = null;
                    try { ev = JSON.parse(Buffer.from(part.chunk.bytes).toString("utf8"))?.event; } catch { /* not an event */ }
                    if (ev) onEvent(ev);
                    continue;
                }
                const err = part?.modelStreamErrorException || part?.internalServerException || part?.validationException || part?.throttlingException || part?.modelTimeoutException || part?.serviceUnavailableException;
                if (err) throw new Error(err.message || "the Sonic stream failed");
            }
        } catch (e) {
            failed = e;
        } finally {
            done = true;
            const w = wake; wake = null; w?.();
            onClosed(finishing ? null : failed || new Error("the Sonic stream closed"));
        }
    })();
    return stream;
}

/**
 * Opens the ears for one talk. Returns { audio(pcm), close() }; `audio` takes a Buffer of 16 kHz 16-bit mono sound (or
 * the same as base64). The callbacks: onSpeechStart(), onSpeechEnd(), onHeard(words), onPartial(wordsSoFar), onUsage(tokens), and onError(e)
 * once, when Sonic cannot be reached again (the talk then goes on the phone's own way of hearing).
 */
export function openEars({ onSpeechStart, onSpeechEnd, onHeard, onPartial, onUsage, onError, connect = sonicConnect } = {}) {
    let current = null, closed = false, speaking = false, lastAudioAt = Date.now(), reopens = [], fill = null;
    const start = () => {
        const reader = sonicEventReader({
            onSpeechStart: () => { speaking = true; if (!closed) onSpeechStart?.(); },
            onSpeechEnd: () => { speaking = false; if (!closed) onSpeechEnd?.(); },
            onHeard: (words) => { if (!closed) onHeard?.(words); },
            onPartial: (words) => { if (!closed) onPartial?.(words); },
            onUsage: (tokens) => onUsage?.(tokens),
        });
        const stream = openStream({
            connect,
            onEvent: reader,
            onClosed: (err) => {
                if (!err || closed || stream !== current) return;
                if (isRefusal(err)) {
                    // (asking again would be refused again)
                    refusedUntil = Date.now() + REFUSED_MS;
                    closed = true;
                    clearInterval(fill);
                    console.error("[sonic] Amazon refused the live voice's sign-in:", String(err?.message || err).slice(0, 300));
                    onError?.(err);
                    return;
                }
                // Sonic dropped the stream in the middle of the talk: a new one, a few times a minute at most
                const now = Date.now();
                reopens = reopens.filter((t) => now - t < 60 * 1000);
                if (reopens.length >= REOPENS_A_MINUTE) {
                    closed = true;
                    clearInterval(fill);
                    console.error("[sonic] the stream keeps failing:", String(err?.message || err).slice(0, 300));
                    onError?.(err);
                    return;
                }
                reopens.push(now);
                console.warn("[sonic] the stream failed, a new one is opened:", String(err?.message || err).slice(0, 200));
                speaking = false;
                current = start();
            },
        });
        return stream;
    };
    current = start();
    const renewIfDue = () => {
        const age = Date.now() - current.openedAt;
        if (age < RENEW_AFTER_MS || (speaking && age < RENEW_BY_MS)) return;
        const old = current;
        current = start();
        old.finish();
    };
    fill = setInterval(() => {
        if (closed) return;
        if (Date.now() - lastAudioAt > QUIET_FILL_MS * 2.5) { renewIfDue(); current.audio(SILENCE); }
    }, QUIET_FILL_MS);
    fill.unref?.();
    return {
        audio(pcm) {
            if (closed) return;
            const base64 = typeof pcm === "string" ? pcm : Buffer.isBuffer(pcm) ? pcm.toString("base64") : "";
            if (!base64) return;
            lastAudioAt = Date.now();
            renewIfDue();
            current.audio(base64);
        },
        close() {
            if (closed) return;
            closed = true;
            clearInterval(fill);
            current.finish();
        },
    };
}
