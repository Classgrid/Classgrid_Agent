// Gemini on Google Cloud (owner, 2026-12-03, with the Google for Startups Cloud credit): Google's Gemini chat models and
// its picture model, paid from Classgrid's Google Cloud project.
//
// - Chat: Google Cloud's OpenAI-shaped chat address (".../endpoints/openapi/chat/completions"), so a Gemini model runs
//   in the same chat loop as every other model (services/llm-stream.js): streaming, tool calls, usage. Read live that
//   day: it streams OpenAI chunks, calls tools, and sends the usage in its last chunk, with the thinking counted apart
//   (completion_tokens_details.reasoning_tokens; Google bills thinking as output). Each tool call carries Google's
//   "thought signature" (extra_content.google.thought_signature), which has to go back with that call in the next
//   round, so the loop keeps it.
// - Pictures: Nano Banana 2.1 (generateContent with an image answer), half of all pictures; ElevenLabs makes the other
//   half and each is the other's fallback (ai-chat.controller.js, the picture handler).
//
// Settings (server/.env, and the GitHub secret PRODUCTION_ENV for the live server):
//   GEMINI_CLOUD_API_KEY   the Google Cloud API key (sent as x-goog-api-key; Google refuses it as a Bearer token)
//   GEMINI_CLOUD_PROJECT   the Google Cloud project the key belongs to (its number), default below
//   GEMINI_CLOUD_LOCATION  "global" by default: Google puts its newest models there (the key's own region,
//                          asia-southeast1, had none of the Gemini 4 models on 2026-12-03)
// Without a key, no Gemini model is offered as working: a request fails and the loop's fallback models answer.

const DEFAULT_PROJECT = "839800568622";

const project = () => String(process.env.GEMINI_CLOUD_PROJECT || DEFAULT_PROJECT).trim();
const location = () => String(process.env.GEMINI_CLOUD_LOCATION || "global").trim();
const apiKey = () => String(process.env.GEMINI_CLOUD_API_KEY || "").trim();
const host = () => (location() === "global" ? "aiplatform.googleapis.com" : `${location()}-aiplatform.googleapis.com`);

export const geminiEnabled = () => !!apiKey();
// (the same key and project call the other models Google Cloud serves: services/google-deepseek.service.js)
export const googleCloudKey = apiKey;
export const googleCloudProject = project;

/**
 * The Gemini chat models Classgrid offers, with what the model picker shows. Tested one by one with Classgrid's key
 * on 2026-12-03 (each answered). Left out on purpose:
 *  - gemini-4-neon and gemini-4-carbon: Google refuses them ("Access requires an eligible paid billing account"); the
 *    project has the startup credit only (owner: "we only have 2000 dollar")
 *  - gemini-4-argon: answered, but Google's price page says it is deprecated and from 2026-12-15 its requests go to
 *    gemini-4-carbon, which the project cannot use, so it would stop working in twelve days
 *  - gemini-3.7-flash: now sent on to gemini-3.8-flash by Google itself
 *  - gemini-3-flash-preview: Google's "legacy Flash"; gemini-3.5-flash: no price on Google's price page
 */
export const GEMINI_CHAT_MODELS = new Map([
    ["gemini-4-hydrogen", { name: "Gemini 4 Hydrogen" }],
    ["gemini-3.8-flash", { name: "Gemini 3.8 Flash" }],
    ["gemini-3.1-pro-preview", { name: "Gemini 3.1 Pro" }],
    ["gemini-3.5-flash-lite", { name: "Gemini 3.5 Flash-Lite" }],
    ["gemini-3.1-flash-lite", { name: "Gemini 3.1 Flash-Lite" }],
]);

export const isGeminiModel = (model) => typeof model === "string" && GEMINI_CHAT_MODELS.has(model);

/**
 * The chat loop's provider for a Gemini model (the same shape as Cloudflare's, services/llm-stream.js). No apiKey: the
 * loop then sends no Authorization header, and the key goes as x-goog-api-key.
 * `effort`: the Effort picked in the model menu (low | high | xhigh | max; anything else: the model's own default),
 * sent as Google's thinking_level in every round's body (provider.body). With the thinking shown, Google takes low,
 * medium and high on every Gemini model (read live 2026-12-03); "max" is refused ("Thinking level MAX is not
 * supported for this model"), so High is Gemini's top level and Extra high and Max go as high.
 */
