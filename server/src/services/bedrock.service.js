// Models on Amazon Bedrock (owner, 2026-12-05, with the AWS Activate credits): the picture-reading models he picked
// from the ones Bedrock opens to Classgrid's account, in the model picker beside the others. Since 2026-12-11 also
// every Grok and GPT model AWS opened to the account that day (BEDROCK_CHAT_MODELS, below).
//
// - Bedrock's own chat address (".../model/<id>/converse-stream") is not OpenAI-shaped: the request has its own
//   shape and the answer is a binary event stream. The chat loop (services/llm-stream.js) speaks the OpenAI shape, so
//   this file stands between the two: bedrockFetch() takes the loop's request, sends Bedrock's, and hands back the
//   answer as the OpenAI stream the loop reads (text, thinking, tool calls, usage). The loop itself is unchanged; it
//   calls provider.fetch where a provider gives one.
//   (Bedrock also has an OpenAI-shaped address, bedrock-mantle.<region>.api.aws; on 2026-12-05 it listed only four of
//   these models, so one way that covers all of them is used.)
// - The monthly limit (owner, same day: "yes", after learning that an AWS budget only sends an email): every answer's
//   cost at AWS's prices is added to the month's count, and once the count reaches the limit nothing more is sent to
//   Bedrock that month; the chat loop moves on to its next model at once (services/bedrock-spend.service.js).
//
// - The prompt cache (owner, same day: "add it all so there is max caching"). Read live that day, model by model:
//   Kimi K3 and Ergo 1.0 cache by themselves, but only a request that goes on exactly from the one before (the rounds
//   of one answer): a new message of the same chat read nothing, because the per-message note is on the newest
//   message only, and with the system prompt alone unchanged nothing was read either. Ergo 1.0 and Nova 2 Lite take
//   cache markers (Bedrock's cachePoint; Kimi K3 refuses them): one after the fixed front of the system prompt (the
//   same for everyone with those tools: another person's first message read it) and one after the whole system
//   prompt (the next message of the chat reads it). Nova 2 Lite caches nothing by itself, so it also gets one at the
//   end of the newest message a person wrote (the rounds of that answer read up to it; a marker after a tool's result
//   is refused). Kimi K2.5 has no cache. A marker in front of a small part does nothing and is
//   no error; Nova takes four at most (three are set); a request refused over a marker is sent again without them.
//   What was read from and written to the cache is in the usage (cache_read_input_tokens,
//   cache_creation_input_tokens), so the person's credits and the month's count use the cache prices.
//
// Settings (server/.env, and the GitHub secret PRODUCTION_ENV for the live server):
//   BEDROCK_API_KEY           the Bedrock API key (sent as a Bearer token)
//   BEDROCK_REGION            "us-east-1" by default: the region every model below was tested in
//   BEDROCK_MONTHLY_USD_CAP   the month's limit in dollars, 150 by default (bedrock-spend.service.js)
// Without a key a request fails and the loop's fallback models answer.

import { createHash } from "node:crypto";
import { bedrockCapReached, countBedrockUsage, BedrockCapError } from "./bedrock-spend.service.js";

const region = () => String(process.env.BEDROCK_REGION || "us-east-1").trim();
const apiKey = () => String(process.env.BEDROCK_API_KEY || "").trim();

export const bedrockEnabled = () => !!apiKey();

/**
 * The Bedrock chat models Classgrid offers (owner, 2026-12-05: "give me the best 4 ... they must support effort too").
 * Of the models Bedrock opens to the account, these four read pictures, call tools, take a thinking level and have a
 * price in AWS's price list. Each was tested with Classgrid's key that day the way the chat uses a model: a stream, a
 * picture, a tool call and its result, and each thinking level.
 *  callId     what Bedrock's address takes (the "global." ids are AWS's cheaper cross-region price: a tenth less)
 *  maxOutput  the most Bedrock lets the model write in one round; a bigger max_tokens is refused, so it is lowered
 *  thinking   how the model's thinking is set (thinkingFields, below)
 *  shortIds   for a model that takes tool call ids of exactly 9 letters and digits (Mistral's; none of the four)
 *  noTemperature  AWS refuses a temperature for the model ("This model doesn't support the temperature field")
 *  cache      "markers": the model takes cache markers (see the top of this file); newestMarker: one more at the
 *              end of the newest message a person wrote, for a model that caches nothing by itself
 *  hiddenThinking  the model thinks, but AWS sends the word "[REDACTED]." in place of what it thought (Nova 2 Lite,
 *              read live 2026-12-05): that placeholder is not shown as the model's thinking
 * Tested and left out:
 *  - Mistral Large 3, Pixtral Large, Nova Pro, Nemotron Nano 12B: pictures and tools, but no thinking level
 *  - Magistral Small, Gemma 3 27B, Palmyra Vision 7B: pictures, but no tool calls on Bedrock (the call comes back as
 *    plain text, or the request is refused), and every chat message carries Classgrid's tools
 *  - Kimi K3.1: pictures, tools and thinking, but AWS's price list had no price for it, so it could not be charged
 */
