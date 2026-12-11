// generate_image over MCP (review of 4c9fbdbff, 2026-12-11): the shared eligibility check on both ways in (the
// route's controller and the MCP handler), the plan's quota refusals, the gallery chat (one per account, also when
// two first pictures come at once, never an empty one), a truthful "saved in the Library", and the bounded read-back
// of the picture. The MCP handler gets fake database / controller / network parts (deps); the shared check reads the
// feature switches from a fake FeatureFlag collection. The controller is checked from its source, as the other tests
// here do (loading it starts the whole app's timers and connections, and the test process would not end).
// Run: node --test tests/mcp/*.test.mjs
import "./_helpers.mjs";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

import { readFileSync } from "node:fs";

let extra, elig, flags, FeatureFlag, mongoose;
const OFF = new Set();
before(async () => {
    mongoose = (await import("mongoose")).default;
    extra = await import("../../src/mcp/mcp-extra-tools.js");
    elig = await import("../../src/services/image-eligibility.js");
    flags = await import("../../src/services/feature-flag.service.js");
    FeatureFlag = (await import("../../src/models/FeatureFlag.js")).default;
    // The switches come from this fake collection (offFeatures reads only with a connected database)
    Object.defineProperty(mongoose.connection, "readyState", { get: () => 1, configurable: true });
    const rows = () => [...OFF].map((key) => ({ key, isEnabled: false }));
    FeatureFlag.find = () => { const q = { select: () => q, lean: () => q, maxTimeMS: () => q, exec: async () => rows() }; return q; };
});
after(() => { OFF.clear(); flags.forgetFeatureFlags(); });
const setOff = (...keys) => { OFF.clear(); keys.forEach((k) => OFF.add(k)); flags.forgetFeatureFlags(); };

const USER = { _id: "64b000000000000000000001", email: "t@school.edu", role: "student", status: "active" };
// A chat.classgrid.in sign-up that stopped before the WhatsApp step (utils/chat-onboarding.js needsChatOnboarding)
const UNFINISHED = { _id: "64b000000000000000000002", email: "new@gmail.com", role: "user", organization_id: "6ac4b95e0f8a97f45e98b0ff", metadata: {} };
const URL_OK = "https://cdn.example/ai-generated/image-1.png";

// Fake parts for generateImageForMcp, with a call log. store: the ai_chat_sessions rows by id.
function fakes(over = {}) {
    const calls = { generate: 0, newChat: 0, create: 0, save: [], fetch: 0 };
    const store = over.store || new Map();
    const d = {
        loadUser: async () => over.user || USER,
        refusal: async () => null,
        findGallery: async (id) => store.get(id) || null,
        newChatAllowed: async () => { calls.newChat++; return { ok: true }; },
        createGallery: async (id, email) => {
            calls.create++;
            await new Promise((r) => setTimeout(r, 5)); // (the two first pictures overlap here)
            if (!store.has(id)) store.set(id, { id, user_email: email }); // insert that ignores a duplicate id
            return store.get(id);
        },
        generate: async () => { calls.generate++; return { status: 200, body: { imageUrl: URL_OK, aspectRatio: "1:1", resolution: "1K" } }; },
        saveImage: async (chatId, prompt, url) => { calls.save.push({ chatId, prompt, url }); },
        touch: () => {},
        fetchImage: async () => { calls.fetch++; return { data: Buffer.from("png").toString("base64"), mimeType: "image/png", bytes: 3 }; },
        ...over.deps,
    };
    return { d, calls, store };
}
const run = (d, args = { prompt: "a red kite over a beach" }) => extra.generateImageForMcp({ userId: USER._id }, args, d);
const textOf = (r) => r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");

describe("the shared eligibility check", () => {
    test("image making switched off, an unfinished sign-up, and the extension / support exceptions", async () => {
        const off = new Set(["image_generation"]);
        const r = await elig.imageGenerationRefusal(USER, { off });
        assert.equal(r.status, 423);
        assert.equal(r.body.code, "feature_off");
        assert.match(r.body.error, /Image making is turned off/);
        const o = await elig.imageGenerationRefusal(UNFINISHED, { off: new Set() });
        assert.deepEqual([o.status, o.body.code], [403, "CHAT_ONBOARDING_REQUIRED"]);
        assert.equal(await elig.imageGenerationRefusal(UNFINISHED, { off: new Set(), editorClient: true }), null);
        assert.equal(await elig.imageGenerationRefusal(UNFINISHED, { off: new Set(), isImpersonating: true }), null);
        assert.equal(await elig.imageGenerationRefusal(USER, { off: new Set() }), null);
    });
    test("with no switches given it reads the feature flags", async () => {
        setOff("image_generation");
        assert.equal((await elig.imageGenerationRefusal(USER)).status, 423);
        setOff();
        assert.equal(await elig.imageGenerationRefusal(USER), null);
    });
});

