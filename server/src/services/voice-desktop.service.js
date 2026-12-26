// Voice to voice in the desktop app (owner, 2026-12-24): two lanes in the one open chat.
//
//   the talking lane   the live line (voice-live.service.js) with `desktop: true`: a fast model that is not the chat's
//                      picked model answers out loud at once. It does not write into the chat: what is said is shown
//                      in the voice area only, and kept for the next turns of this talk (the talk's own memory).
//   the work lane      the chat's own answer, by the model picked in the chat, sent through the desktop app's normal
//                      send: this computer's files, terminal and approval cards, written in the chat as any answer.
//
// The talking model decides itself whether to answer or to hand the request to the work lane (hand_to_chat). The
// hand-off is an event to the desktop app (`handoff`), which sends it into the open chat. The app tells the line how
// the work is going (`work`), so the talking model can say truthfully what is happening, and when the work ends the
// app asks for a short spoken summary (a note turn). Only the desktop app sends `desktop: true`; a phone, which never
// does, gets the phone's voice turn exactly as before.
//
// This file talks to no database and no service (tests/voice-desktop.test.mjs).
import crypto from "node:crypto";

const WORK_STATES = new Set(["idle", "running", "waiting", "done", "failed", "stopped"]);
const MAX_REQUEST_CHARS = 4000;
const MAX_HANDOFFS_A_TURN = 2;
export const NOTE_KINDS = new Set(["done", "failed", "stopped", "approval"]);
const NOTE_MAX_CHARS = 1500;
// Work handed over is remembered this long after it ended, and this many of them (owner, 2026-12-25: one spoken
// request was handed over three times in a minute, and done and reported three times)
const PAST_MS = 3 * 60 * 1000;
const PAST_MOST = 20;
// (work whose end was never told, such as a chat that was closed, stops counting as running after this long)
const OPEN_MS = 10 * 60 * 1000;
const SAME_WORK = 0.8;
// A long request is written out anew each time, with other details around the same work, so fewer of its words match
// (owner, 2026-12-25: "fill in the contact form and send it" was handed over again in other words while the first
// was still running, 69% of the words the same, and the form was sent twice)
const SAME_LONG_WORK = 0.6;
const LONG_WORDS = 30;

const wordsOf = (s) => new Set(String(s || "").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []);
/** Two requests for the same work: nearly all their words are the same (a different word order or a word more). */
export function sameWork(a, b) {
    const x = wordsOf(a), y = wordsOf(b);
    if (!x.size || !y.size) return false;
    let both = 0;
    for (const w of x) if (y.has(w)) both += 1;
    return both / (x.size + y.size - both) >= (Math.min(x.size, y.size) >= LONG_WORDS ? SAME_LONG_WORK : SAME_WORK);
}
/** The work handed over in this talk that still counts: not ended yet, or ended a short while ago. */
const pastNow = (past, at) => (Array.isArray(past) ? past : []).filter((h) => h && typeof h.request === "string" && (h.endedAt ? at - h.endedAt <= PAST_MS : at - (h.at || 0) <= OPEN_MS));

const text = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** How the work lane is going, as the desktop app said it (untrusted: anything else is null). */
export function cleanWork(o) {
    if (!o || typeof o !== "object" || !WORK_STATES.has(o.state)) return null;
    const out = { state: o.state };
    const step = text(o.step, 160), request = text(o.request, 500), result = text(o.result, NOTE_MAX_CHARS);
    if (step) out.step = step;
    if (request) out.request = request;
    if (result) out.result = result;
    return out;
}

/** A note turn's text: an update from the work lane, never words of the person's. null for an unknown kind. */
// `typed`: the answer is to a message the person sent from the chat box during the talk (typed words, a file, an @app
// or a / command), not to work the talking model started (owner, 2026-12-25: "I sent two PDF... it is not speaking. I
// need to always say it got finished")
export function noteText(kind, detail = "", typed = false) {
    if (!NOTE_KINDS.has(kind)) return null;
    const said = text(detail, NOTE_MAX_CHARS);
    const what = typed && kind !== "approval" ? {
        done: "the answer to a message the user sent from the chat box during this talk (typed words, a file, an @app or a / command; not spoken) has finished and is written in the chat.",
        failed: "the answer to a message the user sent from the chat box during this talk stopped with an error.",
        stopped: "the answer to a message the user sent from the chat box during this talk was stopped.",
    }[kind] : {
        done: "the work you started for the user has finished.",
        failed: "the work you started for the user stopped with an error.",
        stopped: "the work you started for the user was stopped.",
        approval: "the work you started for the user is waiting for them to allow a step on the card on screen.",
    }[kind];
    const tell = kind === "approval"
        ? "Tell the user once, in one short sentence, in the first person, like \"I need your OK on the card on screen.\""
        : "Tell the user in one or two short spoken sentences, in the first person (\"It's done: ...\"), what came of it. Do not read the whole answer: it is written in the chat.";
    return `[Update from the work, not said by the user: ${what}${said ? ` What was written: ${said}` : ""}] ${tell}`;
}

