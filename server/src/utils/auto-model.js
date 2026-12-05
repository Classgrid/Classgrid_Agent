// Which model "Auto" answers a message with (owner, 2026-12-05: "easy - DeepSeek - Haiku; difficult goes to Ergo").
//
// - An easy message (short, simple, no file) is DeepSeek V4.1 Flash's. When DeepSeek can't answer, the chat loop goes
//   on with its stand-ins and ends at Claude Haiku (services/cap-fallback.service.js).
// - A difficult message is Ergo 1.0's (Amazon Bedrock, services/bedrock.service.js). When Ergo can't be used (no
//   Bedrock key, the super admin turned it off) or fails, DeepSeek V4.1 Flash answers, as before that day.
// - A message that carries a picture stays DeepSeek V4.1 Flash's even when it is difficult: Ergo reads no pictures
//   (it is the one model that gets analyze_image), and DeepSeek sees them itself.
//
// "Difficult" is the rule Auto has always had for its bigger model: no words (only files), a system or scheduled
// message, a file, more than 160 characters, code or more than three lines, or a word that names a task.

/** Auto's model for a difficult message */
export const AUTO_HARD_MODEL = "ergo-1.0";

export const HARD_TASK_PATTERN = /\b(code|coding|debug|error|bug|function|script|sql|query|database|analy[sz]e|analysis|compare|explain|why|how (do|does|can|to)|step[- ]by[- ]step|plan|strategy|essay|report|pdf|document|file|diagram|flowchart|mermaid|chart|graph|calculate|solve|math|prove|design|architecture|write|draft|create|generate|build|deploy|schedule|email|summari[sz]e|translate|review|research|detail)/i;
// "how do/does/can/to ..." asks for an explanation; "how are you" / "how is my day" is an easy message.

/**
 * Whether a message is a difficult one. AI_FLASH_ROUTING=off makes every message difficult (the setting Auto has had
 * since it had two models).
 */
export function isHardMessage({ question, fileUrls, scheduleContext } = {}, { routing = process.env.AI_FLASH_ROUTING } = {}) {
    if (routing === "off") return true;
    const q = (question || "").trim();
    if (!q || q.startsWith("[SYSTEM") || (fileUrls && fileUrls.length > 0) || scheduleContext) return true;
    if (q.length > 160 || q.includes("```") || q.split("\n").length > 3) return true;
    return HARD_TASK_PATTERN.test(q);
}

const PICTURE_NAME = /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif|tiff?)(?:[?#]|$)/i;
const isPicture = (file) => {
    if (typeof file === "string") return PICTURE_NAME.test(file);
    if (!file || typeof file !== "object") return false;
    if (/^image\//i.test(String(file.mimeType || file.type || ""))) return true;
    return PICTURE_NAME.test(String(file.name || "")) || PICTURE_NAME.test(String(file.url || ""));
};

/**
 * Whether the message carries a picture: one sent inside the request by the desktop app (`inlineImages`, what
 * takeInlineImages took out of the body), or one among its attached files and file links.
 */
export function carriesPicture(body, inlineImages = []) {
    if (Array.isArray(inlineImages) && inlineImages.length > 0) return true;
    const files = [...(Array.isArray(body?.attachments) ? body.attachments : []), ...(Array.isArray(body?.fileUrls) ? body.fileUrls : [])];
    return files.some(isPicture);
}

/**
 * Auto's model for this message when it is not DeepSeek V4.1 Flash: Ergo 1.0 for a difficult message without a
 * picture, while Ergo can be used (`usable`). null: DeepSeek V4.1 Flash answers.
 */
export function autoHardModelFor(body, { inlineImages = [], usable = true, routing } = {}) {
    if (!usable) return null;
    if (!isHardMessage(body, routing === undefined ? undefined : { routing })) return null;
    return carriesPicture(body, inlineImages) ? null : AUTO_HARD_MODEL;
}
