// Tools that join a chat part-way, for the Claude models (the model's prompt cache; owner, 2026-12-02: "check our
// whole caching... implement the strongest caching possible, it will save a lot of money").
//
// Claude reads a request in this order: the loaded tools, the system prompt, the conversation. Its prompt cache is
// a prefix match: whatever comes after the first changed byte is read again and paid in full (a cache write costs
// 25 to 40 times a cache read). The tools a chat had loaded followed its words: the first message about a PDF, a
// picture, an email or code put that group's tools at the FRONT of the request and that group's rules into the
// fixed system prompt, so everything behind them (the rest of the system prompt and the whole chat) was read from
// nothing: 90 of 699 answers within an hour of the last one on the same model read 0 from the cache, about 60,000
// tokens written each time (the usage log, 18 Nov to 2 Dec 2026).
//
// Now the front of a Claude request never follows the chat's words: it holds the always-loaded tools and the
// rules that go with them, the same for every chat of that kind, so a new chat reads it from the cache too. A
// group the chat needs is added INSIDE the conversation, at the message where it was first needed, as a system
// message with the group's rules and one tool_addition block per tool (the API's "mid-conversation tool changes":
// the tool is declared with defer_loading and switched on from that point). The conversation only ever grows, so
// nothing that was cached is thrown away. Checked against the real API on 2026-12-02 (Haiku, Sonnet and Opus 5.5):
// the model calls an added tool at once with no search step; a request repeated with its markers reads everything
// from the cache; a system message must be followed by an assistant message or end the conversation.
//
// Where a group's marker sits is kept per chat (Redis, anchorsKey): the place in the chat's stored history
// (ai-chat-history.service.js, a number that never changes for a message) of the user message it follows. Once the
// history window has moved past that message, the marker follows the first user message of the window.
//
// A group joins after the user message BEFORE the one that first needs it (joinAt), when the chat has one: the
// marker then sits in the middle of the conversation from its first request, in front of the last answer. The API
// reads a system message that ends the conversation differently from the same message in the middle (the real API,
// 2026-12-02: a marker cached at the end was not found again on the next message, and its tools and rules were
// written a second time). Only a chat's very first message has no earlier one: its groups follow it, at the end.

import { TOOL_GROUPS, promptBlocksForGroups } from "../services/ai-tool-groups.js";

export const anchorsKey = (sessionId) => `ai:groupsat:${sessionId}`;

const RANK = new Map(TOOL_GROUPS.map((g, i) => [g.id, i]));
const rank = (id) => (RANK.has(id) ? RANK.get(id) : 1e6);
const isPlace = (n) => Number.isInteger(n) && n >= 0;

/**
 * The chat's kept places, with a place for every group that has none yet: `joinAt`.
 * A place past the message being answered (the chat was cut back: an edited message) moves there too.
 * @param stored     what Redis holds: { groupId: place }
 * @param groupIds   the groups this answer shows as markers
 * @param currentAt  the place of the message being answered (not a number: nothing new is placed)
 * @param joinAt     where a group new to the chat joins: the place of the user message before the one being
 *                   answered (left out, or not a number: the message being answered)
 * @returns {{ anchors: Record<string, number>, changed: boolean }}
 */
export function anchorGroups({ stored, groupIds, currentAt, joinAt }) {
    const anchors = {};
    for (const [id, at] of Object.entries(stored && typeof stored === "object" ? stored : {})) if (isPlace(at)) anchors[id] = at;
    let changed = false;
    if (isPlace(currentAt)) {
        const join = isPlace(joinAt) && joinAt <= currentAt ? joinAt : currentAt;
        for (const id of groupIds || []) {
            if (!(id in anchors) || anchors[id] > currentAt) { anchors[id] = join; changed = true; }
        }
    }
    return { anchors, changed };
}

/**
 * Which user message each group's marker follows, in the order of the conversation.
 * @param messages   the conversation as the model gets it (system, user and assistant messages)
 * @param indexOf    (message) => its place in the stored history, or undefined (the message being answered, a note)
 * @param anchors    { groupId: place } (anchorGroups)
 * @param groupIds   the groups to show
 * @param currentAt  the place of the last user message when it is not from the history
 * @returns {Array<{ after: object, groupIds: string[] }>}
 */
export function placeMarkers({ messages, indexOf, anchors, groupIds, currentAt }) {
    const users = (messages || []).filter((m) => m && m.role === "user");
    if (!users.length || !groupIds || !groupIds.length) return [];
    const last = users[users.length - 1];
    const placeOf = (u) => {
        const i = indexOf ? indexOf(u) : undefined;
        return isPlace(i) ? i : u === last && isPlace(currentAt) ? currentAt : null;
    };
    const places = users.map(placeOf);
    const kept = anchors || {};
    const ordered = [...new Set(groupIds)].sort((a, b) => ((isPlace(kept[a]) ? kept[a] : Infinity) - (isPlace(kept[b]) ? kept[b] : Infinity)) || (rank(a) - rank(b)));
    const byUser = new Map();
    for (const id of ordered) {
        let target = last; // no place kept: with the message being answered
        if (isPlace(kept[id])) {
            target = null;
            users.forEach((u, k) => { if (places[k] !== null && places[k] <= kept[id]) target = u; });
            if (!target) target = users[0]; // the window has moved past it
        }
        if (!byUser.has(target)) byUser.set(target, []);
        byUser.get(target).push(id);
    }
    return users.filter((u) => byUser.has(u)).map((u) => ({ after: u, groupIds: byUser.get(u) }));
}

// A marker's words: a text in front of its tools and one behind them (services/llm-stream-anthropic.js
// toClaudeMessages puts a cache point on the first or the last, so there is always a text at both ends)
const markerTexts = (tools, rules) => (tools.length
    ? { head: `[Classgrid: more tools are loaded for this chat from here on: ${tools.join(", ")}.]`, tail: rules ? `Rules for the tools just loaded:\n${rules}` : "[These tools are ready to use.]" }
    : { head: `[Classgrid: more rules for your tools apply from here on.]\n\n${rules}`, tail: "" });

/**
 * What each marker says: the rules that start to apply with its groups (given what the front of the request and
 * the markers before it already cover) and the tools it switches on (each tool once).
 * @param placed        placeMarkers' result
 * @param headGroupIds  the groups whose tools and rules are in the front of the request
 * @param promptText    the whole prompt with its group blocks (ai-tool-groups.js promptBlock)
 * @param ctx           { isClaude, isStaff }
 * @param toolNamesOf   (groupId) => the tools that group switches on (the ones not loaded in the front)
 * @returns {Map<object, { head: string, tools: string[], tail: string }>} by the user message the marker follows
 */
export function markerContents({ placed, headGroupIds, promptText, ctx, toolNamesOf }) {
    const before = new Set(headGroupIds || []);
    const given = new Set();
    const out = new Map();
    for (const p of placed || []) {
        const rules = promptBlocksForGroups(promptText, p.groupIds, { ...ctx, activeGroups: before });
        const tools = [];
        for (const id of p.groupIds) {
            for (const name of toolNamesOf(id) || []) {
                if (given.has(name)) continue;
                given.add(name);
                tools.push(name);
            }
        }
        for (const id of p.groupIds) before.add(id);
        if (!tools.length && !rules) continue;
        out.set(p.after, { ...markerTexts(tools, rules), tools });
    }
    return out;
}