export const GEMINI_THINKING_LEVEL = { low: "low", high: "high", xhigh: "high", max: "high" };
// A round Google never starts answering (owner, 2026-12-04: Gemini 4 Hydrogen showed "Thinking 71s" and the log had
// not one byte from Google in 90 seconds; the same message on Gemini 3.8 Flash ran its first tool 4 seconds later).
// How long a round may stay silent before the loop gives it up and asks again (provider.silenceMs, llm-stream.js).
// Measured that day on a request of 96,000 input tokens with 41 tools: the first bytes came after 3 to 7 seconds
// (Flash-Lite, Hydrogen at medium and high, 3.8 Flash) and after 14 seconds from Gemini 3.1 Pro at high, which gets
// twice the time. A round silent twice is finished by GEMINI_SILENT_STAND_IN, in the same answer.
const SILENCE_MS = 30000;
const SLOW_START_MS = { "gemini-3.1-pro-preview": 60000 };
export const GEMINI_SILENT_STAND_IN = "gemini-3.8-flash";
export function geminiStreamProvider(model, { effort } = {}) {
    const thinkingLevel = GEMINI_THINKING_LEVEL[effort];
    return {
        name: "gemini",
        url: `https://${host()}/v1/projects/${project()}/locations/${location()}/endpoints/openapi/chat/completions`,
        apiKey: "",
        // (the model's name as Google's OpenAI-shaped address takes it; the loop sends provider.model)
        model: `google/${model}`,
        timeoutMs: 300000,
        silenceMs: SLOW_START_MS[model] || SILENCE_MS,
        headers: { "x-goog-api-key": apiKey() },
        // The thinking, streamed live as Claude's is (owner, 2026-12-03: "Gemini has no live thinking like Claude"):
        // Google then sends it as content marked extra_content.google.thought, which the loop shows as thinking. Google
        // takes either reasoning_effort or thinking_config, never both ("found both", HTTP 400), so the effort goes as
        // thinking_config's thinking_level here (no level: the model's own default, Medium)
        body: { extra_body: { google: { thinking_config: { include_thoughts: true, ...(thinkingLevel ? { thinking_level: thinkingLevel } : {}) } } } },
    };
}

