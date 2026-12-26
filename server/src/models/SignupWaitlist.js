// People turned away while new sign-ups were paused or the window was full (owner, 2026-11-30): they are told they
// are on the waitlist, and Super Admin's Launch page lets the next ones in (each is emailed that they can sign up).
// A person let in passes the sign-up check even while sign-ups are paused or full.
import mongoose from "mongoose";

const signupWaitlistSchema = new mongoose.Schema({
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    name: { type: String, default: "" },
    // How they tried: "email", "google", "github", "phone"
    via: { type: String, default: "" },
    // "waiting" until let in, then "let_in"; "joined" once they made their account, "declined" if rejected
    status: { type: String, enum: ["waiting", "let_in", "joined", "declined"], default: "waiting", index: true },
    tries: { type: Number, default: 1 },
    let_in_at: { type: Date, default: null },
    emailed_at: { type: Date, default: null },
    joined_at: { type: Date, default: null },
    // The let-in email's link (owner, 2026-11-30: no second email code, the name already filled in): the link holds
    // a random key, only its SHA-256 is kept here; it works while the person is "let_in" and until it runs out
    invite_hash: { type: String, default: null },
    invite_expires_at: { type: Date, default: null },
}, { timestamps: true });

signupWaitlistSchema.index({ status: 1, createdAt: 1 });
// No two people share a let-in link. Only a real key is compared: a person still waiting has none (null), and a
// plain or sparse unique index counts every null as the same key, so only ONE person could wait and every other
// save was refused (E11000 on invite_hash_1; 15 to 26 Dec 2026 people were told they were on the waitlist and were
// never saved).
signupWaitlistSchema.index({ invite_hash: 1 }, { unique: true, partialFilterExpression: { invite_hash: { $type: "string" } } });

export default mongoose.models.SignupWaitlist || mongoose.model("SignupWaitlist", signupWaitlistSchema);
