// DeepSeek V4.1 Flash on Google Cloud (owner, 2026-12-05: "when the 10 thousand Neurons are ended, transfer it to GCP
// DeepSeek, keep the same model", and of Google's two DeepSeek models: "add both"). Paid from Classgrid's Google Cloud
// project, the one Gemini runs on (services/gemini.service.js: the same key and project).
// The same evening both rows were taken out of the model picker (owner: "keep one only, all three are same"): a user
// picks the one "DeepSeek V4.1 Flash", and these two are no longer picked by name (pickedDeepseek below). The 1017
// one stays what the picked model goes on with when the day's Neurons are ended.
//
// - Google serves both models on its OpenAI-shaped chat address, so they run in the same chat loop as every other
//   model (services/llm-stream.js). Read live on 2026-12-05 with Classgrid's key, both models: a stream with the usage
//   in its last chunk, a tool call, a tool's result, a conversation taken over from the Cloudflare model (its tool
//   call and the result), a picture ("Red"), and the thinking: reasoning_effort low / high / max think (the thinking
//   comes as delta.reasoning_content, counted inside completion_tokens), and reasoning_effort "none" with
//   chat_template_kwargs.thinking false does not think at all (llm-stream.js noThinkingFor).
// - With no reasoning_effort Google's DeepSeek does NOT think, where Cloudflare's thinks at "high": so the level is
//   always sent, and Medium is "high" here, as it is on Cloudflare.
// - Only on the "global" location (us-central1 answered "only available via global endpoint").
// - The prompt cache is Google's own (implicit): the second request with the same front had 8,960 of 9,009 input
//   tokens in prompt_tokens_details.cached_tokens. Google bills them at its cache price, so the loop counts them as
//   cache reads.
// - Prices (cloud.google.com/model-garden/partner-models/pricing, read 2026-12-05), per 1M tokens:
//     DeepSeek-V4.1-Flash-1017   input $0.30   output $1.20   cache hit $0.006   (the same as Cloudflare's)
//     DeepSeek-V4.1-Flash        input $0.30   output $1.20   cache hit $0.03
//   (services/ai-token-pricing.js)
import { geminiEnabled, googleCloudKey, googleCloudProject } from "./gemini.service.js";

/**
 * Google Cloud's two DeepSeek models, by Classgrid's ids, with what the model picker shows. `callId` is the name
 * Google's address takes. Cloudflare's DeepSeek V4.1 Flash is the 1017 one: the first row is that same model.
 * The names say nothing of where a model runs (the app never names a provider to its users), and they differ from
 * Cloudflare's, which the picker shows as "DeepSeek V4.1 Flash". The second one is Google's unpinned name for the
 * model, in Preview: its page (docs.cloud.google.com/gemini-enterprise-agent-platform/models/maas/deepseek/
 * deepseek-v41-flash, read 2026-12-05) promises it "until at least November 28, 2026", and it still answered that day.
 */
export const GOOGLE_DEEPSEEK_MODELS = new Map([
    ["deepseek-v4.1-flash-1017", { name: "DeepSeek V4.1 Flash 1017", callId: "deepseek-ai/deepseek-v4.1-flash-1017-maas" }],
    ["deepseek-v4.1-flash", { name: "DeepSeek V4.1 Flash Preview", callId: "deepseek-ai/deepseek-v4.1-flash-maas" }],
]);

export const isGoogleDeepseekModel = (model) => typeof model === "string" && GOOGLE_DEEPSEEK_MODELS.has(model);
/** Without the Google Cloud key no request can be made (the same key Gemini uses) */
export const googleDeepseekEnabled = () => geminiEnabled();

// The Cloudflare model each one is the same model as: the model the day's Neuron cap hands over to Google Cloud
// (llm-stream.js; cap-fallback.service.js sameModelOnGoogle), and the plan rule (a plan that has Cloudflare's DeepSeek
// V4.1 Flash has the same model on Google Cloud: model-access.service.js planAllowsModel)
export const CLOUDFLARE_DEEPSEEK = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";
const SAME_ON_GOOGLE = { [CLOUDFLARE_DEEPSEEK]: "deepseek-v4.1-flash-1017" };
/** Classgrid's id of the same model on Google Cloud for a Cloudflare model, or null when Google has no such model */
export const googleDeepseekFor = (cloudflareModel) => SAME_ON_GOOGLE[String(cloudflareModel || "")] || null;
/**
 * The model a request's pick means: there is one DeepSeek V4.1 Flash to pick (owner, 2026-12-05: "keep one only, all
 * three are same"), so a pick of either Google Cloud id (an app released while they had rows of their own, a saved
 * pick) is the one DeepSeek V4.1 Flash. Any other pick is itself.
 */
export const pickedDeepseek = (model) => (isGoogleDeepseekModel(model) ? CLOUDFLARE_DEEPSEEK : model);

// The Effort picked, as the model's own reasoning_effort (the levels Cloudflare's DeepSeek V4.1 Flash takes; all
// answered on Google the same day). Medium is "high", the level Cloudflare's thinks at when none is sent.
export const GOOGLE_DEEPSEEK_EFFORT = { low: "low", medium: "high", high: "high", xhigh: "max", max: "max" };

const chatUrl = () => `https://aiplatform.googleapis.com/v1/projects/${googleCloudProject()}/locations/global/endpoints/openapi/chat/completions`;

/**
 * The chat loop's provider for one of the two models (the same shape as Cloudflare's and Gemini's, llm-stream.js).
 * No apiKey: the loop then sends no Authorization header, and the key goes as x-goog-api-key (Google refuses it as a
 * Bearer token). `id` is Classgrid's id, the name the price list and the usage log have.
 * `effort`: the Effort picked in the model menu. `reasoningEffort`: the model's own level, already worked out (the
 * level a Cloudflare round was sent with, when this model goes on with that round's answer).
 */
export function googleDeepseekStreamProvider(model, { effort, reasoningEffort } = {}) {
    const entry = GOOGLE_DEEPSEEK_MODELS.get(model);
    return {
        name: "google-deepseek",
        id: model,
        url: chatUrl(),
        apiKey: "",
        model: entry?.callId || model,
        timeoutMs: 300000,
        headers: { "x-goog-api-key": googleCloudKey() },
        body: { reasoning_effort: reasoningEffort || GOOGLE_DEEPSEEK_EFFORT[effort || "medium"] || "high" },
    };
}

/**
 * One request to the model outside the chat loop (voice mode, a call, the task checker): `body` is the request as
 * Cloudflare's OpenAI-shaped address takes it; its model is set to Google's name for `model` (Classgrid's id).
 * Returns the fetch Response.
 */
export function googleDeepseekFetch(model, body, { signal } = {}) {
    const provider = googleDeepseekStreamProvider(model);
    return fetch(provider.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...provider.headers },
        body: JSON.stringify({ ...body, model: provider.model }),
        signal,
    });
}
