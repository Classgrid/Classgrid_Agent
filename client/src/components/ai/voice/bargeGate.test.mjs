// The person's voice against the answer's own voice in the microphone (bargeGate.ts), on made-up sound:
// a voice that rises and falls like speech, coming back into the microphone a little late and at a set share.
// The run below does what the app does (useVoiceMode.ts): when the gate says "maybe the person" the voice is paused,
// and the gate then says whether sound went on with the voice silent (the person) or ended with it (something short:
// a short word, a knock, or the voice itself; the voice plays on and the server hears that moment).
// Checked:
//   - the answer's own voice alone is never taken for the person, with good and with no echo cancelling
//   - the person speaking over it pauses the voice within about 0.3 s and is known 0.6 s in, also in a pause of the
//     answer's voice, also when their word begins softly, also a short "stop"; a sound under a quarter second never
//     touches the voice
//   - with no echo cancelling the person must be clearly louder than the speakers (the stated limit)
//   - the speakers turned up in the middle: a few short pauses, never taken for the person
//   - something short does not change the gate (it may have been the person's word); for a second after it the
//     voice is not paused again, unless the server found the person's words in it
//   - speakers that are heard later than the sound card says: the gate measures it and waits that long
//   - a short knock is not the person; a loud room that pauses the voice once does not pause it again
//   - the first half second of voice in a talk only teaches, and a person still talking then is not shut out after
//   - a pause the server found no words in does not shut the person out
// Run: node --test client/src/components/ai/voice/bargeGate.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { BargeGate } from "./bargeGate.ts";

// (the same numbers every run)
const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

/** `frames` of a voice's loudness, 20 ms each: words of 0.1 to 0.5 s at 1500 to 6000, short gaps between them. */
function voice(frames, seed = 7) {
  const rand = dice(seed);
  const out = [];
  while (out.length < frames) {
    const loud = 1500 + rand() * 4500;
    for (let i = 5 + Math.floor(rand() * 20); i > 0; i--) out.push(loud * (0.6 + rand() * 0.4));
    for (let i = Math.floor(rand() * 6); i > 0; i--) out.push(40);
  }
  return out.slice(0, frames);
}

/**
 * Plays `played` through speakers the microphone hears at `share(t)`, `late` frames late, in a room of `room(t)`, with
 * the person at `person(t)` (t: frames of real time; the voice stands still while it is paused). `tail`: the frames
 * the app waits for the voice's last sound to be gone. Gives the real-time frames at which
 *   paused: the voice was paused,
 *   person: the gate said it was the person (the server is told and sent the microphone),
 *   own:    the gate said it was something short (the voice plays on; the server hears that moment only).
 * `words` off: the server finds no words each time and the voice plays on 1.5 s later; on: the run ends there (the
 * voice is dropped). `shortIsPerson`: the server finds the person's word in each short moment and the run ends there.
 * `tail`: what the sound card says; the gate may have measured more.
 */
function run(gate, played, { share = () => 0.05, room = () => 30, person = () => 0, late = 5, tail = 8, words = true, shortIsPerson = false } = {}) {
  const out = []; // what the speakers gave, by real time
  const paused = [], said = [], own = [];
  let p = 0, w = 0;
  const mic = () => Math.hypot(w >= late ? (out[w - late] ?? 0) * share(w) : 0, room(w), person(w));
  while (p < played.length) {
    out[w] = played[p];
    // (what pcmPlayer.ts farLevel gives: the loudest of the last half second of the voice)
    let far = 0;
    for (let k = Math.max(0, p - 25); k <= p; k++) far = Math.max(far, played[k]);
    const maybe = gate.feed(mic(), far);
    p++; w++;
    if (!maybe) continue;
    paused.push(w);
    gate.paused(gate.tail(tail));
    let answer = null;
    while (answer === null) { out[w] = 0; answer = gate.heard(mic()); w++; }
    if (!answer) {
      own.push(w);
      if (shortIsPerson) { gate.person(); break; }
      continue;
    }
    said.push(w);
    if (words) break;
    for (let i = 0; i < 75; i++) { out[w] = 0; gate.heard(mic()); w++; }
    gate.settle();
  }
  return { paused, person: said, own };
}

