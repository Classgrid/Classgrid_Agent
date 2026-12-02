// What a chat from the phone app may not use (utils/phone-tools.js). Since 2026-12-02 (owner: "allow coding on the
// phone") a phone chat changes and pushes a project like any other cloud chat. Checked here:
//   - every project tool that was blocked until that day is allowed now, the ones that read too
//   - the live browser and the user's own computer stay blocked, and so does the worktree tool (a folder on a computer)
//   - the cloud terminal and the other everyday tools were never blocked
//   - what a blocked tool answers no longer says a project can't be changed
import { test } from "node:test";
import assert from "node:assert/strict";
import { phoneBlockedTool, PHONE_BLOCKED_TEXT } from "../src/utils/phone-tools.js";

const PROJECT_TOOLS_BLOCKED_BEFORE = [
  "write_project_file", "write_project_file_from_spec", "edit_project_file", "push_project_to_github",
  "create_github_repo_for_project", "update_project_github_repo", "rename_project", "make_project",
  "run_project_helpers", "execute_project_command", "delete_project_file", "move_project_file",
];

test("the project-changing tools are allowed on the phone now", () => {
  for (const name of PROJECT_TOOLS_BLOCKED_BEFORE) assert.equal(phoneBlockedTool(name), false, name);
});

test("the tools that read a project stay allowed", () => {
  for (const name of ["list_project_files", "view_project_file", "search_project", "find_project_files", "search_project_by_meaning"]) {
    assert.equal(phoneBlockedTool(name), false, name);
  }
});

test("the live browser stays blocked", () => {
  for (const name of ["browser_open", "browser_click", "browser_type", "browser_screenshot"]) assert.equal(phoneBlockedTool(name), true, name);
});

test("the user's own computer stays blocked", () => {
  for (const name of ["computer", "computer_terminal", "computer_use"]) assert.equal(phoneBlockedTool(name), true, name);
});

test("a copy of a project in a folder on a computer stays blocked", () => {
  assert.equal(phoneBlockedTool("use_worktree"), true);
});

test("the cloud terminal and everyday tools were never blocked", () => {
  for (const name of ["execute_terminal_command", "run_code", "start_background_command", "generate_image", "web_search", "github_workspace_connector"]) {
    assert.equal(phoneBlockedTool(name), false, name);
  }
});

test("a name that only contains a blocked word is not blocked", () => {
  assert.equal(phoneBlockedTool("open_browser_help"), false);
  assert.equal(phoneBlockedTool("my_computer"), false);
});

test("nothing and odd values are not blocked and never throw", () => {
  assert.equal(phoneBlockedTool(""), false);
  assert.equal(phoneBlockedTool(undefined), false);
  assert.equal(phoneBlockedTool(null), false);
});

test("the refusal names the browser and the computer, and says the project can be changed", () => {
  assert.match(PHONE_BLOCKED_TEXT, /live browser/);
  assert.match(PHONE_BLOCKED_TEXT, /own computer/);
  assert.match(PHONE_BLOCKED_TEXT, /changing and pushing the project work here/);
  assert.doesNotMatch(PHONE_BLOCKED_TEXT, /changing a project,/);
});
