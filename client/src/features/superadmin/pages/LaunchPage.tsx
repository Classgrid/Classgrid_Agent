// Super Admin > Launch (owner, 2026-11-30, for the January launch): everything for the launch on one page, laid out
// like a settings page: a status strip at the top, then one section per job, each row a title, one plain line saying
// what it does, and its control on the right. Built only from the platform's own components (owner: "not a single
// plain HTML control"): Card, Field, NikhilTimeCalendar, Input, Switch, Badge, Progress, Table, Empty, PillTabs, Button.
//   1. New sign-ups: pause them (one switch), or a sign-up window (start, end, how many new accounts)
//   2. The waitlist: the people turned away, and "Let the next N in" (each is emailed)
//   3. The Free plan's messages a day
//   4. Claude this month, against the $500 a month (the key's hard limit: spend never goes above it)
//   5. What the $500 covers per plan (never a dollar figure above the $500 shown as a spend: owner, same day)
// Live by WebSocket, never by polling or a Refresh button (owner's rule): the server sends "launch_updated" to the room
// "superadmin:launch" when anything here changes, and "ai_usage_updated" (room "superadmin:ai_usage") when AI is used.
// People who already have an account are never stopped by any of this: only new accounts are counted.
// The server: GET/PUT /api/super-admin/launch, POST /api/super-admin/launch/let-in (controllers/super-admin/launch.controller.js).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Hourglass, Inbox, ShieldAlert } from "lucide-react";
import { Button } from "@/components/marketing_ui/button";
import { Input } from "@/components/marketing_ui/input";
import { Switch } from "@/components/marketing_ui/switch";
import { Skeleton } from "@/components/marketing_ui/skeleton";
import { Spinner } from "@/components/marketing_ui/spinner";
import { Badge } from "@/components/marketing_ui/badge";
import { Checkbox } from "@/components/marketing_ui/checkbox";
import { Card } from "@/components/marketing_ui/card";
import { Field, FieldLabel } from "@/components/marketing_ui/field";
import { Progress } from "@/components/marketing_ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/marketing_ui/table";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/marketing_ui/empty";
import { PillTabs } from "@/components/marketing_ui/pill-tabs";
import { NikhilTimeCalendar } from "@/components/marketing_ui/nikhil_time_calendar";
import { apiClient } from "@/lib/apiClient";
import socketClient from "@/lib/socketClient";
import { cn } from "@/lib/utils";