export const BEDROCK_CHAT_MODELS = new Map([
    ["kimi-k3", { name: "Kimi K3", callId: "global.moonshotai.kimi-k3", maxOutput: 100000, thinking: "kimi-k3", noTemperature: true }],
    // (Qwen3 VL 235B was the second model of this list until 2026-12-05, owner: "also remove all Qwen models, they
    // are of no use". Its price row and name stay for the usage history: ai-token-pricing.js)
    ["kimi-k2.5", { name: "Kimi K2.5", callId: "moonshotai.kimi-k2.5", thinking: "on-off" }],
    ["nova-2-lite", { name: "Nova 2 Lite", callId: "global.amazon.nova-2-lite-v1:0", maxOutput: 60000, thinking: "nova", hiddenThinking: true, cache: "markers", newestMarker: true }],
    // Ergo 1.0 (owner, same day: "add Ergo too, but mention in the dropdown that it does not support vision"): text
    // only (blind: a picture in the conversation is left out with a note), tool calls work, AWS refuses a temperature
    // for it (noTemperature), and none of the thinking settings changed what it did, so it has no thinking level
    ["ergo-1.0", { name: "Ergo 1.0", callId: "global.amazon.ergo-1.0", maxOutput: 100000, noTemperature: true, blind: true, cache: "markers" }],

    // ── Grok and GPT (owner, 2026-12-11, the day AWS opened them to the account: "add now all Grok and GPT models",
    // "not GPT-OSS", "and keep the backend always ready so we can add any needed GPT, Grok and Claude model anytime").
    // Every OpenAI and xAI chat model the account lists (aws bedrock list-inference-profiles), each asked that day with
    // Classgrid's own key. Read live, the same for all fourteen:
    //  - the plain model id is refused: a model is called by its inference profile, "global.<id>" (AWS's cross-region
    //    price) or "us.<id>". GPT 5.5 and 5.4 have no global price in AWS's list, so they go by "us.", the listed one
    //  - AWS refuses a temperature for every one of them
    //  - they read pictures and call tools (GPT-6 Luna alone misread the live check's tiny 128-pixel picture, "both
    //    halves are blue", four times of four; the same picture at 512 and 1,024 pixels it read right every time)
    //  - they cache by themselves, a request that goes on exactly from the one before (the rounds of one answer read
    //    everything before them, with no marker). GPT writes its whole request to the cache each time, at AWS's price
    //    for a cache write (a quarter over the input's), and a chat's next message read nothing of it: the same
    //    system prompt with another message after it read 0 and wrote it all again. With a marker after the system
    //    prompt the next message read it (7,504 of 7,515 tokens), so the ten GPT 6.x and 5.6 models get the markers
    //    Ergo gets (cache: "markers"). GPT 5.5, GPT 5.4 and Grok refuse a marker ("your request did not allow prompt
    //    caching"); Grok read the system prompt by itself on the next message and has no price for a cache write.
    //    A marker after a tool's result is refused by GPT too, and is not needed
    //  - GPT writes 128,000 tokens at most in a round (131,072 for some: the lower one is used for all)
    // Thinking (thinkingFields, "gpt" and "grok"): both take `reasoning: { effort }`; reasoning_effort alone is
    // refused by GPT 5.6 and 6.x. noNone / noMax: the levels a model refuses.
    // To add a model later: one line here (call id, thinking style), its price row in ai-token-pricing.js, and its row
    // in the model menu (client ModelPicker.tsx, the phone's src/api/models.ts).
    ["grok-4.7", { name: "Grok 4.7", callId: "global.xai.grok-4.7", maxOutput: 128000, thinking: "grok", noTemperature: true }],
    ["grok-4.6", { name: "Grok 4.6", callId: "global.xai.grok-4.6", maxOutput: 128000, thinking: "grok", noTemperature: true }],
    ["gpt-6.3-astra", { name: "GPT-6.3 Astra", callId: "global.openai.gpt-6.3-astra", maxOutput: 130000, thinking: "gpt", noNone: true, noTemperature: true, cache: "markers" }],
    ["gpt-6.2-astra", { name: "GPT-6.2 Astra", callId: "global.openai.gpt-6.2-astra", maxOutput: 128000, thinking: "gpt", noNone: true, noTemperature: true, cache: "markers" }],
    ["gpt-6.2-sol", { name: "GPT-6.2 Sol", callId: "global.openai.gpt-6.2-sol", maxOutput: 128000, thinking: "gpt", noNone: true, noTemperature: true, cache: "markers" }],
    ["gpt-6.1-sol", { name: "GPT-6.1 Sol", callId: "global.openai.gpt-6.1-sol", maxOutput: 128000, thinking: "gpt", noNone: true, noTemperature: true, cache: "markers" }],
    ["gpt-6.1-terra", { name: "GPT-6.1 Terra", callId: "global.openai.gpt-6.1-terra", maxOutput: 128000, thinking: "gpt", noTemperature: true, cache: "markers" }],
    ["gpt-6-astra", { name: "GPT-6 Astra", callId: "global.openai.gpt-6-astra", maxOutput: 128000, thinking: "gpt", noNone: true, noTemperature: true, cache: "markers" }],
    ["gpt-6-sol", { name: "GPT-6 Sol", callId: "global.openai.gpt-6-sol", maxOutput: 128000, thinking: "gpt", noTemperature: true, cache: "markers" }],
    ["gpt-6-luna", { name: "GPT-6 Luna", callId: "global.openai.gpt-6-luna", maxOutput: 128000, thinking: "gpt", noTemperature: true, cache: "markers" }],
    ["gpt-5.6-sol", { name: "GPT-5.6 Sol", callId: "global.openai.gpt-5.6-sol", maxOutput: 128000, thinking: "gpt", noTemperature: true, cache: "markers" }],
    ["gpt-5.6-terra", { name: "GPT-5.6 Terra", callId: "global.openai.gpt-5.6-terra", maxOutput: 128000, thinking: "gpt", noTemperature: true, cache: "markers" }],
    ["gpt-5.6-luna", { name: "GPT-5.6 Luna", callId: "global.openai.gpt-5.6-luna", maxOutput: 128000, thinking: "gpt", noTemperature: true, cache: "markers" }],
    ["gpt-5.5", { name: "GPT-5.5", callId: "us.openai.gpt-5.5", maxOutput: 128000, thinking: "gpt", noMax: true, noTemperature: true }],
    ["gpt-5.4", { name: "GPT-5.4", callId: "us.openai.gpt-5.4", maxOutput: 128000, thinking: "gpt", noMax: true, noTemperature: true }],
    // Claude on Bedrock is ready the same way and has no row (owner, same day: Claude in the picker is still answered
    // by Anthropic's own address, services/llm-stream-anthropic.js). Asked that day with Classgrid's key as
    // global.anthropic.claude-haiku-5-5 and -sonnet-5-5: they answer, refuse a temperature, think with the "claude"
    // style below, and take cache markers. A row for one would be, under an id of its own (never an id of
    // CLAUDE_CHAT_MODELS, which the chat sends to Anthropic):
    //   ["bedrock-claude-haiku-5-5", { name: "...", callId: "global.anthropic.claude-haiku-5-5", thinking: "claude", noTemperature: true, cache: "markers" }]
]);

