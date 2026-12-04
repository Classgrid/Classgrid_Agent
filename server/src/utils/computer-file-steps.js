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
export function askedThenShown(name, { show, ask, run }) {
    const shown = show(name, run);
    return async (args, ...rest) => {
        const refused = await ask(args);
        if (refused) return refused;
        return shown(args, ...rest);
    };
}