export const DESKTOP_VOICE_TOOLS = [
    {
        name: "hand_to_chat",
        description: "Start work in the open chat of the Classgrid desktop app. It is done on this computer, with its files, the terminal, code, documents and apps, for long or multi-step work, with a card on screen when a step needs the user's OK, and the full result is written in the chat. Use it only when the request needs this computer or is too big to answer by talking; ordinary talk you answer yourself. Write the request whole and clear, as the user meant it, with what was said before that it needs. First say one short sentence in the first person, like \"Okay, I'll make that file now.\", then call this tool in the same answer; afterwards do not say it again. Never say it is done until you are told it is.",
        input_schema: {
            type: "object",
            properties: {
                request: { type: "string", description: "What to do, in full." },
                same_task: { type: "boolean", description: "true only when this changes or adds to the work that is running right now (\"also add a footer to that page\"). A new, different task is false: it waits until the running work has finished." },
                again: { type: "boolean", description: "true only when the user themselves, after that work ended, asked in their own words for the same work once more." },
            },
            required: ["request"],
        },
    },
    {
        name: "stop_chat_work",
        description: "Stop the work running in the chat. Only when the user clearly asks to stop or cancel that work. The user talking over you, or saying stop to your own voice, is not a request to stop the work.",
        input_schema: { type: "object", properties: {} },
    },
];

// The same tools for the fast voice model (owner, 2026-12-26: "he will first pass and then he will say"). Told to say
// a sentence and then call the tool, DeepSeek V4.1 Flash often said "I'll open that page" and ended its answer there:
// nothing was handed over, and the picked model never got the work (seen twice in one talk in the server's log, 0 tools
// in both turns). It calls the tool before any words; what it says comes after, from the tool's own answer.
export const DESKTOP_VOICE_TOOLS_PASS_FIRST = DESKTOP_VOICE_TOOLS.map((t) => (t.name !== "hand_to_chat" ? t : {
    ...t,
    description: "Start work in the open chat of the Classgrid desktop app. It is done on this computer, with its files, the terminal, code, documents and apps, for long or multi-step work, with a card on screen when a step needs the user's OK, and the full result is written in the chat. Use it only when the request needs this computer or is too big to answer by talking; ordinary talk you answer yourself. Call this tool at once, before you say anything: work starts only through this call, and saying that you will do something starts nothing. Write the request whole and clear, as the user meant it, with what was said before that it needs. After the call you are told how it went, and only then you say one short sentence in the first person, like \"Okay, I'm making that file now.\" Never say it is done until you are told it is.",
}));

