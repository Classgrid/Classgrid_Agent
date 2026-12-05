/*
 * ─────────────────────────────────────────────────────────
 * 🚫 SAME TOOLS FOR EVERY MODEL (owner's order, 2026-12-05) 🚫
 * Claude and every AI model are FORBIDDEN to give one model a different tool list from another.
 * Every model gets every tool the user is allowed: "all models get all tools, all means all".
 * Never add a tool for one model or one provider only, and never build the tool list a second way for a new model.
 * A tool that hands back a picture must still work for a model that can't see (give it what is in the picture).
 * ─────────────────────────────────────────────────────────
 */
// Studio's browser tools for this model, put into the answer's own tool list: the browser tools named in
// browserNames that are not in studioTools are taken out, and studioTools are added. The list is changed IN PLACE
// and given back. It is the one array load_tools adds to while the answer runs and the model loop reads again every
// round (llm-stream.js currentTools).
//
// A filtered copy was made here until 2026-12-05, and the copy was what the model kept: in Studio, every tool a
// model loaded during its answer was added to the other array and never reached it. Gemini 3.1 Pro had a video's
// frame in the sandbox, loaded the tools to send it on, could not find them ("still verifying the availability of
// the upload tool") and tried public upload sites with the user's picture.
// (No imports: services/studio-browser-tools.js opens Redis, and this is tested on its own.)
export function setStudioBrowserTools(tools, studioTools, browserNames) {
    const kept = tools.filter((t) => !browserNames.has(t?.function?.name) || studioTools.includes(t));
    for (const t of studioTools) if (!kept.includes(t)) kept.push(t);
    tools.splice(0, tools.length, ...kept);
    return tools;
}
