// Studio's Project tab, desktop app: Mastero puts a folder project on GitHub in one step (a new repo with the name the
// user types, the folder's code pushed to it, the project linked to it), and Push sends the folder's changes with the
// commit message the user types. Server: routes/ide.routes.js /mastero and /push-here.
import { useEffect, useState } from "react";
import { Spinner } from "@/components/marketing_ui/spinner";
import { ArrowRight, Check, Copy, ExternalLink, FolderGit2, Globe, Lock } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/marketing_ui/dialog";
import { fetchWithRescue } from "@/lib/rescue";
import { readPageCache, writePageCache } from "@/lib/desktopPageCache";
import { remember, thisDeviceId } from "../utils/projectCopies";

const backendUrl = import.meta.env.VITE_API_URL || "https://api.classgrid.in";
const GITHUB_ICON = "https://cdn.classgrid.in/classgrid_intgration/github-icon.svg";
const VERCEL_ICON = "https://cdn.classgrid.in/classgrid_intgration/vercel-icon-svgrepo-com.svg";
const dialogCls = "grid-cols-[minmax(0,1fr)] gap-0 p-0 overflow-hidden rounded-xl bg-white dark:!bg-[#1e1e1e] ring-black/10 dark:ring-white/10 shadow-2xl";
const btn = "h-8 px-3 rounded-md text-[13px] transition-[background-color,opacity,transform] duration-150 active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100 cursor-pointer disabled:cursor-default";
const cancelCls = `${btn} border border-black/10 dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]`;
const goCls = `${btn} bg-foreground text-background font-medium hover:opacity-90`;
const boxCls = "rounded-lg border border-black/10 dark:border-white/[0.08] bg-black/[0.02] dark:bg-[#161616]";

type Project = { id: string; name: string; repo: string | null; logo?: string | null; mastero?: boolean; masteroPending?: boolean };
type Account = { login: string | null; name: string | null; avatar: string | null };

