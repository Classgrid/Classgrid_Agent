// The plans: Free, Pro, Max, Enterprise (owner, 2026-11-14). Every number here is a super admin setting, nothing is fixed
// in code: the values below are only the first fill of the table, the super admin's AI Usage page edits them at any
// time. -1 means unlimited, 0 means not included. Plans apply only while GlobalAiConfig.plans_enabled is on.
import mongoose from "mongoose";

export const PLAN_KEYS = ["free", "pro", "max", "enterprise"];
export const RESET_UNIT_ENUM = ["second", "minute", "hour", "day", "week", "month"];

const planConfigSchema = new mongoose.Schema(
    {
        key: { type: String, enum: PLAN_KEYS, required: true, unique: true },
        name: { type: String, required: true },
        tagline: { type: String, default: "" },
        sort: { type: Number, default: 0 },
        is_public: { type: Boolean, default: true }, // shown on the pricing page
        coming_soon: { type: Boolean, default: false },

        // Prices (rupees, GST included; 0 = free; -1 = contact us)
        price_inr_monthly: { type: Number, default: 0 },
        price_inr_yearly: { type: Number, default: 0 },
        student_price_inr_monthly: { type: Number, default: 0 },
        student_price_inr_yearly: { type: Number, default: 0 },

        // AI credits: a short window plus a weekly ceiling
        tokens_per_window: { type: Number, default: 0 },
        window_reset_value: { type: Number, default: 5 },
        window_reset_unit: { type: String, enum: RESET_UNIT_ENUM, default: "hour" },
        tokens_per_week: { type: Number, default: 0 },
        // New chats a user may start (every model): a chat itself has no message limit (owner, 2026-11-14)
        chats_per_window: { type: Number, default: 0 },
        // Messages a person may send a day (counted from midnight, India time); -1 = no limit (owner, 2026-11-30:
        // for the launch, set on Super Admin > Launch for the Free plan)
        messages_per_day: { type: Number, default: -1 },
        chats_per_week: { type: Number, default: 0 },
        // Claude: a weekly credit pool, with Fable allowed up to a share of it
        claude_credits_per_week: { type: Number, default: 0 },
        fable_share_percent: { type: Number, default: 0 },

        // Models and thinking
        models_allowed: { type: [String], default: [] },
        default_model: { type: String, default: "auto" },
        thinking_modes: { type: [String], default: ["fast", "normal"] },
        context_tokens: { type: Number, default: 32000 },
        helpers_per_chat: { type: Number, default: 1 },

        // Images
        images_per_period: { type: Number, default: 0 },
        images_reset_value: { type: Number, default: 1 },
        images_reset_unit: { type: String, enum: RESET_UNIT_ENUM, default: "week" },
        // Voice
        voice_replies_per_day: { type: Number, default: 0 },
        voice_input_minutes_per_day: { type: Number, default: 0 },
        // WhatsApp calls
        call_minutes_per_period: { type: Number, default: 0 },
        call_reset_value: { type: Number, default: 1 },
        call_reset_unit: { type: String, enum: RESET_UNIT_ENUM, default: "month" },
        calls_per_day: { type: Number, default: 0 },
        call_max_minutes: { type: Number, default: 5 },
        // Calls in the last 7 and 30 days, and the tasks from calls (owner, 2026-11-17; services/call-limits.service.js):
        // a call is taken only when every set call limit has room; how many tasks one call may start, how many tasks
        // from calls may run at once for one person, and the minutes of work one such task may use. -1 (the default,
        // also for a row saved before these fields) = no limit, 0 = not included.
        calls_per_week: { type: Number, default: -1 },
        calls_per_month: { type: Number, default: -1 },
        call_tasks_per_call: { type: Number, default: -1 },
        call_tasks_at_once: { type: Number, default: -1 },
        call_task_max_minutes: { type: Number, default: -1 },
        // WhatsApp scheduled messages
        whatsapp_per_day: { type: Number, default: 0 },
        whatsapp_per_period: { type: Number, default: 0 },
        whatsapp_reset_value: { type: Number, default: 1 },
        whatsapp_reset_unit: { type: String, enum: RESET_UNIT_ENUM, default: "month" },

        // Projects and coding
        projects_max: { type: Number, default: 0 },
        sandbox_hours_per_month: { type: Number, default: 0 },
        sandbox_sessions: { type: Number, default: 1 },

        // Files and devices
        uploads_per_window: { type: Number, default: 0 },
        upload_max_mb: { type: Number, default: 10 },
        // Pictures and files one message may carry (owner, 2026-11-19: "6 for Free, 12 for Pro, 15 for Max; not
        // hard-coded, in the super admin's plans so we can adjust it")
        files_per_message: { type: Number, default: 6 },
        library_storage_mb: { type: Number, default: 600 },
        devices_max: { type: Number, default: 2 },

        priority: { type: Boolean, default: false },
        support_level: { type: String, default: "community" },
        features_text: { type: [String], default: [] }, // the lines shown on the pricing page
    },
    { timestamps: true }
);

