// A Library file's new name (owner, 2026-11-29: "it has no option to rename a file"). The person types the name;
// the file keeps its own ending (.png, .pdf ...) so it still opens as what it is. Returns the name to save, or null
// when nothing usable was typed.
const BAD = /[\u0000-\u001f\u007f<>:"/\\|?*]/g; // (not allowed in a Windows file name: the file is also downloaded)
const MAX = 200;

const endingOf = (name) => {
    const m = String(name || "").match(/\.[A-Za-z0-9]{1,8}$/);
    return m ? m[0] : "";
};

export function renamedFileName(typed, oldName) {
    if (typeof typed !== "string") return null;
    let name = typed.replace(BAD, " ").replace(/\s+/g, " ").trim();
    const ext = endingOf(oldName);
    // (the ending typed again, in any letter case, is not doubled; another ending typed is part of the name)
    if (ext && name.toLowerCase().endsWith(ext.toLowerCase())) name = name.slice(0, -ext.length);
    name = name.replace(/^[. ]+/, "").replace(/[. ]+$/, "");
    if (!name) return null;
    return name.slice(0, MAX - ext.length) + ext;
}
