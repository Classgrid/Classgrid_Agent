/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO BLOCKS RULE (owner's order, 2026-10-23) 🚫
 * Claude and every AI model are FORBIDDEN to add any kind of block, restriction, allowlist or
 * "only for X" rule (owner-only, super-admin-only, email checks, test-number-only, role checks)
 * unless the owner explicitly asks for that exact limit.
 * Every feature is for ALL users. Project Mode is for all users, never super-admin only.
 * ─────────────────────────────────────────────────────────
 */
/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO DISK BLAME RULE (owner's order, 2026-10-27) 🚫
 * Claude and every AI model are FORBIDDEN to say an error comes from a full disk or low disk space.
 * The owner's disks are not full. Never guess the cause of an error: read the real logs and code first,
 * and only name a cause that was actually seen.
 * ─────────────────────────────────────────────────────────
 */
/*
 * ─────────────────────────────────────────────────────────
 * 🚨 ERP SHUT DOWN 🚨
 * The Classgrid ERP is shut down and will never work or be worked on again.
 * The org admin dashboard and every dashboard other than chat.classgrid.in and the
 * super admin dashboard are banned, and so is all ERP backend code.
 * Any issue or bug in the ERP or the org admin dashboard is banned too: do not look
 * for it, report it or fix it.
 * Do not build, fix, test or talk about ERP features. Only chat.classgrid.in and the
 * super admin dashboard are live.
 * ─────────────────────────────────────────────────────────
 */
// How many pool tokens an AI request costs the user (owner decision, 2026-10-08):
//   - every model counts by its real price, relative to DeepSeek V4 Pro (the main model the pools were
//     designed around) = 1x per token;
//   - cached input counts at its real weight (a cache read costs a fraction of a normal input token, a
//     cache write a bit more).
// Raw token counts are still logged unchanged in AiUsageLog; only the amount taken from the pool changes.

// USD per million tokens: input, output, cacheRead, cacheWrite (cache prices only where the provider bills them).
const PRICES = {
    "@cf/deepseek-ai/deepseek-v4-pro-0813": { input: 1.32, output: 3.96, cacheRead: 0.044 },
    "@cf/deepseek-ai/deepseek-v4-flash-0731": { input: 0.44, output: 1.32, cacheRead: 0.014 },
    "@cf/deepseek-ai/deepseek-v4.1-flash-1017": { input: 0.3, output: 1.2, cacheRead: 0.006 },
    // DeepSeek V4.1 Flash on Google Cloud (services/google-deepseek.service.js), from Google's own price list
    // (cloud.google.com/model-garden/partner-models/pricing, read 2026-12-05): the 1017 one costs what Cloudflare's
    // does; the other one's cache hit is dearer. Output includes the thinking.
    "deepseek-v4.1-flash-1017": { input: 0.3, output: 1.2, cacheRead: 0.006 },
    "deepseek-v4.1-flash": { input: 0.3, output: 1.2, cacheRead: 0.03 },
    // (GPT-OSS, GLM 5.3, GLM 4.7 Flash, Qwen 3.8 27B and Qwen3 VL 235B were taken out of Classgrid on 2026-12-05;
    // their rows stay for what was used before, in the usage history)
    "@cf/openai/gpt-oss-120b": { input: 0.35, output: 0.75 },
    "@cf/openai/gpt-oss-20b": { input: 0.2, output: 0.3 },
    "@cf/moonshotai/kimi-k2.6": { input: 0.95, output: 4, cacheRead: 0.16 },
    "@cf/moonshotai/kimi-k2.7-code": { input: 0.95, output: 4, cacheRead: 0.19 },
    "@cf/zai-org/glm-5.3": { input: 1.4, output: 4.4, cacheRead: 0.26 },
    "@cf/zai-org/glm-5.3-flash": { input: 0.15, output: 0.5, cacheRead: 0.03 },
    "@cf/zai-org/glm-5.2": { input: 1.4, output: 4.4, cacheRead: 0.26 },
    "@cf/zai-org/glm-4.7-flash": { input: 0.0605, output: 0.4 },
    "@cf/qwen/qwen3.8-27b": { input: 0.45, output: 3.2, cacheRead: 0.05 },
    "@cf/google/gemma-4-26b-a4b-it": { input: 0.1, output: 0.3, cacheRead: 0.05 },
    "@cf/nvidia/nemotron-3-120b-a12b": { input: 0.5, output: 1.5 },
    "@cf/meta/llama-4-scout-17b-16e-instruct": { input: 0.27, output: 0.85 },
    "@cf/mistralai/mistral-small-3.1-24b-instruct": { input: 0.351, output: 0.555 },
    // Claude prices: Anthropic's own price page (platform.claude.com/docs/en/about-claude/pricing), read 2026-12-05:
    // input, output, cache read, and the 5-minute cache write. Every row matched it that day but one thing was
    // missing: Haiku 5.5 is priced five times dearer for a request whose prompt is over 100,000 tokens (0.50 / 2.50,
    // cache read 0.05, cache write 0.625), and such a request was charged at the lower rates. longByRound: the dearer
    // rates are decided for each request by itself, as Anthropic does, never from an answer's total (an answer of five
    // requests of 30,000 tokens has no long one): the Claude loop adds up its long requests apart (usage.long,
    // llm-stream-anthropic.js addUsage) and only that part is priced so.
    "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, longAbove: 100000, longByRound: true, long: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 } },
    "claude-opus-5-6": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
    "claude-sonnet-5-6": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
    "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
    "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
    "claude-fable-5-1": { input: 10, output: 50, cacheRead: 0.25, cacheWrite: 12.5 },
    "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.20, cacheWrite: 10 },
    // Targets of Claude's server-side refusal fallback
    "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
    "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
    // Gemini on Google Cloud (services/gemini.service.js), from Google's price page (aistudio.google.com/docs/pricing,
    // Standard tier, read 2026-12-03; Google Cloud's own price list could not be read that day). Output includes the
    // thinking, which Google bills as output. longAbove/long: the dearer rates for a request whose input is above that
    // many tokens.
    "gemini-4-hydrogen": { input: 1.5, output: 7.5, cacheRead: 0.075 },
    // (an introductory price until 2026-12-31; from 2027-01-01 it doubles to 1.50 / 7.50 / 0.15)
    "gemini-3.8-flash": geminiFlash38(),
    "gemini-3.1-pro-preview": { input: 2, output: 12, cacheRead: 0.2, longAbove: 200000, long: { input: 4, output: 18, cacheRead: 0.4 } },
    "gemini-3.5-flash-lite": { input: 0.3, output: 2.5, cacheRead: 0.03 },
    "gemini-3.1-flash-lite": { input: 0.25, output: 1.5, cacheRead: 0.025 },
    // Nano Banana 2.1, pictures: $30 per 1M picture tokens (1,120 tokens = $0.0336 at 1K), text and thinking $7.50
    "gemini-nano-banana-2.1": { input: 1.5, output: 7.5, imageOutput: 30 },
    // Amazon Bedrock (services/bedrock.service.js), from AWS's own price list for us-east-1 (the public price file
    // pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBedrock, published 2026-12-04, standard on-demand). Kimi K3
    // and Nova 2 Lite are called through their "global" ids, AWS's cross-region price (a tenth under the regional one:
    // 3.30 / 16.50 and 0.33 / 2.75). The thinking is billed as output. The month's Bedrock limit counts with these
    // same prices (bedrock-spend.service.js).
    "kimi-k3": { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
    "qwen3-vl-235b": { input: 0.53, output: 2.66 },
    "kimi-k2.5": { input: 0.6, output: 3 },
    "nova-2-lite": { input: 0.3, output: 2.5, cacheRead: 0.075 },
    "ergo-1.0": { input: 1, output: 3, cacheRead: 0.03, cacheWrite: 1.25 },
    // Grok and GPT on Amazon Bedrock (owner, 2026-12-11), from AWS's own price files read that day:
    // pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonBedrock (published 2026-12-04, Grok) and
    // .../aws/AmazonBedrockFoundationModels (published 2026-12-08, GPT), standard on-demand. Every model is priced at
    // the id it is called by (bedrock.service.js): the "global" price, or for GPT 5.5 and 5.4, which have no global
    // price in the file, the regional one (a tenth dearer than OpenAI's own). The thinking is billed as output.
    // Grok has no price for writing to the cache. GPT's cache write is AWS's "30m" one; 5.5 and 5.4 have none listed.
    // GPT above 272,000 input tokens (AWS's model cards: "long-context rates apply to the full request when input
    // exceeds 272,000 tokens"): twice the input and one and a half times the output, for that request (longByRound,
    // as for Claude Haiku above: the chat loop keeps such a request apart, llm-stream.js roundUsage).
    "grok-4.7": { input: 2, output: 6, cacheRead: 0.5 },
    "grok-4.6": { input: 2, output: 6, cacheRead: 0.5 },
    "gpt-6.3-astra": gptOnBedrock({ input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10 }, { input: 16, output: 60, cacheRead: 0.8, cacheWrite: 20 }),
    "gpt-6.2-astra": gptOnBedrock({ input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10 }, { input: 16, output: 60, cacheRead: 0.8, cacheWrite: 20 }),
    "gpt-6.2-sol": gptOnBedrock({ input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }, { input: 4, output: 15, cacheRead: 0.2, cacheWrite: 5 }),
    "gpt-6.1-sol": gptOnBedrock({ input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }, { input: 4, output: 15, cacheRead: 0.2, cacheWrite: 5 }),
    "gpt-6.1-terra": gptOnBedrock({ input: 1, output: 5, cacheRead: 0.05, cacheWrite: 1.25 }, { input: 2, output: 7.5, cacheRead: 0.1, cacheWrite: 2.5 }),
    "gpt-6-astra": gptOnBedrock({ input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 }, { input: 20, output: 75, cacheRead: 2, cacheWrite: 25 }),
    "gpt-6-sol": gptOnBedrock({ input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 }, { input: 4, output: 15, cacheRead: 0.4, cacheWrite: 5 }),
    "gpt-6-luna": gptOnBedrock({ input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 }, { input: 0.2, output: 0.75, cacheRead: 0.02, cacheWrite: 0.25 }),
    "gpt-5.6-sol": gptOnBedrock({ input: 5, output: 30, cacheRead: 0.5, cacheWrite: 6.25 }, { input: 10, output: 45, cacheRead: 1, cacheWrite: 12.5 }),
    "gpt-5.6-terra": gptOnBedrock({ input: 2, output: 12, cacheRead: 0.2, cacheWrite: 2.5 }, { input: 4, output: 18, cacheRead: 0.4, cacheWrite: 5 }),
    "gpt-5.6-luna": gptOnBedrock({ input: 0.2, output: 1.2, cacheRead: 0.02, cacheWrite: 0.25 }, { input: 0.4, output: 1.8, cacheRead: 0.04, cacheWrite: 0.5 }),
    "gpt-5.5": gptOnBedrock({ input: 5.5, output: 33, cacheRead: 0.55 }, { input: 11, output: 49.5, cacheRead: 1.1 }),
    "gpt-5.4": gptOnBedrock({ input: 2.75, output: 16.5, cacheRead: 0.275 }, { input: 5.5, output: 24.75, cacheRead: 0.55 }),
};
// A GPT model on Bedrock: its usual prices, and the ones of a request above 272,000 input tokens
function gptOnBedrock(usual, long) {
    return { ...usual, longAbove: 272000, longByRound: true, long };
}
// Gemini 3.8 Flash's price changes on 2027-01-01 (Google's price page): read at the moment of each request
function geminiFlash38() {
    const later = () => Date.now() >= Date.UTC(2027, 0, 1);
    return {
        get input() { return later() ? 1.5 : 0.75; },
        get output() { return later() ? 7.5 : 3.75; },
        get cacheRead() { return later() ? 0.15 : 0.075; },
    };
}
const BASELINE = PRICES["@cf/deepseek-ai/deepseek-v4-pro-0813"];

/** Prices for a logged model id: exact match, else the longest known id it starts with (dated snapshots). */
export function pricesFor(model) {
    const id = String(model || "");
    if (PRICES[id]) return PRICES[id];
    const key = Object.keys(PRICES).filter((k) => id.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    return key ? PRICES[key] : BASELINE; // unknown models count like the main model
}

/**
 * Pool tokens for one request.
 * usage: { prompt_tokens, completion_tokens, cache_read_input_tokens?, cache_creation_input_tokens? }
 * (prompt_tokens includes any cached tokens, as both stream loops report it).
 */
export function chargeableTokens(usage, model) {
    if (!usage) return 0;
    const listed = pricesFor(model);
    // (what `u` weighs at the prices `p`, not rounded)
    const weigh = (u, p) => {
        const cacheRead = u.cache_read_input_tokens || 0;
        const cacheWrite = u.cache_creation_input_tokens || 0;
        const uncachedInput = Math.max(0, (u.prompt_tokens || 0) - cacheRead - cacheWrite);
        return uncachedInput * (p.input / BASELINE.input) + (u.completion_tokens || 0) * (p.output / BASELINE.output)
            + cacheRead * ((p.cacheRead ?? p.input) / BASELINE.input) + cacheWrite * ((p.cacheWrite ?? p.input) / BASELINE.input);
    };
    let total;
    if (listed.longByRound) {
        // The dearer rates only for the requests that were long themselves (usage.long: the part of this usage that
        // belongs to them); with nothing said about that, everything is at the usual rates.
        const long = usage.long && listed.long ? usage.long : null;
        const rest = long ? {
            prompt_tokens: Math.max(0, (usage.prompt_tokens || 0) - (long.prompt_tokens || 0)),
            completion_tokens: Math.max(0, (usage.completion_tokens || 0) - (long.completion_tokens || 0)),
            cache_read_input_tokens: Math.max(0, (usage.cache_read_input_tokens || 0) - (long.cache_read_input_tokens || 0)),
            cache_creation_input_tokens: Math.max(0, (usage.cache_creation_input_tokens || 0) - (long.cache_creation_input_tokens || 0)),
        } : usage;
        total = weigh(rest, listed) + (long ? weigh(long, { ...listed, ...listed.long }) : 0);
    } else {
        // (a model with dearer rates for a long input, like Gemini 3.1 Pro above 200K tokens)
        total = weigh(usage, listed.longAbove && (usage.prompt_tokens || 0) > listed.longAbove ? { ...listed, ...listed.long } : listed);
    }
    const raw = (usage.prompt_tokens || 0) + (usage.completion_tokens || 0);
    return raw > 0 ? Math.max(1, Math.round(total)) : 0;
}

// ── ElevenLabs: the voice that reads, and the listening ───────────────────────────────────────────────────────────
// Until 2026-11-21 a read-aloud and a minute of voice input cut no credits at all: they were only counted against
// the plan's numbers a day, so their real cost was outside the session and weekly limits (owner, that day: "for
// Claude and Cloudflare credits are cut from what the provider reports; for ElevenLabs, where do they come from?
// fix it all"). They are now cut like a model's answer, from what was really used: the characters spoken and the
// seconds listened to, at ElevenLabs' own list prices (elevenlabs.io/pricing/api, read 2026-11-21), turned into
// credits the same way as every model above (one credit = one input token of the baseline model).
const USD_PER_CREDIT = BASELINE.input / 1e6;
// USD per 1,000 characters spoken, by ElevenLabs model
const SPEECH_USD_PER_1K_CHARACTERS = { eleven_v4_turbo: 0.04, eleven_v4: 0.08, eleven_v3: 0.08, eleven_v3_conversational: 0.04, eleven_multilingual_v2: 0.08, eleven_flash_v2_5: 0.04, eleven_turbo_v2_5: 0.04 };
const SPEECH_USD_DEAREST = 0.08; // (a model not in the list counts at the dearest price)
// USD per hour of sound turned into text (Scribe v3 / v2: 0.20; the live ones 0.22)
const LISTEN_USD_PER_HOUR = 0.2;

/** Credits for `characters` spoken by the ElevenLabs model `model` (0 for nothing spoken) */
export function speechCredits(characters, model) {
    const n = Math.max(0, Math.floor(Number(characters) || 0));
    if (!n) return 0;
    const per1k = SPEECH_USD_PER_1K_CHARACTERS[String(model || "")] ?? SPEECH_USD_DEAREST;
    return Math.max(1, Math.round(((n / 1000) * per1k) / USD_PER_CREDIT));
}

/** Credits for `seconds` of sound turned into text (0 for nothing heard) */
export function listenCredits(seconds) {
    const s = Math.max(0, Number(seconds) || 0);
    if (!s) return 0;
    return Math.max(1, Math.round(((s / 3600) * LISTEN_USD_PER_HOUR) / USD_PER_CREDIT));
}