// Every model that is not Claude is on Free (owner, 2026-11-15: "all of them on the Free plan, everywhere"); Claude
// stays Pro and Max (Free has no weekly Claude credits). The Gemini models (2026-12-03) follow the same rule.
// (These are the first fill only: the live plans are rows in the database, changed in the super admin dashboard.)
//
// NOTE, the live limits were REDUCED on 2026-12-05 and may be RAISED AGAIN LATER (owner: "take Claude limit to 50
// lakh", "week to 70 lakh", "reduce Pro too, and keep a note of it, we increase in future"). Credits are cut at the
// models' real prices with no margin (services/ai-token-pricing.js), so a person who used a whole week cost far more
// than the plan's price: Max about $160 a month against Rs 2,399, Pro about $91 against Rs 599. Live rows, credits:
//                 week (tokens_per_week)        Claude a week (claude_credits_per_week)
//   Max     2,80,00,000  ->    70,00,000        2,50,00,000  ->  50,00,000
//   Pro     1,60,00,000  ->    40,00,000          50,00,000  ->  10,00,000
//   Free      30,00,000  (not changed)             5,00,000  (not changed)
// Pro's two numbers were not given by the owner: they keep the share of Max that Pro had before (its week 4/7 of
// Max's, its Claude credits a fifth). The 5-hour session (tokens_per_window) was reduced the same evening, with the
// owner's yes, so that one session is a quarter of the week again, as it was before (left as it was, one session was
// as large as the whole week): Max 70,00,000 -> 17,50,000, Pro 40,00,000 -> 10,00,000, Free 10,00,000 (not changed).
// Pictures made (images_per_period, images_reset_value, images_reset_unit), the same evening (owner: "make it 10 image
// for week right now"): Max 300 a month -> 10 a week, Pro 100 a month -> 10 a week. Free stays 4 a week (it was set
// to 10 with the other two for a few minutes, an increase the owner had not asked for, and put back).
// To raise them again: the super admin's plan page, or these fields of the plan's row. The first-fill numbers below
// are older than both and were not touched.
// (2026-12-05, owner: the models that read no pictures are taken out, but Ergo, and so are the Qwen models: GLM 5.3,
// GLM 5.3 Flash, GLM 4.7 Flash, GPT-OSS 120B and 20B, Qwen 3.8 27B and Qwen3 VL 235B are no longer in this fill.
// Gemma 4 26B, Llama 4 Scout and Mistral Small 3.1 were taken out the same evening and are no longer in it. DeepSeek
// V4.1 Flash is one model to pick: the same model on Google Cloud is not listed, a plan that has DeepSeek V4.1 Flash
// has it, model-access.service.js.)
const FREE_MODELS = ["auto", "@cf/deepseek-ai/deepseek-v4.1-flash-1017", "claude-haiku-5-5",
    "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite",
    // (Amazon Bedrock, 2026-12-05: the lower-cost three)
    "kimi-k2.5", "nova-2-lite", "ergo-1.0",
    // (Grok and GPT on Amazon Bedrock, owner 2026-12-11: every one but the two Astra models, "not on Free for now")
    "grok-4.7", "grok-4.6", "gpt-6.2-sol", "gpt-6.1-sol", "gpt-6.1-terra", "gpt-6-sol", "gpt-6-luna",
    "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna", "gpt-5.5", "gpt-5.4"];
// (Gemini 3.1 Pro: Pro and Max only, owner 2026-12-03: one of its messages could use a Free user's whole 5-hour limit)
// (Kimi K3: Pro and Max in this first fill, for the same reason: it costs more than Claude Sonnet)
const PRO_MODELS = [...FREE_MODELS, "gemini-3.1-pro-preview", "kimi-k3", "gpt-6.3-astra", "gpt-6.2-astra", "gpt-6-astra", "claude-sonnet-5-6", "claude-opus-5-6", "claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-1", "claude-fable-5-2"];

