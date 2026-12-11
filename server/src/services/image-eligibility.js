// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
/*
 * Who may make a picture right now, asked the same way by every way in (2026-12-11 review of the MCP generate_image
 * tool): POST /api/ai/generate-image (controllers/ai-chat.controller.js generateImage) and the remote MCP server's
 * generate_image (mcp/mcp-extra-tools.js). The route also has these checks as middleware (enforceFeatureFlags in
 * api/index.js and requireChatOnboarding in routes/ai.routes.js); the MCP server calls the controller in-process, so
 * without this it had neither. Asked before any picture slot, credit or chat is taken.
 */
import { offFeatures, featureOffBody } from "./feature-flag.service.js";
import { needsChatOnboarding } from "../utils/chat-onboarding.js";

export const IMAGE_FEATURE_KEY = "image_generation";

// The same answer as requireChatOnboarding (middleware/auth.middleware.js)
export const CHAT_ONBOARDING_BODY = Object.freeze({
    message: "Please finish signing up by verifying your WhatsApp number.",
    code: "CHAT_ONBOARDING_REQUIRED",
});

/**
 * null when this user may make a picture now, else { status, body } to answer with.
 * opts.editorClient / opts.isImpersonating: as on req (the extension and support's "log in as" skip onboarding,
 * like requireChatOnboarding). opts.off: the switched-off feature keys (tests); read from the flags when not given.
 */
export async function imageGenerationRefusal(user, { editorClient = false, isImpersonating = false, off } = {}) {
    let offKeys = off;
    if (!offKeys) {
        // (a check that fails never turns a feature off, as in enforceFeatureFlags)
        try { offKeys = await offFeatures(); } catch { offKeys = new Set(); }
    }
    if (offKeys.has(IMAGE_FEATURE_KEY)) return { status: 423, body: featureOffBody(IMAGE_FEATURE_KEY) };
    if (!isImpersonating && !editorClient && needsChatOnboarding(user)) return { status: 403, body: { ...CHAT_ONBOARDING_BODY } };
    return null;
}
