// Workers AI models Cloudflare removes on 20 Nov 2026 (after that, a request to one fails with 410 Gone,
// developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/). Classgrid already uses the
// replacements; this map still sends any old id (an older desktop app, a chat saved with an old model) to its
// replacement, so nothing breaks.
//
// 2026-12-05 (owner: "remove all text models right now, keep Ergo only", "also remove all Qwen models"): GLM 5.3,
// GLM 4.7 Flash, GPT-OSS 120B, GPT-OSS 20B and Qwen 3.8 27B are taken out of Classgrid. Cloudflare still serves them,
// but nothing in Classgrid asks them any more: a request that still names one (an older app, a saved setting) goes to
// DeepSeek V4.1 Flash here, and so does every older model that used to go to GLM 5.3 or Qwen 3.8 27B.
// The same evening Gemma 4 26B, Llama 4 Scout and Mistral Small 3.1 were taken out too (owner: "they are of no use,
// remove them"): they go to DeepSeek V4.1 Flash, and so do the older models that used to go to Gemma.

const DEEPSEEK_FLASH = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";

export const CF_REPLACEMENTS = {
    "@cf/deepseek-ai/deepseek-v4-pro-0813": DEEPSEEK_FLASH,
    "@cf/deepseek-ai/deepseek-v4-flash-0731": DEEPSEEK_FLASH,
    "@cf/deepseek-ai/deepseek-r1-distill-qwen-32b": DEEPSEEK_FLASH,
    "@cf/moonshotai/kimi-k2.6": DEEPSEEK_FLASH,
    "@cf/moonshotai/kimi-k2.7-code": DEEPSEEK_FLASH,
    "@cf/zai-org/glm-5.2": DEEPSEEK_FLASH,
    "@cf/zai-org/glm-5.3-flash": DEEPSEEK_FLASH,
    "@cf/nvidia/nemotron-3-120b-a12b": DEEPSEEK_FLASH,
    "@cf/qwen/qwq-32b": DEEPSEEK_FLASH,
    "@cf/qwen/qwen3-30b-a3b-fp8": DEEPSEEK_FLASH,
    // (taken out of Classgrid on 2026-12-05, see the top of this file)
    "@cf/zai-org/glm-5.3": DEEPSEEK_FLASH,
    "@cf/zai-org/glm-4.7-flash": DEEPSEEK_FLASH,
    "@cf/openai/gpt-oss-120b": DEEPSEEK_FLASH,
    "@cf/openai/gpt-oss-20b": DEEPSEEK_FLASH,
    "@cf/qwen/qwen3.8-27b": DEEPSEEK_FLASH,
    "@cf/google/gemma-4-26b-a4b-it": DEEPSEEK_FLASH,
    "@cf/meta/llama-4-scout-17b-16e-instruct": DEEPSEEK_FLASH,
    "@cf/mistralai/mistral-small-3.1-24b-instruct": DEEPSEEK_FLASH,
    "@cf/meta/llama-3.1-8b-instruct-fp8": DEEPSEEK_FLASH,
    "@cf/meta/llama-3.2-1b-instruct": DEEPSEEK_FLASH,
    "@cf/meta/llama-3.2-3b-instruct": DEEPSEEK_FLASH,
    "@cf/meta-llama/llama-2-7b-chat-hf-lora": DEEPSEEK_FLASH,
    "@cf/google/gemma-2b-it-lora": DEEPSEEK_FLASH,
    "@cf/google/gemma-7b-it-lora": DEEPSEEK_FLASH,
    "@cf/myshell-ai/melotts": "@cf/deepgram/aura-2-en",
    "@cf/openai/whisper-tiny-en": "@cf/deepgram/nova-3",
    "@cf/llava-hf/llava-1.5-7b-hf": "@cf/moondream/moondream3.1-9B-A2B",
    "@cf/stabilityai/stable-diffusion-xl-base-1.0": "@cf/black-forest-labs/flux-2-klein-9b",
    "@cf/runwayml/stable-diffusion-v1-5-inpainting": "@cf/black-forest-labs/flux-2-klein-9b",
    "@cf/bytedance/stable-diffusion-xl-lightning": "@cf/black-forest-labs/flux-2-klein-9b",
    "@cf/lykon/dreamshaper-8-lcm": "@cf/black-forest-labs/flux-2-klein-9b",
};

/** The model to call: the replacement for a removed model, otherwise the same model. */
export const cfModel = (id) => CF_REPLACEMENTS[id] || id;

/** A request's model and URL (".../ai/run/<model>") with a removed model swapped for its replacement. */
export function cfSwapProvider(provider) {
    const model = cfModel(provider?.model);
    if (!provider || model === provider.model) return provider;
    return { ...provider, model, url: String(provider.url || "").replace(provider.model, model) };
}
