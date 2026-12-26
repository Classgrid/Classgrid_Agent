// A voice talk whose live line is away waits for it and never goes turn by turn (lineKeeper.ts), on a made-up clock
// and a made-up server. Checked:
//   - a line that is gone is asked for at once, then every second, then every few seconds, for hours if need be
//   - whatever passing reason the server or the connection gives, it is asked again; only the server's own final no
//     stops it, once
//   - never two askings at a time, also when the asking is slow and when it is started over meanwhile
//   - the line that comes is used once; one that comes after the talk ended is given back
//   - a line taken over by a newer talk of the person's is asked for politely and slowly
//   - what was said while the line was away is kept (the last 30 s of it: each sound with the half second before it
//     and a pause of up to a second and a half; the silence of a long wait is left out) and comes out in order, in
//     pieces small enough to send; a quiet wait sends nothing; sound that was on its way to a line that dropped
//     goes back in front
//   - kept sound goes to the new line ahead of the microphone, in order, never faster than the server takes it
//     (a piece of at most a second every 400 ms), and the microphone goes direct again once the line has caught up
// Run: node --test client/src/components/ai/voice/lineKeeper.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { lineKeeper, AwayKeep, pacedOut, FINAL_NO, FINAL_END, BACK_FIRST_MS, BACK_QUICK_MS, BACK_QUICK_FOR_MS, BACK_EVERY_MS, BACK_SLOW_MS, AWAY_KEEP_SAMPLES, AWAY_PIECE_SAMPLES, PACE_MS } from "./lineKeeper.ts";

const clock = (t) => { t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 }); };
// (lets the promises of an asking run their course)
const settle = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
const pass = async (t, ms, stepMs = 100) => { for (let at = 0; at < ms; at += stepMs) { t.mock.timers.tick(Math.min(stepMs, ms - at)); await settle(); } };

/** A talk that waits for its line, and a server that answers what `answer()` gives at that moment. */
const talk = (answer) => {
  const seen = { asked: [], got: [], dropped: [], final: [], atOnce: 0, most: 0 };
  let waiting = true;
  const keeper = lineKeeper({
    open: async (back) => {
      seen.asked.push({ at: Date.now(), back });
      seen.atOnce += 1;
      seen.most = Math.max(seen.most, seen.atOnce);
      try { return await answer(seen.asked.length); } finally { seen.atOnce -= 1; }
    },
    waiting: () => waiting,
    got: (line) => { seen.got.push(line); waiting = false; },
    drop: (line) => { seen.dropped.push(line); },
    final: (reason) => { seen.final.push(reason); waiting = false; },
  });
  return { keeper, seen, end: () => { waiting = false; }, lose: () => { waiting = true; } };
};
const no = (reason) => ({ line: null, no: reason });
const later = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms));

test("a line that is gone is asked for at once, and the line that comes is used once", async (t) => {
  clock(t);
  const a = talk(async () => ({ line: "L1", no: "" }));
  a.keeper.ask();
  await pass(t, BACK_FIRST_MS - 100);
  assert.equal(a.seen.asked.length, 0);
  await pass(t, 100);
  assert.equal(a.seen.asked.length, 1, "asked 0.3 s after the line was lost");
  assert.deepEqual(a.seen.got, ["L1"]);
  await pass(t, 60_000);
  assert.equal(a.seen.asked.length, 1, "nothing more is asked once the talk has its line");
});

test("the server is away for two minutes (a restart, the internet): asked every second, then every few seconds, and the talk has its line the moment it is back", async (t) => {
  clock(t);
  let up = false;
  const a = talk(async () => (up ? { line: "L", no: "" } : no("unreachable")));
  a.keeper.ask();
  await pass(t, BACK_FIRST_MS + 10 * BACK_QUICK_MS);
  assert.equal(a.seen.asked.length, 11, "at once, then every second");
  await pass(t, BACK_QUICK_FOR_MS);
  const afterQuick = a.seen.asked.length;
  await pass(t, 10 * BACK_EVERY_MS);
  assert.equal(a.seen.asked.length - afterQuick, 10, "after the first minute: every three seconds");
  assert.equal(a.seen.final.length, 0, "never given up");
  up = true;
  await pass(t, BACK_EVERY_MS);
  assert.deepEqual(a.seen.got, ["L"], "the line is had within three seconds of the server being back");
  assert.equal(a.seen.most, 1);
});

