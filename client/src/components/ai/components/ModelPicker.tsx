/*
 * ─────────────────────────────────────────────────────────
 * 🚨 ERP SHUT DOWN 🚨
 * The Classgrid ERP is shut down and will never work or be worked on again.
 * The org admin dashboard and every dashboard other than chat.classgrid.in and the
 * super admin dashboard are banned, and so is all ERP backend code.
 * Any issue or bug in the ERP or the org admin dashboard is banned too: do not look
 * for it, report it or fix it.
 * Do not build, fix, test or talk about ERP features. Only chat.classgrid.in and the
 * super admin dashboard are live.
 * ─────────────────────────────────────────────────────────
 */
// Model picker shown next to the mic button in the AI chat input.
// The list mirrors docs/AI_MODEL_PICKER_LIST.md (models checked live on 8 Oct 2026).
// The chosen id is sent to /api/ai/ask as `selectedModel`; "auto" lets the backend router decide.

import { useModelPlans, openPricing } from "./planInfo";
import { usePlanOverview } from "@/features/shared/queries/usePlanOverview";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/marketing_ui/dialog";
import React from "react";
import { Check, ChevronDown, Sparkles, Lock, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/marketing_ui/dropdown-menu";
import { cn } from "../utils";

// Brand logos hosted on the Classgrid CDN.
const ICON_BASE = "https://cdn.classgrid.in/classgrid_intgration";

type ModelLogo = { src: string; monochrome?: boolean; className?: string };

const LOGOS = {
  claude: { src: `${ICON_BASE}/Claude_AI_symbol.svg` },
  deepseek: { src: `${ICON_BASE}/DeepSeek_logo.svg`, className: "scale-[1.7]" },
  openai: { src: `${ICON_BASE}/chatgpt-light_(1).svg`, monochrome: true },
  kimi: { src: `${ICON_BASE}/kimi-ai-icon.svg` },
  glm: { src: `${ICON_BASE}/glmv-color.svg` },
  qwen: { src: `${ICON_BASE}/Qwen_logo.svg` },
  google: { src: `${ICON_BASE}/google.svg` },
  nvidia: { src: `${ICON_BASE}/nvidia-nemotron.svg` },
  meta: { src: `${ICON_BASE}/Meta_Platforms_logo.svg` },
  mistral: { src: `${ICON_BASE}/mistral-ai-icon.svg` },
  // (the owner's upload, 2026-12-03)
  gemini: { src: "https://cdn.classgrid.in/google-gemini-icon.svg" },
  // (the owner's upload, 2026-12-05: Amazon's own models, Nova and Ergo)
  amazon: { src: "https://cdn.classgrid.in/amazon-tile.svg" },
  // (the owner's upload, 2026-12-11: one plain shape, so it is drawn black in light mode and white in dark mode)
  grok: { src: "https://cdn.classgrid.in/grok-ai-icon.svg", monochrome: true },
} satisfies Record<string, ModelLogo>;

export type ChatModelOption = {
  id: string;
  name: string;
  description: string;
  provider: "anthropic" | "cloudflare" | "google" | "bedrock";
  logo: ModelLogo;
  /** The Effort levels the model has; the menu blocks the others while it is picked. Not given: every level. */
  efforts?: ThinkingLevel[];
  /** Day the model was added (YYYY-MM-DD). It shows a "New" badge for NEW_BADGE_DAYS after this date. */
  addedAt?: string;
};

const NEW_BADGE_DAYS = 15;
const isNewModel = (m: ChatModelOption) => !!m.addedAt && Date.now() - Date.parse(m.addedAt) < NEW_BADGE_DAYS * 24 * 60 * 60 * 1000;

export const AUTO_MODEL_ID = "auto";

export const MODEL_GROUPS: { label: string; models: ChatModelOption[] }[] = [
  {
    label: "Claude",
    models: [
      { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", description: "Fastest, for quick everyday answers", provider: "anthropic", logo: LOGOS.claude },
      { id: "claude-opus-5-6", name: "Claude Opus 5.6", description: "Long-running coding and knowledge work", provider: "anthropic", logo: LOGOS.claude },
      { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", description: "Best mix of speed and intelligence", provider: "anthropic", logo: LOGOS.claude },
      { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", description: "Best mix of speed and intelligence", provider: "anthropic", logo: LOGOS.claude },
      { id: "claude-opus-5-5", name: "Claude Opus 5.5", description: "Complex projects, coding and agents", provider: "anthropic", logo: LOGOS.claude },
      { id: "claude-fable-5-2", name: "Claude Fable 5.2", description: "Most capable, for the hardest reasoning", provider: "anthropic", logo: LOGOS.claude },
      { id: "claude-fable-5-1", name: "Claude Fable 5.1", description: "The earlier Fable, for the hardest reasoning", provider: "anthropic", logo: LOGOS.claude },
    ],
  },
  {
    // Gemini on Google Cloud (owner, 2026-12-03): the models Classgrid's key can use (server
    // services/gemini.service.js GEMINI_CHAT_MODELS, the same ids); they all see images
    label: "Gemini",
    models: [
      { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", description: "Newest Gemini: fast, for everyday work and agents", provider: "google", logo: LOGOS.gemini, addedAt: "2026-12-03" },
      { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro", description: "Google's Pro model, for harder reasoning and code", provider: "google", logo: LOGOS.gemini, addedAt: "2026-12-03" },
      { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", description: "Fast and low cost, sees images", provider: "google", logo: LOGOS.gemini, addedAt: "2026-12-03" },
      { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite", description: "Lower cost, for quick answers", provider: "google", logo: LOGOS.gemini, addedAt: "2026-12-03" },
      { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash-Lite", description: "Lowest cost Gemini", provider: "google", logo: LOGOS.gemini, addedAt: "2026-12-03" },
    ],
  },
  {
    // GPT and Grok on Amazon Bedrock (owner, 2026-12-11, the day AWS opened them to Classgrid's account: "add now all
    // Grok and GPT models", "not GPT-OSS"; server services/bedrock.service.js BEDROCK_CHAT_MODELS, the same ids).
    // Every one sees images. `efforts`: each was asked at every level that day; GPT has them all, but GPT-5.5 and
    // 5.4 have no Max, and Grok has Low, Medium and High.
    label: "GPT",
    models: [
      { id: "gpt-6.3-astra", name: "GPT-6.3 Astra", description: "OpenAI's newest Astra, for the hardest work", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-12" },
      { id: "gpt-6.2-astra", name: "GPT-6.2 Astra", description: "The earlier Astra, for the hardest work", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11" },
      { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", description: "Newest GPT, for reasoning, code and agents", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11" },
      { id: "gpt-6.1-sol", name: "GPT-6.1 Sol", description: "The earlier Sol, for reasoning and code", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11" },
      { id: "gpt-6.1-terra", name: "GPT-6.1 Terra", description: "Fast and lower cost, for everyday work", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11" },
      { id: "gpt-6-astra", name: "GPT-6 Astra", description: "The earlier Astra, for the hardest reasoning", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11" },
      { id: "gpt-6-sol", name: "GPT-6 Sol", description: "The first GPT-6 Sol, for reasoning and code", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11" },
      { id: "gpt-6-luna", name: "GPT-6 Luna", description: "Lowest cost GPT, for quick answers", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11" },
      { id: "gpt-5.6-sol", name: "GPT-5.6 Sol", description: "The strongest GPT-5.6, for complex work", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11" },
      { id: "gpt-5.6-terra", name: "GPT-5.6 Terra", description: "GPT-5.6 for everyday work and code", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11" },
      { id: "gpt-5.6-luna", name: "GPT-5.6 Luna", description: "Low cost GPT-5.6, for quick answers", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11" },
      { id: "gpt-5.5", name: "GPT-5.5", description: "An earlier GPT, for complex work", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11", efforts: ["fast", "normal", "deep", "xhigh"] },
      { id: "gpt-5.4", name: "GPT-5.4", description: "An earlier GPT, for reasoning and code", provider: "bedrock", logo: LOGOS.openai, addedAt: "2026-12-11", efforts: ["fast", "normal", "deep", "xhigh"] },
    ],
  },
  {
    label: "Grok",
    models: [
      { id: "grok-4.7", name: "Grok 4.7", description: "xAI's newest model, sees images", provider: "bedrock", logo: LOGOS.grok, addedAt: "2026-12-11", efforts: ["fast", "normal", "deep"] },
      { id: "grok-4.6", name: "Grok 4.6", description: "The earlier Grok, sees images", provider: "bedrock", logo: LOGOS.grok, addedAt: "2026-12-11", efforts: ["fast", "normal", "deep"] },
    ],
  },
  {
    // Models on Amazon Bedrock (owner, 2026-12-05; server services/bedrock.service.js BEDROCK_CHAT_MODELS, the same
    // ids). `efforts`: the thinking levels each one really has, tested one by one that day; the Effort menu blocks
    // the others while the model is picked (owner: "which levels are not there you can block"). Ergo 1.0 has none
    // and reads no pictures (owner: "mention in the dropdown that it does not support vision").
    // (Qwen3 VL 235B was in this group until the owner took the Qwen models out the same day: "remove all Qwen models")
    label: "Kimi and Amazon",
    models: [
      { id: "kimi-k3", name: "Kimi K3", description: "Moonshot's strongest model, sees images", provider: "bedrock", logo: LOGOS.kimi, addedAt: "2026-12-05", efforts: ["fast", "normal", "deep"] },
      { id: "kimi-k2.5", name: "Kimi K2.5", description: "Lower cost Kimi, sees images", provider: "bedrock", logo: LOGOS.kimi, addedAt: "2026-12-05", efforts: ["normal", "deep"] },
      { id: "nova-2-lite", name: "Nova 2 Lite", description: "Amazon's fast, low cost model, sees images", provider: "bedrock", logo: LOGOS.amazon, addedAt: "2026-12-05", efforts: ["fast", "normal", "deep"] },
      { id: "ergo-1.0", name: "Ergo 1.0", description: "Amazon's text model. Does not see images", provider: "bedrock", logo: LOGOS.amazon, addedAt: "2026-12-05", efforts: ["normal"] },
    ],
  },
  {
    // One DeepSeek V4.1 Flash (owner, 2026-12-05: "keep one only, all three are same"). For a few hours that day the
    // same model from Classgrid's second source had two rows of its own here ("DeepSeek V4.1 Flash 1017" and
    // "DeepSeek V4.1 Flash Preview"); the server still goes on with it when the first source is used up for the day.
    label: "DeepSeek",
    models: [
      { id: "@cf/deepseek-ai/deepseek-v4.1-flash-1017", name: "DeepSeek V4.1 Flash", description: "Newest DeepSeek: fast, low cost and sees images", provider: "cloudflare", logo: LOGOS.deepseek, addedAt: "2026-10-29" },
    ],
  },
  // The group "More models" ended on 2026-12-05. GPT-OSS 120B and 20B, GLM 5.3, GLM 4.7 Flash and Qwen 3.8 27B went
  // first (owner: "remove all text models right now, keep Ergo only", "remove all Qwen models"), then Gemma 4 26B,
  // Llama 4 Scout and Mistral Small 3.1 the same evening (owner: "I do not need these models, they are of no use,
  // remove them"). Their names stay in RETIRED_MODEL_NAMES for the usage history.
];

// Models that were in the picker once: their names, for the usage history and the plans saved with them
export const RETIRED_MODEL_NAMES: Record<string, string> = {
  "@cf/openai/gpt-oss-120b": "GPT-OSS 120B",
  "@cf/openai/gpt-oss-20b": "GPT-OSS 20B",
  "@cf/zai-org/glm-5.3": "GLM 5.3",
  "@cf/zai-org/glm-5.3-flash": "GLM 5.3 Flash",
  "@cf/zai-org/glm-5.2": "GLM 5.2",
  "@cf/zai-org/glm-4.7-flash": "GLM 4.7 Flash",
  "@cf/qwen/qwen3.8-27b": "Qwen 3.8 27B",
  "qwen3-vl-235b": "Qwen3 VL 235B",
  "@cf/google/gemma-4-26b-a4b-it": "Gemma 4 26B",
  "@cf/meta/llama-4-scout-17b-16e-instruct": "Llama 4 Scout",
  "@cf/mistralai/mistral-small-3.1-24b-instruct": "Mistral Small 3.1",
  "deepseek-v4.1-flash-1017": "DeepSeek V4.1 Flash 1017",
  "deepseek-v4.1-flash": "DeepSeek V4.1 Flash Preview",
};

const ALL_MODELS = MODEL_GROUPS.flatMap((g) => g.models);
const STORAGE_KEY = "classgrid-ai-selected-model";

export function isKnownModelId(id: string) {
  return id === AUTO_MODEL_ID || ALL_MODELS.some((m) => m.id === id);
}

// Remembers the viewer's pick across reloads; falls back to Auto when storage is unavailable.
export function useSelectedModel() {
  const [selectedModel, setSelectedModelState] = React.useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved && isKnownModelId(saved) ? saved : AUTO_MODEL_ID;
    } catch {
      return AUTO_MODEL_ID;
    }
  });

  const setSelectedModel = React.useCallback((id: string) => {
    setSelectedModelState(id);
    try { localStorage.setItem(STORAGE_KEY, id); } catch { /* storage blocked: keep in memory only */ }
  }, []);

  return [selectedModel, setSelectedModel] as const;
}

export function ModelLogoImg({ logo, className }: { logo: ModelLogo; className?: string }) {
  return (
    <img
      src={logo.src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      className={cn("h-4 w-4 shrink-0 object-contain", logo.monochrome && "brightness-0 dark:invert", logo.className, className)}
    />
  );
}

interface ModelPickerProps {
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  /** Studio's message box: a 36px round button with the model's name and, after it, the thinking level in a softer colour (its colours: global.css, .cg-composer) */
  studio?: boolean;
}

// How hard the AI thinks, Claude's five effort levels (owner, 2026-12-03): Low, Medium, High, Extra high and Max. The
// first three keep their old ids (fast / normal / deep: saved settings and the plans' thinking modes use them). Kept
// across reloads.
export type ThinkingLevel = "fast" | "normal" | "deep" | "xhigh" | "max";
const THINKING_IDS: ThinkingLevel[] = ["fast", "normal", "deep", "xhigh", "max"];
const isThinkingLevel = (v: unknown): v is ThinkingLevel => THINKING_IDS.includes(v as ThinkingLevel);
const THINKING_KEY = "cg_thinking_level";
export function getThinkingLevel(): ThinkingLevel {
  try {
    const v = localStorage.getItem(THINKING_KEY);
    return isThinkingLevel(v) ? v : "normal";
  } catch {
    return "normal";
  }
}
/** What the server is sent as `effort` (undefined: Medium, the model's own default) */
export function effortOf(level: ThinkingLevel): "low" | "high" | "xhigh" | "max" | undefined {
  return level === "fast" ? "low" : level === "deep" ? "high" : level === "xhigh" ? "xhigh" : level === "max" ? "max" : undefined;
}
/** The plan's thinking mode a level needs (a plan lists fast, normal, deep: High, Extra high and Max are its deep) */
export const planModeOf = (level: ThinkingLevel) => (level === "xhigh" || level === "max" ? "deep" : level);
// The level set from outside the picker (a model and effort picked on the phone for this chat, Remote PC): saved,
// and every open picker shows it
export const THINKING_LEVEL_EVENT = "cg:thinking-level";
export function setThinkingLevel(level: ThinkingLevel) {
  try { localStorage.setItem(THINKING_KEY, level); } catch { /* storage blocked */ }
  try { window.dispatchEvent(new CustomEvent(THINKING_LEVEL_EVENT, { detail: level })); } catch { /* no window */ }
}
const THINKING_LEVELS: { id: ThinkingLevel; label: string; hint: string }[] = [
  // (Claude's effort names: owner, 2026-12-03, "low, medium, high, extra high and max". They were Fast, Normal, Deep.)
  { id: "fast", label: "Low", hint: "Quick, short answers" },
  { id: "normal", label: "Medium", hint: "The usual" },
  { id: "deep", label: "High", hint: "Thinks longer, checks its work twice" },
  { id: "xhigh", label: "Extra high", hint: "Thinks longer still, for hard problems" },
  { id: "max", label: "Max", hint: "The most thinking the model can do: slowest, uses your limits fastest" },
];

// Claude Fable (a family: 5.2, 5.1, and later ones) comes with the plan only (Pro and Max; owner, 2026-11-15: no
// top-up unlock any more); every Fable shares the one Fable limit. The server enforces it too.
const FABLE_ID = "claude-fable-5-2";
const isFable = (id: string) => /^claude-fable-/.test(id);

export function ModelPicker({ value, onChange, disabled, studio = false }: ModelPickerProps) {
  const selected = ALL_MODELS.find((m) => m.id === value);
  const { data: access } = useQuery({
    queryKey: ["model-access"],
    queryFn: async () => {
      const data = (await apiClient.get("/api/ai/model-access")).data as { fable?: { unlocked: boolean; exempt?: boolean; toppedUpInr: number; requiredInr: number }; disabledModels?: string[]; plan?: { key?: string; name: string; thinkingModes?: string[] } | null };
      // An answer without "fable" is not this call's answer (in Classgrid Code, before bridge.js numbered each page's
      // calls apart, a reloaded panel got another call's answer here and crashed with "reading 'unlocked'"): it is
      // asked again instead of being shown
      if (!data || typeof data !== "object" || !data.fable) throw new Error("model access not available");
      return data as { fable: { unlocked: boolean; exempt?: boolean; toppedUpInr: number; requiredInr: number }; disabledModels?: string[]; plan?: { key?: string; name: string; thinkingModes?: string[] } | null };
    },
    staleTime: 60 * 1000,
    retry: 3,
    retryDelay: (n) => Math.min(2000 * 2 ** n, 15000),
  });
  const fable = access?.fable;
  const fableLocked = fable ? !fable.unlocked : false;
  // Models the super admin turned off (Model manager) are not shown
  const offModels = new Set(access?.disabledModels || []);
  // The plans each model is in ("Pro, Max or Enterprise"); a model the user's plan lacks opens "Upgrade to use"
  const modelPlans = useModelPlans(access?.plan?.key ?? null);
  const [upgradeFor, setUpgradeFor] = React.useState<{ model: string; plan: string } | null>(null);
  usePlanOverview(); // (its Upgrade shows the "bought in the phone app" card for a phone plan: planInfo.tsx openPricing)

  // A locked Fable that is still selected (e.g. saved from before) falls back to Auto
  React.useEffect(() => {
    if (fableLocked && isFable(value)) onChange(AUTO_MODEL_ID);
    if (access?.disabledModels?.includes(value)) onChange(AUTO_MODEL_ID);
    // a saved model the user's plan does not have goes back to Auto
    if (modelPlans(value)?.locked) onChange(AUTO_MODEL_ID);
  }, [fableLocked, access, value, onChange]); // eslint-disable-line react-hooks/exhaustive-deps

  const [thinking, setThinkingState] = React.useState<ThinkingLevel>(getThinkingLevel);
  React.useEffect(() => {
    const on = (e: Event) => { const v = (e as CustomEvent).detail; if (isThinkingLevel(v)) setThinkingState(v); };
    window.addEventListener(THINKING_LEVEL_EVENT, on);
    return () => window.removeEventListener(THINKING_LEVEL_EVENT, on);
  }, []);
  const setThinking = (id: ThinkingLevel) => {
    setThinkingState(id);
    try { localStorage.setItem(THINKING_KEY, id); } catch { /* storage blocked: this message only */ }
  };
  // The plan's thinking levels (plans on); a saved level outside them goes back to Normal
  const planModes = access?.plan?.thinkingModes;
  React.useEffect(() => {
    if (planModes && planModes.length && !planModes.includes(planModeOf(thinking))) setThinking("normal");
  }, [planModes, thinking]); // eslint-disable-line react-hooks/exhaustive-deps
  // The picked model's own levels (a model that lists them, `efforts`): a level it does not have goes back to Medium,
  // which every model has, and cannot be picked in the Effort menu while that model is picked
  const modelEfforts = selected?.efforts;
  React.useEffect(() => {
    if (modelEfforts && !modelEfforts.includes(thinking)) setThinking("normal");
  }, [modelEfforts, thinking]); // eslint-disable-line react-hooks/exhaustive-deps

  // The menu's two parts (owner, 2026-12-03): Claude in the menu itself, every other group under "More models"
  const visibleGroups = MODEL_GROUPS.map((g) => ({ ...g, models: g.models.filter((m) => !offModels.has(m.id)) })).filter((g) => g.models.length > 0);
  const mainGroups = visibleGroups.filter((g) => g.label === "Claude");
  const moreGroups = visibleGroups.filter((g) => g.label !== "Claude");
  const moreSelected = moreGroups.flatMap((g) => g.models).find((m) => m.id === value) || null;

  // The search box at the top of the menu (owner, 2026-12-22, with a picture of one: "in the model dropdown add a
  // search bar to search a model's name"). While something is typed, the menu is the models whose name, maker's
  // group or id has those letters, from the menu itself and from "More models" alike, in the menu's own order; Effort
  // and "More models" step aside until the box is empty again. Enter picks the first one, the down arrow goes into
  // the list, and a letter typed while the mouse is on a row still goes to the box.
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const searchRef = React.useRef<HTMLInputElement>(null);
  const asked = query.trim().toLowerCase();
  const searching = asked.length > 0;
  const searchGroups = searching
    ? visibleGroups
        .map((g) => ({ ...g, models: g.models.filter((m) => `${m.name} ${g.label} ${m.id}`.toLowerCase().includes(asked)) }))
        .filter((g) => g.models.length > 0)
    : [];
  const autoShown = !searching || "auto".startsWith(asked);
  // The menu keeps its size while a search is typed (owner, the same day: "don't compress or shorten the dropdown
  // when the model list is small or not found, keep it as it is"): its height is read as the first letter goes in,
  // while the whole menu is still drawn, and held until the menu closes. A few models found, or none, leave the rest
  // of the box empty; the box never grows or shrinks under the typing.
  const [keptHeight, setKeptHeight] = React.useState<number | null>(null);
  const onMenuOpen = (open: boolean) => {
    setMenuOpen(open);
    if (!open) {
      setQuery("");
      setKeptHeight(null);
    }
  };
  const onSearchText = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (keptHeight === null) {
      const box = e.currentTarget.closest('[data-slot="dropdown-menu-content"]') as HTMLElement | null;
      if (box && box.offsetHeight > 0) setKeptHeight(box.offsetHeight);
    }
    setQuery(e.target.value);
  };
  // (with a mouse the box is ready to type in the moment the menu opens; on a touch screen it is not, so the
  // keyboard does not cover the menu each time it is opened)
  React.useEffect(() => {
    if (!menuOpen) return;
    let fine = false;
    try { fine = window.matchMedia("(pointer: fine)").matches; } catch { /* no such question here */ }
    if (!fine) return;
    const t = window.setTimeout(() => searchRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
  }, [menuOpen]);
  const pickModel = (model: ChatModelOption) => {
    const info = modelPlans(model.id);
    if (!!info?.locked || (isFable(model.id) && fableLocked)) setUpgradeFor({ model: model.name, plan: info?.lowest || "Pro" });
    else onChange(model.id);
  };
  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // (Escape closes the menu and Tab leaves the box, as the menu does them; every other key is the box's own, or
    // the menu would take the letters as a jump to a row)
    if (e.key === "Escape" || e.key === "Tab") return;
    e.stopPropagation();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      (e.currentTarget.closest('[data-slot="dropdown-menu-content"]')?.querySelector('[role="menuitem"]') as HTMLElement | null)?.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!searching) return;
      // (the first row shown: Auto when it is among them, else the first model found)
      const first = searchGroups[0]?.models[0];
      if (autoShown) onChange(AUTO_MODEL_ID);
      else if (first) pickModel(first);
      else return;
      onMenuOpen(false);
    }
  };
  // (a letter typed while a row has the keyboard, because the mouse went over it, is for the box)
  const typeIntoSearch = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target === searchRef.current || e.key.length !== 1 || e.key === " " || e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopPropagation();
    searchRef.current?.focus();
  };

  const renderGroup = (group: (typeof visibleGroups)[number], i: number, list: typeof visibleGroups) => (
    <React.Fragment key={group.label}>
      {(list === mainGroups || i > 0) && <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1" />}
      <DropdownMenuLabel className="px-2 pt-1.5 pb-1">{group.label}</DropdownMenuLabel>
      {group.models.map((model) => {
        const info = modelPlans(model.id);
        // (a Fable the user cannot use is locked the same way as any model outside the plan)
        const locked = !!info?.locked || (isFable(model.id) && fableLocked);
        return (
          <DropdownMenuItem
            key={model.id}
            onClick={() => pickModel(model)}
            className="gap-2.5 cursor-pointer py-1.5 items-start"
          >
            <ModelLogoImg logo={model.logo} className={cn("mt-0.5", locked && "opacity-50")} />
            <div className="flex flex-col flex-1 min-w-0">
              <span className="flex items-center gap-1.5 min-w-0">
                <span className={cn("truncate", locked && "text-muted-foreground")}>{model.name}</span>
                {isNewModel(model) && (
                  <span className="shrink-0 rounded-full border border-border px-1.5 py-px text-[10px] font-medium leading-4 text-foreground">New</span>
                )}
                {info?.label && (
                  <span className="shrink-0 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 px-1.5 py-px text-[10px] font-medium leading-4">{info.label}</span>
                )}
              </span>
              <span className="text-xs text-muted-foreground whitespace-normal break-words">{model.description}</span>
            </div>
            {locked ? <Lock className="h-4 w-4 mt-0.5 text-muted-foreground" /> : value === model.id && <Check className="h-4 w-4 mt-0.5" />}
          </DropdownMenuItem>
        );
      })}
      {/* Under Claude: which plans have Fable */}
      {group.label === "Claude" && !searching && modelPlans(FABLE_ID)?.label && (
        <div className="px-2 pt-0.5 pb-1.5 text-[11px] leading-4 text-muted-foreground">Fable is included in the {modelPlans(FABLE_ID)!.label.replace(/ or ([^ ]+)$/, " and $1")} plans.</div>
      )}
    </React.Fragment>
  );

  return (
    <>
    <DropdownMenu open={menuOpen} onOpenChange={(open) => onMenuOpen(open)}>
      <DropdownMenuTrigger asChild>
        {studio ? (
          // (a narrow box drops the thinking level first, then a picked model's name: its logo stays)
          <button
            type="button"
            disabled={disabled}
            className="h-9 shrink-0 rounded-full flex items-center gap-1.5 px-2.5 text-sm text-[var(--cgc-btn)] hover:text-[var(--cgc-btn-on)] hover:bg-[var(--cgc-btn-hover)] data-[popup-open]:bg-[var(--cgc-btn-hover)] data-[popup-open]:text-[var(--cgc-btn-on)] disabled:opacity-50 transition-colors cursor-pointer"
            title={selected ? selected.name : "Auto: picks the best model for each message"}
          >
            {selected ? <ModelLogoImg logo={selected.logo} /> : null}
            <span className={cn("whitespace-nowrap", selected && "@max-[24rem]:hidden")}>{selected ? selected.name : "Auto"}</span>
            <span className="whitespace-nowrap text-[var(--cgc-btn-soft)] @max-[36rem]:hidden">{THINKING_LEVELS.find((t) => t.id === thinking)?.label}</span>
          </button>
        ) : (
        <button
          type="button"
          disabled={disabled}
          className="h-8 shrink-0 rounded-full flex items-center gap-1.5 px-2.5 text-[13px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/80 disabled:opacity-50 transition-all cursor-pointer"
          title={selected ? selected.name : "Auto: picks the best model for each message"}
        >
          {/* A narrow chat (Studio with the side pane open) shows only the arrow, so the input's buttons don't overlap */}
          {selected ? <ModelLogoImg logo={selected.logo} className="h-3.5 w-3.5 @max-[28rem]:hidden" /> : null}
          <span className="hidden sm:inline @max-[28rem]:hidden">{selected ? selected.name : "Auto"}</span>
          {!selected && <span className="sm:hidden @max-[28rem]:hidden">Auto</span>}
          {thinking !== "normal" && <span className="hidden sm:inline @max-[40rem]:hidden text-muted-foreground/80">· {THINKING_LEVELS.find((t) => t.id === thinking)?.label}</span>}
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side="top"
        sideOffset={8}
        className="w-[300px] max-h-[min(460px,var(--available-height))] z-[100] bg-white dark:bg-[#202123] border border-slate-200 dark:border-white/10 shadow-xl rounded-xl p-1.5"
        onKeyDownCapture={typeIntoSearch}
        style={keptHeight === null ? undefined : { height: keptHeight }}
      >
        {/* The search box: it stays at the top while the list under it scrolls */}
        <label className="sticky -top-1.5 z-10 -mx-1.5 -mt-1.5 mb-1 flex h-11 cursor-text items-center gap-2.5 border-b border-slate-100 bg-white px-3.5 dark:border-white/10 dark:bg-[#202123]">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={searchRef}
            data-no-ring
            type="text"
            value={query}
            onChange={onSearchText}
            onKeyDown={onSearchKey}
            placeholder="Search models"
            aria-label="Search models"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm shadow-none outline-none ring-0 placeholder:text-muted-foreground focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
          />
        </label>
        {/* The menu, like Claude's model menu (owner, 2026-12-03, with a picture of it): Auto and the Claude models,
            then "Effort" (the thinking level) and "More models" (Gemini, DeepSeek and the others), each opening its
            own list beside the menu. Until that day the thinking level was a row of three buttons at the top and
            every model was in one long list. */}
        {autoShown && (
        <DropdownMenuItem onClick={() => onChange(AUTO_MODEL_ID)} className="gap-2.5 cursor-pointer py-2 items-start">
          <div className="flex flex-col flex-1 min-w-0">
            <span className="font-medium">Auto</span>
            <span className="text-xs text-muted-foreground">Picks the best model for each message</span>
          </div>
          {value === AUTO_MODEL_ID && <Check className="h-4 w-4 mt-0.5" />}
        </DropdownMenuItem>
        )}

        {/* While something is typed in the search box: only the models found, from every group */}
        {searching && searchGroups.map(renderGroup)}
        {searching && !autoShown && !searchGroups.length && (
          <div className="px-2 py-3 text-sm text-muted-foreground">No models found</div>
        )}

        {!searching && mainGroups.map(renderGroup)}

        {!searching && (<>
        <DropdownMenuSeparator className="bg-slate-100 dark:bg-white/10 my-1" />
        {/* Effort: how hard the AI thinks */}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="py-2 px-2 cursor-pointer">
            <span className="flex-1">Effort</span>
            <span className="text-xs text-muted-foreground">{THINKING_LEVELS.find((t) => t.id === thinking)?.label}</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent side="left" sideOffset={6} className="w-[280px] z-[101] bg-white dark:bg-[#202123] border border-slate-200 dark:border-white/10 shadow-xl rounded-xl p-1.5">
            <div className="px-2 pt-1.5 pb-2 text-xs leading-5 text-muted-foreground">Higher effort means more thorough answers, but takes longer and uses your limits faster.</div>
            {THINKING_LEVELS.map((t) => {
              // Plans on: a level outside the plan (Deep on Free) can't be picked
              const planLocked = !!planModes && planModes.length > 0 && !planModes.includes(planModeOf(t.id));
              // (a level the picked model does not have can't be picked either)
              const modelLacks = !!modelEfforts && !modelEfforts.includes(t.id);
              const locked = planLocked || modelLacks;
              return (
                <DropdownMenuItem
                  key={t.id}
                  closeOnClick={!locked}
                  onClick={() => { if (!locked) setThinking(t.id); }}
                  title={modelLacks ? `${selected?.name || "This model"} does not have the ${t.label} level.` : locked ? `${t.label} is not in your ${access?.plan?.name || "current"} plan. Upgrade your plan for it.` : t.hint}
                  className={cn("gap-2 py-2 px-2", locked ? "cursor-not-allowed text-muted-foreground/60" : "cursor-pointer")}
                >
                  <span className="flex-1 flex items-center gap-2">
                    {t.label}
                    {t.id === "normal" && <span className="rounded-full bg-black/[0.06] dark:bg-white/10 px-2 py-px text-[11px] text-muted-foreground">Recommended</span>}
                  </span>
                  {locked ? <Lock className="h-3.5 w-3.5 text-muted-foreground" /> : thinking === t.id && <Check className="h-4 w-4 text-blue-500" />}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        {/* More models: Gemini, Kimi and Amazon, DeepSeek */}
        {moreGroups.length > 0 && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="py-2 px-2 cursor-pointer">
              <span className="flex-1">More models</span>
              {moreSelected && <span className="max-w-[130px] truncate text-xs text-muted-foreground">{moreSelected.name}</span>}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent side="left" sideOffset={6} className="w-[300px] max-h-[min(460px,var(--available-height))] overflow-y-auto z-[101] bg-white dark:bg-[#202123] border border-slate-200 dark:border-white/10 shadow-xl rounded-xl p-1.5">
              {moreGroups.map(renderGroup)}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        </>)}
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={!!upgradeFor} onOpenChange={(o) => { if (!o) setUpgradeFor(null); }}>
      <DialogContent className="sm:max-w-[400px] p-6" overlayClassName="supports-backdrop-filter:backdrop-blur-none !backdrop-blur-none !bg-black/40">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Upgrade to use {upgradeFor?.plan}</DialogTitle>
          <DialogDescription>{upgradeFor?.model} requires a {upgradeFor?.plan} plan.</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <button type="button" className="inline-flex items-center h-8 px-3.5 rounded-full text-[13px] font-medium cursor-pointer bg-black/[0.06] dark:bg-white/[0.09] text-foreground hover:bg-black/[0.1] dark:hover:bg-white/[0.14]" onClick={() => setUpgradeFor(null)}>Cancel</button>
          <button type="button" className="inline-flex items-center h-8 px-3.5 rounded-full text-[13px] font-medium cursor-pointer bg-foreground text-background hover:bg-foreground/90" onClick={() => { setUpgradeFor(null); openPricing(); }}>Upgrade</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