test("the answer's own voice alone is never the person: good echo cancelling, poor, and none", () => {
  for (const share of [0.01, 0.05, 0.2, 0.6, 1.2]) {
    for (const seed of [1, 2, 3]) {
      const r = run(new BargeGate(), voice(3000, seed), { share: () => share });
      assert.deepEqual(r.person, [], `a minute of voice coming back at ${share} (seed ${seed})`);
      assert.deepEqual(r.paused, [], `... and it is not even paused (share ${share}, seed ${seed})`);
    }
  }
});

test("the person speaks over the voice: it is paused within about 0.3 s and known to be them within 0.6 s", () => {
  for (const share of [0.01, 0.05, 0.2]) {
    const r = run(new BargeGate(), voice(600), { share: () => share, person: (t) => (t >= 400 && t < 440 ? 5000 : 0) });
    assert.equal(r.person.length, 1, `once (share ${share}: ${JSON.stringify(r)})`);
    assert.ok(r.paused[0] >= 400 && r.paused[0] <= 416, `paused within 0.32 s of their first sound (frame ${r.paused[0]})`);
    assert.ok(r.person[0] <= 432, `known within 0.64 s (frame ${r.person[0]})`);
    assert.deepEqual(r.own, []);
  }
});

test("a sound under a quarter second never touches the voice; a short word pauses it and is handed on; a pause in the answer's voice hides nothing", () => {
  // (a click, a breath, a burst of the voice itself: 0.12 to 0.2 s)
  for (const frames of [6, 8, 10]) {
    const r = run(new BargeGate(), voice(600), { person: (t) => (t >= 300 && t < 300 + frames ? 4000 : 0) });
    assert.deepEqual(r.paused, [], `${frames} frames: ${JSON.stringify(r)}`);
  }
  // ("stop", "no wait": 0.3 to 0.5 s. Long enough to go on after the voice is silent: the person. Shorter: something
  //  short, which the server hears)
  for (const frames of [14, 16, 20, 25]) {
    const r = run(new BargeGate(), voice(600), { person: (t) => (t >= 300 && t < 300 + frames ? 4000 : 0) });
    assert.equal(r.paused.length, 1, `${frames} frames: ${JSON.stringify(r)}`);
    assert.ok(r.paused[0] <= 316, `paused within 0.32 s (frame ${r.paused[0]})`);
    assert.equal(r.person.length + r.own.length, 1);
  }
  // Said again and again, each one short: the first is handed on, and the server finds their word in it
  const again = run(new BargeGate(), voice(900), { person: (t) => (t >= 300 && t % 100 < 15 ? 4000 : 0), shortIsPerson: true });
  assert.equal(again.person.length + again.own.length, 1, JSON.stringify(again));
  // The voice is silent for a second in the middle; the person speaks in that second
  const played = voice(600).map((v, t) => (t >= 300 && t < 350 ? 0 : v));
  // (0.3 s is handed on as something short; 0.5 s is known to be them)
  const inPause = run(new BargeGate(), played, { person: (t) => (t >= 330 && t < 345 ? 2500 : 0) });
  assert.equal(inPause.person.length + inPause.own.length, 1, JSON.stringify(inPause));
  assert.ok(inPause.paused[0] >= 330 && inPause.paused[0] <= 346);
  const longer = run(new BargeGate(), played, { person: (t) => (t >= 330 && t < 355 ? 2500 : 0) });
  assert.equal(longer.person.length, 1, JSON.stringify(longer));
});

test("a word that begins softly is still the person (its rise does not teach the gate that it is the voice)", () => {
  // (the loudness climbs over 0.1 to 0.3 s, as a spoken word's does)
  for (const share of [0.005, 0.02, 0.05]) {
    for (const rise of [5, 10, 15]) {
      for (const top of [2500, 4000]) {
        const person = (t) => (t >= 400 && t < 460 ? top * Math.min(1, (t - 399) / rise) : 0);
        const r = run(new BargeGate(), voice(600), { share: () => share, person });
        assert.equal(r.person.length, 1, `share ${share}, rising over ${rise} frames to ${top}: ${JSON.stringify(r)}`);
        assert.ok(r.paused[0] <= 400 + rise + 10, `paused soon after it is loud (frame ${r.paused[0]})`);
      }
    }
  }
});