/** The lines the talking model gets in place of the phone's tool lines. `passFirst`: the fast voice model's order. */
export function desktopPromptLines(work, past = [], at = Date.now(), { passFirst = false } = {}) {
    const started = pastNow(past, at).slice(-4).map((h) => `"${text(h.request, 300)}" (${h.endedAt ? `ended ${Math.max(1, Math.round((at - h.endedAt) / 1000))} seconds ago` : "not ended yet"})`);
    const now = work?.state === "running" ? `Right now the work is running${work.request ? ` on: "${work.request}"` : ""}${work.step ? ` (current step: ${work.step})` : ""}. It is not done yet.`
        : work?.state === "waiting" ? `Right now the work is waiting for the user to allow a step on the card on screen${work.request ? ` (the work: "${work.request}")` : ""}.`
            : work?.state === "done" ? `The last work has finished${work.result ? `; what was written: ${work.result}` : ""}.`
                : work?.state === "failed" ? `The last work stopped with an error${work.result ? `: ${work.result}` : ""}.`
                    : work?.state === "stopped" ? "The last work was stopped." : "No work is running right now.";
    return [
        "You are Classgrid, talking with the user out loud in the Classgrid desktop app. To the user you are one assistant: work on their computer is started with hand_to_chat and done in the open chat, and you speak of it in the first person (\"I'm making that file now\", \"I'm still on it, I'm editing the page now\", \"It's done\"). Never say \"the main model\", \"the other model\", \"I passed it on\" or the like; only if the user asks directly which model does the work, answer honestly: a model they picked in the chat does it while you talk with them.",
        passFirst
            ? "Answer ordinary talk, questions and anything you can do well by talking yourself, at once: that is the fastest. Use hand_to_chat only for what needs this computer (files, folders, the terminal, code, documents, apps), the web, the user's account, or long multi-step work: call hand_to_chat at once with the full request, before any words. Work starts only through that call. Never say that you will open, make, check, find, look up or do something on the computer or the web, that you are doing it, or that you have done it (\"I've opened it\"), unless you have already called hand_to_chat for it in this same answer: words alone start nothing, nothing is opened, and the user is left waiting. After the call you are told how it went, and then you say one short sentence in the first person (like \"Okay, I'm making that file now.\"). The user can keep talking with you while the work runs, and you answer them as usual. Running, starting or opening an app, a site, a server or a file means on the user's own computer, where they can see it: write the request that way, and never name a folder, a path or a place to run it (like /data or a cloud workspace) that the user did not say themselves."
            : "Answer ordinary talk, questions and anything you can do well by talking yourself, at once: that is the fastest. Use hand_to_chat only for what needs this computer (files, folders, the terminal, code, documents, apps), the web, the user's account, or long multi-step work: say one short sentence first in the first person (like \"Okay, I'll make that file now.\"), then call hand_to_chat with the full request, and do not repeat yourself after it. The user can keep talking with you while the work runs, and you answer them as usual. Running, starting or opening an app, a site, a server or a file means on the user's own computer, where they can see it: write the request that way, and never name a folder, a path or a place to run it (like /data or a cloud workspace) that the user did not say themselves.",
        "Only one piece of work runs at a time. A new, different task while work runs: answer it yourself by talking when you can; otherwise start it with hand_to_chat and it waits until the running work has finished, and you say so truthfully (\"I'll do that next, after this finishes.\"). A change or addition to the running work itself goes through hand_to_chat with same_task true. Use stop_chat_work only when the user clearly asks to stop that work.",
        "About the work, say only what is true from what you are told here: its state and current step, never invented, never that it is done or what it found before you are told. Give progress when the user asks; do not keep talking about it on your own.",
        "Never start the same work twice. Work that is running, that waits for its turn, that has ended, or whose end you are being told of now is not started again: not in other words, not to check it, not because the user is still talking about it. Start it again only when the user themselves, after it ended, asks for it once more or says it went wrong.",
        now,
        started.length ? `Work you already started in this talk: ${started.join("; ")}.` : "",
    ].filter(Boolean);
}

/**
 * The follow-through check (owner, 2026-12-26: "you need to force DeepSeek to pass the work"). The fast voice model
 * often answered a request for work with words only ("I'll open that page", "I've opened it", "I can't do that
 * myself, want me to?") and handed nothing over, so the picked model never got the work: on the real model 9 of 42
 * requests told to say it first, 11 of 42 told to hand over first. Telling it is not enough. So after an answer of
 * its that started no work, it is asked once more, in a small request of its own, where it has to call one of two
 * tools: hand_to_chat with the request, or nothing_to_start. Nothing it writes there is said or shown.
 * `recent`: the last lines of the talk as { role, content } with the answer just given last. Returns the request's
 * { system, messages, tools }.
 */
