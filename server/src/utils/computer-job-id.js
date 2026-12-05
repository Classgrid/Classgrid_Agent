// A background command's id says where the command runs.
//   - On the user's own computer the desktop app names it "job<N>-<4 letters or digits>" (desktop/runner.js: a command
//     started in the background, or one that ran long and went on in the background), e.g. "job2-k72h".
//   - A cloud project's job is 8 hex characters (services/ide-project.service.js), e.g. "3fa9c1d2".
// In a cloud project's chat in the desktop app the AI has both: the project's own terminal (the cloud copy) and
// computer_terminal (the user's computer). A computer_terminal command that goes on in the background gives a
// computer id, and the only tools to check or stop a job were the cloud project's, which answered "Error: unknown
// job_id" for it (owner, 2026-12-05: "I started one job which was running in the background but it shows expired").
// So a check or a stop of a computer id goes to the computer.
const COMPUTER_JOB_ID = /^job\d+-[a-z0-9]{1,8}$/i;

export const isComputerJobId = (id) => typeof id === "string" && COMPUTER_JOB_ID.test(id.trim());

/** The background tools that take a job_id and exist on the computer too */
export const COMPUTER_JOB_TOOLS = new Set(["check_background_command", "stop_background_command"]);

/** True when this tool call is about a job on the user's computer (so it must run there). */
export const isComputerJobCall = (toolName, args) => COMPUTER_JOB_TOOLS.has(toolName) && isComputerJobId(args?.job_id);
