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
 * =========================================================================================
 * 🚨 CRITICAL AI & SYSTEM RULE 🚨
 * NO FRONTEND GITHUB ACTIONS: NEVER create yaml files that build/deploy the frontend to EC2.
 * The frontend is hosted 100% on Vercel. EC2 is only for the backend.
 * =========================================================================================
 */

import { primarySupabaseClient } from '../config/supabaseClient.js';
import accessLogger from '../config/logger.js';
import { cleanChatTitle, withCleanTitles } from '../utils/chat-title.js';

/**
 * Creates a new AI chat session.
 */
export async function createSession(userEmail, title, isIncognito = false) {
    // Incognito chats are saved like any chat but marked is_incognito: hidden from the user's lists, deleted when closed
    const { data, error } = await primarySupabaseClient
        .from('ai_chat_sessions')
        // (a title is plain words: no Markdown marks; utils/chat-title.js)
        .insert([{ user_email: userEmail, title: cleanChatTitle(title), is_incognito: !!isIncognito }])
        .select()
        .single();

    if (error) {
        console.error("Error creating AI chat session:", error);
        throw error;
    }
    
    return data;
}

/**
 * How many chats the user started since `sinceMs` (the plan's chats per window / per week; incognito chats count too).
 * A chat that was started still counts after it is deleted (owner, 2026-12-04: deleting a chat gave its place back,
 * so the plan's number of new chats never held): the chats that exist, plus the marks left by the deleted ones
 * (models/UsageMark.js, written by deleteSession and noteChatLeft below). The check before a new chat and the Usage
 * page's meter both ask this one function, so they always show the same number.
 */
export async function chatsStartedSince(userEmail, sinceMs) {
    const [existing, deleted] = await Promise.all([
        primarySupabaseClient
            .from('ai_chat_sessions')
            .select('id', { count: 'exact', head: true })
            .eq('user_email', userEmail)
            .gte('created_at', new Date(sinceMs).toISOString())
            .then(({ count, error }) => {
                if (error) { console.error("chatsStartedSince:", error.message); return 0; } // (a count that fails never blocks a chat)
                return count || 0;
            }),
        import('../models/UsageMark.js')
            .then((m) => m.usageMarksSince("chat", userEmail, sinceMs))
            .then((marks) => marks.count)
            // (the same rule for the marks: when they cannot be read, the chats that exist are the count)
            .catch((e) => { console.error("chatsStartedSince (deleted chats):", e?.message || e); return 0; }),
    ]);
    return existing + deleted;
}

/**
 * Writes the mark of a chat that leaves its starter's count: a chat being deleted (deleteSession below), or a shared
 * chat its owner took off their list, which goes on under the next person (ai-chat-grid.service.js leaveSharedChat,
 * called by the chat controller). The person who started it still started it. `session`: the chat's row while it is
 * still that person's. Resolves the keys of the marks written now, for forgetChatLeft. Never throws
 * (models/UsageMark.js recordUsageMarks logs a mark that cannot be written).
 */
export async function noteChatLeft(session) {
    if (!session?.id || !session.user_email || !session.created_at) return [];
    try {
        const { recordUsageMarks } = await import('../models/UsageMark.js');
        return await recordUsageMarks([{ kind: "chat", who: session.user_email, at: session.created_at, key: session.id }]);
    } catch (e) {
        console.error("noteChatLeft:", e?.message || e);
        return [];
    }
}

/** The chat was not deleted after all: the marks noteChatLeft wrote for it are taken back. Never throws. */
async function forgetChatLeft(keys) {
    if (!keys?.length) return;
    try {
        const { forgetUsageMarks } = await import('../models/UsageMark.js');
        await forgetUsageMarks("chat", keys);
    } catch (e) {
        console.error("forgetChatLeft:", e?.message || e);
    }
}

/**
 * Titles of the same user's other recent chats (newest first), so a new title doesn't repeat one of them.
 */
export async function otherChatTitles(sessionId, limit = 40) {
    if (!sessionId) return [];
    const { data: own } = await primarySupabaseClient.from('ai_chat_sessions').select('user_email').eq('id', sessionId).single();
    if (!own?.user_email) return [];
    const { data } = await primarySupabaseClient
        .from('ai_chat_sessions')
        .select('title')
        .eq('user_email', own.user_email)
        .neq('id', sessionId)
        .order('created_at', { ascending: false })
        .limit(limit);
    return (data || []).map((r) => String(r.title || '').trim()).filter(Boolean);
}

/**
 * Updates the title of an existing AI chat session.
 */
export async function updateSessionTitle(sessionId, title) {
    if (!sessionId) return null;

    const { data, error } = await primarySupabaseClient
        .from('ai_chat_sessions')
        .update({ title })
        .eq('id', sessionId)
        .select()
        .single();
    forgetSession(sessionId);

    if (error) {
        console.error("Error updating AI chat session title:", error);
        throw error;
    }

    return data;
}

