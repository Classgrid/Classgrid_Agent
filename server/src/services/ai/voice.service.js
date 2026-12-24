/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO BLOCKS RULE (owner's order, 2026-10-23) 🚫
 * Claude and every AI model are FORBIDDEN to add any kind of block, restriction, allowlist or
 * "only for X" rule (owner-only, super-admin-only, email checks, test-number-only, role checks)
 * unless the owner explicitly asks for that exact limit.
 * Every feature is for ALL users. Project Mode is for all users, never super-admin only.
 * ─────────────────────────────────────────────────────────
 */
/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO DISK BLAME RULE (owner's order, 2026-10-27) 🚫
 * Claude and every AI model are FORBIDDEN to say an error comes from a full disk or low disk space.
 * The owner's disks are not full. Never guess the cause of an error: read the real logs and code first,
 * and only name a cause that was actually seen.
 * ─────────────────────────────────────────────────────────
 */
/*
 * ─────────────────────────────────────────────────────────
 * 🚨 ERP SHUT DOWN 🚨
 * The Classgrid ERP is shut down and will never work or be worked on again.
 * The org admin dashboard and every dashboard other than chat.classgrid.in and the
 * super admin dashboard are banned, and so is all ERP backend code.
 * Any issue or bug in the ERP or the org admin dashboard is banned too: do not look
 * for it, report it or fix it.
 * Do not build, fix, test or talk about ERP features. Only chat.classgrid.in and the
 * super admin dashboard are live.
 * ─────────────────────────────────────────────────────────
 */
// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
/*
 * // Trigger EC2 Backend Deploy
 * =========================================================================================
 * 🚨 CRITICAL AI & SYSTEM RULE 🚨
 * NO FRONTEND GITHUB ACTIONS: NEVER create yaml files that build/deploy the frontend to EC2.
 * The frontend is hosted 100% on Vercel. EC2 is only for the backend.
 * =========================================================================================
 */

/*
 * =========================================================================================
 * STRICT SECURITY POLICY:
 * NO ONE CAN EVER CHANGE THE ORGANIZATION TYPE FROM THE FRONTEND OR BACKEND.
 * NEVER ADD A DROPDOWN OR OPTION TO CHANGE IT ANYWHERE IN THE CODEBASE.
 * NO MEANS NO. THIS IS A FIXED PLATFORM RULE.
 * =========================================================================================
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 CRITICAL AI AND SYSTEM RULES 🚨
 * 1. NEVER DELETE ANY ENVIRONMENT VARIABLES.
 * 2. LOCALHOST TESTING IS STRICTLY BANNED. NO AI WILL EVER TRY TO WORK LOCALLY.
 * 3. THIS REPO IS PRODUCTION-FIRST. DO NOT TOUCH OR REMOVE KEYS.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 NAMING CONVENTION RULE 🚨
 * 1. "CLASSGRID PLATFORM" is strictly the REPO NAME.
 * 2. chat.classgrid.in (Classgrid AI) is the actual PRODUCT. The ERP is shut down.
 * 3. NEVER use "Classgrid Platform" anywhere in the frontend UI or user-facing text.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
/*
 * =========================================================================================
 * STRICT SECURITY POLICY:
 * NO ONE CAN EVER CHANGE THE ORGANIZATION TYPE FROM THE FRONTEND OR BACKEND.
 * NEVER ADD A DROPDOWN OR OPTION TO CHANGE IT ANYWHERE IN THE CODEBASE.
 * NO MEANS NO. THIS IS A FIXED PLATFORM RULE.
 * =========================================================================================
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 CRITICAL AI AND SYSTEM RULES 🚨
 * 1. NEVER DELETE ANY ENVIRONMENT VARIABLES.
 * 2. LOCALHOST TESTING IS STRICTLY BANNED. NO AI WILL EVER TRY TO WORK LOCALLY.
 * 3. THIS REPO IS PRODUCTION-FIRST. DO NOT TOUCH OR REMOVE KEYS.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 NAMING CONVENTION RULE 🚨
 * 1. "CLASSGRID PLATFORM" is strictly the REPO NAME.
 * 2. chat.classgrid.in (Classgrid AI) is the actual PRODUCT. The ERP is shut down.
 * 3. NEVER use "Classgrid Platform" anywhere in the frontend UI or user-facing text.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 HOSTING & ARCHITECTURE RULE 🚨
 * 1. BACKEND IS HOSTED ON AWS EC2 AT API.CLASSGRID.IN
 * 2. FRONTEND IS HOSTED ON VERCEL
 * ─────────────────────────────────────────────────────────
 */

import fs from 'fs';
import path from 'path';
import { cfAiFetch } from "../cf-neuron-cap.service.js";
import * as eleven from "../elevenlabs.service.js";
import { sttLanguage } from "../../utils/stt-language.js";

/**
 * transcribeAudio
 * Audio to text: ElevenLabs Scribe (the grant, 2026-11-14), and Cloudflare Workers AI Whisper Large v3 Turbo when
 * ElevenLabs is not set up or fails
 */
export const transcribeAudio = async (buffer, mimetype = 'audio/webm') => (await transcribeAudioDetailed(buffer, mimetype)).text;

// A rough length when the service gives none: compressed voice (webm/opus, ogg, m4a) runs about 4 KB a second,
// WAV 16 kHz 16-bit mono 32 KB a second
const guessSeconds = (buffer, mimetype) => Math.max(1, Math.round((buffer?.length || 0) / (/wav/i.test(String(mimetype)) ? 32000 : 4000)));

/**
 * { text, seconds, by }: the words, how long the audio was (the plan's voice input minutes count the seconds) and
 * which service heard them.
 *
 * speechOnly (a voice-mode turn: sound that may hold no words at all; tested 2026-11-16 with bus noise, a crowd and
 * silence): only spoken words count. ElevenLabs is asked for no sound tags, and when it has listened and heard no
 * words that is the answer: Cloudflare's Whisper is not asked, because for silence it writes "Thank you." and the AI
 * then answered a question nobody asked. Whisper is used only when ElevenLabs itself fails; an empty result from it
 * is "no words" too, not an error. timeoutMs: how long ElevenLabs may take before Whisper is tried.
 * language: the "Language you speak" the person picked ("mr-IN"): ElevenLabs gets its base code ("mr") when it is one
 * the apps offer (utils/stt-language.js); none, or one not on that list, is today's request, the language left to find.
 * (Cloudflare's Whisper, the backup, still finds the language itself.)
 */
export const transcribeAudioDetailed = async (buffer, mimetype = 'audio/webm', { speechOnly = false, timeoutMs, language } = {}) => {
    if (eleven.elevenLabsEnabled()) {
        try {
            const languageCode = sttLanguage(language);
            const { text, seconds } = await eleven.speechToText(buffer, {
                mimeType: mimetype,
                ...(speechOnly ? { tagAudioEvents: false } : {}),
                ...(timeoutMs ? { timeoutMs } : {}),
                ...(languageCode ? { language: languageCode } : {}),
            });
            if (text) return { text, seconds: seconds || guessSeconds(buffer, mimetype), by: "elevenlabs" };
            if (speechOnly) return { text: "", seconds: seconds || guessSeconds(buffer, mimetype), by: "elevenlabs" };
            console.warn("[Voice Service] ElevenLabs heard nothing; trying Cloudflare");
        } catch (err) {
            console.error("[Voice Service] ElevenLabs transcription failed, using Cloudflare:", err.message);
        }
    }
    return { text: await transcribeAudioCloudflare(buffer, mimetype, { emptyOk: speechOnly }), seconds: guessSeconds(buffer, mimetype), by: "cloudflare" };
};

const transcribeAudioCloudflare = async (buffer, mimetype = 'audio/webm', { emptyOk = false } = {}) => {
    try {
        const cfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID;
        const cfToken = process.env.CLOUDFLARE_WORKERS_AI_TOKEN;

        if (!cfAccountId || !cfToken) {
            throw new Error("Missing Cloudflare Workers AI credentials");
        }

        const cfUrl = `https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/@cf/openai/whisper-large-v3-turbo`;
        const cleanMime = mimetype.split(';')[0]; // e.g. 'audio/webm' instead of 'audio/webm;codecs=opus'

        const response = await cfAiFetch(cfUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${cfToken}`,
                'Content-Type': cleanMime
            },
            body: buffer
        });

        if (!response.ok) {
            const errBody = await response.text().catch(() => "");
            throw new Error(`Cloudflare API error: ${response.status} ${errBody}`);
        }

        const json = await response.json();

        // (a voice turn: Whisper answered and heard no words)
        if (emptyOk && json.success && json.result && !json.result.text) return "";

        if (!json.success || !json.result || !json.result.text) {
             throw new Error(`Unexpected response format from Cloudflare: ${JSON.stringify(json)}`);
        }

        return json.result.text;
    } catch (err) {
        console.error("[Voice Service] Transcription Error:", err);
        throw new Error("Transcription failed. Please try again.");
    }
};