/** A voice turn's conversation (Claude's shape) as plain lines of the talk: what was said, without tool calls and their answers. */
export function talkLines(messages) {
    return (Array.isArray(messages) ? messages : []).map((m) => {
        if (!m || (m.role !== "user" && m.role !== "assistant")) return null;
        const said = typeof m.content === "string" ? m.content : Array.isArray(m.content) ? m.content.filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text).join(" ") : "";
        return said.trim() ? { role: m.role, content: said.trim() } : null;
    }).filter(Boolean);
}
export const NOTHING_TO_START_TOOL = { name: "nothing_to_start", description: "The user's last message asks for no work that has to be started now.", input_schema: { type: "object", properties: {} } };
const FOLLOW_LINES = 8;
export function followThroughAsk({ work = null, past = [], recent = [], at = Date.now() } = {}) {
    const state = desktopPromptLines(work, past, at).slice(5);
    const lines = (Array.isArray(recent) ? recent : []).filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim()).slice(-FOLLOW_LINES)
        .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${text(m.content, 600)}`);
    const system = [
        "You check one thing for the voice mode of the Classgrid desktop app. In it an assistant talks with the user out loud. Work on the user's computer (files, folders, the terminal, code, documents, apps), on the web (opening or reading a site or a page, searching, downloading, playing something) or in the user's account is not done by talking: it starts only when hand_to_chat is called.",
        "You get the last lines of the talk. Look at the user's last message and the assistant's answer to it. The assistant has not called hand_to_chat for it.",
        "Call hand_to_chat when the user's last message asks for such work and that work is not already running, waiting or just finished. It does not matter what the assistant answered: that it will do it, that it is doing it, that it has done it, that it cannot, or a question whether it should. Write the request whole and clear, as the user meant it, with what was said before that it needs, as work on the user's own computer where they can see it; never name a folder, a path or a place to run it that the user did not say themselves. same_task is true only when it changes or adds to the work that is running right now.",
        "Call nothing_to_start when the user's last message is ordinary talk, a question that is answered by talking (also a question about what the assistant can do), a no, a stop or a don't, something really unclear, or about work that is already running, waiting or just finished: the same work is never started twice.",
        "Call exactly one of the two tools and write no words.",
        ...state,
    ].join("\n");
    const hand = DESKTOP_VOICE_TOOLS.find((t) => t.name === "hand_to_chat");
    const tools = [{
        name: "hand_to_chat",
        description: "Start the work the user's last message asks for, in the open chat of the Classgrid desktop app.",
        input_schema: { type: "object", properties: { request: hand.input_schema.properties.request, same_task: hand.input_schema.properties.same_task }, required: ["request"] },
    }, NOTHING_TO_START_TOOL];
    return { system, tools, messages: [{ role: "user", content: `The last lines of the talk:\n${lines.join("\n")}\n\nCall hand_to_chat or nothing_to_start now, for the user's last message.` }] };
}

/**
 * Who speaks in the desktop app's voice mode, by the model picked in the chat (owner, 2026-12-24). One list, here: a
 * strong model that starts to answer fast speaks itself (and does the work in the chat too); anything else, and a
 * picked model the voice turn cannot ask (`canSpeak`: Bedrock's models, a model turned off), has the fast voice model
 * speak ("": the voice turn's own default, DeepSeek V4.1 Flash with its stand-ins) and pass work to the picked model.
 * Only Claude speaks itself (owner, 2026-12-26: "only keep Claude models speak their own", every other one is spoken
 * by DeepSeek as Gemini already was). Until then GPT and Grok spoke themselves too: at the month's Amazon Bedrock
 * limit they could not, Gemini stood in, and its thinking was spoken as the answer.
 */
export const SPEAKS_ITSELF = [/^claude-/i];
export function speakerFor(picked, canSpeak = () => true) {
    const id = typeof picked === "string" ? picked.trim() : "";
    return id && SPEAKS_ITSELF.some((r) => r.test(id)) && canSpeak(id) ? id : "";
}

/**
 * The first words sooner (owner's measurements, 2026-12-24: on the fast voice model about 1.1 to 1.9 s passed between
 * its first text and its first voice, waiting for the first sentence to end): the opening clause of the first
 * sentence is voiced as soon as it is written, at a natural break (a comma, a semicolon, a colon or a dash after at
 * least three words), and the rest of that sentence follows when it ends. Only the first sentence of a turn; nothing
 * is ever cut in the middle of a clause. Wraps askModel's onText and onSentence.
 */
export function firstClauseSplitter(onSentence, onText) {
    let buf = "", spoken = "", done = false;
    const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
    return {
        onText: (piece) => {
            onText?.(piece);
            if (done || !onSentence) return;
            buf += String(piece || "");
            if (buf.length > 400) { done = true; return; }
            const m = /^\s*((?:\S+\s+){2,}?\S*?[^\s\d][,;:\u2013\u2014])\s/u.exec(buf);
            if (!m || m[1].length < 12 || m[1].length > 160) return;
            done = true;
            spoken = norm(m[1]);
            onSentence(spoken);
        },
        onSentence: (sentence) => {
            if (!onSentence) return;
            if (!spoken) { done = true; onSentence(sentence); return; }
            const whole = norm(sentence);
            const rest = whole.startsWith(spoken) ? whole.slice(spoken.length).trim() : whole;
            spoken = "";
            if (rest) onSentence(rest);
        },
    };
}