/**
 * Saves a message to an existing chat session.
 */
export async function saveMessage(sessionId, role, content, fileUrls = [], senderEmail = null) {
    if (!sessionId) return null;

    // sender_email is set only in Share Grid chats (who of the people sent it)
    const row = { session_id: sessionId, role, content, file_urls: fileUrls };
    if (senderEmail) row.sender_email = senderEmail;
    // (only the new row's id and time come back: the callers use nothing else, and sending the whole message, a long
    // answer with every step, back from the database counted against Supabase's data-out limit on every save)
    const { data, error } = await primarySupabaseClient
        .from('ai_chat_messages')
        .insert([row])
        .select('id, created_at')
        .single();

    if (error) {
        console.error("Error saving AI chat message:", error);
        throw error;
    }

    // Fire and forget the Memory Agent
    triggerMemoryAgent(sessionId).catch(err => console.error("Memory Agent error:", err));

    return data;
}

// The summary starts with this header, so the chat knows how many messages it covers and sends the model
// every message after that point (no gap between the summary and the recent messages).
const MEMORY_HEADER = /^\[Summary of messages 1-(\d+)\]\n/;
// Every 8 messages one summary of the whole chat is rewritten (User facts + Task state): by a Gemini model since
// 3 December 2026, with Claude Haiku and then DeepSeek Flash as the backups (see MEMORY_GEMINI_MODEL).
const MEMORY_EVERY = 8;
const MEMORY_MESSAGE_CHARS = 3000;
const MEMORY_FLASH_MODEL = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";
// The desktop app: more of each message read, and the newest DeepSeek Flash writes its longer memory
const DESKTOP_MEMORY_MESSAGE_CHARS = 6000;
const DESKTOP_MEMORY_FLASH_MODEL = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";

/** How many chat messages a saved summary covers, or null for an older summary without the header. */
export function memoryCoverage(summary) {
    const m = MEMORY_HEADER.exec(String(summary || ""));
    return m ? Number(m[1]) : null;
}

/** The summary text without its coverage header. */
export function memoryText(summary) {
    return String(summary || "").replace(MEMORY_HEADER, "");
}

// Saved assistant messages can be JSON ({ classgrid_ai_message, content, steps }): the text is summarized, and in the
// desktop app a short list of the steps it took (tools, files, commands), so long agent work is remembered too
function plainMessageText(content, withSteps = false) {
    const text = String(content ?? "");
    if (text.trim().startsWith("{")) {
        try {
            const inner = JSON.parse(text);
            if (inner?.classgrid_ai_message) {
                const steps = (Array.isArray(inner.steps) ? inner.steps : []).slice(-40).map((s) => {
                    const a = s?.args || {};
                    const what = a.path || a.file_path || a.command || a.url || a.query || a.name || a.task || "";
                    return `- ${s?.tool || s?.name || "step"}${what ? `: ${String(what).slice(0, 160)}` : ""}${s?.status === "error" ? " (failed)" : ""}`;
                });
                return String(inner.content || "") + (withSteps && steps.length ? `\n[Steps taken]\n${steps.join("\n")}` : "");
            }
        } catch { /* not JSON */ }
    }
    return text;
}

const MEMORY_INSTRUCTIONS = `You keep the long-term memory of one chat between a user and Classgrid AI.
You get the PREVIOUS MEMORY (may be empty) and the NEW MESSAGES since it was written. Write the updated memory.

Output exactly these two sections, in Markdown, max 350 words in total:

## User facts
Stable facts about the user: their name, things they asked the AI to remember (favorite things, numbers, names), stated preferences and standing instructions.
- Keep every fact from the previous memory unless the user changed or withdrew it.
- Copy names, numbers, links and file paths exactly.

## Task state
What the chat is working on now: the goal, decisions made, files and links created (exact paths/URLs), and what is still pending.
- Drop finished or outdated items.

Rules:
- Write only what the messages actually say. Never invent facts, instructions or preferences.
- Something the AI offered or suggested is not a user instruction unless the user agreed to it.
- Do not record temporary status or guesses (for example "memory is not working yet" or "the agent may have failed").
- If a section has nothing, write "None yet."
- Output only the two sections, nothing before or after.`;