export const isBedrockModel = (model) => typeof model === "string" && BEDROCK_CHAT_MODELS.has(model);
/** The Bedrock models that read pictures (every one but the text-only ones). */
export const BEDROCK_VISION_MODELS = [...BEDROCK_CHAT_MODELS].filter(([, m]) => !m.blind).map(([id]) => id);

// How long a round may stay silent before the loop gives it up and asks again (provider.silenceMs, llm-stream.js)
const SILENCE_MS = 90000;

/**
 * The chat loop's provider for a Bedrock model. `model` stays Classgrid's own id (the loop logs it, prices it and
 * reports it as the model that answered); bedrockFetch looks up what Bedrock's address takes.
 * `effort`: the Effort picked in the model menu (low | high | xhigh | max; anything else: the model's usual level).
 * It travels in every round's body as reasoning_effort (provider.body) and bedrockFetch sets the model's own thinking
 * setting from it (thinkingFields).
 * `systemBoundary`: how many characters at the front of the system prompt are its fixed part, the same for everyone
 * with the same tools (the chat's dynamicSystemPrompt); a model that takes cache markers gets one there
 * (system_cache_boundary in the body, read by bedrockFetch). 0 or not given: the system prompt is one part.
 */
export function bedrockStreamProvider(model, { effort, systemBoundary } = {}) {
    const body = {
        ...(["low", "high", "xhigh", "max"].includes(effort) ? { reasoning_effort: effort } : {}),
        ...(Number(systemBoundary) > 0 ? { system_cache_boundary: Math.floor(Number(systemBoundary)) } : {}),
    };
    return {
        name: "bedrock",
        url: converseUrl(model),
        apiKey: apiKey(),
        model,
        timeoutMs: 300000,
        silenceMs: SILENCE_MS,
        fetch: bedrockFetch,
        ...(Object.keys(body).length ? { body } : {}),
    };
}

/**
 * The model's own thinking setting for a level. `level`: "none" (a quick round: no thinking, llm-stream.js
 * noThinkingFor), "low", "" (the usual level), "high", "xhigh" or "max". Read live on 2026-12-05, one model at a time:
 *  - Kimi K3 thinks by itself; reasoning_effort "none" stops it, "low" and "high" are taken
 *  - Kimi K2.5 answers without thinking unless reasoning_effort is "high" ("low" and "medium" change nothing).
 *    Qwen3 VL 235B, in the list until 2026-12-05, did the same and wrote its thinking in front of the answer, closed
 *    with "</think>" (the "qwen" style, tail: true; no model of the list uses it now)
 *  - Nova 2 Lite takes reasoningConfig low / medium / high, the menu's Low, Medium and High. Its high is slow and long
 *    (a three-word answer took 50 s and 11,000 thinking tokens), and AWS refuses maxTokens and temperature beside it
 *    (bare: true)
 * Read live on 2026-12-11:
 *  - GPT (every one of the twelve) takes `reasoning: { effort, summary }`: low, medium, high and xhigh always; "max"
 *    but for GPT 5.5 and 5.4 (noMax); "none" but for GPT-6.2 Astra, 6.2 Sol, 6.1 Sol and 6 Astra (noNone: their least
 *    is "low"); "minimal" never. `summary: "auto"` is what makes AWS send the thinking's text. With no field GPT-6.2
 *    answers without thinking, so the usual level is sent as "medium"
 *  - Grok 4.7 and 4.6 take `reasoning: { effort }` low, medium and high (AWS: "Supported values are: 'low',
 *    'medium', 'high'"); they think at every level and cannot stop
 *  - Claude on Bedrock (no row yet, BEDROCK_CHAT_MODELS): `thinking: { type: "adaptive" }`, with
 *    `output_config: { effort }` low or high beside it; a quick round sends neither
 * The model menu offers each model only the levels it has (client ModelPicker.tsx, `efforts`; owner, same day: "which
 * levels are not there you can block"); a level a model lacks that still arrives (an older app) goes as its nearest.
 * `entry`: the model's row (noNone, noMax).
 * Returns { fields, tail, bare }: `fields` goes into the request as additionalModelRequestFields.
 */
