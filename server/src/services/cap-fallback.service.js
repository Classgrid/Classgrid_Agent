// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
// When Cloudflare's free Neurons of the day are used up, text work moves to Claude (owner, 2026-11-17: "we have
// 10 thousand free; after finishing those, all fall back to Claude models, depending on the task: helpers use
// Sonnet, summary and titles use Claude").
//
// It only happens while the super admin's "Cloudflare daily Neuron cap" switch is on (services/cf-neuron-cap.service.js:
// 9,500 of Cloudflare's free 10,000, UTC day). With the switch off nothing is refused and nothing moves. Before this,
// a capped Cloudflare request fell to Mistral Nemo or stopped. Two moments:
//   - The day is used up (today's count, with the room held for requests on their way, has reached the cap): the job
//     starts on Claude (claudeWhenCapped, asked before the job).
//   - The day is not used up, but this one request does not fit (the cap holds room for the MOST a request can cost:
//     a big model's round is refused long before a small one's), or the cap is reached in the middle of a job: the
//     request is refused (CfNeuronCapError) and Claude goes on from there (claudeFor: streamChat's capStandIn in
//     llm-stream.js finishes the answer from where it stands; a single request is simply asked again on Claude).
//
// Which Claude model does which job: EVERY job goes to Claude Haiku (owner, 2026-11-28: "all Cloudflare traffic shifts
// to Claude Haiku, don't shift it to Sonnet or Opus"). Until that day the main answer for a longer or harder message
// and the helpers went to Sonnet. The jobs (hard, simple, helper, small) stay named so each caller still says what it
// is. Haiku turned off in the Model manager or the Claude family off: nothing moves (no Sonnet in its place).
// It is the system's choice, not the person's pick: no plan gate applies (a Free plan has no Claude to pick, but
// its answers still have to come from somewhere), and the answer is counted on the person's normal limits at the
// model's own rate, never on a plan's weekly Claude credits.
// The chat does not say that Claude answered in place of the picked model: no event, no line under the answer, nothing
// kept with the saved answer (owner, 2026-11-17, about an "Answered by Claude Haiku" line that was added and taken
// out the same day: "why you added that, it was good, so the user doesn't know").
//
// Gemini goes first (owner, 2026-12-03: "fix all fallbacks now to Gemini over Claude, chain Gemini - Claude -
// Cloudflare"). Gemini on Google Cloud is paid from the Google for Startups credit, Claude from the card, so wherever
// a Cloudflare model cannot answer (the day's Neurons are used up, the cap refuses a request, or the model fails), a
// Gemini model takes the job first and a Claude model only when Gemini cannot (no key, its model turned off, or it
// failed too). How:
//   - A job run by the chat loop (services/llm-stream.js streamChat: the main answer, the helpers, the file reader,
//     titles, the summary's backup, memory notes): the loop itself moves to Gemini, in the same conversation, the
//     moment a Cloudflare round is refused or has failed twice (its geminiStandIn), and to Claude after that (its
//     capStandIn). So on a day that is used up such a job is NOT started on Claude any more: claudeWhenCapped answers
//     null while a Gemini model can take the job, the job starts as usual, its first Cloudflare round is refused at
//     once (nothing is sent, nothing is counted) and Gemini goes on.
//   - A job that is one single request (the picture reader, voice mode, the task checker): asked on Gemini first
//     (geminiWhenCapped before the job, geminiFor after a refusal), then on Claude as before.
// Like Claude's, a Gemini stand-in is the system's choice: no plan gate, counted on the person's normal limits at the
// Gemini model's own rate, and the chat does not say which model answered.
//
// The same model first (owner, 2026-12-05: "DeepSeek Flash: when the 10 thousand Neurons are ended, transfer it to GCP
// DeepSeek, keep the same model"). Google Cloud serves DeepSeek V4.1 Flash too (services/google-deepseek.service.js),
// so a job of Cloudflare's DeepSeek V4.1 Flash that the cap refuses goes on with that same model on Google Cloud,
// before any Gemini or Claude model is asked: the chat loop moves there by itself (llm-stream.js), and a job that is
// one single request asks sameModelOnGoogle / sameModelWhenCapped below first. A model Google does not serve, the
// same model turned off in the Model manager, or a failure there: Gemini, then Claude, as before.
import { capSettings, spokenForToday } from "./cf-neuron-cap.service.js";
import { geminiEnabled, geminiStreamProvider } from "./gemini.service.js";
import { googleDeepseekEnabled, googleDeepseekFor } from "./google-deepseek.service.js";