// The desktop app's longer memory (owner, 2026-11-02): enough to carry on a chat of many hours
const DESKTOP_MEMORY_INSTRUCTIONS = `You keep the long-term memory of one chat between a user and Classgrid AI.
You get the PREVIOUS MEMORY (may be empty) and the NEW MESSAGES since it was written. Write the updated memory.

Output exactly these sections, in Markdown, max 1500 words in total. The AI must be able to carry on a chat of many
hours from this memory alone, so keep the details that matter:

## User facts
Stable facts about the user: their name, things they asked the AI to remember (favorite things, numbers, names), stated preferences and standing instructions.
- Keep every fact from the previous memory unless the user changed or withdrew it.
- Copy names, numbers, links and file paths exactly.

## What the user asked, in order
Every request the user made in this chat, one short line each, oldest first, with whether it is done, in progress or still to do.
- Keep the old requests from the previous memory (shorten them if needed, never drop one).

## Work done
Files, folders, links and projects created or changed (exact paths/URLs), commands and tools that mattered, and their results.

## Problems and fixes
Errors that happened (the exact error text when short) and how they were fixed, or that they are still open.

## Task state
What the chat is working on right now, decisions made, and what is still pending.
- Drop finished or outdated items here (they stay in "What the user asked" as done).

Rules:
- Write only what the messages actually say. Never invent facts, instructions or preferences.
- Something the AI offered or suggested is not a user instruction unless the user agreed to it.
- Do not record temporary status or guesses (for example "memory is not working yet" or "the agent may have failed").
- If a section has nothing, write "None yet."
- Output only the two sections, nothing before or after.`;

async function summarizeWithFlash(input, desktop = false) {
    const { streamChat } = await import('./llm-stream.js');
    const result = await streamChat({
        provider: {
            name: "cloudflare",
            url: `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${desktop ? DESKTOP_MEMORY_FLASH_MODEL : MEMORY_FLASH_MODEL}`,
            apiKey: process.env.CLOUDFLARE_WORKERS_AI_TOKEN || "",
            model: desktop ? DESKTOP_MEMORY_FLASH_MODEL : MEMORY_FLASH_MODEL,
            timeoutMs: 90000
        },
        messages: [
            { role: "system", content: desktop ? DESKTOP_MEMORY_INSTRUCTIONS : MEMORY_INSTRUCTIONS },
            { role: "user", content: input }
        ],
        tools: [],
        maxTokens: desktop ? 8000 : 3000, // Flash reasons first; leave room for the memory after the reasoning
        maxToolDepth: 0,
        timeoutMs: 90000,
        // (DeepSeek Flash is the last one asked: Gemini and Claude Haiku have both failed, or can't be used, by the
        // time it writes, so it has no stand-in. A summary the cap refuses is written at the next update.)
    });
    // (its Cloudflare tokens are not written to AiUsageLog; the Cloudflare daily Neuron cap counts them itself, when the
    // request is sent: cfAiFetch. They used to be counted here a second time.)
    // (the cap refused it and the same model on Google Cloud wrote it, llm-stream.js: Google's tokens are counted
    // nowhere else, so they are kept in the usage log like a Gemini summary's)
    if (result.standIn?.provider === "google-deepseek") logSummaryUsage(result.servedModel || result.standIn.model, result.usage, "google");
    return String(result.answer || "").trim();
}

// What a Gemini or a Claude model's summary cost is kept in the usage log (no person is charged for the summary), so
// it shows with the models' use. `provider`: "google" or "anthropic".
function logSummaryUsage(model, usage, provider = "anthropic") {
    if (!(usage?.total_tokens > 0)) return;
    import('../models/AiUsageLog.js').then(({ default: AiUsageLog }) => AiUsageLog.create({
        organization_id: null, userId: null, provider, model, feature: "other",
        promptTokens: usage.prompt_tokens || 0, completionTokens: usage.completion_tokens || 0,
        totalTokens: usage.total_tokens, success: true, metadata: { purpose: "chat_summary" },
    })).catch((e) => console.error("[Memory Agent] usage log failed:", e.message));
}

// Who writes the chat's summary (owner, 2026-12-03: "use Gemini model for making summary", "chain Gemini - Claude -
// Cloudflare"): a Gemini model on Google Cloud first (paid from the Google for Startups credit, services/
// gemini.service.js), then Claude Haiku, then DeepSeek Flash on Cloudflare. From 1 December 2026 Claude Haiku wrote
// it with DeepSeek Flash as the backup (owner, 2026-11-17), and before that DeepSeek Flash with Mistral Nemo.
// Gemini 3.8 Flash: the summary is what a long chat goes on from, so it is not left to the smallest model.
const MEMORY_GEMINI_MODEL = "gemini-3.8-flash";
const MEMORY_HAIKU_MODEL = "claude-haiku-5-5";

