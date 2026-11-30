// Super Admin > Launch (owner, 2026-11-30, for the January launch): everything for the launch on one page, each
// control with a short line saying what it does.
//   1. Pause new sign-ups (one switch)
//   2. The sign-up window: start, end and how many new accounts, with a live "X of Y used" bar and the time left
//   3. The waitlist: the people turned away, and "Let the next N in" (each is emailed)
//   4. The Free plan's messages a day
//   5. The month's Claude spend against the credit
// People who already have an account are never stopped by any of this: only new accounts are counted.
// The server: GET/PUT /api/super-admin/launch, POST /api/super-admin/launch/let-in (controllers/super-admin/launch.controller.js).
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Clock, Hourglass, MessageSquare, RefreshCw, Rocket, ShieldAlert, UserPlus, Users, Wallet } from "lucide-react";
import { Button } from "@/components/marketing_ui/button";
import { Input } from "@/components/marketing_ui/input";
import { Switch } from "@/components/marketing_ui/switch";
import { Skeleton } from "@/components/marketing_ui/skeleton";
import { Spinner } from "@/components/marketing_ui/spinner";
import { apiClient } from "@/lib/apiClient";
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

const card = "bg-card border border-border rounded-xl shadow-sm p-4 sm:p-5";
const help = "text-[13px] leading-5 text-muted-foreground";
const label = "text-[13px] font-medium text-foreground";