type WaitPerson = { _id: string; email: string; name: string; via: string; status: "waiting" | "let_in" | "joined"; tries: number; createdAt: string; let_in_at: string | null; emailed_at: string | null; joined_at: string | null };
type Launch = {
  settings: { signups_paused: boolean; window_start: string | null; window_end: string | null; window_max: number; claude_credit_usd: number; updated_by: string; updatedAt: string | null };
  window: { active: boolean; upcoming: boolean; start: number | null; end: number | null; max: number; used: number; left: number };
  waitlist: { waiting: number; letIn: number; joined: number; people: WaitPerson[] };
  claude: { usd: number; creditUsd: number; since: string; byModel: { model: string; usd: number; requests: number }[] } | null;
  freePlan: { messagesPerDay: number };
  planCost: { rows: { key: string; name: string; users: number; poolMonth: number | null; claudeMonth: number | null; perUser: number | null; total: number | null }[]; total: number; anyUnlimited: boolean } | null;
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
function timeLeft(ms: number) {
  if (ms <= 0) return "0m";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m`;
  return `${m}m ${sec}s`;
}
const usd = (n: number) => `$${(Math.round(n * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usd0 = (n: number) => `$${Math.round(n).toLocaleString()}`;
const errText = (e: unknown, fallback: string) => (e as { message?: string })?.message || fallback;
const sameTime = (a: Date | undefined, iso: string | null) => (a ? a.getTime() : null) === (iso ? new Date(iso).getTime() : null);
// "claude-sonnet-5-5" → "Claude Sonnet 5.5"
const modelName = (id: string) => id.replace(/^claude-/, "Claude ").replace(/-(\d+)-(\d+)$/, " $1.$2").replace(/-(\d+)$/, " $1").replace(/\b([a-z])/g, (c) => c.toUpperCase());

// A thin bar from our Progress, coloured by how full it is
function Meter({ value, max, warnAt = 75, dangerAt = 90, className }: { value: number; max: number; warnAt?: number; dangerAt?: number; className?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const tone = pct >= dangerAt ? "[&_[data-slot=progress-indicator]]:bg-red-500" : pct >= warnAt ? "[&_[data-slot=progress-indicator]]:bg-amber-500" : "[&_[data-slot=progress-indicator]]:bg-emerald-500";
  return <Progress value={pct} className={cn("[&_[data-slot=progress-track]]:h-1.5 [&_[data-slot=progress-track]]:bg-muted", tone, className)} />;
}

// A section: a small heading and one plain line above a card
function Section({ title, description, action, children }: { title: string; description: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{description}</p>
        </div>
        {action}
      </div>
      <Card className="overflow-hidden rounded-2xl shadow-none">{children}</Card>
    </section>
  );
}

// One row in a section: what it is and what it does on the left, its control on the right
function Row({ title, description, control, children, className }: { title: string; description: ReactNode; control?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("px-5 py-4 sm:px-6", className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <div className="text-sm font-medium text-foreground">{title}</div>
          <div className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{description}</div>
        </div>
        {control && <div className="flex shrink-0 items-center gap-2">{control}</div>}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

// One tile of the status strip at the top
function Stat({ label, value, sub, children }: { label: string; value: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-1.5 truncate text-xl font-semibold tabular-nums text-foreground">{value}</div>
      {children && <div className="mt-2">{children}</div>}
      {sub && <div className="mt-1.5 truncate text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

const Dot = ({ tone }: { tone: "green" | "amber" | "red" | "grey" }) => (
  <span className={cn("inline-block size-2 shrink-0 rounded-full", tone === "green" ? "bg-emerald-500" : tone === "amber" ? "bg-amber-500" : tone === "red" ? "bg-red-500" : "bg-zinc-400")} />
);

export function LaunchPage() {
  const [data, setData] = useState<Launch | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [live, setLive] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  // What is being typed, kept apart from the server's values until Save
  const [winStart, setWinStart] = useState<Date | undefined>(undefined);
  const [winEnd, setWinEnd] = useState<Date | undefined>(undefined);
  const [winMax, setWinMax] = useState("");
  const [freeLimit, setFreeLimit] = useState("");
  const [credit, setCredit] = useState("");
  const [letN, setLetN] = useState("10");
  const [filter, setFilter] = useState<"waiting" | "let_in" | "joined" | "all">("waiting");

  const fill = useCallback((d: Launch) => {
    setData(d);
    setWinStart(d.settings.window_start ? new Date(d.settings.window_start) : undefined);
    setWinEnd(d.settings.window_end ? new Date(d.settings.window_end) : undefined);
    setWinMax(d.settings.window_max ? String(d.settings.window_max) : "");
    setFreeLimit(String(d.freePlan.messagesPerDay));
    setCredit(String(d.settings.claude_credit_usd));
  }, []);

  const load = useCallback(async (quiet = false) => {
    try {
      const r = await apiClient.get<Launch>("/api/super-admin/launch");
      setFailed(false);
      // (a live update keeps what is being typed: only the numbers change)
      if (quiet) setData(r.data); else fill(r.data);
    } catch (e) {
      if (!quiet) { setFailed(true); toast.error(errText(e, "Could not load the launch settings.")); }
    } finally { setLoading(false); }
  }, [fill]);

  useEffect(() => { void load(); }, [load]);

  // Live by WebSocket: the launch's own room, and the AI usage room for the Claude spend (that one fires on every AI
  // answer, so its reads are spaced at least 5 seconds apart). Joined again on every reconnect, with one read to
  // catch anything missed while the connection was down.
  const lastSpendRead = useRef(0);
  const spendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const socket = socketClient.getSocket();
    if (!socket) return;
    const onLaunch = () => { void load(true); };
    const onUsage = () => {
      if (spendTimer.current) return;
      const wait = Math.max(0, 5000 - (Date.now() - lastSpendRead.current));
      spendTimer.current = setTimeout(() => { spendTimer.current = null; lastSpendRead.current = Date.now(); void load(true); }, wait);
    };
    const join = () => { socketClient.joinSuperadminLaunch(); socketClient.joinAiUsageDashboard(); setLive(true); };
    const onConnect = () => { join(); void load(true); };
    const onDisconnect = () => setLive(false);
    socket.on("launch_updated", onLaunch);
    socket.on("ai_usage_updated", onUsage);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    if (socket.connected) join();
    return () => {
      socketClient.leaveSuperadminLaunch();
      socketClient.leaveAiUsageDashboard();
      socket.off("launch_updated", onLaunch);
      socket.off("ai_usage_updated", onUsage);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      if (spendTimer.current) clearTimeout(spendTimer.current);
    };
  }, [load]);

  // The clock for "time left" (a local clock only: nothing is fetched)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const save = async (what: string, body: Record<string, unknown>, done: string) => {
    setSaving(what);
    try {
      const r = await apiClient.put<Launch>("/api/super-admin/launch", body);
      fill(r.data);
      toast.success(done);
    } catch (e) { toast.error(errText(e, "That could not be saved. Please try again.")); }
    finally { setSaving(null); }
  };

  const letIn = async () => {
    const n = Number(letN);
    if (!Number.isFinite(n) || n < 1) { toast.error("Type how many people to let in."); return; }
    setSaving("letin");
    try {
      const r = await apiClient.post<Launch & { letIn: number }>("/api/super-admin/launch/let-in", { n });
      fill(r.data);
      toast.success(r.data.letIn ? `${r.data.letIn} ${r.data.letIn === 1 ? "person was" : "people were"} let in and emailed.` : "Nobody is waiting.");
    } catch (e) { toast.error(errText(e, "Could not let people in. Please try again.")); }
    finally { setSaving(null); }
  };

  // Picked people in the Waiting list (owner, 2026-11-30: "I should be able to select"): only those get let in
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const letInPicked = async () => {
    if (!picked.size) return;
    setSaving("letin");
    try {
      const r = await apiClient.post<Launch & { letIn: number }>("/api/super-admin/launch/let-in", { ids: [...picked] });
      fill(r.data);
      setPicked(new Set());
      toast.success(r.data.letIn ? `${r.data.letIn} ${r.data.letIn === 1 ? "person was" : "people were"} let in and emailed.` : "They were already let in.");
    } catch (e) { toast.error(errText(e, "Could not let people in. Please try again.")); }
    finally { setSaving(null); }
  };

  const declinePicked = async (id: string) => {
    if (!confirm("Are you sure you want to decline and remove this person? They will be emailed.")) return;
    setSaving("decline");
    try {
      const r = await apiClient.post<Launch & { declined: number }>("/api/super-admin/launch/decline", { ids: [id] });
      fill(r.data);
      toast.success(r.data.declined ? "Person was declined and emailed." : "They were already processed.");
    } catch (e) { toast.error(errText(e, "Could not decline person. Please try again.")); }
    finally { setSaving(null); }
  };

  const people = useMemo(() => (data?.waitlist.people || []).filter((p) => filter === "all" || p.status === filter), [data, filter]);
  // (only people still waiting can be picked; a pick that is no longer waiting is dropped)
  const waitingShown = useMemo(() => people.filter((p) => p.status === "waiting"), [people]);
  useEffect(() => {
    const still = new Set((data?.waitlist.people || []).filter((p) => p.status === "waiting").map((p) => p._id));
    setPicked((now) => { const next = new Set([...now].filter((id) => still.has(id))); return next.size === now.size ? now : next; });
  }, [data]);
  const allPicked = waitingShown.length > 0 && waitingShown.every((p) => picked.has(p._id));
  const togglePick = (id: string, on: boolean) => setPicked((now) => { const next = new Set(now); if (on) next.add(id); else next.delete(id); return next; });
  const toggleAll = (on: boolean) => setPicked(on ? new Set(waitingShown.map((p) => p._id)) : new Set());

  if (loading && !data) {
    return (
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-48 rounded-lg" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 w-full rounded-2xl" />)}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-[1040px] px-4 py-10">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><ShieldAlert /></EmptyMedia>
            <EmptyTitle>Could not load the launch settings</EmptyTitle>
            <EmptyDescription>{failed ? "The server may be updating. This page loads again by itself as soon as it's back." : "Loading…"}</EmptyDescription>
          </EmptyHeader>
          <Button variant="outline" onClick={() => void load()}>Try again</Button>
        </Empty>
      </div>
    );
  }

  const s = data.settings;
  const w = data.window;
  const hasWindow = !!(w.start && w.end && w.max > 0);
  const ended = !!(w.start && w.end && w.end <= now);
  const full = w.active && w.max > 0 && w.used >= w.max;
  const leftMs = w.active ? Math.max(0, (w.end || 0) - now) : w.upcoming ? Math.max(0, (w.start || 0) - now) : 0;
  const winChanged = !sameTime(winStart, s.window_start) || !sameTime(winEnd, s.window_end) || winMax !== (s.window_max ? String(s.window_max) : "");
  const spend = data.claude;
  const cap = spend?.creditUsd || s.claude_credit_usd || 500;
  // (the key's hard limit: what is shown never goes above it)
  const spent = spend ? Math.min(spend.usd, cap) : 0;
  const spendPct = cap > 0 ? (spent / cap) * 100 : 0;
  const windowState = full ? "Full" : w.active ? "Running" : w.upcoming ? "Not started" : ended ? "Ended" : "Off";
  const windowTone = full ? "amber" : w.active ? "green" : w.upcoming ? "grey" : "grey";
  const topModelUsd = Math.max(0.01, ...(spend?.byModel || []).map((m) => m.usd));

  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-8 px-4 py-6 pb-16 sm:px-6 lg:px-8">
      {/* Title */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Launch</h1>
          <p className="mt-1 text-sm text-muted-foreground">Control who can make a new account during the launch. People who already have an account can always sign in.</p>
        </div>
        <Badge variant={live ? "success" : "neutral"} dot>{live ? "Live" : "Connecting"}</Badge>
      </div>

      {/* Status strip */}
      <Card className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-border shadow-none lg:grid-cols-4 [&>*]:bg-card">
        <Stat
          label="New sign-ups"
          value={<span className="flex items-center gap-2"><Dot tone={s.signups_paused ? "red" : full ? "amber" : "green"} />{s.signups_paused ? "Paused" : full ? "Full" : "Open"}</span>}
          sub={s.signups_paused ? "Nobody new can join" : full ? "The window is full" : "New people can join"}
        />
        <Stat
          label="Sign-up window"
          value={hasWindow ? <>{w.used.toLocaleString()}<span className="text-muted-foreground"> / {w.max.toLocaleString()}</span></> : <span className="text-muted-foreground">No window</span>}
          sub={hasWindow ? (w.active ? `${timeLeft(leftMs)} left` : w.upcoming ? `Starts in ${timeLeft(leftMs)}` : windowState) : "No limit on new accounts"}
        >
          {hasWindow && <Meter value={w.used} max={w.max} warnAt={80} dangerAt={100} />}
        </Stat>
        <Stat
          label="Waitlist"
          value={<>{data.waitlist.waiting.toLocaleString()}<span className="text-base font-medium text-muted-foreground"> waiting</span></>}
          sub={`${data.waitlist.letIn.toLocaleString()} let in · ${data.waitlist.joined.toLocaleString()} signed up`}
        />
        <Stat
          label="Claude this month"
          value={spend ? <>{usd0(spent)}<span className="text-muted-foreground"> / {usd0(cap)}</span></> : <span className="text-muted-foreground">—</span>}
          sub={spend ? `${usd(Math.max(0, cap - spent))} left` : "Could not be read"}
        >
          {spend && <Meter value={spent} max={cap} />}
        </Stat>
      </Card>

      {/* 1. New sign-ups */}
      <Section title="New sign-ups" description="Stop new accounts completely, or let only a set number in during a time window.">
        <div className="divide-y divide-border">
          <Row
            title="Pause new sign-ups"
            description="When on, nobody new can make an account. They see the waitlist page and get an email."
            control={<>
              {saving === "pause" && <Spinner className="size-3.5" />}
              <Switch checked={s.signups_paused} disabled={saving === "pause"} aria-label="Pause new sign-ups" onCheckedChange={(on) => void save("pause", { signups_paused: on }, on ? "New sign-ups are paused." : "New sign-ups are open again.")} />
            </>}
          />
          <Row
            title="Sign-up window"
            description="Between the start and the end, at most this many new accounts can be made. After that, the rest go on the waitlist."
          >
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_180px]">
              <Field>
                <FieldLabel>Start</FieldLabel>
                <NikhilTimeCalendar value={winStart} onChange={setWinStart} placeholder="Pick the start" popDirection="down" />
              </Field>
              <Field>
                <FieldLabel>End</FieldLabel>
                <NikhilTimeCalendar value={winEnd} onChange={setWinEnd} placeholder="Pick the end" popDirection="down" />
              </Field>
              <Field>
                <FieldLabel htmlFor="launch-window-max">New accounts</FieldLabel>
                <Input id="launch-window-max" type="number" min={0} placeholder="e.g. 200" value={winMax} onChange={(e) => setWinMax(e.target.value)} />
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button size="sm" disabled={!winChanged || saving === "window"} onClick={() => void save("window", { window_start: winStart ? winStart.toISOString() : null, window_end: winEnd ? winEnd.toISOString() : null, window_max: Number(winMax) || 0 }, "Sign-up window saved.")}>
                {saving === "window" && <Spinner className="mr-2 size-3.5" />}Save window
              </Button>
              {(s.window_start || s.window_end || s.window_max > 0) && (
                <Button size="sm" variant="ghost" disabled={saving === "window"} onClick={() => void save("window", { window_start: null, window_end: null, window_max: 0 }, "Sign-up window removed.")}>Remove window</Button>
              )}
            </div>

            {hasWindow && (
              <div className="mt-4 rounded-xl border border-border bg-muted/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Dot tone={windowTone} />{windowState}
                    <span className="font-normal text-muted-foreground">· {when(s.window_start)} to {when(s.window_end)}</span>
                  </div>
                  {(w.active || w.upcoming) && <Badge variant="outline" icon={<Hourglass className="size-3" />}>{w.active ? `${timeLeft(leftMs)} left` : `Starts in ${timeLeft(leftMs)}`}</Badge>}
                </div>
                <Meter className="mt-3" value={w.used} max={w.max} warnAt={80} dangerAt={100} />
                <div className="mt-2 flex justify-between text-xs tabular-nums text-muted-foreground">
                  <span>{w.used.toLocaleString()} of {w.max.toLocaleString()} used</span>
                  <span>{Math.max(0, w.max - w.used).toLocaleString()} places left</span>
                </div>
              </div>
            )}
          </Row>
        </div>
      </Section>

      {/* 2. Waitlist */}
      <Section
        title="Waitlist"
        description="People turned away while sign-ups were paused or full. Letting someone in emails them, and they can sign up even while sign-ups are paused."
      >
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <PillTabs
            tabs={[
              { id: "waiting", label: `Waiting ${data.waitlist.waiting.toLocaleString()}` },
              { id: "let_in", label: `Let in ${data.waitlist.letIn.toLocaleString()}` },
              { id: "joined", label: `Signed up ${data.waitlist.joined.toLocaleString()}` },
              { id: "all", label: "Everyone" },
            ]}
            activeId={filter}
            onChange={(id) => setFilter(id as typeof filter)}
            layoutId="launch-waitlist-tabs"
          />
          {picked.size > 0 ? (
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap text-sm text-muted-foreground">{picked.size} picked</span>
              <Button size="sm" variant="ghost" disabled={saving === "letin"} onClick={() => setPicked(new Set())}>Clear</Button>
              <Button size="sm" disabled={saving === "letin"} onClick={() => void letInPicked()}>
                {saving === "letin" && <Spinner className="mr-2 size-3.5" />}Let in {picked.size === 1 ? "this person" : `these ${picked.size}`}
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap text-sm text-muted-foreground">Let the next</span>
              <Input aria-label="How many people to let in" className="h-8 w-20" type="number" min={1} value={letN} onChange={(e) => setLetN(e.target.value)} />
              <Button size="sm" disabled={saving === "letin" || !data.waitlist.waiting} onClick={() => void letIn()}>
                {saving === "letin" && <Spinner className="mr-2 size-3.5" />}Let in
              </Button>
            </div>
          )}
        </div>
        {people.length === 0 ? (
          <Empty className="py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon"><Inbox /></EmptyMedia>
              <EmptyTitle>Nobody here</EmptyTitle>
              <EmptyDescription>People turned away by the pause or a full window show up here.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10 pl-5 sm:pl-6">
                  {waitingShown.length > 0 && <Checkbox aria-label="Pick everyone waiting" checked={allPicked} onCheckedChange={(on) => toggleAll(!!on)} />}
                </TableHead>
                <TableHead>Person</TableHead>
                <TableHead>Tried with</TableHead>
                <TableHead className="text-right">Tries</TableHead>
                <TableHead>Waiting since</TableHead>
                <TableHead className="pr-5 text-right sm:pr-6">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {people.map((p) => (
                <TableRow key={p._id} data-state={picked.has(p._id) ? "selected" : undefined}>
                  <TableCell className="w-10 pl-5 sm:pl-6">
                    {p.status === "waiting" && <Checkbox aria-label={`Pick ${p.email}`} checked={picked.has(p._id)} onCheckedChange={(on) => togglePick(p._id, !!on)} />}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium text-foreground">{p.name || p.email}</div>
                    <div className="flex items-center gap-2">
                      {p.name && <div className="text-xs text-muted-foreground">{p.email}</div>}
                      {p.status === "waiting" && (
                        <button
                          onClick={() => void declinePicked(p._id)}
                          disabled={saving === "decline"}
                          className="text-[10px] uppercase tracking-wider font-semibold text-destructive hover:underline"
                        >
                          Decline
                        </button>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="capitalize text-muted-foreground">{p.via === "github" ? "GitHub" : p.via || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{p.tries}</TableCell>
                  <TableCell className="text-muted-foreground">{when(p.createdAt)}</TableCell>
                  <TableCell className="pr-5 text-right sm:pr-6">
                    <Badge variant={p.status === "waiting" ? "warning" : p.status === "let_in" ? "info" : "success"}>{p.status === "waiting" ? "Waiting" : p.status === "let_in" ? `Let in ${when(p.let_in_at)}` : `Signed up ${when(p.joined_at)}`}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Section>

      {/* 3. Free plan */}
      <Section title="Free plan" description="A daily cap for people on the Free plan, on top of their plan's token limits.">
        <Row
          title="Messages a day"
          description={<>How many messages one Free person can send a day. Resets at midnight (India time). <span className="whitespace-nowrap">-1 means no limit.</span></>}
          control={<>
            <Input aria-label="Messages a day" className="h-9 w-24" type="number" min={-1} value={freeLimit} onChange={(e) => setFreeLimit(e.target.value)} />
            <Button size="sm" disabled={saving === "free" || freeLimit === String(data.freePlan.messagesPerDay) || freeLimit.trim() === ""} onClick={() => void save("free", { free_messages_per_day: Number(freeLimit) }, "Free plan's messages a day saved.")}>
              {saving === "free" && <Spinner className="mr-2 size-3.5" />}Save
            </Button>
          </>}
        />
      </Section>

      {/* 4. Claude this month */}
      <Section title="Claude this month" description={`What Claude has used so far this month. The key stops at ${usd0(cap)} a month, so it can never go above that.`}>
        <div className="divide-y divide-border">
          <div className="px-5 py-5 sm:px-6">
            {spend ? (
              <>
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div className="text-3xl font-semibold tabular-nums tracking-tight text-foreground">{usd(spent)}<span className="text-lg font-medium text-muted-foreground"> of {usd0(cap)}</span></div>
                  <div className="text-sm tabular-nums text-muted-foreground">{usd(Math.max(0, cap - spent))} left · {Math.round(spendPct)}% used</div>
                </div>
                <Meter className="mt-3" value={spent} max={cap} />
                {spend.byModel.length > 0 && (
                  <div className="mt-5 space-y-3">
                    {spend.byModel.map((m) => (
                      <div key={m.model} className="grid grid-cols-[minmax(0,140px)_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[180px_1fr_150px]">
                        <span className="truncate text-foreground">{modelName(m.model)}</span>
                        <Progress value={(m.usd / topModelUsd) * 100} className="[&_[data-slot=progress-track]]:h-1.5 [&_[data-slot=progress-track]]:bg-muted [&_[data-slot=progress-indicator]]:bg-foreground/70" />
                        <span className="text-right tabular-nums text-muted-foreground"><span className="font-medium text-foreground">{usd(m.usd)}</span> · {m.requests.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">The spend could not be read right now.</p>
            )}
          </div>
          <Row
            title="Monthly Claude limit"
            description="The most Claude can use in a month (the key's limit in the Claude Console)."
            control={<>
              <Input aria-label="Monthly Claude limit in dollars" className="h-9 w-28" type="number" min={0} value={credit} onChange={(e) => setCredit(e.target.value)} />
              <Button size="sm" variant="outline" disabled={saving === "credit" || credit === String(s.claude_credit_usd) || credit.trim() === ""} onClick={() => void save("credit", { claude_credit_usd: Number(credit) }, "Monthly Claude limit saved.")}>
                {saving === "credit" && <Spinner className="mr-2 size-3.5" />}Save
              </Button>
            </>}
          />
        </div>
      </Section>

      {/* 5. What the $500 covers */}
      {data.planCost && (
        <Section
          title={`What the ${usd0(cap)} covers`}
          description={`If people use every token their plan gives them, how many of them the ${usd0(cap)} a month covers. Change the plan limits in Plans & Billing.`}
        >
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-5 sm:pl-6">Plan</TableHead>
                <TableHead className="text-right">People now</TableHead>
                <TableHead className="text-right">One person, full use</TableHead>
                <TableHead className="text-right">People the {usd0(cap)} covers</TableHead>
                <TableHead className="pr-5 text-right sm:pr-6">Now</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.planCost.rows.map((r) => {
                const one = r.perUser;
                const covers = one && one > 0 ? Math.floor(cap / one) : null;
                const share = one === null ? null : Math.min(100, (one / cap) * 100);
                const ok = covers === null ? one !== null : r.users <= covers;
                return (
                  <TableRow key={r.key}>
                    <TableCell className="pl-5 font-medium sm:pl-6">{r.name}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{r.users.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{share === null ? "No limit" : `${share < 1 ? share.toFixed(1) : Math.round(share)}% of the ${usd0(cap)}`}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{one === null ? "—" : covers === null ? "Everyone" : covers.toLocaleString()}</TableCell>
                    <TableCell className="pr-5 text-right sm:pr-6">
                      {one === null ? <Badge variant="danger">No limit set</Badge> : ok ? <Badge variant="success">Covered</Badge> : <Badge variant="warning">More than it covers</Badge>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="border-t border-border px-5 py-3 text-xs text-muted-foreground sm:px-6">
            Most people use far less than their full plan. Whatever happens, Claude stops at {usd0(cap)} a month.
          </div>
        </Section>
      )}

      {s.updated_by && <p className="text-center text-xs text-muted-foreground">Last changed by {s.updated_by}{s.updatedAt ? ` · ${when(s.updatedAt)}` : ""}</p>}
    </div>
  );
}

export default LaunchPage;
