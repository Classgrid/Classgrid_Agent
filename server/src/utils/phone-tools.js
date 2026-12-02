// What a chat from the Classgrid phone app may not use.
//
// Until 2026-12-02 a project could only be read on the phone (owner, 2026-11-14): every tool that changes a project
// was taken away there. But the cloud terminal was not, so the AI wrote a file into the project with it, committed,
// and then could not push (a git push in the cloud terminal has no GitHub login; only push_project_to_github carries
// one). The owner's decision that day: "allow coding on the phone". So a phone chat now has the project tools of
// any other cloud chat: it reads, writes, edits, moves and deletes the project's files, runs its commands and
// helpers, makes and renames projects, makes a GitHub repo for one and pushes.
//
// Still never on the phone:
//   - the live browser (browser_*): it is Studio's, and the phone has no Studio
//   - the user's own computer (computer, computer_terminal and the like): the phone reaches no computer here (a
//     Remote PC chat is a different thing: there the computer's own app runs the answer)
//   - use_worktree: a copy of a project in a folder on the user's computer
const NEVER_ON_PHONE = new Set(["use_worktree"]);

/** True for a tool a phone chat never gets (taken out of its list, and refused if it is still called). */
export const phoneBlockedTool = (name) => {
  const tool = String(name || "");
  return NEVER_ON_PHONE.has(tool) || /^browser_/.test(tool) || /^computer/.test(tool);
};

/** What a blocked tool answers when the AI calls it anyway. */
export const PHONE_BLOCKED_TEXT = "This can't be done from the Classgrid phone app: the live browser and the user's own computer are not reachable from the phone. Reading, changing and pushing the project work here, with the project tools.";