// Gemini writes the summary. When it fails twice, Claude Haiku finishes in the same request (the chat loop's stand-in,
// llm-stream.js), unless the super admin switched Claude or Haiku off. Returns { summary, model }; throws when
// neither could write it, or when there is no Google Cloud key.
async function summarizeWithGemini(input, desktop = false) {
    const { geminiEnabled, geminiStreamProvider } = await import('./gemini.service.js');
    if (!geminiEnabled()) throw new Error("GEMINI_CLOUD_API_KEY is not set");
    const { streamChat } = await import('./llm-stream.js');
    const result = await streamChat({
        provider: geminiStreamProvider(MEMORY_GEMINI_MODEL),
        messages: [
            { role: "system", content: desktop ? DESKTOP_MEMORY_INSTRUCTIONS : MEMORY_INSTRUCTIONS },
            { role: "user", content: input }
        ],
        tools: [],
        maxTokens: desktop ? 8000 : 3000, // (its thinking is written inside this too: room for the memory after it)
        maxToolDepth: 0,
        timeoutMs: 90000,
        capStandIn: async () => {
            const m = await import('./cap-fallback.service.js');
            const model = m.claudeFor("small", await m.claudeSwitches());
            return model ? { model } : null;
        }
    });
    const model = result.standIn ? result.servedModel || result.standIn.model : MEMORY_GEMINI_MODEL;
    // (a summary Claude finished: Gemini's failed rounds used nothing that is counted, the usage is Claude's)
    logSummaryUsage(model, result.usage, result.standIn ? "anthropic" : "google");
    return { summary: String(result.answer || "").trim(), model };
}

async function summarizeWithHaiku(input, desktop = false) {
    const { streamClaudeChat } = await import('./llm-stream-anthropic.js');
    const result = await streamClaudeChat({
        model: MEMORY_HAIKU_MODEL,
        messages: [
            { role: "system", content: desktop ? DESKTOP_MEMORY_INSTRUCTIONS : MEMORY_INSTRUCTIONS },
            { role: "user", content: input }
        ],
        tools: [],
        maxTokens: desktop ? 8000 : 3000,
        maxToolDepth: 0,
        timeoutMs: 90000
    });
    logSummaryUsage(MEMORY_HAIKU_MODEL, result.usage);
    return String(result.answer || "").trim();
}

const DESKTOP_SUMMARY_CHARS = 30000; // this much new text since the last summary is summarized now in the desktop app
// (messagesFrom(n): the chat's messages from place n on, read from the database only here, when they are needed)
async function grewBig(sessionId, messagesFrom) {
    try {
        const redis = (await import('../config/redis.js')).default;
        if (JSON.parse((await redis.get(`chatwake:meta:${sessionId}`)) || "{}").clientApp !== "desktop") return false;
        const { data: session } = await primarySupabaseClient.from('ai_chat_sessions').select('long_term_memory').eq('id', sessionId).single();
        const covered = session?.long_term_memory ? (memoryCoverage(session.long_term_memory) ?? 0) : 0;
        const sinceText = (await messagesFrom(covered)).reduce((n, m) => n + plainMessageText(m.content, true).length, 0);
        return sinceText >= DESKTOP_SUMMARY_CHARS;
    } catch { return false; }
}

/**
 * Background worker that keeps each chat's long-term memory: every 8 messages it updates the previous
 * summary with the messages since then (a Gemini model, then Claude Haiku, then DeepSeek V4 Flash).
 */
