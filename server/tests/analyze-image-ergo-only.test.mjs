// analyze_image goes only to a model that can't see images, Ergo (owner, 2026-12-05: "only and only Ergo will get
// analyze_image. I told you all models get all tools, but not this single one: only and only Ergo; the remaining all
// will not get it at all. All the remaining models are native vision and will use that only"). And no model that
// can't see stays but Ergo ("remove all text models right now, keep Ergo only", "also remove all Qwen models").
// Checked here:
//   - the chat loop never sends analyze_image to a model that sees (excludeTools), sends it to one that can't, and a
//     backup model that sees gets none even inside Ergo's answer (provider.excludeTools)
//   - a model that sees can't run analyze_image by naming it anyway: only tools that were sent run
//   - the tools of a model that sees, made from a list for any model: analyze_image out, view_image loaded where
//     analyze_image was (utils/image-tools.js)
//   - load_tools never names analyze_image to a model that sees
//   - view_image is one of the image tools: it is loaded with them, and it takes an image link
//   - the prompt: a model that sees is told to look itself and to use view_image for a link, and never reads the
//     word analyze_image; a model that can't see is told about analyze_image (services/ai-tool-groups.js)
//   - the models taken out: a request that still names one goes to DeepSeek V4.1 Flash; Bedrock's list has no Qwen;
//     a saved plan is shown without them, and a plan with Cloudflare's DeepSeek has the same model on Google Cloud
// Cloudflare and Bedrock are stand-ins here: nothing is sent anywhere.
// Run: node --experimental-test-module-mocks --test tests/analyze-image-ergo-only.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

let script = []; // what the model answers, one entry per request: the chunks of a round
const sent = [];
mock.module("../src/services/cf-neuron-cap.service.js", {
    namedExports: {
        isCfNeuronCapError: () => false,
        capSettings: async () => ({ enabled: false, cap: 9500 }),
        spokenForToday: async () => 0,
        cfAiFetch: async (url, init) => {
            const next = script.shift();
            if (!next) throw new Error("HTTP 500: nothing scripted");
            sent.push(JSON.parse(init.body));
            return new Response(next.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n", { status: 200, headers: { "content-type": "text/event-stream" } });
        },
    },
});
mock.module("../src/services/llm-stream-anthropic.js", { namedExports: { makeToolImageCollector: () => null, toClaudeConversation: () => [], streamClaudeChat: async () => ({ answer: "", usage: {}, toolsRun: 0 }) } });

const { streamChat } = await import("../src/services/llm-stream.js");
const { NO_ANALYZE_IMAGE, notAnalyzeImage, seeingModelTools, namesForModel } = await import("../src/utils/image-tools.js");
const { filterPromptBlocks, promptBlocksForGroups, promptBlock, planToolsForMessage, getGroup, groupOfTool } = await import("../src/services/ai-tool-groups.js");
const { cfModel, cfSwapProvider } = await import("../src/services/cf-retired-models.js");
const { BEDROCK_CHAT_MODELS, BEDROCK_VISION_MODELS } = await import("../src/services/bedrock.service.js");
const { BedrockCapError } = await import("../src/services/bedrock-spend.service.js");
const { planAllowsModel, shownPlanModels, REMOVED_MODELS } = await import("../src/services/model-access.service.js");
const { pricesFor } = await import("../src/services/ai-token-pricing.js");

const tool = (name) => ({ type: "function", function: { name, description: name, parameters: { type: "object", properties: {} } } });
const names = (list) => list.map((t) => t.function.name);
const TOOLS = [tool("search_web"), tool("generate_image"), tool("analyze_image"), tool("view_image")];
const DEEPSEEK = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";
const cf = (model) => ({ name: "cloudflare", url: `https://api.cloudflare.com/client/v4/accounts/acc/ai/run/${model}`, apiKey: "k", model });
const messages = [{ role: "system", content: "You are the assistant." }, { role: "user", content: "What is in this picture? https://cdn.classgrid.in/p.png" }];
const answer = (text) => [{ choices: [{ delta: { content: text } }] }, { choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 50, completion_tokens: 5, total_tokens: 55 } }];
const callOf = (name, args) => [
    { choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name, arguments: JSON.stringify(args) } }] } }] },
    { choices: [{ delta: {}, finish_reason: "tool_calls" }], usage: { prompt_tokens: 50, completion_tokens: 5, total_tokens: 55 } },
];
const start = (s) => { script = s; sent.length = 0; };