export function thinkingFields(style, level, entry = null) {
    const top = level === "high" || level === "xhigh" || level === "max";
    if (style === "gpt") {
        const effort = level === "none" ? (entry?.noNone ? "low" : "none") : level === "low" ? "low" : level === "high" ? "high" : level === "xhigh" ? "xhigh" : level === "max" ? (entry?.noMax ? "xhigh" : "max") : "medium";
        return { fields: { reasoning: { effort, summary: "auto" } } };
    }
    if (style === "grok") return { fields: { reasoning: { effort: level === "none" || level === "low" ? "low" : top ? "high" : "medium" } } };
    if (style === "claude") {
        if (level === "none") return { fields: null };
        return { fields: { thinking: { type: "adaptive" }, ...(level === "low" ? { output_config: { effort: "low" } } : top ? { output_config: { effort: "high" } } : {}) } };
    }
    if (style === "kimi-k3") return { fields: level === "none" ? { reasoning_effort: "none" } : level === "low" ? { reasoning_effort: "low" } : top ? { reasoning_effort: "high" } : null };
    if (style === "on-off") return { fields: top ? { reasoning_effort: "high" } : null };
    if (style === "qwen") return { fields: top ? { reasoning_effort: "high" } : null, tail: top };
    if (style === "nova") {
        if (level === "none") return { fields: null };
        return { fields: { reasoningConfig: { type: "enabled", maxReasoningEffort: top ? "high" : level === "low" ? "low" : "medium" } }, bare: top };
    }
    return { fields: null };
}

const converseUrl = (model) => `https://bedrock-runtime.${region()}.amazonaws.com/model/${encodeURIComponent(BEDROCK_CHAT_MODELS.get(model)?.callId || model)}/converse-stream`;

// ── The request: OpenAI shape -> Bedrock's ────────────────────────────────────────────────────────────────────────────
const MAX_IMAGES = 20; // (Bedrock's limit for one request)
const MAX_IMAGE_BYTES = 3.75 * 1024 * 1024; // (and for one picture)
const IMAGE_FORMATS = { "image/png": "png", "image/jpeg": "jpeg", "image/jpg": "jpeg", "image/gif": "gif", "image/webp": "webp" };
const OLD_IMAGE_NOTE = "(an older picture was taken out to save room; take a new one if you need it)";
const LOST_IMAGE_NOTE = "(a picture could not be read and was left out)";
const CACHE_POINT = Object.freeze({ cachePoint: { type: "default" } });
/** The same request with no cache marker in it (for a request Bedrock refused over a marker). */
export function withoutCacheMarkers(body) {
    const clean = (blocks) => (Array.isArray(blocks) ? blocks.filter((b) => !b?.cachePoint) : blocks);
    return { ...body, ...(body.system ? { system: clean(body.system) } : {}), messages: (body.messages || []).map((m) => ({ ...m, content: clean(m.content) })) };
}
const BLIND_IMAGE_NOTE = "(a picture was here; you cannot see pictures, so it was left out. Use analyze_image on its link if you need to know what it shows)";

const textOf = (content) => {
    if (typeof content === "string") return content;
    if (Array.isArray(content)) return content.map((p) => (typeof p === "string" ? p : p?.type === "text" ? String(p.text ?? "") : "")).filter(Boolean).join("\n");
    return content === null || content === undefined ? "" : JSON.stringify(content);
};

// A tool call id as Bedrock takes it: letters, digits, "_" and "-", 64 at most. Mistral's models: exactly 9 letters
// and digits (read live 2026-12-05: "Tool call id was call_1 but must be a-z, A-Z, 0-9, with a length of 9"). An id
// that already fits is kept; any other becomes the same new id every time, so a call and its result still match.
export function bedrockToolId(id, shortIds = false) {
    const raw = String(id ?? "");
    if (shortIds) return /^[a-zA-Z0-9]{9}$/.test(raw) ? raw : createHash("sha256").update(raw).digest("hex").slice(0, 9);
    if (/^[a-zA-Z0-9_-]{1,64}$/.test(raw)) return raw;
    return raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) + "_" + createHash("sha256").update(raw).digest("hex").slice(0, 12);
}