export async function triggerMemoryAgent(sessionId, { force = false } = {}) {
    if (!sessionId) return false;
    let lockKey = null;
    let redis = null;
    try {
        // This runs after every saved message. It used to download the whole chat each time, every message with
        // all its steps, only to count it; most times no update was due. That was most of what the database sent out
        // (Supabase's notice of 2026-12-02: 5.62 GB of the free plan's 5 GB). Now the database only counts the
        // messages, and the ones after the last summary are read only when an update may be due.
        const { count, error } = await primarySupabaseClient
            .from('ai_chat_messages')
            .select('id', { count: 'exact', head: true })
            .eq('session_id', sessionId);

        if (error || typeof count !== 'number') return false;
        const total = count;
        // force (the /compact command): now, without waiting for the next 8-message mark
        if (total < MEMORY_EVERY) return false;
        // The chat's messages from place `from` on (0 = the first), oldest first; read once and kept for this run
        const read = new Map();
        const messagesFrom = async (from) => {
            const start = Math.max(0, Math.min(Number(from) || 0, total));
            if (start >= total) return [];
            if (!read.has(start)) {
                const { data, error: readError } = await primarySupabaseClient
                    .from('ai_chat_messages')
                    .select('role, content, created_at, sender_email')
                    .eq('session_id', sessionId)
                    .order('created_at', { ascending: true })
                    .range(start, total - 1);
                if (readError || !data) throw readError || new Error("the chat's messages could not be read");
                read.set(start, data);
            }
            return read.get(start);
        };
        // The desktop app also updates the memory when the chat grew big since the last summary: one long agent answer
        // with many steps is a single message, so waiting for 8 messages would leave the memory far behind
        if (!force && total % MEMORY_EVERY !== 0 && !(await grewBig(sessionId, messagesFrom))) return false;

        // One update at a time per chat (two messages saved at once could both reach this point).
        redis = (await import('../config/redis.js')).default;
        lockKey = `ai:memory:lock:${sessionId}`;
        const gotLock = await redis.set(lockKey, "1", "EX", 120, "NX").catch(() => "OK");
        if (!gotLock) return false;
        // A chat in the desktop app gets the longer memory (its last client is kept with the chat's wake-up details)
        let desktop = false;
        try { desktop = JSON.parse((await redis.get(`chatwake:meta:${sessionId}`)) || "{}").clientApp === "desktop"; } catch { /* website */ }

        const { data: session } = await primarySupabaseClient
            .from('ai_chat_sessions')
            .select('long_term_memory')
            .eq('id', sessionId)
            .single();
        const previous = session?.long_term_memory || "";
        // An older summary without the header covered everything up to the previous 8-message mark.
        const covered = previous ? (memoryCoverage(previous) ?? Math.max(0, total - MEMORY_EVERY)) : 0;
        const newMessages = await messagesFrom(Math.min(covered, total));
        if (newMessages.length === 0) return false;

        // Share Grid chats: each user message says who sent it ("USER (Rahul)"), so the summary keeps who said what
        // (messages from before the chat was shared are the owner's)
        const { gridLabelMap } = await import('./ai-chat-grid.service.js');
        const grid = await gridLabelMap(sessionId);
        const who = (m) => {
            if (!grid || m.role !== 'user') return '';
            const email = String(m.sender_email || '').toLowerCase() || grid.owner;
            return ` (${grid.labels[email] || email})`;
        };
        const input = [
            `PREVIOUS MEMORY:\n${previous ? memoryText(previous) : "(empty)"}`,
            `NEW MESSAGES (${covered + 1} to ${total}):`,
            ...newMessages.map((m, i) => `[${covered + i + 1}] ${String(m.role).toUpperCase()}${who(m)}: ${plainMessageText(m.content, desktop).slice(0, desktop ? DESKTOP_MEMORY_MESSAGE_CHARS : MEMORY_MESSAGE_CHARS)}`),
            // Share Grid: several people use this chat, so facts are kept per person
            ...(grid ? [`NOTE: This chat is shared by ${grid.members.length} people: ${Object.values(grid.labels).join(", ")}. Write the User facts separately for each person, under their name, so one person's facts and preferences are never applied to another.`] : [])
        ].join("\n\n");

        console.log(`[Memory Agent] Updating memory for session ${sessionId} (messages ${covered + 1}-${total})...`);
        // Gemini first; Claude Haiku when Gemini fails or can't be used; DeepSeek Flash only when both wrote nothing
        let summary = "";
        let usedModel = MEMORY_GEMINI_MODEL;
        let claudeAsked = false; // (Gemini's request already hands a failed summary to Claude Haiku)
        try {
            const { geminiEnabled } = await import('./gemini.service.js');
            if (geminiEnabled()) {
                claudeAsked = true;
                const written = await summarizeWithGemini(input, desktop);
                summary = written.summary;
                usedModel = written.model;
            }
        } catch (e) {
            console.warn(`[Memory Agent] Gemini failed, and Claude Haiku after it: ${e.message}`);
        }
        if (!summary && !claudeAsked) {
            // (no Google Cloud key: Claude Haiku writes it, as it did from 1 December 2026)
            usedModel = MEMORY_HAIKU_MODEL;
            try {
                summary = await summarizeWithHaiku(input, desktop);
            } catch (e) {
                console.warn(`[Memory Agent] Claude Haiku failed, using DeepSeek Flash: ${e.message}`);
            }
        }
        if (!summary) {
            usedModel = MEMORY_FLASH_MODEL;
            summary = await summarizeWithFlash(input, desktop);
        }
        if (!summary) throw new Error("empty summary");

        const { error: updateErr } = await primarySupabaseClient
            .from('ai_chat_sessions')
            .update({ long_term_memory: `[Summary of messages 1-${total}]\n${summary}` })
            .eq('id', sessionId);
        forgetSession(sessionId);

        if (updateErr) {
            console.error("[Memory Agent] Error saving to DB:", updateErr);
            return false;
        }
        console.log(`[Memory Agent] saved condensed memory for session ${sessionId} (1-${total}, ${usedModel})`);
        return true;
    } catch (error) {
        console.error("[Memory Agent] Failed:", error);
        return false;
    } finally {
        if (redis && lockKey) redis.del(lockKey).catch(() => {});
    }
}

/**
 * Whether the chat's summary already covers every message saved so far: the number of the newest message it covers,
 * or null when it is behind (or there is no summary, or the count could not be read). Asked when a compaction was
 * wanted and triggerMemoryAgent wrote nothing: with the summary already up to date the chat can be compacted on the
 * summary it has (utils/chat-compaction.js).
 */
export async function memoryUpToDate(sessionId) {
    if (!sessionId) return null;
    try {
        const [{ count, error }, { data: session }] = await Promise.all([
            primarySupabaseClient.from('ai_chat_messages').select('id', { count: 'exact', head: true }).eq('session_id', sessionId),
            primarySupabaseClient.from('ai_chat_sessions').select('long_term_memory').eq('id', sessionId).single(),
        ]);
        if (error || typeof count !== 'number' || !session?.long_term_memory) return null;
        const covered = memoryCoverage(session.long_term_memory);
        // (a message being saved at this moment, the one that asked, may not be in the summary yet: one behind is up to date)
        return covered !== null && covered >= count - 1 ? covered : null;
    } catch {
        return null;
    }
}

