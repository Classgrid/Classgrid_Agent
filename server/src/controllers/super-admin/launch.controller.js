// Super Admin > Launch (owner, 2026-11-30, for the January launch): everything for the launch on one page.
//   GET  /api/super-admin/launch            the settings, the window now, the waitlist, the Free plan's messages a day,
//                                           and the month's Claude spend
//   PUT  /api/super-admin/launch            { signups_paused?, window_start?, window_end?, window_max?, claude_credit_usd?,
//                                             free_messages_per_day? }
//   POST /api/super-admin/launch/let-in     { n }: lets the next n people on the waitlist in, or { ids }: the people
//                                           picked in the Waiting list (each is emailed)
import LaunchSettings from "../../models/LaunchSettings.js";
import PlanConfig from "../../models/PlanConfig.js";
import AdminAuditLog from "../../models/AdminAuditLog.js";
import { forgetPlans } from "../../services/plan-limits.service.js";
import { forgetLaunchSettings, launchChanged, launchOverview, letInPeople, letNextIn, declinePeople } from "../../services/signup-gate.service.js";

async function overview() {
    const [data, free, planCost] = await Promise.all([
        launchOverview(),
        PlanConfig.findOne({ key: "free" }).select("messages_per_day name").lean(),
        worstCaseByPlan().catch(() => null),
    ]);
    return { ...data, freePlan: { messagesPerDay: Number.isFinite(Number(free?.messages_per_day)) ? Number(free.messages_per_day) : -1 }, planCost };
}

/**
 * The most one person on each plan can cost a month, if they use every token their plan gives (owner, 2026-11-30:
 * "show for each plan the worst case per user per month, and the total against the $500"). A plan's limits are
 * counted in pool tokens priced like DeepSeek V4 Pro's input (services/ai-token-pricing.js: every model is weighed
 * against it), so a pool of N tokens costs at most N x that price, whichever model spends it:
 *   - the session/week pool: the normal models; past Cloudflare's free Neurons these answers are Claude Haiku's
 *   - the weekly Claude credits: Sonnet, Opus, Fable
 * Per month = per week x 30/7. Bought credits are not counted (they are paid for). -1 = no limit (no worst case).
 */
async function worstCaseByPlan() {
    const [{ pricesFor }, { default: User }] = await Promise.all([import("../../services/ai-token-pricing.js"), import("../../models/User.js")]);
    const perToken = (Number(pricesFor("@cf/deepseek-ai/deepseek-v4-pro-0813")?.input) || 1.32) / 1e6;
    const month = 30 / 7;
    const [plans, counts] = await Promise.all([
        PlanConfig.find({}).sort({ sort: 1 }).select("key name tokens_per_week claude_credits_per_week messages_per_day").lean(),
        User.aggregate([{ $group: { _id: { $cond: [{ $in: ["$plan.status", ["active", "past_due"]] }, { $ifNull: ["$plan.id", "free"] }, "free"] }, n: { $sum: 1 } } }]),
    ]);
    const usersOf = Object.fromEntries(counts.map((c) => [c._id || "free", c.n]));
    const usd = (n) => Math.round(n * 100) / 100;
    const rows = plans.map((p) => {
        const week = Number(p.tokens_per_week), claude = Number(p.claude_credits_per_week);
        const poolMonth = week < 0 ? null : usd(week * perToken * month);
        const claudeMonth = claude < 0 ? null : usd(Math.max(0, claude) * perToken * month);
        const perUser = poolMonth === null || claudeMonth === null ? null : usd(poolMonth + claudeMonth);
        const users = usersOf[p.key] || 0;
        return { key: p.key, name: p.name, users, poolMonth, claudeMonth, perUser, total: perUser === null ? null : usd(perUser * users) };
    });
    return { rows, total: usd(rows.reduce((n, r) => n + (r.total || 0), 0)), anyUnlimited: rows.some((r) => r.perUser === null && r.users > 0) };
}

const audit = (req, action, metadata) => AdminAuditLog.create({
    actorId: req.user?._id,
    actorName: req.user?.name || req.user?.email || "Super admin",
    actorRole: "super_admin",
    action,
    targetType: "platform",
    targetName: "launch",
    metadata,
    ip: req.ip || "",
    userAgent: req.headers?.["user-agent"] || "",
}).catch((e) => console.error("[launch] audit log failed:", e.message));

