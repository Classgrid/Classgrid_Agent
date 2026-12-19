// A live check of the words so far against the real ElevenLabs (not part of the test run: it needs ELEVENLABS_API_KEY
// and uses a few seconds of its speech-to-text). Give it files of 16 kHz 16-bit mono sound; each is played as a
// microphone would send it, with a cut after each and a second cut right after (which must do no harm).
// Run: node --env-file=.env tests/live-words.check.mjs [language] <sound.pcm> [more.pcm ...]
import fs from "node:fs";
import { openLiveWords, liveWordsEnabled } from "../src/services/live-words.service.js";

const args = process.argv.slice(2);
const language = args.length && !/\.pcm$/i.test(args[0]) ? args.shift() : "";
if (!args.length) { console.error("give at least one .pcm file (16 kHz, 16-bit, mono)"); process.exit(2); }
if (!liveWordsEnabled()) { console.error("FAIL: no ElevenLabs key"); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const at = () => `${((Date.now() - t0) / 1000).toFixed(2)} s`;
let closedWith = null, soundAt = 0, got = [];
const words = openLiveWords({ language, onWords: (text) => { got.push(text); console.log(`${at()}  (${((Date.now() - soundAt) / 1000).toFixed(2)} s into the sound)  ${text}`); }, onClosed: (reason) => { closedWith = reason; console.log(`${at()}  closed by itself: ${reason}`); } });
let failed = false;
for (const file of args) {
    const pcm = fs.readFileSync(file);
    got = [];
    soundAt = Date.now();
    console.log(`${at()}  playing ${file.split(/[\\/]/).pop()} (${(pcm.length / 32000).toFixed(1)} s)`);
    for (let i = 0; i < pcm.length; i += 3200) { words.audio(pcm.subarray(i, i + 3200)); await sleep(100); }
    console.log(`${at()}  the sound ended; cut, and cut again`);
    words.cut();
    words.cut();
    if (!got.length) { failed = true; console.log("   FAIL: no words came for this sound"); }
    await sleep(1200);
}
// (the words after a cut never carry the words from before it)
console.log(`${at()}  alive: ${words.alive()}, sound given: ${words.seconds().toFixed(1)} s`);
if (!words.alive() || closedWith) failed = true;
words.close();
console.log(failed ? "FAIL" : "PASS");
process.exit(failed ? 1 : 0);
