// The desktop app's "Background work" tab (owner, 2026-12-22: "show the background work the AI starts locally, the
// command that keeps running, like localhost running or a build running ... running time, start time, end time, all
// of it, started by the AI or by the user's Run in background"). The commands live in the app itself
// (desktop/runner.js listJobs); this is the screen's copy of that list, kept up to date by the app's own news
// (a command started, ended or was stopped; what one prints, as it prints).
//
// Desktop app only (owner, the same day: "the website has no background work at all, don't add it to the web").
import { useSyncExternalStore } from "react";

export type BackgroundJob = {
  id: string;
  command: string;
  title: string;
  cwd: string;
  shell: string;
  pid: number | null;
  chat: string | null;
  startedAt: number;
  /** when a command the AI was waiting for went on in the background (null: it began there) */
  movedAt: number | null;
  endedAt: number | null;
  running: boolean;
  exitCode: number | null;
  /** "user": Stop in this list; "ai": the AI stopped it */
  stoppedBy: "user" | "ai" | null;
  /** "ai": started in the background; "user": Run in background; "wait": still running after the AI's waiting time */
  startedBy: "ai" | "user" | "wait";
  waitedSeconds: number | null;
  /** every character it has printed so far */
  printed: number;
  output: string;
  /** the whole kept output was read (readJob), not only the end of it */
  full?: boolean;
};

type JobEvent =
  | { type: "job"; job: BackgroundJob }
  | { type: "output"; id: string; chunk: string; printed: number }
  | { type: "list" };

type Bridge = {
  listJobs?: () => Promise<BackgroundJob[]>;
  readJob?: (id: string) => Promise<BackgroundJob | null>;
  stopJob?: (id: string) => Promise<boolean>;
  clearEndedJobs?: (chat?: string) => Promise<number>;
  onJobEvent?: (cb: (ev: JobEvent) => void) => () => void;
};
const bridge = (): Bridge | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { classgridDesktop?: Bridge }).classgridDesktop);

/** The desktop app (not the website, not Classgrid Code's panel): the only place the tab is */
export const BACKGROUND_WORK_HERE = import.meta.env.VITE_DESKTOP === "1" && import.meta.env.VITE_EDITOR !== "1";
/** This app can list its background commands (an app from before the tab cannot) */
export const canListJobs = (): boolean => typeof bridge()?.listJobs === "function";

const KEPT_CHARS = 200000; // as much as the app itself keeps of one command's output

let jobs: BackgroundJob[] = [];
let loaded = false;
let started = false;
const listeners = new Set<() => void>();
const changed = () => { for (const l of listeners) l(); };

const order = (list: BackgroundJob[]) =>
  [...list].sort((a, b) => Number(b.running) - Number(a.running) || (b.movedAt || b.startedAt) - (a.movedAt || a.startedAt));

async function refresh(): Promise<void> {
  try {
    const list = await bridge()?.listJobs?.();
    if (!Array.isArray(list)) return;
    const had = new Map(jobs.map((j) => [j.id, j]));
    // (output already on the screen stays: the list carries only the end of each command's output)
    jobs = order(list.map((j) => {
      const old = had.get(j.id);
      return old && old.printed >= j.printed - j.output.length && old.output.length >= j.output.length ? { ...j, output: old.output, printed: old.printed, full: old.full } : j;
    }));
  } catch { /* the app did not answer: the list stays as it is */ }
  loaded = true;
  changed();
}

function onEvent(ev: JobEvent): void {
  if (!ev || typeof ev !== "object") return;
  if (ev.type === "list") { void refresh(); return; }
  if (ev.type === "job" && ev.job?.id) {
    const old = jobs.find((j) => j.id === ev.job.id);
    const next = old ? { ...ev.job, output: old.output, printed: old.printed, full: old.full } : ev.job;
    jobs = order([...jobs.filter((j) => j.id !== next.id), next]);
    changed();
    return;
  }
  if (ev.type === "output" && ev.id && typeof ev.chunk === "string") {
    const old = jobs.find((j) => j.id === ev.id);
    if (!old) return;
    // (each piece says where it ends in the count of everything printed: a piece already shown is skipped, a piece
    // partly shown gives only its new end)
    const from = ev.printed - ev.chunk.length;
    if (ev.printed <= old.printed) return;
    const piece = ev.chunk.slice(Math.max(0, old.printed - from));
    const output = (old.output + piece).slice(-KEPT_CHARS);
    jobs = jobs.map((j) => (j.id === ev.id ? { ...j, output, printed: ev.printed } : j));
    changed();
  }
}

function start(): void {
  if (started || !canListJobs()) return;
  started = true;
  try { bridge()?.onJobEvent?.(onEvent); } catch { /* an app without the news: the list is read when the tab opens */ }
  void refresh();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  start();
  return () => { listeners.delete(l); };
};
const snapshot = () => jobs;
const loadedSnapshot = () => loaded;

