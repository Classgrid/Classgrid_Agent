// People turned away while new sign-ups were paused or the window was full (owner, 2026-11-30): they are told they
// are on the waitlist, and Super Admin's Launch page lets the next ones in (each is emailed that they can sign up).
// A person let in passes the sign-up check even while sign-ups are paused or full.
import mongoose from "mongoose";

const signupWaitlistSchema = new mongoose.Schema({
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    name: { type: String, default: "" },
    // How they tried: "email", "google", "github", "phone"
    via: { type: String, default: "" },
    // "waiting" until let in, then "let_in"; "joined" once they made their account
    status: { type: String, enum: ["waiting", "let_in", "joined"], default: "waiting", index: true },
    tries: { type: Number, default: 1 },
    let_in_at: { type: Date, default: null },
    emailed_at: { type: Date, default: null },
    joined_at: { type: Date, default: null },
}, { timestamps: true });

signupWaitlistSchema.index({ status: 1, createdAt: 1 });

export default mongoose.models.SignupWaitlist || mongoose.model("SignupWaitlist", signupWaitlistSchema);