const parseArgs = (args) => {
    if (args && typeof args === "object") return args;
    try { const v = JSON.parse(String(args || "{}")); return v && typeof v === "object" && !Array.isArray(v) ? v : { value: v }; } catch { return { input: String(args ?? "") }; }
};

async function imageBlock(url, signal) {
    const s = String(url || "");
    const inline = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(s);
    if (inline) {
        const format = IMAGE_FORMATS[inline[1].toLowerCase()];
        if (!format || !inline[2]) return null;
        if (inline[3].length * 0.75 > MAX_IMAGE_BYTES) return null;
        return { image: { format, source: { bytes: inline[3] } } };
    }
    if (!/^https?:\/\//i.test(s)) return null;
    // (a picture given as a link: Bedrock takes the picture itself, so it is fetched here)
    const res = await fetch(s, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000) });
    if (!res.ok) return null;
    const format = IMAGE_FORMATS[String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase()];
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!format || bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
    return { image: { format, source: { bytes: bytes.toString("base64") } } };
}

/**
 * The loop's request body (OpenAI chat completions) as Bedrock's Converse request. What differs, and how it is bridged:
 *  - one system prompt, in front: the system messages before the first turn are it; a system message later in the
 *    conversation goes to the model as a note inside the conversation
 *  - turns alternate user / assistant: neighbours with the same role become one message
 *  - a tool's result is part of the user message that follows the call; a call with no result gets one that says so,
 *    and a result with no call is given as text (Bedrock refuses a conversation where the two do not match)
 *  - no empty text; pictures are sent as the picture itself (at most 20, the newest)
 *  - with no tools in the request, earlier tool calls and results are given as text (Bedrock refuses them otherwise)
 */