export const getLaunch = async (req, res) => {
    try {
        res.json({ success: true, ...(await overview()) });
    } catch (error) {
        console.error("[getLaunch]", error);
        res.status(500).json({ success: false, message: "Server error reading the launch settings." });
    }
};

const dateOrNull = (v) => {
    if (v === null || v === "") return { ok: true, value: null };
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? { ok: false } : { ok: true, value: d };
};

export const updateLaunch = async (req, res) => {
    try {
        const b = req.body || {};
        const set = {};
        if (b.signups_paused !== undefined) set.signups_paused = b.signups_paused === true;
        if (b.window_start !== undefined) { const d = dateOrNull(b.window_start); if (!d.ok) return res.status(400).json({ success: false, message: "The start time is not a date." }); set.window_start = d.value; }
        if (b.window_end !== undefined) { const d = dateOrNull(b.window_end); if (!d.ok) return res.status(400).json({ success: false, message: "The end time is not a date." }); set.window_end = d.value; }
        if (b.window_max !== undefined) {
            const n = Number(b.window_max);
            if (!Number.isFinite(n) || n < 0) return res.status(400).json({ success: false, message: "The number of new accounts must be 0 or more." });
            set.window_max = Math.floor(n);
        }
        if (b.claude_credit_usd !== undefined) {
            const n = Number(b.claude_credit_usd);
            if (!Number.isFinite(n) || n < 0) return res.status(400).json({ success: false, message: "The Claude credit must be 0 or more." });
            set.claude_credit_usd = n;
        }
        // (the window's start must be before its end)
        const row = await LaunchSettings.findOne({ key: "launch" }).lean();
        const start = "window_start" in set ? set.window_start : row?.window_start;
        const end = "window_end" in set ? set.window_end : row?.window_end;
        if (start && end && new Date(start).getTime() >= new Date(end).getTime()) return res.status(400).json({ success: false, message: "The end time must be after the start time." });
        if (Object.keys(set).length) {
            set.updated_by = req.user?.email || "";
            await LaunchSettings.updateOne({ key: "launch" }, { $set: set }, { upsert: true });
            forgetLaunchSettings();
            audit(req, "launch.settings", set);
        }
        if (b.free_messages_per_day !== undefined) {
            const n = Number(b.free_messages_per_day);
            if (!Number.isFinite(n) || n < -1) return res.status(400).json({ success: false, message: "Messages a day must be a number (-1 = no limit)." });
            await PlanConfig.updateOne({ key: "free" }, { $set: { messages_per_day: Math.floor(n) } });
            forgetPlans();
            audit(req, "launch.free_messages_per_day", { messages_per_day: Math.floor(n) });
        }
        // (every other open Launch page shows the change at once)
        launchChanged();
        res.json({ success: true, ...(await overview()) });
    } catch (error) {
        console.error("[updateLaunch]", error);
        res.status(500).json({ success: false, message: "Server error saving the launch settings." });
    }
};

export const declineFromWaitlist = async (req, res) => {
    try {
        if (!Array.isArray(req.body?.ids) || !req.body.ids.length) {
            return res.status(400).json({ success: false, message: "Pick the people to decline." });
        }
        const done = await declinePeople(req.body.ids);
        audit(req, "launch.decline", { picked: req.body.ids.length, declined: done });
        return res.json({ success: true, declined: done, ...(await overview()) });
    } catch (error) {
        console.error("[declineFromWaitlist]", error);
        res.status(500).json({ success: false, message: "Server error declining people." });
    }
};

export const letInFromWaitlist = async (req, res) => {
    try {
        // { ids }: the people picked in the Waiting list; { n }: the n who have waited longest
        if (Array.isArray(req.body?.ids)) {
            if (!req.body.ids.length) return res.status(400).json({ success: false, message: "Pick the people to let in." });
            const done = await letInPeople(req.body.ids);
            audit(req, "launch.let_in", { picked: req.body.ids.length, let_in: done });
            return res.json({ success: true, letIn: done, ...(await overview()) });
        }
        const n = Number(req.body?.n);
        if (!Number.isFinite(n) || n < 1) return res.status(400).json({ success: false, message: "Say how many people to let in (1 or more)." });
        const done = await letNextIn(n);
        audit(req, "launch.let_in", { asked: n, let_in: done });
        res.json({ success: true, letIn: done, ...(await overview()) });
    } catch (error) {
        console.error("[letInFromWaitlist]", error);
        res.status(500).json({ success: false, message: "Server error letting people in." });
    }
};
