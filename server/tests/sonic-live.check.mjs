// A live check of the ears against the real Sonic (not part of the test run: it needs an AWS sign-in and costs a
// fraction of a cent). Give it one or more files of 16 kHz 16-bit mono sound; each is played to Sonic as a microphone
// would send it, with a pause between them.
// Run: node tests/sonic-live.check.mjs <sound.pcm> [more.pcm ...]
import fs from "node:fs";
import { openEars, sonicReady, sonicUsd } from "../src/services/sonic-ears.service.js";

const files = process.argv.slice(2);
if (!files.length) { console.error("give at least one .pcm file (16 kHz, 16-bit, mono)"); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!(await sonicReady())) { console.error("FAIL: no AWS sign-in on this computer"); process.exit(1); }

const t0 = Date.now();
const at = () => `${((Date.now() - t0) / 1000).toFixed(2)} s`;
const heard = [];
const used = { speechIn: 0, speechOut: 0, textIn: 0, textOut: 0 };
let failed = null;
const ears = openEars({
    onSpeechStart: () => console.log(`${at()}  began to speak`),
    onSpeechEnd: () => console.log(`${at()}  stopped`),
    onHeard: (words) => { heard.push(words); console.log(`${at()}  heard: ${words}`); },
    onUsage: (t) => { for (const k of Object.keys(used)) used[k] += t[k]; },
    onError: (e) => { failed = e; },
});
for (const file of files) {
    const pcm = fs.readFileSync(file);
    console.log(`${at()}  playing ${file.split(/[\\/]/).pop()} (${(pcm.length / 32000).toFixed(1)} s)`);
    for (let i = 0; i < pcm.length; i += 3200) { ears.audio(pcm.subarray(i, i + 3200)); await sleep(100); }
    console.log(`${at()}  the sound ended`);
    await sleep(2500); // (the microphone is "closed": the ears send silence by themselves)
}
ears.close();
await sleep(1500);
console.log(`used: ${JSON.stringify(used)} = $${sonicUsd(used).toFixed(5)}`);
if (failed) { console.error("FAIL:", failed.message); process.exit(1); }
if (heard.length < files.length) { console.error(`FAIL: ${files.length} sounds, ${heard.length} heard`); process.exit(1); }
console.log("PASS");
process.exit(0);
