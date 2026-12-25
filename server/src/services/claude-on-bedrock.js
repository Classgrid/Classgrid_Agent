// Claude on Amazon Bedrock, for when Anthropic's own address does not answer (owner, 2026-12-22: "if Anthropic's
// Claude model does not respond, forward the request to Bedrock").
//
// The Claude loop (services/llm-stream-anthropic.js) speaks Anthropic's Messages API through Anthropic's SDK. Bedrock
// takes the same request for the same Claude models at its own address (".../model/global.anthropic.<model>/
// invoke-with-response-stream"), and answers with the same events inside AWS's binary event stream. So nothing of the
// loop changes: a second SDK client is given this file's fetch, which sends the SDK's request to Bedrock and hands the
// answer back as the stream the SDK reads. The same model answers, with the same conversation, tools and thinking.
//
// Read live on 2026-12-22 with Classgrid's own Bedrock key, every model of the picker (Haiku 5.5, Sonnet 5.6 and 5.5,
// Opus 5.6 and 5.5, Fable 5.1 and 5.2):
//  - taken as they are: adaptive thinking with display "summarized", output_config.effort, the thinking binding
//    (its beta goes in the body as anthropic_beta: without it "block_binding: Extra inputs are not permitted"), the
//    one-hour and five-minute cache markers and the automatic one (a request read on Bedrock what an earlier one wrote
//    there), the tool search tool with deferred tools, a tool_reference in a tool's result, tool_choice "none", PDFs
//    and pictures
//  - an answer begun at Anthropic goes on at Bedrock: the thinking blocks, the tool search blocks and the tool calls
//    of the rounds before are accepted as they are
//  - refused: `fallbacks` ("Extra inputs are not permitted", with its beta too) and a `fallback` block in the
//    conversation. Both are left out (toBedrockClaudeBody); the server-side refusal fallback is Anthropic's own
//  - Bedrock keeps its own prompt cache: the first request there writes it again
//
// What moves to Bedrock, and what does not: anthropicDidNotAnswer, below.
// Cost: every answer Bedrock gives is added to the month's Bedrock count at the model's prices, and at the month's
// limit nothing is sent there (services/bedrock-spend.service.js, BEDROCK_MONTHLY_USD_CAP).
//
// Settings (server/.env, and the GitHub secret PRODUCTION_ENV for the live server):
//   BEDROCK_API_KEY           the Bedrock API key (the same one the other Bedrock models use)
//   BEDROCK_REGION            "us-east-1" by default
//   CLAUDE_ON_BEDROCK         "off": Claude is asked at Anthropic's address only

import Anthropic from "@anthropic-ai/sdk";
import { eventStreamMessages } from "./bedrock.service.js";
import { bedrockCapReached, countBedrockUsage } from "./bedrock-spend.service.js";
import { anthropicKey, anthropicKeyName, anthropicKeyRefused, hasAnthropicKey, nextAnthropicKey, noteKeyRefused } from "./anthropic-keys.js";

const region = () => String(process.env.BEDROCK_REGION || "us-east-1").trim();
const apiKey = () => String(process.env.BEDROCK_API_KEY || "").trim();
const switchedOff = () => ["off", "no", "false", "0"].includes(String(process.env.CLAUDE_ON_BEDROCK || "").trim().toLowerCase());

/** True when Claude can be asked on Bedrock at all (a key is set). */
export const claudeOnBedrockReady = () => !!apiKey() && !switchedOff();

/** True when a Claude request may go to Bedrock now: a key is set and the month's Bedrock limit is not reached. */
export async function claudeOnBedrockOpen() {
    if (!claudeOnBedrockReady()) return false;
    try { return !(await bedrockCapReached()); } catch { return true; }
}

/** What Bedrock's address takes for a Claude model: AWS's cross-region id, the same price as Anthropic's own. */
export const bedrockClaudeId = (model) => `global.anthropic.${String(model || "").replace(/^(global|us|eu|apac)\.anthropic\.|^anthropic\./, "")}`;

