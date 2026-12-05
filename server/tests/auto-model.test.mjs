// Which model Auto answers with (utils/auto-model.js): an easy message is DeepSeek V4.1 Flash's, a difficult one is
// Ergo 1.0's, and a message with a picture stays DeepSeek's because Ergo reads no pictures
import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTO_HARD_MODEL, isHardMessage, carriesPicture, autoHardModelFor } from "../src/utils/auto-model.js";

const on = { routing: undefined };

test("Auto's model for a difficult message is Ergo 1.0", () => {
    assert.equal(AUTO_HARD_MODEL, "ergo-1.0");
});

test("an easy message: short, simple, no file", () => {
    for (const q of ["hi", "hello again", "how are you", "thanks a lot", "good morning", "what is your name"]) {
        assert.equal(isHardMessage({ question: q }, on), false, q);
        assert.equal(autoHardModelFor({ question: q }, on), null, q);
    }
});

test("a difficult message: a task word, a long message, code, many lines, a file, a system or scheduled message, no words", () => {
    const hard = [
        { question: "write a C++ program for a queue" },
        { question: "explain how a linked list works" },
        { question: "how do I deploy this" },
        { question: "x".repeat(161) },
        { question: "look:\n```\nint a;\n```" },
        { question: "one\ntwo\nthree\nfour" },
        { question: "see this", fileUrls: ["https://cdn.example.com/notes.pdf"] },
        { question: "[SYSTEM] a scheduled task is due" },
        { question: "hi", scheduleContext: { id: "1" } },
        { question: "" },
    ];
    for (const body of hard) assert.equal(isHardMessage(body, on), true, JSON.stringify(body).slice(0, 60));
    // (each of them is Ergo's, as long as it carries no picture)
    for (const body of hard) assert.equal(autoHardModelFor(body, on), "ergo-1.0", JSON.stringify(body).slice(0, 60));
});

test("AI_FLASH_ROUTING=off makes every message difficult", () => {
    assert.equal(isHardMessage({ question: "hi" }, { routing: "off" }), true);
    assert.equal(autoHardModelFor({ question: "hi" }, { routing: "off" }), "ergo-1.0");
});

test("a message with a picture stays DeepSeek's: Ergo reads no pictures", () => {
    const withPicture = [
        [{ question: "explain this", attachments: [{ name: "shot.png", url: "https://cdn.example.com/a/1", mimeType: "image/png" }] }, []],
        [{ question: "explain this", attachments: [{ name: "photo.JPG", url: "https://cdn.example.com/a/2" }] }, []],
        [{ question: "explain this", fileUrls: ["https://cdn.example.com/a/pic.webp?x=1"] }, []],
        // (a picture the desktop app sent inside the request: taken out of the body before this is asked)
        [{ question: "explain this", attachments: [{ name: "pasted", url: "[image 1]" }] }, [{ id: "1", mimeType: "image/png" }]],
    ];
    for (const [body, inlineImages] of withPicture) {
        assert.equal(carriesPicture(body, inlineImages), true);
        assert.equal(isHardMessage(body, on), true);
        assert.equal(autoHardModelFor(body, { inlineImages }), null);
    }
    // (a file that is not a picture is Ergo's: it reads text)
    const pdf = { question: "summarize this", attachments: [{ name: "report.pdf", url: "https://cdn.example.com/report.pdf", mimeType: "application/pdf" }] };
    assert.equal(carriesPicture(pdf), false);
    assert.equal(autoHardModelFor(pdf, on), "ergo-1.0");
    assert.equal(carriesPicture({}), false);
    assert.equal(carriesPicture(undefined), false);
});

test("while Ergo can't be used, DeepSeek answers the difficult message too", () => {
    assert.equal(autoHardModelFor({ question: "write a report on sales" }, { usable: false }), null);
});