/**
 * Retrieves all non-incognito sessions for a user.
 */
export async function getSessions(userEmail) {
    // Only what the chat list needs (sidebar + search palette); the big columns (memory summary etc.) stay in the DB.
    // The database sends at most 1000 rows per request, so read in pages: with more chats than that, the oldest
    // ones silently dropped off the list and looked deleted. Small columns only, and a page cap as a brake.
    const PAGE = 1000, MAX_PAGES = 10;
    const all = [];
    for (let page = 0; page < MAX_PAGES; page++) {
        const { data, error } = await primarySupabaseClient
            .from('ai_chat_sessions')
            .select('id, title, created_at, pinned')
            .eq('user_email', userEmail)
            .eq('is_incognito', false)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(page * PAGE, page * PAGE + PAGE - 1);

        if (error) {
            console.error("Error fetching AI chat sessions:", error);
            throw error;
        }
        all.push(...(data || []));
        if (!data || data.length < PAGE) break;
    }

    // (titles saved before 2026-12-06 may still carry Markdown marks: shown clean in every app)
    return withCleanTitles(all);
}

/** How many messages a chat has: the database counts them, nothing is downloaded. */
export async function getSessionMessageCount(sessionId) {
    const { count, error } = await primarySupabaseClient
        .from('ai_chat_messages')
        .select('id', { count: 'exact', head: true })
        .eq('session_id', sessionId);
    if (error) throw error;
    return count || 0;
}

// A chat's saved messages, kept in Redis so the database does not send the whole chat again every time it is read.
// Every read of a chat (opening it, the app reading it again after each answer, a share link) downloaded every
// message with all its steps, and all of what Supabase sends out is these reads (its usage page, 2026-12-02:
// PostgREST egress 100%, 5.69 GB of the free plan's 5 GB in 15 days). Now a read asks the database only how many
// messages the chat has and which one is the last (a few bytes), and downloads only the messages Redis does not
// have yet. Checked on every read, so a copy that no longer matches the database is never served:
//   - same number of messages and the same last message: the copy is the chat;
//   - more messages, and the copy's last message is still at its place: only the new ones are read and added;
//   - anything else (a message deleted, the copy lost): the whole chat is read again.
// Code that changes a saved message in place calls forgetSessionMessages. CHAT_ROWS_CACHE=off reads the database
// every time, as before.
const ROWS_TTL_S = 30 * 60;
const ROWS_PAGE = 1000; // (the database sends at most this many rows per request)
const rowsKey = (sessionId) => `ai:chat:rows:${sessionId}`;
// Adds the new messages only while the copy still has the length it was read at (two reads at once add them once)
const ROWS_ADD_IF_LENGTH = "if redis.call('LLEN', KEYS[1]) == tonumber(ARGV[1]) then for i = 3, #ARGV do redis.call('RPUSH', KEYS[1], ARGV[i]) end redis.call('EXPIRE', KEYS[1], ARGV[2]) return 1 else return 0 end";

const messagesInOrder = (sessionId, columns, options) => primarySupabaseClient
    .from('ai_chat_messages')
    .select(columns, options)
    .eq('session_id', sessionId);

/** Every message of a chat straight from the database, oldest first. */
async function readAllMessages(sessionId) {
    const all = [];
    for (let page = 0; page < 50; page++) {
        const { data, error } = await messagesInOrder(sessionId, '*')
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(page * ROWS_PAGE, page * ROWS_PAGE + ROWS_PAGE - 1);
        if (error) {
            console.error("Error fetching AI chat messages:", error);
            throw error;
        }
        all.push(...(data || []));
        if (!data || data.length < ROWS_PAGE) break;
    }
    return all;
}

/** The copy of a chat's messages in Redis is dropped (a saved message was changed in place, or the chat deleted). */
export async function forgetSessionMessages(sessionId) {
    if (!sessionId) return;
    try { await (await import('../config/redis.js')).default.del(rowsKey(sessionId)); } catch { /* it runs out by itself */ }
}

/**
 * Retrieves all messages for a given session.
 */