// The first fill of the table (the proposal of 2026-11-14); the super admin changes any of it at any time
export const DEFAULT_PLANS = [
    {
        key: "free", name: "Free", tagline: "Classgrid AI for everyone", sort: 0,
        price_inr_monthly: 0, price_inr_yearly: 0, student_price_inr_monthly: 0, student_price_inr_yearly: 0,
        tokens_per_window: 100000, window_reset_value: 5, window_reset_unit: "hour", tokens_per_week: 400000,
        chats_per_window: 40, chats_per_week: 150,
        claude_credits_per_week: 0, fable_share_percent: 0,
        models_allowed: FREE_MODELS, default_model: "auto", thinking_modes: ["fast", "normal"], context_tokens: 32000, helpers_per_chat: 1,
        images_per_period: 4, images_reset_value: 1, images_reset_unit: "week",
        voice_replies_per_day: 20, voice_input_minutes_per_day: 15,
        call_minutes_per_period: 30, call_reset_value: 1, call_reset_unit: "month", calls_per_day: 3, call_max_minutes: 5,
        calls_per_week: 10, calls_per_month: 30, call_tasks_per_call: 3, call_tasks_at_once: 2, call_task_max_minutes: 10,
        whatsapp_per_day: 10, whatsapp_per_period: 100, whatsapp_reset_value: 1, whatsapp_reset_unit: "month",
        projects_max: 3, sandbox_hours_per_month: 3, sandbox_sessions: 1,
        uploads_per_window: 30, upload_max_mb: 30, files_per_message: 6, library_storage_mb: 600, devices_max: 5,
        priority: false, support_level: "community",
        features_text: ["40 new chats every 5 hours, no limit inside a chat", "Claude models: no", "4 images and photo edits a week", "30 free WhatsApp call minutes a month, 3 calls a day, 3 small tasks a call", "3 cloud projects", "Grids, Schedule, Library, Calls, desktop and Android apps"],
    },
    {
        key: "pro", name: "Pro", tagline: "Claude, pictures, calls and projects for one person", sort: 1,
        price_inr_monthly: 499, price_inr_yearly: 3999, student_price_inr_monthly: 299, student_price_inr_yearly: 2499,
        tokens_per_window: 400000, window_reset_value: 5, window_reset_unit: "hour", tokens_per_week: 1500000,
        chats_per_window: 2000, chats_per_week: -1,
        claude_credits_per_week: 5000000, fable_share_percent: 20,
        models_allowed: PRO_MODELS, default_model: "auto", thinking_modes: ["fast", "normal", "deep"], context_tokens: 128000, helpers_per_chat: 3,
        images_per_period: 100, images_reset_value: 1, images_reset_unit: "month",
        voice_replies_per_day: 150, voice_input_minutes_per_day: 120,
        call_minutes_per_period: 150, call_reset_value: 1, call_reset_unit: "month", calls_per_day: 10, call_max_minutes: 10,
        calls_per_week: 100, calls_per_month: 300, call_tasks_per_call: 10, call_tasks_at_once: 5, call_task_max_minutes: 60,
        whatsapp_per_day: 100, whatsapp_per_period: 600, whatsapp_reset_value: 1, whatsapp_reset_unit: "month",
        projects_max: 25, sandbox_hours_per_month: 30, sandbox_sessions: 1,
        uploads_per_window: 150, upload_max_mb: 150, files_per_message: 12, library_storage_mb: 5120, devices_max: 15,
        priority: false, support_level: "email",
        features_text: ["2,000 new chats every 5 hours, no limit inside a chat", "Claude Sonnet, Opus and Haiku, and a share of Fable", "100 images and photo edits a month", "150 free WhatsApp call minutes a month, 10 calls a day, 10 tasks a call", "25 cloud projects", "Deep thinking"],
    },
    {
        key: "max", name: "Max", tagline: "Five times Pro, with Claude Fable", sort: 2,
        price_inr_monthly: 1999, price_inr_yearly: 14999, student_price_inr_monthly: 1499, student_price_inr_yearly: 10999,
        tokens_per_window: 1000000, window_reset_value: 5, window_reset_unit: "hour", tokens_per_week: 4000000,
        chats_per_window: -1, chats_per_week: -1,
        claude_credits_per_week: 25000000, fable_share_percent: 50,
        models_allowed: PRO_MODELS, default_model: "auto", thinking_modes: ["fast", "normal", "deep"], context_tokens: 400000, helpers_per_chat: 5,
        images_per_period: 300, images_reset_value: 1, images_reset_unit: "month",
        voice_replies_per_day: 500, voice_input_minutes_per_day: 300,
        call_minutes_per_period: 400, call_reset_value: 1, call_reset_unit: "month", calls_per_day: 30, call_max_minutes: 15,
        calls_per_week: 300, calls_per_month: 1000, call_tasks_per_call: 25, call_tasks_at_once: 10, call_task_max_minutes: 180,
        whatsapp_per_day: 300, whatsapp_per_period: 2000, whatsapp_reset_value: 1, whatsapp_reset_unit: "month",
        projects_max: -1, sandbox_hours_per_month: 100, sandbox_sessions: 2,
        uploads_per_window: 500, upload_max_mb: 150, files_per_message: 15, library_storage_mb: 20480, devices_max: 20,
        priority: true, support_level: "priority email",
        features_text: ["Unlimited chats, no limit inside a chat", "Claude models: 5x the usage of Pro", "Claude Fable up to half of your Claude credits", "300 images and photo edits a month", "400 free WhatsApp call minutes a month, 15-minute calls, 25 tasks a call", "Unlimited cloud projects", "Priority at peak"],
    },
    {
        key: "enterprise", name: "Enterprise", tagline: "Classgrid AI for your whole company", sort: 3, coming_soon: true,
        price_inr_monthly: -1, price_inr_yearly: -1, student_price_inr_monthly: -1, student_price_inr_yearly: -1,
        tokens_per_window: 1000000, window_reset_value: 5, window_reset_unit: "hour", tokens_per_week: 3000000,
        chats_per_window: 1000, chats_per_week: 6000,
        claude_credits_per_week: 2000000, fable_share_percent: 100,
        models_allowed: PRO_MODELS, default_model: "auto", thinking_modes: ["fast", "normal", "deep"], context_tokens: 200000, helpers_per_chat: 5,
        images_per_period: 60, images_reset_value: 1, images_reset_unit: "month",
        voice_replies_per_day: 150, voice_input_minutes_per_day: 120,
        call_minutes_per_period: 100, call_reset_value: 1, call_reset_unit: "month", calls_per_day: 50, call_max_minutes: 15,
        calls_per_week: 300, calls_per_month: 1000, call_tasks_per_call: 25, call_tasks_at_once: 10, call_task_max_minutes: 180,
        whatsapp_per_day: 100, whatsapp_per_period: 5000, whatsapp_reset_value: 1, whatsapp_reset_unit: "month",
        projects_max: -1, sandbox_hours_per_month: 25, sandbox_sessions: 1,
        uploads_per_window: 150, upload_max_mb: 200, files_per_message: 15, library_storage_mb: 5120, devices_max: 10,
        priority: true, support_level: "named contact",
        features_text: ["Classgrid AI for everyone on your team", "Priced per seat, billed yearly, from 50 seats", "One shared AI credit pool", "Admin controls, roles, SSO and your branding", "A named contact and a 45-day free pilot"],
    },
];

