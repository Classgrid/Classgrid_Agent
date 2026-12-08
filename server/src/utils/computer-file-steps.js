// A file tool that works on the user's own computer with a full path (write_project_file, edit_project_file,
// search_project, find_project_files, list_project_files, notebook_edit): in a desktop chat with no project, and in a
// folder project's chat for a file outside the project folder.
//
// Its handler is made in ai-chat.controller.js after the step wrapper (showStep) has gone over the first handlers, so it
// has to be given to the wrapper here. It was not: the AI made and changed files on the computer and the chat showed
// only its commands, no "Created" or "Edited" step (owner, 2026-12-04: "only command and bash is shown but his edit and
// file making work is not shown"). The same had happened to the commands (2026-11) and to the mouse and keyboard steps
// (2026-11-12).
//
// The user is asked first and the step shows only once they allowed it: a step is drawn from what was asked for
// ("Created notes.txt +12"), so a change they did not allow must not have one. A project's file steps go the same way
// (permission-gate.js gateHandlers asks around the shown handler).
//
//   show(name, handler)  the chat's step wrapper (showStep): gives back the handler that shows its step
//   ask(args)            asks the user; gives back null when it may run, or the text for the AI when it may not
//   run(args)            does the work on the computer
//
// What comes after args (a helper's { fromHelper: true }) is passed on to the wrapper, which then shows no step of the
// main AI's: the helper lists its own.
// ── Reading a file that is not in the project's folder (owner, 2026-12-08) ──
// In a project's chat in the desktop app, view_project_file took only a path inside the project: a full path anywhere
// else on the computer (another project's folder, the Desktop) was refused, and the chat showed "Could not open". The
// other file tools already took such a path (above), a helper's view_project_file did too, and the AI is told to
// "give the file tools its full path" for a file outside the folder. So the AI opened the file, was refused, and read
// it with a terminal command instead. Now the one tool reads both: a path inside the folder as before, a full path
// outside it with the app's read-any-file tool (read_local_file, which every chat in the app already has).
const winPath = (p) => String(p || "").trim().replace(/^["']+|["']+$/g, "").replace(/\//g, "\\");
const folderOf = (root) => winPath(root).replace(/\\+$/, "").toLowerCase();
const isFullPath = (full) => /^[a-z]:\\/i.test(full);
/**
 * Is `p` a full path on the computer that is not in the project's folder `root`? A path with no drive letter is a
 * path inside the project. root "" (a cloud project: it has no folder on this computer): every full path is outside.
 */
export function outsideFolder(root, p) {
    const full = winPath(p);
    if (!isFullPath(full)) return false;
    const folder = folderOf(root);
    if (!folder) return true;
    const low = full.replace(/\\+$/, "").toLowerCase();
    return !(low === folder || low.startsWith(folder + "\\"));
}
/** A full path inside the project's folder as the project-relative path the project tools take; any other path as it is */
export function relativeInFolder(root, p) {
    const full = winPath(p);
    const folder = folderOf(root);
    if (!folder || !isFullPath(full)) return p;
    const low = full.toLowerCase();
    if (!(low === folder || low.startsWith(folder + "\\"))) return p;
    return full.slice(folder.length).replace(/^\\+/, "").replace(/\\/g, "/") || ".";
}
/**
 * view_project_file for a project's chat in the desktop app.
 *   inFolder(args)  reads a file of the project (the project tool, as before)
 *   outside(args)   reads a file anywhere else on the computer (the app's read-any-file tool)
 */
export function inFolderOrOutside(root, { inFolder, outside }) {
    return async (args, ...rest) => {
        if (outsideFolder(root, args?.path)) return outside(args, ...rest);
        const rel = relativeInFolder(root, args?.path);
        return inFolder(rel === args?.path ? args : { ...args, path: rel }, ...rest);
    };
}

export function askedThenShown(name, { show, ask, run }) {
    const shown = show(name, run);
    return async (args, ...rest) => {
        const refused = await ask(args);
        if (refused) return refused;
        return shown(args, ...rest);
    };
}