export async function getSessionMessages(sessionId) {
    if (!sessionId || process.env.CHAT_ROWS_CACHE === "off") return readAllMessages(sessionId);
    let rows = null;
    try {
        const redis = (await import('../config/redis.js')).default;
        const key = rowsKey(sessionId);
        // What the database has now: how many messages, and the last one's id
        const { data: lastRows, count, error } = await messagesInOrder(sessionId, 'id', { count: 'exact' })
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .limit(1);
        if (error || typeof count !== 'number') throw error || new Error("the chat's messages could not be counted");
        const lastId = lastRows?.[0]?.id ?? null;
        if (count === 0) { await redis.del(key); return []; }
        const kept = (await redis.lrange(key, 0, -1)).map((item) => JSON.parse(item));
        const keptLastId = kept.length ? kept[kept.length - 1]?.id ?? null : null;
        if (kept.length === count && keptLastId === lastId) {
            redis.expire(key, ROWS_TTL_S).catch(() => {});
            return kept;
        }
        if (kept.length > 0 && kept.length < count && count - kept.length <= ROWS_PAGE) {
            // More messages than the copy has: is the copy's last message still at its place, and what came after it?
            const [place, added] = await Promise.all([
                messagesInOrder(sessionId, 'id').order('created_at', { ascending: true }).order('id', { ascending: true }).range(kept.length - 1, kept.length - 1),
                messagesInOrder(sessionId, '*').order('created_at', { ascending: true }).order('id', { ascending: true }).range(kept.length, count - 1),
            ]);
            const fresh = added.data || [];
            const fits = !place.error && !added.error && place.data?.[0]?.id === keptLastId
                && fresh.length === count - kept.length && fresh[fresh.length - 1]?.id === lastId;
            if (fits) {
                await redis.eval(ROWS_ADD_IF_LENGTH, 1, key, kept.length, ROWS_TTL_S, ...fresh.map((row) => JSON.stringify(row)));
                return [...kept, ...fresh];
            }
        }
        // The copy is not there or no longer matches: the whole chat, and a new copy
        rows = await readAllMessages(sessionId);
        const copy = redis.multi().del(key);
        for (let i = 0; i < rows.length; i += 200) copy.rpush(key, ...rows.slice(i, i + 200).map((row) => JSON.stringify(row)));
        if (rows.length) copy.expire(key, ROWS_TTL_S);
        await copy.exec();
        return rows;
    } catch (err) {
        // Redis or the count did not answer: the chat straight from the database, as before
        if (rows) return rows;
        console.warn(`[chat rows] reading the chat without its copy: ${err?.message || err}`);
        return readAllMessages(sessionId);
    }
}

/**
 * Deletes a chat session and its messages.
 */
export async function deleteSession(sessionId) {
    if (!sessionId) return null;

    // Whose chat it is and when it was started, read before it goes: a deleted chat still counts as a chat the person
    // started (owner, 2026-12-04; chatsStartedSince above). A row that cannot be read never stops the delete.
    const started = await getSessionById(sessionId).catch(() => null);

    // Messages cascade delete if foreign key is set up, but let's delete messages first just in case
    await primarySupabaseClient.from('ai_chat_messages').delete().eq('session_id', sessionId);
    await forgetSessionMessages(sessionId);

    // The mark is written just before the chat's row goes, never after: a chat started in the moment between the two
    // would be counted without this one. When the row then cannot be deleted, the mark is taken back, so the chat is
    // not counted twice.
    const marked = await noteChatLeft(started);
    let error;
    try {
        ({ error } = await primarySupabaseClient
            .from('ai_chat_sessions')
            .delete()
            .eq('id', sessionId));
    } catch (e) {
        error = e;
    }
    forgetSession(sessionId);

    if (error) {
        await forgetChatLeft(marked);
        console.error("Error deleting AI chat session:", error);
        throw error;
    }
    return true;
}

/**
 * Updates the pinned status of a chat session.
 */
export async function updateSessionPinned(sessionId, pinned) {
    if (!sessionId) return null;

    const { data, error } = await primarySupabaseClient
        .from('ai_chat_sessions')
        .update({ pinned })
        .eq('id', sessionId)
        .select()
        .single();
    forgetSession(sessionId);

    if (error) {
        console.error("Error updating AI chat session pinned status:", error);
        throw error;
    }
    return data;
}

/**
 * Retrieves a single session by ID.
 */
// A chat's row is read at the start of every answer (ownership, ended, summary). It is kept in this process for a
// few seconds, so the next message of the same chat doesn't wait on the database for it again (answers must start at
// once, owner 2026-11-09). Code that changes the row calls forgetSession first.
const sessionRows = new Map(); // sessionId -> { at, promise }
const SESSION_ROW_MS = 30000; // (every writer of the row calls forgetSession, so a change is seen at once)
export function forgetSession(sessionId) { sessionRows.delete(String(sessionId)); }
export async function getSessionById(sessionId) {
    const key = String(sessionId);
    const kept = sessionRows.get(key);
    if (kept && Date.now() - kept.at < SESSION_ROW_MS) return kept.promise;
    const promise = readSessionRow(sessionId);
    sessionRows.set(key, { at: Date.now(), promise });
    promise.then((row) => { if (!row) sessionRows.delete(key); }, () => sessionRows.delete(key));
    if (sessionRows.size > 5000) sessionRows.clear();
    return promise;
}
async function readSessionRow(sessionId) {
    const { data, error } = await primarySupabaseClient
        .from('ai_chat_sessions')
        .select('*')
        .eq('id', sessionId)
        .single();

    if (error) {
        console.error("Error fetching session:", error);
        return null; // Might not exist
    }
    return data && typeof data.title === "string" ? { ...data, title: cleanChatTitle(data.title) } : data;
}

