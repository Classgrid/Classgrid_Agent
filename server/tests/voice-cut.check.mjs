// A live check with the real model (not part of the test run; a few cents): what the AI of voice mode does on the
// turn after the user spoke over it, with the note of services/voice-cut.service.js and, to compare, without it.
// The chat is built as the history gives a cut voice answer back (ai-chat-history.service.js).
// Run: node --env-file=.env tests/voice-cut.check.mjs [model] [model ...]
import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { toVoiceMessages } from "../src/services/voice-turn.service.js";
import { voiceCutNote, cutRecord } from "../src/services/voice-cut.service.js";

const models = process.argv.slice(2).length ? process.argv.slice(2) : ["claude-haiku-5-5"];
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
// The voice tool as the controller gives it (read from its file, so the check asks with the real description)
const source = fs.readFileSync(new URL("../src/controllers/ai-voice.controller.js", import.meta.url), "utf8");
const description = JSON.parse(source.match(/name: ASK_CLASSGRID_TOOL\.name,\s*description: ("(?:[^"\\]|\\.)*")/)[1]);
const tools = [{ name: "ask_classgrid", description, input_schema: { type: "object", properties: { request: { type: "string" } }, required: ["request"] } }];
const system = [
    "You are Classgrid AI, talking with a Classgrid user in voice mode of the Classgrid phone app.",
    "What you say is read out by a text-to-speech voice, sentence by sentence, while you are still writing. Answer like a person on a call: short, natural spoken sentences (usually one to three), no markdown, no lists, no code, no emojis, no links. Ask at most one question at a time.",
    "Reply in the language the user spoke last; a mix with English is fine.",
    "What you get is what the phone's speech recogniser heard, so a word can be wrong: go by what the user most likely meant, and ask when it is unclear.",
    "Answer from what you know whenever you can: that is the fastest. For anything in the user's account or on the web (their chats, files, schedules, email and other connected apps, a search, a picture) use ask_classgrid. Before you call a tool, say one short sentence first (like \"Let me check that.\"), so the user is not left in silence.",
].join("\n");
const STOPPED = "[SYSTEM NOTE: the user stopped (interrupted) this answer of yours before it finished. Whatever it did before that is done.]";
const memory = (lines) => `[SYSTEM NOTE - YOUR BACKGROUND TOOL MEMORY FOR THIS TURN:\n${lines}\n(You actually ran these tools. Do not hallucinate that you didn't!)\nThis answer didn't finish (see the note below). These steps are done: when the user goes on with this task, continue from them and don't run them again.]`;
// A cut while the Agent was working, and a cut while the result was being said
const working = { aborted: true, text: "Let me check that.", steps: [{ tool: "ask_classgrid", args: { request: "Check the user's Gmail for new emails from today and summarise them" }, result: "Stopped.", error: true }] };
const talking = { aborted: true, text: "Let me check that. You have three new emails today. The first is from Rahul about the invoice, the second", steps: [{ tool: "ask_classgrid", args: { request: "Check the user's Gmail for new emails from today and summarise them" }, result: "Three new emails today: Rahul (invoice for November), Google Play Console (policy update), Zoho (monthly bill ready).", error: false }] };
const chat = (turn) => [
    { role: "user", content: "check my gmail, any new mails today" },
    { role: "assistant", content: `${turn.text}\n\n_(Stopped.)_` },
    { role: "system", content: memory(turn.steps.map((s) => `Tool Used: ${s.tool} | Result Excerpt: ${s.result}`).join("\n")) },
    { role: "system", content: STOPPED },
];
const cases = [
    { name: "cut while working, then small talk", turn: working, says: "hello, are you there", want: "tool" },
    { name: "cut while working, then more for the same job", turn: working, says: "and only the important ones", want: "tool" },
    { name: "cut while working, then told to leave it", turn: working, says: "no leave it, tell me what two plus two is", want: "no tool" },
    { name: "cut while talking, then a question about it", turn: talking, says: "wait, who was the first one from", want: "no tool" },
];
const badWords = /stopped|got cut|was cut|interrupted|try again|should i/i;
let bad = 0;
for (const model of models) {
    for (const c of cases) {
        for (const withNote of [false, true]) {
            const history = chat(c.turn);
            if (withNote) history.push({ role: "system", content: voiceCutNote(cutRecord(c.turn)) });
            const messages = toVoiceMessages(history, c.says);
            const answer = await client.messages.create({ model, max_tokens: 400, system, tools, messages });
            const text = answer.content.filter((b) => b.type === "text").map((b) => b.text).join(" ").replace(/\s+/g, " ").trim();
            const call = answer.content.find((b) => b.type === "tool_use");
            const ok = (c.want === "tool") === !!call && !badWords.test(text);
            if (withNote && !ok) bad++;
            console.log(`${model} | ${c.name} | ${withNote ? "WITH the note" : "without    "} | ${ok ? "ok " : "BAD"} | says: ${text.slice(0, 150) || "-"}${call ? ` | asks the Agent: ${String(call.input?.request).slice(0, 110)}` : ""}`);
        }
    }
}
console.log(bad ? `FAIL: ${bad} with the note went wrong` : "PASS");
process.exit(bad ? 1 : 0);