export const CAP_SONNET = "claude-sonnet-5-5";
export const CAP_HAIKU = "claude-haiku-5-5";
const BY_JOB = { hard: CAP_HAIKU, simple: CAP_HAIKU, helper: CAP_HAIKU, small: CAP_HAIKU };
// The Gemini model for each job (all answered with Classgrid's key on 2026-12-03; services/gemini.service.js lists
// them with what Google charges): Gemini 4 Hydrogen for the main answer, long or short, and for helpers; Gemini 3.5
// Flash-Lite for the small jobs (titles, readers, checks, memory notes).
// The short answer and the helpers were on Gemini 3.8 Flash for the first hours (2026-12-03): with its own thinking
// it wrote its first word 13 to 19 seconds after a one-line message (measured three times that evening; 3 seconds
// with its least thinking), where Gemini 4 Hydrogen took about 2. The owner saw it as "Thinking 14s" on a message
// of one word ("why it is so much late"). Gemini 3.8 Flash still writes the chat's summary, which nobody waits for
// (ai-chat.service.js).
export const GEMINI_HARD = "gemini-4-hydrogen";
export const GEMINI_FLASH = "gemini-3.8-flash";
export const GEMINI_SMALL = "gemini-3.5-flash-lite";
const GEMINI_BY_JOB = { hard: GEMINI_HARD, simple: GEMINI_HARD, helper: GEMINI_HARD, small: GEMINI_SMALL };
const KEEP_MS = 5000; // one answer asks several times (the answer, its helpers, its title)

let kept = { at: 0, value: false };
export const forgetCapState = () => { kept = { at: 0, value: false }; };

/**
 * True while the cap switch is on and today's free Neurons are used up (what is counted, plus the room held for
 * requests on their way). A count that cannot be read counts as used up, because the gate refuses Cloudflare then too.
 */
export async function cloudflareCapped(now = Date.now()) {
    if (now - kept.at < KEEP_MS) return kept.value;
    let value = false;
    try {
        const s = await capSettings();
        if (s?.enabled) {
            try { value = (await spokenForToday()) >= s.cap; } catch { value = true; }
        }
    } catch {
        value = false; // the settings could not be read: Cloudflare is tried as usual
    }
    kept = { at: now, value };
    return value;
}

/**
 * The Claude model that does `job` in place of a Cloudflare model, or null when Claude can't be used (no Anthropic
 * key, the Claude family switched off, or the model turned off in the Model manager: then the other Claude model, or
 * null when both are off). It does not look at the cap: it is for the moment the cap has just refused a request.
 */
export function claudeFor(job, { claudeOff = false, disabled = [] } = {}) {
    if (claudeOff || !process.env.ANTHROPIC_API_KEY) return null;
    const off = Array.isArray(disabled) ? disabled : [];
    const model = BY_JOB[job] || CAP_HAIKU;
    return off.includes(model) ? null : model;
}

/**
 * The Gemini model that does `job` in place of a Cloudflare model, or null when Gemini can't be used (no Google
 * Cloud key, or that model turned off in the Model manager). Asked BEFORE claudeFor everywhere: Gemini first, Claude
 * after it. Like claudeFor it does not look at the cap.
 */
export function geminiFor(job, { disabled = [] } = {}) {
    if (!geminiEnabled()) return null;
    const off = Array.isArray(disabled) ? disabled : [];
    const model = GEMINI_BY_JOB[job] || GEMINI_SMALL;
    return off.includes(model) ? null : model;
}

/**
 * The same model on Google Cloud for the Cloudflare model `model` (Classgrid's id of it, e.g.
 * "deepseek-v4.1-flash-1017"), or null when Google Cloud has no such model, there is no Google Cloud key, or that
 * model is turned off in the Model manager. Asked BEFORE geminiFor for a job of that Cloudflare model the cap
 * refused. Like geminiFor it does not look at the cap.
 */
export function sameModelOnGoogle(model, { disabled = [] } = {}) {
    if (!googleDeepseekEnabled()) return null;
    const same = googleDeepseekFor(model);
    const off = Array.isArray(disabled) ? disabled : [];
    return same && !off.includes(same) ? same : null;
}

/** sameModelOnGoogle while Cloudflare is capped, else null (Cloudflare is used as usual). Asked before a single request. */
export async function sameModelWhenCapped(model, opts = {}) {
    const same = sameModelOnGoogle(model, opts);
    if (!same) return null;
    return (await cloudflareCapped()) ? same : null;
}

/**
 * What the super admin has switched off, in the shape claudeFor and claudeWhenCapped take: the Claude family's
 * feature flag (model_claude) and the models turned off in the Model manager. A stand-in is the system's choice, not
 * the person's pick, but it never runs on a model the super admin turned off: every caller passes this (before, only
 * the main answer and the helpers did; titles, the summary, the file reader, the picture reader, the task checker
 * and voice mode on Auto used Claude Haiku whatever the switches said). A switch that cannot be read counts as on.
 */