/** "google/gemini-4-hydrogen" (what the loop sent) -> "gemini-4-hydrogen" (Classgrid's id) */
export const geminiIdOf = (model) => String(model || "").replace(/^google\//, "");

// A conversation Gemini takes over from another model (the stand-in for a Cloudflare model, cap-fallback.service.js;
// a voice call that moves to Gemini): its earlier tool calls were made by that other model, so they carry no
// "thought signature", and Google refuses the whole request for one such call ("Function call is missing a
// thought_signature in functionCall parts", HTTP 400; read live on 2026-12-03 with gemini-4-hydrogen,
// gemini-3.8-flash and gemini-3.5-flash-lite). Google's own way for a conversation that comes from another model is
// this fixed signature in place of a real one; with it all three models went on and answered from the tool's result.
export const GEMINI_TAKEN_OVER_SIGNATURE = "context_engineering_is_the_way_to_go";

/** Gives every tool call of `messages` that has no thought signature the taken-over one (in place). Returns `messages`. */
export function signTakenOverCalls(messages) {
    for (const m of Array.isArray(messages) ? messages : []) {
        for (const call of Array.isArray(m?.tool_calls) ? m.tool_calls : []) {
            if (!call || call.extra_content?.google?.thought_signature) continue;
            call.extra_content = { ...(call.extra_content || {}), google: { ...(call.extra_content?.google || {}), thought_signature: GEMINI_TAKEN_OVER_SIGNATURE } };
        }
    }
    return messages;
}

// ── Pictures ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export const GEMINI_IMAGE_MODEL = "gemini-nano-banana-2.1";
// The shapes Nano Banana takes (Google's image settings, the same set the chat's generate_image offers, minus the
// ones it does not list); any other shape asked for goes as the nearest one
const GEMINI_SHAPES = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
const NEAREST_SHAPE = { "1:2": "9:16", "2:1": "16:9", "1:3": "9:16", "3:1": "21:9" };
const SIZES = new Set(["1K", "2K", "4K"]);

export class GeminiError extends Error {
    constructor(message, { status, code } = {}) {
        super(message);
        this.name = "GeminiError";
        this.status = status;
        this.code = code;
    }
}

// How often a picture refused with 429 is asked for again (generateGeminiImage, busyWaitMs)
const BUSY_RETRY_MS = 5000;

/**
 * A picture from Nano Banana 2.1. `references`: pictures to edit or work from ({ buffer, mimeType }), at most 10.
 * `aspectRatio` "auto" leaves the shape to the model (an edit keeps the given picture's shape). Returns
 * { buffer, mimeType, model, usage } (usage: Google's usageMetadata, for the cost log).
 *
 * `busyWaitMs`: how long to go on asking while Google answers 429 "Resource exhausted" (0: not at all, the refusal
 * is thrown at once). Google makes about two pictures in a row for the project and refuses the next ones for a
 * while. Measured on 2026-12-05, pictures asked one after another: the first two were made (16 s each), then the
 * third, fourth and fifth were each refused for 32, 42 and 47 seconds before they were made. The quota page has no
 * limit of the project's to raise for it (only a system limit of 34,000,000 a minute). The same request is asked
 * again every BUSY_RETRY_MS; a refusal that outlasts `busyWaitMs` is thrown, and the caller's next picture maker
 * takes over as before (owner, that day, on 8 of a person's 15 pictures made by the backup: "do it").
 */
export async function generateGeminiImage(prompt, { aspectRatio = "1:1", resolution = "1K", references = [], timeoutMs = 120000, busyWaitMs = 0, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    const text = String(prompt || "").trim();
    if (!text) throw new GeminiError("image: no prompt", { code: "no_prompt" });
    if (!geminiEnabled()) throw new GeminiError("image: GEMINI_CLOUD_API_KEY is not set", { code: "no_key" });
    const parts = [
        ...(Array.isArray(references) ? references : []).slice(0, 10).filter((r) => r?.buffer?.length).map((r) => ({
            inlineData: { mimeType: String(r.mimeType || "image/png").split(";")[0].trim() || "image/png", data: Buffer.from(r.buffer).toString("base64") },
        })),
        { text },
    ];
    const shape = aspectRatio === "auto" ? null : GEMINI_SHAPES.includes(aspectRatio) ? aspectRatio : NEAREST_SHAPE[aspectRatio] || "1:1";
    const imageConfig = { ...(shape ? { aspectRatio: shape } : {}), imageSize: SIZES.has(resolution) ? resolution : "1K" };
    const body = JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["IMAGE"], imageConfig } });
    const ask = () => fetch(`https://${host()}/v1/projects/${project()}/locations/${location()}/publishers/google/models/${GEMINI_IMAGE_MODEL}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
        body,
        signal: AbortSignal.timeout(timeoutMs),
    });
    let res = await ask();
    // (busy: the same request again every few seconds, for as long as the caller allows)
    for (let waited = 0; res.status === 429 && waited + BUSY_RETRY_MS <= busyWaitMs; waited += BUSY_RETRY_MS) {
        await res.arrayBuffer().catch(() => {}); // (the refusal's body is read to its end, so its connection is freed)
        await sleep(BUSY_RETRY_MS);
        res = await ask();
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new GeminiError(`image: ${res.status} ${String(json?.error?.message || "").slice(0, 200)}`.trim(), { status: res.status });
    const candidate = json?.candidates?.[0];
    const image = (candidate?.content?.parts || []).find((p) => p?.inlineData?.data);
    if (!image) throw new GeminiError(`image: no picture in the answer (${candidate?.finishReason || "no reason given"})`, { code: candidate?.finishReason || "no_image" });
    return { buffer: Buffer.from(image.inlineData.data, "base64"), mimeType: image.inlineData.mimeType || "image/png", model: GEMINI_IMAGE_MODEL, usage: json.usageMetadata || null };
}