const invokeUrl = (model, stream) => `https://bedrock-runtime.${region()}.amazonaws.com/model/${encodeURIComponent(bedrockClaudeId(model))}/${stream ? "invoke-with-response-stream" : "invoke"}`;

// ── Which failures move an answer to Bedrock ───────────────────────────────────────────────────────────────────────────
// Anthropic's address "did not answer" when the request was right and no answer came for a reason on Anthropic's side:
//  - no connection, or no answer in time (the SDK's connection and timeout errors, after its own two more tries)
//  - Anthropic's servers failing or overloaded (HTTP 500 and above, 529), in the headers or in the middle of a stream
//  - the request turned away for the account, not for what it asks: too many requests or the spend limit (429), a
//    key that is dead or not allowed (401, 403), a request that timed out or collided (408, 409), no credit left (400
//    "credit balance"), the account's own month limit reached (400 "usage limits")
//  - a stream that went quiet (the loop's own watchdog: its error says "stalled")
// Never: a request Anthropic refused for what is in it (400, 404, 413, 422: Bedrock would refuse it too), and an
// answer the person stopped.
const MOVING_STATUS = new Set([401, 403, 408, 409, 429]);
const MOVING_TYPES = new Set(["overloaded_error", "api_error", "rate_limit_error", "timeout_error", "authentication_error", "permission_error", "billing_error"]);
const STAYING_TYPES = new Set(["invalid_request_error", "not_found_error", "request_too_large"]);

export function anthropicDidNotAnswer(err) {
    if (!err) return false;
    if (err instanceof Anthropic.APIUserAbortError || err?.name === "AbortError") return false;
    if (err instanceof Anthropic.APIConnectionError) return true; // (its timeout error is one of these)
    const status = Number(err.status) || 0;
    const type = String(err.type || err.error?.error?.type || "");
    const said = String(err.message || "");
    if (status) {
        if (status >= 500 || MOVING_STATUS.has(status)) return true;
        // (both read in the live server's log on 2026-12-22: "Your credit balance is too low to access the Anthropic
        // API" and "You have reached your specified API usage limits. You will regain access on ...")
        return status === 400 && /credit balance|billing|usage limits/i.test(said);
    }
    // (no status: a failure in the middle of a stream. Anthropic's own error event names its kind; anything else is a
    // connection that broke, e.g. "terminated", "socket hang up", ECONNRESET)
    if (err instanceof Anthropic.APIError) {
        if (STAYING_TYPES.has(type)) return false;
        return MOVING_TYPES.has(type) || !type;
    }
    if (/stalled/i.test(said)) return true;
    if (err?.name === "StreamChatError") return false; // (the loop's own stops: aborted, no user message, a limit)
    if (err?.name === "TimeoutError") return true; // (a plain fetch that got no answer in its time)
    return /terminated|socket hang up|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|fetch failed|network|premature close|other side closed|timed? ?out/i.test(said + " " + String(err?.cause?.message || err?.cause?.code || ""));
}

// After an answer moved, the answers that start in the next two minutes go to Bedrock from their first round, so each
// of them does not wait for Anthropic to fail first; then Anthropic's address is tried again.
export const REMEMBER_DOWN_MS = 2 * 60 * 1000;
let downUntil = 0;
export const noteAnthropicDown = (now = Date.now()) => { downUntil = now + REMEMBER_DOWN_MS; };
export const anthropicSeenDown = (now = Date.now()) => now < downUntil;
/** For tests: what this process remembers is forgotten. */
export const forgetAnthropicDown = () => { downUntil = 0; };

// ── The request: Anthropic's -> Bedrock's ──────────────────────────────────────────────────────────────────────────────
const REFUSED_BETAS = /^server-side-fallback-/; // (goes with `fallbacks`, which Bedrock refuses)

/**
 * The SDK's Messages request as Bedrock takes it. `betaHeader`: the request's anthropic-beta header (on Bedrock the
 * betas travel in the body). Left out: the model (it is in the address), `stream` (the address says it), `fallbacks`
 * and any `fallback` block of an earlier round.
 */
