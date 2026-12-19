// A live check of one talk's hearing with the real Sonic and the real ElevenLabs live words (not part of the test
// run: it needs an AWS sign-in and ELEVENLABS_API_KEY, and costs a fraction of a cent). The voice turn is a stand-in.
// Give it files of 16 kHz 16-bit mono sound: each is played as a microphone would send it.
// Run: node --env-file=.env tests/voice-live-words.check.mjs [language] <sound.pcm> [more.pcm ...]
import fs from "node:fs";
import { createTalk } from "../src/services/voice-live.service.js";
import { openEars, sonicHears, sonicReady } from "../src/services/sonic-ears.service.js";
import { openLiveWords, liveWordsEnabled } from "../src/services/live-words.service.js";

const args = process.argv.slice(2);
const language = args.length && !/\.pcm$/i.test(args[0]) ? args.shift() : "en-IN";
if (!args.length) { console.error("give at least one .pcm file (16 kHz, 16-bit, mono)"); process.exit(2); }
if (!(await sonicReady())) { console.error("FAIL: no AWS sign-in on this computer"); process.exit(1); }
if (!liveWordsEnabled()) { console.error("FAIL: no ElevenLabs key"); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
let soundAt = 0, firstWordsAt = null, heardAt = null, partials = 0;
const at = () => `${((Date.now() - t0) / 1000).toFixed(2)} s (${soundAt ? ((Date.now() - soundAt) / 1000).toFixed(2) : "-"} s into the sound)`;
const turns = [];
const talk = createTalk({
    userId: "check", choices: { language },
    emit: (e) => {
        if (e.type === "partial") { partials++; if (firstWordsAt === null) firstWordsAt = Date.now() - soundAt; console.log(`${at()}  shown: ${e.text}`); }
        else if (e.type !== "heard") console.log(`${at()}  ${e.type}`);
    },
    deps: {
        openEars, sonicHears, openLiveWords,
        loadUser: async () => ({ _id: "check" }), accessBlock: async () => null, voiceTurnInput: () => ({ settle() {} }),
        answerVoiceTurn: async (turn, line) => { heardAt = Date.now() - soundAt; turns.push(turn.body.text); console.log(`${at()}  SONIC'S WORDS, the turn begins: ${turn.body.text}`); line.open(); line.write({ type: "done" }); },
    },
});
let failed = false;
for (const file of args) {
    const pcm = fs.readFileSync(file);
    await sleep(1500);
    firstWordsAt = null; heardAt = null; partials = 0;
    soundAt = Date.now();
    console.log(`${at()}  playing ${file.split(/[\\/]/).pop()} (${(pcm.length / 32000).toFixed(1)} s)`);
    for (let i = 0; i < pcm.length; i += 3200) { talk.audio(pcm.subarray(i, i + 3200)); await sleep(100); }
    console.log(`${at()}  the sound ended`);
    for (let n = 0; n < 30 && heardAt === null; n++) { talk.audio(Buffer.alloc(3200)); await sleep(100); }
    console.log(`   first words shown after ${firstWordsAt ?? "-"} ms, ${partials} times; Sonic's words after ${heardAt ?? "-"} ms`);
    if (firstWordsAt === null || heardAt === null || firstWordsAt >= heardAt) failed = true;
}
talk.close();
console.log(failed ? "FAIL: the words were not shown before Sonic had them" : "PASS");
process.exit(failed ? 1 : 0);