const PlanConfig = mongoose.models.PlanConfig || mongoose.model("PlanConfig", planConfigSchema);

// Card lines that are no longer shown, and what stands in their place (owner, 2026-12-04, after the plans audit: "just
// remove it" from the app and the website). The Pro and Max cards said "128K context window" and "400K context
// window". Every plan gives the AI the whole chat (the latest messages word for word, the older ones as a summary), and
// those numbers are only the most text the latest messages may hold, a size no chat reaches on Pro or Max: the cards
// promised more memory than a plan gives. The first fill above no longer has them. The live rows were filled before
// that, so the same two lines are changed there too, once, when the server starts (retireCardLines, called by
// api/index.js after the database is connected). Only a line that still reads exactly as it was filled is changed:
// one the super admin has rewritten since is theirs and is left alone.
export const RETIRED_CARD_LINES = [
    { key: "pro", was: "128K context window, deep thinking", now: "Deep thinking" },
    { key: "max", was: "400K context window, priority at peak", now: "Priority at peak" },
];

/**
 * Changes the retired card lines in the live plan rows. Safe to run any number of times: a row that no longer has the
 * old line is not matched. Resolves how many lines were changed. The model is passed in by the test.
 */
export async function retireCardLines(Model = PlanConfig) {
    let changed = 0;
    for (const line of RETIRED_CARD_LINES) {
        // (features_text is a list: the line that matches is the one that is set, the others stay as they are)
        const done = await Model.updateOne({ key: line.key, features_text: line.was }, { $set: { "features_text.$": line.now } });
        changed += done?.modifiedCount || 0;
    }
    return changed;
}

/** Makes sure every plan has its row (a missing one gets the first fill above; existing rows are never changed) */
export async function ensurePlanRows() {
    for (const plan of DEFAULT_PLANS) {
        await PlanConfig.updateOne({ key: plan.key }, { $setOnInsert: plan }, { upsert: true });
    }
}

export default PlanConfig;