const NEW_SERVER = "This needs the newest Classgrid server, which isn't live yet. Try again after the next update.";
async function post(path: string, body: Record<string, unknown>) {
  const res = await fetchWithRescue(`${backendUrl}/api/ide${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deviceId: thisDeviceId(), ...body }),
  }).catch(() => null);
  if (!res) return { ok: false, data: { error: "Classgrid can't be reached. Check your internet, then try again." } };
  if (res.status === 404) return { ok: false, data: { error: NEW_SERVER } };
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

// The user's GitHub account (who the repo will belong to): null when not connected, undefined only until the very
// first check. The last answer is kept while the app runs and on this computer (desktopPageCache), so the dialogs
// open with it at once and check again quietly; the Project tab checks ahead (warmGithubAccount).
const ACCOUNT_CACHE = "github:me";
let knownAccount: Account | null | undefined = readPageCache<Account | null>(ACCOUNT_CACHE);
const accountWatchers = new Set<(a: Account | null) => void>();
let checking: Promise<void> | null = null;
export function warmGithubAccount() {
  if (checking) return checking;
  checking = fetchWithRescue(`${backendUrl}/api/ide/github/me`, { credentials: "include" })
    .then(async (r) => { const d = await r.json().catch(() => ({})); return r.ok ? (d as Account) : null; })
    .catch(() => (knownAccount === undefined ? null : knownAccount) as Account | null)
    .then((a) => {
      knownAccount = a;
      writePageCache(ACCOUNT_CACHE, a);
      accountWatchers.forEach((w) => w(a));
    })
    .finally(() => { checking = null; });
  return checking;
}
function useGithubAccount(open: boolean) {
  const [account, setAccount] = useState<Account | null | undefined>(knownAccount);
  useEffect(() => {
    if (!open) return;
    setAccount(knownAccount);
    accountWatchers.add(setAccount);
    void warmGithubAccount();
    // GitHub connected in the computer's browser meanwhile: shown when the user comes back to the app
    const check = () => void warmGithubAccount();
    window.addEventListener("focus", check);
    return () => { accountWatchers.delete(setAccount); window.removeEventListener("focus", check); };
  }, [open]);
  return account;
}
const connectGithub = () => window.dispatchEvent(new CustomEvent("open-ai-hub", { detail: { tab: "plugins", quiet: true } }));

// After the repo is made and pushed, the chat's AI takes over (a hidden message): one card at a time on the chat box
// (mastero_ask), in this order: the project's name, its photo (optional, can be skipped), then Finish. Only after Finish
// does it explain, in a few simple words with the links each on its own line. The message says it is a new start, so an
// earlier Mastero try in the same chat never mixes in.
// (made: a new repo was made and pushed; otherwise the project kept the GitHub repo it already had)
function startMasteroChat(repo: string, folder: string, made: { isPrivate: boolean } | null) {
  const text = [
    made
      ? `[SYSTEM: Mastero] I pressed Mastero in the side pane's Project tab. Classgrid already did this: made the ${made.isPrivate ? "private" : "public"} GitHub repo ${repo}, pushed the code in my folder ${folder} to it from my computer, and linked the project to it. Mastero isn't finished yet: it becomes a Mastero project (the same project on my computer and in the Classgrid cloud, with GitHub as its master copy) only when I confirm at the end.`
      : `[SYSTEM: Mastero] I pressed Mastero in the side pane's Project tab. My folder ${folder} was already on GitHub as ${repo}, so Classgrid kept that repo (no new repo was made and nothing was pushed) and linked the project to it. Mastero isn't finished yet: it becomes a Mastero project (the same project on my computer and in the Classgrid cloud, with GitHub as its master copy) only when I confirm at the end.`,
    "Forget any earlier Mastero steps in this chat: this is a new start, from step 1. Finish Mastero with me, one step at a time:",
    '1. Call mastero_ask with ask "name" and a short, nice name suggestion, then end your answer.',
    '2. When I answer, call mastero_ask with ask "logo" (the photo is optional: say in a few words that I can skip it), then end your answer.',
    '3. When I answer, call mastero_ask with ask "confirm", then end your answer. Don\'t explain anything yet.',
    "4. Only after I finish, tell me what changed, in your own simple words, like talking to a friend: not a list of rules, no technical words (no branch, pull request, revert). Start with one line saying it's done, then at most 4 short bullet points, one easy sentence each, about what matters to me now: my code is kept on GitHub; my changes go there by themselves after each answer (I can switch that to asking first in Settings → Mastero); if I don't like a change, I just tell you and you take it back; and I can use it from the website or my phone too.",
    "Then a line \"Learn more:\" with each link on its own line as a bullet with a short name as the link text, exactly like this:",
    "- [Mastero projects](https://classgrid.in/docs/mastero)",
    "- [Using it in the cloud](https://classgrid.in/docs/projects-cloud-and-computer)",
    "- [Undo a change](https://classgrid.in/docs/review-and-undo)",
    "Nothing more. Keep these details for later, only when I ask: in the cloud the Classgrid GitHub app must be installed on the repo (Projects page → Install app) and pushes from there go to a classgrid/ branch with a pull request I merge on GitHub; the cloud runs Node.js (Node 20 / TypeScript) and Python (3.13) projects, other kinds run on my computer; the cloud keeps the code only while it's in use (5 minutes after the code editor closes, 30 minutes without use on the chat page; unpushed work is saved to a classgrid-backup-… branch first); a change already on GitHub is undone with git revert; it can go live on my own Vercel when I ask (https://classgrid.in/docs/deploy-with-vercel).",
  ].join("\n");
  window.dispatchEvent(new CustomEvent("agent:ask", { detail: { text, hidden: true } }));
}

// Desktop app: what a project's folder already has online, read on this computer (works without Vercel connected):
// the GitHub repo its origin points to, and the Vercel project it was deployed as (.vercel/project.json, written by
// Vercel's own CLI). undefined while reading.
export type FolderOnline = { repo: string | null; vercel: string | null };
type Desk = { githubRepo?: (folder: string) => Promise<string | null>; readFile?: (folder: string, rel: string) => Promise<{ content?: string; error?: string }> };
export function useFolderOnline(folder: string | null | undefined) {
  const [found, setFound] = useState<FolderOnline | undefined>(undefined);
  useEffect(() => {
    const d = (window as unknown as { classgridDesktop?: Desk }).classgridDesktop;
    if (!folder || !d?.githubRepo) { setFound({ repo: null, vercel: null }); return; }
    let off = false;
    setFound(undefined);
    Promise.all([
      d.githubRepo(folder).catch(() => null),
      d.readFile?.(folder, ".vercel/project.json").then((r) => {
        try { const v = JSON.parse(r?.content || "null"); return v?.projectId ? String(v.projectName || "Vercel project") : null; } catch { return null; }
      }).catch(() => null) ?? null,
    ]).then(([repo, vercel]) => { if (!off) setFound({ repo: repo || null, vercel: vercel || null }); });
    return () => { off = true; };
  }, [folder]);
  return found;
}

// Who the repo goes to: the GitHub account, or a button to connect one
function AccountRow({ account, onConnect }: { account: Account | null | undefined; onConnect: () => void }) {
  return (
    <div className={`${boxCls} flex items-center gap-2.5 h-12 px-3`}>
      {account === undefined ? (
        <>
          <img src={GITHUB_ICON} alt="" className="size-5 dark:invert opacity-70" />
          <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">GitHub</p>
        </>
      ) : account ? (
        <>
          {account.avatar ? <img src={account.avatar} alt="" className="size-6 rounded-full" /> : <img src={GITHUB_ICON} alt="" className="size-5 dark:invert" />}
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[13px] font-medium">{account.name || account.login}</p>
            {account.login && <p className="truncate text-[11.5px] text-muted-foreground">github.com/{account.login}</p>}
          </div>
          <span className="shrink-0 inline-flex items-center gap-1.5 text-[11.5px] text-[#16825d] dark:text-[#4ec9b0]"><span className="size-1.5 rounded-full bg-current" />Connected</span>
        </>
      ) : (
        <>
          <img src={GITHUB_ICON} alt="" className="size-5 dark:invert opacity-70" />
          <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">GitHub isn't connected</p>
          <button type="button" onClick={onConnect} className={`${goCls} h-7 px-2.5 text-[12px]`}>Connect GitHub</button>
        </>
      )}
    </div>
  );
}

// The top of the card: the project going to GitHub (a check on GitHub once it's there)
function Hero({ project, done }: { project: Project; done?: boolean }) {
  const tile = "size-14 rounded-2xl border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#1e1e1e] overflow-hidden flex items-center justify-center shadow-sm";
  return (
    <div className="relative flex items-center justify-center gap-4 h-32 bg-black/[0.03] dark:bg-black/30 border-b border-black/10 dark:border-white/[0.06]">
      <div className={tile}>{project.logo ? <img src={project.logo} alt="" className="size-full object-cover" /> : <FolderGit2 className="size-6 text-muted-foreground" />}</div>
      <div className="flex items-center gap-1 text-muted-foreground/60">
        <span className="w-8 border-t border-dashed border-current" />
        <ArrowRight className="size-4" />
      </div>
      <div className="relative">
        <div className={tile}><img src={GITHUB_ICON} alt="" className="size-7 dark:invert" /></div>
        {done && <span className="absolute -bottom-1.5 -right-1.5 size-6 rounded-full bg-[#16825d] text-white flex items-center justify-center ring-2 ring-white dark:ring-[#1e1e1e]"><Check className="size-3.5" /></span>}
      </div>
    </div>
  );
}

const folderOf = (name: string) => name.split(/[\\/]/).filter(Boolean).pop() || name;
const repoName = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
const STEPS = ["Making the repo", "Pushing your code", "Linking the project"];

function Footer({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-black/10 dark:border-white/[0.08] bg-black/[0.02] dark:bg-[#1a1a1a]">{children}</div>;
}

// ── Mastero: name the repo, then it's made, pushed and linked ────────────────────────────────────────────────
// already: the GitHub repo (and Vercel project) the project or its folder already has: it is kept, never made twice
export function MasteroDialog({ project, already, open, onClose, onDone }: { project: Project; already?: FolderOnline; open: boolean; onClose: () => void; onDone: (project: Project) => void }) {
  const account = useGithubAccount(open);
  const keptRepo = project.repo || already?.repo || null;
  const [name, setName] = useState("");
  const [isPrivate, setPrivate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // existing: the project kept the repo it had (nothing was made or pushed). Kept here because once it's done the
  // project passed in has its repo, so keptRepo can't tell any more
  const [done, setDone] = useState<{ repo: string; repoUrl: string; existing: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  // Each opening starts clean (only when it opens: the project changing behind the done screen, e.g. its new name
  // from the chat, must not wipe it)
  useEffect(() => {
    if (!open) return;
    setName(repoName(folderOf(project.name))); // a project named by its folder's path: the folder's name
    setPrivate(true);
    setError(null);
    setDone(null);
    setCopied(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // The steps while it works (one request: the push is the long part, so it shows soon after starting). A kept repo has
  // only the one step, so it keeps turning until the answer comes.
  useEffect(() => {
    if (!busy) return;
    setStep(0);
    if (keptRepo) return;
    const t = setTimeout(() => setStep(1), 2500);
    return () => clearTimeout(t);
  }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const wanted = repoName(name);
  const go = async () => {
    if ((!wanted && !keptRepo) || busy || !account) return;
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await post(`/projects/${project.id}/mastero`, { name: wanted, private: isPrivate });
      if (!ok) {
        setError(data.error === "github_not_connected" ? "GitHub isn't connected. Connect it, then try again." : data.error || "Couldn't put this project on GitHub. Try again.");
        if (data.repo) window.dispatchEvent(new Event("studio:projects-changed"));
        return;
      }
      setStep(2);
      setDone({ repo: data.repo, repoUrl: data.repoUrl, existing: !!data.existing });
      if (data.project) { remember(data.project); onDone(data.project); }
      startMasteroChat(data.repo, folderOf(project.name), data.existing ? null : { isPrivate });
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!done) return;
    try { await navigator.clipboard.writeText(done.repoUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { toast.error("Couldn't copy the link"); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent showCloseButton={false} overlayClassName="bg-black/50 supports-backdrop-filter:backdrop-blur-none" className={`sm:max-w-[27rem] ${dialogCls}`}>
        <Hero project={project} done={!!done} />
        {done ? (
          <>
            <div className="px-5 pt-4 pb-5">
              <DialogTitle className="text-[15px] font-medium">{folderOf(project.name)} is on GitHub</DialogTitle>
              <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">{done.existing ? "It kept its GitHub repo." : "Your code is pushed and the project is linked."} Now finish in the chat, one step at a time: give the project a name, add a photo if you like (you can skip it), then press Finish. It becomes a Mastero project only then.</DialogDescription>
              <div className={`${boxCls} mt-3 flex items-center gap-2 h-10 pl-3 pr-1`}>
                <span className="flex-1 min-w-0 truncate font-mono text-[12.5px] text-muted-foreground">{done.repoUrl}</span>
                <button type="button" onClick={copy} className="shrink-0 flex items-center justify-center size-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer" title="Copy link" aria-label="Copy link">
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                </button>
              </div>
            </div>
            <Footer>
              <button type="button" onClick={onClose} className={cancelCls}>Go to the chat</button>
              <a href={done.repoUrl} target="_blank" rel="noreferrer" className={`${goCls} inline-flex items-center gap-1.5`}>Open on GitHub <ExternalLink className="size-3.5" /></a>
            </Footer>
          </>
        ) : (
          <>
            <div className="px-5 pt-4 pb-5 flex flex-col gap-3">
              <div>
                <DialogTitle className="text-[15px] font-medium">Mastero</DialogTitle>
                <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">{keptRepo ? "This project is on GitHub already. Mastero keeps its repo (nothing new is made), then you finish it in the chat." : "Makes a GitHub repo for this project, pushes your code to it and links it. Then you finish it in the chat."}</DialogDescription>
              </div>
              <AccountRow account={account} onConnect={() => { connectGithub(); onClose(); }} />
              {busy ? (
                <div className="flex flex-col gap-2 py-1">
                  {(keptRepo ? ["Linking the project"] : STEPS).map((label, i) => (
                    <div key={label} className={`flex items-center gap-2.5 text-[13px] ${i > step ? "text-muted-foreground/60" : ""}`}>
                      {i < step ? <Check className="size-4 text-[#16825d] dark:text-[#4ec9b0]" />
                        : i === step ? <Spinner className="size-4" />
                        : <span className="size-4 flex items-center justify-center"><span className="size-1.5 rounded-full bg-current" /></span>}
                      {label}{i === 1 && i === step ? <span className="text-muted-foreground"> · a big folder takes a minute</span> : null}
                    </div>
                  ))}
                </div>
              ) : keptRepo ? (
                <div className={`${boxCls} flex flex-col divide-y divide-black/10 dark:divide-white/[0.06]`}>
                  <a href={`https://github.com/${keptRepo}`} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 h-11 px-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.03]">
                    <img src={GITHUB_ICON} alt="" className="size-4 dark:invert" />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-mono">{keptRepo}</span>
                    <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
                  </a>
                  {already?.vercel && (
                    <div className="flex items-center gap-2.5 h-11 px-3">
                      <img src={VERCEL_ICON} alt="" className="size-4 dark:invert" />
                      <span className="min-w-0 flex-1 truncate text-[13px]">{already.vercel}</span>
                      <span className="shrink-0 text-[11.5px] text-muted-foreground">On Vercel</span>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12px] text-muted-foreground" htmlFor="mastero-name">Repo name</label>
                    <div className="flex items-center h-9 rounded-md border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#161616] focus-within:border-black/30 dark:focus-within:border-white/25">
                      {account?.login && <span className="shrink-0 pl-3 pr-1 text-[13px] text-muted-foreground">{account.login} /</span>}
                      <input
                        id="mastero-name"
                        autoFocus
                        data-no-ring
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") go(); }}
                        maxLength={60}
                        className={`min-w-0 flex-1 h-full ${account?.login ? "pl-1" : "pl-3"} pr-3 bg-transparent text-[13px] outline-none`}
                      />
                    </div>
                    {name.trim() && wanted !== name.trim() && <p className="text-[12px] text-muted-foreground">On GitHub it will be <span className="font-mono text-foreground/80">{wanted || "…"}</span></p>}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {([true, false] as const).map((priv) => (
                      <button
                        key={String(priv)}
                        type="button"
                        onClick={() => setPrivate(priv)}
                        className={`flex items-start gap-2 p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${isPrivate === priv ? "border-foreground/40 bg-black/[0.03] dark:bg-white/[0.04]" : "border-black/10 dark:border-white/[0.08] hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"}`}
                      >
                        {priv ? <Lock className="size-4 mt-0.5 shrink-0" /> : <Globe className="size-4 mt-0.5 shrink-0" />}
                        <span className="leading-tight">
                          <span className="block text-[13px] font-medium">{priv ? "Private" : "Public"}</span>
                          <span className="block text-[11.5px] text-muted-foreground">{priv ? "Only you can see it" : "Anyone can see it"}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {error && <p className="rounded-md bg-red-500/10 px-3 py-2 text-[12.5px] text-red-600 dark:text-red-400">{error}</p>}
            </div>
            <Footer>
              <button type="button" onClick={onClose} disabled={busy} className={cancelCls}>Cancel</button>
              <button type="button" onClick={go} disabled={(!wanted && !keptRepo) || busy || !account} className={goCls}>{busy ? "Working…" : keptRepo ? "Start Mastero" : "Make repo and push"}</button>
            </Footer>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ── Push: the commit message, then the folder's changes go to GitHub ─────────────────────────────────────────
export function PushDialog({ project, open, onClose, onDone }: { project: Project; open: boolean; onClose: () => void; onDone: () => void }) {
  const account = useGithubAccount(open);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What the push did, shown in this window (the desktop app has no pop-up messages): pushed, or nothing new
  const [result, setResult] = useState<{ pushed: boolean; text: string } | null>(null);
  useEffect(() => { if (open) { setMessage(""); setError(null); setResult(null); } }, [open]);

  const go = async () => {
    if (!message.trim() || busy || !account) return;
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await post(`/projects/${project.id}/push-here`, { message: message.trim() });
      if (!ok) {
        setError(data.error === "github_not_connected" ? "GitHub isn't connected. Connect it, then try again." : data.error || "Couldn't push. Try again.");
        return;
      }
      const text = String(data.message || "").trim();
      const nothing = /nothing new|already has/i.test(text);
      setResult({ pushed: !nothing, text: nothing ? `Nothing new to push: GitHub already has all your changes${data.branch ? ` on ${data.branch}` : ""}.` : text || `Pushed to GitHub${data.branch ? `, branch ${data.branch}` : ""}.` });
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent showCloseButton={false} overlayClassName="bg-black/50 supports-backdrop-filter:backdrop-blur-none" className={`sm:max-w-[26rem] ${dialogCls}`}>
        <div className="px-5 pt-4 pb-5 flex flex-col gap-3">
          <div>
            <DialogTitle className="text-[15px] font-medium">Push to GitHub</DialogTitle>
            <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">Your changes on this computer go to <span className="font-mono text-foreground/80">{project.repo}</span>.</DialogDescription>
          </div>
          <AccountRow account={account} onConnect={() => { connectGithub(); onClose(); }} />
          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] text-muted-foreground" htmlFor="push-message">Commit message</label>
            <input
              id="push-message"
              autoFocus
              data-no-ring
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") go(); }}
              placeholder="What changed?"
              maxLength={200}
              disabled={busy || !!result}
              className="w-full h-9 px-3 rounded-md border border-black/10 dark:border-white/[0.08] bg-white dark:bg-[#161616] text-[13px] outline-none focus:border-black/30 dark:focus:border-white/25"
            />
          </div>
          {result && (
            <p className="flex items-start gap-2 rounded-md bg-black/[0.03] dark:bg-white/[0.04] px-3 py-2 text-[12.5px]">
              <Check className={`size-4 shrink-0 ${result.pushed ? "text-[#16825d] dark:text-[#4ec9b0]" : "text-muted-foreground"}`} />
              <span>{result.text}</span>
            </p>
          )}
          {error && <p className="rounded-md bg-red-500/10 px-3 py-2 text-[12.5px] text-red-600 dark:text-red-400">{error}</p>}
        </div>
        <Footer>
          {result ? (
            <button type="button" onClick={onClose} className={goCls}>Done</button>
          ) : (
            <>
              <button type="button" onClick={onClose} disabled={busy} className={cancelCls}>Cancel</button>
              <button type="button" onClick={go} disabled={!message.trim() || busy || !account} className={`${goCls} inline-flex items-center gap-1.5`}>{busy && <Spinner className="size-3.5" />}{busy ? "Pushing…" : "Push"}</button>
            </>
          )}
        </Footer>
      </DialogContent>
    </Dialog>
  );
}
