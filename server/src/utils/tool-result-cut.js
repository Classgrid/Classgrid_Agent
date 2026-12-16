// How much of a tool's result the AI gets, for every tool, in one place (the two chat loops, llm-stream.js and
// llm-stream-anthropic.js, each had their own copy of these numbers).
//
// Until 2026-12-16 the cuts were small and silent: a file read stopped at 100,000 characters in the middle of a line
// while its first line still said "(lines 1-2000 of 11025)", a file outside the project at 20,000, a web page at
// 20,000, a terminal command at 60,000 (its END was lost, where the error is), and every other tool at 6,000 (a
// plugin's answer, a file list), and nothing told the AI. Owner, that day: "why getting cut off, fix", then
// "upgrade them all to max and ultra of backend".
//
// Now: the numbers below, and a result that is still too long says so. A file read ends on a whole line with where
// to read on; a command keeps its beginning and its end.

const HELPERS = new Set(["run_project_helpers", "check_helpers", "read_whatsapp_messages", "wait_for_whatsapp_reply"]);
const FILE_READS = new Set(["view_project_file", "read_local_file"]);
const TERMINAL = new Set(["execute_terminal_command", "computer_terminal", "check_background_command", "start_background_command", "send_background_input", "run_code"]);
const PAGES = new Set(["search_project", "read_page", "open_url", "browser_run_js", "browser_read", "browser_logs", "browser_open"]);

/** Five helpers' reports of 80,000 characters each (was 200,000) */
export const HELPERS_CHARS = 400000;
/** The most a computer sends in one reply (local-runner.service.js PC_REPLY_CHARS): about 3,000 lines of code (was 100,000 and 20,000) */
export const FILE_READ_CHARS = 300000;
/** A search, a published page, a web page, the browser (were 100,000, 20,000 and 40,000) */
export const PAGE_CHARS = 300000;
/** The most the desktop app keeps of a command's output (desktop/runner.js job.log) (was 60,000) */
export const TERMINAL_CHARS = 200000;
/** A loaded tool group's rules (as before) */
export const LOAD_TOOLS_CHARS = 40000;
/** Every other tool: a plugin's answer, a list, a table (was 6,000) */
export const OTHER_CHARS = 100000;

/** The most characters of this tool's result the AI gets. */
export function toolResultLimit(toolName) {
    if (HELPERS.has(toolName)) return HELPERS_CHARS;
    if (FILE_READS.has(toolName)) return FILE_READ_CHARS;
    if (PAGES.has(toolName)) return PAGE_CHARS;
    if (TERMINAL.has(toolName)) return TERMINAL_CHARS;
    if (toolName === "load_tools") return LOAD_TOOLS_CHARS;
    return OTHER_CHARS;
}

/** One file read: whole, or cut after its last whole line with the next start_line. */
export function cutFileRead(text, limit = FILE_READ_CHARS) {
    const whole = String(text ?? "");
    if (whole.length <= limit) return whole;
    const kept = whole.slice(0, limit);
    const lastBreak = kept.lastIndexOf("\n");
    // (a first line longer than the limit: there is no whole line to end on)
    const body = lastBreak > 0 ? kept.slice(0, lastBreak) : kept;
    // Each line of a project file's read starts with its number ("949: ...")
    const lastNumber = Number(body.slice(body.lastIndexOf("\n") + 1).match(/^(\d+): /)?.[1]);
    return `${body}\n… (cut here: this read was too long to give in one go${lastNumber ? `. Read on with start_line ${lastNumber + 1}` : ". Read a smaller range with start_line and end_line"})`;
}

/** A command's output: its beginning and its end (the error is at the end), with what was left out said in between. */
function cutMiddle(whole, limit) {
    const head = whole.slice(0, Math.floor(limit * 0.3));
    const tail = whole.slice(whole.length - Math.floor(limit * 0.7));
    return `${head}\n… (${whole.length - head.length - tail.length} characters in the middle were left out: the output was too long) …\n${tail}`;
}

/** The text of a tool's result as the AI gets it: whole, or cut at the tool's number with a line that says so. */
export function cutToolResult(toolName, text) {
    const whole = String(text ?? "");
    const limit = toolResultLimit(toolName);
    if (whole.length <= limit) return whole;
    if (FILE_READS.has(toolName)) return cutFileRead(whole, limit);
    if (TERMINAL.has(toolName)) return cutMiddle(whole, limit);
    // (load_tools: its rules are never near the number; cut as before, with no added line)
    if (toolName === "load_tools") return whole.slice(0, limit);
    return `${whole.slice(0, limit)}\n… (cut here: ${whole.length - limit} more characters were not given. Ask for a smaller part)`;
}