export async function claudeSwitches() {
    const [flags, access] = await Promise.all([import("./feature-flag.service.js"), import("./model-access.service.js")]);
    const [off, disabled] = await Promise.all([
        flags.offFeatures().catch(() => new Set()),
        access.disabledModels().catch(() => []),
    ]);
    return { claudeOff: !!off?.has?.("model_claude"), disabled: Array.isArray(disabled) ? disabled : [] };
}

/**
 * True for an answer picked up again after a server restart (resumeTurn) whose saved rounds are a Cloudflare
 * model's (turn-state.service.js: provider "cf"). Such an answer is not moved to Claude before it starts, even
 * while Cloudflare is capped: Claude's loop only goes on from rounds saved in its own shape, so it would start the
 * question from the beginning (the files edited and the commands run before the restart would be done again), and
 * what the Cloudflare model used before the restart would never be counted. It stays on the Cloudflare path: that
 * loop takes the saved rounds and their usage, the cap refuses its next round, and the stand-in goes on from the
 * saved conversation (llm-stream.js capStandIn), with the Cloudflare rounds counted once at their own rate.
 * Rounds saved in Claude's shape (an answer started on Claude, or one a stand-in was finishing) go on with Claude.
 */
export function keepsCloudflareRounds(saved, userId) {
    return !!saved && saved.provider === "cf" && Array.isArray(saved.conversation) && saved.conversation.length > 0
        && String(saved.userId || "") === String(userId || "");
}

/**
 * What a job tells its caller when Cloudflare's cap refused it and no Claude model could take it over. It is read
 * by another AI (a tool result, a helper's report) and by staff (the Agent map's "why"), never by the user, and it
 * does not name Cloudflare, Neurons or the cap: the main AI used to repeat "Cloudflare AI is paused for today:
 * 9512 of 9500 Neurons used" to the person.
 */
export const CAP_REFUSED_WHY = "the model is not available right now";

/**
 * The Claude model that does `job` while Cloudflare is capped, or null when Cloudflare should be used as usual (not
 * capped) or Claude can't be used (claudeFor). Asked before a job starts.
 */
export async function claudeWhenCapped(job, opts = {}) {
    if (opts.claudeOff || !process.env.ANTHROPIC_API_KEY) return null;
    // Gemini first: while a Gemini model can take this job, it is not started on Claude. It starts as usual and the
    // chat loop moves it to Gemini at its first refused round, then to Claude if Gemini fails (see the top of this file)
    // (noGemini: a job no Gemini model stands in for, the spoken answer of voice mode: Claude is its only stand-in)
    if (!opts.noGemini && geminiFor(job, opts)) return null;
    if (!(await cloudflareCapped())) return null;
    return claudeFor(job, opts);
}

/**
 * The Gemini model that does `job` while Cloudflare is capped, or null when Cloudflare should be used as usual (not
 * capped) or Gemini can't be used (geminiFor). For a job that is one single request: asked before it, and before
 * claudeWhenCapped.
 */
export async function geminiWhenCapped(job, opts = {}) {
    const model = geminiFor(job, opts);
    if (!model) return null;
    return (await cloudflareCapped()) ? model : null;
}

/**
 * One request to a Gemini model, with no tools: `messages` in the usual shape (a message's content may carry
 * pictures as image_url parts). Returns { answer, usage, model }. Throws when Gemini fails or writes nothing, so the
 * caller goes on to Claude. For the single-request jobs; a job with tools runs in the chat loop.
 */
export async function geminiAnswers(model, messages, { maxTokens = 2000, timeoutMs = 60000, temperature } = {}) {
    const provider = geminiStreamProvider(model);
    const res = await fetch(provider.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...provider.headers },
        // (its least thinking, as the chat loop asks of it for a quick round: these are small jobs)
        body: JSON.stringify({ model: provider.model, messages, max_tokens: maxTokens, reasoning_effort: "low", ...(temperature === undefined ? {} : { temperature }) }),
        signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`Gemini could not answer (HTTP ${res.status})`);
    const json = await res.json();
    const answer = String(json?.choices?.[0]?.message?.content || "").trim();
    if (!answer) throw new Error("Gemini wrote nothing");
    const input = json.usage?.prompt_tokens || 0;
    // (Google counts the thinking apart from what was written and bills both as output)
    const output = Math.max(json.usage?.completion_tokens || 0, (json.usage?.total_tokens || 0) - input);
    return { answer, usage: { prompt_tokens: input, completion_tokens: output, total_tokens: input + output }, model };
}