test("five hours with no server: still asked, never final, and the line comes when the server does", async (t) => {
  clock(t);
  let up = false;
  const a = talk(async () => (up ? { line: "L", no: "" } : no("unreachable")));
  a.keeper.ask();
  await pass(t, 5 * 3600_000, 1000);
  assert.ok(a.seen.asked.length > 5900, `asked for five hours (${a.seen.asked.length} times)`);
  assert.equal(a.seen.final.length, 0);
  assert.equal(a.seen.got.length, 0);
  up = true;
  await pass(t, BACK_EVERY_MS, 1000);
  assert.deepEqual(a.seen.got, ["L"]);
});

test("every passing reason is asked again; only the server's own no ends it, once", async (t) => {
  for (const reason of ["unreachable", "not_ready", "busy", "", "something new", "live_unavailable", "bad_ticket"]) {
    assert.equal(FINAL_NO.has(reason), false);
    clock(t);
    const a = talk(async (n) => (n < 6 ? no(reason) : { line: "L", no: "" }));
    a.keeper.ask();
    await pass(t, 10_000);
    assert.deepEqual(a.seen.got, ["L"], `"${reason}": asked again until the line came`);
    assert.equal(a.seen.final.length, 0);
    t.mock.timers.reset();
  }
  for (const reason of ["language", "unavailable", "signed_out"]) {
    assert.equal(FINAL_NO.has(reason), true);
    clock(t);
    const a = talk(async () => no(reason));
    a.keeper.ask();
    await pass(t, 60_000);
    assert.deepEqual(a.seen.final, [reason], `"${reason}": told once`);
    assert.equal(a.seen.asked.length, 1, "and not asked again");
    t.mock.timers.reset();
  }
  // (a line that ended because the hearing failed, or was taken over, is not final)
  for (const reason of ["hearing_failed", "replaced", "disconnected", "idle", "ended"]) assert.equal(FINAL_END.has(reason), false);
  for (const reason of ["language", "signed_out", "not_allowed"]) assert.equal(FINAL_END.has(reason), true);
});

test("an asking that throws is asked again", async (t) => {
  clock(t);
  const a = talk(async (n) => { if (n < 4) throw new Error("the socket broke"); return { line: "L", no: "" }; });
  a.keeper.ask();
  await pass(t, 8000);
  assert.deepEqual(a.seen.got, ["L"]);
});

test("a slow asking (the connection is still looking for the server): never two at a time", async (t) => {
  clock(t);
  // each asking takes ten seconds to say no, the fifth gives the line
  const a = talk((n) => later(10_000, n < 5 ? no("unreachable") : { line: "L", no: "" }));
  a.keeper.ask();
  await pass(t, 70_000);
  assert.equal(a.seen.most, 1, "one asking at a time");
  assert.deepEqual(a.seen.got, ["L"]);
  assert.equal(a.seen.asked.length, 5);
});

test("the asking is started over while one is on its way: one line, used once", async (t) => {
  clock(t);
  const a = talk((n) => later(4000, { line: `L${n}`, no: "" }));
  a.keeper.ask();
  await pass(t, 1000); // (the first asking is on its way)
  assert.equal(a.seen.asked.length, 1);
  a.keeper.ask();
  a.keeper.ask({ slow: true, back: true });
  await pass(t, 30_000);
  assert.equal(a.seen.most, 1);
  assert.deepEqual(a.seen.got, ["L1"], "the line of the asking that was on its way is the talk's");
  assert.equal(a.seen.asked.length, 1, "no second line was asked for");
  assert.equal(a.seen.dropped.length, 0);
});

test("the talk ended while a line was on its way: the line is given back, nothing more is asked", async (t) => {
  clock(t);
  const a = talk(() => later(3000, { line: "L", no: "" }));
  a.keeper.ask();
  await pass(t, 1000);
  a.end();
  a.keeper.stop();
  await pass(t, 20_000);
  assert.deepEqual(a.seen.dropped, ["L"]);
  assert.equal(a.seen.got.length, 0);
  assert.equal(a.seen.asked.length, 1);
});

