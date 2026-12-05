// A durable copy of the month's spending on Amazon Bedrock (services/bedrock-spend.service.js). The count itself
// lives in Redis, which on this server keeps its data only in snapshots taken every few minutes: a Redis crash can
// bring back an older count, or none, and the monthly limit would then think less was spent than AWS will bill. Each
// server process writes the highest count it has seen here (at most once a minute, never in a request's way), and
// the limit never counts the month as less than this copy. One small document per UTC month.
import mongoose from "mongoose";

const bedrockMonthSchema = new mongoose.Schema({
    month: { type: String, required: true, unique: true }, // "2026-12" (UTC, like an AWS budget's month)
    usd: { type: Number, default: 0 },
}, { timestamps: true });

export default mongoose.models.BedrockMonth || mongoose.model("BedrockMonth", bedrockMonthSchema);