test("no echo cancelling at all: the person must be clearly louder than the speakers, and then is heard", () => {
  // The voice comes back at 0.6 (about 900 to 3600 in the microphone)
  const quiet = run(new BargeGate(), voice(600), { share: () => 0.6, person: (t) => (t >= 400 && t < 440 ? 1500 : 0) });
  assert.deepEqual(quiet.person, [], "as loud as the speakers: not told apart (the voice is never cut for it either)");
  const loud = run(new BargeGate(), voice(600), { share: () => 0.6, person: (t) => (t >= 400 && t < 440 ? 16000 : 0) });
  assert.equal(loud.person.length, 1);
});

test("the speakers are turned up in the middle of an answer: a few short pauses, and never taken for the person", () => {
  for (const up of [0.08, 0.16, 0.4]) {
    const r = run(new BargeGate(), voice(3000), { share: (t) => (t < 1000 ? 0.04 : up) });
    assert.deepEqual(r.person, [], `never "the person is speaking" (to ${up})`);
    assert.ok(r.own.length <= 4, `paused ${r.own.length} times (to ${up}: ${r.own})`);
    assert.ok(r.own.every((t) => t >= 1000 && t < 1300), `only as they were turned up (${r.own})`);
  }
});

test("something short changes nothing in the gate; for a second after it the voice is not paused again, unless the server found the person's words", () => {
  const short = (at) => (t) => (t >= at && t < at + 14 ? 5000 : 0);
  // One short sound: the share stands as it stood (it is never lifted for it)
  const once = new BargeGate();
  const a = run(once, voice(400), { person: short(300) });
  assert.equal(a.own.length, 1, JSON.stringify(a));
  const before = once.numbers().share;
  const one = new BargeGate();
  run(one, voice(400), {});
  assert.ok(Math.abs(before - one.numbers().share) < 0.02, `the share is as without it (${before})`);
  // Sound again within the second after it (the echo cancelling finding the voice again): the voice is not paused
  const soon = new BargeGate();
  const both = run(soon, voice(600), { person: (t) => ((t >= 300 && t < 314) || (t >= 330 && t < 350) ? 5000 : 0) });
  assert.equal(both.paused.length, 1, JSON.stringify(both));
  // ... and it did not make the gate deaf: the person, three seconds later, pauses the voice and is known
  const later = run(soon, voice(600, 3), { person: (t) => (t >= 150 && t < 190 ? 3000 : 0) });
  assert.equal(later.person.length, 1, JSON.stringify(later));
  assert.ok(later.paused[0] <= 166, `within 0.32 s (frame ${later.paused[0]})`);
  // A second after it the voice can be paused again
  const again = new BargeGate();
  const two = run(again, voice(600), { person: (t) => ((t >= 300 && t < 314) || (t >= 400 && t < 414) ? 5000 : 0) });
  assert.equal(two.own.length, 2, JSON.stringify(two));
  // The server found the person's word in the short moment: they can speak over the voice at once
  const told = new BargeGate();
  const first = run(told, voice(340), { person: short(300) });
  assert.equal(first.own.length, 1);
  told.person();
  const second = run(told, voice(200, 3), { person: (t) => (t >= 5 && t < 45 ? 5000 : 0) });
  assert.equal(second.person.length, 1, JSON.stringify(second));
  assert.ok(second.paused[0] <= 21, `at once (frame ${second.paused[0]})`);
});

test("speakers heard later than the sound card says: the gate measures it and waits that long for the voice's last sound", () => {
  // (0.3 s late, as speakers on Bluetooth are; the sound card says 0.16 s. The answers have silences in them)
  const gate = new BargeGate();
  const withGaps = (frames, seed) => voice(frames, seed).map((v, t) => (t % 200 >= 150 ? 0 : v));
  run(gate, withGaps(1200, 5), { share: () => 0.3, late: 15, tail: 8 });
  assert.ok(gate.tail(8) >= 15, `waits ${gate.tail(8)} frames`);
  // Turned up now: the voice's sound still arriving after the pause is not taken for the person
  const r = run(gate, withGaps(2000, 6), { share: () => 0.9, late: 15, tail: 8 });
  assert.deepEqual(r.person, [], JSON.stringify(r));
  // Speakers that are heard at once are not waited for longer than the sound card says
  const near = new BargeGate();
  run(near, withGaps(1200, 5), { share: () => 0.3, late: 2, tail: 8 });
  assert.equal(near.tail(8), 8);
});