/**
 * A Gemini model looks at one picture and answers the question about it (asked before Claude's claudeSeesImage).
 * Returns { answer, usage }. Throws when the picture is not a type it reads, or the request fails.
 */
export async function geminiSeesImage(model, buffer, question) {
    const type = imageTypeOf(buffer);
    if (!type) throw new Error("this picture type can't be read");
    const { answer, usage } = await geminiAnswers(model, [{
        role: "user",
        content: [
            { type: "image_url", image_url: { url: `data:${type};base64,${buffer.toString("base64")}` } },
            { type: "text", text: String(question || "Describe this image in high detail, extracting all text and explaining visual elements.") },
        ],
    }], { maxTokens: 2000 });
    return { answer, usage };
}

/**
 * Whose model it is, as the usage log names it: "google" for a model on Google Cloud (a Gemini model, or DeepSeek
 * there: the same model going on for Cloudflare's), "anthropic" for a Claude one
 */
export const standInProvider = (standIn) => (standIn?.provider === "gemini" || standIn?.provider === "google-deepseek" ? "google" : "anthropic");

/** Everything the models before a stand-in used (a chain: Cloudflare, then perhaps Gemini before Claude), in tokens */
export function standInBeforeTokens(standIn) {
    let total = 0;
    for (let b = standIn?.before; b; b = b.before) total += b.usage?.total_tokens || 0;
    return total;
}

/**
 * The parts of a finished job's usage, each with the model it is counted at: one part for a job a single model did;
 * for a job a stand-in finished (result.standIn, llm-stream.js), the Cloudflare model's rounds before the cap
 * refused one, then the stand-in's rounds. Two stand-ins in a row (Gemini went on, failed, and Claude finished) make
 * three parts: standIn.before is then the Gemini model's part and carries the Cloudflare model's in its own
 * `before`. The same goes for any longer chain (Cloudflare's DeepSeek, the same model on Google Cloud, Gemini,
 * Claude: four parts). Oldest first. Parts that used nothing are left out.
 */
export function usageParts(result, model) {
    if (!result?.standIn) return [{ usage: result?.usage, model }].filter((p) => p.usage?.total_tokens > 0);
    const parts = [{ usage: result.usage, model: result.servedModel || result.standIn.model }];
    for (let b = result.standIn.before; b; b = b.before) parts.unshift({ usage: b.usage, model: b.model || model });
    return parts.filter((p) => p.usage?.total_tokens > 0);
}

/** The picture's type from its first bytes (what Claude's API accepts), or null */
export function imageTypeOf(buffer) {
    const b = buffer || Buffer.alloc(0);
    if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
    if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
    if (b.length > 6 && b.slice(0, 3).toString("latin1") === "GIF") return "image/gif";
    if (b.length > 12 && b.slice(0, 4).toString("latin1") === "RIFF" && b.slice(8, 12).toString("latin1") === "WEBP") return "image/webp";
    return null;
}

/**
 * A Claude model looks at one picture and answers the question about it (the stand-in for Cloudflare's vision model
 * while Cloudflare is capped). Returns { answer, usage } with usage in the usual prompt_tokens / completion_tokens
 * shape. Throws when the picture is not a type Claude reads, or the request fails.
 */
export async function claudeSeesImage(model, buffer, question) {
    const type = imageTypeOf(buffer);
    if (!type) throw new Error("this picture type can't be read");
    const body = {
        model,
        max_tokens: 2000,
        messages: [{
            role: "user",
            content: [
                { type: "image", source: { type: "base64", media_type: type, data: buffer.toString("base64") } },
                { type: "text", text: String(question || "Describe this image in high detail, extracting all text and explaining visual elements.") },
            ],
        }],
    };
    // (Anthropic's address first; the same model on Amazon Bedrock when it does not answer: claude-on-bedrock.js)
    const { claudeFetchWithBedrock } = await import("./claude-on-bedrock.js");
    // (the key is the one claudeFetchWithBedrock hands over: the second when the first is refused, anthropic-keys.js)
    const res = await claudeFetchWithBedrock((key) => fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60000),
    }), body, { signal: () => AbortSignal.timeout(60000), label: "picture" });
    if (!res.ok) throw new Error(`Claude could not read the picture (HTTP ${res.status})`);
    const json = await res.json();
    const answer = (json.content || []).filter((c) => c?.type === "text").map((c) => c.text).join("\n").trim();
    const input = json.usage?.input_tokens || 0;
    const output = json.usage?.output_tokens || 0;
    return { answer, usage: { prompt_tokens: input, completion_tokens: output, total_tokens: input + output } };
}