export async function toConverseBody(req, { signal, shortIds = false, maxOutput = 0, thinking = null, blind = false, noTemperature = false, cacheMarkers = false, newestMarker = false } = {}) {
    const tools = (Array.isArray(req?.tools) ? req.tools : []).filter((t) => t?.function?.name);
    const hasTools = tools.length > 0;
    const idOf = (id) => bedrockToolId(id, shortIds);
    const system = [];
    const out = [];
    const push = (role, blocks) => {
        const real = blocks.filter(Boolean);
        if (!real.length) return;
        const last = out[out.length - 1];
        if (last && last.role === role) last.content.push(...real);
        else out.push({ role, content: [...real] });
    };
    const text = (s) => (String(s ?? "").trim() ? { text: String(s) } : null);

    // (which pictures stay: the newest MAX_IMAGES of the whole request)
    const all = Array.isArray(req?.messages) ? req.messages : [];
    let imagesSeen = 0;
    const keepImage = new Set();
    for (let i = all.length - 1; i >= 0; i--) {
        const parts = Array.isArray(all[i]?.content) ? all[i].content : [];
        for (let j = parts.length - 1; j >= 0; j--) if (parts[j]?.type === "image_url" && ++imagesSeen <= MAX_IMAGES) keepImage.add(`${i}:${j}`);
    }

    let turns = false;
    for (let i = 0; i < all.length; i++) {
        const m = all[i];
        if (!m || typeof m !== "object") continue;
        if (m.role === "system" || m.role === "developer") {
            const t = textOf(m.content);
            if (!t.trim()) continue;
            if (turns) { push("user", [{ text: `[System note]\n${t}` }]); continue; }
            // (a model that takes cache markers: the fixed front of the first system message is a part of its own,
            // with a marker after it)
            const cut = cacheMarkers && !system.length ? Math.floor(Number(req?.system_cache_boundary) || 0) : 0;
            if (cut > 0 && cut < t.length && t.slice(0, cut).trim() && t.slice(cut).trim()) system.push({ text: t.slice(0, cut) }, CACHE_POINT, { text: t.slice(cut) });
            else system.push({ text: t });
            continue;
        }
        turns = true;
        if (m.role === "tool") {
            const t = textOf(m.content);
            push("user", [hasTools
                ? { toolResult: { toolUseId: idOf(m.tool_call_id), content: [{ text: t.trim() ? t : "(no output)" }] } }
                : { text: `[Result of an earlier tool call]\n${t}` }]);
            continue;
        }
        if (m.role === "assistant") {
            const blocks = [text(textOf(m.content))];
            for (const tc of Array.isArray(m.tool_calls) ? m.tool_calls : []) {
                const name = String(tc?.function?.name || "");
                if (!name) continue;
                blocks.push(hasTools
                    ? { toolUse: { toolUseId: idOf(tc.id), name, input: parseArgs(tc.function.arguments) } }
                    : { text: `[Earlier tool call: ${name} ${typeof tc.function.arguments === "string" ? tc.function.arguments : JSON.stringify(tc.function.arguments ?? {})}]` });
            }
            push("assistant", blocks);
            continue;
        }
        // (a user message)
        if (!Array.isArray(m.content)) { push("user", [text(textOf(m.content))]); continue; }
        const blocks = [];
        for (let j = 0; j < m.content.length; j++) {
            const part = m.content[j];
            if (typeof part === "string") blocks.push(text(part));
            else if (part?.type === "text") blocks.push(text(part.text));
            else if (part?.type === "image_url") {
                if (blind) { blocks.push({ text: BLIND_IMAGE_NOTE }); continue; }
                if (!keepImage.has(`${i}:${j}`)) { blocks.push({ text: OLD_IMAGE_NOTE }); continue; }
                let block = null;
                try { block = await imageBlock(part.image_url?.url ?? part.image_url, signal); } catch (e) { if (signal?.aborted) throw e; }
                blocks.push(block || { text: LOST_IMAGE_NOTE });
            }
        }
        push("user", blocks);
    }

    // Calls and results have to match, message by message
    for (let i = 0; i < out.length; i++) {
        const m = out[i];
        const prev = out[i - 1];
        if (m.role === "user") {
            const asked = new Set(prev?.role === "assistant" ? prev.content.filter((b) => b.toolUse).map((b) => b.toolUse.toolUseId) : []);
            const given = new Set();
            m.content = m.content.map((b) => {
                if (!b.toolResult) return b;
                const id = b.toolResult.toolUseId;
                if (asked.has(id) && !given.has(id)) { given.add(id); return b; }
                return { text: `[Result of an earlier tool call]\n${b.toolResult.content.map((c) => c.text).join("\n")}` };
            });
            // (the results come first in the message, then anything else: a note, a picture)
            m.content = [...m.content.filter((b) => b.toolResult), ...m.content.filter((b) => !b.toolResult)];
        }
        if (m.role === "assistant") {
            const calls = m.content.filter((b) => b.toolUse).map((b) => b.toolUse.toolUseId);
            if (!calls.length) continue;
            let next = out[i + 1];
            if (!next || next.role !== "user") { next = { role: "user", content: [] }; out.splice(i + 1, 0, next); }
            const answered = new Set(next.content.filter((b) => b.toolResult).map((b) => b.toolResult.toolUseId));
            for (const id of calls) if (!answered.has(id)) next.content.unshift({ toolResult: { toolUseId: id, content: [{ text: "(no result was kept for this call)" }] } });
        }
    }
    // (a conversation starts with the user and ends with the user)
    if (out[0]?.role !== "user") out.unshift({ role: "user", content: [{ text: "(continue)" }] });
    if (out[out.length - 1]?.role !== "user") out.push({ role: "user", content: [{ text: "(continue)" }] });

    if (cacheMarkers) {
        // (a marker after the whole system prompt: the chat's next message reads it)
        if (system.length) system.push(CACHE_POINT);
        // (and, for a model that caches nothing by itself, at the end of the newest message a person wrote, when it
        // ends in text: the rounds of this answer read up to it)
        if (newestMarker) {
            const newest = out.map((m, i) => (m.role === "user" && !m.content.some((b) => b.toolResult) ? i : -1)).filter((i) => i >= 0).pop();
            if (newest !== undefined && out[newest].content[out[newest].content.length - 1]?.text) out[newest].content.push(CACHE_POINT);
        }
    }

    const body = { messages: out };
    if (system.length) body.system = system;
    const asked = Number(req?.max_tokens ?? req?.max_completion_tokens) || 0;
    const maxTokens = asked > 0 && maxOutput > 0 ? Math.min(asked, maxOutput) : asked > 0 ? asked : maxOutput;
    const inferenceConfig = {};
    // (thinking.bare: a thinking level beside which AWS refuses maxTokens and temperature, thinkingFields)
    if (maxTokens > 0 && !thinking?.bare) inferenceConfig.maxTokens = Math.floor(maxTokens);
    if (typeof req?.temperature === "number" && !thinking?.bare && !noTemperature) inferenceConfig.temperature = Math.max(0, Math.min(1, req.temperature));
    if (Object.keys(inferenceConfig).length) body.inferenceConfig = inferenceConfig;
    if (thinking?.fields) body.additionalModelRequestFields = thinking.fields;
    if (hasTools) {
        body.toolConfig = {
            tools: tools.map((t) => ({
                toolSpec: {
                    name: t.function.name,
                    description: String(t.function.description || "").trim() || t.function.name,
                    inputSchema: { json: t.function.parameters && typeof t.function.parameters === "object" ? t.function.parameters : { type: "object", properties: {} } },
                },
            })),
        };
    }
    return body;
}

