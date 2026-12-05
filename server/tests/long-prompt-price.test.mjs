// Claude Haiku 5.5's long-prompt price (found 2026-12-05, checking every provider's prices against its own price
// page at the owner's "is the pricing from your mind or official?"). Anthropic prices a Haiku 5.5 request five times
// dearer when its prompt is over 100,000 tokens (0.50 in / 2.50 out per million, cache read 0.05, cache write 0.625;
// up to 100,000: 0.10 / 0.50 / 0.01 / 0.125). The table had the lower rates only, so such a request was charged a
// fifth of what it costs. Checked here (services/ai-token-pricing.js chargeableTokens):
//   - the dearer rates apply to the requests that were long themselves (usage.long), never to an answer's total
//   - an answer of several short requests whose total is above the mark is charged at the usual rates
//   - a usage that says nothing about long requests is charged at the usual rates (never more than before)
//   - Gemini 3.1 Pro's own long price (decided on the usage given, as before) is unchanged
// Run: node --test tests/long-prompt-price.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { chargeableTokens, pricesFor } from "../src/services/ai-token-pricing.js";

const BASE = pricesFor("@cf/deepseek-ai/deepseek-v4-pro-0813"); // (the model the pools were made around: 1 per token)
// What tokens cost in credits: input kinds by their price against the base model's input price, output against its output price
const credits = ({ fresh = 0, read = 0, write = 0, out = 0 }, p) => Math.max(1, Math.round((fresh * p.input + read * (p.cacheRead ?? p.input) + write * (p.cacheWrite ?? p.input)) / BASE.input + (out * p.output) / BASE.output));
const close = (a, b) => Math.abs(a - b) <= 1;
const USUAL = { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 };
const LONG = { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 };

test("Haiku 5.5: the table has both of Anthropic's prices", () => {
    const p = pricesFor("claude-haiku-5-5");
    assert.deepEqual({ input: p.input, output: p.output, cacheRead: p.cacheRead, cacheWrite: p.cacheWrite }, USUAL);
    assert.equal(p.longAbove, 100000);
    assert.equal(p.longByRound, true);
    assert.deepEqual(p.long, LONG);
});

test("a request over 100,000 tokens is charged at the dearer rates, and only that request", () => {
    // (one long request: 150,000 in, of which 100,000 read from cache, and 2,000 out)
    const long = { prompt_tokens: 150000, completion_tokens: 2000, cache_read_input_tokens: 100000, cache_creation_input_tokens: 0 };
    const one = { ...long, total_tokens: 152000, long };
    const longCost = credits({ fresh: 50000, read: 100000, out: 2000 }, LONG);
    assert.ok(close(chargeableTokens(one, "claude-haiku-5-5"), longCost), `${chargeableTokens(one, "claude-haiku-5-5")} vs ${longCost}`);
    // (the same answer with two short requests before it: those stay at the usual rates)
    const mixed = { prompt_tokens: 150000 + 60000, completion_tokens: 2000 + 1000, cache_read_input_tokens: 100000, cache_creation_input_tokens: 0, long };
    const mixedCost = longCost + credits({ fresh: 60000, out: 1000 }, USUAL);
    assert.ok(Math.abs(chargeableTokens(mixed, "claude-haiku-5-5") - mixedCost) <= 2, `${chargeableTokens(mixed, "claude-haiku-5-5")} vs ${mixedCost}`);
    // (five times what the same request was charged before)
    const before = credits({ fresh: 50000, read: 100000, out: 2000 }, USUAL);
    assert.ok(close(chargeableTokens(one, "claude-haiku-5-5"), before * 5) || Math.abs(chargeableTokens(one, "claude-haiku-5-5") / before - 5) < 0.01);
});

test("several short requests whose total is above the mark are charged at the usual rates", () => {
    // (five requests of 30,000 tokens: 150,000 in all, none of them long)
    const answer = { prompt_tokens: 150000, completion_tokens: 5000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    const usual = credits({ fresh: 150000, out: 5000 }, USUAL);
    assert.ok(close(chargeableTokens(answer, "claude-haiku-5-5"), usual), "nothing is said about long requests: the usual rates");
    assert.ok(close(chargeableTokens({ ...answer, long: { prompt_tokens: 0, completion_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }, "claude-haiku-5-5"), usual));
});

test("the other models are charged as before", () => {
    const u = { prompt_tokens: 300000, completion_tokens: 1000 };
    // (Gemini 3.1 Pro: its long price is decided on the usage given, above 200,000 tokens)
    assert.ok(close(chargeableTokens(u, "gemini-3.1-pro-preview"), credits({ fresh: 300000, out: 1000 }, { input: 4, output: 18 })));
    assert.ok(close(chargeableTokens({ prompt_tokens: 100000, completion_tokens: 1000 }, "gemini-3.1-pro-preview"), credits({ fresh: 100000, out: 1000 }, { input: 2, output: 12 })));
    // (a model with one price)
    assert.ok(close(chargeableTokens(u, "claude-sonnet-5-5"), credits({ fresh: 300000, out: 1000 }, { input: 2, output: 10 })));
    assert.ok(close(chargeableTokens({ prompt_tokens: 1000, completion_tokens: 100, cache_read_input_tokens: 600, cache_creation_input_tokens: 200 }, "claude-opus-5-5"), credits({ fresh: 200, read: 600, write: 200, out: 100 }, { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 })));
    assert.equal(chargeableTokens(null, "claude-haiku-5-5"), 0);
    assert.equal(chargeableTokens({ prompt_tokens: 0, completion_tokens: 0 }, "claude-haiku-5-5"), 0);
});
