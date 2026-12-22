// The desktop app's "Background work" tab: the commands that keep running on this computer (a dev server, a build),
// started in the background by the AI or sent there with "Run in background" (owner, 2026-12-22, with pictures of
// another app's background task card: "show running time, start time, end time, all of it"). A list of cards, and
// one command's own page: its facts, its command, what it prints as it prints, and Stop.
// The list itself is the app's (lib/backgroundJobs.ts, desktop/runner.js listJobs). Desktop app only.
// The tab is the open chat's: it shows that chat's commands only, and an ended one for 5 minutes after its end
// (lib/backgroundJobs.ts jobsShownIn).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Check, ChevronRight, CircleCheck, CircleX, Copy, Square } from "lucide-react";
import {
  canListJobs, clearEndedJobs, jobClock, jobRan, jobsShownIn, jobState, jobStateWord, jobTitle, lastOutputLine, loadJobOutput, plainOutput,
  reloadBackgroundJobs, shellWord, sizeWord, startedByWord, stopBackgroundJob, useBackgroundJobs, type BackgroundJob,
} from "@/lib/backgroundJobs";
import { useChatId } from "./StudioShotsView";

const EASE = [0.22, 1, 0.36, 1] as const;

/** The time now, read again every `everyMs` (0: not at all): once a second while something is running (the running
    times count up), and now and then while only ended ones are shown (each leaves the list 5 minutes after its end) */
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!everyMs) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/** Running is a green mark, never a spinner (owner, 2026-12-22, with the other app's card as the picture: "running
    should be green, don't add spinner", "remove spinner all, make it green mark"). The green is the app's own online
    green: every other green in the app is turned grey (global.css). */
function RunningMark({ className = "size-3.5" }: { className?: string }) {
  return (
    <span className={`${className} shrink-0 flex items-center justify-center`}>
      <span className="size-2 rounded-full bg-online-500" />
    </span>
  );
}
/** Stopped is the same mark in grey (owner, the same day: "when the user stops it, show the grey mark that it was
    stopped by the user") */
function StoppedMark({ className = "size-3.5" }: { className?: string }) {
  return (
    <span className={`${className} shrink-0 flex items-center justify-center`}>
      <span className="size-2 rounded-full bg-neutral-400 dark:bg-neutral-500" />
    </span>
  );
}

function StateMark({ job, className = "size-3.5" }: { job: BackgroundJob; className?: string }) {
  const s = jobState(job);
  if (s === "running") return <RunningMark className={className} />;
  // (a finished one's tick is green too: owner, the same day, "why is the tick mark not green when it succeeded")
  if (s === "finished") return <CircleCheck className={`${className} shrink-0 text-online-500`} />;
  if (s === "failed") return <CircleX className={`${className} shrink-0 text-red-500`} />;
  return <StoppedMark className={className} />;
}

/** "Copy", which says "Copied" for a moment */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch { return; }
    setDone(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDone(false), 1500);
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className="flex items-center gap-1.5 h-6 px-2 rounded-md text-[12px] text-muted-foreground hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
    >
      {done ? <Check className="size-3" /> : <Copy className="size-3" />}
      {done ? "Copied" : "Copy"}
    </button>
  );
}

// ── The tab ──────────────────────────────────────────────────────────────────────────────────────────────────

// The whole tab: the list, and one command's page over it. Nothing else is in it: the list of chats the tab had
// when it was "Agents" is gone from the desktop app (owner, 2026-12-22: "the old agent panel, I told you to remove
// it").
export function StudioBackgroundWorkView() {
  // The chat open in Studio. A new chat gets its id with its first message, and the address is then changed without
  // the router knowing: useChatId follows the chat's own word for it. (The first build read the router's address,
  // and the tab stayed empty while the chat's commands ran; owner's screenshot, 2026-12-22.)
  const chat = useChatId();
  // The command whose page is open, and whether it was opened by the row's Stop button
  const [openJob, setOpenJob] = useState<{ id: string; askStop: boolean } | null>(null);
  const closeJob = useCallback(() => setOpenJob(null), []);
  // (another chat was opened: its own list, not the page of a command of the chat before)
  useEffect(() => { setOpenJob(null); }, [chat]);
  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 [scrollbar-width:thin]">
        <div className="mx-auto w-full max-w-2xl flex flex-col gap-6">
          <BackgroundTasksSection chat={chat} onOpen={(id, askStop) => setOpenJob({ id, askStop: !!askStop })} />
        </div>
      </div>
      <AnimatePresence>
        {openJob && (
          <BackgroundTaskDetail key={openJob.id} id={openJob.id} chat={chat} askStop={openJob.askStop} onBack={closeJob} />
        )}
      </AnimatePresence>
    </div>
  );
}

// ── The list ─────────────────────────────────────────────────────────────────────────────────────────────────