describe("both ways in refuse before any slot, credit or chat is taken", () => {
    test("the route's controller (generateImage) asks the shared check first, before the chat rule, the account and the slot", () => {
        const src = readFileSync(new URL("../../src/controllers/ai-chat.controller.js", import.meta.url), "utf8");
        const start = src.indexOf("export const generateImage = async (req, res) => {");
        const end = src.indexOf("export const getMyGeneratedImages", start);
        assert.ok(start > 0 && end > start);
        const fn = src.slice(start, end);
        const at = (s) => { const i = fn.indexOf(s); assert.ok(i > 0, s); return i; };
        assert.match(src, /import \{ imageGenerationRefusal \} from "\.\.\/services\/image-eligibility\.js";/);
        const check = at("await imageGenerationRefusal(req.user, { editorClient: req.editorClient === true, isImpersonating: req.isImpersonating === true })");
        assert.ok(at("if (imageRefusal) return res.status(imageRefusal.status).json(imageRefusal.body);") > check);
        assert.ok(check < at("newChatAllowed(req.user, userEmail)"), "before the new-chat rule");
        assert.ok(check < at("authUserForImage = await User.findById(req.user._id)"), "before the account is read");
        assert.ok(check < at("ai_image_free_weekly_used: { $add"), "before a picture slot is taken");
        assert.ok(check < at("hasEnoughTokens("), "before the credits are checked");
    });
    test("the MCP handler with the switch off: nothing generated, no chat asked for or made", async () => {
        setOff("image_generation");
        try {
            const { d, calls } = fakes({ deps: { refusal: (u) => elig.imageGenerationRefusal(u) } });
            let galleryRead = 0;
            const find = d.findGallery;
            d.findGallery = async (id) => { galleryRead++; return find(id); };
            const r = await run(d);
            assert.match(r.error, /Image making is turned off/);
            assert.deepEqual([calls.generate, calls.newChat, calls.create, calls.save.length, galleryRead], [0, 0, 0, 0, 0]);
        } finally { setOff(); }
    });
    test("the MCP handler for an unfinished sign-up is refused the same way", async () => {
        const { d, calls } = fakes({ user: UNFINISHED, deps: { refusal: (u) => elig.imageGenerationRefusal(u) } });
        const r = await run(d);
        assert.match(r.error, /finish signing up/);
        assert.equal(calls.generate, 0);
    });
});

describe("the MCP dispatch", () => {
    test("generate_image goes through handleRemoteToolCall; a bad prompt is refused before anything is loaded", async () => {
        const r = await extra.handleRemoteToolCall("generate_image", { prompt: "  " }, { userId: USER._id });
        assert.equal(r.isError, true);
        assert.match(r.content[0].text, /prompt is required/);
        const long = await extra.handleRemoteToolCall("generate_image", { prompt: "x".repeat(4001) }, { userId: USER._id });
        assert.match(long.content[0].text, /too long/);
    });
});

