// A chat's title is plain words: no Markdown marks.
//
// A title is made from the question's first words or by the title model, and both can carry Markdown ("**up to").
// The lists that show titles (the website, the desktop app, the phone app, the extension) print them as they are,
// so the marks showed: owner, 2026-12-06, with a picture of a pinned chat called "Assuming you can spend **up":
// "it is just bold but it shows that". Only the marks go; the rest of the title is left as it was.
//
// Titles are cleaned where the server makes them and again where it hands them to an app, so a title saved before
// this is shown clean in every app without changing the app.

/** The title as plain words. A title that was only marks becomes "New chat"; no title stays no title. */
export function cleanChatTitle(title) {
    const given = String(title ?? "").replace(/\s+/g, " ").trim();
    if (!given) return "";
    const clean = given
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1") // a link or a picture: its words
        .replace(/[*`~]+/g, "") // bold, italics, code and strike-through marks
        .replace(/(^|\s)_+(?=\S)/g, "$1").replace(/(?<=\S)_+(?=\s|$)/g, "") // _italics_ and __bold__, not my_file
        .replace(/^(?:#{1,6}|>+|[-+])\s+/, "") // a heading, quote or list mark at the start
        .replace(/\s+/g, " ").trim();
    return clean || "New chat";
}

/** Rows of chats (anything with a title) with their titles cleaned; other fields are left as they are. */
export const withCleanTitles = (rows) => (rows || []).map((r) => (r && typeof r.title === "string" ? { ...r, title: cleanChatTitle(r.title) } : r));
