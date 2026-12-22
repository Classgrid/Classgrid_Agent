// The monthly limit on Amazon Bedrock (owner, 2026-12-05). An AWS budget only sends an email when its amount is
// reached; the models keep answering and the credit keeps being spent ("will requests start declining once it is
// crossed, like Claude does?": no). So the stop is here: every Bedrock answer's cost, at AWS's own prices
// (services/ai-token-pricing.js, the same table the person's credits are cut from), is added to the month's count,
// and once the count reaches the limit nothing more is sent to Bedrock until the next month (UTC, as an AWS budget
// resets). The chat loop then moves to its next model at once (services/llm-stream.js, a BedrockCapError).
//
//   BEDROCK_MONTHLY_USD_CAP   the limit in dollars; 150 when it is not set; "off" for no limit
//
// The count lives in Redis (bedrock:usd:<month>), is kept in each process's memory, and a copy goes to the database
// at most once a minute (models/BedrockMonth.js): the month is never counted as less than the highest of the three.
// A request on its way when the limit is reached still finishes, so a month can end a few cents over.

import redis from "../config/redis.js";
import BedrockMonth from "../models/BedrockMonth.js";
import { pricesFor } from "./ai-token-pricing.js";

export const DEFAULT_CAP_USD = 150;
export const DURABLE_EVERY_MS = 60 * 1000;
const READ_EVERY_MS = 15 * 1000;

export class BedrockCapError extends Error {
    constructor(message = "The month's Amazon Bedrock limit is reached") {
        super(message);
        this.name = "BedrockCapError";
        this.code = "bedrock_cap";
        this.spendCapped = true;
    }
}
export const isBedrockCapError = (e) => !!e && (e.code === "bedrock_cap" || e.name === "BedrockCapError");

/** The month's limit in dollars; Infinity when it is switched off. */
export function bedrockCapUsd() {
    const raw = String(process.env.BEDROCK_MONTHLY_USD_CAP ?? "").trim().toLowerCase();
    if (raw === "off" || raw === "none" || raw === "no") return Infinity;
    const n = Number(raw);
    return raw !== "" && Number.isFinite(n) && n >= 0 ? n : DEFAULT_CAP_USD;
}

export const utcMonth = (d = new Date()) => d.toISOString().slice(0, 7);
const keyOf = (month) => `bedrock:usd:${month}`;

/** What one answer cost at AWS's prices, in dollars. `usage`: the loop's shape (prompt_tokens includes cached tokens). */
export function bedrockUsd(model, usage) {
    if (!usage) return 0;
    const listed = pricesFor(model);
    const cost = (u, p) => {
        const cacheRead = Number(u.cache_read_input_tokens) || 0;
        const cacheWrite = Number(u.cache_creation_input_tokens) || 0;
        const input = Math.max(0, (Number(u.prompt_tokens) || 0) - cacheRead - cacheWrite);
        const output = Number(u.completion_tokens) || 0;
        // (Claude on Bedrock, claude-on-bedrock.js countShape: the part of a cache write kept for an hour costs twice
        // the input price in AWS's price file, read 2026-12-22; no other model here sends that number)
        const write1h = Math.min(cacheWrite, Number(u.cache_write_1h_input_tokens) || 0);
        return (input * p.input + output * p.output + cacheRead * (p.cacheRead ?? p.input) + (cacheWrite - write1h) * (p.cacheWrite ?? p.input) + write1h * (p.cacheWrite1h ?? 2 * p.input)) / 1e6;
    };
    // A model priced dearer for a request with a long input (GPT above 272,000 tokens, ai-token-pricing.js): an
    // answer's total says which part of it was such requests (usage.long, llm-stream.js roundUsage); one request's
    // own usage, as the count gets it round by round, is long as a whole or not at all.
    if (!listed.long || !(listed.longAbove > 0)) return cost(usage, listed);
    const dear = { ...listed, ...listed.long };
    if (usage.long) {
        const rest = Object.fromEntries(["prompt_tokens", "completion_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"].map((k) => [k, Math.max(0, (Number(usage[k]) || 0) - (Number(usage.long[k]) || 0))]));
        return cost(rest, listed) + cost(usage.long, dear);
    }
    return cost(usage, listed.longByRound && (Number(usage.prompt_tokens) || 0) > listed.longAbove ? dear : listed);
}

// (per month: the highest total this process has seen, the database's copy, and the write that is waiting)
const seen = new Map();
const durable = new Map();
const writes = new Map();
let lastRead = { month: "", at: 0, usd: 0 };
let warnedAt = 0;