export function BackgroundTasksSection({ chat, onOpen }: { chat: string | null; onOpen: (id: string, askStop?: boolean) => void }) {
  const reduce = useReducedMotion();
  const { jobs: all, loaded } = useBackgroundJobs();
  const mine = useMemo(() => (chat ? all.filter((j) => j.chat === chat) : []), [all, chat]);
  const now = useNow(mine.some((j) => j.running) ? 1000 : mine.length ? 10000 : 0);
  const jobs = jobsShownIn(mine, chat, now);
  const running = jobs.filter((j) => jobState(j) === "running").length;
  const ended = jobs.length - running;
  // (the tab came to the front again: the list is read once more, should a piece of the app's news have been missed)
  useEffect(() => { reloadBackgroundJobs(); }, []);

  return (
    <section>
      <div className="px-3 mb-2 flex items-center gap-2">
        <h2 className="text-xs font-medium text-muted-foreground">
          Background tasks{running ? ` · ${running} running` : ""}
        </h2>
        {ended > 0 && (
          <button
            type="button"
            onClick={() => { if (chat) void clearEndedJobs(chat); }}
            className="ml-auto h-6 px-2 rounded-md text-[12px] text-muted-foreground hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            Clear ended
          </button>
        )}
      </div>

      {!canListJobs() ? (
        <p className="px-3 py-2 text-sm text-muted-foreground">Restart Classgrid to see the commands running in the background.</p>
      ) : !loaded ? (
        <div className="px-3 py-2"><RunningMark className="size-4" /></div>
      ) : jobs.length === 0 ? (
        <p className="px-3 py-2 text-sm text-muted-foreground">No command is running in the background in this chat.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {jobs.map((job) => {
            const last = lastOutputLine(job.output);
            return (
              <motion.div
                key={job.id}
                initial={reduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduce ? 0 : 0.18, ease: EASE }}
                role="button"
                tabIndex={0}
                onClick={() => onOpen(job.id)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(job.id); } }}
                className="group w-full cursor-pointer rounded-xl border border-border bg-white dark:bg-[#1e1e1e] px-3.5 py-3 text-left transition-colors hover:border-foreground/20 focus-visible:border-foreground/30 outline-none"
              >
                <div className="flex items-center gap-2.5">
                  <StateMark job={job} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{jobTitle(job)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{jobRan(job, now)}</span>
                  {jobState(job) === "running" && (
                    <button
                      type="button"
                      aria-label="Stop this command"
                      title="Stop"
                      onClick={(e) => { e.stopPropagation(); onOpen(job.id, true); }}
                      className="flex items-center justify-center size-6 shrink-0 rounded-md text-muted-foreground hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                    >
                      <Square className="size-3 fill-current" />
                    </button>
                  )}
                  <ChevronRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
                <div className="mt-1 pl-6 text-xs text-muted-foreground truncate">
                  {jobStateWord(job)}
                  {!job.running && job.exitCode !== null && !job.stoppedBy ? ` · exit code ${job.exitCode}` : ""}
                  {" · "}{shellWord(job.shell)}
                  {" · "}started {jobClock(job.startedAt, now)}
                  {job.endedAt ? ` · ended ${jobClock(job.endedAt, now)}` : ""}
                </div>
                {last && <div className="mt-1.5 pl-6 font-mono text-[12px] text-foreground/60 truncate">{last}</div>}
              </motion.div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ── One command's page ───────────────────────────────────────────────────────────────────────────────────────

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="py-1.5 text-[12px] text-muted-foreground">{label}</dt>
      <dd className="py-1.5 min-w-0 text-[13px] text-foreground/90 break-words">{children}</dd>
    </>
  );
}

export function BackgroundTaskDetail({ id, chat, askStop = false, onBack }: {
  id: string;
  /** the open chat: the page is of one of its commands */
  chat: string | null;
  /** opened by the row's Stop button: the page asks "Stop this command?" at once */
  askStop?: boolean;
  onBack: () => void;
}) {
  const reduce = useReducedMotion();
  const { jobs, loaded } = useBackgroundJobs();
  const known = jobs.find((j) => j.id === id) || null;
  const now = useNow(known?.running ? 1000 : known ? 10000 : 0);
  // (the page goes with its row: an ended command leaves the list 5 minutes after its end)
  const job = known && jobsShownIn([known], chat, now).length ? known : null;
  const [asking, setAsking] = useState(askStop);
  const [stopping, setStopping] = useState(false);

  // All the output the app keeps, once (the list carries only the end of it); what comes after arrives by itself
  useEffect(() => { void loadJobOutput(id); }, [id]);
  // The command left the list (Clear ended, or 5 minutes after its end): back to the list
  useEffect(() => { if (loaded && !job) onBack(); }, [loaded, job, onBack]);
  useEffect(() => { if (job && jobState(job) !== "running") { setAsking(false); setStopping(false); } }, [job]);

  const output = useMemo(() => plainOutput(job?.output || ""), [job?.output]);
  // The output follows its end, until the person scrolls up to read; back at the end it follows again
  const box = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => { const el = box.current; if (el && follow.current) el.scrollTop = el.scrollHeight; }, [output]);
  const onScroll = () => { const el = box.current; if (el) follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; };

  if (!job) return null;
  const state = jobState(job);
  const cut = job.printed > job.output.length;
  const stop = async () => {
    setStopping(true);
    const ok = await stopBackgroundJob(job.id);
    if (!ok) setStopping(false);
    setAsking(false);
  };

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, x: 14 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, x: 14 }}
      transition={{ duration: reduce ? 0 : 0.22, ease: EASE }}
      className="absolute inset-0 z-20 flex flex-col bg-sidebar"
    >
      <div className="shrink-0 flex items-center gap-2 h-12 px-3 border-b border-border">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to the list"
          className="flex items-center justify-center size-8 shrink-0 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
        >
          <ArrowLeft className="size-4" />
        </button>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{jobTitle(job)}</span>
        <span className="shrink-0 flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <StateMark job={job} className="size-3" />
          {jobStateWord(job)}
          <span className="tabular-nums">· {jobRan(job, now)}</span>
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 [scrollbar-width:thin]">
        <div className="mx-auto w-full max-w-2xl flex flex-col gap-4">
          <dl className="grid grid-cols-[104px_minmax(0,1fr)] gap-x-3 rounded-xl border border-border bg-white dark:bg-[#1e1e1e] px-3.5 py-2 divide-y-0">
            <Fact label="Status">
              {jobStateWord(job)}
              {!job.running && job.exitCode !== null ? <span className="text-muted-foreground"> · exit code {job.exitCode}</span> : null}
            </Fact>
            <Fact label="Started">{jobClock(job.startedAt, now)}</Fact>
            {job.movedAt ? <Fact label="In background">since {jobClock(job.movedAt, now)}</Fact> : null}
            <Fact label="Ended">{job.endedAt ? jobClock(job.endedAt, now) : <span className="text-muted-foreground">Still running</span>}</Fact>
            <Fact label={job.running ? "Running for" : "Ran for"}><span className="tabular-nums">{jobRan(job, now)}</span></Fact>
            <Fact label="Started by">{startedByWord(job)}</Fact>
            <Fact label="Shell">{shellWord(job.shell)}</Fact>
            {job.cwd ? <Fact label="Folder"><span className="font-mono text-[12px]">{job.cwd}</span></Fact> : null}
            {job.pid ? <Fact label="Process"><span className="font-mono text-[12px]">{job.pid}</span></Fact> : null}
            <Fact label="Task id"><span className="font-mono text-[12px]">{job.id}</span></Fact>
          </dl>

          <div className="rounded-xl border border-border bg-white dark:bg-[#1e1e1e] overflow-hidden">
            <div className="flex items-center h-9 pl-3.5 pr-1.5 border-b border-border">
              <span className="text-[12px] font-medium text-muted-foreground">Command</span>
              <span className="ml-auto"><CopyButton text={job.command} label="Copy the command" /></span>
            </div>
            <pre className="max-h-40 overflow-auto px-3.5 py-2.5 font-mono text-[12.5px] leading-[1.6] text-foreground/90 whitespace-pre-wrap break-words [scrollbar-width:thin]">
              <span className="text-[#16825d] dark:text-[#4ec9b0] select-none">$ </span>{job.command}
            </pre>
          </div>

          <div className="rounded-xl border border-border bg-white dark:bg-[#1e1e1e] overflow-hidden">
            <div className="flex items-center gap-2 h-9 pl-3.5 pr-1.5 border-b border-border">
              <span className="text-[12px] font-medium text-muted-foreground">Output</span>
              {state === "running" && <RunningMark className="size-3" />}
              <span className="ml-auto"><CopyButton text={output} label="Copy the output" /></span>
            </div>
            <div
              ref={box}
              onScroll={onScroll}
              className="h-[min(48vh,460px)] overflow-auto px-3.5 py-2.5 [scrollbar-width:thin]"
            >
              {output.trim() ? (
                <pre className={`font-mono text-[12.5px] leading-[1.6] whitespace-pre-wrap break-words ${state === "failed" ? "text-foreground/80" : "text-foreground/70"}`}>{output}</pre>
              ) : (
                <p className="text-[13px] text-muted-foreground">{job.running ? "Nothing printed yet." : "It printed nothing."}</p>
              )}
            </div>
            <div className="flex items-center h-8 px-3.5 border-t border-border text-[11.5px] text-muted-foreground">
              {cut ? `Showing the end of ${sizeWord(job.printed)} of output.` : `${sizeWord(job.printed)} of output.`}
            </div>
          </div>
        </div>
      </div>

      {state === "running" && (
        <div className="shrink-0 border-t border-border px-4 py-3">
          <div className="mx-auto w-full max-w-2xl flex items-center gap-2">
            {asking ? (
              <>
                <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">Stop this command?</span>
                <button
                  type="button"
                  onClick={() => setAsking(false)}
                  disabled={stopping}
                  className="h-8 px-3 rounded-full text-[13px] text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={stop}
                  disabled={stopping}
                  className="flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] font-medium bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15 cursor-pointer disabled:opacity-60"
                >
                  <Square className="size-3 fill-current" />
                  {stopping ? "Stopping" : "Stop"}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setAsking(true)}
                className="flex w-full items-center justify-center gap-1.5 h-9 rounded-lg border border-border text-[13px] font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
              >
                <Square className="size-3 fill-current" />
                Stop
              </button>
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
}