test("the voice's last sound is still in the air when it is paused: that is not the person", () => {
  // (speakers that are 0.14 s late, and the app waits 0.16 s for their last sound to be gone)
  const r = run(new BargeGate(), voice(3000), { share: (t) => (t < 1000 ? 0.04 : 0.3), late: 7, tail: 8 });
  assert.deepEqual(r.person, []);
});

test("a knock is not the person; a loud room pauses the voice once and not again", () => {
  // (a door: 0.14 s does not even pause the voice; 0.3 s pauses it for a moment and is something short, never the person)
  const knock = run(new BargeGate(), voice(600), { room: (t) => (t >= 300 && t < 307 ? 9000 : 30) });
  assert.deepEqual(knock.paused, []);
  const bang = run(new BargeGate(), voice(600), { room: (t) => (t >= 300 && t < 314 ? 9000 : 30) });
  assert.equal(bang.own.length, 1, JSON.stringify(bang));
  assert.deepEqual(bang.person, []);
  // (a mixer switched on: loud from then on. It is not the voice, so the server is asked; it finds no words)
  const mixer = run(new BargeGate(), voice(3000), { room: (t) => (t >= 500 ? 2500 : 30), words: false });
  assert.equal(mixer.paused.length, 1, `once (${mixer.paused})`);
  // ... and the person, louder than it, is still heard
  const over = run(new BargeGate(), voice(3000), { room: (t) => (t >= 500 ? 2500 : 30), person: (t) => (t >= 2000 && t < 2040 ? 9000 : 0), words: false });
  assert.ok(over.person.some((t) => t >= 2000 && t <= 2025), `the person over the mixer (${JSON.stringify(over)})`);
});

test("the first half second of voice in a talk only teaches; the room's own sound is learned while nothing plays", () => {
  const gate = new BargeGate();
  const early = run(gate, voice(25), { person: () => 6000 });
  assert.deepEqual(early.paused, [], "nothing is the person yet");
  // A noisy room (a fan at 400), learned before the answer: its own sound is not the person
  const fan = new BargeGate();
  for (let i = 0; i < 500; i++) fan.quiet(400 + (i % 7) * 10);
  assert.deepEqual(run(fan, voice(1500), { room: (t) => 400 + (t % 7) * 10 }).paused, []);
  assert.equal(run(fan, voice(600, 9), { room: () => 400, person: (t) => (t >= 300 && t < 330 ? 4000 : 0) }).person.length, 1);
  // The numbers for the log: read once, then `top` starts again
  const n = fan.numbers();
  assert.ok(n.share >= 0 && n.room > 100 && n.top > 1, JSON.stringify(n));
  assert.equal(fan.numbers().top, 0);
});

test("the person was still talking when the first answer began: a few seconds later they can speak over it", () => {
  const r = run(new BargeGate(), voice(600), { person: (t) => (t < 40 ? 3000 : t >= 250 && t < 290 ? 4000 : 0) });
  assert.ok(r.person.some((t) => t >= 250 && t <= 275), JSON.stringify(r));
});

test("a pause the server found no words in does not shut the person out", () => {
  // (0.8 s of speech every 6 s, for a minute; the server answers "no words" every time)
  const r = run(new BargeGate(), voice(3000), { person: (t) => (t % 300 >= 200 && t % 300 < 240 ? 3000 : 0), words: false });
  assert.ok(r.person.length >= 8, `known to be them ${r.person.length} times (${r.person})`);
  assert.deepEqual(r.own, []);
});

test("a fan hid how much of the voice comes back; it stops: a few short pauses at most in the next answer, never the person", () => {
  const gate = new BargeGate();
  for (let i = 0; i < 200; i++) gate.quiet(400);
  // (the voice comes back at 0.09: under the fan's line, so it could not be measured)
  assert.deepEqual(run(gate, voice(1000), { share: () => 0.09, room: () => 400 }).paused, []);
  for (let i = 0; i < 200; i++) gate.quiet(30);
  const after = run(gate, voice(3000, 4), { share: () => 0.09, room: () => 30 });
  assert.deepEqual(after.person, []);
  assert.ok(after.own.length <= 3, `paused ${after.own.length} times (${after.own})`);
});