describe("quota and plan refusals", () => {
    test("the weekly image limit: the controller's words come back, and no gallery chat is made", async () => {
        const limit = { status: 403, body: { code: "IMAGE_LIMIT_REACHED", limit: 5, error: "Image generation limit reached: you've used all 5 images for this period." } };
        const { d, calls, store } = fakes({ deps: { generate: async () => { calls.generate++; return limit; } } });
        const r = await run(d);
        assert.match(r.error, /used all 5 images/);
        assert.deepEqual([calls.generate, calls.create, calls.save.length, store.size], [1, 0, 0, 0]);
    });
    test("usage used up", async () => {
        const { d, calls } = fakes({ deps: { generate: async () => ({ status: 429, body: { error: "ai_quota_exceeded", resetDate: "2026-12-14T00:00:00.000Z" } }) } });
        const r = await run(d);
        assert.match(r.error, /used up until Mon, 14 Dec 2026/);
        assert.equal(calls.create, 0);
    });
    test("the plan's new-chat limit is asked before the picture when the gallery does not exist yet", async () => {
        const { d, calls } = fakes({ deps: { newChatAllowed: async () => { calls.newChat++; return { ok: false, refusal: { error: "You've started all 3 new chats your Free plan allows per week." } }; } } });
        const r = await run(d);
        assert.match(r.error, /all 3 new chats/);
        assert.deepEqual([calls.newChat, calls.generate, calls.create], [1, 0, 0]);
    });
    test("an existing gallery is not a new chat: the rule is not asked", async () => {
        const store = new Map([[extra.imageGalleryChatId(USER._id), { id: extra.imageGalleryChatId(USER._id), user_email: USER.email }]]);
        const { d, calls } = fakes({ store, deps: { newChatAllowed: async () => { calls.newChat++; return { ok: false, refusal: { error: "no" } }; } } });
        const r = await run(d);
        assert.equal(r.saved, true);
        assert.deepEqual([calls.newChat, calls.generate, calls.create, calls.save.length], [0, 1, 0, 1]);
    });
    test("the controller is asked to save nothing itself (the handler saves) but still counts the picture", async () => {
        let body = null;
        const { d } = fakes({ deps: { generate: async (u, b) => { body = b; return { status: 200, body: { imageUrl: URL_OK } }; } } });
        await run(d, { prompt: "x", aspect_ratio: "16:9", resolution: "2K" });
        assert.deepEqual(body, { prompt: "x", aspectRatio: "16:9", resolution: "2K", isInternalCall: true, isIncognito: false });
        assert.equal("sessionId" in body, false);
    });
});

describe("the gallery chat", () => {
    test("one fixed UUID per account", () => {
        const a = extra.imageGalleryChatId(USER._id);
        assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        assert.equal(extra.imageGalleryChatId(USER._id), a);
        assert.notEqual(extra.imageGalleryChatId("64b000000000000000000009"), a);
    });
    test("two first pictures at once make ONE chat, and both are saved in it", async () => {
        const { d, calls, store } = fakes();
        const [a, b] = await Promise.all([run(d, { prompt: "first" }), run(d, { prompt: "second" })]);
        assert.equal(store.size, 1);
        const id = extra.imageGalleryChatId(USER._id);
        assert.ok(store.has(id));
        assert.deepEqual([a.saved, b.saved], [true, true]);
        assert.deepEqual(calls.save.map((s) => s.chatId), [id, id]);
        assert.equal(calls.newChat, 2, "each asked the rule before its picture");
    });
    test("the Library marker keeps the link readable when the prompt has ':' or ']'", () => {
        const m = extra.galleryMarker("logo: \"CG\" [blue] | flat", URL_OK);
        const match = m.match(/\[IMAGE_GENERATION_COMPLETE:\s*(.*?)\s*[|:]\s*(.*?)\]/); // ai-chat.service.js getUserGeneratedImages
        assert.equal(match[2], URL_OK);
    });
});

