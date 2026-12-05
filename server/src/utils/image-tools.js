/*
 * ─────────────────────────────────────────────────────────
 * 🚫 analyze_image IS ERGO'S ONLY (owner's order, 2026-12-05) 🚫
 * "Only and only Ergo will get analyze_image. I told you all models get all tools, but not this single one:
 * only and only Ergo; the remaining all will not get it at all. All the remaining models are native vision and will
 * use that only."
 * analyze_image (a second model describes a picture in words) is sent only to a model that can't see images: Ergo 1.0,
 * the one such model left. Claude and every AI model are FORBIDDEN to send it to a model that sees images, in any
 * loop: the main answer, a Claude answer, a stand-in, a helper, a backup model. A model that sees looks itself:
 * pictures attached to a message are in it, pictures from tools are shown to it, and view_image opens a Sandbox
 * picture or an image link.
 * ─────────────────────────────────────────────────────────
 */
// (No imports: the chat controller opens the database, and this is tested on its own.)

/** The tool names a model that sees images is never sent (the chat loop's excludeTools, services/llm-stream.js) */
export const NO_ANALYZE_IMAGE = new Set(["analyze_image"]);

export const notAnalyzeImage = (t) => t?.function?.name !== "analyze_image";

/**
 * The tools of a model that sees images, from a list made for any model: `tools` without analyze_image, and
 * `loadedNames` (the tools in its context from the start; the others are found with tool search or load_tools)
 * without it too. Where analyze_image was loaded, view_image is loaded in its place when the list has it: it is how
 * such a model looks at an image it only has a link to. Neither argument is changed.
 * @returns {{ tools: object[], loadedNames: Set<string> }}
 */
export function seeingModelTools(tools, loadedNames) {
    const list = (Array.isArray(tools) ? tools : []).filter(notAnalyzeImage);
    const names = new Set(loadedNames || []);
    if (names.delete("analyze_image") && list.some((t) => t?.function?.name === "view_image")) names.add("view_image");
    return { tools: list, loadedNames: names };
}

/** The tool names load_tools tells a model it can now use: never analyze_image for a model that sees images */
export const namesForModel = (toolNames, sees) => (sees ? (toolNames || []).filter((name) => name !== "analyze_image") : toolNames || []);