test("the chat loop: a model that sees is never sent analyze_image; a model that can't see is", async () => {
    start([answer("A red square.")]);
    await streamChat({ provider: cf(DEEPSEEK), messages, tools: TOOLS, maxTokens: 500, seesImages: false, excludeTools: NO_ANALYZE_IMAGE });
    assert.deepEqual(names(sent[0].tools), ["search_web", "generate_image", "view_image"]);
    // (Ergo: no excludeTools, the whole list)
    start([answer("Let me ask the reader.")]);
    await streamChat({ provider: cf("some-text-only-model"), messages, tools: TOOLS, maxTokens: 500 });
    assert.deepEqual(names(sent[0].tools), ["search_web", "generate_image", "analyze_image", "view_image"]);
});

test("a tool loaded during the answer follows the same rule: analyze_image added to the list still never reaches a model that sees", async () => {
    const list = [tool("search_web"), tool("load_tools")];
    start([callOf("load_tools", { groups: ["image_media"] }), answer("Done.")]);
    await streamChat({
        provider: cf(DEEPSEEK), messages, tools: list, maxTokens: 500, maxToolDepth: 5, excludeTools: NO_ANALYZE_IMAGE,
        toolHandlers: { load_tools: async () => { list.push(tool("analyze_image"), tool("view_image")); return "Loaded."; } },
    });
    assert.deepEqual(names(sent[1].tools), ["search_web", "load_tools", "view_image"]);
});

test("a model that sees can't run analyze_image by naming it anyway: only tools that were sent run", async () => {
    let ran = 0;
    start([callOf("analyze_image", { url: "https://cdn.classgrid.in/p.png", question: "what is it" }), answer("I will look myself.")]);
    await streamChat({ provider: cf(DEEPSEEK), messages, tools: TOOLS, maxTokens: 500, maxToolDepth: 5, excludeTools: NO_ANALYZE_IMAGE, toolHandlers: { analyze_image: async () => { ran++; return "VISION AI ANSWER: a cat"; } } });
    assert.equal(ran, 0);
    assert.match(sent[1].messages.at(-1).content, /analyze_image is not loaded/);
});

test("a backup model that sees gets no analyze_image, even inside Ergo's answer", async () => {
    // (Ergo's month is used up: the loop moves to the next model that is not on Bedrock at once)
    const ergo = { name: "bedrock", url: "bedrock://ergo-1.0", apiKey: "", model: "ergo-1.0", fetch: async () => { throw new BedrockCapError(); } };
    start([answer("Answered by the backup.")]);
    const r = await streamChat({ provider: ergo, fallbackProviders: [{ ...cf(DEEPSEEK), excludeTools: NO_ANALYZE_IMAGE }], messages, tools: TOOLS, maxTokens: 500 });
    assert.equal(r.answer, "Answered by the backup.");
    assert.equal(sent[0].model, DEEPSEEK);
    assert.deepEqual(names(sent[0].tools), ["search_web", "generate_image", "view_image"]);
});

test("the tools of a model that sees: analyze_image out, view_image loaded where analyze_image was", () => {
    const loaded = new Set(["search_web", "analyze_image"]);
    const got = seeingModelTools(TOOLS, loaded);
    assert.deepEqual(names(got.tools), ["search_web", "generate_image", "view_image"]);
    assert.deepEqual([...got.loadedNames].sort(), ["search_web", "view_image"]);
    assert.deepEqual([...loaded].sort(), ["analyze_image", "search_web"], "the list it was made from is not changed");
    assert.equal(TOOLS.length, 4);
    // (the image tools not loaded: view_image is not loaded for it either)
    assert.deepEqual([...seeingModelTools(TOOLS, new Set(["search_web"])).loadedNames], ["search_web"]);
    // (a list with no view_image: nothing is put in analyze_image's place)
    assert.deepEqual([...seeingModelTools([tool("search_web"), tool("analyze_image")], new Set(["analyze_image"])).loadedNames], []);
    assert.equal(notAnalyzeImage(tool("analyze_image")), false);
    assert.equal(notAnalyzeImage(tool("view_image")), true);
    assert.deepEqual([...NO_ANALYZE_IMAGE], ["analyze_image"], "the one tool held back, and no other");
});