describe("saved in the Library only when it was", () => {
    test("saved: the answer says so", async () => {
        const { d } = fakes();
        const r = await run(d);
        assert.equal(r.saved, true);
        assert.match(textOf(r), /It is saved in the user's Classgrid Library/);
    });
    test("the save fails: the link comes back, the answer says it was NOT saved", async () => {
        const { d } = fakes({ deps: { saveImage: async () => { throw new Error("db down"); } } });
        const r = await run(d);
        assert.equal(r.saved, false);
        assert.match(textOf(r), new RegExp(`Image ready: ${URL_OK.replace(/[.]/g, "\\.")}`));
        assert.match(textOf(r), /NOT saved .*saving it failed/);
        assert.doesNotMatch(textOf(r), /It is saved/);
    });
    test("the gallery cannot be made: not saved, not claimed", async () => {
        const { d } = fakes({ deps: { createGallery: async () => { throw new Error("insert refused"); } } });
        const r = await run(d);
        assert.equal(r.saved, false);
        assert.match(textOf(r), /NOT saved/);
    });
    test("a row with the gallery's id that is not this account's is never written to", async () => {
        const id = extra.imageGalleryChatId(USER._id);
        const store = new Map([[id, { id, user_email: "someone@else.in" }]]);
        const { d, calls } = fakes({ store });
        const r = await run(d);
        assert.equal(r.saved, false);
        assert.equal(calls.save.length, 0);
    });
    test("the gallery went away during the picture and the new-chat limit is now reached: not saved, said why", async () => {
        const id = extra.imageGalleryChatId(USER._id);
        const store = new Map([[id, { id, user_email: USER.email }]]);
        const { d, calls } = fakes({ store, deps: {
            generate: async () => { store.clear(); return { status: 200, body: { imageUrl: URL_OK } }; },
            newChatAllowed: async () => { calls.newChat++; return { ok: false, refusal: { error: "limit" } }; },
        } });
        const r = await run(d);
        assert.equal(r.saved, false);
        assert.equal(calls.create, 0);
        assert.match(textOf(r), /new chats is used up/);
    });
});

describe("the picture's read-back is bounded", () => {
    const headers = (h) => ({ get: (k) => h[k.toLowerCase()] ?? null });
    test("a small picture comes back inline", async () => {
        const fetchImpl = async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });
        const r = await extra.readImageBounded(URL_OK, { fetchImpl });
        assert.deepEqual([r.mimeType, r.bytes, r.data], ["image/png", 3, Buffer.from([1, 2, 3]).toString("base64")]);
    });
    test("a declared size over the limit is not read at all", async () => {
        let readerAsked = 0;
        const fetchImpl = async () => ({ ok: true, headers: headers({ "content-type": "image/png", "content-length": String(50 * 1024 * 1024) }), body: { getReader: () => { readerAsked++; throw new Error("no"); } } });
        assert.deepEqual(await extra.readImageBounded(URL_OK, { fetchImpl }), { skipped: "size" });
        assert.equal(readerAsked, 0);
    });
    test("an undeclared body is stopped as soon as it passes the limit", async () => {
        let pulls = 0;
        const endless = new ReadableStream({ pull(c) { pulls++; c.enqueue(new Uint8Array(1024)); } });
        const fetchImpl = async () => new Response(endless, { headers: { "content-type": "image/png" } });
        assert.deepEqual(await extra.readImageBounded(URL_OK, { fetchImpl, maxBytes: 4096 }), { skipped: "size" });
        assert.ok(pulls <= 8, `read ${pulls} chunks of an endless body`);
    });
    test("a slow body is given up after the time limit", async () => {
        const fetchImpl = async (u, { signal }) => ({
            ok: true, headers: headers({ "content-type": "image/png" }),
            body: { getReader: () => ({ read: () => new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("aborted")))), cancel: async () => {} }) },
        });
        const t0 = Date.now();
        assert.deepEqual(await extra.readImageBounded(URL_OK, { fetchImpl, timeoutMs: 60 }), { skipped: "timeout" });
        assert.ok(Date.now() - t0 < 2000);
    });
    test("not a picture, or a failed answer: skipped", async () => {
        assert.deepEqual(await extra.readImageBounded(URL_OK, { fetchImpl: async () => new Response("<html>", { headers: { "content-type": "text/html" } }) }), { skipped: "type" });
        assert.deepEqual(await extra.readImageBounded(URL_OK, { fetchImpl: async () => new Response("", { status: 404 }) }), { skipped: "status" });
        assert.deepEqual(await extra.readImageBounded(URL_OK, { fetchImpl: async () => { throw new Error("dns"); } }), { skipped: "error" });
    });
    test("the handler gives the link only when the picture is skipped (and the image block when it is not)", async () => {
        const { d } = fakes({ deps: { fetchImage: async () => ({ skipped: "size" }) } });
        const r = await run(d);
        assert.equal(r.content.some((c) => c.type === "image"), false);
        assert.match(textOf(r), /Image ready: https:\/\/cdn\.example/);
        assert.match(textOf(r), /Show the user the link above/);
        const ok = await run(fakes().d);
        assert.equal(ok.content[0].type, "image");
        assert.doesNotMatch(textOf(ok), /Show the user the link above/);
        const thrown = await run(fakes({ deps: { fetchImage: () => { throw new Error("boom"); } } }).d);
        assert.match(textOf(thrown), /Show the user the link above/);
    });
});