export function toBedrockClaudeBody(req, betaHeader = "") {
    const { model: _model, stream: _stream, fallbacks: _fallbacks, betas: bodyBetas, anthropic_beta: given, ...rest } = req || {};
    const betas = [...new Set([
        ...String(betaHeader || "").split(","),
        ...(Array.isArray(bodyBetas) ? bodyBetas : []),
        ...(Array.isArray(given) ? given : []),
    ].map((b) => String(b || "").trim()).filter((b) => b && !REFUSED_BETAS.test(b)))];
    const messages = (Array.isArray(rest.messages) ? rest.messages : []).map((m) => {
        if (!Array.isArray(m?.content) || !m.content.some((b) => b?.type === "fallback")) return m;
        const content = m.content.filter((b) => b?.type !== "fallback");
        return { ...m, content: content.length ? content : [{ type: "text", text: "(continued)" }] };
    });
    return { anthropic_version: "bedrock-2023-05-31", ...rest, messages, ...(betas.length ? { anthropic_beta: betas } : {}) };
}

// ── The answer: Bedrock's -> Anthropic's ───────────────────────────────────────────────────────────────────────────────
const ERROR_TYPES = { 400: "invalid_request_error", 401: "authentication_error", 403: "permission_error", 404: "not_found_error", 408: "timeout_error", 413: "request_too_large", 424: "api_error", 429: "rate_limit_error", 503: "overloaded_error", 529: "overloaded_error" };
const errorBody = (type, message) => JSON.stringify({ type: "error", error: { type, message: String(message || "").slice(0, 600) } });
const EXCEPTION_TYPES = { throttlingException: "rate_limit_error", serviceUnavailableException: "overloaded_error", modelTimeoutException: "timeout_error", validationException: "invalid_request_error", modelStreamErrorException: "api_error", internalServerException: "api_error" };

// A request one of these models declines is answered by another model: at Anthropic's address the server does it
// (`fallbacks: "default"`, llm-stream-anthropic.js); Bedrock refuses that field, so there the loop asks the next
// model itself. The models are Anthropic's own list for each (GET /v1/models/<id>, allowed_fallback_models, read
// 2026-12-22), the nearest first; all of them answered on Bedrock that day, in the loop's request shape.
// (Read live the same day: Opus 5.5 declines, as "reasoning_extraction", a request to go on with an answer that was
// cut, which is what a round moved to Bedrock in the middle of its text is; no other model did.)
const STAND_INS = {
    "claude-sonnet-5-5": ["claude-sonnet-5"],
    "claude-opus-5-5": ["claude-opus-5", "claude-opus-4-8"],
    "claude-fable-5-2": ["claude-fable-5-1", "claude-opus-5", "claude-opus-4-8"],
};
/** The models that may answer on Bedrock in place of `model` when it declines a request, in the order to ask them. */
export const bedrockStandIns = (model) => [...(STAND_INS[String(model || "")] || [])];

/** A round's usage, Anthropic's shape, as the month's count takes it (prompt_tokens with the cached tokens inside). */
export function countShape(u) {
    const cacheRead = Number(u?.cache_read_input_tokens) || 0;
    const cacheWrite = Number(u?.cache_creation_input_tokens) || 0;
    const prompt = (Number(u?.input_tokens) || 0) + cacheRead + cacheWrite;
    const completion = Number(u?.output_tokens) || 0;
    // (the part of the cache write kept for an hour costs twice the input price at AWS, the rest a quarter over it)
    const write1h = Math.min(cacheWrite, Number(u?.cache_creation?.ephemeral_1h_input_tokens) || 0);
    return { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheWrite, ...(write1h ? { cache_write_1h_input_tokens: write1h } : {}) };
}

/**
 * Bedrock's stream messages as the lines of Anthropic's stream ("event: ...\ndata: {...}\n\n"). Each of Bedrock's
 * messages carries one of Anthropic's events, whole. `onUsage(usage)`: called once, when the stream ends or is
 * dropped, with what the round used so far (Anthropic's shape). A failure Bedrock reports inside the stream goes on
 * as Anthropic's own error event, which the SDK throws.
 */
