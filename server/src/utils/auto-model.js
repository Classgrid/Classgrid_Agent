// Which model "Auto" answers a message with (owner, 2026-12-05: "easy - DeepSeek - Haiku; difficult goes to Ergo";
// 2026-12-11, the day GPT came to Classgrid: "remove Ergo, add one GPT model for hard").
//
// - An easy message (short, simple, no file) is DeepSeek V4.1 Flash's. When DeepSeek can't answer, the chat loop goes
//   on with its stand-ins and ends at Claude Haiku (services/cap-fallback.service.js).
// - A difficult message is GPT-6.2 Sol's (Amazon Bedrock, services/bedrock.service.js; Ergo 1.0's from 2026-12-05
//   to 2026-12-11). When it can't be used (no Bedrock key, the super admin turned it off, the month's Bedrock limit)
//   or fails, DeepSeek V4.1 Flash answers, as before.
// - A difficult message that carries a picture is GPT-6.2 Sol's too: it sees pictures. While Ergo was the model such
//   a message stayed DeepSeek V4.1 Flash's, because Ergo reads none; a model that can't see (AUTO_HARD_SEES false)
//   would get that rule back.
//
// "Difficult" is the rule Auto has always had for its bigger model: no words (only files), a system or scheduled
// message, a file, more than 160 characters, code or more than three lines, or a word that names a task.

/** Auto's model for a difficult message, and whether it reads pictures */
export const AUTO_HARD_MODEL = "gpt-6.2-sol";
export const AUTO_HARD_SEES = true;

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
 * Auto's model for this message when it is not DeepSeek V4.1 Flash: AUTO_HARD_MODEL for a difficult message, while
 * that model can be used (`usable`). A model that reads no pictures (`sees` false) is not given a message that
 * carries one. null: DeepSeek V4.1 Flash answers.
 */
export function autoHardModelFor(body, { inlineImages = [], usable = true, routing, sees = AUTO_HARD_SEES } = {}) {
    if (!usable) return null;
    if (!isHardMessage(body, routing === undefined ? undefined : { routing })) return null;
    return !sees && carriesPicture(body, inlineImages) ? null : AUTO_HARD_MODEL;
}