test("stopped: nothing is asked; the line lost again later: asked again from the start", async (t) => {
  clock(t);
  let up = false;
  const a = talk(async (n) => (up ? { line: `L${n}`, no: "" } : no("unreachable")));
  a.keeper.ask();
  await pass(t, 5000);
  const before = a.seen.asked.length;
  a.keeper.stop();
  await pass(t, 30_000);
  assert.equal(a.seen.asked.length, before, "a stopped keeper asks nothing");
  up = true;
  a.keeper.ask();
  await pass(t, BACK_FIRST_MS);
  assert.equal(a.seen.got.length, 1);
  // the line drops a second and a third time: each time it is asked for at once
  for (let i = 0; i < 2; i += 1) {
    a.lose();
    a.keeper.ask();
    await pass(t, BACK_FIRST_MS);
  }
  assert.equal(a.seen.got.length, 3, "had again each time");
});

test("a line a newer talk of the person's took over: asked for politely and slowly, had when one is free", async (t) => {
  clock(t);
  let free = false;
  const a = talk(async () => (free ? { line: "L", no: "" } : no("busy")));
  a.keeper.ask({ slow: true, back: true });
  await pass(t, BACK_SLOW_MS - 100);
  assert.equal(a.seen.asked.length, 0, "not at once: the newer talk has just begun");
  await pass(t, 100 + 3 * BACK_SLOW_MS);
  assert.equal(a.seen.asked.length, 4);
  assert.ok(a.seen.asked.every((x) => x.back === true), "every asking says it is a coming back");
  free = true;
  await pass(t, BACK_SLOW_MS);
  assert.deepEqual(a.seen.got, ["L"]);
});

// ── What was said while the line was away ──
const frame = (value) => new Int16Array(320).fill(value);
const flat = (pieces) => pieces.flatMap((p) => [...p]);

test("a quiet wait sends nothing; the keep is empty afterwards", () => {
  const k = new AwayKeep();
  for (let i = 0; i < 400; i += 1) k.add(frame(3), 40);
  assert.equal(k.size, 0);
  assert.deepEqual(k.take(), []);
  assert.deepEqual(k.take(), []);
});

test("words said while the line was away come out whole, from just before their first sound, in order, in pieces of a second", () => {
  const k = new AwayKeep();
  for (let i = 0; i < 200; i += 1) k.add(frame(1), 30); // four quiet seconds
  for (let i = 0; i < 150; i += 1) k.add(frame(1000 + i), 2500); // three seconds of words
  for (let i = 0; i < 50; i += 1) k.add(frame(2), 30); // a quiet second after them
  const pieces = k.take();
  const all = flat(pieces);
  assert.equal(all.length, (25 + 150 + 50) * 320, "half a second before the first sound, the words, and the pause after them");
  assert.ok(pieces.every((p) => p.length <= AWAY_PIECE_SAMPLES), "each piece is at most a second");
  assert.equal(pieces.length, Math.ceil(all.length / AWAY_PIECE_SAMPLES));
  assert.equal(all[0], 1, "it starts in the quiet just before the words");
  assert.equal(all[25 * 320], 1000, "then the first frame of the words");
  assert.equal(all[(25 + 149) * 320], 1149, "to their last frame, in order");
  assert.equal(all.at(-1), 2);
  assert.equal(k.size, 0);
});

test("the silence of a long wait is left out: two things said a minute apart come out with a short pause between them", () => {
  const k = new AwayKeep();
  for (let i = 0; i < 50; i += 1) k.add(frame(100), 2000); // one second of words
  for (let i = 0; i < 1000; i += 1) k.add(frame(i < 75 ? 5 : i >= 975 ? 7 : 6), 20); // twenty seconds of nothing
  for (let i = 0; i < 50; i += 1) k.add(frame(200), 2000); // one more second of words
  for (let i = 0; i < 400; i += 1) k.add(frame(8), 20); // and eight quiet seconds
  const all = flat(k.take());
  // words, a pause of 1.5 s, the half second before the next words, the words, a pause of 1.5 s
  assert.equal(all.length, (50 + 75 + 25 + 50 + 75) * 320);
  assert.equal(all[0], 100);
  assert.equal(all[50 * 320], 5, "the pause right after the first words");
  assert.equal(all[(50 + 75) * 320], 7, "then the half second just before the next ones, not the silence between");
  assert.equal(all[(50 + 75 + 25) * 320], 200);
  assert.equal(all.at(-1), 8);
});

test("a long speech keeps its last thirty seconds", () => {
  const k = new AwayKeep();
  const frames = AWAY_KEEP_SAMPLES / 320;
  for (let i = 0; i < frames + 900; i += 1) k.add(frame(i % 30000), 2000);
  assert.equal(k.size, AWAY_KEEP_SAMPLES);
  const all = flat(k.take());
  assert.equal(all.length, AWAY_KEEP_SAMPLES);
  assert.equal(all[0], 900, "the oldest sound was let go");
  k.add(frame(1), 2000);
  k.clear();
  assert.deepEqual(k.take(), []);
});

