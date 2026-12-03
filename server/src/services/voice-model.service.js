// Which models voice mode on the phone may answer with for a user (ai-voice.controller.js): the same plan rules as a
// typed message (ai-chat.controller.js streamAskAi). Kept apart, with no database reads, so it can be tested.
// The WhatsApp call asks the same rules which model answers it (callAnswerModel below; whatsapp-call.service.js), and
// a voice turn's refusal for the plan's messages a day is worded here too (dailyMessageRefusal).
import { isFableModel, planAllowsModel } from "./model-access.service.js";

/**
 * Whether the plan lets this user talk with the picked model now: the same rules as a typed message to that model
 * (ai-chat.controller.js streamAskAi): the plan's models, Claude only with weekly Claude credits (0 = not in the
 * plan), Claude Fable only with a Fable share (or a staff account), and the week's Claude and Fable credits.
 * Pure, for the tests: plan null = plans off or a staff account; counters = weekCounters() (read for a Claude model
 * on a plan with limited Claude credits). Returns null (allowed) or { status, code, message, plan }.
 */
export function voiceModelRefusal({ model, isClaude, modelName, plan, fableUnlocked = false, counters = null, refillText = "" }) {
    const name = modelName || model;
    const locked = (message) => ({ status: 402, code: "model_locked", message, plan: plan?.key });
    if (plan && !planAllowsModel(plan.models_allowed, model)) return locked(`${name} is not in your ${plan.name} plan. Upgrade your plan on classgrid.in/pricing, or pick another model.`);
    if (!isClaude) return null;
    const fable = isFableModel(model);
    if (plan) {
        const pool = Number(plan.claude_credits_per_week);
        if (pool === 0) return locked(`Claude models are not in your ${plan.name} plan. Upgrade your plan on classgrid.in/pricing, or pick another model.`);
        const share = Number(plan.fable_share_percent) || 0;
        if (fable && !(share > 0)) return locked(`${name} is not in your ${plan.name} plan. Upgrade your plan on classgrid.in/pricing, or pick another model.`);
        if (pool > 0 && counters) {
            const when = refillText ? ` They refill on ${refillText} (India time).` : "";
            if (counters.claude_week_used >= pool) return { status: 402, code: "claude_cap_reached", message: `You've used this week's Claude credits of your ${plan.name} plan.${when} Pick another model, or upgrade your plan.`, plan: plan.key };
            if (fable && counters.fable_week_used >= Math.round(pool * share / 100)) return { status: 402, code: "claude_cap_reached", message: `You've used this week's Claude Fable credits of your ${plan.name} plan.${when} Pick another model, or upgrade your plan.`, plan: plan.key };
        }
        return null;
    }
    // Plans off or a staff account: Fable only for the accounts that may always use it
    if (fable && !fableUnlocked) return locked(`${name} is not in your plan. Upgrade your plan on classgrid.in/pricing, or pick another model.`);
    return null;
}

/**
 * The week's Claude credits (or Fable's share) are used up and the person has credits: the credits pay for the Claude
 * model, as in a typed chat (owner, 2026-11-17: "Claude and Fable take from credits when their limit is over").
 * `refusal` is voiceModelRefusal's answer, `credits` what creditsAvailable() gave (null when it could not be read).
 * Only the week's credits being used up is paid this way: a model the plan does not have stays locked.
 */
export const claudeOnCredits = (refusal, credits) => refusal?.code === "claude_cap_reached" && !!credits?.source && credits.total > 0;

/**
 * Which model answers a WhatsApp call (owner, 2026-12-04: a call was answered by Claude whatever the plan's weekly
 * Claude credits said, also on a plan with 0, which means no Claude at all). The same rules as a model picked in
 * voice mode, asked of the call's Claude model (voiceModelRefusal), with one difference: nobody picked the model, so
 * a call is never refused for it. Where voice mode would refuse the Claude model, the stand-in answers the call (the
 * model voice mode answers with on Auto, counted on the person's normal limits like any other model).
 *   - plans off, a staff account, or Claude credits left in the week: the Claude model, on the plan
 *   - the week's Claude credits used up and the person has credits: the Claude model, paid from the credits
 *   - the plan has no Claude (0 credits a week, or the model is not in the plan), or the week's are used up and
 *     there are no credits: the stand-in
 * Pure, for the tests. counters = weekCounters() and credits = creditsAvailable(), each null when not read (a count
 * that cannot be read never takes the Claude model away). Returns { model, claude, why }: why is null (on the plan),
 * "credits", or the code of the refusal the stand-in answers for ("model_locked", "claude_cap_reached").
 */
export function callAnswerModel({ claudeModel, standInModel, plan, counters = null, credits = null }) {
    const refused = voiceModelRefusal({ model: claudeModel, isClaude: true, plan, counters });
    if (!refused) return { model: claudeModel, claude: true, why: null };
    if (claudeOnCredits(refused, credits)) return { model: claudeModel, claude: true, why: "credits" };
    return { model: standInModel, claude: false, why: refused.code };
}

/**
 * The same question in the middle of a call, from what charging a Claude answer the plan's way gave back
 * (ai-credits.service.js chargeClaudeOnPlan): true when a part of the answer was paid by neither the week's Claude
 * credits nor the person's credits (it was left on the session window and the week alone, or not charged at all).
 * The plan has no Claude left for the call then, and its next answers come from the stand-in. A charge that failed
 * says nothing about the plan, so it changes nothing.
 */
export const claudeRanOutOnCall = (charge) => !!charge?.success && ((Number(charge.onPlanOnly) || 0) > 0 || (Number(charge.uncharged) || 0) > 0);

/**
 * A voice turn past the plan's messages a day (PlanConfig.messages_per_day): the refusal the phone gets, in the words
 * and with the code a typed message gets (ai-chat.controller.js streamAskAi). `day` is what takeDailyMessage() gave
 * (daily-messages.service.js: the one count a typed message and a voice turn both add to). Returns null (the turn
 * goes on) or { status, code, message, plan }.
 */
export function dailyMessageRefusal(day, plan) {
    if (!day || day.ok !== false || !plan) return null;
    return { status: 429, code: "messages_cap_reached", message: `You've sent all ${day.limit} messages your ${plan.name} plan allows today. They come back at midnight (India time), or upgrade your plan for more.`, plan: plan.key };
}