const databaseReady = () => BedrockMonth?.db?.readyState === 1;
const withTimeout = (promise, ms) => Promise.race([promise, new Promise((_, no) => { const t = setTimeout(() => no(new Error(`no answer in ${ms} ms`)), ms); t.unref?.(); })]);
const see = (month, usd) => { const n = Number(usd) || 0; if (n > (seen.get(month) || 0)) seen.set(month, n); };

function keepDurable(month) {
    let w = writes.get(month);
    if (!w) { w = { at: 0, timer: null }; writes.set(month, w); }
    const write = async () => {
        w.timer = null;
        w.at = Date.now();
        const usd = seen.get(month) || 0;
        if (!(usd > 0) || !databaseReady()) return;
        try {
            await withTimeout(BedrockMonth.updateOne({ month }, { $max: { usd } }, { upsert: true }), 5000);
            if (usd > (durable.get(month) || 0)) durable.set(month, usd);
        } catch (e) {
            // (two processes making the month's document at the same moment, or the database away: the next count writes again)
            if (e?.code !== 11000) console.warn("[bedrock] could not keep the month's count in the database:", e?.message || e);
        }
    };
    const wait = w.at ? w.at + DURABLE_EVERY_MS - Date.now() : 0;
    if (wait <= 0) write().catch(() => {});
    else if (!w.timer) { w.timer = setTimeout(() => write().catch(() => {}), wait); w.timer.unref?.(); }
}

/** Adds one answer's cost to the month's count. Never throws: the count is never in an answer's way. */
export async function countBedrockUsage(model, usage, month = utcMonth()) {
    return countBedrockUsd(bedrockUsd(model, usage), month);
}

/**
 * Adds a cost that is already in dollars to the month's count (the live voice's hearing, Amazon's Sonic: its speech
 * and text tokens have their own prices, services/sonic-ears.service.js). Never throws.
 */
export async function countBedrockUsd(amount, month = utcMonth()) {
    const usd = Number(amount) || 0;
    if (!(usd > 0)) return 0;
    // (this process's own count goes up even when Redis is away)
    see(month, (seen.get(month) || 0) + usd);
    try {
        const total = Number(await redis.incrbyfloat(keyOf(month), usd.toFixed(8)));
        see(month, total);
        // (a count Redis lost: its total is behind what this process or the database knows; it is put right)
        const known = Math.max(seen.get(month) || 0, durable.get(month) || 0);
        if (total + 1e-9 < known) await redis.set(keyOf(month), known.toFixed(8)).catch(() => {});
    } catch (e) {
        // (said once a minute at most: with Redis away every answer would say it)
        if (Date.now() - warnedAt > 60 * 1000) { warnedAt = Date.now(); console.warn("[bedrock] the month's count could not be written to Redis (kept in memory):", e?.message || e); }
    }
    if (lastRead.month === month) lastRead.usd = Math.max(lastRead.usd, seen.get(month) || 0);
    keepDurable(month);
    return usd;
}

/** What the month has cost so far: the highest of Redis, this process's memory and the database's copy. */
export async function bedrockSpentUsd(month = utcMonth(), { fresh = false } = {}) {
    if (!fresh && lastRead.month === month && Date.now() - lastRead.at < READ_EVERY_MS) return Math.max(lastRead.usd, seen.get(month) || 0);
    let fromRedis = 0;
    try { fromRedis = Number(await redis.get(keyOf(month))) || 0; } catch { fromRedis = 0; }
    if (!durable.has(month) && databaseReady()) {
        try {
            const doc = await withTimeout(BedrockMonth.findOne({ month }).select("usd").lean(), 2000);
            durable.set(month, Number(doc?.usd) || 0);
        } catch { /* Redis's count and this process's memory are used alone */ }
    }
    const usd = Math.max(fromRedis, seen.get(month) || 0, durable.get(month) || 0);
    see(month, usd);
    lastRead = { month, at: Date.now(), usd };
    return usd;
}

/** True once the month's count has reached the limit: nothing more goes to Bedrock this month. */
export async function bedrockCapReached(month = utcMonth()) {
    const cap = bedrockCapUsd();
    if (cap === Infinity) return false;
    return (await bedrockSpentUsd(month)) >= cap;
}

/** For tests: what this process remembers is forgotten. */
export function forgetBedrockCounts() {
    seen.clear();
    durable.clear();
    for (const w of writes.values()) clearTimeout(w.timer);
    writes.clear();
    lastRead = { month: "", at: 0, usd: 0 };
}