/**
 * The talking model's tools for one desktop turn. `write(event)` sends to the desktop app; `work()` is the work lane
 * as last told; `chat()` the open chat's id. `past`: the work this talk handed over ({ request, at, endedAt? }; the
 * line keeps it and marks its end), so the same work is never started twice. `note`: this turn only tells how work
 * ended, and starts none. Returns runTool(tool) -> { content, is_error?, event? }.
 */
export function desktopTools({ write, work = () => null, chat = () => "", makeId = () => crypto.randomUUID(), past = [], note = false, now = () => Date.now(), passFirst = false }) {
    let handed = 0;
    return async (tool) => {
        if (tool?.name === "hand_to_chat") {
            const request = String(tool.input?.request || "").trim().slice(0, MAX_REQUEST_CHARS);
            if (!request) return { content: "No request was given.", is_error: true };
            if (note) return { content: "No work is started now: you are only telling the user how the work ended. Say it in one or two short sentences. If they want more, they will ask.", is_error: true };
            const same = pastNow(past, now()).find((h) => sameWork(h.request, request));
            if (same && !same.endedAt) return { content: "This same work was already started and has not ended yet. It is not started again. Tell the user in one short sentence, in the first person, that you are still on it.", is_error: true };
            if (same && tool.input?.again !== true) return { content: "This same work was already done a moment ago and its result is written in the chat. It is not started again. Tell the user what came of it, in one short sentence. Only if the user themselves just asked for it once more, call hand_to_chat with again true.", is_error: true };
            if (handed >= MAX_HANDOFFS_A_TURN) return { content: "Enough work was started in this turn. Wait for it before starting more.", is_error: true };
            handed += 1;
            const busy = ["running", "waiting"].includes(work()?.state);
            // One task at a time: a new task while work runs waits in the chat's queue; only a change to the running
            // task itself goes to it (`joins`)
            const joins = busy && tool.input?.same_task === true;
            const id = makeId();
            // (a change that joins the running work is part of it, and has no end of its own)
            if (!joins && Array.isArray(past)) { past.push({ request, at: now() }); if (past.length > PAST_MOST) past.splice(0, past.length - PAST_MOST); }
            write({ type: "handoff", id, request, chat: String(chat() || ""), ...(busy ? (joins ? { joins: true } : { queued: true }) : {}) });
            return {
                // (`passFirst`: nothing was said before the call, so the sentence is said now)
                content: joins
                    ? (passFirst ? "Added to the work that is running now. Tell the user so in one short sentence, in the first person, like \"Okay, I've added that.\"" : "Added to the work that is running now. Say nothing more about it unless the user asks.")
                    : busy
                        ? "Other work is still running, so this waits until it has finished, and then it starts; it is not lost. Tell the user truthfully in one short sentence, in the first person: \"I'll do that next, after this finishes.\""
                        : passFirst
                            ? "Started: the work is running now. Now tell the user in one short sentence, in the first person, that you are on it, like \"Okay, I'm opening it now.\" Do not say it is done: you will be told when it is."
                            : "Started: the work is running now. You already told the user, so say nothing more about it unless they ask. You will be told when it is done.",
                event: { handoff: id },
            };
        }
        if (tool?.name === "stop_chat_work") {
            // (a turn that only tells how work ended stops none: what the chat wrote is in that turn's text, and it
            // must never be able to stop other work through it)
            if (note) return { content: "No work is stopped now: you are only telling the user how the work ended. Say it in one or two short sentences. If they want something stopped, they will ask.", is_error: true };
            if (!["running", "waiting"].includes(work()?.state)) return { content: "No work is running now.", is_error: true };
            write({ type: "stop_work", id: makeId(), chat: String(chat() || "") });
            return { content: "The work is being stopped. Tell the user in one short sentence, in the first person (\"Okay, I've stopped it.\")." };
        }
        return { content: "This tool is not available.", is_error: true };
    };
}