test("sound that was on its way to a line that dropped goes back in front of what is said next", () => {
  const k = new AwayKeep();
  for (let i = 0; i < 10; i += 1) k.add(frame(50), 2000); // said after the second drop
  k.putBack([new Int16Array(16000).fill(11), new Int16Array(4000).fill(12)]);
  const all = flat(k.take());
  assert.equal(all.length, 16000 + 4000 + 10 * 320);
  assert.equal(all[0], 11);
  assert.equal(all[16000], 12);
  assert.equal(all[20000], 50);
  k.putBack([]);
  assert.equal(k.size, 0);
});

// ── Kept sound goes out ahead of the microphone, at the server's pace ──
const second = (value) => new Int16Array(AWAY_PIECE_SAMPLES).fill(value);

test("kept sound goes out a piece of a second every 400 ms, never faster, and the microphone follows it in order", async (t) => {
  clock(t);
  const sent = [];
  let done = 0;
  const out = pacedOut((pcm) => sent.push({ at: Date.now(), pcm }));
  assert.equal(out.active, false);
  out.add(frame(9)); // (nothing is going out: not kept here, the microphone goes direct)
  out.start([second(1), second(2), second(3)], () => { done += 1; });
  assert.equal(out.active, true);
  assert.equal(sent.length, 1, "the first piece goes at once");
  // the microphone goes on meanwhile: a 100 ms piece every 100 ms
  for (let i = 0; i < 40 && out.active; i += 1) { t.mock.timers.tick(100); out.add(new Int16Array(1600).fill(100 + i)); }
  assert.equal(out.active, false, "the line has caught up");
  assert.equal(done, 1, "told once");
  // never more than the server takes: 128,000 bytes in any second (here: bytes sent in each window of a second)
  for (const a of sent) {
    const bytes = sent.filter((b) => b.at >= a.at && b.at < a.at + 1000).reduce((n, b) => n + b.pcm.length * 2, 0);
    assert.ok(bytes <= 128_000 - 32_000, `a second of sending carries ${bytes} bytes, with room for the microphone that follows`);
  }
  assert.ok(sent.every((x) => x.pcm.length <= AWAY_PIECE_SAMPLES));
  for (let i = 1; i < sent.length; i += 1) assert.ok(sent[i].at - sent[i - 1].at >= PACE_MS || sent[i].at === sent.at(-1).at, "a piece every 400 ms");
  // in order: the kept sound, then every piece of the microphone, none lost and none twice
  const all = flat(sent.map((x) => x.pcm));
  assert.equal(all[0], 1);
  assert.equal(all[16000], 2);
  assert.equal(all[32000], 3);
  const mic = all.slice(48000);
  assert.equal(mic.length % 1600, 0);
  for (let i = 0; i < mic.length / 1600; i += 1) assert.equal(mic[i * 1600], 100 + i, `microphone piece ${i} is in its place`);
  const added = sent.length; out.add(frame(1)); t.mock.timers.tick(5000);
  assert.equal(sent.length, added, "afterwards nothing waits here any more");
});

test("the line drops while kept sound is going out: what was not sent is given back, in order, and nothing more goes out", async (t) => {
  clock(t);
  const sent = [];
  let done = 0;
  const out = pacedOut((pcm) => sent.push(pcm));
  out.start([second(1), second(2), second(3), second(4)], () => { done += 1; });
  t.mock.timers.tick(PACE_MS);
  out.add(new Int16Array(1600).fill(50));
  assert.equal(sent.length, 2);
  const rest = out.stop();
  assert.deepEqual(rest.map((p) => p[0]), [3, 4, 50]);
  assert.equal(out.active, false);
  t.mock.timers.tick(10_000);
  assert.equal(sent.length, 2);
  assert.equal(done, 0, "a sending that was stopped tells nothing");
  assert.deepEqual(out.stop(), []);
});

test("nothing was kept: told at once, and the microphone goes direct", (t) => {
  clock(t);
  const sent = [];
  let done = 0;
  const out = pacedOut((pcm) => sent.push(pcm));
  out.start([], () => { done += 1; });
  assert.equal(done, 1);
  assert.equal(out.active, false);
  assert.equal(sent.length, 0);
});