test("load_tools never names analyze_image to a model that sees", () => {
    const loadedNow = ["generate_image", "edit_image", "analyze_image", "view_image"];
    assert.deepEqual(namesForModel(loadedNow, true), ["generate_image", "edit_image", "view_image"]);
    assert.deepEqual(namesForModel(loadedNow, false), loadedNow, "Ergo is told of every tool");
});

test("view_image is one of the image tools: loaded with them, for a message with a picture too", () => {
    assert.equal(groupOfTool("view_image"), "image_media");
    assert.deepEqual(getGroup("image_media").tools, ["generate_image", "edit_image", "analyze_image", "view_image"]);
    const all = [tool("search_web"), tool("generate_image"), tool("edit_image"), tool("analyze_image"), tool("view_image"), tool("run_code")];
    const plan = planToolsForMessage({ allTools: all, text: "what is in this photo?" });
    assert.ok(plan.loadedNames.has("view_image") && plan.allowedToolNames.has("view_image"));
    assert.ok(planToolsForMessage({ allTools: all, text: "hello", attachments: [{ url: "https://cdn.classgrid.in/p.png", mimeType: "image/png" }] }).loadedNames.has("view_image"));
    assert.ok(!planToolsForMessage({ allTools: all, text: "hello" }).loadedNames.has("view_image"), "not loaded for a message that is not about pictures");
});

test("the prompt: a model that sees never reads the word analyze_image; a model that can't see is told about it", () => {
    const prompt = [
        "Always sent. ",
        promptBlock("blind", "uploaded image (you cannot see images): analyze_image with the URL; "),
        promptBlock("sees", "an image you were given only as a link: view_image with the link as url; "),
        promptBlock("cf+blind+files_docs|image_media", "CF-BLIND: use analyze_image. "),
        promptBlock("cf+sees+files_docs|image_media", "CF-SEES: the images are in the message. "),
        promptBlock("blind+files_docs|image_media", "BLIND: use the analyze_image tool. "),
        promptBlock("sees+files_docs|image_media", "SEES: use view_image for a link. "),
        promptBlock("claude+files_docs|image_media", "CLAUDE: native vision. "),
    ].join("");
    const groups = new Set(["image_media"]);
    const seesCf = filterPromptBlocks(prompt, { activeGroups: groups, isClaude: false, sees: true });
    assert.equal(seesCf, "Always sent. an image you were given only as a link: view_image with the link as url; CF-SEES: the images are in the message. SEES: use view_image for a link. ");
    assert.doesNotMatch(seesCf, /analyze_image/);
    const claude = filterPromptBlocks(prompt, { activeGroups: groups, isClaude: true, sees: true });
    assert.equal(claude, "Always sent. an image you were given only as a link: view_image with the link as url; SEES: use view_image for a link. CLAUDE: native vision. ");
    assert.doesNotMatch(claude, /analyze_image/);
    const ergo = filterPromptBlocks(prompt, { activeGroups: groups, isClaude: false, sees: false });
    assert.equal(ergo, "Always sent. uploaded image (you cannot see images): analyze_image with the URL; CF-BLIND: use analyze_image. BLIND: use the analyze_image tool. ");
    // (a caller that does not say: every model left but Ergo sees, so it is read as a model that sees)
    assert.equal(filterPromptBlocks(prompt, { activeGroups: groups, isClaude: false }), seesCf);
    // (the image tools not loaded: only the lines that need no group)
    assert.equal(filterPromptBlocks(prompt, { activeGroups: new Set(), isClaude: false, sees: false }), "Always sent. uploaded image (you cannot see images): analyze_image with the URL; ");
    // (the rules that come with load_tools follow the same switch)
    assert.equal(promptBlocksForGroups(prompt, ["image_media"], { activeGroups: new Set(), isClaude: false, sees: true }), "CF-SEES: the images are in the message.\n\nSEES: use view_image for a link.");
    assert.equal(promptBlocksForGroups(prompt, ["image_media"], { activeGroups: new Set(), isClaude: false, sees: false }), "CF-BLIND: use analyze_image.\n\nBLIND: use the analyze_image tool.");
});