// ─────────────────────────────────────────────────
// PUBLIC CHAT SHARING
// ─────────────────────────────────────────────────

import crypto from 'crypto';

/**
 * Generates a short, URL-safe share ID (10 chars).
 */
function generateShareId() {
    return crypto.randomBytes(8).toString('base64url').slice(0, 10);
}

/**
 * Creates a public snapshot of a chat session for sharing.
 * Stores a frozen copy of all messages so the shared link remains valid
 * even if the original session is later edited or deleted.
 */
export async function createSharedSnapshot(sessionId, userEmail, userName, title, messages, providedShareId = null) {
    const shareId = providedShareId || generateShareId();

    const { data, error } = await primarySupabaseClient
        .from('shared_chat_snapshots')
        .insert([{
            share_id: shareId,
            original_session_id: sessionId,
            user_email: userEmail,
            user_name: userName || userEmail.split('@')[0],
            title,
            messages: JSON.stringify(messages),
        }])
        .select()
        .single();

    if (error) {
        console.error("[Share] Error creating shared snapshot:", error);
        throw error;
    }

    console.info(`[Share] ✅ Created public share ${shareId} for session ${sessionId} by ${userEmail}`);
    return data;
}

/**
 * Retrieves a shared chat snapshot by its public share ID.
 * No authentication required — this is a public endpoint.
 */
/**
 * The read-only share links this person made of one chat: how many there are, and turning them all off (owner,
 * 2026-11-28: a share link could not be turned off anywhere). Only the links this email made are counted or deleted.
 */
export async function countSharedSnapshots(sessionId, userEmail) {
    const { count, error } = await primarySupabaseClient
        .from('shared_chat_snapshots')
        .select('share_id', { count: 'exact', head: true })
        .eq('original_session_id', sessionId)
        .eq('user_email', userEmail);
    if (error) throw error;
    return count || 0;
}

export async function deleteSharedSnapshots(sessionId, userEmail) {
    const { data, error } = await primarySupabaseClient
        .from('shared_chat_snapshots')
        .delete()
        .eq('original_session_id', sessionId)
        .eq('user_email', userEmail)
        .select('share_id');
    if (error) throw error;
    return (data || []).length;
}

export async function getSharedSnapshot(shareId) {
    const { data, error } = await primarySupabaseClient
        .from('shared_chat_snapshots')
        .select('*')
        .eq('share_id', shareId)
        .single();

    if (error) {
        console.warn(`[Share] Snapshot not found for shareId: ${shareId}`);
        return null;
    }

    return data;
}

/**
 * Retrieves all AI generated images for a user across all non-incognito sessions.
 */
export async function getUserGeneratedImages(userEmail) {
    const { data: sessions, error: sessionsError } = await primarySupabaseClient
        .from('ai_chat_sessions')
        .select('id')
        .eq('user_email', userEmail)
        .eq('is_incognito', false);

    if (sessionsError) {
        console.error("Error fetching sessions for images:", sessionsError);
        throw sessionsError;
    }

    if (!sessions || sessions.length === 0) return [];

    const sessionIds = sessions.map(s => s.id);
    const images = [];
    
    // Chunk sessionIds to prevent HeadersOverflowError (fetch failed) on huge GET requests
    const CHUNK_SIZE = 50;
    for (let i = 0; i < sessionIds.length; i += CHUNK_SIZE) {
        const chunk = sessionIds.slice(i, i + CHUNK_SIZE);
        
        const { data: messages, error: messagesError } = await primarySupabaseClient
            .from('ai_chat_messages')
            .select('*')
            .in('session_id', chunk)
            .like('content', '%[IMAGE_GENERATION_COMPLETE:%')
            .order('created_at', { ascending: false });

        if (messagesError) {
            console.error("Error fetching image messages chunk:", messagesError);
            throw messagesError;
        }

        for (const msg of messages) {
            const content = msg.content;
            const match = content.match(/\[IMAGE_GENERATION_COMPLETE:\s*(.*?)\s*[|:]\s*(.*?)\]/);
            if (match) {
                images.push({
                    id: msg.id,
                    prompt: match[1].trim(),
                    url: match[2].trim(),
                    createdAt: msg.created_at,
                    sessionId: msg.session_id
                });
            }
        }
    }

    // Sort images globally since we fetched in chunks
    images.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    // Deduplicate images by URL (in case the AI repeated the string in later messages)
    const uniqueImages = [];
    const seenUrls = new Set();
    for (const img of images) {
        if (!seenUrls.has(img.url)) {
            seenUrls.add(img.url);
            uniqueImages.push(img);
        }
    }

    return uniqueImages;
}