/** The app's background commands, running ones first, then the newest */
export function useBackgroundJobs(): { jobs: BackgroundJob[]; loaded: boolean } {
  const list = useSyncExternalStore(subscribe, snapshot, snapshot);
  const ready = useSyncExternalStore(subscribe, loadedSnapshot, loadedSnapshot);
  return { jobs: list, loaded: ready };
}

/** Reads the list again (the tab came to the front) */
export const reloadBackgroundJobs = (): void => { if (canListJobs()) void refresh(); };

/** All the output the app keeps of one command (the list has only the end of it) */
export async function loadJobOutput(id: string): Promise<void> {
  try {
    const job = await bridge()?.readJob?.(id);
    if (!job) return;
    jobs = jobs.map((j) => (j.id === id ? (job.printed >= j.printed ? { ...job, full: true } : { ...j, full: true }) : j));
    changed();
  } catch { /* the end of the output is still shown */ }
}

/** Stop. False: it had already ended. */
export async function stopBackgroundJob(id: string): Promise<boolean> {
  try { return (await bridge()?.stopJob?.(id)) === true; } catch { return false; }
}

/** A chat's ended ones leave the list */
export async function clearEndedJobs(chat: string): Promise<void> {
  try { await bridge()?.clearEndedJobs?.(chat); } catch { /* nothing cleared */ }
  await refresh();
}

// What the tab shows (owner, 2026-12-22: "a new chat will not show them, a different project or a different chat
// will not show the old ones", "after 5 minutes remove it, when it finished or failed or stopped ... don't keep
// saving hundreds of them in one place"):
//   - only the commands of the chat that is open. A new chat starts with an empty tab.
//   - a running one as long as it runs; an ended one for 5 minutes after its end, then it leaves by itself.
/** How long an ended command stays on the list (the app's own list keeps the same time: desktop/runner.js) */
export const ENDED_SHOWN_MS = 5 * 60 * 1000;
export const jobsShownIn = (list: BackgroundJob[], chat: string | null, now: number): BackgroundJob[] =>
  chat ? list.filter((j) => j.chat === chat && (j.running || now - (j.endedAt || j.movedAt || j.startedAt) < ENDED_SHOWN_MS)) : [];

// ── Words and numbers the tab shows ──────────────────────────────────────────────────────────────────────────

/** "42s", "27m 38s", "2h 05m" */
export function jobTook(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
}

/** "10:03:12 am", with the day in front when it is not today: "21 Dec, 10:03:12 am" */
export function jobClock(t: number | null | undefined, now = Date.now()): string {
  if (!t) return "";
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
  const today = new Date(now);
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  return sameDay ? time : `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${time}`;
}

export type JobState = "running" | "finished" | "failed" | "stopped";
// (a stopped one is "stopped" from the moment Stop is pressed, also in the instant its process is still closing:
// the row never goes on saying "Running" after the person stopped it)
export const jobState = (j: BackgroundJob): JobState =>
  j.stoppedBy ? "stopped" : j.running ? "running" : j.exitCode === 0 ? "finished" : "failed";

export const jobStateWord = (j: BackgroundJob): string => {
  const s = jobState(j);
  return s === "running" ? "Running" : s === "finished" ? "Finished" : s === "failed" ? "Failed" : j.stoppedBy === "user" ? "Stopped by you" : "Stopped by the AI";
};

export const shellWord = (shell: string): string =>
  shell === "powershell" ? "PowerShell" : shell === "cmd" ? "Command Prompt" : shell === "bash" ? "Bash" : shell || "Shell";

export const startedByWord = (j: BackgroundJob): string =>
  j.startedBy === "user" ? "You, with Run in background"
    : j.startedBy === "wait" ? `The AI; it was still running after ${j.waitedSeconds ?? 120} seconds, so it went on in the background`
    : "The AI, in the background";

/** What the row and the page call it: the AI's own description, else the command's first line */
export const jobTitle = (j: BackgroundJob): string => {
  if (j.title) return j.title;
  const first = j.command.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || j.id;
  return first.length > 140 ? `${first.slice(0, 140)}…` : first;
};

/** How long it ran, or has been running */
export const jobRan = (j: BackgroundJob, now: number): string => jobTook((j.endedAt ?? now) - j.startedAt);

// (colour codes and cursor moves a terminal would act on: the box shows plain text)
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g;
/** A command's output as plain text: no colour codes, and a line rewritten in place (a progress line) shows its last form */
export function plainOutput(text: string): string {
  return text
    .replace(ANSI, "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => { const at = line.lastIndexOf("\r"); return at === -1 ? line : line.slice(at + 1); })
    .join("\n");
}

/** The last line it printed, for the row */
export function lastOutputLine(text: string): string {
  const lines = plainOutput(text.slice(-2000)).split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1]! : "";
}

/** "16.5 KB" */
export const sizeWord = (chars: number): string =>
  chars < 1000 ? `${chars} characters` : chars < 1000000 ? `${(chars / 1000).toFixed(1)} KB` : `${(chars / 1000000).toFixed(1)} MB`;
