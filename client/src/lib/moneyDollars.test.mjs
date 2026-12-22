// A dollar sign of a price is not maths (moneyDollars.ts).
// Run: node --test client/src/lib/moneyDollars.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { escapeMoneyDollars } from "./moneyDollars.ts";

const same = (text) => assert.equal(escapeMoneyDollars(text), text);

test("the prices that were drawn in red", () => {
  assert.equal(
    escapeMoneyDollars("Pro at $100/$200/$500, Business Standard $25 monthly or $20 annual"),
    "Pro at \\$100/\\$200/\\$500, Business Standard \\$25 monthly or \\$20 annual",
  );
  assert.equal(
    escapeMoneyDollars("Teams $30/$100/$200 per seat. Legacy Cursor plans (Hobby, Pro $20, Pro+ $60, Ultra $200)"),
    "Teams \\$30/\\$100/\\$200 per seat. Legacy Cursor plans (Hobby, Pro \\$20, Pro+ \\$60, Ultra \\$200)",
  );
  assert.equal(
    escapeMoneyDollars('Business at "$25 per user per month when billed monthly" with annual implied at $25 - the live figures'),
    'Business at "\\$25 per user per month when billed monthly" with annual implied at \\$25 - the live figures',
  );
});

test("a price after a letter, a quote, a slash, a dash or a table bar", () => {
  assert.equal(escapeMoneyDollars("US$25 and A$40"), "US\\$25 and A\\$40");
  assert.equal(escapeMoneyDollars("“$25” or '$30'"), "“\\$25” or '\\$30'");
  assert.equal(escapeMoneyDollars("$5–$10 and $20—$30"), "\\$5–\\$10 and \\$20—\\$30");
  assert.equal(escapeMoneyDollars("$5-$10 a month"), "\\$5-\\$10 a month");
  assert.equal(escapeMoneyDollars("|$5|$10|"), "|\\$5|\\$10|");
  assert.equal(escapeMoneyDollars("$1.5M+ and $3M+."), "\\$1.5M+ and \\$3M+.");
  assert.equal(escapeMoneyDollars("$8/mo·$80/yr"), "\\$8/mo·\\$80/yr");
  assert.equal(escapeMoneyDollars("$8/mo · $80/yr"), "\\$8/mo · \\$80/yr");
});

test("the prices that were already right stay right", () => {
  assert.equal(escapeMoneyDollars("OpenAI ($850B) and Anthropic ($380B)"), "OpenAI (\\$850B) and Anthropic (\\$380B)");
  assert.equal(escapeMoneyDollars("$5/month and $10/month"), "\\$5/month and \\$10/month");
  assert.equal(escapeMoneyDollars("It costs $1,200.50, not $2 million."), "It costs \\$1,200.50, not \\$2 million.");
  assert.equal(escapeMoneyDollars("**$20** and _$30_"), "**\\$20** and _\\$30_");
});

test("maths stays maths", () => {
  same("$2^n$ and $2x+1$ and $E=mc^2$");
  same("$1/\\sqrt{a}$ and $1/2$");
  same("the answer is $2$, then $10$–$20$");
  same("$x$ and $y_1$, so $x + y_1 = 3$");
  same("$$\n5 + 3 = 8\n$$");
  same("$$5 + 3 = 8$$");
  same("inline $$5 + 3$$ and $a$$b$");
  same("$\\frac{1}{2}$ of $n$-th and $k$th");
});

test("a dollar sign that the maths reader would pair with a price is money too", () => {
  // ("$20x" does not end like a price, but its partner is a price: neither is a formula)
  assert.equal(escapeMoneyDollars("about $20x more than $5 a day"), "about \\$20x more than \\$5 a day");
  assert.equal(escapeMoneyDollars("$20x and $30x"), "\\$20x and $30x");
  assert.equal(escapeMoneyDollars("a $ sign, then \\$5"), "a \\$ sign, then \\$5");
  // (its partner is inside inline code)
  assert.equal(escapeMoneyDollars("set $HOME or run `echo $PATH` now"), "set \\$HOME or run `echo $PATH` now");
});

test("a dollar sign alone, and one in another paragraph, are left", () => {
  same("only one $ here");
  same("a formula is coming: $x^2 +");
  same("first $a\n\nsecond b$");
});

test("code is left as it is", () => {
  same("`$100/$200` and `$5`");
  same("```sh\necho $1 $2\nprice=$100/$200\n```");
  assert.equal(escapeMoneyDollars("`$5` costs $5 and $10"), "`$5` costs \\$5 and \\$10");
  assert.equal(escapeMoneyDollars("```\n$5 $6\n```\nthen $7 and $8"), "```\n$5 $6\n```\nthen \\$7 and \\$8");
});

test("already written as money, empty text, no dollar sign", () => {
  same("\\$5 and \\$10");
  same("");
  same("no money here");
  assert.equal(escapeMoneyDollars(undefined), undefined);
});

test("doing it twice changes nothing more", () => {
  for (const text of [
    "Pro at $100/$200/$500, Business Standard $25",
    'at "$25 per user" then $25',
    "$20x and $30x",
    "$2^n$ costs $5",
  ]) {
    const once = escapeMoneyDollars(text);
    assert.equal(escapeMoneyDollars(once), once);
  }
});

test("a long answer full of prices is quick", () => {
  const long = "Plan A is $100/$200/$500, plan B is US$25 and $20x. ".repeat(4000);
  const started = Date.now();
  const out = escapeMoneyDollars(long);
  assert.ok(Date.now() - started < 1500, `took ${Date.now() - started} ms`);
  assert.ok(!/(^|[^\\])\$\d+[\/,.]/.test(out));
});
