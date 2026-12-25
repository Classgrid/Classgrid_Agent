// A chat's title is plain words: its Markdown marks go, nothing else changes (utils/chat-title.js).
//   - the owner's case, 2026-12-06: "Assuming you can spend **up" is shown and saved without the stars
//   - bold, italics, code, strike-through, links, a heading or list mark: only the words stay
//   - names with an underscore inside, numbers, punctuation and the dots of a long first question are left alone
//   - rows of chats come back with clean titles and everything else untouched
//   - the compaction line ends without dots (owner, the same day: "compact will not have dot")
import test from "node:test";
import assert from "node:assert/strict";
import { cleanChatTitle, withCleanTitles } from "../src/utils/chat-title.js";
import { COMPACTING_LABEL, compactedLine } from "../src/utils/chat-compaction.js";

test("the stars of a bold that was cut off are not part of a title", () => {
    assert.equal(cleanChatTitle("Assuming you can spend **up"), "Assuming you can spend up");
    assert.equal(cleanChatTitle("**Budget Plan**"), "Budget Plan");
    assert.equal(cleanChatTitle("*Budget* Plan"), "Budget Plan");
});

test("other Markdown marks go and their words stay", () => {
    assert.equal(cleanChatTitle("`npm run build` fails"), "npm run build fails");
    assert.equal(cleanChatTitle("~~Old~~ New Pricing"), "Old New Pricing");
    assert.equal(cleanChatTitle("__Bold__ and _soft_ words"), "Bold and soft words");
    assert.equal(cleanChatTitle("## Release Notes"), "Release Notes");
    assert.equal(cleanChatTitle("> Quoted Idea"), "Quoted Idea");
    assert.equal(cleanChatTitle("- First item"), "First item");
    assert.equal(cleanChatTitle("See [the docs](https://example.com/a) today"), "See the docs today");
});

test("everything that is not a Markdown mark is left exactly as it is", () => {
    for (const title of ["Phone Number Mismatch", "8086 Seven-Day Plan", "my_file.py error", "C++ vs Rust", "Q3 results (draft)", "What is 2 + 2?", "Dr. Rao's notes", "v1.0.122 release", "Make me a 7-day study plan for my Microprocesso...", "Costs:"]) {
        assert.equal(cleanChatTitle(title), title);
    }
});

test("a title that was only marks becomes New chat, and no title stays no title", () => {
    assert.equal(cleanChatTitle("***"), "New chat");
    assert.equal(cleanChatTitle(""), "");
    assert.equal(cleanChatTitle(null), "");
    assert.equal(cleanChatTitle("  spaced   out  "), "spaced out");
});

test("rows of chats come back with clean titles and everything else untouched", () => {
    const rows = [{ id: "1", title: "Assuming you can spend **up", pinned: true }, { id: "2", title: "Lone Hi", created_at: "x" }, { id: "3", title: null }];
    assert.deepEqual(withCleanTitles(rows), [{ id: "1", title: "Assuming you can spend up", pinned: true }, { id: "2", title: "Lone Hi", created_at: "x" }, { id: "3", title: null }]);
    assert.deepEqual(withCleanTitles(null), []);
});

test("the compaction line has no dots, while it works and when it is done", () => {
    assert.equal(COMPACTING_LABEL, "Compacting the chat");
    assert.doesNotMatch(COMPACTING_LABEL, /\.\.|…/);
    assert.doesNotMatch(compactedLine({ freed: 78052 }), /\.\.|…/);
    // (the apps show a status as this line when it starts with these words)
    assert.match(COMPACTING_LABEL, /^Compact(ing|ed) /);
});

test("a chat voice mode starts is named from the work asked for, never from the note for the AI in front of it", async () => {
    const { voiceWorkOf } = await import("../src/utils/chat-title.js");
    const note = "[SYSTEM: Work handed over by this chat's voice mode. The user asked for it out loud just now and is waiting: do it. A folder or path named below [like this] was not said by them.]";
    assert.equal(voiceWorkOf(`${note}\nThe user asked to check the project files.\nFind the folder structure.`), "The user asked to check the project files. Find the folder structure.");
    assert.equal(voiceWorkOf(`  ${note}\nOpen the side panel`), "Open the side panel");
    // (nothing after the note: there is no work to name the chat from)
    assert.equal(voiceWorkOf(note), "");
    // Any other message is not one of these: a typed one, another system note, nothing
    assert.equal(voiceWorkOf("check the project files"), null);
    assert.equal(voiceWorkOf("[SYSTEM: A background job ended.]\nDone"), null);
    assert.equal(voiceWorkOf(null), null);
});