test("the models taken out: a request that still names one is answered by DeepSeek V4.1 Flash", () => {
    for (const old of ["@cf/zai-org/glm-5.3", "@cf/zai-org/glm-4.7-flash", "@cf/openai/gpt-oss-120b", "@cf/openai/gpt-oss-20b", "@cf/qwen/qwen3.8-27b", "@cf/zai-org/glm-5.3-flash", "@cf/qwen/qwq-32b",
        "@cf/google/gemma-4-26b-a4b-it", "@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/mistralai/mistral-small-3.1-24b-instruct", "@cf/meta/llama-3.2-3b-instruct"]) assert.equal(cfModel(old), DEEPSEEK, old);
    // (the models that stay are asked as they are: DeepSeek V4.1 Flash, and the picture reader behind analyze_image)
    for (const kept of [DEEPSEEK, "@cf/meta/llama-3.2-11b-vision-instruct"]) assert.equal(cfModel(kept), kept);
    const swapped = cfSwapProvider(cf("@cf/zai-org/glm-5.3"));
    assert.equal(swapped.model, DEEPSEEK);
    assert.equal(swapped.url, `https://api.cloudflare.com/client/v4/accounts/acc/ai/run/${DEEPSEEK}`);
});

test("Bedrock's list has no Qwen, and Ergo is the one model that reads no pictures", () => {
    assert.ok(![...BEDROCK_CHAT_MODELS.keys()].some((id) => /qwen/i.test(id)));
    assert.deepEqual([...BEDROCK_CHAT_MODELS.keys()].filter((id) => !BEDROCK_VISION_MODELS.includes(id)), ["ergo-1.0"]);
    // (what was used before stays priced, for the usage history)
    const main = pricesFor("@cf/deepseek-ai/deepseek-v4-pro-0813");
    for (const old of REMOVED_MODELS) assert.notEqual(pricesFor(old), main, `${old} keeps its price row`);
});

test("a saved plan is shown without the models taken out, and a plan with Cloudflare's DeepSeek has the same model on Google Cloud", () => {
    const saved = ["auto", DEEPSEEK, "@cf/zai-org/glm-5.3", "@cf/openai/gpt-oss-20b", "@cf/qwen/qwen3.8-27b", "qwen3-vl-235b", "claude-haiku-5-5", "ergo-1.0"];
    assert.deepEqual(shownPlanModels(saved), ["auto", DEEPSEEK, "claude-haiku-5-5", "ergo-1.0"]);
    assert.deepEqual(shownPlanModels([]), [], "an empty list stays empty: it means every model");
    assert.deepEqual(shownPlanModels(["@cf/zai-org/glm-5.3"]), ["auto"], "never shown as empty when it was not");
    assert.equal(saved.length, 8, "the saved list itself is not changed");
    assert.ok(planAllowsModel(saved, "deepseek-v4.1-flash-1017") && planAllowsModel(saved, "deepseek-v4.1-flash"));
    assert.ok(!planAllowsModel(["auto", "claude-haiku-5-5"], "deepseek-v4.1-flash-1017"), "not in a plan without DeepSeek V4.1 Flash");
    assert.ok(planAllowsModel(["auto", "deepseek-v4.1-flash"], "deepseek-v4.1-flash"), "or listed by name");
    assert.ok(planAllowsModel([], "deepseek-v4.1-flash"), "an empty list is every model");
    assert.ok(!planAllowsModel(saved, "gemini-3.1-pro-preview"), "any other model is in a plan only when it is listed");
});
