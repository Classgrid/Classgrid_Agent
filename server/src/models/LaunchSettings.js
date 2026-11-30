// The launch controls on Super Admin's Launch page (owner, 2026-11-30, for the January launch): pause new sign-ups,
// let in at most a number of new accounts in a time window, and the Claude credit the month's spend is shown
// against. One row (key "launch"). People who already have an account are never stopped by any of this.
import mongoose from "mongoose";

const launchSettingsSchema = new mongoose.Schema({
    key: { type: String, default: "launch", unique: true },
    // Nobody new can make an account while this is on
    signups_paused: { type: Boolean, default: false },
    // A window: from window_start to window_end at most window_max new accounts (null start/end = no window)
    window_start: { type: Date, default: null },
    window_end: { type: Date, default: null },
    window_max: { type: Number, default: 0 },
    // The month's Claude credit in USD, for the cost card
    claude_credit_usd: { type: Number, default: 500 },
    updated_by: { type: String, default: "" },
}, { timestamps: true });

export default mongoose.models.LaunchSettings || mongoose.model("LaunchSettings", launchSettingsSchema);