export async function* anthropicLines(messages, { onUsage } = {}) {
    let usage = null;
    let counted = false;
    const count = () => { if (counted || !usage) return; counted = true; try { onUsage?.(usage); } catch { /* the count is never in the answer's way */ } };
    try {
        for await (const { headers, payload } of messages) {
            const kind = headers[":message-type"];
            if (kind === "exception" || kind === "error") {
                let said = payload;
                try { const d = JSON.parse(payload); said = d?.message || d?.Message || payload; } catch { /* the text as it is */ }
                const name = String(headers[":exception-type"] || headers[":error-code"] || "error");
                yield `event: error\ndata: ${errorBody(EXCEPTION_TYPES[name] || "api_error", `Bedrock ${name}: ${said || headers[":error-message"] || ""}`)}\n\n`;
                return;
            }
            if (headers[":event-type"] !== "chunk") continue;
            let event = null;
            try { event = JSON.parse(Buffer.from(String(JSON.parse(payload).bytes || ""), "base64").toString("utf8")); } catch { event = null; }
            if (!event?.type) continue;
            if (event.type === "message_start" && event.message?.usage) usage = { ...event.message.usage };
            else if (event.type === "message_delta" && event.usage) usage = { ...(usage || {}), ...Object.fromEntries(Object.entries(event.usage).filter(([, v]) => typeof v === "number")) };
            // (AWS's own timing numbers ride on the last event; they are not part of Anthropic's)
            if (event["amazon-bedrock-invocationMetrics"]) delete event["amazon-bedrock-invocationMetrics"];
            yield `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
        }
    } finally {
        count();
    }
}

/**
 * The fetch of the SDK client that asks Claude on Bedrock (bedrockClaudeClient): takes the SDK's request to
 * ".../v1/messages", answers the way Anthropic's address would. A request Bedrock refuses comes back with Bedrock's
 * status and Anthropic's error shape, so the SDK raises the error it would raise for Anthropic.
 */
export async function bedrockClaudeFetch(_url, init = {}) {
    let req = {};
    try { req = JSON.parse(typeof init.body === "string" ? init.body : Buffer.from(init.body || "").toString("utf8") || "{}"); } catch { req = {}; }
    const model = String(req.model || "");
    const json = { "Content-Type": "application/json" };
    if (!model) return new Response(errorBody("invalid_request_error", "No model was named"), { status: 400, headers: json });
    if (!claudeOnBedrockReady()) return new Response(errorBody("authentication_error", "BEDROCK_API_KEY is not set"), { status: 401, headers: json });
    const headers = new Headers(init.headers || {});
    const stream = req.stream === true;
    const body = toBedrockClaudeBody(req, headers.get("anthropic-beta") || "");

    const upstream = await fetch(invokeUrl(model, stream), {
        method: "POST",
        signal: init.signal,
        headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json", Accept: stream ? "application/vnd.amazon.eventstream" : "application/json" },
        body: JSON.stringify(body),
    });
    const requestId = upstream.headers.get("x-amzn-requestid") || "";
    const answerHeaders = (type) => ({ "Content-Type": type, ...(requestId ? { "request-id": requestId } : {}) });
    if (!upstream.ok || !upstream.body) {
        const text = await upstream.text().catch(() => "");
        let said = text;
        try { const d = JSON.parse(text); said = d?.message || d?.Message || text; } catch { /* the text as it is */ }
        const status = upstream.status || 502;
        return new Response(errorBody(ERROR_TYPES[status] || (status >= 500 ? "api_error" : "invalid_request_error"), `Bedrock: ${said}`), { status, headers: answerHeaders("application/json") });
    }
    if (!stream) {
        const text = await upstream.text();
        try { const u = JSON.parse(text)?.usage; if (u) countBedrockUsage(model, countShape(u)); } catch { /* the answer goes on without the count */ }
        return new Response(text, { status: 200, headers: answerHeaders("application/json") });
    }
    const lines = anthropicLines(eventStreamMessages(upstream.body), { onUsage: (u) => countBedrockUsage(model, countShape(u)) });
    const encoder = new TextEncoder();
    const out = new ReadableStream({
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
    return new Response(out, { status: 200, headers: answerHeaders("text/event-stream") });
}

let client = null;
/** The SDK client whose requests go to Claude on Bedrock. One more try of its own on a failure Bedrock calls passing. */
export function bedrockClaudeClient() {
    if (!client) client = new Anthropic({ apiKey: "amazon-bedrock", fetch: bedrockClaudeFetch, maxRetries: 1 });
    return client;
}

/**
 * One Messages request for the jobs that ask Anthropic's address with a plain fetch (a picture read while Cloudflare
 * is capped, the spoken answers of voice mode and the WhatsApp call, the call's recap): `askAnthropic()` is their own
 * request as it is, sent with the key it is handed (`askAnthropic(key)`: the server's second key when Anthropic
 * refuses the first, services/anthropic-keys.js). When that gives no answer for a reason on Anthropic's side
 * (anthropicDidNotAnswer) and Bedrock is
 * open, the same request goes to Bedrock, and its answer comes back in the same form: a Response holding Anthropic's
 * message, or Anthropic's stream for a request with `stream: true`. (A stream that breaks after it began is the
 * caller's to handle, as before.)
 * `body`: the request's body as an object (model, max_tokens, messages, ...). `betaHeader`: its anthropic-beta header.
 * `signal()`: a new stop signal for the request to Bedrock (the first one may have run out of time). `stopped()`:
 * true when the person stopped the answer, which never moves.
 */
export async function claudeFetchWithBedrock(askAnthropic, body, { signal = null, stopped = null, betaHeader = "", label = "Claude" } = {}) {
    const isStopped = () => { try { return !!stopped?.(); } catch { return false; } };
    const onBedrock = () => bedrockClaudeFetch("", { signal: typeof signal === "function" ? signal() : signal || undefined, headers: betaHeader ? { "anthropic-beta": betaHeader } : {}, body: JSON.stringify(body) });
    const mayMove = async () => !isStopped() && (await claudeOnBedrockOpen());
    if (!hasAnthropicKey() || anthropicSeenDown()) {
        if (await mayMove()) return onBedrock();
    }
    // The server has two keys (services/anthropic-keys.js): `askAnthropic(key)` is asked with the first, and again
    // with the other one when Anthropic refuses the key itself (dead, no credit, its limit). Bedrock only when no
    // key is left, or for a failure that is not the key's.
    let key = anthropicKey();
    const refusedKeys = new Set();
    let res;
    let said = "";
    for (;;) {
        try {
            res = await askAnthropic(key);
        } catch (e) {
            if (!(await mayMove())) throw e;
            noteAnthropicDown();
            console.warn(`[claude-on-bedrock] ${label}: Anthropic's address did not answer (${String(e?.message || e).slice(0, 120)}); asked ${body?.model} on Amazon Bedrock`);
            return onBedrock();
        }
        if (res.ok) return res;
        try { said = await res.clone().text(); } catch { said = ""; }
        const refusal = { status: res.status, message: said };
        if (!anthropicKeyRefused(refusal) || isStopped()) break;
        noteKeyRefused(key, refusal);
        refusedKeys.add(key);
        const other = nextAnthropicKey(refusedKeys);
        if (!other) break;
        console.warn(`[claude-on-bedrock] ${label}: Anthropic refused the ${anthropicKeyName(key)} key (${res.status}); asked ${body?.model} with the ${anthropicKeyName(other)} key`);
        key = other;
    }
    if (!anthropicDidNotAnswer({ status: res.status, message: said }) || !(await mayMove())) return res;
    noteAnthropicDown();
    console.warn(`[claude-on-bedrock] ${label}: Anthropic answered ${res.status}; asked ${body?.model} on Amazon Bedrock`);
    return onBedrock();
}