// ── The answer: Bedrock's event stream -> the OpenAI stream ───────────────────────────────────────────────────────────
// AWS's event stream: each message is [total length 4][headers length 4][prelude CRC 4][headers][payload][message CRC 4].
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (bytes) => { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const MAX_MESSAGE_BYTES = 24 * 1024 * 1024;

function readHeaders(bytes) {
    const headers = {};
    let at = 0;
    while (at < bytes.length) {
        const nameLen = bytes[at]; at += 1;
        const name = bytes.toString("utf8", at, at + nameLen); at += nameLen;
        const type = bytes[at]; at += 1;
        if (type === 0 || type === 1) headers[name] = type === 0;
        else if (type === 2) { headers[name] = bytes.readInt8(at); at += 1; }
        else if (type === 3) { headers[name] = bytes.readInt16BE(at); at += 2; }
        else if (type === 4) { headers[name] = bytes.readInt32BE(at); at += 4; }
        else if (type === 5 || type === 8) { headers[name] = Number(bytes.readBigInt64BE(at)); at += 8; }
        else if (type === 6 || type === 7) { const len = bytes.readUInt16BE(at); at += 2; headers[name] = type === 7 ? bytes.toString("utf8", at, at + len) : bytes.subarray(at, at + len); at += len; }
        else if (type === 9) { headers[name] = bytes.toString("hex", at, at + 16); at += 16; }
        else throw new Error(`Bedrock's stream has a header of an unknown kind (${type})`);
    }
    return headers;
}

/** Bedrock's binary stream as its messages: { headers, payload } (payload: the message's JSON text). */
export async function* eventStreamMessages(body) {
    const reader = body.getReader();
    let buf = Buffer.alloc(0);
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value?.length) continue;
            buf = buf.length ? Buffer.concat([buf, Buffer.from(value.buffer, value.byteOffset, value.byteLength)]) : Buffer.from(value.buffer, value.byteOffset, value.byteLength);
            while (buf.length >= 12) {
                const total = buf.readUInt32BE(0);
                const headersLen = buf.readUInt32BE(4);
                if (total < 16 || total > MAX_MESSAGE_BYTES || headersLen > total - 16 || crc32(buf.subarray(0, 8)) !== buf.readUInt32BE(8)) throw new Error("Bedrock's stream could not be read (a broken message)");
                if (buf.length < total) break;
                yield { headers: readHeaders(buf.subarray(12, 12 + headersLen)), payload: buf.toString("utf8", 12 + headersLen, total - 4) };
                buf = buf.subarray(total);
            }
        }
        if (buf.length) throw new Error("Bedrock's stream ended in the middle of a message");
    } finally {
        reader.cancel().catch(() => {});
    }
}

const FINISH = { end_turn: "stop", stop_sequence: "stop", tool_use: "tool_calls", max_tokens: "length", model_context_window_exceeded: "length", content_filtered: "content_filter", guardrail_intervened: "content_filter" };

/** Bedrock's usage as the loop counts it: the input with what was read from and written to the cache inside it. */
export function usageFromBedrock(u) {
    const cacheRead = Number(u?.cacheReadInputTokens) || 0;
    const cacheWrite = Number(u?.cacheWriteInputTokens) || 0;
    const prompt = (Number(u?.inputTokens) || 0) + cacheRead + cacheWrite;
    const completion = Number(u?.outputTokens) || 0;
    return {
        prompt_tokens: prompt,
        completion_tokens: completion,
        total_tokens: prompt + completion,
        ...(cacheRead ? { cache_read_input_tokens: cacheRead } : {}),
        ...(cacheWrite ? { cache_creation_input_tokens: cacheWrite } : {}),
    };
}

/**
 * Bedrock's stream messages as the lines of an OpenAI chat stream ("data: {...}\n\n"). `onUsage(usage)`: called once
 * with the round's usage (OpenAI shape) when Bedrock reports it. A failure Bedrock reports inside the stream is thrown.
 */
export async function* openAiLines(messages, { model = "", onUsage, thinkingTail = false, hideThinking = false } = {}) {
    const line = (delta, extra = {}) => `data: ${JSON.stringify({ object: "chat.completion.chunk", model, choices: [{ index: 0, delta, ...extra }] })}\n\n`;
    const toolIndex = new Map(); // (Bedrock's block number -> the call's place in tool_calls)
    // thinkingTail (Qwen with its thinking on): the text is the model's thinking up to a lone "</think>", and the
    // answer after it. The thinking is sent on as thinking while it comes; the closing tag may arrive in two pieces,
    // so its possible start is held back. A round that never closes its thinking did not think: what it wrote is the
    // answer, and is sent as the answer when the round ends.
    const CLOSE = "</think>";
    let tail = thinkingTail ? { open: true, held: "", all: "" } : null;
    function* textLines(piece) {
        if (tail && !tail.open && tail.lead) {
            // (the blank lines between the closing tag and the answer are not part of the answer)
            piece = piece.replace(/^\s+/, "");
            if (!piece) return;
            tail.lead = false;
        }
        if (!tail?.open) { if (piece) yield line({ content: piece }); return; }
        tail.all += piece;
        const pending = tail.held + piece;
        const close = pending.indexOf(CLOSE);
        if (close >= 0) {
            if (close > 0) yield line({ reasoning_content: pending.slice(0, close) });
            const rest = pending.slice(close + CLOSE.length).replace(/^\s+/, "");
            tail = { open: false, held: "", all: "", lead: !rest };
            if (rest) yield line({ content: rest });
            return;
        }
        let keep = 0;
        for (let len = Math.min(CLOSE.length - 1, pending.length); len > 0; len--) if (CLOSE.startsWith(pending.slice(-len))) { keep = len; break; }
        const out = pending.slice(0, pending.length - keep);
        tail.held = pending.slice(pending.length - keep);
        if (out) yield line({ reasoning_content: out });
    }
    function* endOfText() {
        if (!tail?.open) return;
        const all = tail.all;
        tail = { open: false, held: "", all: "" };
        if (all.trim()) yield line({ content: all });
    }
    for await (const { headers, payload } of messages) {
        let data = {};
        try { data = payload ? JSON.parse(payload) : {}; } catch { data = {}; }
        if (headers[":message-type"] === "exception" || headers[":message-type"] === "error") {
            const kind = headers[":exception-type"] || headers[":error-code"] || "error";
            const err = new Error(`Bedrock ${kind}: ${String(data?.message || data?.Message || headers[":error-message"] || payload || "").slice(0, 300)}`);
            if (/throttl|toomanyrequests|serviceunavailable/i.test(kind)) err.rateLimited = true;
            throw err;
        }
        const type = headers[":event-type"];
        if (type === "messageStart") yield line({ role: "assistant" });
        else if (type === "contentBlockStart" && data.start?.toolUse) {
            const index = toolIndex.size;
            toolIndex.set(data.contentBlockIndex, index);
            yield line({ tool_calls: [{ index, id: data.start.toolUse.toolUseId, type: "function", function: { name: data.start.toolUse.name, arguments: "" } }] });
        } else if (type === "contentBlockDelta") {
            const d = data.delta || {};
            if (typeof d.text === "string" && d.text) yield* textLines(d.text);
            else if (typeof d.reasoningContent?.text === "string" && d.reasoningContent.text) { if (!hideThinking) yield line({ reasoning_content: d.reasoningContent.text }); }
            else if (d.toolUse && typeof d.toolUse.input === "string" && d.toolUse.input && toolIndex.has(data.contentBlockIndex)) yield line({ tool_calls: [{ index: toolIndex.get(data.contentBlockIndex), function: { arguments: d.toolUse.input } }] });
        } else if (type === "messageStop") {
            yield* endOfText();
            yield line({}, { finish_reason: FINISH[data.stopReason] || "stop" });
        }
        else if (type === "metadata" && data.usage) {
            const usage = usageFromBedrock(data.usage);
            try { onUsage?.(usage); } catch { /* the count is never in the answer's way */ }
            yield `data: ${JSON.stringify({ object: "chat.completion.chunk", model, choices: [], usage })}\n\n`;
        }
    }
    yield "data: [DONE]\n\n";
}