// A date as the value of a datetime-local box (this computer's time), and back
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
function timeLeft(ms: number) {
  if (ms <= 0) return "0m";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec}s`;
}
const usd = (n: number) => `$${(Math.round(n * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errText = (e: unknown, fallback: string) => (e as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

function Bar({ value, max, tone = "bg-foreground" }: { value: number; max: number; tone?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full rounded-full transition-[width] duration-500", tone)} style={{ width: `${Math.max(pct ? 2 : 0, pct)}%` }} />
    </div>
  );
}

function SectionHead({ icon: Icon, title, line }: { icon: typeof Rocket; title: string; line: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground"><Icon className="size-[18px]" /></span>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
        <p className={help}>{line}</p>
      </div>
    </div>
  );
}

export function LaunchPage() {
  const [data, setData] = useState<Launch | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  // The boxes being edited (kept apart from the server's values until Save)
  const [win, setWin] = useState({ start: "", end: "", max: "" });
  const [freeLimit, setFreeLimit] = useState("");
  const [credit, setCredit] = useState("");
  const [letN, setLetN] = useState("10");
  const [filter, setFilter] = useState<"waiting" | "let_in" | "joined" | "all">("waiting");

  const fill = useCallback((d: Launch) => {
    setData(d);
    setWin({ start: toLocalInput(d.settings.window_start), end: toLocalInput(d.settings.window_end), max: d.settings.window_max ? String(d.settings.window_max) : "" });
    setFreeLimit(String(d.freePlan.messagesPerDay));
    setCredit(String(d.settings.claude_credit_usd));
  }, []);

  const load = useCallback(async (quiet = false) => {
    try {
      const r = await apiClient.get<Launch & { success: boolean }>("/api/super-admin/launch");
      // (a quiet refresh keeps what is being typed: only the live numbers change)
      if (quiet) setData(r.data); else fill(r.data);
    } catch (e) {
      if (!quiet) toast.error(errText(e, "Could not load the launch settings."));
    } finally { setLoading(false); }
  }, [fill]);

  useEffect(() => { void load(); }, [load]);
  // The live numbers every 10 seconds, the clock every second
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void load(true); }, 10000); return () => clearInterval(t); }, [load]);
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

  const people = useMemo(() => (data?.waitlist.people || []).filter((p) => filter === "all" || p.status === filter), [data, filter]);

  if (loading && !data) {
    return (
      <div className="flex w-full max-w-5xl flex-col gap-5 mx-auto px-4 py-4 sm:p-6 lg:p-8">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40 w-full rounded-xl" />)}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-8">
        <div className={cn(card, "flex items-center justify-between gap-4")}>
          <p className="text-sm text-foreground">Could not load the launch settings.</p>
          <Button variant="outline" size="sm" onClick={() => void load()}>Try again</Button>
        </div>
      </div>
    );
  }

  const s = data.settings;
  const w = data.window;
  const winState = w.active ? "Running" : w.upcoming ? "Not started" : w.start && w.end && w.end <= now ? "Ended" : "Off";
  const leftMs = w.active ? Math.max(0, (w.end || 0) - now) : w.upcoming ? Math.max(0, (w.start || 0) - now) : 0;
  const full = w.active && w.max > 0 && w.used >= w.max;
  const winChanged = win.start !== toLocalInput(s.window_start) || win.end !== toLocalInput(s.window_end) || win.max !== (s.window_max ? String(s.window_max) : "");
  const spend = data.claude;
  const spendPct = spend && spend.creditUsd > 0 ? (spend.usd / spend.creditUsd) * 100 : 0;

  return (
    <div className="flex w-full max-w-5xl flex-col gap-5 mx-auto px-4 py-4 sm:p-6 lg:p-8 pb-12">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-foreground">Launch</h1>
          <p className={help}>Control new sign-ups, the waitlist and the Free plan for the launch. People who already have an account can always sign in, on any device.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="mr-2 size-3.5" />Refresh</Button>
      </div>

      {/* 1. Pause new sign-ups */}
      <section className={card}>
        <div className="flex items-start justify-between gap-4">
          <SectionHead icon={UserPlus} title="Pause new sign-ups" line="When on, nobody new can make an account. They go on the waitlist instead. Existing accounts still sign in." />
          <div className="flex shrink-0 items-center gap-2 pt-1">
            {saving === "pause" && <Spinner className="size-3.5" />}
            <span className={cn("text-[13px] font-medium", s.signups_paused ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>{s.signups_paused ? "Paused" : "Open"}</span>
            <Switch checked={s.signups_paused} disabled={saving === "pause"} aria-label="Pause new sign-ups" onCheckedChange={(on) => void save("pause", { signups_paused: on }, on ? "New sign-ups are paused." : "New sign-ups are open again.")} />
          </div>
        </div>
      </section>

      {/* 2. The sign-up window */}
      <section className={card}>
        <SectionHead icon={Clock} title="Sign-up window" line="Between the start and the end, at most this many new accounts can be made. When it's full, the rest go on the waitlist until the window ends or you raise the number." />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5"><span className={label}>Start</span>
            <Input type="datetime-local" value={win.start} onChange={(e) => setWin((v) => ({ ...v, start: e.target.value }))} className="h-10" />
          </label>
          <label className="flex flex-col gap-1.5"><span className={label}>End</span>
            <Input type="datetime-local" value={win.end} onChange={(e) => setWin((v) => ({ ...v, end: e.target.value }))} className="h-10" />
          </label>
          <label className="flex flex-col gap-1.5"><span className={label}>New accounts allowed</span>
            <Input type="number" min={0} placeholder="e.g. 200" value={win.max} onChange={(e) => setWin((v) => ({ ...v, max: e.target.value }))} className="h-10" />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={!winChanged || saving === "window"} onClick={() => void save("window", { window_start: fromLocalInput(win.start), window_end: fromLocalInput(win.end), window_max: Number(win.max) || 0 }, "Sign-up window saved.")}>
            {saving === "window" && <Spinner className="mr-2 size-3.5" />}Save window
          </Button>
          {(s.window_start || s.window_end || s.window_max > 0) && (
            <Button size="sm" variant="ghost" disabled={saving === "window"} onClick={() => void save("window", { window_start: null, window_end: null, window_max: 0 }, "Sign-up window removed.")}>Remove window</Button>
          )}
        </div>

        {w.start && w.end && w.max > 0 && (
          <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="text-[15px] font-semibold text-foreground tabular-nums">{w.used.toLocaleString()} of {w.max.toLocaleString()} used</div>
              <div className="flex items-center gap-3 text-[13px] text-muted-foreground">
                <span className={cn("rounded-full px-2 py-0.5 text-[12px] font-medium", w.active ? (full ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400") : "bg-muted text-muted-foreground")}>{full ? "Full" : winState}</span>
                {(w.active || w.upcoming) && <span className="inline-flex items-center gap-1 tabular-nums"><Hourglass className="size-3.5" />{w.active ? `${timeLeft(leftMs)} left` : `starts in ${timeLeft(leftMs)}`}</span>}
              </div>
            </div>
            <div className="mt-2"><Bar value={w.used} max={w.max} tone={full ? "bg-amber-500" : "bg-foreground"} /></div>
            <p className="mt-2 text-[12px] text-muted-foreground">{when(s.window_start)} to {when(s.window_end)} · {Math.max(0, w.max - w.used).toLocaleString()} places left</p>
          </div>
        )}
      </section>

      {/* 3. Waitlist */}
      <section className={card}>
        <SectionHead icon={Users} title="Waitlist" line="People turned away while sign-ups were paused or full. Letting someone in emails them, and they can then sign up even while sign-ups are paused." />
        <div className="mt-4 grid grid-cols-3 gap-3">
          {([["Waiting", data.waitlist.waiting, "waiting"], ["Let in", data.waitlist.letIn, "let_in"], ["Signed up", data.waitlist.joined, "joined"]] as const).map(([name, n, key]) => (
            <button key={key} type="button" onClick={() => setFilter(key)} className={cn("min-w-0 rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer", filter === key ? "border-foreground/40 bg-muted" : "border-border bg-muted/40 hover:bg-muted")}>
              <div className="text-xs text-muted-foreground">{name}</div>
              <div className="text-2xl font-semibold text-foreground tabular-nums">{n.toLocaleString()}</div>
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1.5"><span className={label}>Let the next</span>
            <Input type="number" min={1} value={letN} onChange={(e) => setLetN(e.target.value)} className="h-10 w-28" />
          </label>
          <Button disabled={saving === "letin" || !data.waitlist.waiting} onClick={() => void letIn()} className="h-10">
            {saving === "letin" && <Spinner className="mr-2 size-3.5" />}Let them in
          </Button>
          <p className={cn(help, "basis-full")}>The ones who have waited longest go first. Each gets an email that they can sign up now.</p>
        </div>
        <div className="mt-4 overflow-hidden rounded-lg border border-border">
          <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2 text-[12px] text-muted-foreground">
            <span>{filter === "all" ? "Everyone" : filter === "waiting" ? "Waiting" : filter === "let_in" ? "Let in, not signed up yet" : "Signed up"} · {people.length.toLocaleString()}</span>
            <button type="button" onClick={() => setFilter("all")} className={cn("cursor-pointer hover:text-foreground", filter === "all" && "text-foreground")}>Show everyone</button>
          </div>
          {people.length === 0 ? (
            <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">Nobody here.</p>
          ) : (
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-card text-left text-[12px] text-muted-foreground">
                  <tr><th className="px-3 py-2 font-medium">Email</th><th className="px-3 py-2 font-medium">Tried with</th><th className="px-3 py-2 font-medium">Tries</th><th className="px-3 py-2 font-medium">Since</th><th className="px-3 py-2 font-medium">Status</th></tr>
                </thead>
                <tbody>
                  {people.map((p) => (
                    <tr key={p._id} className="border-t border-border">
                      <td className="px-3 py-2"><div className="font-medium text-foreground [overflow-wrap:anywhere]">{p.email}</div>{p.name && <div className="text-[12px] text-muted-foreground">{p.name}</div>}</td>
                      <td className="px-3 py-2 capitalize text-muted-foreground">{p.via || "—"}</td>
                      <td className="px-3 py-2 tabular-nums text-muted-foreground">{p.tries}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{when(p.createdAt)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{p.status === "waiting" ? "Waiting" : p.status === "let_in" ? `Let in ${when(p.let_in_at)}` : `Signed up ${when(p.joined_at)}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 4. Free plan: messages a day */}
      <section className={card}>
        <SectionHead icon={MessageSquare} title="Free plan: messages a day" line="How many messages one person on the Free plan can send a day. It resets at midnight (India time). -1 means no limit." />
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1.5"><span className={label}>Messages a day</span>
            <Input type="number" min={-1} value={freeLimit} onChange={(e) => setFreeLimit(e.target.value)} className="h-10 w-32" />
          </label>
          <Button disabled={saving === "free" || freeLimit === String(data.freePlan.messagesPerDay) || freeLimit.trim() === ""} onClick={() => void save("free", { free_messages_per_day: Number(freeLimit) }, "Free plan's messages a day saved.")} className="h-10">
            {saving === "free" && <Spinner className="mr-2 size-3.5" />}Save
          </Button>
          <span className="pb-2.5 text-[13px] text-muted-foreground">Now: {data.freePlan.messagesPerDay < 0 ? "no limit" : `${data.freePlan.messagesPerDay} a day`}</span>
        </div>
      </section>

      {/* 5. Claude spend this month */}
      <section className={card}>
        <SectionHead icon={Wallet} title="Claude spend this month" line="What Claude has cost so far this month, against the monthly credit. Counted from our own usage log, so it can differ a little from Anthropic's bill." />
        {spend ? (
          <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="text-[15px] font-semibold text-foreground tabular-nums">{usd(spend.usd)} of {usd(spend.creditUsd)}</div>
              <div className={cn("text-[13px] font-medium tabular-nums", spendPct > 90 ? "text-destructive" : spendPct > 75 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                {usd(Math.max(0, spend.creditUsd - spend.usd))} left · {Math.round(spendPct)}% used
              </div>
            </div>
            <div className="mt-2"><Bar value={spend.usd} max={spend.creditUsd} tone={spendPct > 90 ? "bg-destructive" : spendPct > 75 ? "bg-amber-500" : "bg-foreground"} /></div>
            {spend.byModel.length > 0 && (
              <ul className="mt-3 grid gap-1 sm:grid-cols-2">
                {spend.byModel.map((m) => (
                  <li key={m.model} className="flex items-center justify-between gap-3 text-[13px]"><span className="truncate text-muted-foreground">{m.model} · {m.requests.toLocaleString()} requests</span><span className="shrink-0 tabular-nums text-foreground">{usd(m.usd)}</span></li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className={cn(help, "mt-4")}>The spend could not be read right now.</p>
        )}
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1.5"><span className={label}>Monthly credit (USD)</span>
            <Input type="number" min={0} value={credit} onChange={(e) => setCredit(e.target.value)} className="h-10 w-32" />
          </label>
          <Button variant="outline" disabled={saving === "credit" || credit === String(s.claude_credit_usd) || credit.trim() === ""} onClick={() => void save("credit", { claude_credit_usd: Number(credit) }, "Monthly credit saved.")} className="h-10">
            {saving === "credit" && <Spinner className="mr-2 size-3.5" />}Save
          </Button>
        </div>
      </section>

      {/* 6. Worst case per plan */}
      {data.planCost && (
        <section className={card}>
          <SectionHead icon={ShieldAlert} title="Worst case per plan" line="The most one person can cost in a month if they use every token their plan gives: the normal pool (answered by Claude Haiku once Cloudflare's free part is used up) plus the weekly Claude amount (Sonnet, Opus, Fable). Change these numbers in Plans & Billing." />
          <div className="mt-4 overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-[13px]">
              <thead className="bg-muted/40 text-left text-[12px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Plan</th>
                  <th className="px-3 py-2 text-right font-medium">Normal pool / month</th>
                  <th className="px-3 py-2 text-right font-medium">Claude amount / month</th>
                  <th className="px-3 py-2 text-right font-medium">Per person / month</th>
                  <th className="px-3 py-2 text-right font-medium">People</th>
                  <th className="px-3 py-2 text-right font-medium">If all use it all</th>
                </tr>
              </thead>
              <tbody>
                {data.planCost.rows.map((r) => (
                  <tr key={r.key} className="border-t border-border">
                    <td className="px-3 py-2 font-medium text-foreground">{r.name}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{r.poolMonth === null ? "No limit" : usd(r.poolMonth)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{r.claudeMonth === null ? "No limit" : usd(r.claudeMonth)}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums text-foreground">{r.perUser === null ? "No limit" : usd(r.perUser)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{r.users.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-foreground">{r.total === null ? "No limit" : usd(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(() => {
            const credit = s.claude_credit_usd || 0;
            const over = data.planCost.total > credit;
            const freeRow = data.planCost.rows.find((r) => r.key === "free");
            const freeFit = freeRow?.perUser ? Math.floor(credit / freeRow.perUser) : null;
            return (
              <div className={cn("mt-3 rounded-lg border p-3 text-[13px] leading-5", over ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300" : "border-border bg-muted/40 text-muted-foreground")}>
                <div className="font-medium">{usd(data.planCost.total)} a month if everyone used everything, against {usd(credit)} of Claude credit.</div>
                {freeFit !== null && <div className="mt-0.5">The credit covers about {freeFit.toLocaleString()} Free people using all of their plan.</div>}
                {data.planCost.anyUnlimited && <div className="mt-0.5">A plan with no limit has no worst case: its people can cost any amount.</div>}
              </div>
            );
          })()}
        </section>
      )}

      {s.updated_by && <p className="text-center text-[12px] text-muted-foreground">Last changed by {s.updated_by}{s.updatedAt ? ` · ${when(s.updatedAt)}` : ""}</p>}
    </div>
  );
}

export default LaunchPage;