/**
 * The chat loop's fetch for a Bedrock model (provider.fetch): takes the loop's OpenAI request, answers with an OpenAI
 * stream. A request Bedrock refuses comes back as Bedrock's own status and message, which the loop handles as it does
 * any provider's. When the month's limit is reached nothing is sent: BedrockCapError (the loop moves to its next model).
 */
export async function bedrockFetch(_url, init = {}) {
    let req = {};
    try { req = JSON.parse(String(init.body || "{}")); } catch { req = {}; }
    const model = String(req.model || "");
    const entry = BEDROCK_CHAT_MODELS.get(model);
    if (!entry) return new Response(JSON.stringify({ message: `Unknown Bedrock model ${model}` }), { status: 404 });
    if (!bedrockEnabled()) return new Response(JSON.stringify({ message: "BEDROCK_API_KEY is not set" }), { status: 401 });
    if (await bedrockCapReached()) throw new BedrockCapError();

    // (a quick round asks for no thinking: reasoning_effort "none", or the older chat_template_kwargs switch)
    const level = req.reasoning_effort === "none" || req.chat_template_kwargs?.thinking === false ? "none" : String(req.reasoning_effort || "");
    const thinking = thinkingFields(entry.thinking, level, entry);
    const body = await toConverseBody(req, { signal: init.signal, shortIds: !!entry.shortIds, maxOutput: entry.maxOutput || 0, thinking, blind: !!entry.blind, noTemperature: !!entry.noTemperature, cacheMarkers: entry.cache === "markers", newestMarker: !!entry.newestMarker });
    const send = (what) => fetch(converseUrl(model), {
        method: "POST",
        signal: init.signal,
        headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json", Accept: "application/vnd.amazon.eventstream" },
        body: JSON.stringify(what),
    });
    let upstream = await send(body);
    if (!upstream.ok || !upstream.body) {
        let said = await upstream.text().catch(() => "");
        // (a request refused over a cache marker is sent once more without any: the answer matters more than the cache)
        if (upstream.status === 400 && entry.cache === "markers" && /cache ?point|nothing available to cache/i.test(said)) {
            console.warn(`[bedrock] ${model}: a cache marker was refused (${said.replace(/\s+/g, " ").slice(0, 160)}); sent again without markers`);
            upstream = await send(withoutCacheMarkers(body));
            if (!upstream.ok || !upstream.body) said = await upstream.text().catch(() => "");
        }
        if (!upstream.ok || !upstream.body) return new Response(said, { status: upstream.status || 502, headers: { "Content-Type": "application/json" } });
    }
    const lines = openAiLines(eventStreamMessages(upstream.body), { model, thinkingTail: !!thinking.tail, hideThinking: !!entry.hiddenThinking, onUsage: (usage) => countBedrockUsage(model, usage) });
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
        async pull(controller) {
            try {
                const { done, value } = await lines.next();
                if (done) controller.close();
                else controller.enqueue(encoder.encode(value));
            } catch (e) {
                controller.error(e);
            }
        },
        async cancel() {
            try { await lines.return?.(); } catch { /* already closed */ }
        },
    });
    return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}
