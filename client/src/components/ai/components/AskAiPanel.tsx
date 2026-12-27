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
// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK) // TRIGGER VERCEL
// Redeploy: restored to 475cd1e2 (live streaming + fast typing)
/*
 * // Trigger Vercel Build - Force Re-Deploy
 * =========================================================================================
 * 🚨 CRITICAL AI & SYSTEM RULE 🚨
 * NO FRONTEND GITHUB ACTIONS: NEVER create yaml files that build/deploy the frontend to EC2.
 * The frontend is hosted 100% on Vercel. EC2 is only for the backend.
 * =========================================================================================
 */

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback, memo, useContext, startTransition } from "react";
import { useParams } from "react-router-dom";

import { SidebarTrigger } from "@/components/marketing_ui/sidebar";

import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/marketing_ui/breadcrumb";

import { Separator } from "@/components/marketing_ui/separator";

import { ClassgridLogoIcon } from "@/components/layout/ClassgridLogoIcon";

import { newTerminalOutput } from "@/features/superadmin/components/LocalTerminal";

import "highlight.js/styles/github-dark.css";
import { ExpandedInputModal } from './ExpandedInputModal';
import { AiHubModal } from "./AiHubModal";
import { goToSettings } from "@/lib/settingsPath";
import { appNavigate } from "@/lib/appNavigate";
import { PlanPill } from "./planInfo";

import { SlashCommandMenu, slashCommandsFor, leadingSlashCommand, type SlashCommand } from "./SlashCommandMenu";

import { InsufficientCreditsCard } from "./InsufficientCreditsCard";

import { WorkspacePanel } from "./workspace/WorkspacePanel";

import { SchedulePage } from "./SchedulePage";

import { ScheduleDetailPage } from "./ScheduleDetailPage";

import { LibraryPage } from "./LibraryPage";
import { CallsPage } from "./calls/CallsPage";
import { CallDetailPage } from "./calls/CallDetailPage";

// Pages that live at a chat's address but are not chats (Schedule, Library, Calls): no chat is loaded for them
const TOOL_PAGES = new Set(["schedule", "library", "calls"]);
const isToolPage = (id?: string | null) => !!id && TOOL_PAGES.has(id);

import ReactDOM from "react-dom";

import { AiChartRenderer } from "./AiChartRenderer";

import { ImageGeneration, type ImageGenerationStatus } from "./ImageGeneration";

import { DangerConfirmDialog } from '@/components/marketing_ui/danger-confirm-dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/marketing_ui/tooltip";

import JSON5 from 'json5';
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { ArrowUp, Monitor, BarChart3, Bot, Check, ClipboardList, Copy, CreditCard, ChevronRight, ArrowDown, File, FileImage, FileText, FileSpreadsheet, FileIcon, Globe2, HelpCircle, LayoutDashboard, MessageCircleMore, Paperclip, School, Search, Sparkles, Square, Mic, ThumbsDown, ThumbsUp, Trash2, Volume2, Loader2, UserRound, X, Plus, Pencil, Share, MoreHorizontal, Pin, Info, Lightbulb, MessageSquareWarning, AlertTriangle, OctagonAlert, Server, Mail, Calendar, HardDrive, Users, Video, Music, CornerDownRight, Layers, ListTodo, type LucideIcon } from "lucide-react";

const CustomSlidersIcon = ({ className }: { className?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M3 8h11" />
    <circle cx="16" cy="8" r="2" />
    <path d="M18 8h3" />
    <path d="M3 16h3" />
    <circle cx="8" cy="16" r="2" />
    <path d="M10 16h11" />
  </svg>
);

import { Button } from "./ui/button";

import { Spinner } from "@/components/marketing_ui/spinner";

import { Input } from "./ui/input";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/marketing_ui/dropdown-menu";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "./ui/accordion";

import { cn } from "../utils";

// There is no Agent mode: it is merged into Studio, in the desktop app (2026-11-06) and on the website (owner,
// 2026-12-03), so Studio has what was only Agent's: Incognito (its button on a new chat, no project while it is on)
// and, for a chat with no project, sharing. Each is made of Studio's own parts and colours, not copied with Agent
// mode's look (owner, 2026-12-03). Not Classgrid Code's Agent panel, which stays as it is
const NO_AGENT_MODE = import.meta.env.VITE_EDITOR !== "1";
// What only the desktop app's Studio has (the user's own terminal on this computer, its new-chat glow)
const DESKTOP_STUDIO = import.meta.env.VITE_DESKTOP === "1" && import.meta.env.VITE_EDITOR !== "1";
import { CodeBlockShiki } from "./CodeBlockShiki";

import { ModelPicker, useSelectedModel, MODEL_GROUPS, AUTO_MODEL_ID, getThinkingLevel, setThinkingLevel, isKnownModelId, effortOf } from "./ModelPicker";

import { TypingGreeting } from "./AgentHomeExtras";

import { toast } from "sonner";

import { getSocket } from "@/lib/socketClient";

import FilePreviewModal, { type FilePreviewSource } from "./FilePreviewModal";
import { openFileInStudio, openFileInViewer, PREVIEW_FILE_EVENT, withServerCopy } from "@/features/superadmin/components/studioFileView";
import { DocsImageViewer } from "./DocsImageViewer";

import { SourceChip, type ChatSource } from "./SourceChip";

import { AnswerImage, SourceCards } from "./AnswerImages";

import { ReviewSummary, ScoreBreakdown } from "./ReviewBlocks";

import { PointsList, RatingCard } from "./PointsBlocks";

import { ClockBlock } from "./ClockBlock";

import { WeatherCard, MarketCard, MapCard, CountdownCard } from "./LiveCards";

import { FollowUps, ActionCards, ReportCard, Timetable, AttendanceCalendar, StudyPlanner } from "./StudyBlocks";

import { WidgetBlock } from "./WidgetBlock";

import { ScrollSpyTOC, MobileTOCButton, QuestionDots, messageTime } from "./TOC";

// (Classgrid's own Files icon, for the strip under Studio's message box; Plugins keeps the AI Hub's icon)
import { FilesIcon } from "./ComposerIcons";
import { isPictureFile, viewImage } from "./ChatImageViewer";
import { StudioChatMenu, OpenInProjectButton, StudioOverviewButton, StudioShareButtons, ShareGridIcon } from "./StudioChatMenu";
import { TOP_BAR_HIDES } from "@/lib/studioTopBar";

import { EditorChatHeader, editorIconButton } from "./EditorChatHeader";

import { EditorChatSidePanel } from "./EditorChatSidePanel";

import { keepUploadsOnPC, publishChatUploads } from "@/features/superadmin/components/StudioUploadsView";

import { MasteroAskStep, masteroCardOpen } from "./stepper/MasteroAskStep";

import { PermissionCard, PermissionModePicker, PERMISSION_MODE_KEY, readPermissionMode, type PermissionMode, type PermissionRequest } from "./PermissionControls";

import AIThinkingBlock from "./AIThinkingBlock";
import RichChatInput, { type RichChatTarget } from "./RichChatInput";
import { useVoiceMode } from "../voice/useVoiceMode";
import { placeVoiceLines, voicePlaceNow } from "../voice/voiceLinePlace";
import { TalkButton, VoiceBar } from "../voice/VoiceControls";
import { registerMentionItems, useMentionItems, WithMentions, SEARCH_MENTION_ITEMS, WEB_SEARCH_LOGO, DEEP_RESEARCH_LOGO } from "./mentionTokens";
import { mcpApi, type CustomMcpServer } from "./custom-mcp/customMcpApi";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import remarkGithubAlerts from "remark-github-alerts";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/components/marketing_ui/carousel";


import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { MermaidViewer } from "./MermaidViewer";

import { PdfAttachment } from "@/features/chat/components/PdfAttachment";

import { CopyBlockClient } from "./CopyBlockClient";

import { ApprovalCard } from "./ApprovalCard";


// â”€â”€â”€ Agent Stepper Components â”€â”€â”€
import { AgentStepper } from "./stepper/AgentStepper";

import { DocumentGenerationView } from "./stepper/DocumentGenerationView";

import { ShareGridPanel, useShareGrid, GridSenderTag, GridJoinLine, GridReplyingLine } from "./share-grid/ShareGridPanel";

import { IncognitoBar, IncognitoButton, loadIncognitoChat, loadIncognitoSessionId, saveIncognitoChat, clearIncognitoChat } from "./IncognitoMode";

import { IncognitoTransition, type IncognitoRun } from "./IncognitoTransition";

import { SpotifyDisplay } from "./answer-cards/spotify";

import { McpConnectCards } from "./answer-cards/mcp-connect";

import { SongsDisplay } from "./answer-cards/songs";

import { FILE_DRAG_TYPE, FileBadge, FileMentionChip, parseFileMention, parseProjectLink, FilesChangedSummary, markCheckpoint, helperReportsOf, HelperReportLines, PeerMessageLine, planFileOf, markdownFilePath, openLocalFile, OPEN_PROJECT_FILE_EVENT } from "./stepper/ProjectToolSteps";
import { CombinedReasoningBlock } from "./stepper/CombinedReasoningBlock";
import { ArtifactLinkCard } from "./ArtifactLinkCard";
import { pageIdOf, videoStepsKey, videoStepsOf } from "@/features/live-docs/pageArtifacts";

import { ReplySteps } from "./stepper/ReplySteps";
import { applyToolStage, type ToolStage } from "./stepper/toolStages";

import { CodeNoteChips, StudioCodeNotesBar } from "@/features/superadmin/components/StudioCodeNotesBar";

import { clearCodeNotes, codeNotesText, getCodeNotes, setCodeNotesChat, splitCodeNotes, toChip, useCodeNotes, type CodeNote, type CodeNoteChip } from "@/features/superadmin/components/studioCodeNotes";

import { onDesktop, savedProject } from "@/features/superadmin/utils/projectCopies";

import { AiFeedbackModal } from "./AiFeedbackModal";

import { ChatEndedCard } from "./ChatEndedCard";


// â”€â”€â”€ SDK-local type definitions & stubs â”€â”€â”€
import { useCurrentUser } from "@/features/auth/queries/useCurrentUser";


type PageContext = {
  path?: string;
  title?: string;
  summary?: string;
  [key: string]: any;
};



import { usePostHog } from 'posthog-js/react';
import { useQueryClient } from "@tanstack/react-query";
import { usePlanOverview } from "@/features/shared/queries/usePlanOverview";

// The plan's number of files is not known yet (the plan overview has not arrived): the box holds nobody to a number
// in that moment, and the server refuses a message over the plan's number in every case. It was a typed 6, Free's
// number, so on a bigger plan the box said "Max 6 files" until the plan arrived (owner, 2026-12-07).
const PLAN_FILES_NOT_READ = Number.MAX_SAFE_INTEGER;
import { fetchWithRescue } from "@/lib/rescue";
import { commandStarted, commandEnded } from "@/lib/runningCommands";
import { escapeMoneyDollars } from "@/lib/moneyDollars";
import { touchChat } from "@/lib/chatOrder";
import { waitedMessages, partsAtUserNotes, plainFollowUp, sayToAnswer, useFollowUpMode, USER_NOTE_TOOL, type NoteFile, type SentNote } from "@/lib/followUps";
import { ANSWER_FEEDBACK_ASK, ANSWER_FEEDBACK_SET, answerOfReading, closeReading, getReading, selectionReadingId, startReading, useReadingOf, useReadingOn } from "../reading";
import { ReadingBar } from "./ReadingBar";
import { SelectionBar } from "./SelectionBar";
import { docContextLine, getOpenDoc, openDocInStudio, splitDocContext, type OpenDoc } from "@/features/live-docs/docContext";

import { AI_IMAGE_MAX_BYTES, LOCAL_IMAGE_MISSING, jpegName, keepLocalImage, loadLocalImages, readAsDataUrl, sendsInline, shrinkForAi, showLocalImages, smallCopyForAi } from "@/lib/desktopImages";

import { OFFLINE_CHAT_NOTE, continueChatCopy, continuedChatOf, continuedFrom, findOtherChat, isUnreachable, keepsChatCopies, readChatCopy, readOtherChatCopy, removeChatCopy, saveChatCopy, syncChatCopy, type OtherChatRef } from "@/lib/desktopChats";

import { memoryNotesIndex, otherAccountsMemory, syncComputerMemory } from "@/lib/desktopMemory";

import { showDesktopNotification } from "@/lib/desktopNotifications";

import { AgentMapButton } from "./AgentMap";

import { isPeerContent, markPeerRead, parsePeerContent, peerInboxNow, peerNoticeText, peerPrompt, reportSessionStatus, sendPeerAnswer, subscribePeers, type PeerMessage } from "@/lib/peerSessions";
import { createPeerTurns, PEER_TICK_MS } from "@/lib/peerTurns";
import { peekPendingSend, takePendingSend } from "@/lib/pendingSend";

// Session-to-session messaging: the AI panels that are open, the newest one is the one that answers other sessions
const peerPanels: symbol[] = [];


// Fetch real presigned URL for R2 uploads
// Chats known to be ended (id -> end reason), so an ended chat shows its card at once on refresh or open,
// while every other chat shows the input box straight away.
const ENDED_CHATS_KEY = "classgrid:ai-ended-chats";
function readEndedChats(): Record<string, string | null> {
  try { return JSON.parse(localStorage.getItem(ENDED_CHATS_KEY) || "{}") || {}; } catch { return {}; }
}
function rememberEndedChat(id: string, reason: string | null | undefined) {
  try {
    const all = readEndedChats();
    if (reason === undefined) { if (!(id in all)) return; delete all[id]; } else { all[id] = reason; }
    localStorage.setItem(ENDED_CHATS_KEY, JSON.stringify(all));
  } catch { /* storage unavailable: the server check still applies */ }
}

// The project a chat opens with, from its session details (null: it opens as a plain chat). On the website a folder
// project's chat (This PC) opens as a plain chat, since the folder is only in the desktop app. The server's word on the
// project's place comes first: this browser's saved project list can be older than a Mastero step and still say
// "local" for a project that is in the cloud now. A finished Mastero project is always in the cloud.
function chatProjectOf(sData: any): string | null {
  const id: string | null = sData?.projectId || null;
  if (!id) return null;
  if (onDesktop() || sData.projectMastero) return id;
  return (sData.projectLocation || savedProject(id)?.location) !== "local" ? id : null;
}

// A message only for the AI (Mastero's card telling it what the user picked, a login done...): never a bubble, a
// question dot or copied text. Sent now it has hidden; loaded from the server it is known by its "[SYSTEM:" start.
// Work handed over by voice mode starts with a "[SYSTEM: ...]" line for the AI: a chat it starts is named after the
// work itself, never after that line.
function voiceWorkTitle(question: string): string {
  if (!question.startsWith("[SYSTEM: Work handed over by this chat's voice mode")) return question;
  const end = question.indexOf("]\n");
  return (end >= 0 ? question.slice(end + 2).trim() : "") || "Voice chat";
}

function isHiddenMessage(m: { role?: string; content?: unknown; hidden?: boolean } | null | undefined): boolean {
  if (!m) return false;
  return !!m.hidden || (m.role === "user" && typeof m.content === "string" && (m.content.trim().startsWith("[SYSTEM:") || isPeerContent(m.content)));
}

// The session whose message this answer answers (the turn it started), or null. That answer is sent back to it
// whole when the turn ends, so it is shown as "Message to @name" (what was sent), never as an answer in the main chat
// (owner, 2026-11-27). Not for an answer to that session's reply or notice (those go to the person), nor when the AI
// already answered with message_classgrid_session (then its text is not what was sent).
function peerAnswerTo(list: any[], index: number): string | null {
  const answer = list[index];
  if (!answer || answer.role !== "assistant") return null;
  if ((answer.steps || []).some((s: any) => s?.tool === "message_classgrid_session")) return null;
  for (let j = index - 1; j >= 0; j--) {
    const u = list[j];
    if (u?.role !== "user") continue;
    const raw = String(u.content || "");
    if (raw.includes("This is that session's answer to the message you sent it")) return null;
    const p = u.meta?.peer || isPeerContent(raw) ? parsePeerContent(raw) : null;
    if (!p || p.notice) return null;
    return u.meta?.peer?.from?.name || p.name || null;
  }
  return null;
}

// The chat request's JSON, gzipped where the browser can (Chromium, Electron): the plain text where it can't or when
// it is small anyway. The server's body parser inflates gzip on its own.
async function gzipJson(text: string): Promise<BodyInit> {
  if (typeof CompressionStream === "undefined" || text.length < 2048) return text;
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
    return await new Response(stream).blob();
  } catch {
    return text;
  }
}

// Keeps the connection to the server warm while the user types: a request after an idle minute paid a new TCP and TLS
// handshake first (0.5-0.6 s measured, 2026-11-10). One tiny HEAD at most every 20 s, never awaited.
let lastWarmAt = 0;
function warmServerConnection() {
  const now = Date.now();
  if (now - lastWarmAt < 20000) return;
  lastWarmAt = now;
  try {
    const base = typeof import.meta !== "undefined" && import.meta.env ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in") : "";
    fetch(`${base}/api/health`, { method: "HEAD", credentials: "include", keepalive: true }).catch(() => {});
  } catch { /* nothing to do */ }
}

async function getPresignedUrlForAskAiFile(name: string, type: string, size: number): Promise<any> {
  try {
    const endpoint = typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in") + "/api/ai/upload"
      : "/api/ai/upload";
    const res = await fetchWithRescue(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ fileName: name, mimeType: type, size: size })
    });
    return await res.json();
  } catch (err) {
    return { error: "Network error getting upload URL" };
  }
}
// An attached file whose sending did not go through is not an upload (owner, 2026-12-08). The server counts a file in
// the plan's "files you can upload" when it gives the upload link (getPresignedUrlForAskAiFile above), before a byte
// is sent: when the sending then broke (the connection dropped), the file was still counted and stayed in the Library
// as a file that opens nothing. The server is told (POST /api/ai/upload/not-sent): it looks in storage, and a file
// that is not there is taken back, uncounted. The connection is often still down in the moment the upload breaks, so
// the telling is tried again a few times; whatever never gets through, the server finds out by itself later.
const NOT_SENT_RETRIES_MS = [5_000, 20_000, 60_000, 180_000];
function tellUploadNotSent(publicUrl: string, attempt = 0): void {
  if (!publicUrl || publicUrl === "mock") return;
  const again = () => {
    if (attempt < NOT_SENT_RETRIES_MS.length) setTimeout(() => tellUploadNotSent(publicUrl, attempt + 1), NOT_SENT_RETRIES_MS[attempt]);
  };
  try {
    const base = typeof import.meta !== "undefined" && import.meta.env ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in") : "";
    fetchWithRescue(`${base}/api/ai/upload/not-sent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ url: publicUrl })
    }).then((res) => { if (!res.ok && res.status >= 500) again(); }).catch(again);
  } catch { again(); }
}
/** PUTs a file to the upload link the server gave. When it does not go through, the server is told (above) and this throws. */
async function putToUploadLink(result: { uploadUrl: string; publicUrl: string }, body: Blob, type: string, signal?: AbortSignal): Promise<void> {
  let put: Response;
  try {
    put = await fetch(result.uploadUrl, { method: "PUT", body, headers: { "Content-Type": type }, ...(signal ? { signal } : {}) });
  } catch (err) {
    tellUploadNotSent(result.publicUrl);
    throw err;
  }
  if (!put.ok) {
    tellUploadNotSent(result.publicUrl);
    throw new Error(`Upload failed (${put.status})`);
  }
}
// How many attached files the chat box uploads at the same time (owner, 2026-12-07: "allow 10 at a time")
const UPLOADS_AT_ONCE = 10;
async function checkAiUploadRateLimit(_count: number): Promise<{ allowed: boolean; reason?: string }> {
  return { allowed: true };
}
async function recordAiFilesSent(_count: number): Promise<void> { }

// level: Classgrid Code, where the editor records (no stream here): its sound level (v, 0 to 1) about 12 times a
// second (n counts them, so the same level twice still moves the bars)
const LiveWaveform = ({ stream, level = null }: { stream: MediaStream | null; level?: { v: number; n: number } | null }) => {
  const [bars, setBars] = useState<number[]>(Array(100).fill(4));

  // Classgrid Code: each new level becomes the newest bars on the right, the older ones moving left (silence stays flat)
  useEffect(() => {
    if (stream || level == null) return;
    const loud = level.v > 0 ? Math.min(1, Math.max(0, (20 * Math.log10(level.v) + 50) / 42)) : 0; // about -50 dB to -8 dB
    setBars((old) => {
      const fresh = [0, 1, 2].map(() => (loud < 0.08 ? 4 : 4 + loud * 18 * (0.55 + Math.random() * 0.45)));
      return [...old.slice(fresh.length), ...fresh];
    });
  }, [level, stream]);

  useEffect(() => {
    if (!stream) {
      setBars(Array(100).fill(4));
      return;
    }

    let audioCtx: AudioContext;
    let analyser: AnalyserNode;
    let dataArray: Uint8Array;
    let animationFrame: number;

    try {
      audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      analyser = audioCtx.createAnalyser();
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      analyser.fftSize = 128;
      dataArray = new Uint8Array(analyser.frequencyBinCount);

      const update = () => {
        analyser.getByteFrequencyData(dataArray);

        // Calculate average volume to ensure it's completely flat when silent
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avgVolume = sum / dataArray.length;

        const newBars = [];

        for (let i = 0; i < 100; i++) {
          if (avgVolume > 2) {
            // Scatter the 30 active voice frequency bins across the 100 bars.
            // This means different pitches/words will trigger different parts of the bar
            // (sometimes left, sometimes right, sometimes middle) naturally!
            const binIndex = (i * 7) % 30;
            const value = dataArray[binIndex] || 0;
            const height = 4 + (value / 255) * 18;
            newBars.push(height);
          } else {
            // Silence
            newBars.push(4);
          }
        }
        setBars(newBars);
        animationFrame = requestAnimationFrame(update);
      };
      update();
    } catch (e) {
      console.error(e);
    }

    return () => {
      if (animationFrame) cancelAnimationFrame(animationFrame);
      if (audioCtx) audioCtx.close().catch(() => { });
    };
  }, [stream]);

  return (
    <div className="flex-1 flex items-center justify-start gap-[3px] overflow-hidden px-2 h-8">
      {bars.map((height, i) => (
        <div
          key={i}
          className="w-1 bg-foreground rounded-full shrink-0"
          style={{ height: `${height}px`, opacity: height > 5 ? 0.8 : 0.4 }}
        />
      ))}
    </div>
  );
};

// Project Mode: drag the AI panel's left edge to make it wider (never smaller than the normal 400 px). While
// dragging, a clear layer covers the page so the code editor iframe can't take the mouse.
function OverlayDragHandle({ onChange, onResizingChange }: { onChange: (w: number) => void; onResizingChange?: (r: boolean) => void }) {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => onChange(Math.round(Math.min(Math.max(window.innerWidth - e.clientX, 400), Math.max(400, window.innerWidth * 0.6))));
    const up = () => setDragging(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", up);
    onResizingChange?.(true);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", up);
      onResizingChange?.(false);
    };
  }, [dragging, onChange, onResizingChange]);
  return (
    <>
      <div
        onPointerDown={(e) => { if (e.button === 0) { e.preventDefault(); setDragging(true); } }}
        className="group absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none"
        title="Drag to make the panel wider"
      >
        <div className={cn("mx-auto h-full w-px transition-colors", dragging ? "bg-foreground/40" : "bg-transparent group-hover:bg-foreground/25")} />
      </div>
      {dragging && ReactDOM.createPortal(<div className="fixed inset-0 z-[200] cursor-col-resize select-none" />, document.body)}
    </>
  );
}

type AskAiPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pageContext?: PageContext;
  variant?: "in-flow" | "overlay" | "full-page";
  hideClearChat?: boolean; // e.g. Project Mode: no one-click way to wipe the chat
  overlayWidth?: number; // overlay only: the panel's width (Project Mode drag)
  onOverlayWidthChange?: (width: number) => void;
  onOverlayResizingChange?: (resizing: boolean) => void;
  initialMessages?: ChatMessage[];
  autoFocus?: boolean;
  readOnly?: boolean;
  inputHeader?: React.ReactNode;
  studioMenu?: boolean; // Studio Mode with its right pane hidden: the chat's ⋯ menu shows at the top right
};

type AiAttachment = {
  name: string;
  url: string;
  mimeType: string;
  size: number;
  content?: string;
};

type UIFileAttachment = {
  id: string;
  name: string;
  size: number;
  type: string;
  file?: File; // Only present for live uploads, stripped for localStorage
  status: "uploading" | "done" | "error";
  url?: string;
};

export type AgentStep =
  | { id: string, type: "thought", title: string, details: string, status: "loading" | "success" }
  | { id: string, type: "tool", tool: string, args: any, result?: string, status: "loading" | "success" | "error", helpers?: { state: string, actions: { id: string, tool: string, args: any, result?: string, status: string }[], text: string }[],
      /** The step's id on the server (its tool_start carries it): a long tool's stages name their step by it */
      call?: string,
      /** The stages of a long tool, as the server reports them while it runs (stepper/toolStages.ts) */
      stages?: ToolStage[] };

export type ChatMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  thought?: string;
  steps?: AgentStep[];
  /** How long the agent worked on this reply (ms), for the "Worked for X sec" summary */
  workedMs?: number;
  checkpoint?: string; // Project Mode: snapshot before this answer (Review / Reject / Undo)
  /** Web pages the answer cites as [n] (search_web) */
  sources?: ChatSource[];
  typing?: boolean;
  tocSummary?: string;
  fileUrls?: string[];
  createdAt: number;
  contextUrl?: string;
  contextTitle?: string;
  attachments?: AiAttachment[];
  hidden?: boolean;
  /** Share Grid: who sent this user message (empty for old messages and for the AI) */
  senderEmail?: string;
  /** Studio: comments and quotes on code sent with this message (shown as chips; the code went to the AI) */
  codeNotes?: CodeNoteChip[];
  /** The live doc that was open beside the chat when this was sent (Studio). */
  besideDoc?: OpenDoc;
  /** A message from another Classgrid session that started this turn (shown as "Message from @name") */
  meta?: { peer?: { from: { sessionId: string; name: string; kind?: string }; messageId: string } };
};

// A sent message's files, under its words: pictures as thumbnails that open in the viewer, every other file (a video,
// a PDF, a sheet, pasted text...) as its card. One drawing for a message sent the usual way and for one sent while the
// AI was working (owner, 2026-12-25: a picture, a video, any file sent while the AI worked showed only its name).
const SentAttachments = memo(function SentAttachments({ attachments, idBase, hasText, onShowFile, onShowPasted }: {
  attachments: AiAttachment[];
  idBase: string;
  hasText: boolean;
  onShowFile: (f: { name: string; src: string; mimeType?: string }) => void;
  onShowPasted: (p: { title: string; content: string }) => void;
}) {
  const pictures = attachments.filter(a => a.mimeType.startsWith("image/"));
  const others = attachments.filter(a => !a.mimeType.startsWith("image/"));
  return (
    <div className="flex flex-col gap-2 items-end">

      {/* Images using DocsImageViewer */}
      {pictures.length > 0 && (
        <DocsImageViewer
          images={pictures.map((a, idx) => ({
            id: `${a.name}-${idx}-${idBase}`,
            src: a.url,
            alt: a.name
          }))}
          renderThumbnails={(images, openImage) => (
            <div className="flex flex-wrap gap-2 justify-end">
              {images.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={(e) => openImage(img, e)}
                  title={img.alt}
                  className={cn(
                    "relative group overflow-hidden flex items-center justify-center bg-black/5 dark:bg-white/10 border border-black/10 dark:border-white/10 hover:border-emerald-500/50 transition-all shadow-sm cursor-pointer",
                    images.length === 1 && !hasText ? "rounded-2xl rounded-tr-none h-auto w-[180px] sm:w-[220px]" : "rounded-xl h-20 w-20 sm:h-[88px] sm:w-[88px]"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.src}
                    alt={img.alt}
                    loading="lazy"
                    className={cn("absolute inset-0 h-full w-full transition-transform duration-300 group-hover:scale-105", images.length === 1 && !hasText ? "relative object-contain" : "object-cover")}
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 dark:group-hover:bg-white/10 transition-colors" />
                </button>
              ))}
            </div>
          )}
        />
      )}

      {/* All Non-Image Documents (Unified Sleek Card) */}
      {others.length > 0 && (
        <div className="flex flex-col gap-2 mt-2 w-full max-w-[400px]">
          {others.map((att, i) => {
            const extension = att.name.split('.').pop()?.toLowerCase();
            let Icon = FileText;
            let iconBgClass = "bg-slate-100/50 dark:bg-white/5";
            let iconColorClass = "text-slate-500 dark:text-slate-400";
            // Real file type (PPTX, TXT, MD...) instead of a generic "FILE" when the name has one
            let fileTypeLabel = extension && /^[a-z0-9]{1,5}$/.test(extension) ? extension.toUpperCase() : "FILE";

            if (extension === 'pdf' || att.mimeType === 'application/pdf') {
              Icon = FileText;
              iconBgClass = "bg-red-100/50 dark:bg-red-900/20";
              iconColorClass = "text-red-600 dark:text-red-400";
              fileTypeLabel = "PDF";
            } else if (extension === 'xlsx' || extension === 'csv' || att.mimeType.includes('spreadsheet') || att.mimeType.includes('csv')) {
              Icon = FileSpreadsheet;
              iconBgClass = "bg-emerald-100/50 dark:bg-emerald-900/20";
              iconColorClass = "text-emerald-600 dark:text-emerald-400";
              fileTypeLabel = (extension || "FILE").toUpperCase();
            } else if (extension === 'docx' || extension === 'doc' || att.mimeType.includes('document')) {
              Icon = FileIcon;
              iconBgClass = "bg-blue-100/50 dark:bg-blue-900/20";
              iconColorClass = "text-blue-600 dark:text-blue-400";
              fileTypeLabel = (extension || "DOCX").toUpperCase();
            } else if (att.mimeType.startsWith("video/")) {
              Icon = Video;
              iconBgClass = "bg-blue-100/50 dark:bg-blue-900/20";
              iconColorClass = "text-blue-600 dark:text-blue-400";
              fileTypeLabel = "VIDEO";
            } else if (att.mimeType.startsWith("audio/")) {
              Icon = Music;
              iconBgClass = "bg-purple-100/50 dark:bg-purple-900/20";
              iconColorClass = "text-purple-600 dark:text-purple-400";
              fileTypeLabel = "AUDIO";
            }

            // A desktop app picture that was sent inline and isn't kept on this computer
            if (att.mimeType === LOCAL_IMAGE_MISSING) {
              return (
                <div
                  key={`${att.name}-${i}`}
                  title="This picture went to the AI from the Classgrid desktop app and was not stored online"
                  className="inline-flex items-center gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2.5 shadow-sm min-w-[220px] max-w-[400px]"
                >
                  <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    <FileImage className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="flex flex-col min-w-0 overflow-hidden text-left gap-0.5">
                    <span className="text-[13px] font-medium text-foreground truncate leading-tight">{att.name}</span>
                    <span className="text-[12px] text-muted-foreground truncate leading-tight">image (only on this PC)</span>
                  </div>
                </div>
              );
            }

            if (att.name.startsWith("Pasted text")) {
              return (
                <div
                  key={`${att.name}-${i}`}
                  className="group relative inline-flex items-center gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2.5 shadow-sm min-w-[250px] max-w-[400px] transition-all cursor-pointer hover:bg-muted/60"
                  onClick={() => att.content && onShowPasted({ title: att.name.replace(".txt", ""), content: att.content })}
                >
                  <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0">
                    <FileText className="h-4 w-4 text-blue-500" />
                  </div>
                  <div className="flex flex-col min-w-0 overflow-hidden text-left gap-0.5">
                    <span className="text-[13px] font-medium text-foreground truncate leading-tight">
                      {att.name}
                    </span>
                    <span className="text-[12px] text-muted-foreground truncate leading-tight">
                      Document
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={`${att.name}-${i}`}
                onClick={() => onShowFile({ name: att.name, src: att.url, mimeType: extension === 'pdf' ? 'application/pdf' : att.mimeType })}
                className="bg-white dark:bg-[#151515] rounded-xl border border-slate-200/80 dark:border-white/10 flex items-center justify-between p-4 shadow-sm dark:shadow-none w-full hover:bg-slate-50 dark:hover:bg-[#1a1a1a] transition-all duration-500 ease-in-out cursor-pointer group"
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <div className={cn("h-10 w-10 shrink-0 rounded-lg flex items-center justify-center", iconBgClass, iconColorClass)}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="flex flex-col overflow-hidden text-left">
                    <span className="text-[14px] font-medium text-slate-800 dark:text-[#eeeeee] truncate">
                      {att.name}
                    </span>
                    <span className="text-[13px] text-slate-500 dark:text-[#8a8a8a] mt-0.5">
                      Click to preview • {fileTypeLabel}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

// A message the person sent while the AI worked: their bubble, inside the answer where the AI read it, or at the
// end of the chat while it still waits for the AI's next step. It looks the same in both places, like any message of
// theirs (it was dimmed while it waited: owner, 2026-11-24, "don't make these messages blur")
// (files and pasted text sent with it are drawn as in any message of theirs: SentAttachments)
// memo: drawn again only when its own words, files or pasted count change, not on every streamed piece of an answer
const SaidWhileWorking = memo(function SaidWhileWorking({ id = "said", text, waiting = false, files, pasted = 0, pastedTexts, onShowFile, onShowPasted }: {
  id?: string;
  text: string;
  waiting?: boolean;
  files?: NoteFile[];
  /** How many pasted texts went with it; `pastedTexts`: their words, while this app still has them */
  pasted?: number;
  pastedTexts?: string[];
  onShowFile: (f: { name: string; src: string; mimeType?: string }) => void;
  onShowPasted: (p: { title: string; content: string }) => void;
}) {
  const attachments = useMemo<AiAttachment[]>(() => {
    // (a saved step keeps a file's link and name; its type then comes from the link's own start or the file ending)
    const typeOf = (f: NoteFile) => f.mimeType || /^data:([^;,]+)/.exec(f.url || "")?.[1]
      || (mimeFromUrl(f.name) !== "application/octet-stream" ? mimeFromUrl(f.name) : mimeFromUrl(f.url || ""));
    const sent = showLocalImages((files || []).map((f) => ({ name: f.name, url: f.url || "", mimeType: typeOf(f), size: 0 })));
    const count = Math.max(pasted, pastedTexts?.length || 0);
    const texts = Array.from({ length: count }, (_, i): AiAttachment => ({ name: count > 1 ? `Pasted text ${i + 1}.txt` : "Pasted text.txt", url: "", mimeType: "text/plain", size: 0, content: pastedTexts?.[i] }));
    return [...sent, ...texts];
  }, [files, pasted, pastedTexts]);
  return (
    <div className={cn("flex w-full flex-col items-end", waiting ? "mb-3" : "mb-4")}>
      <div className="flex min-w-0 max-w-[75%] flex-col items-end gap-1.5">
        {text.trim() && <div className={cn("rounded-[16px] px-[14px] py-[6px] bg-[#f1f1ef] dark:bg-[#2C2C2C] text-[15px] leading-relaxed text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]")}>{text}</div>}
        {attachments.length > 0 && <SentAttachments attachments={attachments} idBase={id} hasText={!!text.trim()} onShowFile={onShowFile} onShowPasted={onShowPasted} />}
      </div>
    </div>
  );
});

// A queued message's own files and pasted text, for askQuestion (a queued message went out without them until
// 2026-11-27: askQuestion only read the chat box's, which had been cleared when it was queued)
// (keepDraft: a reply written in the small box over selected words; what is in the chat box stays there)
function queuedFilesOf(m: { attachedFiles?: UIFileAttachment[]; pastedTexts?: string[]; keepDraft?: boolean }): { files?: NoteFile[]; pasted?: string[]; keepDraft?: boolean } {
  if (m.keepDraft) return { files: [], pasted: [], keepDraft: true };
  const files = (m.attachedFiles || []).filter((f) => f.status === "done" && f.url).map((f) => ({ url: f.url!, name: f.name, mimeType: f.type }));
  const pasted = (m.pastedTexts || []).filter((t) => t.trim());
  return files.length || pasted.length ? { files, pasted } : {};
}

// The most picture data (data: URL characters) one message carries inside the request; the server takes 50 MB
const INLINE_BUDGET_CHARS = 36 * 1024 * 1024;

export type QueuedMessage = {
  id: string;
  text: string;
  attachedFiles: UIFileAttachment[];
  pastedTexts: string[];
  /** Written in the small box over selected words (SelectionBar.tsx), not in the chat box */
  keepDraft?: boolean;
  isEdit?: boolean;
  timestamp?: number;
  codeNotes?: CodeNote[];
};

type ListItem = {
  indexLabel?: string;
  text: string;
};

type StructuredBlock =
  | { type: "paragraph"; text: string }
  | { type: "list"; items: ListItem[] }
  | { type: "section"; title: string; paragraphs: string[]; items?: ListItem[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "code"; code: string; language: string };

function suggestedQuestionsForPage(pageContext?: PageContext, userRole?: string) {
  // We have removed all hardcoded suggested questions.
  // In the future, these can be fetched from the backend dynamically.
  return [];
}

const panelTransition = {
  duration: 0.36,
  ease: [0.22, 1, 0.36, 1],
} as const;

const SECTION_ICON_RULES: Array<{ match: RegExp; icon: LucideIcon }> = [
  { match: /admission|enroll/i, icon: FileText },
  { match: /attendance/i, icon: BarChart3 },
  { match: /exam|result|quiz/i, icon: ClipboardList },
  { match: /fee|payment|billing/i, icon: CreditCard },
  { match: /communicat|chat|notice/i, icon: MessageCircleMore },
  { match: /website|domain|tenant/i, icon: Globe2 },
  { match: /dashboard|analytics|report/i, icon: LayoutDashboard },
  { match: /school|college|institute|coaching/i, icon: School },
  { match: /classgrid/i, icon: Sparkles },
  { match: /competitor|vs|comparison/i, icon: Globe2 },
];

function formatMessageTime(timestamp: number) {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

function sanitizeAssistantText(text: string) {
  const normalized = text.replace(/\r/g, "");
  const cleanedLines = normalized.split("\n").map((line) => {
    let cleaned = line
      .replace(/__(.*?)__/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/^#{1,6}\s*/g, "")
      .replace(/^>\s*/g, "");

    // Protect **bold** markers by temporarily replacing them
    cleaned = cleaned.replace(/\*\*(.+?)\*\*/g, "%%BOLD_START%%$1%%BOLD_END%%");
    // Now strip ALL remaining single asterisks (italic markers like *"text"*)
    cleaned = cleaned.replace(/\*/g, "");
    // Restore **bold** markers
    cleaned = cleaned.replace(/%%BOLD_START%%/g, "**").replace(/%%BOLD_END%%/g, "**");

    return cleaned.replace(/\s+$/g, "");
  });

  return cleanedLines
    .join("\n")
    .replace(/^-{3,}$/gm, "")         // strip markdown horizontal rules (---)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// A message that answers a part of an earlier answer: the part as a markdown quote, then the person's words. The chat
// draws it as "Replied to AI", and the server tells the AI what the quote is (server/src/utils/user-notes.js replyNote).
// A whole answer is quoted by its first 500 characters; words the person selected go whole, up to 4,000.
function quotedReply(quote: string, text: string, picked?: boolean) {
  return `> ${quote.substring(0, picked ? 4000 : 500).replace(/\r?\n/g, "\n> ")}\n\n${text}`;
}

function stripMarkdownForPreview(content: string) {
  if (!content) return "";
  return content
    .replace(/^#{1,6}\s+/gm, "")           // headings
    .replace(/\*\*(.+?)\*\*/g, "$1")        // bold
    .replace(/\*(.+?)\*/g, "$1")            // italic
    .replace(/`([^`]+)`/g, "$1")            // inline code
    .replace(/```[\s\S]*?```/g, "")          // code blocks
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // links
    .replace(/\n+/g, " ")                    // collapse newlines to space
    .trim();
}

function splitLongParagraph(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= 170) return [trimmed];

  const sentences = trimmed.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length <= 1) return [trimmed];

  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if ((`${current} ${sentence}`.trim()).length <= 170) {
      current = `${current} ${sentence}`.trim();
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

function extractInlineNumberedItems(text: string) {
  const matches = [...text.matchAll(/(\d+)\.\s+(.+?)(?=(?:\s+\d+\.\s)|$)/g)];
  if (matches.length < 2) return null;

  return matches.map((match) => ({
    indexLabel: `${match[1]}.`,
    text: match[2].trim(),
  }));
}

function parseListBlock(block: string) {
  const lines = block
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) return null;

  const inlineItems = lines.length === 1 ? extractInlineNumberedItems(lines[0]) : null;
  if (inlineItems) return inlineItems;

  const rows: ListItem[] = [];

  for (const line of lines) {
    const numbered = line.match(/^(\d+)\.\s+(.+)$/);
    if (numbered) {
      rows.push({ indexLabel: `${numbered[1]}.`, text: numbered[2].trim() });
      continue;
    }

    const bullet = line.match(/^[-*\u2022]\s+(.+)$/);
    if (bullet) {
      rows.push({ text: bullet[1].trim() });
      continue;
    }

    return null;
  }

  return rows.length ? rows : null;
}

function isLikelyHeading(title: string) {
  const trimmed = title.trim().replace(/:$/, "");
  if (!trimmed) return false;
  if (trimmed.startsWith("|")) return false; // Never treat a table row as a heading

  if (SECTION_ICON_RULES.some((rule) => rule.match.test(trimmed))) return true;

  return /^[A-Za-z][A-Za-z\s/&-]{2,50}$/.test(trimmed) && trimmed.split(/\s+/).length <= 6;
}

function parseSectionBlock(block: string): StructuredBlock | null {
  const lines = block
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) return null;

  const firstLine = lines[0];
  const headingWithBody = firstLine.match(/^([^:]{2,60}):\s+(.+)$/);
  if (headingWithBody && isLikelyHeading(headingWithBody[1])) {
    const paragraphs = splitLongParagraph(headingWithBody[2]);
    return {
      type: "section",
      title: headingWithBody[1].trim(),
      paragraphs,
    };
  }

  if (isLikelyHeading(firstLine) && lines.length > 1) {
    const bodyLines = lines.slice(1);
    const bodyText = bodyLines.join("\n");

    // Check if the body is a numbered/bullet list â€” preserve list structure
    const listItems = parseListBlock(bodyText);
    if (listItems) {
      return {
        type: "section",
        title: firstLine.replace(/:$/, "").trim(),
        paragraphs: [],
        items: listItems,
      };
    }

    const body = bodyLines.join(" ");
    return {
      type: "section",
      title: firstLine.replace(/:$/, "").trim(),
      paragraphs: splitLongParagraph(body),
    };
  }

  return null;
}

function parseTableBlock(block: string) {
  const lines = block.split("\n").map(l => l.trim()).filter(Boolean);
  if (lines.length < 3) return null;

  // Find the first line that looks like a table header (contains |)
  let headerIndex = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes("|") && i + 1 < lines.length && /^[\|\-\s:]+$/.test(lines[i + 1])) {
      headerIndex = i;
      break;
    }
  }

  if (!lines[headerIndex].includes("|")) return null;
  if (headerIndex + 1 >= lines.length) return null;
  if (!/^[\|\-\s:]+$/.test(lines[headerIndex + 1])) return null;

  const extractCells = (line: string) => {
    const parts = line.split("|");
    if (parts.length > 0 && parts[0].trim() === "") parts.shift();
    if (parts.length > 0 && parts[parts.length - 1].trim() === "") parts.pop();
    return parts.map(c => c.trim());
  };

  const headers = extractCells(lines[headerIndex]);
  if (headers.length === 0) return null;

  const rows = lines.slice(headerIndex + 2).map(extractCells).filter(r => r.length > 0);
  if (rows.length === 0) return null;

  return { type: "table" as const, headers, rows };
}

function buildStructuredBlocks(text: string): StructuredBlock[] {
  const blocks: StructuredBlock[] = [];
  const parts = text.split(/(```[\s\S]*?(?:```|$))/g);

  for (const part of parts) {
    if (part.startsWith("```")) {
      const match = part.match(/^```([\w-]*)\n([\s\S]*?)(?:```|$)/);
      if (match) {
        blocks.push({
          type: "code",
          language: match[1].trim(),
          code: match[2],
        });
      } else {
        blocks.push({
          type: "code",
          language: "",
          code: part.replace(/```/g, "").trim(),
        });
      }
      continue;
    }

    const cleaned = sanitizeAssistantText(part);
    if (!cleaned) continue;

    const rawBlocks = cleaned.split(/\n\n+/).map((b) => b.trim()).filter(Boolean);
    for (const rawBlock of rawBlocks) {
      const listItems = parseListBlock(rawBlock);
      if (listItems) {
        blocks.push({ type: "list", items: listItems });
        continue;
      }

      const tableBlock = parseTableBlock(rawBlock);
      if (tableBlock) {
        blocks.push(tableBlock);
        continue;
      }

      const sectionBlock = parseSectionBlock(rawBlock);
      if (sectionBlock) {
        blocks.push(sectionBlock);
        continue;
      }

      for (const paragraph of splitLongParagraph(rawBlock.trim())) {
        if (paragraph) {
          blocks.push({ type: "paragraph", text: paragraph });
        }
      }
    }
  }

  return blocks;
}

function getSectionIcon(title: string) {
  const match = SECTION_ICON_RULES.find((rule) => rule.match.test(title));
  return match?.icon ?? ChevronRight;
}

// Saved attachments keep only their URL, so the type comes from the file ending (query strings ignored).
// Every type the upload button accepts is listed, so reopened chats show the right card and preview
// (the old check only knew images and PDF, and its image test had a doubled backslash and never matched).
const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
  bmp: "image/bmp", avif: "image/avif", heic: "image/heic", heif: "image/heif", ico: "image/x-icon",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv", txt: "text/plain", md: "text/markdown", json: "application/json",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska", avi: "video/x-msvideo",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac",
};
function mimeFromUrl(url: string): string {
  const path = (String(url || "").split(/[?#]/)[0] || "").toLowerCase();
  const ext = path.includes(".") ? path.split(".").pop() || "" : "";
  return MIME_BY_EXTENSION[ext] || "application/octet-stream";
}

function TypingDots({ reducedMotion }: { reducedMotion: boolean }) {
  const dotClass = "h-1.5 w-1.5 rounded-full bg-muted-foreground";

  if (reducedMotion) {
    return (
      <div className="flex items-center gap-1">
        <span className={dotClass} />
        <span className={dotClass} />
        <span className={dotClass} />
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1">
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          className={dotClass}
          animate={{ opacity: [0.25, 1, 0.25], y: [0, -2, 0] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: index * 0.14 }}
        />
      ))}
    </div>
  );
}

function SearchingSpinner({ reducedMotion }: { reducedMotion: boolean }) {
  if (reducedMotion) {
    return <Search className="h-3.5 w-3.5 text-emerald-400" />;
  }

  return (
    <motion.div
      animate={{ rotate: 360 }}
      transition={{ duration: 1.8, repeat: Infinity, ease: "linear" }}
    >
      <Globe2 className="h-3.5 w-3.5 text-emerald-400" />
    </motion.div>
  );
}

function isSafeAssistantHref(href: string) {
  return href.startsWith("/") || href.startsWith("#") || /^https?:\/\//i.test(href);
}

function renderInlineText(rawText: string) {
  // Pre-process to fix **[Link](url)** being caught as bold instead of a link
  const text = rawText.replace(/\*\*(\[[^\]]+\]\s*\((?:https?:\/\/|\/|#)[^\s)]*\))\*\*/g, "$1");

  const pattern = /(\[([^\]]+)\]\s*\(((?:https?:\/\/|\/|#)[^\s)]*)\)|\*\*([^*]+)\*\*|`([^`]+)`)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(<span key={`text-${lastIndex}`}>{text.slice(lastIndex, match.index)}</span>);
    }

    const fullMatch = match[0];
    const label = match[2];
    const href = match[3];
    const boldText = match[4];
    const inlineCode = match[5];

    if (label && href && isSafeAssistantHref(href)) {
      const external = /^https?:\/\//i.test(href);
      // Strip any bold asterisks that might be inside the label: [**Book Demo**](...)
      const cleanLabel = label.replace(/\*\*/g, "");

      nodes.push(
        <a
          key={`link-${match.index}`}
          href={href}
          target={external ? "_blank" : undefined}
          rel={external ? "noreferrer" : undefined}
          className="font-medium text-blue-600 dark:text-blue-400 underline underline-offset-4 transition-colors hover:text-blue-500"
        >
          {cleanLabel}
        </a>
      );
    } else if (boldText) {
      nodes.push(
        <strong key={`bold-${match.index}`} className="font-semibold text-slate-900 dark:text-white">
          {boldText}
        </strong>
      );
    } else if (inlineCode) {
      nodes.push(
        <code
          key={`code-${match.index}`}
          className="font-mono text-[13px] bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 px-1.5 py-0.5 rounded-md mx-0.5"
        >
          {inlineCode}
        </code>
      );
    } else {
      nodes.push(<span key={`raw-${match.index}`}>{fullMatch}</span>);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(<span key={`text-${lastIndex}`}>{text.slice(lastIndex)}</span>);
  }

  return nodes;
}

// The answer's words without markdown (copy, and the words the voice reads)
function answerPlainText(content: string): string {
  return content
    .replace(/^#{1,6}\s+/gm, "")           // headings
    .replace(/\*\*(.+?)\*\*/g, "$1")        // bold
    .replace(/\*(.+?)\*/g, "$1")            // italic
    .replace(/`([^`]+)`/g, "$1")            // inline code
    .replace(/```[\s\S]*?```/g, "")          // code blocks
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // links
    .replace(/^[\-\*]\s+/gm, "• ")          // bullets → clean bullet
    .replace(/^\d+\.\s+/gm, (m) => m)       // keep numbered lists
    .replace(/^>\s+/gm, "")                 // blockquotes
    .replace(/\|[^\n]+\|/g, "")             // table rows
    .replace(/^[\-:| ]+$/gm, "")            // table separators
    .replace(/\n{3,}/g, "\n\n")             // collapse blank lines
    .trim();
}

// Read aloud (owner, 2026-11-14): the speaker button beside the thumbs plays the answer in Classgrid's voice
// (POST /api/ai/speak, ElevenLabs). The website and, since 2026-12-22 (owner), the desktop app's own chat; not
// Classgrid Code and not the extension. Words selected in an answer have it too, beside Reply (SelectionBar.tsx).
// The reading itself, with its player (pause, back and forward, speed, play again), is ../reading.ts; the bar
// above the chat box is ReadingBar.tsx (the phone app's player, on the website too from 2026-11-16).
const READ_ALOUD = import.meta.env.VITE_EDITOR !== "1";

const MessageActions = React.memo(function MessageActions({ content, messageId, onReply, time }: { content: string; messageId: string, onReply?: () => void, time?: number }) {
  const [copied, setCopied] = useState(false);
  // This answer's reading, while it is on (a reading heard to its end is over for this button: the bar offers "play again")
  const reading = useReadingOf(messageId);
  const readingId = useRef(messageId);
  readingId.current = messageId;

  useEffect(() => () => { // leaving the chat stops this answer's reading
    if (getReading()?.messageId === readingId.current) closeReading();
  }, []);

  async function handleReadAloud() {
    if (reading !== "idle") { // reading (or fetching) this answer: stop it
      closeReading();
      return;
    }
    const result = await startReading(answerPlainText(content), messageId, () => posthog?.capture("ai_message_read_aloud", { message_id: messageId }));
    if (!result.ok && !result.stopped) toast.error(result.message);
  }
  const [feedback, setFeedback] = useState<"up" | "down" | null>(null);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const posthog = usePostHog();

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`classgrid:ai-feedback:${messageId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.feedback === "up" || parsed.feedback === "down") {
          setFeedback(parsed.feedback);
        }
      }
    } catch (e) { }
  }, [messageId]);

  // The read aloud bar's thumbs (ReadingBar.tsx) act through this row, and are told this answer's mark
  const feedbackAsked = useRef<(type: "up" | "down") => void>(() => {});
  feedbackAsked.current = handleFeedback;
  useEffect(() => {
    const onAsk = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail?.messageId === messageId && (detail.type === "up" || detail.type === "down")) feedbackAsked.current(detail.type);
    };
    window.addEventListener(ANSWER_FEEDBACK_ASK, onAsk);
    return () => window.removeEventListener(ANSWER_FEEDBACK_ASK, onAsk);
  }, [messageId]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(ANSWER_FEEDBACK_SET, { detail: { messageId, feedback } }));
  }, [messageId, feedback]);

  async function handleCopy() {
    try {
      // Strip ALL markdown for clean plain-text copy (like Notion)
      const plainText = answerPlainText(content);
      await navigator.clipboard.writeText(plainText);
      toast.success("Message copied to clipboard!");
      posthog?.capture("ai_message_copied", {
        message_id: messageId,
        content_preview: content.substring(0, 100)
      });
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (_) {
      // Clipboard API may not be available in some contexts
    }
  }

  function handleFeedback(type: "up" | "down") {
    if (type === "down") {
      setIsFeedbackModalOpen(true);
      return;
    }

    const newFeedback = type === feedback ? null : type;
    setFeedback(newFeedback);

    try {
      if (newFeedback) {
        localStorage.setItem(`classgrid:ai-feedback:${messageId}`, JSON.stringify({ feedback: newFeedback }));
      } else {
        localStorage.removeItem(`classgrid:ai-feedback:${messageId}`);
      }
    } catch (e) { }

    if (newFeedback === "up") {
      posthog?.capture("ai_message_thumbs_up", {
        message_id: messageId,
        content_preview: content.substring(0, 100)
      });
    }

    if (newFeedback) {
      const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
        ? import.meta.env.VITE_API_URL || "https://api.classgrid.in"
        : "";

      const token = localStorage.getItem("token");
      fetchWithRescue(`${endpointPrefix}/api/ai/feedback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "Authorization": `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          messageId,
          type: "positive",
          text: "" // No text input implemented for positive right now
        })
      }).catch(console.error);
    }
  }

  const submitDetailedFeedback = async (text: string, files: File[]) => {
    setIsSubmittingFeedback(true);
    try {
      let fileUrls: string[] = [];

      // Upload files if any
      if (files.length > 0) {
        for (const file of files) {
          const result = await getPresignedUrlForAskAiFile(file.name, file.type, file.size);
          if (result.error) {
            toast.error(`Failed to get upload URL for ${file.name}`);
            continue;
          }
          if (result.uploadUrl === "mock") {
            await new Promise(r => setTimeout(r, 1000));
            fileUrls.push(result.publicUrl);
          } else {
            await putToUploadLink(result, file, file.type);
            fileUrls.push(result.publicUrl);
          }
        }
      }

      setFeedback("down");
      try {
        localStorage.setItem(`classgrid:ai-feedback:${messageId}`, JSON.stringify({ feedback: "down" }));
      } catch (e) { }

      posthog?.capture("ai_message_thumbs_down", {
        message_id: messageId,
        content_preview: content.substring(0, 100),
        has_text: !!text,
        num_attachments: files.length
      });

      const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
        ? import.meta.env.VITE_API_URL || "https://api.classgrid.in"
        : "";

      const token = localStorage.getItem("token");
      await fetchWithRescue(`${endpointPrefix}/api/ai/feedback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "Authorization": `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          messageId,
          type: "negative",
          text,
          fileUrl: fileUrls.length > 0 ? fileUrls.join(",") : null
        })
      });

      toast.success("Feedback submitted. Thank you!");
      setIsFeedbackModalOpen(false);
    } catch (err: any) {
      toast.error(err.message || "Failed to submit feedback");
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  return (
    <>
      <div className="mt-2 flex items-center gap-1">
        {time ? <span className="order-last ml-auto pr-1 text-[12px] text-muted-foreground/80 group-hover/answer:text-muted-foreground transition-colors duration-200">{messageTime(time)}</span> : null}
        <button
          type="button"
          onClick={handleCopy}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-200 cursor-pointer",
            copied
              ? "bg-emerald-500/15 text-emerald-500"
              : "text-muted-foreground/60 hover:bg-muted hover:text-foreground"
          )}
          title={copied ? "Copied!" : "Copy response"}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => handleFeedback("up")}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-200 cursor-pointer",
            feedback === "up"
              ? "bg-emerald-500/15 text-emerald-500"
              : "text-muted-foreground/60 hover:bg-muted hover:text-foreground"
          )}
          title="Helpful"
        >
          <ThumbsUp className="h-3.5 w-3.5" />
        </button>
        {onReply && (
          <button
            type="button"
            onClick={onReply}
            className="flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-200 cursor-pointer text-muted-foreground/60 hover:bg-muted hover:text-foreground"
            title="Reply to message"
          >
            <CornerDownRight className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => handleFeedback("down")}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-200 cursor-pointer",
            feedback === "down"
              ? "bg-red-500/15 text-red-400"
              : "text-muted-foreground/60 hover:bg-muted hover:text-foreground"
          )}
          title="Not helpful"
        >
          <ThumbsDown className="h-3.5 w-3.5" />
        </button>
        {READ_ALOUD && (
          <button
            type="button"
            onClick={handleReadAloud}
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-200 cursor-pointer",
              reading !== "idle"
                ? "bg-primary/15 text-primary"
                : "text-muted-foreground/60 hover:bg-muted hover:text-foreground"
            )}
            title={reading === "playing" ? "Stop reading" : reading === "loading" ? "Getting the voice" : "Read aloud"}
            aria-label={reading === "playing" ? "Stop reading" : "Read aloud"}
          >
            {reading === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : reading === "playing" ? <Square className="h-3 w-3" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>

      {isFeedbackModalOpen && (
        <AiFeedbackModal
          isOpen={isFeedbackModalOpen}
          onClose={() => setIsFeedbackModalOpen(false)}
          onSubmit={submitDetailedFeedback}
          isSubmitting={isSubmittingFeedback}
        />
      )}
    </>
  );
}, (prev, next) => prev.content === next.content && prev.messageId === next.messageId && prev.time === next.time);

const preprocessLaTeX = (content: string) => {
  if (!content) return "";
  let processed = content
    .replace(/\\\[/g, () => '$$')
    .replace(/\\\]/g, () => '$$')
    .replace(/\\\(/g, () => '$')
    .replace(/\\\)/g, () => '$');

  // Strip code block wrappers for math/science to let KaTeX handle them normally
  processed = processed.replace(/```(?:math|science|latex|equation)\n?([\s\S]*?)```/gi, (match, p1) => {
    return `$$\n${p1.trim()}\n$$`;
  });

  // Strip code block wrappers for links to let GFM auto-link them normally
  processed = processed.replace(/```links?\n?([\s\S]*?)```/gi, (match, p1) => {
    return p1.trim();
  });

  return escapeMoneyDollars(processed);
};

// (a "$" that is money is written as "\$" so it is not read as maths: lib/moneyDollars.ts)

// A flashcard slide's answer starts at a line like "Answer:", "**Answer:**" or "💡 **Answer:** ..."
const FLASHCARD_ANSWER_RE = /^[ \t]*(?:[^\w\s*#>]+[ \t]*)?(?:[*_]{1,2})?A(?:ns)?(?:wer)?(?:[*_]{1,2})?[ \t]*[:：]/im;

// One slide: plain slides render as before; flashcards keep the answer hidden until "Show answer"
const CarouselSlide = ({ slide, components }: { slide: string, components: any }) => {
  const [shown, setShown] = React.useState(false);
  const match = FLASHCARD_ANSWER_RE.exec(slide);
  const question = match ? slide.slice(0, match.index).trim() : slide;
  const answer = match ? slide.slice(match.index).trim() : "";
  const render = (text: string) => (
    <ReactMarkdown remarkPlugins={[remarkMath, remarkGfm, remarkGithubAlerts]} rehypePlugins={[rehypeKatex]} components={components}>
      {escapeMoneyDollars(text)}
    </ReactMarkdown>
  );
  if (!match || !question) return <>{render(slide)}</>;
  return (
    <>
      {render(question)}
      {shown && render(answer)}
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        className={`mt-2 w-full rounded-full px-4 py-2.5 text-[15px] font-medium transition-colors ${shown ? "border border-black/15 hover:bg-black/[0.04] dark:border-white/20 dark:hover:bg-white/[0.06]" : "bg-[#2C2C2B] text-white hover:bg-black dark:bg-[#F0EFED] dark:text-[#1A1A19] dark:hover:bg-white"}`}
      >
        {shown ? "Hide answer" : "Show answer"}
      </button>
    </>
  );
};

// MarkdownCarousel Component for rendering swipeable flashcards/slides inside the chat
const MarkdownCarousel = memo(({ content, components }: { content: string, components: any }) => {
  const rawSlides = content.split(/(?:<!--\s*slide\s*-->|^-{3,}$)/m);
  const slides = rawSlides.map(s => s.trim()).filter(s => s.length > 0);

  if (slides.length === 0) return null;

  return (
    <div className="w-full my-6 not-prose">
      <Carousel opts={{ align: "start", loop: true }} className="w-full">
        <CarouselContent>
          {slides.map((slide, index) => (
            <CarouselItem key={index}>
              <div className="p-1 h-full">
                <div className="bg-white dark:bg-[#2C2C2C] border border-slate-200 dark:border-white/10 rounded-xl p-6 min-h-[200px] h-full shadow-sm flex flex-col justify-center">
                  <div className="space-y-4 text-[16px] leading-[24px] overflow-visible break-words max-w-none">
                    <CarouselSlide slide={slide} components={components} />
                  </div>
                </div>
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <div className="flex items-center justify-center gap-2 mt-4 relative">
          <CarouselPrevious className="relative inset-0 translate-x-0 translate-y-0 h-8 w-8" />
          <div className="text-xs text-muted-foreground font-medium">Swipe</div>
          <CarouselNext className="relative inset-0 translate-x-0 translate-y-0 h-8 w-8" />
        </div>
      </Carousel>
    </div>
  );
});

// We need to define `pre` to just return children because we handle block code fully inside the `code` component.
// Otherwise, Tailwind's typography plugin will wrap our custom cards in a dark <pre> box and force monospace.
// The colour of each alert: the bar on the left and the label
const ALERT_TONES: Record<string, { bar: string; text: string }> = {
  note: { bar: "border-blue-500", text: "text-blue-600 dark:text-blue-400" },
  tip: { bar: "border-green-600 dark:border-green-500", text: "text-green-700 dark:text-green-400" },
  important: { bar: "border-purple-500", text: "text-purple-600 dark:text-purple-400" },
  warning: { bar: "border-amber-500", text: "text-amber-600 dark:text-amber-400" },
  caution: { bar: "border-red-500", text: "text-red-600 dark:text-red-400" },
};
// A plain quote whose text starts with a label like "NOTE" or "Warning:" gets that alert's bar colour
function quoteLabel(children: any): string | undefined {
  const text = (node: any): string => typeof node === "string" ? node : Array.isArray(node) ? node.map(text).join("") : node?.props?.children !== undefined ? text(node.props.children) : "";
  const m = text(children).trimStart().match(/^(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\b/i);
  return m ? m[1]!.toLowerCase() : undefined;
}

export const MarkdownComponents = {
  blockquote({ className, children, ...props }: any) {
    // Alerts keep the normal quote look; only the bar (and the label) take the alert's colour, like GitHub:
    // "> [!TIP]" alerts, and plain quotes that start with a NOTE / TIP / IMPORTANT / WARNING / CAUTION label
    const alertType = className?.includes("markdown-alert")
      ? className.replace("markdown-alert", "").trim().replace("markdown-alert-", "")
      : quoteLabel(children);
    const tone = alertType ? ALERT_TONES[alertType] : undefined;
    if (tone && className?.includes("markdown-alert")) {
      return (
        <div className={`border-l-[3px] ${tone.bar} pl-4 my-4 text-slate-700 dark:text-[#ececf1]`} {...props}>
          <div className={`text-[14px] font-semibold uppercase tracking-wide ${tone.text}`}>{alertType}</div>
          <div className="[&>p]:m-0 [&>p]:mt-1">{children}</div>
        </div>
      );
    }
    return (
      <blockquote className={`border-l-[3px] ${tone ? tone.bar : "border-slate-300 dark:border-[#4B4B4B]"} pl-4 my-4 text-slate-700 dark:text-[#ececf1] bg-transparent`} {...props}>
        {children}
      </blockquote>
    );
  },
  // GitHub alerts ("> [!TIP]" …) come as a div with the type in its class, not as a blockquote: they get the same
  // coloured box (note blue, tip green, important purple, warning amber, caution red), without the plain title line
  div({ className, children, ...props }: any) {
    if (String(className || "").split(/\s+/).includes("markdown-alert")) {
      const body = React.Children.toArray(children).filter((ch: any) => !String(ch?.props?.className || "").includes("markdown-alert-title"));
      return MarkdownComponents.blockquote({ className, children: body, ...props });
    }
    return <div className={className} {...props}>{children}</div>;
  },
  table({ children, ...props }: any) {
    return (
      <div className="w-full pb-2 overflow-x-auto my-4">
        <div className="rounded-md border border-slate-200 dark:border-white/10 min-w-[500px]">
          <table className="w-full text-sm" {...props}>{children}</table>
        </div>
      </div>
    );
  },
  thead({ children, ...props }: any) {
    return <thead className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10" {...props}>{children}</thead>;
  },
  tbody({ children, ...props }: any) {
    return <tbody className="divide-y divide-slate-200 dark:divide-white/10" {...props}>{children}</tbody>;
  },
  tr({ children, ...props }: any) {
    return <tr className="hover:bg-slate-50/50 dark:hover:bg-white/5 transition-colors" {...props}>{children}</tr>;
  },
  th({ children, ...props }: any) {
    return <th className="h-10 px-4 text-left align-middle font-semibold text-slate-900 dark:text-white border-r border-slate-200 dark:border-white/10 last:border-r-0" {...props}>{children}</th>;
  },
  td({ children, ...props }: any) {
    return <td className="p-4 align-middle text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-white/10 last:border-r-0" {...props}>{children}</td>;
  },
  pre({ children }: any) {
    return <>{children}</>;
  },
  code({ node, inline, className, children, ...props }: any, isTyping?: boolean, onRetry?: (errorMsg: string) => void) {
    const codeString = String(children).replace(/\n$/, "");

    // In react-markdown v9+, the 'inline' prop is removed and undefined.
    // We can reliably determine if it's inline if it lacks a language class and has no newlines.
    const isActuallyInline = !className?.includes('language-') && !codeString.includes('\n');

    // 🚨 Intercept Emails that the AI hallucinates into code blocks (e.g. inside tables) 🚨
    const isJustAnEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(codeString.trim());
    if (isJustAnEmail) {
      return (
        <a href={`mailto:${codeString.trim()}`} className="text-indigo-500 dark:text-indigo-400 hover:underline break-all">
          {codeString.trim()}
        </a>
      );
    }

    // 🚨 Intercept URLs/Links that the AI hallucinates into code blocks 🚨
    const isJustAUrl = /^(https?:\/\/[^\s]+|wss?:\/\/[^\s]+|www\.[^\s]+|[\w-]+\.classgrid\.in[^\s]*)$/i.test(codeString.trim());
    if (isJustAUrl) {
      const url = (codeString.trim().startsWith('http') || codeString.trim().startsWith('ws')) ? codeString.trim() : `https://${codeString.trim()}`;
      return (
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-indigo-500 dark:text-indigo-400 hover:underline break-all">
          {codeString.trim()}
        </a>
      );
    }

    // A file named in the answer opens in the Project Mode editor (at its line, when one is given)
    if (isActuallyInline) {
      const mention = parseFileMention(codeString);
      if (mention) return <FileMentionChip {...mention} />;
    }

    const match = /language-(\w+)/.exec(className || "");
    const language = match ? match[1] : "";

    // 🚨 Intercept Hallucinated Prose in Code Blocks 🚨
    // If the AI wraps an entire normal sentence in backticks, un-wrap it so the user doesn't see a random grey box.
    const isProse = !language && codeString.length > 15 && codeString.includes(" ") && !/[{}();=<>\[\]\/\\]/.test(codeString) && !/const|let|var|function|import|export|if|for|while/.test(codeString);
    if (isProse) {
      return <span className={!isActuallyInline ? "block mb-4" : ""}>{codeString}</span>;
    }

    // 🚨 Intercept Hallucinated Single Words (like `teacher` or emails inside tables) 🚨
    // We only strip if it's NOT inline. If it's inline, it was deliberately wrapped in single backticks.
    const isSingleWordHallucination = !isActuallyInline && !language && !codeString.includes('\n') && codeString.length < 50 && !/[{}();=<>\[\]\/\\]/.test(codeString) && !/const|let|var|function|import|export|if|for|while/.test(codeString);
    if (isSingleWordHallucination) {
      return <span className="block mb-4">{codeString}</span>;
    }

    const isMermaid = language === "mermaid";

    if (!isActuallyInline && language === "chart") {
      try {
        const chartConfig = JSON5.parse(codeString);
        return (
          <div className="my-4 p-4 rounded-xl border border-border bg-card shadow-sm w-full">
            <AiChartRenderer config={chartConfig} />
          </div>
        );
      } catch (e) {
        return <pre>Error parsing chart config...</pre>;
      }
    }

    if (!isActuallyInline && isMermaid) {
      return <MermaidViewer chart={codeString} onRetry={onRetry} isTyping={isTyping} />;
    }

    if (!isActuallyInline && language === "carousel") {
      return <MarkdownCarousel content={String(children).replace(/\n$/, "")} components={MarkdownComponents} />;
    }



    if (!isActuallyInline && ["prompt", "email", "message", "copy"].includes(language)) {
      return <CopyBlockClient text={String(children).replace(/\n$/, "")} label={language} />;
    }

    if (!isActuallyInline) {
      return (
        <div className="w-full pb-2 overflow-hidden not-prose">
          {/* Coloured with Shiki, like the Files tab (plain while the answer is still being typed) */}
          <CodeBlockShiki language={language} rawCode={String(children).replace(/\n$/, "")} isTyping={isTyping} />
        </div>
      );
    }

    return (
      <code className="bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 shadow-sm text-[#c92a2a] dark:text-[#ff6b6b] px-[5px] py-[2px] rounded-[3px] text-[13px] font-mono break-words mx-0.5" {...props}>
        {children}
      </code>
    );
  }
};

const memoizedRemarkPlugins = [remarkMath, remarkGfm, remarkGithubAlerts];
const memoizedRehypePlugins = [rehypeKatex];

const CraftingBlock = () => {
  const [timer, setTimer] = React.useState(0);
  React.useEffect(() => {
    const timerInterval = setInterval(() => {
      setTimer((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timerInterval);
  }, []);

  return (
    <div className="flex flex-col p-3 max-w-xl">
      <div className="flex items-center justify-start gap-2 mb-4">
        <p
          className="bg-[linear-gradient(110deg,#404040,35%,#fff,50%,#404040,75%,#404040)] bg-[length:200%_100%] bg-clip-text text-base text-transparent animate-[shimmer_5s_linear_infinite]"
          style={{ animation: "shimmer 5s linear infinite" }}
        >
          Crafting
        </p>
        <span className="text-sm text-muted-foreground">
          {timer}s
        </span>
        <style>{`
          @keyframes shimmer {
            0% { background-position: 200% 0; }
            100% { background-position: -200% 0; }
          }
        `}</style>
      </div>
    </div>
  );
};

// [n] citations in web-search answers become markdown links that the `a` renderer swaps for source chips.
// Matches "[1]", "[1][3]" and "[1, 3]" for ids that exist; leaves markdown links "[1](...)", footnote
// definitions "[1]: ..." and inline code alone. (Fenced code is split off before this runs.)
const CITE_HREF_PREFIX = "#cg-cite-";
function linkCitations(text: string, sources: ChatSource[]): string {
  const known = new Set(sources.map((s) => s.id));
  return text
    .split(/(`[^`\n]*`)/g)
    .map((chunk, i) => {
      if (i % 2 === 1) return chunk;
      return chunk.replace(/(?:\[\d{1,3}(?:\s*,\s*\d{1,3})*\]\s?)+(?![(:])/g, (group) => {
        const ids = [...new Set((group.match(/\d{1,3}/g) || []).map(Number).filter((n) => known.has(n)))];
        if (ids.length === 0) return group;
        const trailing = /\s$/.test(group) ? " " : "";
        return `[cite](${CITE_HREF_PREFIX}${ids.join("-")})${trailing}`;
      });
    })
    .join("");
}

// Files our CDN serves that the answer links to (made by the AI): shown as file cards under the answer
const ANSWER_FILE_LINK = /https:\/\/cdn\.classgrid\.in\/[^\s)\]"'<>]+?\.(?:pdf|csv|xlsx|xls|docx|doc|pptx|txt|zip)(?![\w/])/gi;
function answerFileLinks(text: string): { url: string; name: string }[] {
  const urls = [...new Set(text.match(ANSWER_FILE_LINK) || [])];
  return urls.map((url) => {
    let name = url.split("/").pop() || url;
    try { name = decodeURIComponent(name); } catch { /* keep as is */ }
    // Drop the upload timestamp in front: "1792640743942-report_clean.pdf" → "report_clean.pdf"
    return { url, name: name.replace(/^\d{10,}[-_]/, "") };
  });
}

// Share Grid live refresh: a saved message from the server → a chat message (same as the chat loaders)
function toChatMessage(m: any): ChatMessage {
  let content = m.content;
  let thought, steps, sources, workedMs: number | undefined, checkpoint: string | undefined;
  if (m.role === "assistant" && typeof m.content === "string") {
    try {
      const parsed = JSON.parse(m.content);
      if (parsed && typeof parsed === "object" && parsed.classgrid_ai_message) {
        content = parsed.content;
        thought = parsed.thought;
        steps = parsed.steps;
        sources = parsed.sources;
        workedMs = typeof parsed.worked_ms === "number" ? parsed.worked_ms : undefined;
        checkpoint = typeof parsed.checkpoint === "string" ? parsed.checkpoint : undefined;
      }
    } catch { /* plain text */ }
  }
  return {
    id: m.id || crypto.randomUUID(),
    role: m.role,
    content,
    thought,
    steps,
    sources,
    workedMs,
    checkpoint,
    fileUrls: m.file_urls || undefined,
    senderEmail: m.sender_email || undefined,
    attachments: m.file_urls && m.file_urls.length > 0 ? m.file_urls.map((url: string) => ({
      url,
      name: url.split("/").pop() || "attachment",
      mimeType: mimeFromUrl(url),
      size: 0,
    })) : undefined,
    createdAt: m.created_at ? new Date(m.created_at).getTime() : Date.now(),
  };
}

// The user's own message bubble: markdown they pasted (links, bold, inline code, lists) shows formatted.
// Plain markdown only: raw HTML is skipped and unsafe links are removed by react-markdown.
export const USER_MD_COMPONENTS: any = {
  p: ({ children }: any) => <p className="m-0 [&+p]:mt-2">{children}</p>,
  a: ({ href, children }: any) => (
    <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2 text-blue-600 dark:text-blue-400 break-all">{children}</a>
  ),
  code: ({ children }: any) => {
    // A project file the user mentioned (dragged in from the Files tab): the same clickable chip as in answers
    const mention = typeof children === "string" ? parseFileMention(children) : null;
    if (mention) return <FileMentionChip {...mention} />;
    return <code className="bg-black/5 dark:bg-white/10 px-1 py-0.5 rounded text-[14px] font-mono break-words">{children}</code>;
  },
  pre: ({ children }: any) => <pre className="my-1 p-2 rounded-lg bg-black/5 dark:bg-white/10 overflow-x-auto text-[14px] whitespace-pre">{children}</pre>,
  ul: ({ children }: any) => <ul className="list-disc pl-5 my-1">{children}</ul>,
  ol: ({ children }: any) => <ol className="list-decimal pl-5 my-1">{children}</ol>,
  li: ({ children }: any) => <li className="my-0.5">{children}</li>,
  h1: ({ children }: any) => <p className="m-0 font-semibold">{children}</p>,
  h2: ({ children }: any) => <p className="m-0 font-semibold">{children}</p>,
  h3: ({ children }: any) => <p className="m-0 font-semibold">{children}</p>,
  h4: ({ children }: any) => <p className="m-0 font-semibold">{children}</p>,
  blockquote: ({ children }: any) => <blockquote className="border-l-2 border-foreground/30 pl-2 my-1">{children}</blockquote>,
  img: () => null,
};
// One shared formatter for the date line between messages. A new one for every message on every redraw of a
// long chat was slow (desktop lag fix, 2026-12-08).
const MESSAGE_DATE_FORMAT = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric' });

// Long chats: a message row far off-screen is swapped for an empty box of the same height, so its content is not
// kept in the page. It comes back when scrolled near. `keep` rows (the newest, the one being written) never unmount.
const CAN_WATCH_ROWS = typeof IntersectionObserver !== "undefined";
// The box that scrolls a row (the chat's own scroll area), found once per list. Rows are watched against it, so a
// row is drawn while it is still on its way into view (2000px before), not only once it is already on screen.
// None found: the window itself, as before.
const rowScrollers = new WeakMap<Element, Element | null>();
function rowScrollerOf(el: Element): Element | null {
  const list = el.parentElement;
  if (!list) return null;
  const known = rowScrollers.get(list);
  if (known !== undefined && (known === null || known.isConnected)) return known;
  let e: Element | null = list;
  while (e && e !== document.documentElement) {
    const overflowY = getComputedStyle(e).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") break;
    e = e.parentElement;
  }
  const found = e && e !== document.documentElement ? e : null;
  rowScrollers.set(list, found);
  return found;
}
// A row that is in use stays drawn when it scrolls far away. Swapping it for its empty box unmounted what was running
// inside it: the answer being read aloud stopped (MessageActions closes the reading when it unmounts), and a song or
// video stopped because its player was taken off the page, then a songs list built again opened its first song by
// itself. In use = this answer's reading is open, the row holds a player card (data-keep-row), or a sound or video
// in it is playing (owner, 2026-12-09: read aloud and songs stopped by themselves in long chats).
function rowInUse(el: HTMLElement, anchorId: string): boolean {
  const reading = getReading();
  if (reading && answerOfReading(String(reading.messageId)) === anchorId) return true;
  if (el.querySelector("[data-keep-row]")) return true;
  return Array.from(el.querySelectorAll<HTMLMediaElement>("audio, video")).some((m) => !m.paused && !m.ended);
}
const VirtualRow = memo(function VirtualRow({ keep, anchorId, className, style, motionProps, children }: { keep: boolean; anchorId: string; className?: string; style?: React.CSSProperties; motionProps: any; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const heightRef = useRef(240);
  const [near, setNear] = useState(keep);
  // One of the newest rows (keep) counts as near: when it stops being one of the newest it stays drawn and the
  // watcher below decides. (A row that came to `keep` because the list got shorter still had near = false, so it
  // was emptied in one step, without the in-use check, when it left the newest rows again.)
  useEffect(() => { if (keep) setNear(true); }, [keep]);
  const shown = keep || near || !CAN_WATCH_ROWS;
  // The row and its empty box are two different elements, so the watcher is set again each time one replaces the
  // other (`shown`), in the same step that puts the new one on the page (useLayoutEffect). It used to go on watching
  // the box it had just replaced: that read as "left the screen", the row went back to an empty box that nothing
  // watched, and it stayed blank for good (owner, 2026-12-08: "old messages not showing").
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || keep || !CAN_WATCH_ROWS) return;
    const io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (!e || e.target !== ref.current) return; // (word about an element that is already replaced)
      if (e.isIntersecting) setNear(true);
      else {
        if (rowInUse(el, anchorId)) return; // (being read aloud, or a player in it: it stays drawn)
        if (el.offsetHeight > 0 && el.dataset.virtual !== "1") heightRef.current = el.offsetHeight;
        setNear(false);
      }
    }, { root: rowScrollerOf(el), rootMargin: "2000px 0px 2000px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [keep, shown, anchorId]);
  if (!shown) return <div ref={ref} id={`msg-${anchorId}`} data-virtual="1" className="w-full mb-6" style={{ height: heightRef.current }} />;
  return <motion.div ref={ref} {...motionProps} className={className} style={style}>{children}</motion.div>;
});
// The user's own bubble only (not doc comments): a picked app's "@Name" shows as its logo and name (mentionTokens.tsx)
const USER_BUBBLE_MD_COMPONENTS: any = {
  ...USER_MD_COMPONENTS,
  p: ({ children }: any) => <p className="m-0 [&+p]:mt-2"><WithMentions>{children}</WithMentions></p>,
  li: ({ children }: any) => <li className="my-0.5"><WithMentions>{children}</WithMentions></li>,
};
// A tag the person typed or pasted (<en-IN>, <div>, a piece of XML) is their own words, never HTML to run or to
// hide. Markdown reads a line that is only a tag as an "HTML block" that runs to the next empty line, and skipHtml
// then dropped the whole block: a message that began with a tag showed as an empty bubble, though it was sent whole
// (owner, 2026-12-12, a pasted "<en-IN> ... </en-IN>"). Here every such piece becomes plain text before it is
// drawn, with its line breaks kept. Code blocks and `code` are not HTML pieces, so they are untouched.
const FLOW_PARENTS = new Set(["root", "blockquote", "listItem", "footnoteDefinition"]);
function remarkTypedTagsAsText() {
  const asText = (value: unknown): any[] => {
    const parts: any[] = [];
    String(value ?? "").split(/\r?\n/).forEach((line, i) => {
      if (i) parts.push({ type: "break" });
      const words = line.replace(/\s+$/, "");
      if (words) parts.push({ type: "text", value: words });
    });
    return parts;
  };
  const walk = (node: any) => {
    if (!node || !Array.isArray(node.children)) return;
    node.children = node.children.flatMap((child: any) => {
      if (child?.type !== "html") { walk(child); return [child]; }
      const parts = asText(child.value);
      // (a block of its own stands where a paragraph would; a tag inside a sentence stays in that sentence)
      return FLOW_PARENTS.has(node.type) ? [{ type: "paragraph", children: parts }] : parts;
    });
  };
  return (tree: any) => { walk(tree); };
}
const USER_BUBBLE_REMARK_PLUGINS: any[] = [remarkGfm, remarkTypedTagsAsText];
// memo: in a long chat the list is drawn again ~30 times a second while an answer streams; an old
// message's text is the same string, so its markdown is not parsed again (desktop lag fix, 2026-12-08)
const UserMessageText = memo(function UserMessageText({ text }: { text: string }) {
  return (
    <div className="text-[16px] leading-[24px] break-words text-[#37352f] dark:text-[#F0EFED] cursor-text">
      {/* every line break the user typed stays a line break; skipHtml stays as the guard (no typed tag reaches it) */}
      <ReactMarkdown remarkPlugins={USER_BUBBLE_REMARK_PLUGINS} components={USER_BUBBLE_MD_COMPONENTS} skipHtml>{String(text || "").replace(/\n/g, "  \n")}</ReactMarkdown>
    </div>
  );
});

// The plan card ("variant": "plan") in an answer: its plan file (the card's own "planFile", newer answers) and title
function planCardOf(content: string): { planFile: string | null; planTitle?: string } | null {
  const match = String(content || "").match(/```approval\s*\n([\s\S]*?)```/);
  if (!match?.[1]) return null;
  try {
    const parsed = JSON5.parse(match[1]);
    if (parsed?.variant !== "plan") return null;
    return { planFile: markdownFilePath(parsed.planFile), planTitle: typeof parsed.planTitle === "string" ? parsed.planTitle : undefined };
  } catch { return null; }
}

// Opens the plan file the AI wrote. Classgrid Code: its own plan tab beside the chat, the plan shown as a page, the
// chat keeping the cursor (the extension's showPlan; one tab per plan, it follows the file). The desktop app and the
// website: where their file chips open a file (a file on this computer in its own tab, a project file in the
// editor or Studio's Files tab). auto: the card just appeared (only Classgrid Code opens it by itself).
// false when nothing here can open it (View Plan then does what it did before).
function openPlanFile(file: string, planTitle: string | undefined, auto: boolean): boolean {
  const desk = (window as unknown as { classgridDesktop?: { inEditor?: boolean; editorFolder?: string | null; showPlan?: (folder: string, file: string) => Promise<unknown>; openPath?: unknown }; __cgStudioFiles?: boolean });
  const d = desk.classgridDesktop;
  if (d?.inEditor && d.editorFolder && typeof d.showPlan === "function") {
    d.showPlan(d.editorFolder, file).catch(() => { /* the extension logs it */ });
    return true;
  }
  if (auto) return false;
  if (/^[A-Za-z]:[\\/]/.test(file)) {
    if (!desk.__cgStudioFiles && !d?.openPath) return false;
    openLocalFile(file, true);
    return true;
  }
  // (the same places as View Plan without a file: Project Mode or Studio with a project open, and Studio itself)
  const parts = window.location.pathname.split("/");
  let inProject = false;
  try {
    inProject = (parts.includes("project") || parts.includes("studio")) && !!(sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open"));
  } catch { /* storage blocked */ }
  const inStudio = parts.includes("studio") && !parts.includes("project");
  if (!inProject && !inStudio) return false;
  window.dispatchEvent(new CustomEvent(OPEN_PROJECT_FILE_EVENT, { detail: { path: file, plan: true, planTitle } }));
  return true;
}

const AssistantMessageContent = memo(({ content, sources, createdAt, isTyping, onApprovalAction, isHistorical, onRetry, currentStepIndex, setActiveBuildSessionId, planFile, steps }: { content: string, sources?: ChatSource[], createdAt?: number, isTyping?: boolean, onApprovalAction?: (text: string) => void, isHistorical?: boolean, onRetry?: (error: string) => void, currentStepIndex?: number, setActiveBuildSessionId?: (id: string) => void, planFile?: string, steps?: AgentStep[] }) => {
  // `components` below must keep a stable identity: a new object makes ReactMarkdown remount
  // every code block and Mermaid diagram. So it reads changing props from refs, which are
  // assigned during render so the markdown rendered in this same pass sees current values.
  const onApprovalActionRef = React.useRef(onApprovalAction);
  const isTypingRef = React.useRef(isTyping);
  const onRetryRef = React.useRef(onRetry);
  const isHistoricalRef = React.useRef(isHistorical);
  const currentStepIndexRef = React.useRef(currentStepIndex);
  const contentRef = React.useRef(content);
  // The plan file the AI last wrote in this chat up to this answer (for the plan card's View Plan)
  const planFileRef = React.useRef(planFile);
  planFileRef.current = planFile;
  const sourcesRef = React.useRef(sources);
  sourcesRef.current = sources;
  // The videos this answer's own make_video steps made (page id -> step id): their /p/<id> links are drawn as the
  // video card from the first frame (ArtifactLinkCard)
  const videoStepsRef = React.useRef<Map<string, string>>(new Map());
  videoStepsRef.current = React.useMemo(() => videoStepsOf(steps), [steps]);
  // When this answer was written: timers ("duration" countdowns) count from here, to the second
  const createdAtRef = React.useRef(createdAt);
  createdAtRef.current = createdAt;
  onApprovalActionRef.current = onApprovalAction;
  isTypingRef.current = isTyping;
  onRetryRef.current = onRetry;
  isHistoricalRef.current = isHistorical;
  currentStepIndexRef.current = currentStepIndex;
  contentRef.current = content;

  // Preprocess AI output:
  // 1. Convert fake bullet chars to real Markdown list markers
  // 2. Remove blank lines between consecutive list items (prevents <p> wrap inside <li> = big gaps)
  // 3. Fix orphaned commas and strange line breaks that some models hallucinate
  const processedContent = React.useMemo(() => {
    let text = content
      .replace(/^[•]\s/gm, '- ')
      .replace(/^\s{4}[◦]\s/gm, '    - ')
      .replace(/(^[ \t]*[-*][ \t].*)\n{2,}(?=[ \t]*[-*][ \t])/gm, '$1\n'); // collapse blank lines between bullets

    // Split by code blocks to avoid messing up JSON/code formatting
    const parts = text.split(/(```[\s\S]*?```)/g);
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 0) { // Not a code block
        // Remove newlines that isolate commas (e.g. \n,\n or \n, ) and slashes
        parts[i] = parts[i]
          .replace(/(?:\r?\n)+\s*,\s*(?:\r?\n)+/g, ', ')
          .replace(/(\S)(?:\r?\n)+\s*,/g, '$1,')
          .replace(/,\s*(?:\r?\n)+\s*(\S)/g, ', $1')
          .replace(/(?:\r?\n)+\s*\/\s*(?:\r?\n)+/g, ' / ')
          .replace(/(\S)(?:\r?\n)+\s*\//g, '$1 /')
          .replace(/\/\s*(?:\r?\n)+\s*(\S)/g, '/ $1')
          .replace(/\(([^)]+)\)/g, (match, inner) => `(${inner.replace(/\s*(?:\r?\n)+\s*/g, ' ').trim()})`);
        if (sources && sources.length > 0) parts[i] = linkCitations(parts[i] ?? "", sources);
      }
    }
    return parts.join('');
  }, [content, sources]);
  const components = React.useMemo(() => {
    return {
      ...MarkdownComponents,
      code({ node, inline, className, children, ...props }: any) {
        const match = /language-(\w+)/.exec(className || "");
        const language = match ? match[1] : "";
        const isApprovalLang = !inline && language && "approval".startsWith(language.toLowerCase());

        // ```cards: rows with a thumbnail, title, text and source chip (web-search answers)
        if (language === "cards" && !inline) {
          try {
            const parsed = JSON5.parse(String(children));
            const items = Array.isArray(parsed) ? parsed : parsed?.items;
            if (Array.isArray(items)) return <SourceCards items={items} sources={sourcesRef.current} />;
          } catch {
            if (isTypingRef.current) return null; // still streaming
          }
        }

        // ```widget: the AI's own HTML card, run in a sandboxed iframe (anything no built-in block covers)
        // It draws live while being written; its scripts run once its own block has closed (not the whole answer)
        if (language === "widget" && !inline) {
          const code = String(children).replace(/\n$/, "");
          const raw = contentRef.current;
          const at = code ? raw.indexOf(code) : -1;
          const closed = at >= 0 && /^\s*```/.test(raw.slice(at + code.length));
          return <WidgetBlock code={code} done={!isTypingRef.current || closed} onAsk={(text) => onApprovalActionRef.current?.(text)} />;
        }

        // ```followups / ```actions (buttons send a message), ```reportcard, ```timetable, ```attendance, ```planner
        if ((language === "followups" || language === "actions" || language === "reportcard" || language === "timetable" || language === "attendance" || language === "planner") && !inline) {
          try {
            const parsed = JSON5.parse(String(children));
            if (parsed && typeof parsed === "object") {
              const ask = (text: string) => onApprovalActionRef.current?.(text);
              // Next-question suggestions only under the latest answer, like ChatGPT
              if (language === "followups") return isHistoricalRef.current ? null : <FollowUps data={Array.isArray(parsed) ? { questions: parsed } : parsed} onAsk={ask} />;
              if (language === "actions") return <ActionCards data={Array.isArray(parsed) ? { items: parsed } : parsed} onAsk={ask} />;
              if (language === "reportcard") return <ReportCard data={parsed} />;
              if (language === "timetable") return <Timetable data={parsed} />;
              if (language === "attendance") return <AttendanceCalendar data={parsed} />;
              return <StudyPlanner data={parsed} onAsk={ask} />;
            }
          } catch {
            if (isTypingRef.current) return null;
          }
        }

        // ```review (title, website, big score, summary, verdict) and ```scores (bar per category)
        // ```weather / ```market / ```map / ```countdown: live cards that fetch their own fresh data
        if ((language === "weather" || language === "market" || language === "map" || language === "countdown") && !inline) {
          try {
            const parsed = JSON5.parse(String(children));
            if (parsed && typeof parsed === "object") {
              if (language === "weather") return <WeatherCard data={parsed} />;
              if (language === "market") return <MarketCard data={parsed} />;
              if (language === "map") return <MapCard data={parsed} />;
              return <CountdownCard data={parsed} startedAt={createdAtRef.current} />;
            }
          } catch {
            if (isTypingRef.current) return null;
          }
        }

        // ```clock: live clock card for a place (time is computed in the browser every second)
        if (language === "clock" && !inline) {
          try {
            const parsed = JSON5.parse(String(children));
            if (parsed && typeof parsed === "object") return <ClockBlock data={parsed} />;
          } catch {
            if (isTypingRef.current) return null;
          }
        }

        // ```points (icon rows: "tiles" box or orange "icons" list) and ```rating (score card with stars)
        if ((language === "review" || language === "scores" || language === "points" || language === "rating") && !inline) {
          try {
            const parsed = JSON5.parse(String(children));
            if (parsed && typeof parsed === "object") {
              if (language === "review") return <ReviewSummary data={parsed} sources={sourcesRef.current} />;
              if (language === "scores") return <ScoreBreakdown data={parsed} />;
              if (language === "points") return <PointsList data={parsed} sources={sourcesRef.current} />;
              return <RatingCard data={parsed} sources={sourcesRef.current} />;
            }
          } catch {
            if (isTypingRef.current) return null; // still streaming
          }
        }

        if (language === "chart" && !inline) {
          try {
            const chartConfig = JSON5.parse(String(children));
            return (
              <div className="my-4 w-full rounded-xl border border-border bg-card p-4 shadow-sm relative z-10 overflow-hidden" data-no-ring="true">
                <AiChartRenderer config={chartConfig} />
              </div>
            );
          } catch (e: any) {
            if (isTypingRef.current) {
              return null;
            }
            return (
              <div className="my-4 w-full rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-500 text-sm">
                Failed to parse chart configuration: {e?.message}
                <pre className="mt-2 text-xs overflow-auto max-h-[200px]">{String(children)}</pre>
              </div>
            );
          }
        }

        if (language === "skill" && !inline) {
          const rawSkill = String(children);
          let skillData: { name?: string; instructions?: string } | null = null;
          try {
            const parsed = JSON5.parse(rawSkill);
            skillData = parsed && typeof parsed === "object" ? parsed : {};
          } catch {
            // Text the model wrote with stray quotes or line breaks: read the fields directly
            if (!isTypingRef.current) {
              const name = rawSkill.match(/["']?name["']?\s*:\s*["']([^"'\n]*)["']/)?.[1];
              const instructions = rawSkill.match(/["']?instructions["']?\s*:\s*["']([\s\S]*?)["']\s*}?\s*$/)?.[1];
              skillData = { name, instructions: instructions?.replace(/\\n/g, "\n").replace(/\\"/g, '"') };
            }
          }
          if (!skillData) return <CraftingBlock />;
          return (
            <div
              className="my-4 w-full rounded-xl border border-border/50 hover:border-border hover:bg-muted/10 bg-card p-4 shadow-sm relative z-10 overflow-hidden cursor-pointer transition-colors"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('open-ai-hub', { detail: { tab: 'skills' } }));
              }}
            >
              <div className="flex items-center gap-3 mb-1.5">
                <div className="p-2 bg-muted/50 rounded-lg">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted-foreground"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                </div>
                <h4 className="font-semibold text-[15px]">{skillData.name || "Custom Skill"}</h4>
              </div>
              <p className="text-[13px] text-muted-foreground ml-[46px]">{skillData.instructions || "Click to manage your AI skills."}</p>
            </div>
          );
        }

        if (isApprovalLang) {
          try {
            let parsedProps = JSON5.parse(String(children));
            if (parsedProps.variant === "survey" || parsedProps.variant === "questions" || parsedProps.questions) {
              parsedProps.variant = "questions";
              if (Array.isArray(parsedProps.questions)) {
                parsedProps.questions = parsedProps.questions.map((q: any, qIdx: number) => {
                  const prompt = q.prompt || q.question || q.title || "Question";
                  // Each option to plain text (strings or {label|value|text}); empty ones are dropped so the card
                  // never shows a blank row
                  const options = (Array.isArray(q.options) ? q.options : [])
                    .map((opt: any) => (opt && typeof opt === 'object' ? (opt.label ?? opt.value ?? opt.text ?? "") : opt))
                    .map((opt: any) => String(opt ?? "").trim())
                    .filter((opt: string) => opt.length > 0);
                  return {
                    ...q,
                    id: q.id || `q-${qIdx}`,
                    prompt,
                    options
                  };
                });
              }
            }
            const card = (
              <ApprovalCard
                {...parsedProps}
                isHistorical={isHistoricalRef.current}
                currentStepIndex={currentStepIndexRef.current}
                onApprove={(payload) => {
                  if (parsedProps.variant === "plan" && parsedProps.plan && Array.isArray(parsedProps.plan)) {
                    // The chat agent executes the approved plan itself and streams plan_step_update events
                    onApprovalActionRef.current?.(`I approve this plan.`);
                  } else if (parsedProps.questions && Array.isArray(parsedProps.questions)) {
                    const formatted = parsedProps.questions.map((q: any) => {
                      const ans = payload?.answers?.[q.id];
                      if (!ans || ans.trim() === "") {
                        return `- ${q.prompt}: Skipped`;
                      }
                      return `- ${q.prompt}: ${ans}`;
                    }).join("\n");
                    onApprovalActionRef.current?.(`Here are my answers:\n${formatted}`);
                  } else if (payload?.answers) {
                    const formatted = Object.entries(payload.answers).map(([k, v]) => `- ${v}`).join("\n");
                    onApprovalActionRef.current?.(`Here are my answers:\n${formatted}`);
                  } else {
                    onApprovalActionRef.current?.(`I approve this plan.`);
                  }
                }}
                onReject={() => {
                  // The plan card's Reject: answered the same way as its Approve, so the AI stops and asks what to change
                  if (parsedProps.variant === "plan" && parsedProps.plan && Array.isArray(parsedProps.plan)) {
                    onApprovalActionRef.current?.(`I reject this plan.`);
                    return;
                  }
                  onApprovalActionRef.current?.(`I want to skip this or I do not approve.`);
                }}
                onViewPlan={() => {
                  // The plan file the AI wrote (named on the card, else the last one it wrote in this chat): opened
                  // where files open here (Classgrid Code: its plan tab beside the chat)
                  const file = markdownFilePath(parsedProps.planFile) || planFileRef.current;
                  if (file && openPlanFile(file, parsedProps.planTitle, false)) return;
                  // Only opens the plan, never sends a message: Project Mode shows the plan/ file in the editor, otherwise the side panel
                  let inProject = false;
                  try {
                    const parts = window.location.pathname.split("/");
                    inProject = (parts.includes("project") && !!(sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open")))
                      || (parts.includes("studio") && !!(sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open"))); // Studio: the plan opens in its Files tab
                  } catch { /* storage blocked */ }
                  // (Studio itself, not its Project page, /c/studio/project, which has no Files tab)
                  const inStudio = window.location.pathname.split("/").includes("studio") && !window.location.pathname.split("/").includes("project");
                  if (inProject || inStudio) window.dispatchEvent(new CustomEvent("classgrid:open-project-file", { detail: { plan: true, planTitle: parsedProps.planTitle } }));
                  else window.dispatchEvent(new Event("classgrid:open-plan-panel"));
                }}
              />
            );

            return (
              <motion.div
                initial={{ opacity: 0, scale: 0.98, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
                className="w-full"
              >
                {card}
              </motion.div>
            );
          } catch (e: any) {
            if (isTypingRef.current) {
              return <CraftingBlock />;
            }

            // If it finishes typing but fails to parse, trigger a silent background retry!
            if (onRetryRef.current) {
              onRetryRef.current(e?.message || "Invalid JSON syntax in interactive card");
            }

            return (
              <div className="p-4 my-4 bg-slate-50 dark:bg-[#222] rounded-xl border border-slate-200 dark:border-white/5 flex flex-col items-center justify-center min-h-[120px]">
                <Spinner className="w-5 h-5 text-indigo-500 mb-2" />
                <div className="text-[13px] font-medium text-slate-700 dark:text-slate-300">Repairing interactive card...</div>
              </div>
            );
          }
        }
        if (!inline && contentRef.current.includes('"variant": "plan"') && typeof children === "string" && (className?.includes("language-html") || className?.includes("language-css") || className?.includes("language-js") || className?.includes("language-javascript"))) {
          return null; // Hide code blocks in chat, they are shown in WorkspacePanel
        }
        return MarkdownComponents.code({ node, inline, className, children, ...props }, isTypingRef.current, onRetryRef.current);
      },
      table({ children, ...props }: any) {
        return (
          <div className="w-full pb-2 overflow-x-auto my-4">
            <div className="rounded-md border border-slate-200 dark:border-white/10 min-w-[500px]">
              <table className="w-full text-sm" {...props}>{children}</table>
            </div>
          </div>
        );
      },
      thead({ children, ...props }: any) {
        return <thead className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10" {...props}>{children}</thead>;
      },
      tbody({ children, ...props }: any) {
        return <tbody className="divide-y divide-slate-200 dark:divide-white/10" {...props}>{children}</tbody>;
      },
      tr({ children, ...props }: any) {
        return <tr className="hover:bg-slate-50/50 dark:hover:bg-white/5 transition-colors" {...props}>{children}</tr>;
      },
      th({ children, ...props }: any) {
        return <th className="h-10 px-4 text-left align-middle font-semibold text-slate-900 dark:text-white border-r border-slate-200 dark:border-white/10 last:border-r-0" {...props}>{children}</th>;
      },
      td({ children, ...props }: any) {
        return <td className="p-4 align-middle text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-white/10 last:border-r-0" {...props}>{children}</td>;
      },
      img({ src, alt }: any) {
        // Images in the answer text: rounded thumbnail that opens the full-screen viewer
        return <AnswerImage src={typeof src === "string" ? src : undefined} alt={typeof alt === "string" ? alt : ""} />;
      },
      a({ href, children, ...props }) {
        // [n] citations (see linkCitations) become a source chip with the site's icon
        if (typeof href === "string" && href.startsWith(CITE_HREF_PREFIX)) {
          const ids = href.slice(CITE_HREF_PREFIX.length).split("-").map(Number);
          const cited = (sourcesRef.current || []).filter((s) => ids.includes(s.id));
          return cited.length > 0 ? <SourceChip sources={cited} /> : null;
        }
        // Project Mode: a link to a project file or folder opens it in the code editor, not as a web page
        const projectLink = parseProjectLink(href);
        if (projectLink) return <FileMentionChip {...projectLink} label={children} />;
        const external = href && /^https?:\/\//i.test(href);
        const link = (
          <a
            href={href}
            target={external ? "_blank" : undefined}
            rel={external ? "noreferrer" : undefined}
            className="font-medium text-blue-600 dark:text-blue-400 underline underline-offset-4 transition-colors hover:text-blue-500"
            {...props}
          >
            {children}
          </a>
        );
        // A published page (chat.classgrid.in/p/<id>) that is a video the AI made: the artifact card; any other page
        // stays this link
        const pageId = pageIdOf(href);
        if (pageId && href) return <ArtifactLinkCard id={pageId} href={href} label={children} fallback={link} videoStep={videoStepsRef.current.get(pageId)} />;
        return link;
      },
      p({ children, ...props }) {
        return <p className="text-[#2C2C2B] dark:text-[#F0EFED] whitespace-normal mb-3 last:mb-0" {...props}>{children}</p>;
      },
      strong({ children, ...props }) {
        return <strong className="font-semibold text-[#2C2C2B] dark:text-[#F0EFED]" {...props}>{children}</strong>;
      },
      h1({ children, ...props }) {
        return <h1 className="text-[1.875em] font-semibold text-[#2C2C2B] dark:text-[#F0EFED] leading-[1.3] m-0 p-0 mb-3 mt-6 first:mt-0" {...props}>{children}</h1>;
      },
      h2({ children, ...props }) {
        return <h2 className="text-[1.5em] font-semibold text-[#2C2C2B] dark:text-[#F0EFED] leading-[1.3] m-0 p-0 mb-2 mt-5 first:mt-0" {...props}>{children}</h2>;
      },
      h3({ children, ...props }) {
        return <h3 className="text-[1.25em] font-semibold text-[#2C2C2B] dark:text-[#F0EFED] leading-[1.3] m-0 p-0 mb-2 mt-4 first:mt-0" {...props}>{children}</h3>;
      },
      h4({ children, ...props }) {
        return <h4 className="text-[1em] font-semibold text-[#2C2C2B] dark:text-[#F0EFED] leading-[1.3] m-0 p-0 mb-1 mt-3 first:mt-0" {...props}>{children}</h4>;
      },
      ul({ children, ...props }) {
        // Level 1 = disc (filled), nested ul inside = circle (hollow) — matches Notion exactly
        return <ul className="mb-3 last:mb-0 pl-[22px] list-disc [&_ul]:list-[circle] [&_ul]:pl-[22px] [&_ul]:mb-0 marker:text-[#37352f] dark:marker:text-[#F0EFED]" {...props}>{children}</ul>;
      },
      ol({ children, ...props }) {
        return <ol className="mb-3 last:mb-0 pl-[22px] list-decimal marker:text-[#37352f] dark:marker:text-[#F0EFED]" {...props}>{children}</ol>;
      },
      li({ children, ...props }) {
        // Notion DevTools: padding-top: 2px; padding-bottom: 2px; padding-inline-start: 6px
        return <li className="text-[#2C2C2B] dark:text-[#F0EFED] py-[2px] pl-[2px] break-words [&>p]:m-0 [&>p]:inline" {...props}>{children}</li>;
      },
      blockquote({ className, children, ...props }) {
        // If it's a GitHub alert, defer to the main MarkdownComponents blockquote to get the rich colors
        if (className?.includes("markdown-alert")) {
          return MarkdownComponents.blockquote({ className, children, ...props });
        }
        return <blockquote className="border-l-[3px] border-slate-200 dark:border-slate-700 pl-4 my-4 text-slate-500 dark:text-slate-400 italic" {...props}>{children}</blockquote>;
      },
      div: MarkdownComponents.div,
      hr({ ...props }) {
        return <hr className="my-6 border-slate-100 dark:border-slate-800" {...props} />;
      }
    };
  }, []);

  const fileLinks = React.useMemo(() => answerFileLinks(content || ""), [content]);

  return (
    <div className="space-y-4 text-[16px] leading-[24px] overflow-visible break-words max-w-none">
      <ReactMarkdown
        remarkPlugins={memoizedRemarkPlugins}
        rehypePlugins={memoizedRehypePlugins}
        components={components}
      >
        {preprocessLaTeX(processedContent)}
      </ReactMarkdown>
      {fileLinks.length > 0 && (
        <div className="flex flex-col gap-2">
          {fileLinks.map((f) => (
            <DocumentGenerationView
              key={f.url}
              fileName={f.name}
              size=""
              hideAnimation
              url={f.url}
              onClick={() => openFileInViewer({ name: f.name, src: f.url })}
            />
          ))}
        </div>
      )}
    </div>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.content === nextProps.content &&
    prevProps.sources === nextProps.sources &&
    prevProps.isTyping === nextProps.isTyping &&
    prevProps.isHistorical === nextProps.isHistorical &&
    prevProps.planFile === nextProps.planFile &&
    (prevProps.steps === nextProps.steps || videoStepsKey(prevProps.steps) === videoStepsKey(nextProps.steps))
  );
});

// A helper's answer in the Agent map, shown like the main agent's answers
const helperAnswer = (text: string, writing: boolean) => <AssistantMessageContent content={text} isTyping={writing} isHistorical={!writing} />;

// The chat box's menu lists "Create image" and "Web search" among its own items at the top; the same two are also
// the first entries of INTEGRATIONS_LIST (for the AI Hub), so they were listed a second time above Notion. Each
// integration shows only when the items above it don't already have its name.
const notListedYet = (listed: { name: string }[], more: any[]) => more.filter((item) => !listed.some((l) => l.name === item.name));

export const INTEGRATIONS_LIST: any[] = [
  { id: "image", name: "Create image", description: "Visualize anything", icon: FileImage, type: "action" },
  { id: "web", name: "Web search", description: "Find real-time news and info", icon: Globe2, type: "action" },
  // { id: "mcp-cursor", name: "Cursor", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/cursor.svg", invertInLightMode: true },
  // { id: "mcp-chatgpt", name: "ChatGPT", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/chatgpt-light_(1).svg", invertInLightMode: true },
  // { id: "mcp-claude", name: "Claude", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/claude-ai-icon.svg" },
  { id: "mcp-notion", name: "Notion", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/Notion-logo.svg" },
  { id: "gmail", name: "Gmail", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/Gmail_icon_(2026).svg" },
  { id: "gcal", name: "Google Calendar", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/Google_Calendar_icon_(2026).svg" },
  { id: "gdrive", name: "Google Drive", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/Google_Drive_icon_(2026).svg" },
  { id: "gclass", name: "Google Classroom", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/Google_Classroom_Logo.svg" },
  { id: "gmeet", name: "Google Meet", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/Google_Meet_icon_(2026).svg" },
  { id: "gforms", name: "Google Forms", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/Google_Forms_icon_(2026).svg" },
  { id: "outlook", name: "Microsoft Outlook", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/Microsoft_Outlook_Icon_(2025%C3%A2%C2%80%C2%93present).svg" },
  { id: "teams", name: "Microsoft Teams", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/microsoft-teams-svgrepo-com.svg" },
  { id: "zoom", name: "Zoom", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/zoom-communications-icon_(1).svg" },
  // WhatsApp Business hidden too (owner, 2026-11-28)
  // { id: "whatsapp", name: "WhatsApp Business", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/whatsapp-svgrepo-com_(1).svg" },
  { id: "vercel", name: "Vercel", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/vercel-icon-svgrepo-com.svg", invertInDarkMode: true },
  { id: "slack", name: "Slack", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/slack-new-logo-logo-svgrepo-com.svg" },
  { id: "github", name: "GitHub", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/github-icon.svg", invertInDarkMode: true },
  // Canva and Spotify are hidden everywhere (owner, 2026-11-28; server/src/utils/hidden-plugins.js): their code stays
  // { id: "canva", name: "Canva", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/canva.svg" },
  // { id: "spotify", name: "Spotify", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/spotify.svg" },
  { id: "youtube", name: "YouTube", imgUrl: "https://cdn.classgrid.in/youtube-icon.svg" },
  { id: "supabase", name: "Supabase", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/supabase-icon.svg" },
  { id: "sanity", name: "Sanity CMS", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/sanity-icon-logo-png_seeklogo-653456.png", invertInDarkMode: true },
  // Facebook Pages and Instagram Business hidden too (owner, 2026-11-28)
  // { id: "facebook", name: "Facebook Pages", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/2023_Facebook_icon.svg" },
  // { id: "instagram", name: "Instagram Business", imgUrl: "https://cdn.classgrid.in/classgrid_intgration/Instagram_logo_2016.svg" },
];

// "@Web search", "@Deep research" and "@<plugin>" in the chat box and in the user's own messages show as the app's
// logo and name (mentionTokens.tsx); the user's custom connectors are added by the panel once they are loaded
registerMentionItems("builtin", [
  ...SEARCH_MENTION_ITEMS,
  ...INTEGRATIONS_LIST.filter((i) => i.imgUrl).map((i) => ({ name: i.name, logo: i.imgUrl, invertInDarkMode: i.invertInDarkMode, invertInLightMode: i.invertInLightMode })),
]);



// Desktop app: a Windows notification when the user isn't looking at the app
function notifyDesktop(body: string, kind: "aiFinished" | "needsYou" | "gridMessages" = "aiFinished") {
  showDesktopNotification(kind, body);
}
const GeneratedImageCard = React.memo(function GeneratedImageCard({ marker, messageId, partIndex }: { marker: string, messageId: string, partIndex: number }) {
  const isQueued = marker.includes("[IMAGE_GENERATION_QUEUED");
  const isError = marker.includes("[IMAGE_GENERATION_ERROR");
  const isComplete = marker.includes("[IMAGE_GENERATION_COMPLETE");

  let prompt = "Image generation";
  let url = "";

  if (isQueued || isError) {
    prompt = marker.match(/\[IMAGE_GENERATION(?:_QUEUED|_ERROR):\s*(.*?)\]/)?.[1] || prompt;
  } else if (isComplete) {
    let match = marker.match(/\[IMAGE_GENERATION_COMPLETE:\s*([\s\S]*?)\s*\|\s*(https?:\/\/.*?)\]/);
    if (!match) {
      const oldMatch = marker.match(/\[IMAGE_GENERATION_COMPLETE:\s*([\s\S]*?)\s*:\s*(https?:\/\/.*?)\]/);
      if (oldMatch) match = oldMatch;
    }
    if (match) {
      prompt = match[1];
      url = match[2];
    }
  }

  const [isImgLoaded, setIsImgLoaded] = React.useState(false);
  const [imgRatio, setImgRatio] = React.useState(1);

  const imgBoxWidth = imgRatio >= 1 ? Math.min(520, Math.round(320 * imgRatio)) : Math.min(320, Math.round(480 * imgRatio));

  return (
    <div className="mb-2 mt-1 w-full" style={{ maxWidth: imgBoxWidth }}>
      <ImageGeneration
        status={isError ? "error" : (isComplete && isImgLoaded) ? "complete" : "generating"}
        size="fluid"
        showStatus={false}
        resolution=""
        aspectRatio={imgRatio}
      >
        {isComplete && url && (
          <>
            {!isImgLoaded && (
              <img
                src={url}
                alt=""
                // (never loading="lazy" here: a hidden lazy picture is never loaded, so the card stayed on
                // "generating" for ever)
                style={{ display: 'none' }}
                onLoad={(e) => {
                  const el = e.currentTarget;
                  if (el.naturalWidth > 0 && el.naturalHeight > 0) setImgRatio(el.naturalWidth / el.naturalHeight);
                  setIsImgLoaded(true);
                }}
                onError={() => {
                  setIsImgLoaded(true);
                }}
              />
            )}
            {isImgLoaded && (
              <DocsImageViewer
                images={[{ id: `gen-${messageId}-${partIndex}`, src: url, alt: prompt }]}
                renderThumbnails={(images, openImage) => (
                  <img
                    src={images[0].src}
                    alt={images[0].alt}
                    loading="lazy"
                    className="w-full h-full object-cover rounded-xl cursor-zoom-in hover:opacity-95 transition-opacity"
                    onClick={(e) => openImage(images[0], e)}
                  />
                )}
              />
            )}
          </>
        )}
      </ImageGeneration>
    </div>
  );
});

export function AskAiPanel({ open, onOpenChange, pageContext, variant = "in-flow", initialMessages, autoFocus = true, readOnly = false, hideClearChat = false, overlayWidth, onOverlayWidthChange, onOverlayResizingChange, inputHeader, studioMenu = false }: AskAiPanelProps) {
  const { data: user } = useCurrentUser();
  const session = user ? { user } : null;
  // Desktop app: this account's memory is kept on the computer, and the other accounts' memory there is loaded
  useEffect(() => { if (user?._id && keepsChatCopies()) void syncComputerMemory(user); }, [user?._id]); // eslint-disable-line react-hooks/exhaustive-deps
  // No SidebarContext subscription here: this whole panel would re-render (every message) on each sidebar toggle.
  const prefersReducedMotion = useReducedMotion();

  // Ref to hold latest askQuestion to avoid stale closures in retries
  const askQuestionRef = useRef<any>(null);

  const typingRunRef = useRef(0);
  // Changes on New Chat / opening another chat. A reply still streaming for the previous chat then stops touching
  // the screen (it keeps being received in the background, so the server finishes and saves it to that chat).
  const chatGenRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Word-by-word typing buffer (like sandbox simulation)
  const tokenBufferRef = useRef("");
  const thoughtBufferRef = useRef("");
  const wordTypingActiveRef = useRef(false);

  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages ?? []);
  // Desktop app: pictures sent inline come back from the server as placeholders and are shown from this computer
  // (lib/desktopImages.ts); the chat is drawn again when one is found
  const [localImagesFound, setLocalImagesFound] = useState(0);
  useEffect(() => {
    const urls = messages.flatMap(m => (m.attachments || []).map(a => a.url));
    loadLocalImages(urls).then(found => { if (found) setLocalImagesFound(n => n + 1); }).catch(() => { /* shown as a chip */ });
  }, [messages]);
  const readingOn = useReadingOn(); // read aloud's player is above the chat box: the list leaves room for it
  // (picked: only the words selected in the answer are quoted, as `content`)
  const [replyToMessage, setReplyToMessage] = useState<(ChatMessage & { picked?: boolean }) | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState<string>("");
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [messageQueue, setMessageQueue] = useState<QueuedMessage[]>([]);
  const [isQueueVisible, setIsQueueVisible] = useState(true);
  const [priorityMessage, setPriorityMessage] = useState<QueuedMessage | null>(null);
  // Messages sent while the AI works ("Send immediately", lib/followUps.ts): shown in the chat at once, posted to the
  // running answer, and taken off this list when the AI has read them (the stream's user_note_read; they are then
  // drawn inside the answer, where they were read). What is still here when the answer ends goes out as one message.
  const [followMode] = useFollowUpMode();
  const [sentNotes, setSentNotes] = useState<SentNote[]>([]);
  const sentNotesRef = useRef<SentNote[]>([]);
  sentNotesRef.current = sentNotes;
  const [input, setInput] = useState("");
  // A key typed in the chat box changes only the box: the chat above is kept as it was drawn, not drawn again
  // for every key (in a long chat that made typing slow)
  const typingRenderRef = useRef(false);
  const typingOnlyRender = typingRenderRef.current;
  typingRenderRef.current = false;
  const chatListRef = useRef<{ deps: unknown[]; node: React.ReactNode } | null>(null);
  // Each chat's reply that is still streaming. After leaving a chat its reply keeps running on the server; a new
  // message in that chat stops it first, so two replies never run at once in one chat
  const runningRepliesRef = useRef(new Map<string, { controller: AbortController; gen: number }>());
  // Each message sent gets a number: an older reply still streaming when a newer message is sent (a question card's
  // answer, a message typed while it worked) stops touching the screen, so it never writes into the newer answer
  const replySeqRef = useRef(0);
  // Set when Classgrid AI (or the user) ended this chat: the composer is replaced by a "Chat ended" card.
  const [chatEnded, setChatEnded] = useState<{ reason: string | null; canReopen: boolean } | null>(null);
  const [endedFeedbackOpen, setEndedFeedbackOpen] = useState(false);
  // The chat whose ended/not-ended state is known. Until it is, the composer stays hidden so an ended chat never flashes it.
  const [endedCheckedFor, setEndedCheckedFor] = useState<string | null>(null);
  const [endedFeedbackSubmitting, setEndedFeedbackSubmitting] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [sandboxFiles, setSandboxFiles] = useState<Record<string, string>>({});
  const [completedPlanSteps, setCompletedPlanSteps] = useState<string[]>([]);
  const [planStepStatus, setPlanStepStatus] = useState<Record<string, "running" | "done" | "failed">>({});
  const [selectedModel, setSelectedModel] = useSelectedModel();

  // --- Voice Dictation State ---
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);


  // --- Auto-Execution Queue State (Removed: Now handled by Backend Control Plane) ---
  // Build TOC items from user questions
  const tocItems = useMemo(() => {
    return messages
      .filter((m) => m.role === "user" && m.content && !isHiddenMessage(m)) // no dots for messages only for the AI
      .map((m) => {
        let label = m.tocSummary || m.content.trim();
        if (!m.tocSummary) {
          const words = label.split(/\s+/);
          if (words.length > 4) {
            label = words.slice(0, 4).join(" ") + "...";
          } else if (label.length > 25) {
            label = label.substring(0, 25) + "...";
          }
        }
        return { id: `msg-${m.id}`, label, text: m.content.trim().slice(0, 200), time: m.createdAt };
      });
  }, [messages]);
  const [activeSection, setActiveSection] = useState("");
  const [isLoadingChat, setIsLoadingChat] = useState(false);
  // Desktop app, no internet: the open chat is the copy saved on this computer
  const [offlineCopyOf, setOfflineCopyOf] = useState<string | null>(null);
  // Desktop app: a chat another account on this computer had, open from its saved copy (the first message sent
  // makes it a chat of this account)
  const [otherCopy, setOtherCopy] = useState<(OtherChatRef & { messages: any[] }) | null>(null);
  const [isPinned, setIsPinned] = useState(false);
  const [showFilesPanel, setShowFilesPanel] = useState(false);
  const [showGridPanel, setShowGridPanel] = useState(false);
  const [isAiHubOpen, setIsAiHubOpen] = useState(false);
  const [aiHubInitialTab, setAiHubInitialTab] = useState<string>("plugins");
  const queryClient = useQueryClient(); // (the Plan page is read again after a payment)
  const aiHubQuiet = useRef(false);

  useEffect(() => {
    const handleOpenAiHub = (e: Event) => {
      const customEvent = e as CustomEvent;
      // Usage and billing are Settings pages now (one place only)
      if (customEvent.detail?.tab === "usage") { goToSettings("usage"); return; }
      if (customEvent.detail?.tab === "credits" || customEvent.detail?.tab === "upgrade") { goToSettings("billing"); return; }
      if (customEvent.detail?.tab) {
        setAiHubInitialTab(customEvent.detail.tab);
      }
      // quiet: opened for a step that goes on by itself (Mastero's Connect GitHub), so a new connection doesn't wake the AI
      aiHubQuiet.current = !!customEvent.detail?.quiet;
      setIsAiHubOpen(true);
    };
    window.addEventListener('open-ai-hub', handleOpenAiHub);

    // Handle post-payment redirect
    const searchParams = new URLSearchParams(window.location.search);
    let buyWish: { plan?: string; term?: string; back?: string; student?: boolean } | null = null;
    try {
      const raw = sessionStorage.getItem("classgrid:buy-plan");
      if (raw) { buyWish = JSON.parse(raw); sessionStorage.removeItem("classgrid:buy-plan"); }
    } catch { /* storage blocked */ }
    if (buyWish?.plan) {
      // From a plan's button on classgrid.in/pricing (main.tsx kept it through sign-in): the payment of that plan
      // starts right away, as if its button here was pressed
      if (searchParams.has("buy")) {
        searchParams.delete("buy"); searchParams.delete("term"); searchParams.delete("back"); searchParams.delete("student");
        const rest = searchParams.toString();
        window.history.replaceState({}, '', window.location.pathname + (rest ? `?${rest}` : ""));
      }
      const wishKey = String(buyWish.plan);
      const wishTerm: "month" | "year" = buyWish.term === "year" ? "year" : "month";
      (async () => {
        try {
          const { startPlanPayment, openCheckout } = await import("./credits/planPayment");
          toast.message("Taking you to the payment page");
          await openCheckout(await startPlanPayment(wishKey, wishTerm, buyWish.back === "pricing" ? "pricing" : undefined, !!buyWish.student));
        } catch (e: any) {
          if (e?.response?.data?.code === "student_not_verified") {
            // Not an approved student yet: the student application opens on Settings > Billing
            goToSettings("billing", "&student=verify");
            return;
          }
          toast.error(e?.response?.data?.error || e?.message || "Could not start the payment. Please try again.");
        }
      })();
    } else if (searchParams.get("ai_payment")) {
      // Back from billing.classgrid.in at the chat's address: Settings > Billing shows the result (and "Subscribed"
      // for a plan)
      const paidPlan = String(searchParams.get("plan") || "");
      goToSettings("billing", `&ai_payment=${searchParams.get("ai_payment") === "success" ? "success" : "failed"}${paidPlan ? `&plan=${encodeURIComponent(paidPlan)}` : ""}`);
      return;
    }

    // Desktop app: a top-up paid in the browser brings the app back with the result
    const onDesktopPayment = (e: Event) => {
      const detail = (e as CustomEvent).detail as string | { status?: string; plan?: string } | undefined;
      const status = typeof detail === "string" ? detail : detail?.status || "success";
      const paidPlan = typeof detail === "object" && detail?.plan ? String(detail.plan) : "";
      const ok = status !== "failed";
      queryClient.invalidateQueries({ queryKey: ["ai-plan-overview"] });
      queryClient.invalidateQueries({ queryKey: ["my-ai-plan"] });
      // Settings > Billing shows the result
      goToSettings("billing", `&ai_payment=${ok ? "success" : "failed"}${paidPlan ? `&plan=${encodeURIComponent(paidPlan)}` : ""}`);
    };
    window.addEventListener('classgrid:payment', onDesktopPayment);

    return () => { window.removeEventListener('open-ai-hub', handleOpenAiHub); window.removeEventListener('classgrid:payment', onDesktopPayment); };
  }, []);

  // Classgrid Code: the AI Hub's pages (Plugins, Skills, AI Credits...) are in its Settings tab, not a window over the
  // editor, so every way of opening the AI Hub opens that tab on the same page
  useEffect(() => {
    if (import.meta.env.VITE_EDITOR !== "1" || !isAiHubOpen) return;
    setIsAiHubOpen(false);
    (window as unknown as { classgridDesktop?: { openSettings?: (section?: string) => Promise<unknown> } }).classgridDesktop?.openSettings?.(aiHubInitialTab);
    setAiHubInitialTab("plugins");
  }, [isAiHubOpen, aiHubInitialTab]);

  // @ mention state
  const [atMenuOpen, setAtMenuOpen] = useState(false);
  // The user's custom connectors (turned on): listed in the "@" menu after the built-in plugins, and their "@Name"
  // shows as their logo and name like the built-in ones
  const [customConnectors, setCustomConnectors] = useState<CustomMcpServer[]>([]);
  useEffect(() => {
    if (!user?._id) return;
    let alive = true;
    mcpApi.list().then((list) => {
      if (!alive) return;
      const on = list.filter((s) => s.enabled);
      setCustomConnectors(on);
      registerMentionItems("custom", on.filter((s) => s.iconUrl).map((s) => ({ name: s.name, logo: s.iconUrl, invertInDarkMode: s.invertInDarkMode })));
    }).catch(() => {});
    return () => { alive = false; };
  }, [user?._id]);
  const atMenuIntegrations = useMemo(
    () => [...INTEGRATIONS_LIST, ...customConnectors.map((s) => ({ id: `server:${s.id}`, name: s.name, description: s.description, imgUrl: s.iconUrl || undefined, invertInDarkMode: s.invertInDarkMode }))],
    [customConnectors]
  );
  const mentionItems = useMentionItems();
  const [atMenuQuery, setAtMenuQuery] = useState("");
  const [atMenuSelectedIndex, setAtMenuSelectedIndex] = useState(0);
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const [slashMenuQuery, setSlashMenuQuery] = useState("");
  const [slashMenuIndex, setSlashMenuIndex] = useState(0);

  const handleApprovalAction = useCallback((text: string) => {
    askQuestionRef.current?.(text);
  }, []);

  // Auto-open workspace panel when a plan is detected
  const hasPlan = useMemo(() => {
    return messages.some((m) => m.role === 'assistant' && (m.content.includes('"variant": "plan"') || m.content.includes('"variant":"plan"') || m.content.includes("'variant': 'plan'") || m.content.includes('variant="plan"')));
  }, [messages]);

  // Extract plan steps string first to prevent new array recreation on every token
  const planStepsString = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role === 'assistant' && m.content.includes('```approval')) {
        const match = m.content.match(/```approval\n([\s\S]*?)```/);
        if (match && match[1]) {
          try {
            const parsed = typeof JSON5 !== 'undefined' ? JSON5.parse(match[1]) : JSON.parse(match[1]);
            if (parsed.variant === "plan" && Array.isArray(parsed.plan)) {
              return JSON.stringify(parsed.plan);
            }
          } catch (e) { }
        }
      }
    }
    return null;
  }, [messages]);

  // Only parse and return a new array when the underlying JSON string actually changes
  const planSteps = useMemo(() => {
    return planStepsString ? JSON.parse(planStepsString) : null;
  }, [planStepsString]);

  // For each message: the plan file (plan/*.md) the AI last wrote in this chat up to it, for the plan card's View Plan
  const planFiles = useMemo(() => {
    let last: string | null = null;
    return messages.map((m) => {
      const written = m.role === "assistant" ? planFileOf(m.steps as any) : null;
      if (written) last = written;
      return last;
    });
  }, [messages]);

  // Classgrid Code: a plan card that just appeared opens its plan in the plan tab beside the chat by itself (once per
  // card; View Plan opens it again). Elsewhere nothing opens by itself.
  const autoOpenedPlans = useRef(new Set<string>());
  const lastMessage = messages[messages.length - 1];
  const autoPlan = useMemo(() => {
    if (!lastMessage || lastMessage.role !== "assistant" || lastMessage.typing || !lastMessage.content.includes("```approval")) return null;
    const card = planCardOf(lastMessage.content);
    const file = card ? card.planFile || planFiles[messages.length - 1] : null;
    return card && file ? { key: `${lastMessage.id}:${file}`, file, planTitle: card.planTitle } : null;
  }, [lastMessage, planFiles, messages.length]);
  useEffect(() => {
    if (!autoPlan || autoOpenedPlans.current.has(autoPlan.key)) return;
    autoOpenedPlans.current.add(autoPlan.key);
    openPlanFile(autoPlan.file, autoPlan.planTitle, true);
  }, [autoPlan]);

  // Reset live step progress when a new plan appears or the chat changes (chat change swaps the plan too)
  useEffect(() => {
    setCompletedPlanSteps([]);
    setPlanStepStatus({});
  }, [planStepsString]);

  // Extract plan text as a string first
  const planText = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role === 'assistant' && (m.content.includes('"variant": "plan"') || m.content.includes('"variant":"plan"') || m.content.includes("'variant': 'plan'") || m.content.includes('variant="plan"'))) {
        const approvalIndex = m.content.indexOf('```approval');
        return approvalIndex > 0 ? m.content.substring(0, approvalIndex).trim() : '';
      }
    }
    return '';
  }, [messages]);

  // Only re-render the heavy ReactMarkdown tree when the planText string actually changes
  const planNode = useMemo(() => {
    if (!planText) return null;
    return (
      <div className="prose prose-sm dark:prose-invert max-w-none">
        <ReactMarkdown
          remarkPlugins={memoizedRemarkPlugins}
          rehypePlugins={memoizedRehypePlugins}
          components={MarkdownComponents}
        >
          {escapeMoneyDollars(planText)}
        </ReactMarkdown>
      </div>
    );
  }, [planText]);

  // Derive preview sources from the sandbox file stream (single source of truth)
  const latestHtml = sandboxFiles["index.html"] || "";
  const latestCss = sandboxFiles["style.css"] || "";
  const latestJs = sandboxFiles["script.js"] || "";
  // Controls showing the Code/Preview tabs; whether the AI is still streaming is `submitting`
  const hasSandboxFiles = Object.keys(sandboxFiles).length > 0;

  // Live site link (Vercel / ClassGrid Sites) from the latest assistant message, for build-step projects
  const liveSiteUrl = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m?.role !== 'assistant') continue;
      const match = (m.content || "").match(/https?:\/\/[a-z0-9.-]+\.(?:vercel\.app|sites\.classgrid\.in)(?:\/[^\s)"'<>\]`]*)?/i);
      return match ? match[0] : null;
    }
    return null;
  }, [messages]);

  // Watch for the latest assistant message to finish typing
  const isAssistantTyping = useMemo(() => {
    const lastMsg = messages[messages.length - 1];
    return lastMsg?.role === 'assistant' && lastMsg?.typing;
  }, [messages]);

  const prevIsTypingRef = useRef(isAssistantTyping);

  useEffect(() => {
    prevIsTypingRef.current = isAssistantTyping;
  }, [isAssistantTyping]);

  useEffect(() => {
    // Studio shows plans in its own pane (Files tab), never the Agent Mode side panel
    if (hasPlan && pageContext?.path !== "/c/studio") {
      setShowFilesPanel(true);
    }
  }, [hasPlan]);

  // The plan card's "View Plan" button opens the side panel (outside Project Mode)
  useEffect(() => {
    const open = () => { if (window.location.pathname.split("/").includes("studio") && !window.location.pathname.split("/").includes("project")) return; setShowFilesPanel(true); };
    window.addEventListener("classgrid:open-plan-panel", open);
    return () => window.removeEventListener("classgrid:open-plan-panel", open);
  }, []);

  // ─── Voice Dictation Methods ───
  const getSupportedAudioMimeType = () => {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return undefined;
    return ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((mimeType) => MediaRecorder.isTypeSupported(mimeType));
  };

  const startRecording = async () => {
    if (await startEditorRecording()) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicStream(stream);
      const mimeType = getSupportedAudioMimeType();
      const mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        setMicStream(null);
        const recordedMimeType = mediaRecorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: recordedMimeType });
        mediaRecorderRef.current = null;
        stream.getTracks().forEach(track => track.stop());

        if (blob.size < 500) { // If the blob is extremely small, it's an empty recording
          setRecordingTime(0);
          return;
        }
        await transcribeRecording(blob, recordedMimeType);
      };

      mediaRecorder.start(1000);
      setIsRecording(true);
      setRecordingTime(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (err) {
      console.error("Error accessing mic", err);
      toast.error("Microphone access denied");
    }
  };

  // The recording turned into text in the chat box (the browser's recording, or Classgrid Code's)
  const transcribeRecording = async (blob: Blob, recordedMimeType: string) => {
        setIsTranscribing(true);
        try {
          const formData = new FormData();
          const ext = recordedMimeType.includes('wav') ? 'wav' : recordedMimeType.includes('mp4') ? 'mp4' : recordedMimeType.includes('ogg') ? 'ogg' : 'webm';
          formData.append('audio', new window.File([blob], `dictation.${ext}`, { type: recordedMimeType }));

          const endpoint = typeof import.meta !== "undefined" && import.meta.env
            ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in") + "/api/voice/transcribe"
            : "/api/voice/transcribe";

          const token = localStorage.getItem("token");
          const res = await fetchWithRescue(endpoint, {
            method: "POST",
            body: formData,
            credentials: "include",
            headers: token ? { "Authorization": `Bearer ${token}` } : {}
          });

          if (!res.ok) {
            const errorText = await res.text().catch(() => "");
            console.error("Transcription API error:", res.status, errorText);
            throw new Error(`API error: ${res.status}`);
          }

          const data = await res.json();
          if (data.success && data.text) {
            setInput(prev => prev ? prev + " " + data.text : data.text);
            setTimeout(() => {
              if (inputRef.current) {
                inputRef.current.style.height = 'auto';
                inputRef.current.style.height = `${Math.min(inputRef.current.scrollHeight, 180)}px`;
              }
            }, 100);
          } else {
            toast.error("Failed to transcribe audio");
          }
        } catch (err) {
          console.error("Transcription fetch error:", err);
          toast.error("Error transcribing audio");
        } finally {
          setIsTranscribing(false);
          setRecordingTime(0);
        }
  };

  // Classgrid Code: the editor gives its panel no microphone (the button did nothing there), so the editor records
  // it with Windows' own recorder and hands back the WAV
  const editorMic = () => {
    const d = (window as unknown as { classgridDesktop?: { inEditor?: boolean; micStart?: () => Promise<boolean>; micStop?: () => Promise<{ type: string; data: string } | null> } }).classgridDesktop;
    return import.meta.env.VITE_EDITOR === "1" && d?.inEditor && d.micStart && d.micStop ? d : null;
  };
  const editorRecordingRef = useRef(false);
  // Classgrid Code: the sound level the editor reports while it records (the moving bars)
  const [editorLevel, setEditorLevel] = useState<{ v: number; n: number } | null>(null);
  useEffect(() => {
    if (!isRecording || !editorRecordingRef.current) { setEditorLevel(null); return; }
    const d = (window as unknown as { classgridDesktop?: { onMicLevel?: (fn: (v: number) => void) => () => void } }).classgridDesktop;
    return d?.onMicLevel?.((v) => setEditorLevel((old) => ({ v: Number(v) || 0, n: (old?.n || 0) + 1 })));
  }, [isRecording]);
  const startEditorRecording = async () => {
    const mic = editorMic();
    if (!mic) return false;
    try { await mic.micStart!(); } catch (err) { console.error("Error starting the microphone", err); return true; }
    editorRecordingRef.current = true;
    setIsRecording(true);
    setRecordingTime(0);
    recordingTimerRef.current = setInterval(() => setRecordingTime(prev => prev + 1), 1000);
    return true;
  };
  const stopEditorRecording = async () => {
    editorRecordingRef.current = false;
    setIsRecording(false);
    if (recordingTimerRef.current) { clearInterval(recordingTimerRef.current); recordingTimerRef.current = null; }
    const got = await editorMic()?.micStop!().catch(() => null);
    if (!got?.data) { setRecordingTime(0); return; }
    const raw = atob(got.data);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    if (bytes.length < 16000) { setRecordingTime(0); return; } // (under half a second: nothing said)
    await transcribeRecording(new Blob([bytes], { type: got.type || "audio/wav" }), got.type || "audio/wav");
  };

  const stopRecording = () => {
    if (editorRecordingRef.current) { void stopEditorRecording(); return; }
    if (mediaRecorderRef.current && isRecording) {
      if (mediaRecorderRef.current.state === "recording") {
        try { mediaRecorderRef.current.requestData(); } catch (e) { }
      }
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
    }
  };

  // ─── Header Action Handlers ───
  const handleDirectShare = async () => {
    if (!sessionId) return;
    const loadingToast = toast.loading("Generating share link...");
    try {
      const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
        ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in")
        : "";
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${sessionId}/public-share`, {
        method: "POST",
        credentials: "include"
      });
      if (res.ok) {
        const data = await res.json();
        if (data.shareUrl) {
          await navigator.clipboard.writeText(data.shareUrl);
          toast.success("Link copied to clipboard!");
        }
      } else {
        toast.error("Failed to generate link");
      }
    } catch (e) {
      toast.error("Error creating share link");
    } finally {
      toast.dismiss(loadingToast);
    }
  };

  const handlePinToggle = async () => {
    if (!sessionId) return;
    try {
      const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
        ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in")
        : "";
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${sessionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned: !isPinned }),
        credentials: "include"
      });
      if (res.ok) {
        setIsPinned(!isPinned);
        toast.success(!isPinned ? "Chat pinned" : "Chat unpinned");
        window.dispatchEvent(new Event("agent:refresh-sessions"));
      } else {
        toast.error("Failed to update pin status");
      }
    } catch (err) {
      toast.error("An error occurred");
    }
  };

  const [showDeleteConfirm, setShowDeleteConfirm] = React.useState(false);
  const [isDeletingChat, setIsDeletingChat] = React.useState(false);

  const handleDeleteChat = async () => {
    if (!sessionId) return;
    setIsDeletingChat(true);
    try {
      const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
        ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in")
        : "";
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${sessionId}`, {
        method: "DELETE",
        credentials: "include"
      });
      if (res.ok) {
        removeChatCopy(sessionId); // desktop app: the copy on this computer goes too
        toast.success("Chat deleted");
        setShowDeleteConfirm(false);
        window.dispatchEvent(new Event("agent:refresh-sessions"));

        // Clear local state instantly
        setMessages([]);
        if (typeof setLocalSessionId === "function") setLocalSessionId(null);


        // Go back to the base agent path to clear the chat view
        const currentPath = window.location.pathname;
        const pathParts = currentPath.split('/');
        // (Studio's Project page, /c/studio/project, stays where it is, as Project Mode did)
        const agentIndex = pathParts.includes('project') ? -1 : pathParts.indexOf('agent') !== -1 ? pathParts.indexOf('agent') : pathParts.indexOf('studio');
        if (agentIndex !== -1) {
          const baseAgentPath = pathParts.slice(0, agentIndex + 1).join('/');
          if (currentPath !== baseAgentPath) {
            window.history.pushState(null, "", baseAgentPath);
            window.dispatchEvent(new PopStateEvent('popstate'));
          }
        }
      } else {
        toast.error("Failed to delete chat");
      }
    } catch (err) {
      toast.error("An error occurred");
    } finally {
      setIsDeletingChat(false);
    }
  };
  // ──────────────────────────────

  const chatFiles = useMemo(() => {
    const files: { url: string; name: string; mimeType: string }[] = [];
    messages.forEach(m => {
      if (m.attachments) {
        // Desktop app pictures sent inline: listed only when the picture is on this computer
        showLocalImages(m.attachments).forEach(a => {
          if (a.mimeType !== LOCAL_IMAGE_MISSING) files.push(a);
        });
      }
    });
    return files;
  }, [messages, localImagesFound]);

  useEffect(() => {
    if (tocItems.length === 0) return;

    // Initially select the last item if none is selected
    if (!activeSection) {
      setActiveSection(tocItems[tocItems.length - 1].id);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        // Find the top-most visible intersecting element
        const intersecting = entries.filter(e => e.isIntersecting);
        if (intersecting.length > 0) {
          // Sort by top offset to get the highest one in the viewport
          intersecting.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          setActiveSection(intersecting[0].target.id);
        }
      },
      { rootMargin: "-10% 0px -70% 0px" } // Triggers when element is in top 30% of screen
    );

    // Give the DOM a moment to render new messages before observing
    const timeoutId = setTimeout(() => {
      tocItems.forEach((item) => {
        const el = document.getElementById(item.id);
        if (el) observer.observe(el);
      });
    }, 100);

    return () => {
      clearTimeout(timeoutId);
      observer.disconnect();
    };
  }, [tocItems]);

  const [thinkingLabel, setThinkingLabel] = useState("Thinking");
  const params = useParams<{ sessionId?: string; "*"?: string }>();
  const routeSessionId = params.sessionId;
  const detailId = params["*"] || undefined;
  // Calls: the open call's name for the top bar's breadcrumb ("Calls / <name>"), sent by CallDetailPage
  const [callTitle, setCallTitle] = useState("");
  useEffect(() => {
    const on = (e: Event) => setCallTitle(String((e as CustomEvent).detail || ""));
    window.addEventListener("toolpage:title", on);
    return () => window.removeEventListener("toolpage:title", on);
  }, []);
  // Library: the open album's name for the top bar's breadcrumb ("Albums / <name>"), sent by AlbumsPage ('' = none open)
  const [albumCrumb, setAlbumCrumb] = useState("");
  useEffect(() => {
    const on = (e: Event) => setAlbumCrumb(String((e as CustomEvent).detail || ""));
    window.addEventListener("library:album-crumb", on);
    return () => window.removeEventListener("library:album-crumb", on);
  }, []);
  const [localSessionId, setLocalSessionId] = useState<string | null>(null);
  // Counts the chats opened in this panel: voice mode ends when it changes (useVoiceMode's `chat`).
  const [chatSwitchCount, setChatSwitchCount] = useState(0);
  const [expandedDoc, setExpandedDoc] = useState<string | null>(null);
  const [viewingPastedText, setViewingPastedText] = useState<{ title: string, content: string } | null>(null);
  const [isExpandedBox, setIsExpandedBox] = useState(false);

  // Use route parameter if present (dashboard mode), otherwise fallback to local state (website floating mode)
  const sessionId = routeSessionId || localSessionId;

  // Every tool the agent (or one of its helpers) starts and finishes, for Studio Mode's live Files and Terminal tabs
  const agentToolArgsRef = useRef<Record<string, any[]>>({});
  const helperToolRef = useRef<Record<string, { tool: string; args: any }>>({});
  const announceAgentTool = (phase: "start" | "end", tool: string | undefined, args?: any, result?: any) => {
    if (!tool) return;
    const started = (agentToolArgsRef.current[tool] ||= []);
    if (phase === "start") started.push(args);
    else args = started.shift();
    window.dispatchEvent(new CustomEvent("agent:tool", { detail: { phase, tool, args, result } }));
  };
  const setSessionId = setLocalSessionId; // Keep existing setSessionId calls pointing to local state for backward compatibility

  // Voice mode ends when another chat is opened (useVoiceMode's `chat`). A new chat getting its first id from its own
  // first message is the same chat, not another one: before 2026-12-25 work handed over by voice on a new chat ended
  // the talk and wiped its spoken lines the moment the chat got its id.
  const ownNewChatRef = useRef<string | null>(null);
  useEffect(() => {
    if (sessionId && sessionId === ownNewChatRef.current) return;
    setChatSwitchCount((n) => n + 1);
  }, [sessionId]);

  // Project mode: a chat started here gets its id in the address, so the code editor next to it opens this chat's
  // sandbox folder. The chat is already on screen, so the route change must not reload it.
  const urlSyncedSessionRef = useRef<string | null>(null);
  useEffect(() => {
    if (variant !== "overlay" || !localSessionId || routeSessionId) return;
    const parts = window.location.pathname.split("/");
    if (parts[parts.length - 1] !== "project") return;
    urlSyncedSessionRef.current = localSessionId;
    window.history.pushState(null, "", `${window.location.pathname}/${localSessionId}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, [localSessionId, routeSessionId, variant]);

  // Incognito (full page only): the server saves the chat hidden from the user's lists; this browser keeps its id and
  // messages in local storage, so a refresh brings it back (unless the address is for a saved chat). Closing deletes it.
  const [isIncognito, setIsIncognito] = useState(() => {
    try {
      // (not when a message from the website is waiting: that one starts a new, normal chat; lib/pendingSend.ts)
      return variant === "full-page" && !routeSessionId && !new URLSearchParams(window.location.search).get("session") && !peekPendingSend() && !!loadIncognitoChat()?.length;
    } catch { return false; }
  });
  const enteringIncognitoRef = useRef(false);
  useEffect(() => {
    if (!isIncognito) return;
    const saved = loadIncognitoChat();
    if (saved?.length) setMessages((prev) => (prev.length ? prev : saved));
    const savedId = loadIncognitoSessionId();
    if (savedId) setSessionId(savedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Studio (desktop app and website): while Incognito is on, Studio's floating sidebar button and its "project / chat"
  // bar, which sit above the Incognito frame, are hidden (global.css), as Agent mode's sidebar button was
  useEffect(() => {
    if (!NO_AGENT_MODE || pageContext?.path !== "/c/studio") return;
    document.body.classList.toggle("cg-incognito-on", isIncognito);
    return () => document.body.classList.remove("cg-incognito-on");
  }, [isIncognito, pageContext?.path]);
  useEffect(() => {
    if (!isIncognito) return;
    const t = setTimeout(() => saveIncognitoChat(messages, sessionId), 400);
    return () => clearTimeout(t);
  }, [isIncognito, messages, sessionId]);
  // "New Chat" or opening a saved chat from the sidebar leaves incognito (like claude.ai)
  useEffect(() => {
    const leave = () => {
      if (enteringIncognitoRef.current) { enteringIncognitoRef.current = false; return; }
      setIsIncognito((on) => { if (on) clearIncognitoChat(); return false; });
    };
    window.addEventListener("agent:new-chat", leave);
    window.addEventListener("agent:load-chat", leave);
    return () => { window.removeEventListener("agent:new-chat", leave); window.removeEventListener("agent:load-chat", leave); };
  }, []);
  const enterIncognitoNow = () => {
    clearIncognitoChat();
    enteringIncognitoRef.current = true;
    setIsIncognito(true);
    window.dispatchEvent(new Event("agent:new-chat"));
  };
  const leaveIncognitoNow = () => {
    clearIncognitoChat();
    setIsIncognito(false);
    window.dispatchEvent(new Event("agent:new-chat"));
  };
  // Opening / closing play the cover animation from the pressed button; the chat switches while the screen is covered
  const [incognitoRun, setIncognitoRun] = useState<IncognitoRun | null>(null);
  const incognitoPoint = (e?: React.MouseEvent<HTMLElement>) => {
    const r = e?.currentTarget?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth - 40, y: 40 };
  };
  const startIncognito = (e?: React.MouseEvent<HTMLElement>) => {
    if (incognitoRun) return;
    setIncognitoRun({ kind: "enter", ...incognitoPoint(e), id: Date.now() });
  };
  const exitIncognito = (e?: React.MouseEvent<HTMLElement>) => {
    if (incognitoRun) return;
    setIncognitoRun({ kind: "exit", ...incognitoPoint(e), id: Date.now() });
  };
  const [copiedAll, setCopiedAll] = useState(false);
  const [lastSentDocsPath, setLastSentDocsPath] = useState<string | null>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);

  const scrollToBottom = useCallback(() => {
    if (!chatScrollRef.current) return;
    userScrolledUpRef.current = false;
    upIntentAtRef.current = 0;
    setShowScrollButton(false);
    chatScrollRef.current.scrollTo({
      top: chatScrollRef.current.scrollHeight,
      behavior: "smooth"
    });
  }, []);

  useEffect(() => {
    if (autoFocus && inputRef.current) {
      inputRef.current.focus();
    }
  }, [autoFocus]);

  // â”€â”€ File attachment state â”€â”€
  const [attachedFiles, setAttachedFiles] = useState<UIFileAttachment[]>([]);
  // Pictures and files one message may carry: the plan's own number (Super Admin > Plans, files_per_message), read
  // from the plan overview; the server refuses a message with more
  const { data: planOverview } = usePlanOverview();
  const maxFiles = Number(planOverview?.files_per_message) > 0 ? Number(planOverview?.files_per_message) : PLAN_FILES_NOT_READ;
  // Project files dragged from Studio's Files tab into the chat box (sent as their names, like an @ mention)
  const [fileMentions, setFileMentions] = useState<string[]>([]);
  // Studio: comments and quotes on code from the Files tab, sent with the next message (kept per chat)
  const isStudio = pageContext?.path === "/c/studio";
  // Mastero's card (the AI's mastero_ask in the newest answer): shown on the chat box until the user answers it. Only
  // the newest answer's last card: once the user answers or cancels, a (hidden) message follows it, so the card goes.
  // After a reload the same rule finds it again (an unanswered card is still the last answer's).
  const masteroAsk = (() => {
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return null;
    const step = [...(last.steps || [])].reverse().find((s: any) => s.type === "tool" && s.tool === "mastero_ask") as any;
    return step && masteroCardOpen(step) ? step : null;
  })();
  // Studio's Uploads tab: the files sent in this chat (pictures sent from the desktop app as they are on this computer)
  useEffect(() => {
    if (!isStudio) return;
    const files = messages.flatMap((m) => (m.attachments ? showLocalImages(m.attachments) : [])
      .filter((a) => a.url && a.mimeType !== LOCAL_IMAGE_MISSING)
      .map((a) => ({ url: a.url, name: a.name, mimeType: a.mimeType, at: m.createdAt })));
    publishChatUploads(sessionId || null, files);
  }, [isStudio, messages, localImagesFound, sessionId]);
  // Studio's look, in Incognito too: Studio's Incognito (desktop app and website) is made of Studio's own colours,
  // card and greeting (owner, 2026-12-03: what comes from Agent mode takes Studio's look). Until then it looked
  // exactly like Agent mode's, with that mode's own colours
  const studioLook = isStudio;
  // Studio's Incognito: its frame over the whole window (Studio's grey, the chat a card on it, as Studio itself is)
  const studioIncognito = isStudio && NO_AGENT_MODE && isIncognito;
  // Studio: the open project. Opening a chat in Studio opens its project too (or none), and a chat sent with a project
  // open belongs to it, so this is also the open chat's project. With none, the chat is a conversation: it has Agent
  // mode's sharing (Share Grid and Share) at the top right until it is given a project (owner, 2026-12-03)
  const [studioProjectOpen, setStudioProjectOpen] = useState<string | null>(() => {
    try { return sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open"); } catch { return null; }
  });
  useEffect(() => {
    if (!isStudio) return;
    const onProject = (e: Event) => setStudioProjectOpen((e as CustomEvent<{ projectId: string | null }>).detail?.projectId ?? null);
    window.addEventListener("studio:project-changed", onProject);
    return () => window.removeEventListener("studio:project-changed", onProject);
  }, [isStudio]);
  const studioConversation = isStudio && NO_AGENT_MODE && !studioProjectOpen;
  const codeNotes = useCodeNotes();
  useEffect(() => { if (isStudio) setCodeNotesChat(sessionId); }, [isStudio, sessionId]);
  // Studio and Project Mode: the agent's permission mode (the shield) and the action it is waiting to be allowed
  const [permissionMode, setPermissionModeState] = useState<PermissionMode>(readPermissionMode);
  const setPermissionMode = (m: PermissionMode) => { setPermissionModeState(m); try { localStorage.setItem(PERMISSION_MODE_KEY, m); } catch { /* storage blocked */ } };
  const [pendingPermission, setPendingPermission] = useState<PermissionRequest | null>(null);
  const inCodeMode = typeof window !== "undefined" && window.location.pathname.split("/").some((p) => p === "studio" || p === "project");
  // The shield (Review, Default, Auto, Turbo): Studio and Project Mode, and every chat in the desktop app, where the AI works on the computer
  const showsPermissionMode = inCodeMode || (typeof window !== "undefined" && !!(window as any).classgridDesktop?.isDesktop);
  // "/" commands (Project Mode and Studio; /artifact and /docs in Agent mode too): typed at the very start of the message
  const slashItems = slashCommandsFor(isStudio, slashMenuQuery, inCodeMode);
  const updateSlashMenu = (val: string, cursor: number) => {
    let m = /^\/(\S*)$/.exec(val.slice(0, cursor));
    // (Agent mode has only a few commands: the menu opens only while one of them matches, not for any text after "/")
    if (m && !inCodeMode && !slashCommandsFor(isStudio, m[1] || "", false).length) m = null;
    setSlashMenuOpen(!!m);
    if (m) { setSlashMenuQuery(m[1] || ""); setSlashMenuIndex(0); }
  };
  // What is in the chat box right now. The box keeps its own text; the `input` state follows it a moment later
  // (see onTyped), so anything that acts on the text at once (send, a menu pick) reads it from the box
  const typedNow = (): string => {
    const v = (inputRef.current as any)?.value;
    return typeof v === "string" ? v : input;
  };
  // Empties the box itself too: right after a send the `input` state may still hold older text, so setting it to
  // "" would not always reach the box
  const clearTyped = () => {
    setInput("");
    const el = inputRef.current as any;
    if (el && typeof el.value === "string") el.value = "";
  };
  // A key typed in the chat box: the box shows the key at once on its own; the panel's state (and so the panel's
  // redraw, which is big) follows as a low-priority update that can wait behind the next keys. Only the box's own
  // size is set right away
  const onTyped = (event: { target: RichChatTarget }) => {
    warmServerConnection(); // (the connection is ready when the message is sent)
    const val = event.target.value;
    const wordCount = val.trim().split(/\s+/).filter(w => w.length > 0).length;
    if (val.length === 0) {
      event.target.style.height = '';
    } else if (!isExpandedBox || wordCount < 90) {
      event.target.style.height = 'auto';
      event.target.style.height = `${Math.min(event.target.scrollHeight, 180)}px`;
    }
    const cursorPosition = event.target.selectionStart;
    const atMatch = val.slice(0, cursorPosition).match(/(?:^|\s)@(\S*)$/);
    startTransition(() => {
      if (val !== input) typingRenderRef.current = true;
      setInput(val);
      if (isExpandedBox && wordCount < 90) setIsExpandedBox(false);
      // @ mention logic
      if (atMatch) {
        setAtMenuOpen(true);
        setAtMenuQuery(atMatch[1] || "");
        setAtMenuSelectedIndex(0);
      } else {
        setAtMenuOpen(false);
      }
      updateSlashMenu(val, cursorPosition);
    });
  };
  const pickSlashCommand = (c: SlashCommand) => {
    const text = typedNow();
    const cursor = (inputRef.current as any)?.selectionStart ?? text.length;
    const rest = text.slice(cursor).trimStart();
    setSlashMenuOpen(false);
    if (c.id === "plugin") {
      setInput(rest);
      setAiHubInitialTab("plugins");
      setIsAiHubOpen(true);
      return;
    }
    setInput(`/${c.id} ${rest}`);
    setTimeout(() => (inputRef.current as any)?.focus(), 0);
  };
  // Keys while the "/" menu is open; true when the key was used by the menu
  const slashMenuKey = (e: React.KeyboardEvent) => {
    if (!slashMenuOpen) return false;
    if (e.key === "Escape") { setSlashMenuOpen(false); return true; }
    if (!slashItems.length) return false;
    if (e.key === "ArrowDown") { e.preventDefault(); setSlashMenuIndex((i) => (i + 1) % slashItems.length); return true; }
    if (e.key === "ArrowUp") { e.preventDefault(); setSlashMenuIndex((i) => (i - 1 + slashItems.length) % slashItems.length); return true; }
    if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
      e.preventDefault();
      const picked = slashItems[slashMenuIndex];
      if (picked) pickSlashCommand(picked);
      return true;
    }
    return false;
  };
  useEffect(() => { if (slashMenuOpen && !input.startsWith("/")) setSlashMenuOpen(false); }, [input, slashMenuOpen]);
  const [pastedTexts, setPastedTexts] = useState<string[]>([]);
  const [editingMode, setEditingMode] = useState<'input' | number | null>(null);
  const [previewFile, setPreviewFile] = useState<FilePreviewSource | null>(null);
  // In Studio a file opens in the right pane, in our own viewer (owner, 2026-11-30); elsewhere in the full-screen viewer
  const showFile = (f: FilePreviewSource) => {
    if (openFileInStudio(f)) return;
    // (outside Studio, a picture still opens in the image viewer when one is on screen: the editor's panel)
    if (isPictureFile(f.name, f.mimeType || (typeof f.src === "string" ? undefined : (f.src as File).type))
      && viewImage({ src: typeof f.src === "string" ? f.src : URL.createObjectURL(f.src as Blob), name: f.name })) return;
    setPreviewFile(withServerCopy(f));
  };
  // (one function for the whole life of the panel: a line of the chat that is kept by memo is not drawn again for it)
  const showFileRef = useRef(showFile);
  showFileRef.current = showFile;
  const showFileNow = useCallback((f: FilePreviewSource) => showFileRef.current(f), []);
  // A file card in an answer asks for our viewer (outside Studio it opens here, full screen)
  useEffect(() => {
    const onPreview = (e: Event) => { const f = (e as CustomEvent<FilePreviewSource>).detail; if (f?.src) setPreviewFile(f); };
    window.addEventListener(PREVIEW_FILE_EVENT, onPreview);
    return () => window.removeEventListener(PREVIEW_FILE_EVENT, onPreview);
  }, []);
  // File cards in the answer (PDF, Word, PowerPoint, Excel) open in the chat's own file viewer
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isRestoredRef = useRef(false);

  // â”€â”€ Local Storage Draft Persistence â”€â”€
  useEffect(() => {
    try {
      const savedInput = localStorage.getItem("askAiDraftInput");
      if (savedInput) setInput(savedInput);

      const savedFilesStr = localStorage.getItem("askAiDraftFiles");
      if (savedFilesStr) {
        const savedFiles = JSON.parse(savedFilesStr) as UIFileAttachment[];
        // Only restore files that finished uploading and have URLs,
        // because we can't restore the raw File object to resume failed uploads.
        const validRestoredFiles = savedFiles.filter(f => f.status === "done" && f.url);
        if (validRestoredFiles.length > 0) {
          setAttachedFiles(validRestoredFiles);
        }
      }

      const savedContext = localStorage.getItem("askAiDraftContext");
      if (savedContext) setLastSentDocsPath(savedContext);

      const savedPasted = localStorage.getItem("askAiDraftPastedTexts");
      if (savedPasted) setPastedTexts(JSON.parse(savedPasted));
    } catch (err) {
      console.error("Failed to restore Ask AI draft:", err);
    } finally {
      setTimeout(() => {
        isRestoredRef.current = true;
      }, 0);
    }
  }, []);

  useEffect(() => {
    if (!isRestoredRef.current) return;

    if (input.trim() || attachedFiles.length > 0 || pastedTexts.length > 0) {
      localStorage.setItem("askAiDraftInput", input);

      const filesToSave = attachedFiles
        // Desktop app pictures sent inline (data: URLs, up to 3.75 MB each) don't fit in the saved draft
        .filter(f => f.status === "done" && f.url && !f.url.startsWith("data:"))
        .map(f => ({
          id: f.id,
          name: f.name,
          size: f.size,
          type: f.type,
          status: f.status,
          url: f.url
        }));
      localStorage.setItem("askAiDraftFiles", JSON.stringify(filesToSave));
      localStorage.setItem("askAiDraftPastedTexts", JSON.stringify(pastedTexts));
    } else {
      localStorage.removeItem("askAiDraftInput");
      localStorage.removeItem("askAiDraftFiles");
      localStorage.removeItem("askAiDraftPastedTexts");
    }

    if (lastSentDocsPath) {
      localStorage.setItem("askAiDraftContext", lastSentDocsPath);
    } else {
      localStorage.removeItem("askAiDraftContext");
    }
  }, [input, attachedFiles, pastedTexts, lastSentDocsPath]);

  // The largest file the box takes: the plan's own number (Super Admin > Plans, upload_max_mb), read from the plan
  // overview, like the number of files. It was a fixed 150 MB for every plan, so a plan with 200 MB could not attach
  // its largest files here and the button's hint said "max 35MB" (owner, 2026-12-04: the plans table must be true).
  // The box has no number of its own: a typed 200 MB stood over every plan and was shown when the plan had no number
  // (owner, 2026-12-07: no typed numbers, only the plan's own). With no plan number (staff, plans off, the plan not
  // loaded yet) the box checks no size and its hint names none; the server refuses a file over the plan's number in
  // every case.
  const maxFileMb = Number(planOverview?.plan?.limits?.upload_max_mb);
  const fileSizeKnown = maxFileMb > 0;
  const MAX_FILE_SIZE = fileSizeKnown ? maxFileMb * 1024 * 1024 : Number.POSITIVE_INFINITY;
  const ACCEPTED_FILE_TYPES = "image/*,audio/*,video/*,.pdf,.md,.txt,.csv,.doc,.docx,.xlsx,.pptx";

  function formatFileSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function getFileIcon(mimeType: string) {
    if (mimeType.startsWith("image/")) return FileImage;
    if (mimeType.startsWith("video/")) return Video;
    if (mimeType.startsWith("audio/")) return Music;
    if (mimeType === "application/pdf") return FileText;
    return File;
  }

  const processFiles = useCallback(async (files: File[]) => {
    const newFiles: UIFileAttachment[] = files.map(file => ({
      id: Math.random().toString(36).substring(7),
      name: file.name,
      size: file.size,
      type: file.type,
      file,
      status: "uploading"
    }));

    // A file over the plan's size is left out and the rest still go in (one big file used to drop every file picked
    // with it; owner, 2026-12-07)
    const tooLarge = newFiles.filter(f => f.size > MAX_FILE_SIZE);
    const fitFiles = tooLarge.length ? newFiles.filter(f => !tooLarge.includes(f)) : newFiles;
    if (tooLarge.length) {
      const limitLine = maxFiles < PLAN_FILES_NOT_READ ? `Limit: ${maxFiles} files • ${maxFileMb} MB each` : `Limit: ${maxFileMb} MB each`;
      if (tooLarge.length === 1) {
        toast.error(`"${tooLarge[0].name}" is too large (${formatFileSize(tooLarge[0].size)}).`, { description: limitLine });
      } else {
        toast.error(`${tooLarge.length} files are too large.`, { description: limitLine });
      }
    }

    if (fitFiles.length === 0) return;

    const remaining = maxFiles - attachedFiles.length;

    if (remaining <= 0) {
      toast.error(`You can attach up to ${maxFiles} files per message.`);
      return;
    }

    let accepted = fitFiles;
    let droppedWarning = false;
    if (fitFiles.length > remaining) {
      droppedWarning = true;
      accepted = fitFiles.slice(0, remaining);
    }

    // Show files in UI immediately (optimistic) â€” no delay like Vercel/ChatGPT
    setAttachedFiles(prev => [...prev, ...accepted]);
    // Desktop app: a copy is kept on this computer for Studio's Uploads tab
    keepUploadsOnPC(accepted.map(f => f.file).filter((f): f is File => !!f), sessionId);

    // If we had dropped files, show the warning now
    if (droppedWarning) {
      toast.error(`You can attach up to ${maxFiles} files per message.`);
    }

    // Pre-flight check: See if we have enough hourly quota
    try {
      const preCheck = await checkAiUploadRateLimit(accepted.length);
      if (preCheck.error) {
        toast.error(preCheck.error);
        // Remove optimistically added files since quota is exceeded
        const acceptedIds = accepted.map(f => f.id);
        setAttachedFiles(prev => prev.filter(f => !acceptedIds.includes(f.id)));
        return;
      }
    } catch (err) {
      console.error("Pre-flight rate limit check failed:", err);
      // Fail open so we don't break the app if DB is down
    }

    // Desktop app: a picture (PNG, JPEG, GIF, WebP, of any size the plan allows) is read on this computer, made small
    // here and goes to the AI inside the chat request, like Claude Code; it is never uploaded or stored. Other files
    // are uploaded as before. (Only a picture up to 5 MB went this way; a bigger one was uploaded as it was, too big
    // for the AI models to be handed, and the AI answered without seeing it: owner, 2026-12-08.)
    // Every picture the plan allows goes this way (owner, 2026-11-27: "I sent all 15, it only got 6"; the server
    // kept 6 and dropped the rest). Pictures inside one message stay under INLINE_BUDGET_CHARS together, so the
    // request stays under the server's 50 MB limit; a picture past it is uploaded like any other file.
    const sentInline = new Set<string>();
    const shrunk = await Promise.all(accepted.filter(f => f.file && sendsInline(f)).map(async (f) => {
      try {
        // (made small here first: a full-screen screenshot of 1-3 MB took 10-15 s to send; see shrinkForAi)
        const { blob, converted } = await shrinkForAi(f.file!);
        // (still over what the AI models are handed after that, e.g. a big GIF, which is not redrawn: uploaded below
        // like any other file)
        if (blob.size > AI_IMAGE_MAX_BYTES) return null;
        const dataUrl = await readAsDataUrl(blob);
        return dataUrl.startsWith("data:image/") ? { f, blob, converted, dataUrl } : null;
      } catch { return null; /* not readable here: uploaded below like any other file */ }
    }));
    let inlineChars = attachedFiles.reduce((n, x) => n + (x.url?.startsWith("data:") ? x.url.length : 0), 0);
    for (const s of shrunk) {
      if (!s || inlineChars + s.dataUrl.length > INLINE_BUDGET_CHARS) continue;
      inlineChars += s.dataUrl.length;
      sentInline.add(s.f.id);
      setAttachedFiles(prev => prev.map(x => x.id === s.f.id
        ? { ...x, status: "done", url: s.dataUrl, ...(s.converted ? { name: jpegName(x.name), type: "image/jpeg", size: s.blob.size } : {}) }
        : x));
    }
    const toUpload = accepted.filter(f => !sentInline.has(f.id));

    let rateLimitToastShown = false;

    // Upload accepted files immediately in the background: ten at a time, each on its own, and the rest wait their
    // turn (owner, 2026-12-07: "allow 10 at a time"). They went up one after another, so the last of 15 waited for
    // the 14 before it. One file's trouble is its own: the others go on.
    const waiting = [...toUpload];
    const uploadOne = async (newFile: UIFileAttachment) => {
      try {
        // A picture too big for the AI models to be handed (PNG, JPEG or WebP over 3.75 MB) is redrawn small on this
        // computer and the small copy is what is uploaded, on the website and in the desktop app (owner, 2026-12-08:
        // a 6.2 MB JPG was uploaded as it was and the AI could not look at it; see smallCopyForAi). The plan's size
        // was checked above on the file as picked. One that cannot be redrawn (a GIF, a broken file) goes as it is.
        const small = newFile.file ? await smallCopyForAi(newFile.file) : null;
        const sent = small
          ? { name: jpegName(newFile.name), type: "image/jpeg", size: small.size }
          : { name: newFile.name, type: newFile.type, size: newFile.size };
        const result = await getPresignedUrlForAskAiFile(sent.name, sent.type, sent.size);
        if ("error" in result) {
          if (!rateLimitToastShown) {
            toast.error(result.error);
            rateLimitToastShown = true;
          }

          if (result.error.includes("maximum limit")) {
            // If it's a rate limit, remove this file and all the files still waiting from the UI; none of them is
            // sent (the ones already going up finish)
            const remainingIds = [newFile.id, ...waiting.splice(0).map(f => f.id)];
            setAttachedFiles(prev => prev.filter(f => !remainingIds.includes(f.id)));
          } else {
            // For normal errors (like network/size), leave it as a red Failed box
            setAttachedFiles(prev => prev.map(f => f.id === newFile.id ? { ...f, status: "error" } : f));
          }
          return;
        }

        // Upload directly to R2 via presigned URL
        if (!newFile.file) throw new Error("Missing file blob for upload");

        if (result.uploadUrl === "mock") {
          // Simulate a network upload delay for the mock
          await new Promise(resolve => setTimeout(resolve, 2000));
        } else {
          // A stuck upload fails after 2 minutes instead of loading forever. (An upload that does not go through is
          // not counted in the plan's uploads: putToUploadLink tells the server.)
          await putToUploadLink(result, small || newFile.file, sent.type, AbortSignal.timeout(120_000));
        }

        // Mark as done and save URL
        const finalUrl = result.publicUrl === "mock" ? URL.createObjectURL(newFile.file) : result.publicUrl;
        // (a small copy: the chip names what was uploaded, as for a picture the desktop app made small above)
        setAttachedFiles(prev => prev.map(f => f.id === newFile.id ? { ...f, status: "done", url: finalUrl, ...(small ? sent : {}) } : f));
      } catch (err) {
        console.error(`Failed to upload ${newFile.name}:`, err);
        if (!rateLimitToastShown) {
          toast.error(`Failed to upload "${newFile.name}".`);
        }
        setAttachedFiles(prev => prev.map(f => f.id === newFile.id ? { ...f, status: "error" } : f));
      }
    };
    const worker = async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) await uploadOne(next);
    };
    await Promise.all(Array.from({ length: Math.min(UPLOADS_AT_ONCE, waiting.length) }, () => worker()));
    // (maxFiles is in the list: it is not known until the plan has loaded, and without it this function went on using that 6
    // for the first files picked after a page load, so a Max account was stopped at 6 instead of 15; owner, 2026-12-04.
    // The plan's largest file, MAX_FILE_SIZE, arrives the same way.)
  }, [attachedFiles.length, maxFiles, MAX_FILE_SIZE]);
  // (the newest processFiles for handlers set up once: the drop handler below)
  const processFilesRef = useRef(processFiles);
  processFilesRef.current = processFiles;

  const handleFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    await processFiles(Array.from(files));
    e.target.value = "";
  }, [processFiles]);

  const handlePaste = useCallback(async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedText = e.clipboardData?.getData("text/plain");
    const wordCount = pastedText ? pastedText.trim().split(/\s+/).length : 0;

    // Create chip only if the pasted text has more than 600 WORDS
    if (pastedText && wordCount > 600) {
      e.preventDefault();
      setPastedTexts(prev => {
        if (prev.length >= 2) {
          setTimeout(() => toast.error("You can only attach up to 2 long texts per message."), 0);
          return prev;
        }
        return [...prev, pastedText];
      });
      return;
    }

    // Copied text with formatting (from a website, a doc, an AI answer): keep it as markdown, so links, bold,
    // code and lists stay and the sent message shows them formatted. Plain text pastes are unchanged.
    const pastedHtml = e.clipboardData?.getData("text/html") || "";
    const hasFiles = Array.from(e.clipboardData?.items || []).some((it) => it.kind === "file");
    if (e.currentTarget.tagName === "TEXTAREA" && !hasFiles && pastedHtml && /<(a\s[^>]*href|strong|b|em|i|code|pre|ul|ol|h[1-6]|blockquote|del|s)[\s>]/i.test(pastedHtml)) {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      let markdown = pastedText || "";
      try {
        const TurndownService = (await import("turndown")).default;
        const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*" });
        td.remove(["script", "style", "img", "meta", "head"] as any);
        const doc = new DOMParser().parseFromString(pastedHtml, "text/html");
        // Google Docs wraps the whole copy in a "not bold" <b>: unwrap it so everything doesn't turn bold
        doc.querySelectorAll('b[id^="docs-internal-guid"]').forEach((b) => b.replaceWith(...Array.from(b.childNodes)));
        markdown = td.turndown(doc.body.innerHTML).trim() || markdown;
      } catch { /* keep the plain text */ }
      setInput((prev) => prev.slice(0, start) + markdown + prev.slice(end));
      setTimeout(() => {
        try { el.selectionStart = el.selectionEnd = start + markdown.length; } catch { /* textarea gone */ }
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
      }, 10);
      return;
    }

    const items = e.clipboardData?.items;
    if (!items) return;

    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === 'file') {
        const file = items[i].getAsFile();
        if (file) pastedFiles.push(file);
      }
    }

    if (pastedFiles.length > 0) {
      e.preventDefault();
      await processFiles(pastedFiles);

      // If they copied both an image AND text (e.g., from a website), make sure the text isn't lost!
      if (pastedText && pastedText.trim() && wordCount <= 2000) {
        setInput(prev => {
          if (!prev) return pastedText;
          return prev + (prev.endsWith(" ") || prev.endsWith("\n") ? "" : " ") + pastedText;
        });

        // Auto-adjust height after programmatic text insertion
        setTimeout(() => {
          const els = document.querySelectorAll("textarea[name='askAiQuestion']") as NodeListOf<HTMLTextAreaElement>;
          els.forEach(el => {
            el.style.height = 'auto';
            el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
          });
        }, 10);
      }
    }
  }, [processFiles, setInput]);

  const removeAttachedFile = useCallback((id: string) => {
    setAttachedFiles(prev => prev.filter(f => f.id !== id));
  }, []);

  // Restore active chat on page reload, or start fresh if user changed
  useEffect(() => {
    if (readOnly) return; // Do not overwrite state for read-only viewer (e.g. Shared Chat)

    const currentEmail = session?.user?.email || "";
    const storedEmail = localStorage.getItem("classgrid_ai_user_email") || "";
    const savedSessionId = sessionStorage.getItem("classgrid_ai_session_id");
    const savedHistory = sessionStorage.getItem("classgrid_ai_chat_history");

    // If the user changed (logout + login as different user) OR if we have a current user but no stored user (legacy chat), clear old chat
    const userChanged = (currentEmail && storedEmail && currentEmail !== storedEmail) || (currentEmail && !storedEmail);

    if (!userChanged && savedSessionId && savedHistory) {
      try {
        const parsedHistory = JSON.parse(savedHistory);
        if (Array.isArray(parsedHistory) && parsedHistory.length > 0) {
          setSessionId(savedSessionId);
          setMessages(parsedHistory);
          return;
        }
      } catch (e) {
        // ignore parse error and fall through to fresh start
      }
    }

    // Fresh start â€” clear chat history
    setMessages([]);
    setSessionId(null);
    setChatEnded(null);
    setLastSentDocsPath(null);

    // ONLY clear drafts if the user actually changed (security)
    if (userChanged) {
      clearTyped();
      setAttachedFiles([]);
      setPastedTexts([]);
      localStorage.removeItem("askAiDraftInput");
      localStorage.removeItem("askAiDraftFiles");
      localStorage.removeItem("askAiDraftPastedTexts");
    }

    localStorage.removeItem("askAiDraftContext");
    if (currentEmail) {
      localStorage.setItem("classgrid_ai_user_email", currentEmail);
    }

    // A question from an "Ask Classgrid" link (chat.classgrid.in/?q=...) goes into the message box, ready to send
    const pendingPrompt = sessionStorage.getItem("classgrid:pendingPrompt");
    if (pendingPrompt) {
      sessionStorage.removeItem("classgrid:pendingPrompt");
      setInput(pendingPrompt);
    }
  }, []);

  // Desktop app, no internet: show the chat's copy saved on this computer (false when there is none)
  const showSavedChatCopy = async (id: string) => {
    const copy = await readChatCopy(id);
    if (!copy) return false;
    setMessages(copy.messages.map(toChatMessage));
    setIsPinned(!!copy.details?.session?.pinned);
    setOfflineCopyOf(id);
    return true;
  };

  // Desktop app and Classgrid Code: a chat saved on this computer shows at once (no loading), while the server's
  // newest version loads quietly and replaces it. isCurrent: this chat is still the one being opened.
  const showCopyFirst = (id: string, isCurrent: () => boolean) => {
    let fromServer = false;
    let shown = false;
    if (keepsChatCopies()) {
      readChatCopy(id).then((copy) => {
        if (!copy || fromServer || !isCurrent()) return;
        shown = true;
        setMessages(copy.messages.map(toChatMessage));
        setIsPinned(!!copy.details?.session?.pinned);
        setIsLoadingChat(false);
      }).catch(() => { /* the server's copy comes anyway */ });
    }
    return { shown: () => shown, serverArrived: () => { fromServer = true; } };
  };

  // Listen for external commands (like clicking "New Chat" or an old chat in the sidebar)
  useEffect(() => {
    const detachRunningReply = () => {
      chatGenRef.current++;
      typingRunRef.current++; // stop any typing animation of the old reply
      setThinking(false);
      setSubmitting(false);
      setMessageQueue([]);
        setSentNotes([]);
      setPriorityMessage(null);
    };

    const handleNewChat = () => {
      detachRunningReply();
      setMessages([]);
      setSessionId(null);
      setChatEnded(null);
      clearTyped();
      setAttachedFiles([]);
      setLastSentDocsPath(null);

      // CLEAR BUFFERS SO OLD STREAM DOESN'T BLEED IN
      tokenBufferRef.current = "";
      thoughtBufferRef.current = "";
      wordTypingActiveRef.current = false;

      localStorage.removeItem("askAiDraftContext");

      // Focus input
      setTimeout(() => {
        const input = document.getElementById("ai-chat-input");
        if (input) input.focus();

        // Check if there is an attached file waiting to be added
        const attachUrl = sessionStorage.getItem("agent:attach_file_url");
        const attachName = sessionStorage.getItem("agent:attach_file_name");

        if (attachUrl) {
          sessionStorage.removeItem("agent:attach_file_url");
          sessionStorage.removeItem("agent:attach_file_name");

          const newFile: UIFileAttachment = {
            id: Math.random().toString(36).substring(7),
            name: attachName || attachUrl.split('/').pop() || "attached_file",
            size: 0,
            type: mimeFromUrl(attachUrl),
            status: "done",
            url: attachUrl
          };
          setAttachedFiles([newFile]);
        }

        // Check if there is a pre-filled prompt waiting to be auto-sent
        const prefillPrompt = sessionStorage.getItem("agent:schedule_prompt");
        if (prefillPrompt) {
          sessionStorage.removeItem("agent:schedule_prompt");
          if (askQuestionRef.current) {
            askQuestionRef.current(prefillPrompt, { explicitSessionId: null });
          }
        }
      }, 100);
    };

    const handleLoadChat = async (e: any) => {
      const id = e.detail?.sessionId;
      if (!id || isToolPage(id)) return;

      detachRunningReply();
      setMessages([]);
      setSessionId(id);
      setIsLoadingChat(true);
      setIsPinned(false);

      // CLEAR BUFFERS SO OLD STREAM DOESN'T BLEED IN
      tokenBufferRef.current = "";
      thoughtBufferRef.current = "";
      wordTypingActiveRef.current = false;
      setOfflineCopyOf(null);
      let savedDetails: any = null;
      const openedGen = chatGenRef.current;
      const copyFirst = showCopyFirst(id, () => chatGenRef.current === openedGen);

      try {
        const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
          ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in")
          : "";
        const sessionRes = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${id}`, { credentials: "include" });
        if (sessionRes.ok) {
          const sData = await sessionRes.json();
          savedDetails = sData;
          // Website: a folder project's chat (This PC) opens as a plain chat; that project is never opened here
          const chatProject: string | null = chatProjectOf(sData);
          // A project's chat opened at an Agent address (only a page that still has /agent in its address; every Agent
          // address opens Studio since 2026-12-03, app/router.tsx): open it on Studio's Project page
          // (/c/studio/project, Project is part of Studio since 2026-11-16), in its project
          const parts = window.location.pathname.split("/");
          const agentAt = parts.indexOf("agent");
          if (chatProject && agentAt !== -1) {
            try { localStorage.setItem("cg_project_open", chatProject); sessionStorage.setItem("cg_project_open", chatProject); } catch { /* storage blocked */ }
            // (desktop app: the page changes in place, lib/appNavigate.ts; a page load there starts the app again,
            // welcome screen and all. The website loads the page, as before.)
            appNavigate(`${window.location.pathname.startsWith("/superadmin") ? "/superadmin/studio/project" : "/c/studio/project"}/${id}`);
            return;
          }
          // Studio: opening a chat opens its project too (or no project, for a chat sent without one). Not on Studio's
          // Project page: that page opens and links its project itself
          if (parts.includes("studio") && !parts.includes("project")) {
            const want: string | null = chatProject;
            let now: string | null = null;
            try { now = sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open"); } catch { /* storage blocked */ }
            if (want !== now) {
              try {
                if (want) { localStorage.setItem("cg_project_open", want); sessionStorage.setItem("cg_project_open", want); }
                else { localStorage.removeItem("cg_project_open"); sessionStorage.removeItem("cg_project_open"); }
              } catch { /* storage blocked */ }
              window.dispatchEvent(new Event("agent:refresh-sessions"));
              window.dispatchEvent(new CustomEvent("studio:project-changed", { detail: { projectId: want } }));
            }
          }
          if (sData.session) setIsPinned(!!sData.session.pinned);
          setChatEnded(sData.session?.ended
            ? { reason: sData.session.end_reason ?? null, canReopen: sData.session.end_reason === "user_requested" }
            : null);
        }

        const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${id}/messages`, { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          const loadedMessages = data.messages.map((m: any) => {
            let content = m.content;
            let thought = undefined;
            let steps = undefined;
            let sources = undefined;
            let workedMs: number | undefined = undefined;
            let checkpoint: string | undefined = undefined;

            if (m.role === 'assistant') {
              let parsed = m.content;
              if (typeof m.content === 'string') {
                try {
                  parsed = JSON.parse(m.content);
                } catch (e) {
                  // Not JSON, ignore
                }
              }
              if (parsed && typeof parsed === 'object' && parsed.classgrid_ai_message) {
                content = parsed.content;
                thought = parsed.thought;
                steps = parsed.steps;
                sources = parsed.sources;
                workedMs = typeof parsed.worked_ms === 'number' ? parsed.worked_ms : undefined;
                checkpoint = typeof parsed.checkpoint === 'string' ? parsed.checkpoint : undefined;
              }
            }

            return {
              id: m.id || crypto.randomUUID(), // (as when a chat is opened by its link, below)
              role: m.role,
              content: content,
              thought: thought,
              steps: steps,
              sources: sources,
              workedMs: workedMs,
              checkpoint,
              fileUrls: m.file_urls || undefined,
              senderEmail: m.sender_email || undefined,
              attachments: m.file_urls && m.file_urls.length > 0 ? m.file_urls.map((url: string) => ({
                url: url,
                name: url.split('/').pop() || "attachment",
                mimeType: mimeFromUrl(url),
                size: 0
              })) : undefined,
              createdAt: m.created_at ? new Date(m.created_at).getTime() : Date.now()
            };
          });
          copyFirst.serverArrived();
          setMessages(loadedMessages);
          saveChatCopy(id, savedDetails, data.messages); // desktop app: keep a copy on this computer
        } else if (res.status === 403 || res.status === 404) {
          removeChatCopy(id);
        } else if (isUnreachable({ status: res.status })) {
          await showSavedChatCopy(id);
        }
      } catch (err) {
        console.error("Failed to load chat", err);
        if (keepsChatCopies() && isUnreachable(err)) await showSavedChatCopy(id);
      } finally {
        setIsLoadingChat(false);
      }
    };

    // Another part of the page sends a message for the user (e.g. Project Mode's "Ask Agent to create repo")
    // (hidden: sent for the AI only, like Mastero's steps telling it what the user picked)
    const handleAsk = (e: Event) => {
      const { text, hidden } = (e as CustomEvent<{ text?: string; hidden?: boolean }>).detail || {};
      if (!text) return;
      // The AI is still answering (e.g. the user sent a message while a Mastero card was saving): the hidden message
      // waits its turn (the queue below sends it), so it doesn't start a second answer that mixes into this one
      if (hidden && chatBusyRef.current) { waitingHiddenRef.current.push({ text, gen: chatGenRef.current }); return; }
      askQuestionRef.current?.(text, hidden ? { hidden: true } : undefined);
    };

    window.addEventListener("agent:new-chat", handleNewChat);
    window.addEventListener("agent:load-chat", handleLoadChat);
    window.addEventListener("agent:ask", handleAsk);

    return () => {
      window.removeEventListener("agent:new-chat", handleNewChat);
      window.removeEventListener("agent:load-chat", handleLoadChat);
      window.removeEventListener("agent:ask", handleAsk);
    };
  }, []);

  // Sync chat when routeSessionId changes
  const [routeLoadAttempt, setRouteLoadAttempt] = useState(0);
  useEffect(() => {
    if (!routeSessionId || isToolPage(routeSessionId)) return;
    if (urlSyncedSessionRef.current === routeSessionId) { urlSyncedSessionRef.current = null; return; }

    // Each load gets its own abort controller: opening another chat (or leaving) cancels this one,
    // so a late reply can never overwrite the chat that is open now.
    const controller = new AbortController();
    const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in")
      : "";

    // One request with a 15 s timeout (a stuck connection must not leave the skeleton up forever)
    const getJson = async (url: string) => {
      const timeout = new AbortController();
      const timer = window.setTimeout(() => timeout.abort(), 15000);
      const onCancel = () => timeout.abort();
      controller.signal.addEventListener("abort", onCancel);
      try {
        const res = await fetchWithRescue(url, { credentials: "include", signal: timeout.signal });
        if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
        return await res.json();
      } finally {
        window.clearTimeout(timer);
        controller.signal.removeEventListener("abort", onCancel);
      }
    };

    const loadRouteSession = async () => {
      // Opening another chat: a reply still streaming for the previous chat must not land in this one
      // (re-opening the same chat keeps its running reply)
      if (routeSessionId !== sessionId) {
        chatGenRef.current++;
        typingRunRef.current++;
        setThinking(false);
        setSubmitting(false);
        setMessageQueue([]);
        setSentNotes([]);
        setPriorityMessage(null);
        setChatEnded(null);
      }
      setMessages([]);
      setSessionId(routeSessionId);
      setIsLoadingChat(true);
      setIsPinned(false);
      setOfflineCopyOf(null);
      const copyFirst = showCopyFirst(routeSessionId, () => !controller.signal.aborted);
      try {
        let data: any = null;
        for (let attempt = 0; attempt < 2 && !data; attempt++) {
          try {
            // Session details and messages load at the same time
            const [sData, mData] = await Promise.all([
              getJson(`${endpointPrefix}/api/ai/sessions/${routeSessionId}`).catch(() => null),
              getJson(`${endpointPrefix}/api/ai/sessions/${routeSessionId}/messages`),
            ]);
            if (controller.signal.aborted) return;
            saveChatCopy(routeSessionId, sData, mData?.messages); // desktop app: keep a copy on this computer
            if (sData?.session) setIsPinned(!!sData.session.pinned);
            // Studio (website and desktop app): a chat opened by its link (the list, a copied link or QR code, a reload)
            // opens its project too (or no project), as opening it any other way does, so the Project, Files and
            // Terminal tabs are that project's. The website used to skip this, so a Mastero project's chat opened there
            // said "No project picked". Same rule as handleLoadChat (a folder project's chat stays a plain chat online).
            if (sData?.session && window.location.pathname.split("/").includes("studio") && !window.location.pathname.split("/").includes("project")) {
              const want: string | null = chatProjectOf(sData);
              let now: string | null = null;
              try { now = sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open"); } catch { /* storage blocked */ }
              if (want !== now) {
                try {
                  if (want) { localStorage.setItem("cg_project_open", want); sessionStorage.setItem("cg_project_open", want); }
                  else { localStorage.removeItem("cg_project_open"); sessionStorage.removeItem("cg_project_open"); }
                } catch { /* storage blocked */ }
                window.dispatchEvent(new Event("agent:refresh-sessions"));
                window.dispatchEvent(new CustomEvent("studio:project-changed", { detail: { projectId: want } }));
              }
            }
            if (sData?.session) {
              setChatEnded(sData.session.ended
                ? { reason: sData.session.end_reason ?? null, canReopen: sData.session.end_reason === "user_requested" }
                : null);
              setEndedCheckedFor(routeSessionId);
            }
            data = mData;
          } catch (err: any) {
            if (controller.signal.aborted) return;
            // Not found / not yours: retrying won't help
            if (attempt === 1 || err?.status === 403 || err?.status === 404) throw err;
          }
        }
        const loadedMessages = (data.messages || []).map((m: any) => {
            let content = m.content;
            let thought = undefined;
            let steps = undefined;
            let sources = undefined;
            let workedMs: number | undefined = undefined;
            let checkpoint: string | undefined = undefined;

            if (m.role === 'assistant') {
              let parsed = m.content;
              if (typeof m.content === 'string') {
                try {
                  parsed = JSON.parse(m.content);
                } catch (e) {
                  // Not JSON, ignore
                }
              }
              if (parsed && typeof parsed === 'object' && parsed.classgrid_ai_message) {
                content = parsed.content;
                thought = parsed.thought;
                steps = parsed.steps;
                sources = parsed.sources;
                workedMs = typeof parsed.worked_ms === 'number' ? parsed.worked_ms : undefined;
                checkpoint = typeof parsed.checkpoint === 'string' ? parsed.checkpoint : undefined;
              }
            }

            return {
              id: m.id || crypto.randomUUID(),
              role: m.role,
              content: content,
              thought: thought,
              steps: steps,
              sources: sources,
              workedMs: workedMs,
              checkpoint,
              fileUrls: m.file_urls || undefined,
              senderEmail: m.sender_email || undefined,
              attachments: m.file_urls && m.file_urls.length > 0 ? m.file_urls.map((url: string) => ({
                url: url,
                name: url.split('/').pop() || "attachment",
                mimeType: mimeFromUrl(url),
                size: 0
              })) : undefined,
              createdAt: m.created_at ? new Date(m.created_at).getTime() : Date.now()
            };
          });
          copyFirst.serverArrived();
          setMessages(loadedMessages);
      } catch (err: any) {
        if (controller.signal.aborted) return;
        console.error("Failed to load chat from route", err);
        // (the saved copy is already on screen: keep it, no error, unless the chat is gone)
        if (copyFirst.shown() && !(err?.status === 403 || err?.status === 404) && !isUnreachable(err)) return;
        // Another account's chat that is saved on this computer: it opens from that copy, and the next message goes on
        // with it under this account (desktopChats.ts findOtherChat)
        if ((err?.status === 403 || err?.status === 404) && keepsChatCopies()) {
          const other = await findOtherChat(routeSessionId).catch(() => null);
          if (controller.signal.aborted) return;
          if (other) { window.dispatchEvent(new CustomEvent("agent:open-other-chat", { detail: other })); return; }
        }
        if (err?.status === 403 || err?.status === 404) removeChatCopy(routeSessionId);
        // Desktop app, no internet: open the copy saved on this computer instead
        if (keepsChatCopies() && (isUnreachable(err) || err?.name === "AbortError") && await showSavedChatCopy(routeSessionId)) return;
        toast.error(err?.status === 403 || err?.status === 404 ? "This chat was not found." : "Couldn't load this chat.", {
          action: err?.status === 403 || err?.status === 404 ? undefined : { label: "Retry", onClick: () => setRouteLoadAttempt((n) => n + 1) },
        });
      } finally {
        if (!controller.signal.aborted) setIsLoadingChat(false);
      }
    };
    loadRouteSession();
    return () => controller.abort();
  }, [routeSessionId, routeLoadAttempt]);

  // Desktop app: back online while a saved copy is open, load the chat from the server again
  useEffect(() => {
    if (!offlineCopyOf) return;
    const reload = () => {
      if (routeSessionId === offlineCopyOf) setRouteLoadAttempt((n) => n + 1);
      else window.dispatchEvent(new CustomEvent("agent:load-chat", { detail: { sessionId: offlineCopyOf } }));
    };
    window.addEventListener("online", reload);
    return () => window.removeEventListener("online", reload);
  }, [offlineCopyOf, routeSessionId]);

  // Desktop app: open a chat another account on this computer had (from the sidebar), from its saved copy
  useEffect(() => {
    if (!keepsChatCopies()) return;
    const openOther = async (e: Event) => {
      const ref = (e as CustomEvent<OtherChatRef>).detail;
      if (!ref?.userId || !ref.chatId) return;
      // This account already went on with it: open that chat
      const made = continuedChatOf(ref.userId, ref.chatId);
      if (made) { window.dispatchEvent(new CustomEvent("agent:load-chat", { detail: { sessionId: made } })); return; }
      const gen = ++chatGenRef.current;
      typingRunRef.current++;
      setThinking(false);
      setSubmitting(false);
      setMessageQueue([]);
        setSentNotes([]);
      setPriorityMessage(null);
      setChatEnded(null);
      setSessionId(null);
      setOfflineCopyOf(null);
      setIsPinned(false);
      setOtherCopy(null);
      setMessages([]);
      const copy = await readOtherChatCopy(ref.userId, ref.chatId);
      if (chatGenRef.current !== gen) return; // the user opened something else meanwhile
      if (!copy) { toast.error("This chat couldn't be opened."); return; }
      setMessages(copy.messages.map(toChatMessage));
      setOtherCopy({ ...ref, email: copy.email || ref.email || null, title: ref.title || copy.details?.session?.title || "New chat", messages: copy.messages });
    };
    const leaveOther = () => setOtherCopy(null);
    window.addEventListener("agent:open-other-chat", openOther);
    window.addEventListener("agent:new-chat", leaveOther);
    return () => {
      window.removeEventListener("agent:open-other-chat", openOther);
      window.removeEventListener("agent:new-chat", leaveOther);
    };
  }, []);
  useEffect(() => { if (sessionId) setOtherCopy(null); }, [sessionId]);
  // The account this chat was continued from (desktop app), for the note at the top of the chat
  const continuedFromEmail = useMemo(() => continuedFrom(sessionId), [sessionId]);

  // Save chat history and session ID to local storage whenever they update
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("agent:active-session-changed", { detail: { sessionId } }));

    // Sync URL so refreshing doesn't lose the active session
    if (variant === "full-page" && typeof window !== "undefined") {
      const currentPath = window.location.pathname;
      const pathParts = currentPath.split('/');
      const agentIndex = pathParts.indexOf('agent') !== -1 ? pathParts.indexOf('agent') : pathParts.indexOf('studio');

      if (agentIndex !== -1) {
        const baseAgentPath = pathParts.slice(0, agentIndex + 1).join('/');
        const expectedPath = sessionId ? `${baseAgentPath}/${sessionId}` : baseAgentPath;
        if (currentPath !== expectedPath && !currentPath.startsWith(expectedPath + '/')) {
          window.history.replaceState(null, "", expectedPath);
        }
      }
    }
  }, [messages, sessionId, variant]);
  const [submitting, setSubmittingState] = useState(false);
  // The latest value at once, before React draws it (lib/peerTurns.ts: a message from another session that arrives the
  // moment a turn starts waits for it instead of starting a second turn)
  const submittingNowRef = useRef(false);
  const setSubmitting: React.Dispatch<React.SetStateAction<boolean>> = useCallback((v: React.SetStateAction<boolean>) => {
    if (typeof v === "boolean") submittingNowRef.current = v;
    setSubmittingState((p) => { const n = typeof v === "function" ? v(p) : v; submittingNowRef.current = n; return n; });
  }, []);

  // Share Grid: people in this chat, and live updates when someone else sends a message
  const gridSessionId = sessionId && !isIncognito && !isToolPage(sessionId) ? sessionId : null;
  const gridSubmittingRef = useRef(submitting);
  gridSubmittingRef.current = submitting;
  // The AI is still answering (its stream, or its words still being typed out). Mastero's card stays locked then, and
  // a hidden message sent meanwhile (agent:ask) waits for the answer to end, so two answers never mix into one.
  const replyTyping = (() => { const last = messages[messages.length - 1]; return last?.role === "assistant" && last.typing === true; })();
  const chatBusy = thinking || submitting || replyTyping;
  const chatBusyRef = useRef(chatBusy);
  // The sidebar shows the AI's dots on this chat while it answers, until the whole answer is out (👍 / 👎 show): at
  // once, before the server's list catches up
  useEffect(() => {
    if (!sessionId) return;
    window.dispatchEvent(new CustomEvent("studio:chat-working", { detail: { sessionId, working: chatBusy } }));
  }, [sessionId, chatBusy]);
  chatBusyRef.current = chatBusy;
  // Hidden messages waiting for the AI to finish (with the chat they were sent in: one left from another chat is dropped)
  const waitingHiddenRef = useRef<{ text: string; gen: number }[]>([]);
  const gridOpenChatRef = useRef(gridSessionId);
  gridOpenChatRef.current = gridSessionId;
  const gridMyEmailRef = useRef("");
  gridMyEmailRef.current = (session?.user?.email || "").toLowerCase();
  const refreshSharedMessages = React.useCallback(async (e?: { by?: string; kind?: string; reason?: string | null; canReopen?: boolean }) => {
    // The chat was ended (by anyone's message): it ends on my screen too
    if (e?.kind === "ended") {
      setChatEnded({ reason: e.reason ?? null, canReopen: !!e.canReopen });
      setMessageQueue([]);
        setSentNotes([]);
      setPriorityMessage(null);
    }
    if (!gridSessionId || gridSubmittingRef.current) return; // my own reply is streaming: it shows already
    // My own message and its reply are already on my screen: reloading them re-draws the chat (the Thought box flashed)
    if (e?.by && e.by.toLowerCase() === gridMyEmailRef.current) return;
    // Someone else sent a message in this shared chat while I wasn't looking: a Windows notification
    if (e?.kind === "messages" && e.by && e.by.toLowerCase() !== gridMyEmailRef.current) {
      notifyDesktop("New message in your shared chat.", "gridMessages");
    }
    try {
      const prefix = import.meta.env.VITE_API_URL || "https://api.classgrid.in";
      const forChat = gridSessionId;
      const res = await fetchWithRescue(`${prefix}/api/ai/sessions/${forChat}/messages`, { credentials: "include" });
      if (gridOpenChatRef.current !== forChat) return; // the user opened another chat meanwhile
      if (res.status === 403 || res.status === 404) {
        toast.error("You're no longer in this shared chat.");
        window.location.assign(window.location.pathname.startsWith("/superadmin") ? "/superadmin/studio" : "/c/studio");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      saveChatCopy(forChat, null, data.messages); // desktop app: keep the copy on this computer in step
      if (gridOpenChatRef.current === forChat && !gridSubmittingRef.current) setMessages((data.messages || []).map(toChatMessage));
    } catch { /* next update will try again */ }
  }, [gridSessionId]);
  const grid = useShareGrid(gridSessionId, refreshSharedMessages);
  // Desktop app: the answer finished while the user was in another window, so Windows shows a notification
  const wasSubmittingRef = useRef(false);
  useEffect(() => {
    if (wasSubmittingRef.current && !submitting) {
      // An answer that ends waiting for you (a questions card or a plan to approve) says so, as "Needs you"
      const last = [...messages].reverse().find((m) => m.role === "assistant");
      const text = typeof last?.content === "string" ? last.content : "";
      const card = /```approval[\s\S]*?"variant"\s*:\s*"(questions|plan)"/.exec(text)?.[1];
      if (card === "questions") notifyDesktop("The agent has questions for you.", "needsYou");
      else if (card === "plan") notifyDesktop("The agent's plan is ready for you to approve.", "needsYou");
      else notifyDesktop("The agent finished its answer.", "aiFinished");
    }
    wasSubmittingRef.current = submitting;
  }, [submitting]); // eslint-disable-line react-hooks/exhaustive-deps
  // Background work (helpers, a long command) finished after the answer ended: the agent woke up by itself and
  // answers in this chat. Its answer streams in live (thinking, steps, words), like any other answer; when it ends,
  // the saved version replaces it
  useEffect(() => {
    if (!gridSessionId) return;
    let sock: ReturnType<typeof getSocket> = null;
    let liveId: string | null = null;
    const updateLive = (change: (m: ChatMessage) => ChatMessage) => {
      if (!liveId || gridOpenChatRef.current !== gridSessionId || gridSubmittingRef.current) return;
      setMessages((prev) => prev.map((m) => (m.id === liveId ? change(m) : m)));
    };
    // question: a message sent from the phone into a Remote PC chat (2026-11-18): it shows here at once, above its answer
    // note: what woke the chat (only for the AI; a helper's report in it shows as "Message from Helper 1: ...")
    const start = (question?: string, note?: string) => {
      if (gridOpenChatRef.current !== gridSessionId || gridSubmittingRef.current) return;
      const id = createMessageId("assistant");
      liveId = id;
      const asked = typeof question === "string" && question.trim()
        ? [{ id: createMessageId("user"), role: "user" as const, content: question, createdAt: Date.now() }]
        : typeof note === "string" && note.trim()
          ? [{ id: createMessageId("user"), role: "user" as const, content: note, createdAt: Date.now(), hidden: true }]
          : [];
      setMessages((prev) => [...prev, ...asked, { id, role: "assistant", content: "", createdAt: Date.now(), typing: true, steps: [] }]);
      setThinkingLabel("Thinking");
      setThinking(true); // "Thinking" shows at once, until its first words or step
    };
    // The woken answer's thinking, steps and words, as they are written
    const onLive = (d: { sessionId?: string; event?: any }) => {
      if (d?.sessionId !== gridSessionId || !d.event) return;
      const e = d.event;
      if (e.type !== "thought" && e.type !== "status" && liveId) setThinking(false);
      if (e.type === "token" && e.token) updateLive((m) => ({ ...m, content: (m.content || "") + e.token, typing: true }));
      else if (e.type === "thought" && (e.thought || e.content)) updateLive((m) => ({ ...m, thought: (m.thought || "") + (e.thought || e.content) }));
      else if (e.type === "tool_start") {
        updateLive((m) => ({ ...m, steps: [...(m.steps || []), (e.tool === "internal_thought" || e.tool === "internal_thought_process")
          ? { id: crypto.randomUUID(), type: "thought", title: e.args?.title || "Thought", details: e.args?.details || "", status: "loading" }
          : { id: crypto.randomUUID(), type: "tool", tool: e.tool, args: e.args, status: "loading", ...(typeof e.id === "string" ? { call: e.id } : {}) }] as AgentStep[] }));
      } else if (e.type === "tool_stage") {
        // A long tool says where it is (a video: preparing, recording, joining...): a row under its step
        updateLive((m) => { const steps = applyToolStage(m.steps, e); return steps ? { ...m, steps } : m; });
      } else if (e.type === "tool_result") {
        updateLive((m) => {
          const steps = [...(m.steps || [])];
          const at = steps.map((s) => s.status === "loading" && (s.type === "thought" || (s.type === "tool" && s.tool === e.tool))).lastIndexOf(true);
          if (at === -1) return m;
          const failed = typeof e.result === "string" && /^(Error:|ERROR:|FAILED:)/.test(e.result.trim());
          const step = steps[at] as AgentStep;
          steps[at] = step.type === "tool" ? { ...step, status: failed ? "error" : "success", result: e.result } : { ...step, status: "success" };
          return { ...m, steps };
        });
      }
    };
    const onWoke = (d: { sessionId?: string; phase?: string; question?: string; note?: string }) => {
      if (d?.sessionId !== gridSessionId) return;
      if (d.phase === "start") start(d.question, d.note);
      else if (d.phase === "end") {
        if (liveId) setThinking(false);
        liveId = null;
        refreshSharedMessages();
        notifyDesktop("Background work finished. The agent wrote an update.", "aiFinished");
      }
    };
    const attach = () => { sock = getSocket(); if (sock) { sock.on("chat:woke", onWoke); sock.on("chat:woke-live", onLive); } return !!sock; };
    const timer = attach() ? null : setInterval(() => { if (attach() && timer) clearInterval(timer); }, 3000);
    return () => { if (timer) clearInterval(timer); sock?.off("chat:woke", onWoke); sock?.off("chat:woke-live", onLive); };
  }, [gridSessionId, refreshSharedMessages]);
  // Remote PC (owner, 2026-11-18: "select the model on the phone, and it is shared with the computer too"): a model and
  // effort picked on the phone for this chat become this chat box's model and thinking level
  useEffect(() => {
    if (!gridSessionId) return;
    let sock: ReturnType<typeof getSocket> = null;
    const on = (d: { sessionId?: string; selectedModel?: string; effort?: string | null }) => {
      if (d?.sessionId !== gridSessionId || typeof d.selectedModel !== "string") return;
      if (isKnownModelId(d.selectedModel)) setSelectedModel(d.selectedModel);
      setThinkingLevel(d.effort === "low" ? "fast" : d.effort === "high" ? "deep" : d.effort === "xhigh" ? "xhigh" : d.effort === "max" ? "max" : "normal");
    };
    const attach = () => { sock = getSocket(); if (sock) sock.on("remote:model", on); return !!sock; };
    const timer = attach() ? null : setInterval(() => { if (attach() && timer) clearInterval(timer); }, 3000);
    return () => { if (timer) clearInterval(timer); sock?.off("remote:model", on); };
  }, [gridSessionId, setSelectedModel]);
  const gridMyEmail = (session?.user?.email || "").toLowerCase();
  const gridPeople = React.useMemo(() => Object.fromEntries((grid.data?.members || []).map((p) => [p.email, p])), [grid.data]);
  const gridOwner = grid.data?.members?.find((p) => p.role === "owner");
  // Messages from before the chat was shared have no sender: they are the owner's
  const gridStart = gridOwner?.joinedAt ? new Date(gridOwner.joinedAt).getTime() : 0;
  const gridSenderOf = (m: ChatMessage) => m.senderEmail?.toLowerCase() || (m.createdAt < gridStart ? gridOwner?.email : gridMyEmail);
  // The agent is answering someone else in this shared chat: I can't send until it's done
  const gridBlockedBy = grid.replying && grid.replying.email.toLowerCase() !== gridMyEmail ? grid.replying : null;
  // "X joined the chat" lines: each one shows just before the first message sent after that person joined
  const gridJoinLines = React.useMemo(() => {
    if (!grid.shared || !grid.data) return { byMessage: {} as Record<string, any[]>, after: [] as any[] };
    const via: Record<string, string> = {};
    for (const h of grid.data.history) if (h.status === "accepted" && h.email && !via[h.email.toLowerCase()]) via[h.email.toLowerCase()] = h.type;
    const joins = grid.data.members
      .filter((p) => p.role === "member" && p.joinedAt)
      .map((p) => ({ name: p.name, email: p.email, via: via[p.email], at: new Date(p.joinedAt as string).getTime() }))
      .sort((a, b) => a.at - b.at);
    const visible = messages.filter((m) => !isHiddenMessage(m));
    const byMessage: Record<string, any[]> = {};
    const after: any[] = [];
    for (const j of joins) {
      const next = visible.find((m) => m.createdAt >= j.at);
      if (next) (byMessage[next.id] ||= []).push(j);
      else after.push(j);
    }
    return { byMessage, after };
  }, [grid.shared, grid.data, messages]);
  const [error, setError] = useState("");
  const [isTerminated, setIsTerminated] = useState(false);

  // Track page history to answer "what page was I on" questions
  const [pageHistory, setPageHistory] = useState<{ path: string; title: string }[]>([]);

  useEffect(() => {
    if (!pageContext?.path) return;

    try {
      // Load current history from storage
      const savedHistory = localStorage.getItem("classgrid_page_history");
      let history: { path: string; title: string }[] = savedHistory ? JSON.parse(savedHistory) : [];

      const newEntry = {
        path: pageContext.path,
        title: pageContext.title || document.title
      };

      // If the current page is different from the last page in history, add it
      if (history.length === 0 || history[history.length - 1].path !== newEntry.path) {
        history = [...history, newEntry].slice(-8); // Keep max 8 pages
        localStorage.setItem("classgrid_page_history", JSON.stringify(history));
      }

      setPageHistory(history);
    } catch (_) { }
  }, [pageContext?.path, pageContext?.title]);
  const [bannedUntil, setBannedUntil] = useState<Date | null>(null);
  const [countdown, setCountdown] = useState("");
  // (Classgrid Code: its one layout from the first moment, so the scroll watcher and the down arrow stay on it)
  const [isMobile, setIsMobile] = useState(() => import.meta.env.VITE_EDITOR === "1");
  // (the ERP user context fetched here on every open was never read by the server: gone, 2026-11-10)
  const abortControllerRef = useRef<AbortController | null>(null);
  const retryCountRef = useRef(0);
  // Desktop app and Classgrid Code: the answer being driven by this app right now (turn_info), so Stop can tell the
  // server at once and tool rounds can be driven (local loop)
  const activeTurnIdRef = useRef<string | null>(null);
  /** The website: the running answer's id for a message sent while it works (the stream's say_ready) */
  const activeSayIdRef = useRef<string | null>(null);

  const isGenerating = submitting || thinking || (messages[messages.length - 1]?.typing === true);

  // ─── Voice mode (owner, 2026-12-24) ───
  // The live voice line (components/ai/voice/): the microphone streams to the server, which hears the words and answers
  // out loud at once, and work for this computer is handed into this chat. What was said, both sides, is drawn by the
  // chat's own message list as regular messages (shownMessages below; owner, 2026-12-24: "show in our regular way").
  // The list's code is not changed, and the spoken lines are never put in the `messages` state.
  // Work the talking model hands over is its own instruction to the working model, not the person's words (those are
  // already in the chat as their spoken message): it is sent hidden, never drawn as a bubble (owner, 2026-12-24:
  // "internal message get leak"). The ids of the ones that joined a running answer, so their step is not drawn.
  const voiceNoteIds = useRef<Set<string>>(new Set());
  const voice = useVoiceMode({
    generating: isGenerating,
    waiting: !!pendingPermission,
    workStep: thinkingLabel,
    answer: (() => {
      const last = messages[messages.length - 1];
      if (!last || last.role !== "assistant" || last.typing) return null;
      // (a usage-limit card is not an answer: the talking model says the usage ran out, never the card's own marker)
      return { id: last.id, content: last.content ?? "", quota: (last.content ?? "").trim().startsWith("ai_quota_exceeded") };
    })(),
    chat: chatSwitchCount,
    chatId: sessionId ?? null,
    // (while the chat's answer is still being written, what is said goes above it, so the answer stays last on the
    // screen and is not pushed up under the spoken lines; owner, 2026-12-25)
    // (the line also keeps how many messages came before it: a chat loaded again carries its saved ids, and a line
    // whose message id was gone was put at the very end, under every message sent after the talk; voiceLinePlace.ts)
    ...voicePlaceNow(messages, isGenerating),
    model: selectedModel,
    blocked: !!chatEnded,
    send: (text: string) => { void askQuestion(text, { files: [], pasted: [] }); },
    handOff: (request: string, how: "now" | "queue" | "join") => {
      // (saved with the "[SYSTEM:" start every app hides, so it stays hidden when the chat is opened again)
      // (the person is at the desktop app: a server started in a project's cloud workspace cannot be opened on their
      //  computer; owner, 2026-12-25: "when it is on the PC, don't let it run on the cloud")
      const text = `[SYSTEM: Work handed over by this chat's voice mode. The user asked for it out loud just now and is waiting: do it. This message is from Classgrid's voice mode, not typed by the user. The user is at the Classgrid desktop app on their own computer: anything to run, start or open (an app, a dev server, a site, a file) is run and opened on that computer, where they can see it, never in the cloud workspace, unless they ask for the cloud by name. A folder or path named below that is not on their computer was not said by them: use the project's copy on their computer.]\n${request}`;
      // (waits hidden for the running answer to end, like every other message only for the AI)
      const waitHidden = () => { waitingHiddenRef.current.push({ text, gen: chatGenRef.current }); };
      if (how === "queue") { waitHidden(); return; }
      if (how === "join") {
        const turnId = activeTurnIdRef.current || activeSayIdRef.current;
        if (!turnId) { waitHidden(); return; }
        const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
        voiceNoteIds.current.add(id);
        // (the answer is gone or cannot take it: it goes out hidden when the answer has ended)
        void sayToAnswer(apiBaseForSay(), turnId, { id, text }).then((taken) => { if (!taken) waitHidden(); });
        return;
      }
      void askQuestion(text, { hidden: true, files: [], pasted: [] });
    },
    stop: handleStop,
    plain: (markdown: string) => markdown.replace(/```[\s\S]*?```/g, " ").replace(/[#*_`>]/g, "").replace(/\s+/g, " ").trim(),
  });
  // The spoken lines as regular messages, each after the message it was said after (only for drawing the list)
  const voiceLines = voice.lines;
  const shownMessages = useMemo<ChatMessage[]>(() => {
    if (!voiceLines.length) return messages;
    const asMessage = (l: (typeof voiceLines)[number]): ChatMessage => ({ id: l.id, role: l.who === "you" ? "user" : "assistant", content: l.text, createdAt: l.at });
    // (a line is never drawn under a message that came after it: voiceLinePlace.ts)
    return placeVoiceLines(messages, voiceLines, asMessage);
  }, [messages, voiceLines]);
  // Studio's Browser tab is locked while the agent works in it
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("agent:generating", { detail: { on: isGenerating } }));
    if (!isGenerating) setPendingPermission(null); // the answer ended: nothing is waiting any more
  }, [isGenerating]);

  // Live countdown timer for ban expiry
  useEffect(() => {
    if (!bannedUntil) {
      setCountdown("");
      return;
    }

    const tick = () => {
      const now = Date.now();
      const diff = bannedUntil.getTime() - now;

      if (diff <= 0) {
        // Ban expired â€” unlock the chat!
        setIsTerminated(false);
        setBannedUntil(null);
        setCountdown("");
        return;
      }

      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setCountdown(`${mins}m ${secs.toString().padStart(2, "0")}s`);
    };

    tick(); // run immediately
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [bannedUntil]);



  async function handleCopyUserMessage(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMessageId(id);
      setTimeout(() => setCopiedMessageId(null), 2000);
    } catch (e) {
      console.error("Failed to copy text", e);
    }
  }

  function handleSendEditedMessage(messageId: string) {
    if (!editContent.trim()) return;

    const index = messages.findIndex(m => m.id === messageId);
    if (index === -1) {
      setEditingMessageId(null);
      return;
    }

    const newMessages = messages.slice(0, index);
    setMessages(newMessages);

    setEditingMessageId(null);
    const textToSend = editContent;
    setEditContent("");

    setPriorityMessage({
      id: Date.now().toString(),
      text: textToSend,
      timestamp: Date.now(),
      isEdit: true,
      attachedFiles: [],
      pastedTexts: []
    });
  }

  function handleClearChat() {
    setMessages([]);
    clearTyped();
    setSessionId(null);
    setAttachedFiles([]);
    setLastSentDocsPath(null);

    // CLEAR BUFFERS SO OLD STREAM DOESN'T BLEED IN
    tokenBufferRef.current = "";
    thoughtBufferRef.current = "";
    wordTypingActiveRef.current = false;

    localStorage.removeItem("askAiDraftContext");
  }

  function handleStop() {
    // (a live voice talk: the answer that is running was stopped, so its end is told as stopped, not as done)
    voice.answerStopped();
    // 0. Desktop app / Classgrid Code: tell the server to stop this answer now (an answer there outlives a dropped
    // connection, so closing the request alone would let it run on for a few minutes)
    // (the website: nothing more is posted to the stopped answer; what was not read goes out as the next message)
    activeSayIdRef.current = null;
    const turnId = activeTurnIdRef.current;
    if (turnId) {
      activeTurnIdRef.current = null;
      const base = (typeof import.meta !== "undefined" && import.meta.env ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in") : "");
      void fetchWithRescue(`${base}/api/ai/turn/${turnId}/cmd`, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ type: "stop" }) }).catch(() => {});
    }
    // 1. Abort any ongoing network request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    // 2. Stop any ongoing typing animation
    typingRunRef.current++;

    // 3. Reset states
    setThinking(false);
    setSubmitting(false);

    // 4. Update the last message to stop the typing indicator
    setMessages((current) => {
      const last = current[current.length - 1];
      if (last?.role === "assistant" && last.typing) {
        return current.map(m => m.id === last.id ? { ...m, typing: false } : m);
      }
      return current;
    });
  }

  async function handleCopyAll() {
    if (messages.length === 0) return;
    try {
      const text = messages
        .filter((m) => !isHiddenMessage(m)) // messages only for the AI aren't the user's
        .map((m) => `${m.role === "user" ? "You" : "Classgrid AI"}:\n${m.content}`)
        .join("\n\n---\n\n");
      await navigator.clipboard.writeText(text);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    } catch (_) { }
  }

  useEffect(() => {
    // Classgrid Code's Agent panel keeps one layout at every width (switching closes open windows like Plugins)
    const check = () => setIsMobile(import.meta.env.VITE_EDITOR === "1" || window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const userInitial = session?.user?.name ? session.user.name.charAt(0).toUpperCase() : null;

  const hasDocsContext = pageContext?.path?.startsWith("/docs") && pageContext.path !== lastSentDocsPath;
  const isAnyFileUploading = attachedFiles.some(f => f.status === "uploading");
  const canSubmitWith = (text: string) => (text.trim().length > 0 || hasDocsContext || attachedFiles.length > 0 || pastedTexts.length > 0 || fileMentions.length > 0 || (isStudio && codeNotes.length > 0)) && !isAnyFileUploading && !gridBlockedBy;
  const canSubmit = canSubmitWith(input);
  // A file dropped on the chat box from the Files tab becomes a chip in it
  useEffect(() => {
    const inBox = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("form")?.querySelector?.("#ask-ai-input");
    // Project Mode: files dragged from the code editor's file list come as editor links (/home/workspace/projects/<id>/...)
    const inProject = () => window.location.pathname.split("/").includes("project");
    const editorPaths = (dt: DataTransfer) => {
      let raw: string[] = [];
      try { raw = JSON.parse(dt.getData("ResourceURLs") || "[]"); } catch { /* not from the editor */ }
      if (!raw.length) raw = (dt.getData("text/uri-list") || dt.getData("text/plain") || "").split(/\r?\n/);
      return raw.map((s) => {
        let p = String(s || "").trim();
        try { if (/^[a-z][\w+.-]*:\/\//i.test(p)) p = decodeURIComponent(new URL(p).pathname); } catch { /* keep as is */ }
        const inCloud = p.match(/^\/home\/workspace\/projects\/[^/]+\/(.+?)\/?$/)?.[1];
        if (inCloud) return inCloud;
        // Classgrid Code (the extension): the project is a folder on this computer, so a file dragged from the
        // editor's file list comes as its real path (file:///c%3A/Users/.../src/app.ts). Only the cloud path above
        // was read, so the drop did nothing while the cursor showed "copy". A file inside the open folder becomes
        // its path from that folder, like the cloud one.
        const folder = (window as unknown as { classgridDesktop?: { editorFolder?: string | null } }).classgridDesktop?.editorFolder;
        if (!folder) return undefined;
        const flat = (s: string) => s.replace(/\\/g, "/").replace(/^\/+(?=[a-z]:)/i, "").replace(/\/+$/, "");
        const root = flat(folder), full = flat(p);
        return full.toLowerCase().startsWith(root.toLowerCase() + "/") ? full.slice(root.length + 1) : undefined;
      }).filter((p): p is string => !!p);
    };
    // Files dragged from the computer (Explorer, Finder, the desktop): they are attached, like the attach button's
    // (owner, 2026-12-07: dropping a file on the chat box did nothing in the website and the desktop app)
    const fromComputer = (dt: DataTransfer) => Array.from(dt.types || []).includes("Files");
    const fromEditor = (dt: DataTransfer) => inProject() && ["resourceurls", "text/uri-list", "codefiles"].some((t) => dt.types.map((x) => x.toLowerCase()).includes(t));
    const over = (e: DragEvent) => {
      if (!e.dataTransfer || !(e.dataTransfer.types.includes(FILE_DRAG_TYPE) || fromEditor(e.dataTransfer) || fromComputer(e.dataTransfer)) || !inBox(e.target)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer || !inBox(e.target)) return;
      const computerFiles = fromComputer(e.dataTransfer) ? Array.from(e.dataTransfer.files || []).filter((f) => f.size > 0 || !!f.type) : [];
      if (computerFiles.length) {
        e.preventDefault();
        e.stopPropagation();
        void processFilesRef.current(computerFiles);
        setTimeout(() => (inputRef.current as any)?.focus?.(), 0);
        return;
      }
      const dragged = e.dataTransfer.getData(FILE_DRAG_TYPE);
      const paths = dragged ? [dragged] : inProject() ? editorPaths(e.dataTransfer) : [];
      if (!paths.length) return;
      e.preventDefault();
      e.stopPropagation();
      setFileMentions((list) => [...list, ...paths.filter((p) => !list.includes(p))]);
      setTimeout(() => (inputRef.current as any)?.focus?.(), 0);
    };
    document.addEventListener("dragover", over, true);
    document.addEventListener("drop", drop, true);
    return () => { document.removeEventListener("dragover", over, true); document.removeEventListener("drop", drop, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // (voice mode on a new chat: the chat screen shows, with the voice bar above the box and the spoken lines in the list;
  // the greeting screen has no voice bar, so voice mode looked like it did nothing there)
  const emptyState = useMemo(() => messages.length === 0 && !voice.on && voiceLines.length === 0, [messages.length, voice.on, voiceLines.length]);
  const suggestedQuestions = useMemo(() => suggestedQuestionsForPage(pageContext, session?.user?.role), [pageContext, session?.user?.role]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };

    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [onOpenChange]);

  useEffect(() => {
    if (!open) return;

    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 220);

    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open || !isMobile || variant === "full-page") return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow || "auto";
    };
  }, [open, isMobile]);

  // The chat stays on the newest text until the reader moves up, and follows again once they are back at the bottom.
  // "Moved up" is decided from what the reader did (wheel, touch, keys, scrollbar, a jump to an older message), never
  // from timers around our own scrolling: those took a slow smooth scroll for the reader's and stopped following
  // half-way (owner, 2026-12-03).
  const userScrolledUpRef = useRef(false);
  const prevMessageCountRef = useRef(0);
  const upIntentAtRef = useRef(0);
  const scrollbarHeldRef = useRef(false);
  // The scrolling box and its content are swapped as the layout changes (empty page, loading, a chat): the watchers
  // below are attached again whenever either one is a new element
  const [chatScrollEl, setChatScrollEl] = useState<HTMLDivElement | null>(null);
  const [chatContentEl, setChatContentEl] = useState<Element | null>(null);
  useEffect(() => {
    const element = chatScrollRef.current;
    const content = element?.firstElementChild ?? null;
    if (element !== chatScrollEl) setChatScrollEl(element);
    if (content !== chatContentEl) setChatContentEl(content);
  });

  // Straight to the bottom, with no animation ("instant" also overrides the box's smooth scrolling)
  const pinChatToBottom = useCallback(() => {
    const element = chatScrollRef.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: "instant" });
  }, []);

  useEffect(() => {
    const element = chatScrollEl;
    if (!element) return;
    const NEAR_BOTTOM = 24;
    const INTENT_MS = 400;
    let lastTop = element.scrollTop;
    // Where the reader's last scroll left the view, measured from the bottom
    let lastDistance = element.scrollHeight - element.scrollTop - element.clientHeight;
    const setUp = (up: boolean) => {
      if (userScrolledUpRef.current === up) return;
      userScrolledUpRef.current = up;
      setShowScrollButton(up);
    };
    const upIntended = () => scrollbarHeldRef.current || performance.now() - upIntentAtRef.current < INTENT_MS;

    const handleScroll = () => {
      const top = element.scrollTop;
      const distanceFromBottom = element.scrollHeight - top - element.clientHeight;
      if (top < lastTop - 0.5) {
        // Moving up: the reader's own doing, or a jump to an older message. (Content getting shorter also lowers the
        // position, but leaves the view at the bottom, so it does not count.)
        if (distanceFromBottom > NEAR_BOTTOM || upIntended()) setUp(true);
      } else if (distanceFromBottom <= NEAR_BOTTOM) {
        setUp(false);
      }
      lastTop = top;
      lastDistance = distanceFromBottom;
    };
    const noteUpIntent = () => { if (element.scrollTop > 0) upIntentAtRef.current = performance.now(); };
    const handleWheel = (e: WheelEvent) => { if (e.deltaY < 0) noteUpIntent(); };
    let touchY: number | null = null;
    const handleTouchStart = (e: TouchEvent) => { touchY = e.touches[0]?.clientY ?? null; };
    const handleTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY;
      if (y == null) return;
      if (touchY != null && y > touchY + 2) noteUpIntent();
      touchY = y;
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "Home" || (e.key === " " && e.shiftKey)) noteUpIntent();
    };
    // A press on the box itself (not on anything inside it) is a press on its scrollbar
    const handlePointerDown = (e: PointerEvent) => { if (e.target === element) scrollbarHeldRef.current = true; };
    const handlePointerUp = () => {
      if (!scrollbarHeldRef.current) return;
      scrollbarHeldRef.current = false;
      const distanceFromBottom = element.scrollHeight - element.scrollTop - element.clientHeight;
      setUp(distanceFromBottom > NEAR_BOTTOM);
    };

    // Follow anything that changes the height: streamed text, steps opening and closing, pictures loading, the
    // message box growing. Not while the reader has moved up, or is in the middle of moving up.
    const follow = () => {
      if (upIntended()) return;
      // A small nudge that ended at the bottom is not "moved up": keep following
      if (userScrolledUpRef.current && lastDistance <= NEAR_BOTTOM) setUp(false);
      if (userScrolledUpRef.current) return;
      pinChatToBottom();
    };
    const sizeWatcher = new ResizeObserver(follow);
    sizeWatcher.observe(element);
    if (chatContentEl) sizeWatcher.observe(chatContentEl);

    element.addEventListener("scroll", handleScroll, { passive: true });
    element.addEventListener("wheel", handleWheel, { passive: true });
    element.addEventListener("touchstart", handleTouchStart, { passive: true });
    element.addEventListener("touchmove", handleTouchMove, { passive: true });
    element.addEventListener("keydown", handleKeyDown);
    element.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    follow();
    return () => {
      sizeWatcher.disconnect();
      element.removeEventListener("scroll", handleScroll);
      element.removeEventListener("wheel", handleWheel);
      element.removeEventListener("touchstart", handleTouchStart);
      element.removeEventListener("touchmove", handleTouchMove);
      element.removeEventListener("keydown", handleKeyDown);
      element.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      scrollbarHeldRef.current = false;
    };
  }, [chatScrollEl, chatContentEl, pinChatToBottom]);

  // Another chat being loaded starts at its newest message, whatever the reader did in the chat before it
  useEffect(() => {
    if (!isLoadingChat) return;
    userScrolledUpRef.current = false;
    setShowScrollButton(false);
  }, [isLoadingChat]);

  // A message the user just sent always brings the view down to it; an answer only when the reader has not moved up
  useEffect(() => {
    if (!open) return;
    const currentCount = messages.length;
    const isNewMessage = currentCount > prevMessageCountRef.current;
    prevMessageCountRef.current = currentCount;
    if (isNewMessage && messages[currentCount - 1]?.role === "user") {
      userScrolledUpRef.current = false;
      upIntentAtRef.current = 0;
      setShowScrollButton(false);
    }
    if (!userScrolledUpRef.current) pinChatToBottom();
  }, [messages.length, thinking, open, pinChatToBottom]);

  // Voice mode: something the person just said brings the view down to it, as a sent message does (their spoken lines
  // are not in `messages`, so the rule above never saw them and the view stayed up once it had been moved; owner,
  // 2026-12-25). What Classgrid says follows only while the reader has not moved up.
  const spokenCount = voiceLines.reduce((n, l) => n + (l.who === "you" ? 1 : 0), 0);
  const prevSpokenCountRef = useRef(0);
  useEffect(() => {
    const more = spokenCount > prevSpokenCountRef.current;
    prevSpokenCountRef.current = spokenCount;
    if (!open || !more) return;
    userScrolledUpRef.current = false;
    upIntentAtRef.current = 0;
    setShowScrollButton(false);
    pinChatToBottom();
  }, [spokenCount, open, pinChatToBottom]);

  // Adaptive drain: reveals buffered stream text at a steady base pace, and speeds up
  // when a burst lands so the screen never trails the stream by more than ~CATCH_UP_MS.
  // Chunk size scales with elapsed time, so slow renders mean bigger chunks, not lag.
  useEffect(() => {
    const BASE_CHARS_PER_SEC = 400;
    const CATCH_UP_MS = 400;
    let lastTick = performance.now();

    const takeChunk = (buffer: string, elapsedMs: number) => {
      if (!buffer) return "";
      if (document.hidden) return buffer;
      const charsPerSec = Math.max(BASE_CHARS_PER_SEC, buffer.length / (CATCH_UP_MS / 1000));
      return buffer.slice(0, Math.max(1, Math.round((charsPerSec * elapsedMs) / 1000)));
    };

    const interval = setInterval(() => {
      const now = performance.now();
      const elapsedMs = now - lastTick;
      lastTick = now;

      const tokenChunk = takeChunk(tokenBufferRef.current, elapsedMs);
      const thoughtChunk = takeChunk(thoughtBufferRef.current, elapsedMs);
      tokenBufferRef.current = tokenBufferRef.current.slice(tokenChunk.length);
      thoughtBufferRef.current = thoughtBufferRef.current.slice(thoughtChunk.length);

      if (tokenChunk || thoughtChunk) {
        setMessages((prev) => {
          const lastMsg = prev[prev.length - 1];
          if (!lastMsg || lastMsg.role !== 'assistant') return prev;
          return [...prev.slice(0, -1), {
            ...lastMsg,
            ...(tokenChunk ? { content: (lastMsg.content || '') + tokenChunk, typing: true } : {}),
            ...(thoughtChunk ? { thought: (lastMsg.thought || '') + thoughtChunk } : {}),
          }];
        });
      }

      // When both buffers are empty and stream is done, mark typing as finished
      if (tokenBufferRef.current.length === 0 && thoughtBufferRef.current.length === 0 && wordTypingActiveRef.current) {
        // Reset the typing active ref so the queue engine can proceed
        wordTypingActiveRef.current = false;
      }
    }, 100);

    return () => clearInterval(interval);
  }, []);

  function createMessageId(prefix: string) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function wait(ms: number) {
    return new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  // Reveal is time-based (not per-character) so its total duration stays bounded
  // no matter how expensive each markdown render becomes in a long chat.
  function getRevealDurationMs(length: number) {
    return Math.min(2000, 400 + length * 1.5);
  }

  async function typeAssistantResponse(answer: string) {
    const runId = ++typingRunRef.current;

    setMessages((current) => {
      const last = current[current.length - 1];
      if (last && last.role === "assistant" && !last.content) {
        return current.map(m => m.id === last.id ? { ...m, typing: true } : m);
      }
      return [
        ...current,
        {
          id: createMessageId("assistant"),
          role: "assistant",
          content: "",
          createdAt: Date.now(),
          typing: true,
        },
      ];
    });

    const showText = (text: string) =>
      setMessages((current) => {
        const last = current[current.length - 1];
        if (!last || last.role !== "assistant") return current;
        return [...current.slice(0, -1), { ...last, content: text }];
      });

    if (prefersReducedMotion || document.hidden) {
      showText(answer);
    } else {
      const duration = getRevealDurationMs(answer.length);
      const start = performance.now();
      let shown = 0;

      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          if (runId !== typingRunRef.current) return resolve();

          let target = Math.ceil(answer.length * Math.min(1, (now - start) / duration));
          if (target < answer.length) {
            const nextSpace = answer.indexOf(" ", target);
            target = nextSpace === -1 ? answer.length : nextSpace + 1;
          }
          if (target > shown) {
            shown = target;
            showText(answer.slice(0, shown));
          }

          if (shown >= answer.length) return resolve();
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }

    if (runId !== typingRunRef.current) return;

    setMessages((current) => {
      const last = current[current.length - 1];
      if (!last || last.role !== "assistant") return current;
      return current.map((message) =>
        message.id === last.id ? { ...message, typing: false } : message
      );
    });
  }

  useEffect(() => {
    askQuestionRef.current = askQuestion;
  }, [askQuestion]);

  // A message from the website (chat.classgrid.in/c/studio?q=<text>&send=1, kept across a login: lib/pendingSend.ts)
  // is sent to the AI by itself, once, in Studio's new chat. (This runs after the line above has set askQuestionRef.)
  useEffect(() => {
    if (!isStudio || variant !== "full-page" || routeSessionId) return;
    const text = takePendingSend();
    if (text) askQuestionRef.current?.(text);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Session-to-session messaging (desktop app / Classgrid Code; nothing happens on the website). What happens to a
  // message, an answer or a notice is decided in lib/peerTurns.ts (tested: server/tests/peer-turns.test.mjs); this
  // screen gives it its turn, its state and its chat.
  const peerMe = useRef<symbol>(Symbol("peer-panel"));
  const [peerPending, setPeerPending] = useState(0);
  const peerMessagesRef = useRef<ChatMessage[]>([]);
  peerMessagesRef.current = messages;
  const chatEndedRef = useRef(chatEnded);
  chatEndedRef.current = chatEnded;
  const peerTurnsRef = useRef<ReturnType<typeof createPeerTurns> | null>(null);
  if (!peerTurnsRef.current) {
    peerTurnsRef.current = createPeerTurns({
      prompt: peerPrompt,
      // (an ended chat takes no turn: the sender is told at once instead of waiting for an answer that never comes)
      ask: (prompt, m) => {
        if (chatEndedRef.current || !askQuestionRef.current) return false;
        if (submittingNowRef.current) return "busy";
        void askQuestionRef.current(prompt, { hidden: true, meta: { peer: { from: m.from, messageId: m.id } } });
        return true;
      },
      isActive: () => peerPanels[peerPanels.length - 1] === peerMe.current,
      reportStatus: (status, force) => reportSessionStatus(status, force),
      markRead: markPeerRead,
      inboxNow: peerInboxNow,
      sendAnswer: sendPeerAnswer,
      answerFor: (messageId) => {
        const list = peerMessagesRef.current;
        const at = list.findIndex((x) => x.role === "user" && x.meta?.peer?.messageId === messageId);
        const answer = at >= 0 ? list.slice(at + 1).find((x) => x.role === "assistant") : undefined;
        if (!answer) return null;
        const answeredItself = (answer.steps || []).some((st: any) => st?.tool === "message_classgrid_session" && /^Delivered to /.test(String(st?.result || "")));
        return { text: String(answer.content || ""), answeredItself };
      },
      onPending: setPeerPending,
    });
  }
  useEffect(() => {
    const me = peerMe.current;
    const turns = peerTurnsRef.current!;
    peerPanels.push(me);
    const off = subscribePeers((m) => turns.onMessage(m), () => {});
    // (the real state again every few seconds, and what is left in the inbox: lib/peerTurns.ts tick)
    const tick = setInterval(() => turns.tick(), PEER_TICK_MS);
    return () => { off(); clearInterval(tick); const i = peerPanels.indexOf(me); if (i >= 0) peerPanels.splice(i, 1); };
  }, []);
  useEffect(() => () => peerTurnsRef.current?.dispose(), []);
  // A turn starts (busy) or ends (idle: finished, failed or stopped)
  useEffect(() => {
    peerTurnsRef.current?.turnState(submitting);
  }, [submitting]);

  // Whatever way a chat was opened (refresh restore, sidebar, link), read whether it has ended.
  useEffect(() => {
    if (!sessionId || readOnly) return;
    let cancelled = false;
    const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in")
      : "";
    fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${sessionId}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.session) {
          setChatEnded(data.session.ended
            ? { reason: data.session.end_reason ?? null, canReopen: data.session.end_reason === "user_requested" }
            : null);
        }
        setEndedCheckedFor(sessionId);
      })
      .catch(() => { if (!cancelled) setEndedCheckedFor(sessionId); });
    return () => { cancelled = true; };
  }, [sessionId, readOnly]);

  // An ended chat takes no queued messages: drop them so they don't fire one by one.
  useEffect(() => {
    if (!chatEnded) return;
    setMessageQueue([]);
        setSentNotes([]);
    setPriorityMessage(null);
  }, [chatEnded]);

  // Keep the ended-chats list in step with what the server confirmed for this chat.
  useEffect(() => {
    if (!sessionId || endedCheckedFor !== sessionId) return;
    rememberEndedChat(sessionId, chatEnded ? chatEnded.reason : undefined);
  }, [sessionId, endedCheckedFor, chatEnded]);
  const cachedEnded = sessionId ? readEndedChats() : {};
  const endedView = chatEnded ?? (sessionId && sessionId in cachedEnded ? { reason: cachedEnded[sessionId], canReopen: false } : null);

  // "Start a new chat" on the Chat ended card: same as the sidebar's New Chat.
  function handleEndedNewChat() {
    const parts = window.location.pathname.split("/");
    // Agent mode (/agent/<chat>) or Project Mode (/project/<chat>): drop the ended chat from the address, so the
    // new chat stays in the same mode (and in the open project)
    const agentIndex = parts.indexOf("project") !== -1 ? parts.indexOf("project") : parts.indexOf("studio") !== -1 ? parts.indexOf("studio") : parts.indexOf("agent");
    if (agentIndex !== -1 && parts.length > agentIndex + 1) {
      window.history.pushState({}, "", parts.slice(0, agentIndex + 1).join("/"));
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
    window.dispatchEvent(new Event("agent:new-chat"));
  }

  // "Send feedback" on the Chat ended card: the same thumbs-down feedback as on a reply.
  async function submitEndedFeedback(text: string, files: File[]) {
    setEndedFeedbackSubmitting(true);
    try {
      const fileUrls: string[] = [];
      for (const file of files) {
        const result = await getPresignedUrlForAskAiFile(file.name, file.type, file.size);
        if (result.error) {
          toast.error(`Failed to get upload URL for ${file.name}`);
          continue;
        }
        if (result.uploadUrl !== "mock") {
          await putToUploadLink(result, file, file.type);
        }
        fileUrls.push(result.publicUrl);
      }
      const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
      const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
        ? import.meta.env.VITE_API_URL || "https://api.classgrid.in"
        : "";
      const token = localStorage.getItem("token");
      await fetchWithRescue(`${endpointPrefix}/api/ai/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { "Authorization": `Bearer ${token}` } : {}) },
        body: JSON.stringify({ messageId: lastAssistant?.id || sessionId, type: "negative", text, fileUrl: fileUrls.length > 0 ? fileUrls.join(",") : null })
      });
      toast.success("Feedback submitted. Thank you!");
      setEndedFeedbackOpen(false);
    } catch (err: any) {
      toast.error(err.message || "Failed to submit feedback");
    } finally {
      setEndedFeedbackSubmitting(false);
    }
  }

  async function handleReopenChat() {
    if (!sessionId) return;
    try {
      const endpointPrefix = typeof import.meta !== "undefined" && import.meta.env
        ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in")
        : "";
      const res = await fetchWithRescue(`${endpointPrefix}/api/ai/sessions/${sessionId}/reopen`, { method: "POST", credentials: "include" });
      if (res.ok) setChatEnded(null);
    } catch (_) {
      // keep the card; the user can start a new chat instead
    }
  }

  // (saidBefore: messages sent while the last answer worked that the AI did not get to. They go with this one, each
  // drawn and saved as its own message in front of it; lib/followUpParts.ts waitedMessages)
  // (files / pasted: a queued or waited message's own files and pasted text, sent with it; the chat box's are left
  // alone, they belong to what the person is writing now. Before 2026-11-27 a queued message went out without them.)
  async function askQuestion(question: string, options?: { hidden?: boolean; isEdit?: boolean; explicitSessionId?: string | null; codeNotes?: CodeNote[]; meta?: ChatMessage["meta"]; saidBefore?: string[]; files?: NoteFile[]; pasted?: string[]; keepDraft?: boolean }) {
    if (chatEnded) { setSubmitting(false); return; } // ended chats take no new messages
    // Desktop app: a chat another account on this computer had goes on under this account. Its messages are
    // copied into a new chat of this account first, then the message is sent there (the AI has the whole chat)
    if (otherCopy && !sessionId && !isIncognito && options?.explicitSessionId === undefined) {
      const from = otherCopy;
      const gen = chatGenRef.current;
      setSubmitting(true);
      let newId: string;
      try {
        newId = await continueChatCopy(from, from.messages);
      } catch (err: any) {
        if (chatGenRef.current === gen) { setSubmitting(false); toast.error(err?.message || "Couldn't continue this chat. Please try again."); }
        return;
      }
      if (chatGenRef.current !== gen) return; // the user opened another chat meanwhile (the new chat is in the list)
      setOtherCopy(null);
      setSessionId(newId);
      setEndedCheckedFor(newId);
      window.dispatchEvent(new CustomEvent("agent:session-created", { detail: { id: newId, title: from.title } }));
      window.dispatchEvent(new Event("agent:refresh-sessions"));
      return askQuestion(question, { ...options, explicitSessionId: newId });
    }
    const workStartedAt = Date.now(); // for the "Worked for X sec" summary of this reply
    const myGen = chatGenRef.current;
    const isStale = () => chatGenRef.current !== myGen; // the user moved to another chat
    const myReply = ++replySeqRef.current;
    const superseded = () => replySeqRef.current !== myReply; // a newer message was sent in this chat
    if (!options?.hidden) {
      retryCountRef.current = 0;
    }
    let displayQuestion = question.trim();
    let apiQuestion = question.trim();
    const isDocsContextActive = pageContext?.path?.startsWith("/docs") && pageContext.path !== lastSentDocsPath;

    // A hidden message (Mastero's card telling the AI what the user picked, a login done...) is for the AI only: what the
    // user is typing, their files and pasted text stay in the chat box for their own next message
    const hiddenSend = !!options?.hidden;
    const ownFiles = options?.files !== undefined || options?.pasted !== undefined;
    const sentPasted = hiddenSend ? [] : ownFiles ? (options?.pasted || []) : pastedTexts;
    // Only send files that uploaded
    const filesToUpload = hiddenSend ? [] : ownFiles
      ? (options?.files || []).filter((f) => f.url).map((f) => ({ name: f.name, url: f.url, mimeType: f.mimeType || "", size: 0 }))
      : attachedFiles
      .filter(f => f.status === "done" && f.url)
      .map(f => ({
        name: f.name,
        url: f.url!,
        mimeType: f.type,
        size: f.size,
      }));
    // Desktop app pictures sent inline: kept on this computer, so the chat still shows them once the server's copy
    // (which has only a placeholder) comes back
    filesToUpload.forEach(f => { if (f.url.startsWith("data:image/")) void keepLocalImage(f.url); });

    // Studio: comments and quotes on code go to the AI as plain text; the chat shows them as chips
    const sentCodeNotes = options?.codeNotes || [];
    if (sentCodeNotes.length > 0) {
      apiQuestion = apiQuestion ? `${apiQuestion}\n\n${codeNotesText(sentCodeNotes)}` : codeNotesText(sentCodeNotes);
    }

    if (!apiQuestion && !isDocsContextActive && filesToUpload.length === 0 && sentPasted.length === 0) return;

    // A live voice talk is on and the person sent this from the chat box (typed words, files, an @app, a / command):
    // the talking model is told what was sent, and says so when its answer has finished (owner, 2026-12-25: "I sent
    // two PDF... it is not speaking. I need to always say it got finished"). Only tells the voice line; nothing drawn.
    if (!hiddenSend) {
      const sentWith = [
        filesToUpload.length ? `${filesToUpload.length === 1 ? "file" : "files"}: ${filesToUpload.map((f) => f.name).slice(0, 6).join(", ")}` : "",
        sentPasted.length ? `${sentPasted.length} pasted text${sentPasted.length === 1 ? "" : "s"}` : "",
      ].filter(Boolean).join("; ");
      voice.typed(`a message the user sent from the chat box, not spoken${displayQuestion ? `: ${displayQuestion.slice(0, 300)}` : ""}${sentWith ? ` (with ${sentWith})` : ""}`);
    }

    if (sentPasted.length > 0) {
      apiQuestion = `${apiQuestion}\n\n${sentPasted.map((pt, i) => `[PASTED TEXT ${i + 1}]:\n${pt}`).join("\n\n")}`;
    }

    // Studio: a live doc is open beside the chat. The AI is told which one ("this doc" means it); the chat shows it
    // as a small chip on the message. (A hidden message, and one that already names a doc, go as they are.)
    const besideDoc: OpenDoc | null = isStudio && !hiddenSend && apiQuestion && !/chat\.classgrid\.in\/(?:docs|p)\//.test(apiQuestion) ? getOpenDoc() : null;
    if (besideDoc) apiQuestion = `${apiQuestion}\n\n${docContextLine(besideDoc)}`;

    if (isDocsContextActive && pageContext?.path && filesToUpload.length === 0) {
      const docsUrl = `https://classgrid.in${pageContext.path}`;
      setLastSentDocsPath(pageContext.path);

      if (!apiQuestion) {
        apiQuestion = `Explain this page: ${pageContext.title || "Documentation"} (${docsUrl})`;
      } else {
        apiQuestion = `${apiQuestion}\n\n*(Context: ${docsUrl})*`;
      }
    }

    // If user only attached files with no text, set a default question
    if (!displayQuestion && filesToUpload.length > 0 && sentCodeNotes.length === 0) {
      displayQuestion = ""; // Leave UI blank so only the image renders
      apiQuestion = "Please analyze the attached file(s).";
    }

    setError("");
    if (!hiddenSend && !options?.keepDraft) {
      clearTyped();
      // (a queued or waited message brought its own files: the box's files are the next message's)
      if (!ownFiles) {
        setAttachedFiles([]);
        setPastedTexts([]);
        localStorage.removeItem("askAiDraftFiles");
        localStorage.removeItem("askAiDraftPastedTexts");
      }
      localStorage.removeItem("askAiDraftInput");
      localStorage.removeItem("askAiDraftContext");
    }

    // CLEAR BUFFERS SO OLD STREAM DOESN'T BLEED IN
    tokenBufferRef.current = "";
    thoughtBufferRef.current = "";
    wordTypingActiveRef.current = false;

    setSubmitting(true);
    setThinking(true);
    setThinkingLabel("Thinking");
    const requestStartTime = Date.now(); // Track when we start thinking
    userScrolledUpRef.current = false; // Reset scroll lock for new question
    setIsExpandedBox(false); // Close expanded box on submit

    const uploadedAttachments: AiAttachment[] = filesToUpload;

    const pastedTextAttachments: AiAttachment[] = sentPasted.map((pt, i) => ({
      name: sentPasted.length > 1 ? `Pasted text ${i + 1}.txt` : `Pasted text.txt`,
      url: "",
      mimeType: "text/plain",
      size: new Blob([pt]).size,
      content: pt
    }));

    const allAttachments = [...uploadedAttachments, ...pastedTextAttachments];

    // Record file sends for rate limiting (only counts when actually sent, not uploaded)
    if (uploadedAttachments.length > 0) {
      recordAiFilesSent(uploadedAttachments.length).catch(console.error);
    }

    // We no longer append [Attached file: ...] to apiQuestion here,
    // the backend automatically parses body.fileUrls and handles it!

    const sentContextUrl = isDocsContextActive && pageContext?.path
      ? `https://classgrid.in${pageContext.path}`
      : undefined;
    const sentContextTitle = isDocsContextActive && pageContext?.title
      ? pageContext.title
      : undefined;

    const userMsgId = createMessageId("user");
    const nextMessages: ChatMessage[] = [
      ...messages,
      // (each earlier message is its own bubble, in the order it was sent)
      ...(options?.saidBefore || []).map((text): ChatMessage => ({ id: createMessageId("user"), role: "user", content: text, createdAt: Date.now() })),
      {
        id: userMsgId,
        role: "user",
        content: displayQuestion,
        createdAt: Date.now(),
        contextUrl: sentContextUrl,
        contextTitle: sentContextTitle,
        attachments: allAttachments.length > 0 ? allAttachments : undefined,
        hidden: options?.hidden,
        meta: options?.meta,
        codeNotes: sentCodeNotes.length > 0 ? sentCodeNotes.map(toChip) : undefined,
        besideDoc: besideDoc || undefined,
      },
      {
        id: createMessageId("assistant"),
        role: "assistant",
        content: "",
        createdAt: Date.now(),
      },
    ];

    setMessages(nextMessages);

    // Auto-open the Agent sidebar when the user sends their first question
    if (messages.length === 0) {
      window.dispatchEvent(new Event("agent:auto-open-sidebar"));
    }

    // BACKGROUND SUMMARY GENERATOR FOR TOC (Delayed to prevent rate limits)
    if (displayQuestion.length > 25) {
      setTimeout(() => {
        console.log("firing background summary fetch for message:", userMsgId);
        const endpoint = typeof import.meta !== "undefined" && import.meta.env
          ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in") + "/api/ai/ask"
          : "/api/ai/ask";
        fetchWithRescue(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            purpose: "message_summary",
            question: `Create a 3 to 5 word summary title for this message. Output ONLY the raw words, no quotes, no preambles: ${displayQuestion}`,
            history: [{ role: "system", content: "You are a title generator. Output only a short title, without quotes." }],
            isIncognito: true
          })
        })
          .then(async (res) => {
            console.log("background summary fetch response status:", res.status);
            const contentType = res.headers.get("content-type") || "";
            if (contentType.includes("text/event-stream") && res.body) {
              const reader = res.body.getReader();
              const decoder = new TextDecoder();
              let buffer = "";
              let finalAnswer = "";
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const parts = buffer.split("\n\n");
                buffer = parts.pop() || "";
                for (const part of parts) {
                  const dataMatch = part.match(/^data:\s*(.+)$/m);
                  if (dataMatch) {
                    try {
                      const event = JSON.parse(dataMatch[1]);
                      if (event.type === "answer") {
                        finalAnswer = event.answer;
                        console.log("background summary parsed final answer:", finalAnswer);
                      }
                    } catch (_) { }
                  }
                }
              }
              if (finalAnswer) {
                console.log("updating state with tocSummary:", finalAnswer);
                const safeAnswer = typeof finalAnswer === 'string' ? finalAnswer : String(finalAnswer || '');
                setMessages(prev => prev.map(m => m.id === userMsgId ? { ...m, tocSummary: safeAnswer.trim().replace(/^["']|["']$/g, '') } : m));
              } else {
                console.log("background summary finished but finalAnswer was empty");
              }
            } else {
              console.log("background summary response was not event-stream", contentType);
            }
          })
          .catch(err => console.error("background summary fetch failed:", err));
      }, 2000);
    }

    let wasTerminated = false;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const replySession = (options && options.explicitSessionId !== undefined) ? options.explicitSessionId : sessionId;
    if (replySession) {
      const old = runningRepliesRef.current.get(replySession);
      if (old && old.gen !== myGen) old.controller.abort(); // a reply the app let go of, still running for this chat
      runningRepliesRef.current.set(replySession, { controller, gen: myGen });
      // (the chat goes to the top of the list at once; a new chat is added there by session_info)
      if (!isIncognito) touchChat(replySession);
    }

    // --- INTERCEPT @Create image ---
    if (apiQuestion.trim().startsWith("@Create image")) {
      const prompt = apiQuestion.replace("@Create image", "").trim() || "A beautiful image";

      // Update assistant message to QUEUED state
      setMessages(prev => {
        const lastMsg = prev[prev.length - 1];
        if (!lastMsg || lastMsg.role !== "assistant") return prev;
        return [
          ...prev.slice(0, -1),
          { ...lastMsg, content: `[IMAGE_GENERATION_QUEUED: ${prompt}]` }
        ];
      });

      try {
        const endpoint = typeof import.meta !== "undefined" && import.meta.env
          ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in") + "/api/ai/generate-image"
          : "/api/ai/generate-image";

        const res = await fetchWithRescue(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            prompt,
            sessionId: sessionId ?? undefined,
            userEmail: session?.user?.email ?? undefined,
            isIncognito: isIncognito
          })
        });

        if (!res.ok) {
          let errorMsg = "Failed to generate image";
          let limitReached = false;
          try {
            const errData = await res.json();
            if (errData.error) errorMsg = errData.error;
            limitReached = errData.code === "IMAGE_LIMIT_REACHED";
            if (errData.error === "ai_quota_exceeded" && errData.resetDate) {
              errorMsg = `ai_quota_exceeded|${errData.resetDate}`;
              limitReached = true;
            }
          } catch (e) { }
          if (limitReached) {
            // Weekly image limit used up: say so plainly instead of showing a failed-image card
            setMessages(prev => {
              const lastMsg = prev[prev.length - 1];
              if (!lastMsg || lastMsg.role !== "assistant") return prev;
              return [...prev.slice(0, -1), { ...lastMsg, content: errorMsg }];
            });
            return;
          }
          console.error("Backend returned 500 error:", errorMsg);
          throw new Error(errorMsg);
        }

        const data = await res.json();

        if (data.sessionId && !sessionId) {
          setSessionId(data.sessionId);
          setEndedCheckedFor(data.sessionId);
          
          if (variant === "full-page") {
            const pathParts = window.location.pathname.split('/');
            const agentIndex = pathParts.indexOf('agent') !== -1 ? pathParts.indexOf('agent') : pathParts.indexOf('studio');
            // If we are in superadmin context but 'studio' is not in path, default to /superadmin/studio (Studio is the
            // one mode: Agent mode is merged into it; owner, 2026-12-03)
            const fallbackPath = window.location.pathname.includes('/superadmin') ? '/superadmin/studio' : '/c/studio';
            const baseAgentPath = agentIndex !== -1 ? pathParts.slice(0, agentIndex + 1).join('/') : fallbackPath;
            
            window.history.pushState({}, "", `${baseAgentPath}?session=${data.sessionId}`);
          }
          window.dispatchEvent(new Event("agent:refresh-sessions"));
        }

        // Preload the image before switching from QUEUED animation to COMPLETE.
        // This keeps the existing loading animation visible until the image is ready,
        // preventing a black box or broken image flash.
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => resolve();
          img.onerror = () => resolve(); // Still show the URL even if preload fails
          img.src = data.imageUrl;
          // Safety timeout: don't wait more than 60 seconds
          setTimeout(() => resolve(), 60000);
        });

        setMessages(prev => {
          const lastMsg = prev[prev.length - 1];
          return [
            ...prev.slice(0, -1),
            // Use | as separator because prompts can contain colons (e.g. 16:9)
            { ...lastMsg, content: `[IMAGE_GENERATION_COMPLETE: ${prompt} | ${data.imageUrl}]` }
          ];
        });
      } catch (err) {
        console.error("Image generation failed", err);
        setMessages(prev => {
          const lastMsg = prev[prev.length - 1];
          return [
            ...prev.slice(0, -1),
            { ...lastMsg, content: `[IMAGE_GENERATION_ERROR: ${prompt}]` }
          ];
        });
      } finally {
        setSubmitting(false);
        setThinking(false);
      }
      return; // Exit early!
    }

    // Desktop app: the chat whose copy on this computer is updated when this answer finishes (never incognito)
    let keepChatId: string | null = isIncognito ? null : replySession || null;
    // Desktop app / Classgrid Code: this answer's id on the server (turn_info) and the tool steps this app is waiting
    // on while it drives the loop (both cleared when the answer ends, see finally)
    let myTurnId: string | null = null;
    let mySayId: string | null = null; // (the website: this answer's id for a message sent while it works)
    const toolDoneWaiters = new Map<string, () => void>();
    try {
      const endpoint = typeof import.meta !== "undefined" && import.meta.env
        ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in") + "/api/ai/ask"
        : "/api/ai/ask";
      // Desktop app and Classgrid Code: a step the AI wants on this computer comes down this answer's own stream as
      // pc_tool_call, runs here through the app's runner, and its reply goes back over HTTP to the same server turn
      // (owner, 2026-11-09: no separate socket between the AI and the terminal; the result can't be lost on the way)
      const canRunPcTools = typeof (window as any).classgridDesktop?.runTool === "function";
      const apiBase = endpoint.replace(/\/api\/ai\/ask$/, "");
      const runPcToolCall = async (ev: any) => {
        let reply: any;
        // (a command: its box can offer "Run in background" while it runs, lib/runningCommands.ts; `call` names it)
        commandStarted(String(ev.id), String(ev.tool || ""), ev.args);
        try {
          // peer: unread messages from other Classgrid sessions may come back after this step (the host adds them and
          // marks them read): only for the answer on this screen, and never for a helper's step (ev.helper, from the server)
          reply = await (window as any).classgridDesktop.runTool({ tool: ev.tool, args: ev.args || {}, root: ev.root, chat: ev.chat, checkpoint: ev.checkpoint, call: String(ev.id), peer: !ev.helper && peerPanels[peerPanels.length - 1] === peerMe.current });
        } catch (e: any) {
          reply = { text: `Error: ${e?.message || e}` };
        } finally {
          commandEnded(String(ev.id));
        }
        if (!reply || typeof reply !== "object") reply = { text: String(reply ?? "") };
        // The reply is posted until it gets through (a short internet drop must not lose a finished step)
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            const r = await fetchWithRescue(`${apiBase}/api/ai/pc-tool-result`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify({ id: ev.id, reply }),
            });
            if (r.ok || r.status === 400 || r.status === 404) return;
          } catch { /* try again */ }
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        }
      };
      // The app drives the AI's loop (local loop): after each model round the server hands over the tool calls the
      // model asked for (round_end); this app says which run, in what order (run), and closes the round (round_done).
      // Steps on this computer then run here (pc_tool_call above); online tools run on the server. A command is
      // posted until it gets through, so a short internet drop never loses the loop.
      const postTurnCmd = async (cmd: any): Promise<boolean> => {
        const turnId = activeTurnIdRef.current;
        if (!turnId) return false;
        for (let attempt = 0; attempt < 6; attempt++) {
          try {
            const r = await fetchWithRescue(`${apiBase}/api/ai/turn/${turnId}/cmd`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify(cmd),
            });
            if (r.ok) return true;
            if (r.status === 404 || r.status === 400) return false; // the answer or the round is gone
          } catch { /* offline: try again */ }
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
        return false;
      };
      const driveRound = async (ev: any) => {
        const roundId = Number(ev.roundId);
        const calls: any[] = Array.isArray(ev.calls) ? ev.calls : [];
        for (const call of calls) {
          if (!activeTurnIdRef.current) return;
          const key = `${roundId}:${call.id}`;
          const done = new Promise<void>((resolve) => toolDoneWaiters.set(key, resolve));
          const sent = await postTurnCmd({ type: "run", roundId, id: call.id });
          if (!sent) { toolDoneWaiters.delete(key); return; }
          await done;
        }
        await postTurnCmd({ type: "round_done", roundId });
      };
      // Desktop app / Classgrid Code: the editor notes (open file, cursor, selection, problems, terminal runs) go with
      // the message, so the server never asks this computer for them in front of the answer
      const editorContext: string | undefined = await (async () => {
        const get = (window as any).classgridDesktop?.editorContext;
        if (typeof get !== "function") return undefined;
        try {
          // (only a project chat has an editor; "{}" is sent as it is, so the server never asks this computer again)
          const parts = window.location.pathname.split("/");
          if (!(parts.includes("project") || parts.includes("studio"))) return undefined;
          const ctx = await Promise.race([get(), new Promise((r) => setTimeout(() => r(null), 400))]);
          return typeof ctx === "string" && ctx.trim().startsWith("{") ? ctx.slice(0, 40000) : undefined;
        } catch { return undefined; }
      })();
      // Desktop app / Classgrid Code: the AI's memory notes pack (MEMORY.md with this project's notes, the user's
      // rules, the folder) is made here on the computer and goes with the message, like Claude Code sends its memory
      // with every request; nothing is kept on the server and nothing is asked of it. The project's notes folder is
      // found on this computer by the project's id ("id:<last 6>", see desktop/aimemory.js).
      const memoryPackProject = (() => {
        try {
          const parts = window.location.pathname.split("/");
          if (!(parts.includes("project") || parts.includes("studio"))) return "";
          const id = sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open") || "";
          return id ? `id:${id.slice(-6)}` : "";
        } catch { return ""; }
      })();
      const memoryPack: string | undefined = await (async () => {
        const run = (window as any).classgridDesktop?.runTool;
        if (typeof run !== "function" || isIncognito) return undefined;
        try {
          const reply: any = await Promise.race([run({ tool: "memory", args: { action: "index", project: memoryPackProject } }), new Promise((r) => setTimeout(() => r(null), 400))]);
          const text = reply && typeof reply === "object" ? reply.text : null;
          return typeof text === "string" && text.trim().startsWith("{") ? text.slice(0, 60000) : undefined;
        } catch { return undefined; }
      })();
      // The request as sent, kept so the same answer can be asked for again after a server restart (resumeTurn)
      // A folder on this computer: this answer's changes are kept by the app under this id (Review / Reject / Undo)
      const localCheckpoint = canRunPcTools ? String(Date.now()) : undefined;
      let requestBodyText = "";
      requestBodyText = JSON.stringify({
          question: apiQuestion,
          saidBefore: options?.saidBefore?.length ? options.saidBefore : undefined,
          // The app runs the AI's steps on this computer itself (see runPcToolCall above) and drives the loop
          pcTools: canRunPcTools ? true : undefined,
          localLoop: canRunPcTools ? true : undefined,
          // The website: this answer takes a message sent while it works too ("Send immediately", lib/followUps.ts);
          // the server answers with say_ready and the id to post such a message to
          sayWhileWorking: canRunPcTools ? undefined : true,
          localCheckpoint,
          editorContext,
          memoryPack,
          memoryPackProject: memoryPack !== undefined ? memoryPackProject : undefined,
          selectedModel,
          userName: session?.user?.name ?? undefined,
          userEmail: session?.user?.email ?? undefined,
          userRole: session?.user?.role ?? undefined,
          isEdit: options?.isEdit,
          subdomain: typeof window !== "undefined" ? window.location.hostname : undefined,
          sessionId: (options && options.explicitSessionId !== undefined) ? (options.explicitSessionId ?? undefined) : (sessionId ?? undefined),
          isIncognito: isIncognito,
          // Desktop app, Studio: what the user ran and saw in their own terminal since their last message
          userTerminal: DESKTOP_STUDIO && isStudio ? (newTerminalOutput() || undefined) : undefined,
          // Which mode the user is in (Agent, Project or Studio), so the AI knows what the user can see and do
          appMode: (() => {
            const parts = window.location.pathname.split("/");
            // (Studio's Project page, /c/studio/project, is the code editor: "project", as Project Mode was)
            return parts.includes("project") ? "project" : parts.includes("studio") ? "studio" : "agent";
          })(),
          // A "/" command at the start of the message (Project Mode and Studio; /artifact and /docs in Agent mode too)
          command: (() => {
            const parts = window.location.pathname.split("/");
            const codeMode = parts.includes("studio") || parts.includes("project");
            return leadingSlashCommand(question, parts.includes("studio") && !parts.includes("project"), codeMode);
          })(),
          // How hard the AI thinks (model menu): Fast, Normal or Deep
          // (Low, Medium, High, Extra high, Max: low, none, high, xhigh, max)
          effort: effortOf(getThinkingLevel()),
          // Desktop app: what the user saved in their other Classgrid accounts on this computer
          computerMemory: otherAccountsMemory(),
          // Desktop app: the AI's own memory notes on this computer (MEMORY.md); the pack above already holds them
          memoryIndex: memoryPack !== undefined ? undefined : memoryNotesIndex(),
          // Desktop app: this computer's scrambled Windows ID (the free limit counts per computer)
          deviceId: (window as any).classgridDesktop?.deviceId || undefined,
          // Website or Classgrid desktop app, so the AI knows where the user is
          clientApp: (window as any).classgridDesktop?.isDesktop ? "desktop" : "web",
          // Studio, Project Mode and every desktop app chat: which actions ask the user first (the shield in the chat box)
          permissionMode: (() => {
            const parts = window.location.pathname.split("/");
            return parts.includes("studio") || parts.includes("project") || (window as any).classgridDesktop?.isDesktop ? permissionMode : undefined;
          })(),
          // Project Mode: the project open next to the chat (the backend links the chat to it)
          projectId: (() => {
            try {
              const parts = window.location.pathname.split("/");
              if (NO_AGENT_MODE && isIncognito && parts.includes("studio")) return undefined; // Studio's Incognito (desktop app and website), like Agent mode's: no project
              if (parts.includes("project")) return (sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open")) || undefined;
              if (parts.includes("studio")) return (sessionStorage.getItem("cg_project_open") || localStorage.getItem("cg_project_open")) || undefined; // Studio Mode: the same open project as Project Mode
              return undefined;
            } catch { return undefined; }
          })(),
          // Desktop app pictures sent inline go only in attachments (the server lists them in fileUrls itself), so
          // the request carries each picture once (and together they stay under INLINE_BUDGET_CHARS, see processFiles)
          fileUrls: uploadedAttachments.length > 0 ? uploadedAttachments.filter(a => !a.url.startsWith("data:")).map(a => a.url) : [],
          attachments: uploadedAttachments.length > 0 ? uploadedAttachments.map(a => ({ url: a.url, name: a.name, mimeType: a.mimeType })) : undefined,
          // (the chat history is NOT sent: the server owns it and ignores body.history; sending up to 500 messages of
          // 2,000 characters each put up to a megabyte in front of every message, seconds on a weak connection, 2026-11-10;
          // the page context and the user context went the same way: the server never read them)
      });
      // The body goes gzipped (15 KB -> about 4 KB: one network flight instead of several on a new connection); the
      // server's body parser inflates it. Where the browser can't gzip, the plain JSON goes.
      const gzippedBody = await gzipJson(requestBodyText);
      const response = await fetchWithRescue(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(gzippedBody !== requestBodyText ? { "Content-Encoding": "gzip" } : {}) },
        credentials: "include",
        signal: controller.signal,
        body: gzippedBody,
      });

      // Error responses (403 ban, 429 rate-limit) are still JSON
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        // Signed out on this device (it was removed in Devices or on the "too many devices" screen, or the sign-in
        // ended): say so, instead of "Unable to answer right now" (owner, 2026-11-29)
        if (response.status === 401) throw new Error("You're signed out on this device. Sign in again to keep chatting.");
        if (response.status === 403) {
          setIsTerminated(true);
          wasTerminated = true;
          if (payload?.bannedUntil) {
            setBannedUntil(new Date(payload.bannedUntil));
          }
        }
        throw new Error(
          typeof payload?.error === "string" && payload.error.trim().length > 0
            ? (payload.error === "ai_quota_exceeded" && payload.resetDate ? `${payload.error}|${payload.resetDate}` : payload.error)
            : "Unable to answer right now. Please try again."
        );
      } 

      // --- SSE STREAM READER ---
      const contentType = response.headers.get("content-type") || "";

      if (contentType.includes("text/event-stream") && response.body) {
        let reader: ReadableStreamDefaultReader<any> = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let finalPayload: any = null;
        let streamError: string | null = null;
        let chatEndedSeen = false;
        // The answer stopped because all AI usage is used up (free limit, granted and top-up credits): the limit card
        // is shown under it, with the reset time the server sends
        let limitEndedReset: string | null = null;
        let hasReceivedTokens = false;
        // Desktop app and Classgrid Code: an answer can be picked up again after an internet drop. The server names
        // it (turn_info) and keeps its events for a few minutes; the events seen so far are counted, so after a drop
        // the chat asks for the rest from that number and the answer goes on, like Claude Code's retry. Steps already
        // run on this computer are remembered by id so a replayed event never runs one twice.
        let turnId: string | null = null;
        let eventsSeen = 0;
        const handledPcCalls = new Set<string>();
        const resumedTurns = new Set<string>();
        // The server doesn't know this answer any more (it restarted): ask for the same answer again; its rounds saved
        // in Redis let it go on from where it was, like Claude Code retrying its request
        const resumeAfterRestart = async (): Promise<ReadableStreamDefaultReader<any> | null> => {
          if (!turnId || resumedTurns.has(turnId) || !requestBodyText) return null;
          resumedTurns.add(turnId);
          const oldTurn = turnId;
          try {
            const r = await fetchWithRescue(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              signal: controller.signal,
              body: JSON.stringify({ ...JSON.parse(requestBodyText), resumeTurn: oldTurn }),
            });
            if (!r.ok || !r.body || !(r.headers.get("content-type") || "").includes("text/event-stream")) return null;
            // A fresh answer stream: its own event numbering and its own id (turn_info)
            buffer = "";
            eventsSeen = 0;
            turnId = null;
            if (activeTurnIdRef.current === oldTurn) activeTurnIdRef.current = null;
            return r.body.getReader();
          } catch { return null; }
        };
        const reattach = async (): Promise<ReadableStreamDefaultReader<any> | null> => {
          if (!turnId) return null;
          for (let attempt = 0; attempt < 60 && !controller.signal.aborted; attempt++) {
            await new Promise((r) => setTimeout(r, Math.min(5000, 1000 * (attempt + 1))));
            if (controller.signal.aborted) return null;
            try {
              const r = await fetchWithRescue(`${apiBase}/api/ai/turn/${turnId}/events?from=${eventsSeen}`, { credentials: "include", signal: controller.signal });
              if (r.status === 403) return null;
              if (r.status === 404) return await resumeAfterRestart(); // the server restarted (or the answer is long gone)
              if (r.ok && r.body) { buffer = ""; return r.body.getReader(); }
            } catch { /* still offline: try again */ }
          }
          return null;
        };
        const readNext = async (): Promise<ReadableStreamReadResult<any>> => {
          for (;;) {
            try {
              const chunk = await reader.read();
              if (chunk.done && turnId && !finalPayload && !streamError && !chatEndedSeen) {
                // Cut off before the answer ended: come back for the rest
                const again = await reattach();
                if (again) { reader = again; continue; }
              }
              return chunk;
            } catch (e) {
              if (controller.signal.aborted || !turnId) throw e;
              const again = await reattach();
              if (!again) throw e;
              reader = again;
            }
          }
        };

        while (true) {
          const { done, value } = await readNext();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() || "";
          // Old chat's reply, or one a newer message replaced: received to the end (the server saves it), never shown
          // here. The events that drive the answer (its id, tool rounds, steps for this computer) are still handled,
          // so an answer keeps running when the user looks at another chat meanwhile.
          const stale = isStale() || superseded();

          for (const part of parts) {
            const dataMatch = part.match(/^data:\s*(.+)$/m);
            if (!dataMatch) continue;
            eventsSeen++;

            try {
              const event = JSON.parse(dataMatch[1]);
              const drivesAnswer = event.type === "turn_info" || event.type === "round_end" || event.type === "tool_done" || event.type === "pc_tool_call" || event.type === "local_loop";
              if (stale && !drivesAnswer) continue;
              if (event.type === "turn_info" && event.turnId) {
                turnId = String(event.turnId);
                myTurnId = turnId;
                activeTurnIdRef.current = turnId;
                // (messages sent while this answer was starting: posted now; the server takes each id once)
                for (const waitingNote of sentNotesRef.current) void sayToAnswer(apiBase, String(event.turnId), waitingNote);
              } else if (event.type === "say_ready" && event.sayId) {
                // The website: where a message sent while this answer works is posted (the ones sent while it was
                // starting go now; the server takes each id once)
                mySayId = String(event.sayId);
                activeSayIdRef.current = mySayId;
                for (const waitingNote of sentNotesRef.current) void sayToAnswer(apiBase, mySayId, waitingNote);
              } else if (event.type === "round_end") {
                // The model asked for tools: this app drives the round (which run, in what order)
                void driveRound(event);
              } else if (event.type === "tool_done") {
                const wake = toolDoneWaiters.get(`${Number(event.roundId)}:${event.id}`);
                if (wake) { toolDoneWaiters.delete(`${Number(event.roundId)}:${event.id}`); wake(); }
              } else if (event.type === "local_loop") {
                // (the server confirmed this app drives the loop; nothing to show)
              } else if (event.type === "status") {
                setThinkingLabel(
                  event.label === "searching" ? "Searching the web" :
                    event.label === "reading page" ? "Reading webpage" :
                      event.label === "reading image" ? "Reading image" :
                        event.label === "reading document" ? "Reading document" :
                          event.label === "analyzing" ? "Analyzing results" :
                            // (a chat being compacted, and what it freed: shown as the server says it, with its numbers)
                            /^Compact(ing|ed) /.test(String(event.label || "")) ? String(event.label) :
                              "Thinking"
                );
              } else if (event.type === "title_updated") {
                window.dispatchEvent(new Event("agent:refresh-sessions"));
              } else if (event.type === "session_info" && event.sessionId) {
                if (!sessionId) ownNewChatRef.current = event.sessionId; // (this chat's own first id: see ownNewChatRef)
                setSessionId(event.sessionId);
                setEndedCheckedFor(event.sessionId);
                if (isIncognito) {
                  saveIncognitoChat(messages, event.sessionId); // remembered at once, so closing right away still deletes it
                } else {
                  keepChatId = event.sessionId;
                  // An incognito chat never shows up in the sidebar
                  window.dispatchEvent(new CustomEvent("agent:session-created", { detail: { id: event.sessionId, title: voiceWorkTitle(question) } }));
                  window.dispatchEvent(new Event("agent:refresh-sessions"));
                  // The real title is made a few seconds after the first message: load the list again so it shows
                  // without a page refresh (the live title update covers this too when the socket is connected)
                  setTimeout(() => window.dispatchEvent(new Event("agent:refresh-sessions")), 8000);
                  setTimeout(() => window.dispatchEvent(new Event("agent:refresh-sessions")), 15000);
                }
              } else if (event.type === "answer") {
                finalPayload = event;
              } else if (event.type === "generated_image" && event.url) {
                // The image tool finished: show the picture now, at the top of the reply
                const marker = `[IMAGE_GENERATION_COMPLETE: ${String(event.prompt || "").replace(/[\]\n|]/g, " ")} | ${event.url}]\n\n`;
                setMessages((prev) => {
                  const lastMsg = prev[prev.length - 1];
                  if (!lastMsg || lastMsg.role !== "assistant") {
                    return [...prev, { id: createMessageId("assistant"), role: "assistant", content: marker, createdAt: Date.now(), typing: true }];
                  }
                  return [...prev.slice(0, -1), { ...lastMsg, content: marker + (lastMsg.content || "") }];
                });
              } else if (event.type === "token") {
                hasReceivedTokens = true;
                setThinking(false);
                // Buffer tokens for word-by-word typing (like sandbox simulation)
                tokenBufferRef.current += (event.token || "");
                wordTypingActiveRef.current = true;
                // Ensure an assistant message exists to receive the words
                setMessages((prev) => {
                  const lastMsg = prev[prev.length - 1];
                  if (!lastMsg || lastMsg.role !== "assistant") {
                    return [...prev, { id: createMessageId("assistant"), role: "assistant", content: "", createdAt: Date.now(), typing: true }];
                  }
                  if (!lastMsg.typing) {
                    return [...prev.slice(0, -1), { ...lastMsg, typing: true }];
                  }
                  return prev;
                });
              } else if (event.type === "thought") {
                const thoughtText = event.thought || event.content;
                if (thoughtText) {
                  // Buffer thoughts for word-by-word typing (like sandbox simulation)
                  thoughtBufferRef.current += thoughtText;
                  wordTypingActiveRef.current = true;
                  // Ensure an assistant message exists
                  setMessages((prev) => {
                    const lastMsg = prev[prev.length - 1];
                    if (!lastMsg || lastMsg.role !== "assistant") {
                      return [...prev, { id: createMessageId("assistant"), role: "assistant", content: "", createdAt: Date.now() }];
                    }
                    return prev;
                  });
                }
              } else if (event.type === "checkpoint") {
                // (the app's own id came back: this answer's copies are on this computer, the server has no snapshot)
                if (localCheckpoint && String(event.id) === localCheckpoint) markCheckpoint(localCheckpoint, { pc: true });
                // Project Mode: this answer's snapshot, for Review / Reject / Undo under the answer
                setMessages((prev) => {
                  const lastMsg = prev[prev.length - 1];
                  if (lastMsg && lastMsg.role === "assistant") return [...prev.slice(0, -1), { ...lastMsg, checkpoint: event.id }];
                  return [...prev, { id: createMessageId("assistant"), role: "assistant", content: "", createdAt: Date.now(), checkpoint: event.id }];
                });
              } else if (event.type === "pc_tool_call") {
                // A step for this computer: run it and post the reply, without holding up the stream (once per id,
                // even when the event comes again after a reconnect)
                if (canRunPcTools && event.id && !handledPcCalls.has(String(event.id))) {
                  handledPcCalls.add(String(event.id));
                  void runPcToolCall(event);
                }
              } else if (event.type === "file_update") {
                setSandboxFiles(prev => ({ ...prev, ...(event.files || {}) }));
              } else if (event.type === "plan_step_update") {
                // Track completed plan steps from backend SSE events
                const completedSteps = event.completedSteps || [];
                setCompletedPlanSteps((prev: string[]) => {
                  const updated = new Set([...prev, ...completedSteps]);
                  return Array.from(updated);
                });
                // Per-step status (running/done/failed); completed ids count as done unless stepStatus says otherwise
                setPlanStepStatus((prev) => {
                  const next = { ...prev };
                  completedSteps.forEach((id: string) => { next[id] = "done"; });
                  return { ...next, ...(event.stepStatus || {}) };
                });
              } else if (event.type === "tool_start") {
                announceAgentTool("start", event.tool, event.args);
                if (event.tool === "open_integration_panel") {
                  setIsAiHubOpen(true);
                }
                setMessages((prev) => {
                  let lastMsg = prev[prev.length - 1];
                  let targetPrev = prev;
                  if (!lastMsg || lastMsg.role !== "assistant") {
                    lastMsg = { id: createMessageId("assistant"), role: "assistant", content: "", createdAt: Date.now() };
                    targetPrev = [...prev, lastMsg];
                  }

                  const newStep: AgentStep = (event.tool === 'internal_thought' || event.tool === 'internal_thought_process')
                    ? { id: crypto.randomUUID(), type: 'thought', title: event.args?.title || 'Thought', details: event.args?.details || '', status: 'loading' }
                    : { id: crypto.randomUUID(), type: 'tool', tool: event.tool, args: event.args, status: 'loading', ...(typeof event.id === 'string' ? { call: event.id } : {}) };

                  return [
                    ...targetPrev.slice(0, -1),
                    { ...lastMsg, steps: [...(lastMsg.steps || []), newStep] }
                  ];
                });
              } else if (event.type === "tool_stage") {
                // A long tool says where it is (a video: preparing, recording, joining, uploading...): each stage is
                // a row under its step, with the server's own words (stepper/toolStages.ts)
                setMessages((prev) => {
                  const lastMsg = prev[prev.length - 1];
                  if (!lastMsg || lastMsg.role !== "assistant") return prev;
                  const steps = applyToolStage(lastMsg.steps, event);
                  return steps ? [...prev.slice(0, -1), { ...lastMsg, steps }] : prev;
                });
              } else if (event.type === "sources") {
                // Numbered web pages for [n] citations (the full list so far for this answer)
                setMessages((prev) => {
                  const lastMsg = prev[prev.length - 1];
                  if (!lastMsg || lastMsg.role !== "assistant" || !Array.isArray(event.sources)) return prev;
                  return [...prev.slice(0, -1), { ...lastMsg, sources: event.sources }];
                });
              } else if (event.type === "tool_result") {
                announceAgentTool("end", event.tool, undefined, event.result);
                setMessages((prev) => {
                  const lastMsg = prev[prev.length - 1];
                  if (!lastMsg || lastMsg.role !== "assistant" || !lastMsg.steps) return prev;

                  const stepIndex = [...lastMsg.steps].reverse().findIndex(s =>
                    (s.type === 'tool' && s.tool === event.tool && s.status === 'loading') ||
                    (s.type === 'thought' && (event.tool === 'internal_thought' || event.tool === 'internal_thought_process') && s.status === 'loading')
                  );

                  if (stepIndex === -1) return prev;

                  const actualIndex = lastMsg.steps.length - 1 - stepIndex;
                  const updatedSteps = [...lastMsg.steps];

                  const step = updatedSteps[actualIndex];
                  if (step.type === 'tool') {
                    const isError = event.result && typeof event.result === 'string' && (event.result.trim().startsWith('Error:') || event.result.trim().startsWith('ERROR:') || event.result.trim().startsWith('FAILED:'));
                    // (kept whole: steps read their result as data, and helper reports and messages from other
                    // sessions sit at its end, so a cut result broke them)
                    updatedSteps[actualIndex] = { ...step, status: isError ? 'error' : 'success', result: event.result };
                  } else if (step.type === 'thought') {
                    updatedSteps[actualIndex] = { ...step, status: 'success' };
                  }

                  return [
                    ...prev.slice(0, -1),
                    { ...lastMsg, steps: updatedSteps }
                  ];
                });
              } else if (event.type === "permission_request" && event.id) {
                // The agent waits for the user to allow an action (the card above the chat box)
                setPendingPermission({ id: String(event.id), tool: String(event.tool || ""), title: String(event.title || "Allow this?"), detail: event.detail ? String(event.detail) : undefined, label: event.label ? String(event.label) : undefined, onceOnly: event.onceOnly === true });
                notifyDesktop("The agent needs you to approve an action.", "needsYou");
              } else if (event.type === "permission_resolved" && event.id) {
                setPendingPermission((p) => (p && p.id === String(event.id) ? null : p));
              } else if (event.type === "helper_progress" && typeof event.helper === "number") {
                if (event.tool) {
                  helperToolRef.current[String(event.id)] = { tool: event.tool, args: event.args };
                  window.dispatchEvent(new CustomEvent("agent:tool", { detail: { phase: "start", tool: event.tool, args: event.args, helper: event.helper } }));
                } else if (event.id && typeof event.result === "string" && helperToolRef.current[String(event.id)]) {
                  const started = helperToolRef.current[String(event.id)];
                  delete helperToolRef.current[String(event.id)];
                  window.dispatchEvent(new CustomEvent("agent:tool", { detail: { phase: "end", ...started, result: event.result, helper: event.helper } }));
                }
                // Project Mode helpers working: each helper's reads/searches and its report as it is written
                setMessages((prev) => {
                  const lastMsg = prev[prev.length - 1];
                  if (!lastMsg || lastMsg.role !== "assistant" || !lastMsg.steps) return prev;
                  // The newest helpers step: helpers started with wait: false keep working after their step is done
                  const idx = lastMsg.steps.map((s) => s.type === 'tool' && s.tool === 'run_project_helpers').lastIndexOf(true);
                  const step = lastMsg.steps[idx];
                  if (!step || step.type !== 'tool') return prev;
                  const helpers = [...(step.helpers || [])];
                  const h = { state: 'waiting', actions: [] as { id: string, tool: string, args: any, result?: string, status: string }[], text: '', ...(helpers[event.helper] || {}) };
                  if (event.tool) h.actions = [...h.actions, { id: String(event.id), tool: event.tool, args: event.args, status: 'loading' }];
                  else if (event.id && typeof event.result === 'string') h.actions = h.actions.map((a) => (a.id === event.id ? { ...a, result: event.result, status: 'success' } : a));
                  else if (typeof event.thought === 'string') {
                    // Thinking goes between the helper's steps: add to the current thought, or start a new one after a step
                    const last = h.actions[h.actions.length - 1];
                    h.actions = last?.tool === '__thought'
                      ? [...h.actions.slice(0, -1), { ...last, result: (last.result || '') + event.thought }]
                      : [...h.actions, { id: `t${h.actions.length}`, tool: '__thought', args: null, result: event.thought, status: 'loading' }];
                  }
                  if (event.text) h.text += event.text;
                  if (event.state === 'restart') h.text = '';
                  else if (event.state) h.state = event.state;
                  helpers[event.helper] = h;
                  const updatedSteps = [...lastMsg.steps];
                  updatedSteps[idx] = { ...step, helpers };
                  return [...prev.slice(0, -1), { ...lastMsg, steps: updatedSteps }];
                });
              } else if (event.type === "user_note_read" && event.id) {
                // The AI has read a message sent while it worked: it leaves the waiting bubbles and becomes a step
                // of this answer at this place (drawn as the person's message there; the server saves the same step)
                const noteId = String(event.id);
                // (voice mode's own instruction to the working model: read, never drawn)
                if (voiceNoteIds.current.has(noteId)) continue;
                const noteStep: AgentStep = { id: `said-${noteId}`, type: 'tool', tool: USER_NOTE_TOOL, args: { message: String(event.text || ""), thoughtAt: typeof event.thoughtAt === "number" ? event.thoughtAt : undefined, ...(Array.isArray(event.files) && event.files.length ? { files: event.files } : {}), ...(Number(event.pasted) > 0 ? { pasted: Number(event.pasted) } : {}) }, result: "Read.", status: 'success' };
                setSentNotes((prev) => prev.filter((n) => n.id !== noteId));
                setMessages((prev) => {
                  const lastMsg = prev[prev.length - 1];
                  if (!lastMsg || lastMsg.role !== "assistant") return [...prev, { id: createMessageId("assistant"), role: "assistant", content: "", createdAt: Date.now(), steps: [noteStep] }];
                  if ((lastMsg.steps || []).some((s) => s.id === noteStep.id)) return prev;
                  return [...prev.slice(0, -1), { ...lastMsg, steps: [...(lastMsg.steps || []), noteStep] }];
                });
              } else if (event.type === "chat_ended") {
                chatEndedSeen = true;
                setChatEnded({ reason: event.reason ?? null, canReopen: !!event.canReopen });
                setMessageQueue([]);
        setSentNotes([]);
                setPriorityMessage(null);
              } else if (event.type === "limit_ended") {
                limitEndedReset = event.resetDate || new Date().toISOString();
                // (the Usage page shows the limit as used up at once, not its numbers from before this answer)
                queryClient.invalidateQueries({ queryKey: ["ai-plan-overview"] });
              } else if (event.type === "error") {
                streamError = event.error || "Unable to answer right now. Please try again.";
              }
            } catch (_) {
              // Skip malformed JSON chunks
            }
          }
        }

        if (isStale() || superseded()) return;

        if (chatEndedSeen && !finalPayload) {
          // The chat was already ended: nothing to show except the "Chat ended" card.
          setThinking(false);
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return last && last.role === "assistant" && !String(last.content || "").trim() ? prev.slice(0, -1) : prev;
          });
          return;
        }

        if (streamError) {
          // The chat on screen is another account's (the account was switched while it was open, and the message went
          // out before the panel found that out): it goes on under this account from its copy on this computer, and
          // the same message is sent there, like switching accounts in Claude Code (owner, 2026-11-19: the first
          // message after switching accounts in VS Code got "Unauthorized", the second went on)
          if (streamError.startsWith("Unauthorized. You do not have permission to view this chat") && replySession && keepsChatCopies() && !isIncognito && !options?.hidden && !options?.isEdit) {
            const other = await findOtherChat(replySession).catch(() => null);
            const copy = other ? await readOtherChatCopy(other.userId, other.chatId).catch(() => null) : null;
            if (other && copy && !isStale()) {
              const newId = await continueChatCopy({ ...other, email: copy.email || other.email }, copy.messages).catch(() => null);
              if (newId && !isStale()) {
                // (the question and its answer come off: the question is sent again, in the continued chat)
                setMessages((prev) => {
                  const last = prev[prev.length - 1];
                  const before = prev[prev.length - 2];
                  return last?.role === "assistant" && before?.role === "user" ? prev.slice(0, -2) : prev;
                });
                setOtherCopy(null);
                setSessionId(newId);
                setEndedCheckedFor(newId);
                window.dispatchEvent(new CustomEvent("agent:session-created", { detail: { id: newId, title: other.title } }));
                window.dispatchEvent(new Event("agent:refresh-sessions"));
                return askQuestion(question, { ...options, explicitSessionId: newId });
              }
            }
          }
          throw new Error(streamError);
        }

        if (finalPayload) {
          if (finalPayload.sessionId) {
            setSessionId(finalPayload.sessionId);
            setEndedCheckedFor(finalPayload.sessionId);

          }

          const answer =
            typeof finalPayload.answer === "string" && finalPayload.answer.trim().length > 0
              ? finalPayload.answer
              : session?.user?.name
                ? `Hi ${session.user.name.split(" ")[0]}, I can help you with Classgrid features, pricing, or setup. What would you like to explore?`
                : "I can help you with Classgrid features, pricing, or setup. What would you like to explore?";

          setThinking(false);

          if (hasReceivedTokens) {
            // Wait for the word-by-word buffer to finish draining before finalizing
            while (tokenBufferRef.current.length > 0 || thoughtBufferRef.current.length > 0) {
              await wait(100);
            }
            wordTypingActiveRef.current = false;
            // Wait a moment for the last word-by-word interval to finish
            await wait(200);
            setMessages((prev) => {
              const lastMsg = prev[prev.length - 1];
              if (!lastMsg || lastMsg.role !== "assistant") return prev;
              return [
                ...prev.slice(0, -1),
                { ...lastMsg, content: answer, typing: false, workedMs: Date.now() - workStartedAt }
              ];
            });
          } else {
            // Non-streamed response (tool calls, error fallbacks), so type it out
            await wait(prefersReducedMotion ? 0 : 100);
            await typeAssistantResponse(answer);
          }
          // All usage ran out during this answer: the limit card (reset time, top-up) under what was written
          if (limitEndedReset) {
            const reset = limitEndedReset;
            setMessages((prev) => [...prev, { id: createMessageId("assistant"), role: "assistant", content: `ai_quota_exceeded|${reset}`, createdAt: Date.now(), typing: false }]);
          }
        } else {
          throw new Error("The AI connection was interrupted. Please try again.");
        }
      } else {
        // Fallback: JSON response (for ban_check or older format)
        const payload = await response.json().catch(() => ({}));

        if (payload?.sessionId) {
          setSessionId(payload.sessionId);
          setEndedCheckedFor(payload.sessionId);

        }

        const answer =
          typeof payload?.answer === "string" && payload.answer.trim().length > 0
            ? payload.answer
            : session?.user?.name
              ? `Hi ${session.user.name.split(" ")[0]}, I can help you with Classgrid features, pricing, or setup. What would you like to explore?`
              : "I can help you with Classgrid features, pricing, or setup. What would you like to explore?";

        setThinking(false);
        await wait(prefersReducedMotion ? 0 : 100);
        await typeAssistantResponse(answer);
      }
    } catch (error: any) {
      if (isStale() || superseded()) return;
      if (error.name === "AbortError" || error.message?.includes("abort")) {
        // User manually stopped the generation, silently exit
        setSubmitting(false);
        setThinking(false);
        return;
      }
      let rawMessage =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : "Unable to answer right now. Please try again.";

      if (rawMessage.includes("Failed to fetch") || rawMessage.includes("fetch failed") || rawMessage.includes("NetworkError")) {
        rawMessage = "The connection timed out or was dropped. Please try again or ask a shorter question.";
      }

      // If terminated, add support info to the message shown in chat
      const fallback = wasTerminated || rawMessage.includes("terminated") || rawMessage.includes("restricted")
        ? `${rawMessage}\n\nIf you believe this is a mistake, please contact us at support@classgrid.in.\n\nTo understand why this action was taken, please read our [Privacy Policy](/privacy) and [Terms of Service](/terms).`
        : rawMessage;

      setThinking(false);

      if (fallback.trim().startsWith("ai_quota_exceeded")) {
        // (the Usage page shows the limit as used up at once, not its numbers from before this message)
        queryClient.invalidateQueries({ queryKey: ["ai-plan-overview"] });
        setMessages((prev) => {
          const lastMsg = prev[prev.length - 1];
          if (!lastMsg || lastMsg.role !== "assistant") return prev;
          return [
            ...prev.slice(0, -1),
            { ...lastMsg, content: fallback, typing: false }
          ];
        });
      } else {
        await wait(prefersReducedMotion ? 0 : 100);
        await typeAssistantResponse(fallback);
      }
    } finally {
      // This answer is over on this side: no more commands for it, and nothing waits on its tool steps
      if (myTurnId && activeTurnIdRef.current === myTurnId) activeTurnIdRef.current = null;
      if (mySayId && activeSayIdRef.current === mySayId) activeSayIdRef.current = null;
      for (const wake of toolDoneWaiters.values()) wake();
      toolDoneWaiters.clear();
      if (replySession && runningRepliesRef.current.get(replySession)?.controller === controller) runningRepliesRef.current.delete(replySession);
      // Desktop app: keep the finished chat on this computer (a moment later, so the server has saved the answer)
      const finishedChat = keepChatId;
      touchChat(finishedChat); // (its answer landed: the chat is the newest in the list)
      // (the chat is read from the server by its own id: what is on screen 1.5 s later may be another chat's
      // messages, and the screen's copy is not the saved one)
      if (finishedChat && keepsChatCopies()) window.setTimeout(() => { void syncChatCopy(finishedChat); }, 1500);
      if (keepsChatCopies()) window.setTimeout(() => { void syncComputerMemory(session?.user); }, 2500);
      if (!isStale() && !superseded()) setSubmitting(false);
    }
  }

  // A queued message goes back into the chat box to be changed (its files and pasted text with it) and leaves the
  // queue; what is already typed in the box stays in front of it
  const editQueued = (msg: QueuedMessage) => {
    setMessageQueue((prev) => prev.filter((m) => m.id !== msg.id));
    const typed = typedNow();
    const text = typed.trim() ? `${typed}\n${msg.text}` : msg.text;
    setInput(text);
    const el = inputRef.current as any;
    if (el && typeof el.value === "string") { el.value = text; el.focus?.(); }
    if (msg.attachedFiles.length) setAttachedFiles((prev) => [...prev, ...msg.attachedFiles]);
    if (msg.pastedTexts.length) setPastedTexts((prev) => [...prev, ...msg.pastedTexts]);
  };

  const apiBaseForSay = () => (typeof import.meta !== "undefined" && import.meta.env ? (import.meta.env.VITE_API_URL || "https://api.classgrid.in") : "");

  function submitInput() {
    // The box's own text, not the `input` state: the last keys typed may not have reached the state yet
    const typed = typedNow();
    if (!canSubmitWith(typed)) return;

    let finalInput = typed;
    // Dropped files go first, as file names
    if (fileMentions.length) {
      finalInput = `${fileMentions.map((p) => `\`${p}\``).join(" ")} ${finalInput}`.trim();
      setFileMentions([]);
    }
    if (replyToMessage) {
      finalInput = quotedReply(replyToMessage.content, finalInput, replyToMessage.picked);
      setReplyToMessage(null);
    }
    // Studio: the comments and quotes on code go with this message, and the bar above the input clears
    const notesToSend = isStudio ? getCodeNotes() : [];
    if (notesToSend.length) clearCodeNotes();

    const isTyping = messages.length > 0 && messages[messages.length - 1]?.typing === true;
    if (thinking || submitting || isTyping || wordTypingActiveRef.current) {
      // "Send immediately" (Settings → Input box; the desktop app, Classgrid Code and the extension): the message
      // joins the answer that is running, with its files and pasted text. It shows in the chat at once and is
      // posted to the answer; the AI reads it with its next step. A message with code comments, a file still
      // uploading, or a "/" command waits in the queue as before.
      const readyFiles = attachedFiles.filter((f) => f.status === "done" && f.url);
      if (followMode === "now" && plainFollowUp({ text: finalInput, files: readyFiles.length, pasted: pastedTexts.length, codeNotes: notesToSend.length, uploading: attachedFiles.filter((f) => f.status === "uploading").length })) {
        const noteFiles: NoteFile[] = readyFiles.map((f) => ({ url: f.url!, name: f.name, mimeType: f.type }));
        // (a desktop picture is kept on this computer, so the chat can show it again, as for a question)
        noteFiles.forEach((f) => { if (f.url.startsWith("data:image/")) void keepLocalImage(f.url); });
        const note: SentNote = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, text: finalInput.trim(), ...(noteFiles.length ? { files: noteFiles } : {}), ...(pastedTexts.length ? { pasted: [...pastedTexts] } : {}) };
        setSentNotes((prev) => [...prev, note]);
        // (a live voice talk is on: the talking model is told of this message too, as for one sent on its own)
        voice.typed(`a message the user sent from the chat box, not spoken${note.text ? `: ${note.text.slice(0, 300)}` : ""}${noteFiles.length ? ` (with ${noteFiles.length === 1 ? "file" : "files"}: ${noteFiles.map((f) => f.name).slice(0, 6).join(", ")})` : ""}${pastedTexts.length ? ` (with ${pastedTexts.length} pasted text${pastedTexts.length === 1 ? "" : "s"})` : ""}`);
        const turnId = activeTurnIdRef.current || activeSayIdRef.current;
        // (no answer id yet: it is posted the moment the id arrives, see turn_info and say_ready)
        if (turnId) void sayToAnswer(apiBaseForSay(), turnId, note);
      } else
      // Linear Approach: Queue the message instead of sending immediately to prevent stream collisions
      setMessageQueue(prev => [
        ...prev,
        {
          id: Math.random().toString(36).substring(2, 9),
          text: finalInput,
          attachedFiles: [...attachedFiles],
          pastedTexts: [...pastedTexts],
          codeNotes: notesToSend.length ? notesToSend : undefined,
        }
      ]);
      // Clear inputs since it's safely queued
      clearTyped();
      setAttachedFiles([]);
      setPastedTexts([]);
      localStorage.removeItem("askAiDraftInput");
      localStorage.removeItem("askAiDraftFiles");
      localStorage.removeItem("askAiDraftPastedTexts");
      return;
    }

    void askQuestion(finalInput, notesToSend.length ? { codeNotes: notesToSend } : undefined);
  }

  // ── Words selected in an answer (SelectionBar.tsx) ──
  // The small box's reply: sent like a message from the chat box (it joins or waits for an answer that is running),
  // with what is being written in the chat box, its files and pasted text left where they are
  function sendSelectionReply(quote: string, text: string) {
    const message = quotedReply(quote, text, true);
    const isTyping = messages.length > 0 && messages[messages.length - 1]?.typing === true;
    const answering = thinking || submitting || isTyping || wordTypingActiveRef.current;
    if (answering && followMode === "now" && plainFollowUp({ text: message, files: 0, pasted: 0, codeNotes: 0, uploading: 0 })) {
      const note: SentNote = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, text: message };
      setSentNotes((prev) => [...prev, note]);
      const turnId = activeTurnIdRef.current || activeSayIdRef.current;
      if (turnId) void sayToAnswer(apiBaseForSay(), turnId, note);
    } else if (answering || gridBlockedBy) {
      setMessageQueue((prev) => [...prev, { id: Math.random().toString(36).substring(2, 9), text: message, attachedFiles: [], pastedTexts: [], keepDraft: true }]);
    } else {
      void askQuestion(message, { files: [], pasted: [], keepDraft: true });
    }
  }
  // Its "+": the quote goes to the chat box, with what was already written in the small box
  function quoteSelection(messageId: string, quote: string, text: string) {
    const message = messages.find((m) => m.id === messageId);
    if (!message) return;
    setReplyToMessage({ ...message, content: quote, picked: true });
    const el = inputRef.current as any;
    if (text) {
      const typed = typedNow();
      const next = typed.trim() ? `${typed}\n${text}` : text;
      setInput(next);
      if (el && typeof el.value === "string") el.value = next;
    }
    setTimeout(() => el?.focus?.(), 0);
  }
  async function readSelectionAloud(messageId: string, text: string) {
    const result = await startReading(text, selectionReadingId(messageId, text));
    if (!result.ok && !result.stopped) toast.error(result.message);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitInput();
  }

  // --- AI Message Queue Engine ---
  useEffect(() => {
    // We check the actual React state (messages[last].typing), not the ref, because refs don't trigger re-renders
    const lastMsg = messages[messages.length - 1];
    const isTyping = lastMsg?.role === "assistant" && lastMsg.typing === true;

    // If we are fully done generating and typing (and, in a shared chat, the agent isn't answering someone else)
    if (!thinking && !submitting && !isTyping && !gridBlockedBy) {
      // A hidden message (Mastero's card telling the AI what the user picked) that waited for the last answer goes
      // first, so the AI hears it before anything typed after it. One left from another chat is dropped.
      waitingHiddenRef.current = waitingHiddenRef.current.filter((w) => w.gen === chatGenRef.current);
      const hiddenNext = waitingHiddenRef.current.shift();
      if (hiddenNext) {
        setSubmitting(true);
        setTimeout(() => askQuestionRef.current?.(hiddenNext.text, { hidden: true }), 50);
      }
      // Messages sent while the AI worked that it did not get to (no step came after them): they go out now,
      // together. Each stays its own message in the chat, and the AI gives ONE answer to all of them.
      else if (sentNotes.length > 0) {
        const waited = waitedMessages(sentNotes);
        setSentNotes([]);
        if (waited) {
          setSubmitting(true);
          setTimeout(() => { askQuestionRef.current?.(waited.last, { ...(waited.earlier.length ? { saidBefore: waited.earlier } : {}), ...(waited.files.length || waited.pasted.length ? { files: waited.files, pasted: waited.pasted } : {}) }); }, 50);
        }
      }
      // Then check if there is a priority message
      else if (priorityMessage) {
        setSubmitting(true);
        const textToSend = priorityMessage.text;
        const isEditMsg = priorityMessage.isEdit;
        const notesToSend = priorityMessage.codeNotes;
        const own = queuedFilesOf(priorityMessage);
        setPriorityMessage(null);
        setTimeout(() => {
          if (askQuestionRef.current) {
            askQuestionRef.current(textToSend, { isEdit: isEditMsg, codeNotes: notesToSend, ...own });
          }
        }, 50); // fast fire
      }
      // Else check normal queue
      else if (messageQueue.length > 0) {
        const nextMsg = messageQueue[0];

        // CRITICAL: Set submitting to true IMMEDIATELY so the next re-render won't cascade
        setSubmitting(true);
        setMessageQueue(prev => prev.slice(1));

        setTimeout(() => {
          if (askQuestionRef.current) {
            askQuestionRef.current(nextMsg.text, { isEdit: nextMsg.isEdit, codeNotes: nextMsg?.codeNotes, ...queuedFilesOf(nextMsg || {}) });
          }
        }, 50); // fast fire
      }
    }
  }, [thinking, submitting, messages, messageQueue.length, priorityMessage, gridBlockedBy, sentNotes.length]);

  // ─── Panel content (shared between desktop sidebar and mobile bottom-sheet) ───
  const pendingQueueUI = null;

  // The sharing buttons of a full-page chat outside Studio: Share Grid (the side sheet with the people in this chat)
  // and Share (a public link, copied). One definition for both headers that show them. Studio has its own, made like
  // its other buttons (StudioShareButtons), with the same Share handler
  const chatShareButtons = (
    <>
      <button
        type="button"
        aria-label="Share Grid"
        onClick={() => { setShowFilesPanel(false); setShowGridPanel((o) => !o); }}
        className="flex items-center justify-center h-8 w-8 rounded-md hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
      >
        <ShareGridIcon className="h-4 w-4" />
      </button>
      {/* Direct Share Button */}
      <button
        onClick={handleDirectShare}
        className="flex items-center gap-1.5 h-8 px-2.5 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-[13px] font-medium transition-colors cursor-pointer"
      >
        <Share className="h-4 w-4" />
        Share
      </button>
    </>
  );

  // (Classgrid Code: its own top line, with the project / chat name, the chats sidebar, search and new chat)
  const panelHeader = import.meta.env.VITE_EDITOR === "1" && variant === "overlay" ? (
    <EditorChatHeader
      sessionId={sessionId || null}
      menu={sessionId ? (names) => (
        <StudioChatMenu
          sessionId={sessionId}
          isPinned={isPinned}
          onTogglePin={handlePinToggle}
          onDelete={() => setShowDeleteConfirm(true)}
          messages={messages.map((m) => ({ role: m.role, content: typeof m.content === "string" ? m.content : "" }))}
          dots="horizontal"
          buttonClassName={editorIconButton}
          names={names}
        />
      ) : null}
      side={<EditorChatSidePanel messages={messages} uploads={chatFiles} />}
    />
  ) : (
    <div className={cn("flex items-center justify-between px-4", import.meta.env.VITE_DESKTOP === "1" && variant === "overlay" ? "h-[35px] py-0" : "py-4", variant !== "full-page" && "border-b border-border")}>
      <div className="flex items-center gap-2">
      </div>
      <div className="flex items-center gap-1">
        {variant !== "full-page" && messages.length > 0 && (
          <>
            <button
              type="button"
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground cursor-pointer"
              onClick={handleCopyAll}
              title="Copy entire chat"
            >
              {copiedAll ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
              <span className="sr-only">Copy chat</span>
            </button>
            {!hideClearChat && (
              <button
                type="button"
                className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground cursor-pointer"
                onClick={handleClearChat}
                title="Clear chat"
              >
                <Trash2 className="h-4 w-4" />
                <span className="sr-only">Clear chat</span>
              </button>
            )}
            <div className="mx-1 h-4 w-[1px] bg-border" />
          </>
        )}

        {/* NEW TOP RIGHT HEADER ACTIONS */}
        {variant === "full-page" && messages.length > 0 && sessionId && !isIncognito && (
          <div className="flex items-center gap-1 mr-2 text-muted-foreground">
            {chatShareButtons}

            {/* Three Dot Menu */}
            {sessionId ? (
              <StudioChatMenu
                sessionId={sessionId}
                isPinned={isPinned}
                onTogglePin={handlePinToggle}
                onDelete={() => setShowDeleteConfirm(true)}
                onFilesInChat={() => setShowFilesPanel(true)}
                messages={messages.map((m) => ({ role: m.role, content: typeof m.content === "string" ? m.content : "" }))}
              />
            ) : null}
            <div className="mx-1 h-4 w-[1px] bg-border" />
          </div>
        )}

        <button
          type="button"
          className="flex h-8 w-8 items-center justify-center rounded-md text-foreground cursor-pointer"
          onClick={() => onOpenChange(false)}
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Close panel</span>
        </button>
      </div>
    </div>
  );

  // A side panel with no messages yet (Project Mode on the website and in the desktop app, and Classgrid Code): the
  // Studio greeting and the input sit in the middle (like Antigravity); the first message moves the input down
  const centerEmptyInput = emptyState && !isLoadingChat && variant === "overlay";
  const emptyGreeting = (
    <div className="shrink-0 flex flex-col items-center gap-6 px-6 pb-2 text-center">
      <ClassgridLogoIcon
        size={56}
        aria-hidden
        className="text-black/[0.18] dark:text-white/[0.2]"
        style={{ maskImage: "linear-gradient(to bottom, black 0%, rgba(0,0,0,0.6) 45%, transparent 90%)", WebkitMaskImage: "linear-gradient(to bottom, black 0%, rgba(0,0,0,0.6) 45%, transparent 90%)" }}
      />
      <h2 style={{ fontFamily: '"Google Sans", "DM Sans", system-ui, sans-serif' }} className="font-normal text-[1.25rem] leading-snug tracking-[-0.01em] text-foreground">
        Hi {(user?.name || "").trim().split(/\s+/)[0] || "there"}, what can we get done today?
      </h2>
    </div>
  );
  const panelChat = (
    <div ref={variant !== "full-page" ? chatScrollRef : undefined} className={cn("relative overscroll-contain chat-scrollbar [scrollbar-gutter:stable]", variant === "full-page" ? "w-full" : centerEmptyInput ? "shrink-0" : "flex-1 min-h-0 overflow-y-auto")}>


      <div className={cn("flex flex-col gap-4 px-4 py-4 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]", variant === "full-page" && "max-w-[48rem] mx-auto w-full pb-48", variant === "full-page" && (readingOn || voice.on) && "pb-[17rem]", variant === "full-page" && masteroAsk && "pb-[25rem]")}>
        {offlineCopyOf && offlineCopyOf === sessionId && !isLoadingChat && (
          <div className="self-center rounded-full border border-border/60 px-3 py-1 text-xs text-muted-foreground">{OFFLINE_CHAT_NOTE}</div>
        )}
        {otherCopy && !sessionId && !isLoadingChat && (
          <div className="self-center rounded-full border border-border/60 px-3 py-1 text-xs text-muted-foreground text-center break-all">From {otherCopy.email || "another account"} · Send a message to continue this chat here</div>
        )}
        {continuedFromEmail && !isLoadingChat && (
          <div className="self-center rounded-full border border-border/60 px-3 py-1 text-xs text-muted-foreground text-center break-all">Continued from {continuedFromEmail}</div>
        )}
        {isLoadingChat ? (
          <div className="flex flex-col gap-6 py-8 px-2 animate-in fade-in duration-300">
            {/* Skeleton message 1 - user */}
            <div className="flex justify-end">
              <div className="w-[65%] space-y-2">
                <div className="h-4 w-full rounded-lg bg-muted animate-pulse" />
                <div className="h-4 w-[40%] rounded-lg bg-muted animate-pulse ml-auto" />
              </div>
            </div>
            {/* Skeleton message 2 - assistant */}
            <div className="flex justify-start">
              <div className="w-[80%] space-y-2.5">
                <div className="h-4 w-full rounded-lg bg-muted animate-pulse" />
                <div className="h-4 w-[90%] rounded-lg bg-muted animate-pulse" />
                <div className="h-4 w-[70%] rounded-lg bg-muted animate-pulse" />
              </div>
            </div>
            {/* Skeleton message 3 - user */}
            <div className="flex justify-end">
              <div className="w-[50%] space-y-2">
                <div className="h-4 w-full rounded-lg bg-muted animate-pulse" />
              </div>
            </div>
            {/* Skeleton message 4 - assistant */}
            <div className="flex justify-start">
              <div className="w-[85%] space-y-2.5">
                <div className="h-4 w-full rounded-lg bg-muted animate-pulse" />
                <div className="h-4 w-[95%] rounded-lg bg-muted animate-pulse" />
                <div className="h-4 w-[60%] rounded-lg bg-muted animate-pulse" />
                <div className="h-4 w-[80%] rounded-lg bg-muted animate-pulse" />
              </div>
            </div>
          </div>
        ) : emptyState && !voiceLines.length ? (
          inCodeMode ? null : <> {/* Project Mode: no greeting, like Studio */}
            {/* PostHog-style centered greeting with logo & suggestion chips */}
            <div className="flex flex-col items-center justify-center py-16 gap-5 select-none">
              {/* Logo on the left of the greeting, one line */}
              <div className="flex items-center justify-center gap-3">
                <img src="/logo.png" alt="Classgrid" className="h-9 w-9 sm:h-[46px] sm:w-[46px] shrink-0 object-contain" />
                <h2 style={{ fontFamily: "Newsreader, Georgia, serif" }} className="font-normal text-[1.75rem] sm:text-[2.25rem] leading-tight tracking-[-0.01em] text-[#141413] dark:text-[#faf9f5] min-h-[2.5rem]">
                  <TypingGreeting name={user?.name} paused={input.trim().length > 0} />
                </h2>
              </div>
            </div>
          </>
        ) : ((messages: ChatMessage[]) => { // (the chat's messages with the spoken lines among them)
          const listDeps = [messages, thinking, submitting, priorityMessage, gridBlockedBy, localImagesFound, peerPending, sentNotes, thinkingLabel];
          if (typingOnlyRender && chatListRef.current && chatListRef.current.deps.every((d, i) => d === listDeps[i])) return chatListRef.current.node;
          const node = (
          <>
            {messages.map((rawMessage, index) => {
              // A message from another Classgrid session: "Message from @name", collapsed, opens to what they wrote
              // (a "finished its turn" / "closed" notice from one: a plain grey line)
              const peerParsed = rawMessage.role === "user" && (rawMessage.meta?.peer || isPeerContent(rawMessage.content)) ? parsePeerContent(rawMessage.content) : null;
              if (peerParsed?.notice) return <div key={rawMessage.id} className="mb-3 pl-10 py-1 text-[13px] text-slate-500 dark:text-[#8a8a8a]">{peerNoticeText({ kind: peerParsed.notice, from: { name: rawMessage.meta?.peer?.from.name || peerParsed.name } })}</div>;
              const peerMsg = rawMessage.role === "user" ? (rawMessage.meta?.peer ? { name: rawMessage.meta.peer.from.name, text: peerParsed?.text ?? String(rawMessage.content) } : peerParsed ? { name: peerParsed.name, text: peerParsed.text } : null) : null;
              if (peerMsg) return <PeerMessageLine key={rawMessage.id} name={peerMsg.name} text={peerMsg.text} />;
              if (isHiddenMessage(rawMessage)) {
                // A helper's report coming back: "Message from Helper 1 (...): ..." (the rest stays hidden)
                const reports = rawMessage.role === "user" ? helperReportsOf(rawMessage.content) : null;
                return reports ? <HelperReportLines key={rawMessage.id} reports={reports} /> : null;
              }

              // Parse pasted text out of the content dynamically to reconstruct chips on page refresh
              const message = { ...rawMessage };
              // Desktop app pictures sent inline: the picture kept on this computer, or an "image (only on this PC)" chip
              if (message.attachments) message.attachments = showLocalImages(message.attachments);
              let displayContent = typeof message.content === 'object' && message.content !== null
                ? (message.content as any).content || JSON.stringify(message.content)
                : String(message.content || '');

              if (message.role === "user" && displayContent.includes("[PASTED TEXT")) {
                const extractedPastedTexts: string[] = [];
                const pastedTextRegex = /\[PASTED TEXT \d+\]:\n([\s\S]*?)(?=\n\n\[PASTED TEXT \d+\]:|$)/g;
                let match;
                while ((match = pastedTextRegex.exec(displayContent)) !== null) {
                  extractedPastedTexts.push(match[1]);
                }
                displayContent = displayContent.replace(/\[PASTED TEXT \d+\]:\n[\s\S]*?(?=\n\n\[PASTED TEXT \d+\]:|$)/g, "").trim();
                message.content = displayContent;

                if (extractedPastedTexts.length > 0) {
                  const newAttachments = [...(message.attachments || [])];
                  extractedPastedTexts.forEach((text, i) => {
                    const expectedName = extractedPastedTexts.length > 1 ? `Pasted text ${i + 1}.txt` : `Pasted text.txt`;
                    const existing = newAttachments.find(a => a.name === expectedName);
                    if (existing) {
                      existing.content = text;
                    } else {
                      newAttachments.push({
                        name: expectedName,
                        url: "",
                        mimeType: "text/plain",
                        size: new Blob([text]).size,
                        content: text
                      });
                    }
                  });
                  message.attachments = newAttachments;
                }
              }

              // Studio: comments and quotes on code sent with the question become chips again after a refresh
              if (message.role === "user" && !message.codeNotes) {
                const split = splitCodeNotes(displayContent);
                if (split) {
                  displayContent = split.text;
                  message.content = split.text;
                  message.codeNotes = split.chips;
                }
              }

              // Studio: the line that told the AI which doc was open comes off the shown message; the doc shows as a chip
              if (message.role === "user" && !message.besideDoc) {
                const split = splitDocContext(displayContent);
                if (split.doc) {
                  displayContent = split.text;
                  message.content = split.text;
                  message.besideDoc = split.doc;
                }
              }

              const isUser = message.role === "user";

              let showDateHeader = false;
              if (index === 0) {
                showDateHeader = true;
              } else {
                const prevMsg = messages[index - 1];
                if (message.createdAt && prevMsg.createdAt) {
                  const diff = message.createdAt - prevMsg.createdAt;
                  if (diff > 3600000) { // 1 hour
                    showDateHeader = true;
                  }
                }
              }

              const formattedDate = message.createdAt
                ? MESSAGE_DATE_FORMAT.format(new Date(message.createdAt))
                : "";

              return (
                <React.Fragment key={message.id}>
                  {(gridJoinLines.byMessage[message.id] || []).map((j) => <GridJoinLine key={`join-${j.email}`} {...j} />)}
                  {showDateHeader && formattedDate && (
                    <div className="flex justify-center w-full my-6">
                      <span className="text-[11px] font-semibold text-muted-foreground">{formattedDate}</span>
                    </div>
                  )}
                  <VirtualRow
                    keep={messages.length <= 30 || index >= messages.length - 10 || (thinking && index === messages.length - 1)}
                    anchorId={String(message.id)}
                    motionProps={{
                      initial: prefersReducedMotion ? false : { opacity: 0 },
                      animate: { opacity: 1 },
                      transition: prefersReducedMotion ? { duration: 0 } : { duration: 0.16 },
                    }}
                    className={cn("flex w-full mb-6", isUser ? "justify-end" : "justify-start")}
                    style={index < messages.length - 6 ? { contentVisibility: "auto", containIntrinsicSize: "auto 240px" } : undefined}
                  >
                    <div className={cn("flex flex-col gap-1.5 min-w-0", isUser ? "group/usermsg relative items-end max-w-[75%]" : "w-full")}>
                      {isUser && grid.shared && (() => {
                        const who = gridSenderOf(message);
                        return who && who !== gridMyEmail ? <GridSenderTag person={gridPeople[who] || { name: who }} /> : null;
                      })()}

                      {/* Studio: the code comments and quotes sent with it, above the text (its time and buttons show under the text) */}
                      {isUser && message.codeNotes && message.codeNotes.length > 0 && <CodeNoteChips notes={message.codeNotes} />}
                      {isUser && message.besideDoc && (
                        <button
                          type="button"
                          onClick={() => openDocInStudio(message.besideDoc!.id, message.besideDoc!.kind)}
                          title={message.besideDoc.kind === "page" ? "Open this page beside the chat" : "Open this doc beside the chat"}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-background px-2 py-1 text-left text-[12.5px] text-muted-foreground hover:text-foreground"
                        >
                          <FileText className="size-3.5 shrink-0" />
                          <span className="min-w-0 [overflow-wrap:anywhere]">{message.besideDoc.title}</span>
                        </button>
                      )}

                      {/* ── Text Bubble ── */}
                      {(message.content || (message.steps && message.steps.length > 0) || (message.thought && message.thought.trim().length > 0) || (message.attachments && message.attachments.length > 0) || (!isUser && index === messages.length - 1 && thinking)) && (
                        <div
                          id={`msg-${message.id}`}
                          className={cn(
                            "relative min-w-0 transition-all duration-700 msg-target-glow scroll-mt-12",
                            isUser
                              ? "group rounded-[16px] px-[14px] py-[6px] bg-[#f1f1ef] dark:bg-[#2C2C2C] max-w-full"
                              : "group/answer w-full max-w-full bg-transparent text-foreground"
                          )}
                        >
                          {isUser ? (
                            <>
                              {editingMessageId === message.id ? (
                                <div className="flex flex-col gap-3 min-w-[200px] sm:min-w-[300px]">
                                  <textarea
                                    value={editContent}
                                    onChange={(e) => setEditContent(e.target.value)}
                                    className="w-full text-[16px] leading-[24px] bg-transparent p-0 text-[#37352f] dark:text-[#F0EFED] min-h-[80px] resize-none !border-none !outline-none !ring-0 !shadow-none focus:!border-none focus:!outline-none focus:!ring-0 focus:!shadow-none hover:!border-none hover:!outline-none hover:!ring-0"
                                    autoFocus
                                    data-no-ring="true"
                                    style={{ border: 'none', outline: 'none', boxShadow: 'none', backgroundColor: 'transparent' }}
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditingMessageId(null); setEditContent(""); }}
                                      className="px-4 py-1.5 text-[13px] font-medium bg-background text-foreground rounded-full border border-border hover:bg-muted transition-colors shadow-sm cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleSendEditedMessage(message.id); }}
                                      className="px-4 py-1.5 text-[13px] font-medium bg-foreground text-background rounded-full hover:bg-foreground/90 transition-colors shadow-sm cursor-pointer"
                                    >
                                      Send
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  {message.content && message.content.trim().length > 0 && (() => {
                                    const rawContent = (typeof message.content === 'object' && message.content !== null
                                      ? (message.content as any).content || JSON.stringify(message.content)
                                      : String(message.content || '')
                                    ).replace(/\[Attached file:.*?\]/g, '').trim();

                                    const replyMatch = rawContent.match(/^>\s([\s\S]*?)\n\n([\s\S]*)$/);

                                    if (replyMatch) {
                                      const quotedText = replyMatch[1].replace(/\n>\s/g, '\n').trim();
                                      const userReply = replyMatch[2].trim();
                                      return (
                                        <div className="flex flex-col gap-2 w-full min-w-0 max-w-full text-left">
                                          <div 
                                            className="flex flex-col min-w-0 max-w-full overflow-hidden border-l-2 border-foreground/30 pl-2 bg-black/5 dark:bg-white/5 py-1 pr-3 rounded-r-lg cursor-pointer hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
                                            onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              const searchPreview = stripMarkdownForPreview(quotedText).substring(0, 40);
                                              const idx = messages.findIndex(m => m.id === message.id);
                                              const preceding = messages.slice(0, idx >= 0 ? idx : messages.length).reverse();
                                              const target = preceding.find(m => m.content && stripMarkdownForPreview(m.content).includes(searchPreview));
                                              if (target) {
                                                const el = document.getElementById(`msg-${target.id}`);
                                                if (el) {
                                                  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                                  el.style.transition = 'background-color 0.3s ease';
                                                  el.style.backgroundColor = 'rgba(127,127,127, 0.2)';
                                                  setTimeout(() => el.style.backgroundColor = '', 1000);
                                                }
                                              }
                                            }}
                                          >
                                            <span className="font-semibold text-[11px] text-foreground mb-0.5 uppercase tracking-wider pointer-events-none">Replied to AI</span>
                                            <span className="block min-w-0 max-w-full text-muted-foreground truncate whitespace-nowrap text-[13px] pointer-events-none">
                                              {stripMarkdownForPreview(quotedText).substring(0, 100)}
                                              {stripMarkdownForPreview(quotedText).length > 100 ? "..." : ""}
                                            </span>
                                          </div>
                                          <UserMessageText text={userReply} />
                                        </div>
                                      );
                                    }

                                    return (
                                      <UserMessageText text={rawContent} />
                                    );
                                  })()}

                                </>
                              )}
                              {message.contextUrl && (
                                <a
                                  href={message.contextUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-1.5 flex items-center gap-1.5 text-[11px] text-sky-300 dark:text-sky-300 hover:text-sky-200 transition-opacity relative z-10"
                                >
                                  <FileText className="h-3 w-3" />
                                  <span className="underline underline-offset-2 truncate max-w-[200px]">
                                    {message.contextTitle || message.contextUrl}
                                  </span>
                                </a>
                              )}
                            </>
                          ) : (
                            <div className="pl-1 w-full max-w-full" data-answer-id={message.id}>
                              {/* Phase 1-3: AgentStepper wraps both the reasoning block AND the steps
                                  so CombinedReasoningBlock is a DIRECT sibling of the step elements.
                                  This is required for the CSS .combined-reasoning-block ~ * trick to work! */}
                              {((message.thought && message.thought.trim().length > 0) || (index === messages.length - 1 && thinking) || (message.steps && message.steps.length > 0)) && (
                                (() => {
                                  const liveNow = index === messages.length - 1 && (thinking || submitting || !!message.typing);
                                  const thinkingNow = index === messages.length - 1 && thinking;
                                  // (while the chat is being compacted the "Thinking" line says so, then what it freed: the server's own words)
                                  const compactLabel = thinkingNow && /^Compact(ing|ed) /.test(thinkingLabel) ? thinkingLabel : undefined;
                                  // A message the person sent while this answer worked is drawn where the AI read
                                  // it: work, their message, the work after it (lib/followUps.ts)
                                  const parts = partsAtUserNotes(message.steps, message.thought);
                                  if (parts.length === 1) {
                                    return (
                                      <div className="mb-4">
                                        <ReplySteps thought={message.thought} steps={message.steps} live={liveNow} thinking={thinkingNow} workedMs={message.workedMs} label={compactLabel} />
                                      </div>
                                    );
                                  }
                                  return parts.map((part, partNo) => {
                                    const lastPart = partNo === parts.length - 1;
                                    const hasWork = part.steps.length > 0 || part.thought.trim().length > 0 || (lastPart && thinkingNow);
                                    return (
                                      <React.Fragment key={part.saidId || `work-${partNo}`}>
                                        {hasWork && (
                                          <div className="mb-4">
                                            <ReplySteps thought={part.thought} steps={part.steps} live={lastPart && liveNow} thinking={lastPart && thinkingNow} workedMs={lastPart ? message.workedMs : undefined} label={lastPart ? compactLabel : undefined} />
                                          </div>
                                        )}
                                        {part.said !== undefined && !part.said.trim().startsWith("[SYSTEM:") && <SaidWhileWorking id={part.saidId} text={part.said} files={part.saidFiles} pasted={part.saidPasted} onShowFile={showFileNow} onShowPasted={setViewingPastedText} />}
                                      </React.Fragment>
                                    );
                                  });
                                })()
                              )}

                              {/* Old thought accordion removed — CombinedReasoningBlock above stepper handles all thought display now */}
                              {message.content.includes("[IMAGE_GENERATION") ? (() => {
                                // One reply can mix text and images: the text before/after each image marker is shown too, so the AI can
                                // keep writing after an image (it used to show only the image and hide everything else).
                                const parts = message.content.split(/(\[IMAGE_GENERATION_(?:QUEUED|ERROR|COMPLETE):[\s\S]*?\])/);
                                const lastTextIndex = parts.reduce((last, part, i) => (!part.startsWith("[IMAGE_GENERATION_") && part.trim() ? i : last), -1);
                                return (
                                  <>
                                    {parts.map((part, i) => part.startsWith("[IMAGE_GENERATION_") ? <GeneratedImageCard key={`img-${i}`} marker={part} messageId={message.id} partIndex={i} /> : part.trim() ? (
                                      <AssistantMessageContent
                                        key={`txt-${i}`}
                                        content={part}
                                        sources={i === lastTextIndex ? message.sources : undefined}
                                        createdAt={message.createdAt}
                                        isTyping={message.typing && i === parts.length - 1}
                                        isHistorical={index < messages.length - 1}
                                        currentStepIndex={-1}
                                        onRetry={undefined}
                                        onApprovalAction={handleApprovalAction}
                                        planFile={planFiles[index] || undefined}
                                        steps={message.steps}
                                      />
                                    ) : null)}
                                  </>
                                );
                                })() : message.content.trim().startsWith("ai_quota_exceeded") ? (
                                <div className="mt-2 w-full flex justify-start">
                                  <InsufficientCreditsCard
                                    refreshDate={new Date(message.content.split("|")[1] || Date.now())}
                                    // "ai_quota_exceeded|<reset>|<model>": an expensive model's price was the reason
                                    modelName={MODEL_GROUPS.flatMap(g => g.models).find(m => m.id === message.content.trim().split("|")[2])?.name}
                                    onSwitchToAuto={() => {
                                      setSelectedModel(AUTO_MODEL_ID);
                                      setMessages(prev => prev.filter(m => m.id !== message.id));
                                    }}
                                    onDismiss={() => setMessages(prev => prev.filter(m => m.id !== message.id))}
                                    onUpgrade={() => goToSettings("billing")}
                                  />
                                </div>
                              ) : message.content.trim() === "ai_blocked" ? (
                                <div className="mt-2 w-full flex justify-start">
                                  <div className="flex flex-col gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 p-5 max-w-[400px]">
                                    <div className="flex items-center gap-2">
                                      <svg className="w-5 h-5 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                                      </svg>
                                      <h3 className="font-semibold text-red-500">Access Blocked</h3>
                                    </div>
                                    <p className="text-sm text-foreground/80">
                                      Your AI access has been suspended. Please contact our support team or email us at support@classgrid.in
                                    </p>
                                  </div>
                                </div>
                              ) : peerAnswerTo(messages, index) ? (
                                <PeerMessageLine to name={peerAnswerTo(messages, index) || ""} text={String(message.content || "")} />
                              ) : (
                                <AssistantMessageContent
                                  content={message.content}
                                  sources={message.sources}
                                  createdAt={message.createdAt}
                                  isTyping={message.typing}
                                  isHistorical={index < messages.length - 1}
                                  currentStepIndex={-1}
                                  onRetry={undefined}
                                  onApprovalAction={handleApprovalAction}
                                  planFile={planFiles[index] || undefined}
                                  steps={message.steps}
                                />
                              )}
                            </div>
                          )}
                          {/* Spotify: the finished results (songs, playlists, artists, albums, now playing), only when this answer used Spotify */}
                          {!isUser && !message.typing && (message.steps || []).some((s: any) => s.type === 'tool' && s.tool === 'spotify_connector') && (
                            <div className="pl-1 mt-3 max-w-[640px]"><SpotifyDisplay steps={(message.steps || []) as any[]} /></div>
                          )}
                          {/* Songs: YouTube player for found songs, private player + download for saved ones */}
                          {!isUser && (message.steps || []).some((s: any) => s.type === 'tool' && (s.tool === 'play_song' || s.tool === 'download_song')) && (
                            <div className="pl-1 mt-3 max-w-[640px]"><SongsDisplay steps={(message.steps || []) as any[]} /></div>
                          )}
                          {/* Custom connector the AI added: app logo + Log in; after the login the AI carries on by itself */}
                          {!isUser && (message.steps || []).some((s: any) => s.type === 'tool' && s.tool === 'custom_mcp_connector') && (
                            <div className="pl-1 mt-3 max-w-[520px]">
                              <McpConnectCards
                                steps={(message.steps || []) as any[]}
                                onConnected={(name) => askQuestion(`[SYSTEM: I have logged in to ${name}. Please carry on with my task.]`, { hidden: true })}
                              />
                            </div>
                          )}
                          {/* Quiet memory save: shown only when the create_skill tool really ran and worked */}
                          {!isUser && !message.typing && (message.steps || []).some((s: any) => s.type === 'tool' && s.tool === 'create_skill' && s.status === 'success' && (s.args?.quiet === true || s.args?.quiet === 'true')) && (
                            <div className="pl-1 mt-2">
                              <button
                                type="button"
                                onClick={() => window.dispatchEvent(new CustomEvent('open-ai-hub', { detail: { tab: 'skills' } }))}
                                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                              >
                                <Check className="w-3 h-3" /> Memory updated
                              </button>
                            </div>
                          )}
                          {!isUser && !message.typing && message.content.length > 0 && !message.content.includes("```approval") && !/^\s*\[IMAGE_GENERATION_[^\]]*\]\s*$/.test(message.content) && !message.content.trim().startsWith("ai_quota_exceeded") && message.content.trim() !== "ai_blocked" && (
                            <div className="pl-1 mt-3">
                              <FilesChangedSummary steps={(message.steps || []) as any} checkpoint={message.checkpoint} sessionId={sessionId || undefined} />
                              <MessageActions content={message.content} messageId={message.id} onReply={() => setReplyToMessage(message)} time={studioLook ? message.createdAt : undefined} />
                            </div>
                          )}
                        </div>
                      )}

                      {/* â”€â”€ Attachments (Outside Bubble) â”€â”€ */}
                      {isUser && message.attachments && message.attachments.length > 0 && (
                        <SentAttachments attachments={message.attachments} idBase={message.id} hasText={!!message.content} onShowFile={showFileNow} onShowPasted={setViewingPastedText} />
                      )}

                      {/* Hover actions (time, Edit, Copy) of a user's message: under the whole message, its attached pictures
                          and files too. Until 2026-12-05 the row hung under the text bubble alone, on top of a picture sent with
                          the message, and stood above the chat box when the message was scrolled under it (owner, with two
                          pictures: "this both overlaps"). z-[9]: above the next message, below the chat box (z-10). */}
                      {isUser && editingMessageId !== message.id && typeof message.content === 'string' && message.content.replace(/\[Attached file:.*?\]/g, '').trim().length > 0 && (
                        <div className="absolute top-full right-0 mt-1 opacity-0 group-hover/usermsg:opacity-100 transition-opacity flex flex-row items-center gap-1 z-[9] before:absolute before:-top-4 before:left-0 before:right-0 before:h-4">
                          {studioLook && message.createdAt ? (
                            <span className="mr-1 whitespace-nowrap text-[12px] text-muted-foreground">{messageTime(message.createdAt)}</span>
                          ) : null}
                          {!(grid.shared && (gridSenderOf(message) !== gridMyEmail || gridBlockedBy)) && (
                          <TooltipProvider delayDuration={200}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault(); e.stopPropagation();
                                    setEditingMessageId(message.id);
                                    setEditContent(typeof message.content === 'string' ? message.content.replace(/\[Attached file:.*?\]/g, '').trim() : '');
                                  }}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-200 cursor-pointer text-muted-foreground/60 hover:bg-muted hover:text-foreground bg-background/60 backdrop-blur-sm"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="bottom" sideOffset={4} className="text-xs bg-black text-white dark:bg-white dark:text-black">
                                Edit Message
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                          )}

                          <TooltipProvider delayDuration={200}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleCopyUserMessage(typeof message.content === 'string' ? message.content.replace(/\[Attached file:.*?\]/g, '').trim() : '', message.id); }}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-200 cursor-pointer text-muted-foreground/60 hover:bg-muted hover:text-foreground bg-background/60 backdrop-blur-sm"
                                >
                                  {copiedMessageId === message.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="bottom" sideOffset={4} className="text-xs bg-black text-white dark:bg-white dark:text-black">
                                Copy Message
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </div>
                      )}
                    </div>
                  </VirtualRow>
                </React.Fragment>
              );
            })}
            {gridJoinLines.after.map((j) => <GridJoinLine key={`join-${j.email}`} {...j} />)}
            {/* Share Grid: the agent is answering someone else (sending is blocked until it is done) */}
            {gridBlockedBy && <GridReplyingLine person={gridBlockedBy} />}
            {/* Other Classgrid sessions: messages waiting for this turn's next step, or for it to end */}
            {peerPending > 0 && <div className="ml-10 w-fit rounded-full border border-border/60 px-2.5 py-0.5 text-xs text-muted-foreground">{peerPending} message{peerPending === 1 ? "" : "s"} from another session waiting</div>}

            {/* Sent while the AI works and not read yet: they wait here, then move into the answer */}
            {sentNotes.map((n) => <SaidWhileWorking key={n.id} id={n.id} text={n.text} files={n.files} pasted={n.pasted?.length || 0} pastedTexts={n.pasted} waiting onShowFile={showFileNow} onShowPasted={setViewingPastedText} />)}

            {/* Rendering priority message right after the normal messages */}
            {priorityMessage && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex w-full mb-6 justify-end"
              >
                <div className="flex flex-col gap-1.5 min-w-0 items-end max-w-[75%]">
                  <div className="relative min-w-0 transition-all duration-700 rounded-[16px] px-[14px] py-[6px] bg-[#f1f1ef] dark:bg-[#2C2C2C] opacity-50 flex items-center gap-3">
                    <div className="h-2 w-2 rounded-full bg-yellow-500 shadow-[0_0_8px_rgba(234,179,8,0.7)] animate-pulse shrink-0" />
                    <p className="text-[16px] leading-[24px] break-words break-all whitespace-pre-wrap text-[#37352f] dark:text-[#F0EFED] cursor-text">
                      {priorityMessage.text || (priorityMessage.attachedFiles.length > 0 ? "Attached files..." : "")}
                    </p>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Phase 1 gap: Show CombinedReasoningBlock shimmer when thinking but no assistant message exists yet */}
            {thinking && (!messages.length || messages[messages.length - 1]?.role !== 'assistant') && (
              <div className="pl-1 mb-2">
                {/* (while the chat is being compacted the line says so, then what it freed: the server's own words) */}
                <CombinedReasoningBlock sentences={[]} label={/^Compact(ing|ed) /.test(thinkingLabel) ? thinkingLabel : undefined} />
              </div>
            )}
          </>
          );
          chatListRef.current = { deps: listDeps, node };
          return node;
        })(shownMessages)}
      </div>
    </div>
  );

  // Studio's message box, in the desktop app and on the website (owner, 2026-12-03: the shape of his prototype): a
  // 28px round box, the text on top, one row of round 36px buttons under it ("+" on the left; the shield, the model,
  // the mic and send on the right) and, on a new chat, a strip tucked under the box. Not Classgrid Code's panel and
  // not the other chats' boxes: they keep theirs. Its colours: global.css (.cg-composer)
  // The chat panel on the right of a project's editor (ProjectModePage, the "overlay" panel) has the same box since
  // 2026-12-11 (owner, with a picture of that panel still drawing the older box: "all our inputs are the same, just
  // that screen uses the old one", "fix that"). It has no strip under a new chat (the strip's project, Files and
  // Plugins are Studio's), so its AI Hub button stays in the row beside "+".
  const projectPanel = variant === "overlay" && NO_AGENT_MODE;
  const studioBox = studioLook || !NO_AGENT_MODE || projectPanel; // (Studio, Classgrid Code's Agent panel since 2026-12-03, a project's panel)
  const composerBtn = "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--cgc-btn)] transition-colors cursor-pointer hover:bg-[var(--cgc-btn-hover)] hover:text-[var(--cgc-btn-on)]";
  // (a flat box in both themes: its colour and one fine edge. No soft ring around it, no shadow and no stronger
  // outline while typing: the owner had them taken out of light and dark alike, 2026-12-03)
  const composerBoxLook = "cg-composer-box group relative z-10 w-full rounded-[28px] border border-black/[0.1] dark:border-white/[0.12] !bg-white dark:!bg-[#0f0f0f] transition-colors duration-300";
  const composerSendBtn = "h-9 w-9 shrink-0 rounded-full bg-foreground text-background hover:bg-foreground/90 disabled:opacity-50 transition-all";
  // (the text: 16px on 26px lines, two lines tall on a new chat and one in an open chat, growing to 200px)
  // While the mic records, the words already in the box stay readable and the timer with the sound wave goes on a line
  // of its own under them (owner, 2026-12-22: "while speaking take that dancing bar below, next line, where the text
  // ends, so both are visible and do not overlap"; in dark the words showed through the timer). An empty box shows the
  // timer and the wave in the text's place, as before
  const keptText = studioBox && !!input.trim();
  const recBelow = isRecording && keptText;
  const composerInputLook = (lines: 1 | 2) => cn(
    "cg-composer-input block w-full resize-none bg-transparent text-base leading-[26px] focus:outline-none overflow-y-auto chat-scrollbar transition-all duration-300",
    (isRecording || isTranscribing) && !keptText ? "cg-composer-recording text-transparent empty:before:text-transparent" : "text-foreground",
    // (two lines tall on a new chat; one while the wave sits under the words, so it comes right after them)
    isExpandedBox ? "min-h-[calc(60vh-4rem)] max-h-[calc(60vh-4rem)]" : lines === 2 && !recBelow ? "min-h-[52px] max-h-[200px]" : "min-h-[24px] max-h-[200px]"
  );

  const panelInput = readOnly ? null : (
    <div className={cn(
      variant === "full-page" ? "px-1 sm:px-4 py-4 sm:pt-0 relative" : "px-4 py-4 relative",
      "flex flex-col gap-2 @max-[18rem]:hidden" // Studio: a chat column squeezed very narrow hides the chat box instead of crushing it
    )}>

      <div className={cn(
        "relative",
        variant === "full-page"
          // Phones: solid page colour behind the input so messages scrolling under it don't show at its sides
          // (not in Studio: its page is not black, so the band showed as a black block behind the box, and its chat
          // box sits under the messages, not over them; owner, 2026-12-27)
          ? cn("absolute bottom-0 left-0 right-0 z-10 pointer-events-none max-sm:pt-2", !(studioLook && import.meta.env.VITE_DESKTOP !== "1" && import.meta.env.VITE_EDITOR !== "1") && "max-sm:!bg-[#fafafa] max-sm:dark:!bg-black") // (the website only: the desktop app and Classgrid Code keep the band)
          : variant === "overlay" ? "" : "border-t border-border"
      )}>
        <AnimatePresence>
          {showScrollButton && !emptyState && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="absolute left-0 right-0 -top-12 flex justify-center z-20 pointer-events-auto"
            >
              <button
                type="button"
                onClick={scrollToBottom}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-background border border-border shadow-md text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <div className={cn(variant === "full-page" && "relative max-w-[52rem] mx-auto w-full pointer-events-auto")}>

          {/* Voice mode: its own area right above the chat box, in the box's own column (the box is pinned to the
              bottom on the full page, so a bar outside this column was hidden behind it) */}
          {/* (a little narrower than the chat box and centred, in the card's own colour; owner, 2026-12-24) */}
          {voice.on && <VoiceBar voice={voice} working={isGenerating} waiting={!!pendingPermission} className={cn("mb-2 mx-auto", studioBox ? "max-w-[665px]" : variant === "overlay" ? "w-full" : "sm:w-[80%]")} />}

          {isTerminated ? (
            <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-center text-sm font-medium text-red-500">
              <p>This conversation has been terminated.</p>
              {countdown && (
                <p className="mt-1 text-xs text-red-400">
                  Access resumes in: <span className="font-mono font-bold">{countdown}</span>
                </p>
              )}
            </div>
          ) : (
            <>
              <AnimatePresence>
                {messageQueue.length > 0 && (
                  <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} className="flex flex-col items-start gap-2 w-full mb-2">
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      onClick={() => setIsQueueVisible(!isQueueVisible)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background border border-border/50 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors text-[13px] shadow-sm font-medium"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      {messageQueue.length} queued
                    </motion.button>
                    <AnimatePresence>
                      {isQueueVisible && (
                        <motion.div
                          initial={{ opacity: 0, height: 0, y: -10 }}
                          animate={{ opacity: 1, height: 'auto', y: 0 }}
                          exit={{ opacity: 0, height: 0, y: -10 }}
                          className="flex flex-col gap-0 w-full py-2 px-2 rounded-lg bg-background border border-border/40 max-h-[200px] overflow-y-auto chat-scrollbar origin-top"
                        >
                          <AnimatePresence>
                            {messageQueue.map((msg) => (
                              <motion.div
                                key={msg.id}
                                layout
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                transition={{ duration: 0.2 }}
                                className="group flex items-center justify-between gap-2 py-1.5 px-2 rounded-md text-muted-foreground hover:bg-muted/50 hover:text-foreground cursor-default transition-colors shrink-0"
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <CornerDownRight className="h-3.5 w-3.5 shrink-0" />
                                  <span className="text-[13px] truncate">
                                    {msg.text || (msg.attachedFiles.length > 0 ? "Attached files..." : "Pending...")}
                                  </span>
                                </div>
                                <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 shrink-0 transition-opacity">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      // One message goes next (the yellow dot); a second one pressed Send waits right after it, never lost
                                      if (priorityMessage) { setMessageQueue(prev => [msg, ...prev.filter(m => m.id !== msg.id)]); return; }
                                      setMessageQueue(prev => prev.filter(m => m.id !== msg.id));
                                      setPriorityMessage(msg);
                                    }}
                                    className="text-[12px] cursor-pointer px-2 py-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                  >
                                    Send
                                  </button>
                                  {!msg.codeNotes?.length && (
                                    <button
                                      type="button"
                                      onClick={() => editQueued(msg)}
                                      className="text-[12px] cursor-pointer px-2 py-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                    >
                                      Edit
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setMessageQueue(prev => prev.filter(m => m.id !== msg.id))}
                                    className="cursor-pointer p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                    title="Cancel"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </motion.div>
                            ))}
                          </AnimatePresence>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                )}
              </AnimatePresence>
              {endedView && (
                <>
                  <ChatEndedCard reason={endedView.reason} onNewChat={handleEndedNewChat} onFeedback={() => setEndedFeedbackOpen(true)} />
                  {endedFeedbackOpen && (
                    <AiFeedbackModal isOpen={endedFeedbackOpen} onClose={() => setEndedFeedbackOpen(false)} onSubmit={submitEndedFeedback} isSubmitting={endedFeedbackSubmitting} />
                  )}
                </>
              )}
              {/* Read aloud's player (pause, back and forward, speed, close), just above the chat box while an answer is read */}
              <ReadingBar className={cn(variant === "overlay" ? "w-full" : "sm:w-[80%]", "w-full mx-auto mb-2")} />
              {READ_ALOUD && (
                <SelectionBar
                  chatId={sessionId ?? null}
                  canReply={!endedView}
                  owns={(id) => messages.some((m) => m.id === id)}
                  onSend={(_id, quote, text) => sendSelectionReply(quote, text)}
                  onQuote={quoteSelection}
                  onRead={(id, text) => void readSelectionAloud(id, text)}
                />
              )}
              <form onSubmit={handleSubmit} className={cn("@container space-y-2", studioBox && "cg-composer", endedView && "hidden")}>
                {/* Mastero: the AI asks for the project's name, photo or Finish; its card sits just above the chat box.
                    Locked while the AI is still answering (its words still being typed out too, so nothing mixes) */}
                {masteroAsk && (
                  <div className={cn(variant === "overlay" ? "w-full" : "sm:w-[80%]", "w-full mx-auto")}>
                    <MasteroAskStep key={masteroAsk.id} stepId={masteroAsk.id} args={masteroAsk.args} result={masteroAsk.result} status={masteroAsk.status} active={!chatBusy && !gridBlockedBy} className="w-full" />
                  </div>
                )}
                {/* The agent waits for the user to allow an action: its card sits just above the chat box */}
                {pendingPermission && (
                  <div className={cn(variant === "overlay" ? "w-full" : "sm:w-[80%]", "w-full mx-auto")}>
                    <PermissionCard key={pendingPermission.id} request={pendingPermission} onDone={() => setPendingPermission(null)} />
                  </div>
                )}
                <div className={cn(
                  studioBox ? "max-w-[768px]" : variant === "overlay" ? "w-full" : "sm:w-[80%]",
                  // (a strong box like Antigravity and Grok: rounder, a clear edge with a faint outer ring and a soft shadow, and the
                  // same strong outline as before while typing; owner, 2026-12-01)
                  studioBox ? cn(composerBoxLook, "mx-auto") : "group relative w-full mx-auto shadow-[0_6px_24px_-8px_rgba(0,0,0,0.18)] dark:shadow-[0_8px_28px_-8px_rgba(0,0,0,0.7)] rounded-[24px] border border-black/[0.16] dark:border-white/[0.2] ring-[5px] ring-black/[0.03] dark:ring-white/[0.035] !bg-white dark:!bg-[#0f0f0f] focus-within:border-black/80 dark:focus-within:border-white/50 focus-within:ring-1 focus-within:ring-black/80 dark:focus-within:ring-white/50 transition-all duration-300",
                  isIncognito && "border-dashed border-slate-300 dark:border-[#3a3a3a]",
                  isIncognito && studioBox && "cg-composer-incognito"
                )}>
                  {/* Hidden file input */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={ACCEPTED_FILE_TYPES}
                    onChange={handleFileSelect}
                    className="hidden"
                  />

                  {/* Studio: comments and quotes on code, sent with the next message */}
                  {isStudio && <StudioCodeNotesBar />}

                  {pageContext?.path?.startsWith("/docs") && pageContext.path !== lastSentDocsPath && (
                    <div className="px-3 pt-3 pb-0">
                      <div className="group relative inline-flex items-center gap-2.5 rounded-[10px] border border-border/80 bg-muted/40 px-3 py-2 pr-8 shadow-sm max-w-[95%]">
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="flex flex-col min-w-0 overflow-hidden text-left gap-0.5">
                          <span className="text-[12px] font-semibold text-foreground truncate leading-tight">
                            {pageContext.title || "Introduction"}
                          </span>
                          <span className="text-[10px] text-muted-foreground/80 truncate leading-tight">
                            https://classgrid.in{pageContext.path}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLastSentDocsPath(pageContext.path!)}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/80 focus:text-foreground"
                          title="Remove page context"
                        >
                          <X className="h-3 w-3" />
                          <span className="sr-only">Remove context</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Attached file chips and Pasted Text Chip */}
                  {/* (many files: the chips scroll inside the box and the box stops growing. With the 15 files a message may carry, a narrow chat stacked them one under another and the box grew past the top of the chat, where the first ones could not be reached; owner, 2026-12-04) */}
                  {(attachedFiles.length > 0 || pastedTexts.length > 0) && (
                    <div className="px-3 pt-3 pb-0 flex flex-wrap gap-1.5 max-h-[min(16.5rem,40vh)] overflow-y-auto chat-scrollbar">
                      {pastedTexts.map((pt, idx) => (
                        <div
                          key={`pasted-${idx}`}
                          className="group relative inline-flex items-center gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2.5 shadow-sm max-w-[220px] transition-all cursor-pointer hover:bg-muted/60"
                          title="Too long to show in text field"
                          onClick={() => setEditingMode(idx)}
                        >
                          <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0">
                            <FileText className="h-4 w-4 text-blue-500" />
                          </div>
                          <div className="flex flex-col min-w-0 overflow-hidden text-left gap-0.5">
                            <span className="text-[13px] font-medium text-foreground truncate leading-tight">
                              Pasted text {pastedTexts.length > 1 ? idx + 1 : ""}
                            </span>
                            <span className="text-[12px] text-muted-foreground truncate leading-tight">
                              Pasted text
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPastedTexts(prev => prev.filter((_, i) => i !== idx));
                            }}
                            className="absolute -top-2 -right-2 h-5 w-5 rounded-full bg-background border border-border flex items-center justify-center text-muted-foreground hover:text-foreground shadow-sm transition-colors z-10 cursor-pointer"
                            title="Remove pasted text"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                      {attachedFiles.map((att) => {
                        const Icon = getFileIcon(att.type);
                        const isImage = att.type.startsWith("image/");
                        return (
                          <div
                            key={att.id}
                            className={cn(
                              "group relative inline-flex items-center gap-2 rounded-[10px] border px-3 py-2 pr-8 shadow-sm max-w-[200px] transition-all",
                              att.status === "error" ? "border-red-500/50 bg-red-500/10" : "border-border/80 bg-muted/40",
                              att.status === "uploading" ? "opacity-70 animate-pulse" : "opacity-100"
                            )}
                          >
                            {isImage ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={att.url || (att.file ? URL.createObjectURL(att.file) : "")}
                                alt={att.name}
                                className="h-6 w-6 rounded object-cover shrink-0"
                              />
                            ) : (
                              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                            )}
                            <div className="flex flex-col min-w-0 overflow-hidden text-left gap-0">
                              <span className="text-[11px] font-medium text-foreground truncate leading-tight">
                                {att.name}
                              </span>
                              {att.status === "uploading" ? (
                                <div className="h-1.5 w-full max-w-[80px] bg-muted-foreground/20 rounded-full overflow-hidden mt-1 mb-0.5">
                                  <motion.div
                                    initial={{ width: "0%" }}
                                    animate={{ width: "85%" }}
                                    transition={{ duration: 2.5, ease: "easeOut" }}
                                    className="h-full bg-emerald-500 rounded-full"
                                  />
                                </div>
                              ) : (
                                <span className="text-[10px] text-muted-foreground/70 leading-tight">
                                  {att.status === "error" ? "Failed" : formatFileSize(att.size)}
                                </span>
                              )}
                            </div>

                            {/* Allow previewing the file immediately after successful upload */}
                            {att.status === "done" && att.url && (
                              <button
                                type="button"
                                onClick={() => showFile({ name: att.name, src: att.url!, mimeType: att.type })}
                                className="absolute inset-0 w-full h-full cursor-pointer z-10"
                                title="Preview file"
                              />
                            )}

                            <button
                              type="button"
                              onClick={() => removeAttachedFile(att.id)}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors z-20 cursor-pointer"
                              title={`Remove ${att.name}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="absolute top-3 right-3 z-10">
                    {input.trim().split(/\s+/).filter(w => w.length > 0).length >= 90 && (
                      <button
                        type="button"
                        onClick={() => setIsExpandedBox(!isExpandedBox)}
                        className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-all cursor-pointer opacity-0 focus-within:opacity-100 group-hover:opacity-100"
                        title={isExpandedBox ? "Collapse input" : "Expand input"}
                      >
                        {isExpandedBox ? (
                          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M4 14h6v6" />
                            <path d="M20 10h-6V4" />
                            <path d="M14 10l7-7" />
                            <path d="M3 21l7-7" />
                          </svg>
                        ) : (
                          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M20 10h-6V4" />
                            <path d="M4 14h6v6" />
                          </svg>
                        )}
                      </button>
                    )}
                  </div>

                  {/* @ mention popover */}
                  <AnimatePresence>
                    {atMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 10 }}
                        transition={{ duration: 0.15 }}
                        className="absolute bottom-[100%] mb-2 left-0 w-full max-h-[350px] overflow-y-auto bg-popover rounded-2xl border border-border shadow-2xl z-50 flex flex-col p-1.5"
                      >
                        {(() => {
                          const filteredIntegrations = atMenuIntegrations.filter(item =>
                            item.name.toLowerCase().includes(atMenuQuery.toLowerCase()) ||
                            (item.description && item.description.toLowerCase().includes(atMenuQuery.toLowerCase()))
                          );
                          const baseItems = [
                            { id: "add-photos", name: "Add photos & files", description: "Upload from computer", icon: Paperclip, action: () => fileInputRef.current?.click() },
                            { id: "add-library", name: "Add from library", description: "Browse and search your files", icon: FileText, action: () => setShowFilesPanel(true) },
                            { id: "create-image", name: "Create image", description: "Visualize anything", icon: FileImage },
                            { id: "sketch", name: "Sketch", description: "Draw and attach an image", icon: FileImage },
                            { id: "web-search", name: "Web search", description: "Find real-time news and info", imgUrl: WEB_SEARCH_LOGO },
                            { id: "deep-research", name: "Deep research", description: "Get a detailed report", imgUrl: DEEP_RESEARCH_LOGO },
                          ].filter(item => item.name.toLowerCase().includes(atMenuQuery.toLowerCase()));
                          const menuItems = [...baseItems, ...notListedYet(baseItems, filteredIntegrations)];

                          return (
                            <>
                              {menuItems.map((item, index) => {
                                const isSelected = index === atMenuSelectedIndex;
                                const IconComponent = item.icon;
                                return (
                                  <button
                                    type="button"
                                    key={item.id}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      if (item.action) {
                                        item.action();
                                      } else {
                                        const text = typedNow();
                                        const cursorPosition = (inputRef.current as any)?.selectionStart || text.length;
                                        const textBeforeCursor = text.slice(0, cursorPosition);
                                        const textAfterCursor = text.slice(cursorPosition);
                                        const lastAtIndex = textBeforeCursor.lastIndexOf('@');
                                        const newInput = textBeforeCursor.slice(0, lastAtIndex) + '@' + item.name + ' ' + textAfterCursor;
                                        setInput(newInput);
                                        setTimeout(() => (inputRef.current as any)?.focus(), 0);
                                      }
                                      setAtMenuOpen(false);
                                    }}
                                    className={cn(
                                      "flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-left transition-colors",
                                      isSelected ? "bg-accent" : "hover:bg-accent/50"
                                    )}
                                    onMouseEnter={() => setAtMenuSelectedIndex(index)}
                                  >
                                    {item.imgUrl ? (
                                      <img
                                        src={item.imgUrl}
                                        alt={item.name}
                                        className="w-5 h-5 object-contain"
                                        style={{ filter: item.invertInDarkMode ? 'var(--icon-invert, none)' : item.invertInLightMode ? 'var(--icon-invert-light, none)' : 'none' }}
                                      />
                                    ) : IconComponent ? (
                                      <IconComponent className="w-5 h-5 text-popover-foreground/70 shrink-0" />
                                    ) : (
                                      <div className="w-5 h-5 shrink-0" />
                                    )}
                                    <div className="flex items-center gap-2 truncate">
                                      <span className="text-[14px] text-popover-foreground font-medium whitespace-nowrap">{item.name}</span>
                                      {item.description && (
                                        <span className="text-[14px] text-muted-foreground truncate">{item.description}</span>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                              {menuItems.length === 0 && (
                                <div className="px-4 py-3 text-sm text-muted-foreground text-center">No results found</div>
                              )}
                            </>
                          );
                        })()}
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <SlashCommandMenu open={slashMenuOpen} items={slashItems} selectedIndex={slashMenuIndex} onHover={setSlashMenuIndex} onPick={pickSlashCommand} />

                  {replyToMessage && (
                    <div 
                      className="flex items-center justify-between bg-muted/30 border border-border px-3 py-2 mx-3 mt-3 rounded-xl cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => {
                        const el = document.getElementById(`msg-${replyToMessage.id}`);
                        if (el) {
                          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          el.style.transition = 'background-color 0.3s ease';
                          el.style.backgroundColor = 'rgba(127,127,127, 0.2)';
                          setTimeout(() => el.style.backgroundColor = '', 1000);
                        }
                      }}
                    >
                      <div className="flex flex-col overflow-hidden max-w-[90%] border-l-2 border-foreground/30 pl-2 pointer-events-none">
                        <span className="font-semibold text-[11px] text-foreground mb-0.5 uppercase tracking-wider pointer-events-none">Replying to AI</span>
                        <span className="text-muted-foreground truncate whitespace-nowrap text-[13px] pointer-events-none">
                          {stripMarkdownForPreview(replyToMessage.content).substring(0, 100)}
                          {stripMarkdownForPreview(replyToMessage.content).length > 100 ? "..." : ""}
                        </span>
                      </div>
                      <button 
                        type="button" 
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setReplyToMessage(null);
                        }}
                        className="text-muted-foreground hover:text-foreground shrink-0 rounded-full hover:bg-muted p-1.5 transition-colors"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {fileMentions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 px-4 pt-3">
                      {fileMentions.map((p) => (
                        <span key={p} title={p} className="inline-flex max-w-full items-center gap-1 rounded-md border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.06] pl-1.5 pr-0.5 py-0.5 font-mono text-[12.5px] text-foreground">
                          <FileBadge path={p} />
                          <span className="min-w-0 truncate max-w-[240px]">{p.split("/").pop()}</span>
                          <button
                            type="button"
                            onClick={() => setFileMentions((list) => list.filter((x) => x !== p))}
                            className="flex items-center justify-center size-5 rounded text-muted-foreground hover:text-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
                            aria-label={`Remove ${p}`}
                          >
                            <X className="size-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* (Studio: the text and the mic's timer share this part, so the timer starts where the text starts,
                      under the attached files and pasted texts, never over them) */}
                  <div className={studioBox ? "relative" : "contents"}>
                  <RichChatInput
                    id="ask-ai-input"
                    name="askAiQuestion"
                    ref={inputRef as any}
                    disabled={isRecording || isTranscribing || !!chatEnded}
                    value={input}
                    mentions={mentionItems}
                    onChange={onTyped}
                    onPaste={handlePaste}
                    onKeyDown={(e) => {
                      if (slashMenuKey(e)) return;
                      if (atMenuOpen) {
                        const filteredIntegrations = atMenuIntegrations.filter(item =>
                          item.name.toLowerCase().includes(atMenuQuery.toLowerCase()) ||
                          (item.description && item.description.toLowerCase().includes(atMenuQuery.toLowerCase()))
                        );
                        const baseItems = [
                          { id: "add-photos", name: "Add photos & files", description: "Upload from computer", icon: Paperclip, action: () => fileInputRef.current?.click() },
                          { id: "add-library", name: "Add from library", description: "Browse and search your files", icon: FileText, action: () => setShowFilesPanel(true) },
                          { id: "create-image", name: "Create image", description: "Visualize anything", icon: FileImage },
                          { id: "sketch", name: "Sketch", description: "Draw and attach an image", icon: FileImage },
                          { id: "web-search", name: "Web search", description: "Find real-time news and info", imgUrl: WEB_SEARCH_LOGO },
                          { id: "deep-research", name: "Deep research", description: "Get a detailed report", imgUrl: DEEP_RESEARCH_LOGO },
                        ].filter(item => item.name.toLowerCase().includes(atMenuQuery.toLowerCase()));
                        const menuItems = [...baseItems, ...notListedYet(baseItems, filteredIntegrations)];

                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setAtMenuSelectedIndex(prev => (prev + 1) % menuItems.length);
                          return;
                        }
                        if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setAtMenuSelectedIndex(prev => (prev - 1 + menuItems.length) % menuItems.length);
                          return;
                        }
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const selectedItem = menuItems[atMenuSelectedIndex];
                          if (selectedItem) {
                            if (selectedItem.action) {
                              selectedItem.action();
                            } else {
                              const text = typedNow();
                              const cursorPosition = (inputRef.current as any)?.selectionStart || text.length;
                              const textBeforeCursor = text.slice(0, cursorPosition);
                              const textAfterCursor = text.slice(cursorPosition);
                              const lastAtIndex = textBeforeCursor.lastIndexOf('@');
                              const newInput = textBeforeCursor.slice(0, lastAtIndex) + '@' + selectedItem.name + ' ' + textAfterCursor;
                              setInput(newInput);
                              setTimeout(() => (inputRef.current as any)?.focus(), 0);
                            }
                          }
                          setAtMenuOpen(false);
                          return;
                        }
                        if (e.key === 'Escape') {
                          setAtMenuOpen(false);
                          return;
                        }
                      }

                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (canSubmitWith(typedNow())) {
                          submitInput();
                          setIsExpandedBox(false);
                          setAtMenuOpen(false);
                        }
                      }
                    }}
                    placeholder={attachedFiles.length > 0 ? "Add a message or send files..." : "Ask a question..."}
                    className={studioBox ? cn(
                      // (Studio's box: 16px text on 26px lines, 18px in from the sides and 15px from the top, one line
                      // tall and growing to 200px; the buttons have their own row under it)
                      "cg-composer-input block w-full resize-none bg-transparent px-[18px] text-base leading-[26px] focus:outline-none overflow-y-auto chat-scrollbar transition-all duration-300",
                      (isRecording || isTranscribing) && !keptText ? "cg-composer-recording text-transparent placeholder:text-transparent empty:before:text-transparent" : "text-foreground",
                      isExpandedBox ? "min-h-[calc(60vh-4rem)] max-h-[calc(60vh-4rem)]" : "min-h-[26px] max-h-[200px]",
                      attachedFiles.length > 0 ? "pt-3" : "pt-[15px]"
                    ) : cn(
                      // mb-12 (not pb-12): the scrolling text area ends above the buttons, so long text never slides under them
                      "w-full resize-none bg-transparent mb-12 pb-1 pl-4 pr-4 text-[16px] sm:text-sm focus:outline-none overflow-y-auto chat-scrollbar leading-relaxed transition-all duration-300",
                      // The narrow side panel has the buttons below the text, so it keeps normal side spacing
                      variant === "overlay" ? "" : cn(showFilesPanel ? "sm:pr-32" : "sm:pr-60", "@max-[56rem]:!pl-4 @max-[56rem]:!pr-4"),
                      (isRecording || isTranscribing) ? "text-transparent placeholder:text-transparent" : "text-foreground",
                      isExpandedBox ? "min-h-[calc(60vh-3rem)] max-h-[calc(60vh-3rem)]" : "min-h-[40px] max-h-[132px]", // 3rem (mb-12) less than before: same box size
                      (pageContext?.path?.startsWith("/docs") || attachedFiles.length > 0) ? "pt-3" : "pt-4 rounded-2xl"
                    )}
                  />

                  {isRecording && (
                    <div className={cn("flex items-center pointer-events-none z-10", !studioBox ? "absolute left-14 right-4 top-4" : recBelow ? "relative mx-[18px] mt-1 h-[26px]" : cn("absolute inset-x-[18px] h-[26px]", attachedFiles.length > 0 ? "top-3" : "top-[15px]"))}>
                      <div className="w-2 h-2 bg-foreground rounded-full animate-pulse mr-3 shrink-0" />
                      <span className="text-sm font-mono mr-3 text-foreground shrink-0">
                        {Math.floor(recordingTime / 60)}:{(recordingTime % 60).toString().padStart(2, '0')}
                      </span>
                      <LiveWaveform stream={micStream} level={editorLevel} />
                    </div>
                  )}
                  </div>

                  {/* The buttons. Studio's box: one row under the text ("+" on the left; the shield, the model, the
                      mic and send on the right), each a round 36px button. The other boxes: laid over the box's foot */}
                  <div className={studioBox ? "flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 pb-2 pt-1.5" : "contents"}>
                  {/* Bottom Left action bar: paperclip and AI Hub */}
                  <div className={studioBox ? "flex items-center gap-1" : "absolute bottom-3 left-4 flex items-center gap-1"}>
                    {(!isGenerating || studioBox) && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={attachedFiles.length >= maxFiles}
                        className={studioBox ? cn(composerBtn, "disabled:opacity-30") : "h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 disabled:opacity-30 transition-all cursor-pointer"}
                        title={attachedFiles.length >= maxFiles ? `Max ${maxFiles} files` : fileSizeKnown ? `Add photos and files (up to ${maxFileMb} MB each)` : "Add photos and files"}
                      >
                        {studioBox ? <Plus className={cn("h-5 w-5", isAnyFileUploading && "opacity-50")} strokeWidth={1.75} /> : <Paperclip className={cn("h-4 w-4 -rotate-45", isAnyFileUploading && "opacity-50")} />}
                      </button>
                    )}
                    {/* (Studio's box: the shield sits beside "+", as on a new chat) */}
                    {studioBox && showsPermissionMode && <PermissionModePicker value={permissionMode} onChange={setPermissionMode} studio />}
                    {/* (Classgrid Code: the AI Hub is in its Settings tab, the gear in the title bar. Studio's box in an
                        open chat: the AI Hub's button sits beside "+", since the strip with "Plugins" shows only on
                        a new chat; owner, 2026-12-03) */}
                    {import.meta.env.VITE_EDITOR !== "1" && (
                      <button
                        type="button"
                        onClick={() => setIsAiHubOpen(true)}
                        className={studioBox ? composerBtn : "h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-all cursor-pointer"}
                        title="AI Hub"
                        aria-label="AI Hub"
                      >
                        <CustomSlidersIcon className={studioBox ? "h-[18px] w-[18px]" : "h-4 w-4"} />
                      </button>
                    )}
                  </div>

                  {/* Bottom Right action bar: send OR stop */}
                  <div className={studioBox ? "ml-auto flex max-w-full flex-wrap items-center justify-end gap-x-1.5 gap-y-1" : "absolute bottom-3 right-3 flex items-center gap-0.5"}>
                    <AgentMapButton sessionId={sessionId} busy={isGenerating} renderAnswer={helperAnswer} />
                    {showsPermissionMode && !studioBox && <PermissionModePicker value={permissionMode} onChange={setPermissionMode} />}
                    <ModelPicker value={selectedModel} onChange={setSelectedModel} disabled={isGenerating} studio={studioBox} />
                    <button
                      type="button"
                      onClick={isRecording ? stopRecording : startRecording}
                      disabled={isTranscribing}
                      className={`${studioBox ? "h-9 w-9" : "h-8 w-8"} shrink-0 rounded-full flex items-center justify-center transition-all ${isTranscribing ? "opacity-50 cursor-not-allowed text-foreground bg-muted" : "cursor-pointer " + (isRecording ? "text-foreground bg-muted hover:bg-muted/80" : studioBox ? "text-[var(--cgc-btn)] hover:text-[var(--cgc-btn-on)] hover:bg-[var(--cgc-btn-hover)]" : "text-muted-foreground hover:text-foreground hover:bg-muted/80")}`}
                      title={isTranscribing ? "Transcribing..." : isRecording ? "Stop dictation" : "Dictate"}
                    >
                      {isTranscribing ? <Spinner className="h-4 w-4" /> : isRecording ? <Square className="h-4 w-4 fill-current" /> : <Mic className={studioBox ? "h-[18px] w-[18px]" : "h-4 w-4"} strokeWidth={studioBox ? 1.75 : 2} />}
                    </button>
                    {isGenerating ? (
                      // (the same size as the send button: when it turns back into it nothing moves, so a quick second
                      // click can't land on the mic beside it and start recording)
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onPointerDown={(e) => { e.preventDefault(); handleStop(); }}
                        onClick={(e) => e.preventDefault()}
                        className={studioBox ? "cg-composer-send h-9 w-9 shrink-0 rounded-full bg-foreground text-background hover:bg-foreground/90 transition-transform active:scale-95 cursor-pointer" : "h-8 w-8 shrink-0 rounded-full bg-foreground text-background hover:bg-foreground/90 shadow-sm transition-transform active:scale-95 cursor-pointer"}
                        title="Stop generating"
                        aria-label="Stop generating"
                      >
                        <Square className="h-3 w-3 fill-current" />
                      </Button>
                    ) : !canSubmit && !voice.on ? (
                      // (ONE button in this spot: voice mode's waves while there is nothing to send, the send arrow otherwise)
                      <TalkButton voice={voice} disabled={!!chatEnded} className={studioBox ? cn(composerSendBtn, "cg-composer-send") : "h-8 w-8 shrink-0 rounded-full bg-foreground text-background hover:bg-foreground/90 disabled:opacity-50 transition-all shadow-sm"} />
                    ) : (
                      <Button
                        type="submit"
                        variant="ghost"
                        size="icon"
                        disabled={!canSubmit}
                        className={studioBox ? cn(composerSendBtn, "cg-composer-send") : "h-8 w-8 shrink-0 rounded-full bg-foreground text-background hover:bg-foreground/90 disabled:opacity-50 transition-all shadow-sm"}
                      >
                        <ArrowUp className={studioBox ? "h-5 w-5" : "h-4 w-4"} strokeWidth={2} />
                        <span className="sr-only">Send question</span>
                      </Button>
                    )}
                  </div>
                  </div>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <style>{`
        @keyframes targetGlowPulse {
          0% { box-shadow: 0 0 0 0px rgba(127,127,127, 0); }
          15% { box-shadow: 0 0 0 4px rgba(127,127,127, 0.6); }
          70% { box-shadow: 0 0 0 4px rgba(127,127,127, 0.6); }
          100% { box-shadow: 0 0 0 0px rgba(127,127,127, 0); }
        }
        .msg-target-glow:target {
          animation: targetGlowPulse 2.5s ease-in-out forwards;
        }
      `}</style>
      {/* ───────────────────────────────────────────────────────────────────────── 
          FULL-PAGE: ChatGPT-style centered layout
          ────────────────────────────────────────────────────────────────────────── */}
      {variant === "full-page" ? (
        // Incognito: a dark frame with the "Incognito" bar on top and the chat in a rounded panel (like claude.ai)
        // It covers the whole screen, sidebar included (z-45: above the sidebar, below menus and dialogs at z-50)
        // (Studio: the frame is Studio's grey, bg-sidebar, and the chat inside is Studio's own card, the same edge and
        // gap as StudioModePage's; it has no cg-incognito class, so Studio's colours reach everything in it)
        <div className={studioIncognito ? "cg-incognito-studio fixed inset-0 z-[45] w-full h-[100dvh] bg-sidebar flex flex-col overflow-hidden" : isIncognito ? "cg-incognito fixed inset-0 z-[45] w-full h-[100dvh] bg-[#ffffff] dark:bg-[#0f0f0f] flex flex-col overflow-hidden" : "contents"}>
        <IncognitoTransition
          run={incognitoRun}
          onCovered={() => (incognitoRun?.kind === "enter" ? enterIncognitoNow() : leaveIncognitoNow())}
          onDone={() => setIncognitoRun(null)}
          studio={isStudio && NO_AGENT_MODE}
        />
        {isIncognito && <IncognitoBar onClose={exitIncognito} studio={studioIncognito} />}
        <div className={studioIncognito
          ? "relative flex-1 min-h-0 mx-2 mb-2 rounded-xl border border-black/[0.07] dark:border-white/[0.06] bg-background flex flex-row overflow-hidden"
          : isIncognito
          ? "relative flex-1 min-h-0 mx-1.5 mb-1.5 sm:mx-2 sm:mb-2 rounded-2xl border border-slate-200 dark:border-[#262626] !bg-[#fafafa] dark:!bg-[#000000] flex flex-row overflow-hidden"
          : "w-full h-[100dvh] !bg-[#fafafa] dark:!bg-[#000000] flex flex-row overflow-hidden"}>
          <div className="flex-1 min-w-0 min-h-0 relative flex flex-col h-full overflow-hidden">
            {/* Sidebar toggle and Top Right Header Actions */}
            {/* Studio (desktop app and website: there is no Agent mode) has Agent's Incognito button on a new chat,
                next to the pane button at the top right */}
            {NO_AGENT_MODE && pageContext?.path === "/c/studio" && emptyState && !isIncognito && !isLoadingChat && !isToolPage(sessionId) && (
              // (studio-top-actions: these buttons are part of the chat's top bar and go with it when it is hidden; the
              // bar's own button sits at their right, so they start one button further left: lib/studioTopBar.tsx)
              <div className={cn("studio-top-actions absolute top-3 z-20 flex items-center", studioMenu ? (TOP_BAR_HIDES ? "right-[84px]" : "right-12") : (TOP_BAR_HIDES ? "right-12" : "right-3"))}>
                <IncognitoButton onClick={startIncognito} />
              </div>
            )}
            {studioMenu && messages.length > 0 && sessionId && !isIncognito && !isToolPage(sessionId) && (
              <div className={cn("studio-top-actions absolute top-3 z-20 flex items-center gap-1 animate-in fade-in-0 duration-200", TOP_BAR_HIDES ? "right-[84px]" : "right-12")}>
                {/* A conversation (no project) has Agent mode's sharing, Share Grid and Share, before its menu (the menu
                    has Pin), as Studio's own buttons; Share Grid is a tab of Studio's right pane. Once the chat has a
                    project it is a project chat, as before (owner, 2026-12-03) */}
                {/* (a phone has no room for them beside the chat's name: styles/global.css, .studio-phone-hide) */}
                {studioConversation && <span className="studio-phone-hide contents"><StudioShareButtons sessionId={sessionId} onShare={handleDirectShare} /></span>}
                <StudioChatMenu
                  sessionId={sessionId}
                  isPinned={isPinned}
                  onTogglePin={handlePinToggle}
                  onDelete={() => setShowDeleteConfirm(true)}
                  messages={messages.map((m) => ({ role: m.role, content: typeof m.content === "string" ? m.content : "" }))}
                />
                {/* The orange "Open" (this same chat on the Project page, with the code editor): only for a chat that
                    belongs to a project. A conversation has no project to open there, so it has no such button
                    (owner, 2026-12-03); it appears the moment the chat is given a project. */}
                {!studioConversation && <OpenInProjectButton sessionId={sessionId} />}
                <span className="studio-phone-hide contents"><StudioOverviewButton sessionId={sessionId} /></span>
              </div>
            )}
            {/* Desktop app: Schedule and Library in Studio have the same top bar as Grids, Requests and Audit Logs
                (DashboardLayout): the sidebar button on the left and the page name in the middle */}
            {/* The same top bar on the website too (owner, 2026-11-09): inside one item it reads "Schedule / <name>".
                Solid, not see-through: the blue icons scrolling under it used to tint it blue (owner, 2026-11-19) */}
            {isToolPage(sessionId) && (
              <header className="flex h-14 shrink-0 items-center justify-center border-b border-border/50 px-4 bg-background relative z-20">
                <div className="absolute left-4 flex items-center gap-2">
                  <SidebarTrigger whenClosed after={<Separator orientation="vertical" className="h-4" />} />
                </div>
                <Breadcrumb>
                  <BreadcrumbList>
                    {detailId && (sessionId === "calls" || sessionId === "schedule") ? (
                      // Inside one item: "Calls / <the call's name>", "Schedule / <the schedule's name>" (the first part goes back to the list)
                      <>
                        <BreadcrumbItem>
                          <button type="button" className="transition-colors hover:text-foreground cursor-pointer" onClick={() => window.dispatchEvent(new Event("toolpage:back"))}>{sessionId === "calls" ? "Calls" : "Schedule"}</button>
                        </BreadcrumbItem>
                        <BreadcrumbSeparator />
                        <BreadcrumbItem>
                          <BreadcrumbPage className="max-w-[40vw] truncate">{callTitle || (sessionId === "calls" ? "Call" : "Schedule")}</BreadcrumbPage>
                        </BreadcrumbItem>
                      </>
                    ) : sessionId === "library" && detailId === "trash" ? (
                      // The Library's Trash: "Library / Trash" (Library goes back to the files)
                      <>
                        <BreadcrumbItem>
                          <button type="button" className="transition-colors hover:text-foreground cursor-pointer" onClick={() => window.dispatchEvent(new Event("toolpage:back"))}>Library</button>
                        </BreadcrumbItem>
                        <BreadcrumbSeparator />
                        <BreadcrumbItem>
                          <BreadcrumbPage>Trash</BreadcrumbPage>
                        </BreadcrumbItem>
                      </>
                    ) : sessionId === "library" && albumCrumb ? (
                      // An open album: "Albums / <name>" (Albums goes back to the albums; owner, 2026-11-30: no back arrow)
                      <>
                        <BreadcrumbItem>
                          <button type="button" className="transition-colors hover:text-foreground cursor-pointer" onClick={() => window.dispatchEvent(new Event("library:album-back"))}>Albums</button>
                        </BreadcrumbItem>
                        <BreadcrumbSeparator />
                        <BreadcrumbItem>
                          <BreadcrumbPage className="max-w-[40vw] truncate">{albumCrumb}</BreadcrumbPage>
                        </BreadcrumbItem>
                      </>
                    ) : (
                      <BreadcrumbItem>
                        <BreadcrumbPage>{sessionId === "schedule" ? "Schedule" : sessionId === "calls" ? "Calls" : "Library"}</BreadcrumbPage>
                      </BreadcrumbItem>
                    )}
                  </BreadcrumbList>
                </Breadcrumb>
              </header>
            )}
            {/* (Incognito: this row has nothing in it, so it is not drawn; it left an empty band above the chat) */}
            <div className={studioLook || isIncognito || isToolPage(sessionId) ? "hidden" : "shrink-0 flex items-center justify-between px-3 sm:px-6 pt-3 h-14"}>
              {isIncognito || pageContext?.path === "/c/studio" ? <span /> : <span><SidebarTrigger whenClosed /></span>}

              {/* Ghost button on a new chat: start an incognito chat */}
              {emptyState && !isIncognito && !isLoadingChat && !isToolPage(sessionId) && (
                <IncognitoButton onClick={startIncognito} />
              )}

              {messages.length > 0 && sessionId && !isIncognito && !isToolPage(sessionId) && pageContext?.path !== "/c/studio" && (
                <div className="flex items-center gap-1 text-muted-foreground">
                  {/* Questions list (the side list is hidden on smaller screens and phones) */}
                  <MobileTOCButton tocItems={tocItems} activeSection={activeSection} />
                  {chatShareButtons}

                  {/* Three Dot Menu */}
                  {sessionId ? (
                    <StudioChatMenu
                      sessionId={sessionId}
                      isPinned={isPinned}
                      onTogglePin={handlePinToggle}
                      onDelete={() => setShowDeleteConfirm(true)}
                      onFilesInChat={() => setShowFilesPanel(true)}
                      messages={messages.map((m) => ({ role: m.role, content: typeof m.content === "string" ? m.content : "" }))}
                    />
                  ) : null}
                </div>
              )}
            </div>

            {sessionId === "schedule" ? (
              <div className="flex-1 overflow-y-auto">
                {detailId ? <ScheduleDetailPage id={detailId} /> : <SchedulePage />}
              </div>
            ) : sessionId === "library" ? (
              <div className="flex-1 overflow-y-auto">
                <LibraryPage />
              </div>
            ) : sessionId === "calls" ? (
              <div className="flex-1 overflow-y-auto">
                {detailId ? <CallDetailPage id={detailId} /> : <CallsPage />}
              </div>
            ) : isLoadingChat ? (
              <>
                <div className="flex-1 overflow-y-scroll overscroll-contain scroll-smooth chat-scrollbar [scrollbar-gutter:stable]">
                  <div className="max-w-[48rem] mx-auto w-full px-4 py-8">
                    <div className="flex flex-col gap-6 animate-in fade-in duration-300">
                      <div className="flex justify-end">
                        <div className="w-[55%] space-y-2">
                          <div className="h-4 w-full rounded-lg bg-muted animate-pulse" />
                          <div className="h-4 w-[35%] rounded-lg bg-muted animate-pulse ml-auto" />
                        </div>
                      </div>
                      <div className="flex justify-start">
                        <div className="w-[75%] space-y-2.5">
                          <div className="h-4 w-full rounded-lg bg-muted animate-pulse" />
                          <div className="h-4 w-[90%] rounded-lg bg-muted animate-pulse" />
                          <div className="h-4 w-[65%] rounded-lg bg-muted animate-pulse" />
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <div className="w-[45%] space-y-2">
                          <div className="h-4 w-full rounded-lg bg-muted animate-pulse" />
                        </div>
                      </div>
                      <div className="flex justify-start">
                        <div className="w-[80%] space-y-2.5">
                          <div className="h-4 w-full rounded-lg bg-muted animate-pulse" />
                          <div className="h-4 w-[95%] rounded-lg bg-muted animate-pulse" />
                          <div className="h-4 w-[55%] rounded-lg bg-muted animate-pulse" />
                          <div className="h-4 w-[75%] rounded-lg bg-muted animate-pulse" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* Studio: no colour band behind the chat box (the light page showed one, the dark page does not) */}
                <div className={cn("shrink-0 pt-2 sm:pt-0 pb-3 sm:pb-6 px-3 sm:px-4 md:px-8 max-w-4xl w-full mx-auto", studioLook ? "bg-transparent" : "!bg-[#fafafa] dark:!bg-[#000000]")}>
                  {panelInput}
                </div>
              </>
            ) : emptyState ? (
              /* â”€â”€ PostHog-style: everything in one centered block â”€â”€ */
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 md:px-8 pb-3 sm:pb-0">
                {/* Desktop app, Studio's new chat: a soft purple glow from the top */}
                {DESKTOP_STUDIO && studioLook && !isIncognito && !isToolPage(sessionId) && (
                  // Light from the top centre, dimming gradually outwards to nothing above the logo, with a fine grain that
                  // only shows inside the light, so it never shows steps (light mode: a soft lavender that shows on white)
                  <div aria-hidden className="pointer-events-none absolute inset-0">
                    <div
                      className="absolute inset-0 dark:hidden"
                      style={{ background: "radial-gradient(ellipse 38% 30% at 50% 0%, rgba(139, 92, 246, 0.16) 0%, rgba(139, 92, 246, 0.14) 20%, rgba(139, 92, 246, 0.1) 40%, rgba(139, 92, 246, 0.062) 60%, rgba(139, 92, 246, 0.028) 80%, rgba(139, 92, 246, 0.008) 92%, transparent 100%)" }}
                    />
                    <div
                      className="absolute inset-0 hidden dark:block"
                      style={{ background: "radial-gradient(ellipse 38% 30% at 50% 0%, rgba(124, 58, 237, 0.11) 0%, rgba(124, 58, 237, 0.095) 20%, rgba(124, 58, 237, 0.07) 40%, rgba(124, 58, 237, 0.044) 60%, rgba(124, 58, 237, 0.02) 80%, rgba(124, 58, 237, 0.006) 92%, transparent 100%)" }}
                    />
                    <div
                      className="absolute inset-0 opacity-[0.05] mix-blend-overlay"
                      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")" }}
                    />
                  </div>
                )}
                {/* Phones: greeting in the middle, input pinned to the bottom (like ChatGPT); desktop: one centered block */}
                <div className="max-w-[68rem] w-full flex flex-col items-center gap-6 flex-1 sm:flex-none">

                  {/* Logo on the left of the greeting, one line */}
                  {!studioLook && (
                  <div className="flex items-center justify-center gap-3 mt-auto sm:mt-0">
                    <img src="/logo.png" alt="Classgrid" className="h-9 w-9 sm:h-[46px] sm:w-[46px] shrink-0 object-contain" />
                    {/* Fixed height so the input below never moves while the line types; pauses while the user types */}
                    <h2 style={{ fontFamily: "Newsreader, Georgia, serif" }} className="font-normal text-[1.75rem] sm:text-[2.25rem] leading-tight tracking-[-0.01em] text-[#141413] dark:text-[#faf9f5] min-h-[2.5rem]">
                      {isIncognito ? (
                        <motion.span
                          className="inline-block"
                          initial={{ opacity: 0, y: 14, filter: "blur(8px)" }}
                          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
                        >
                          You’re incognito
                        </motion.span>
                      ) : <TypingGreeting name={user?.name} paused={input.trim().length > 0} />}
                    </h2>
                  </div>
                  )}

                  {/* Studio's new chat (website and desktop app): a faint Classgrid logo fading downwards (white in dark
                      mode, black in light mode), and the greeting below it */}
                  {studioLook && !isToolPage(sessionId) && (
                    <div className="flex flex-col items-center gap-10 mt-auto sm:mt-0">
                      <ClassgridLogoIcon
                        size={76}
                        aria-hidden
                        className="text-black/[0.18] dark:text-white/[0.2]"
                        style={{ maskImage: "linear-gradient(to bottom, black 0%, rgba(0,0,0,0.6) 45%, transparent 90%)", WebkitMaskImage: "linear-gradient(to bottom, black 0%, rgba(0,0,0,0.6) 45%, transparent 90%)" }}
                      />
                      <h2 style={{ fontFamily: '"Google Sans", "DM Sans", system-ui, sans-serif' }} className="font-normal text-[1.5rem] sm:text-[1.75rem] leading-tight tracking-[-0.01em] text-center text-foreground">
                        {/* (Incognito: the same greeting block, with its own line) */}
                        {isIncognito ? "You’re incognito" : <>Hi {(user?.name || "").trim().split(/\s+/)[0] || "there"}, what can we get done today?</>}
                      </h2>
                    </div>
                  )}

                  {/* The user's plan ("Free plan · Upgrade"), like Claude's app */}
                  {!isIncognito && !isToolPage(sessionId) && <PlanPill />}

                  {/* Inline input form â€” not using panelInput */}
                  <div className={cn("w-full mt-auto sm:mt-0 @max-[18rem]:hidden", studioBox ? "cg-composer @container relative max-w-[768px]" : "max-w-[640px]")}>
                    {/* (not in Incognito: like Agent mode's, an Incognito chat belongs to no project) */}
                    {isTerminated ? (
                      <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-center text-sm font-medium text-red-500">
                        <p>This conversation has been terminated.</p>
                      </div>
                    ) : (
                      <>
                        <AnimatePresence>
                          {messageQueue.length > 0 && (
                            <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} className="flex flex-col items-start gap-2 w-full mb-2">
                              <motion.button
                                type="button"
                                initial={{ opacity: 0, scale: 0.8 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.8 }}
                                onClick={() => setIsQueueVisible(!isQueueVisible)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background border border-border/50 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors text-[13px] shadow-sm font-medium"
                              >
                                <Layers className="h-3.5 w-3.5" />
                                {messageQueue.length} queued
                              </motion.button>
                              <AnimatePresence>
                                {isQueueVisible && (
                                  <motion.div
                                    initial={{ opacity: 0, height: 0, y: -10 }}
                                    animate={{ opacity: 1, height: 'auto', y: 0 }}
                                    exit={{ opacity: 0, height: 0, y: -10 }}
                                    className="flex flex-col gap-0 w-full py-2 px-2 rounded-lg bg-background border border-border/40 max-h-[200px] overflow-y-auto chat-scrollbar origin-top"
                                  >
                                    <AnimatePresence>
                                      {messageQueue.map((msg) => (
                                        <motion.div
                                          key={msg.id}
                                          layout
                                          initial={{ opacity: 0, scale: 0.95 }}
                                          animate={{ opacity: 1, scale: 1 }}
                                          exit={{ opacity: 0, scale: 0.95 }}
                                          transition={{ duration: 0.2 }}
                                          className="group flex items-center justify-between gap-2 py-1.5 px-2 rounded-md text-muted-foreground hover:bg-muted/50 hover:text-foreground cursor-default transition-colors shrink-0"
                                        >
                                          <div className="flex items-center gap-2 min-w-0 flex-1">
                                            <CornerDownRight className="h-3.5 w-3.5 shrink-0" />
                                            <span className="text-[13px] truncate">
                                              {msg.text || (msg.attachedFiles.length > 0 ? "Attached files..." : "Pending...")}
                                            </span>
                                          </div>
                                          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 shrink-0 transition-opacity">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                // One message goes next (the yellow dot); a second one pressed Send waits right after it, never lost
                                                if (priorityMessage) { setMessageQueue(prev => [msg, ...prev.filter(m => m.id !== msg.id)]); return; }
                                                setMessageQueue(prev => prev.filter(m => m.id !== msg.id));
                                                setPriorityMessage(msg);
                                              }}
                                              className="text-[12px] cursor-pointer px-2 py-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                            >
                                              Send
                                            </button>
                                            {!msg.codeNotes?.length && (
                                              <button
                                                type="button"
                                                onClick={() => editQueued(msg)}
                                                className="text-[12px] cursor-pointer px-2 py-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                              >
                                                Edit
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => setMessageQueue(prev => prev.filter(m => m.id !== msg.id))}
                                              className="cursor-pointer p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                              title="Cancel"
                                            >
                                              <X className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        </motion.div>
                                      ))}
                                    </AnimatePresence>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </motion.div>
                          )}
                        </AnimatePresence>
                        {endedView && (
                          <>
                            <ChatEndedCard reason={endedView.reason} onNewChat={handleEndedNewChat} onFeedback={() => setEndedFeedbackOpen(true)} />
                            {endedFeedbackOpen && (
                              <AiFeedbackModal isOpen={endedFeedbackOpen} onClose={() => setEndedFeedbackOpen(false)} onSubmit={submitEndedFeedback} isSubmitting={endedFeedbackSubmitting} />
                            )}
                          </>
                        )}
                        {/* Studio: the project / folder row is a rounded tab that sits on top of the input box, one shape with
                            it (the box's rounded top corners show against the tab, like the code editor's chat). Not in
                            Incognito: like Agent mode's, an Incognito chat belongs to no project */}
                        {inputHeader && !studioBox && !isIncognito && !endedView && (
                          <div className="relative z-0 -mb-[24px] mx-[5px] flex items-center rounded-t-[22px] border border-b-0 border-black/[0.16] dark:border-white/[0.2] bg-black/[0.045] dark:bg-white/[0.06] px-4 pt-2 pb-[32px] text-[13.5px]">
                            {inputHeader}
                          </div>
                        )}
                        <form onSubmit={handleSubmit} className={cn("@container space-y-2", endedView && "hidden")}>
                          <div className={cn(
                            studioBox ? composerBoxLook : "group relative w-full shadow-[0_6px_24px_-8px_rgba(0,0,0,0.18)] dark:shadow-[0_8px_28px_-8px_rgba(0,0,0,0.7)] rounded-[24px] border border-black/[0.16] dark:border-white/[0.2] ring-[5px] ring-black/[0.03] dark:ring-white/[0.035] !bg-white dark:!bg-[#0f0f0f] focus-within:border-black/80 dark:focus-within:border-white/50 focus-within:ring-1 focus-within:ring-black/80 dark:focus-within:ring-white/50 transition-all duration-300",
                            isIncognito && "border-dashed border-slate-300 dark:border-[#3a3a3a]",
                            isIncognito && studioBox && "cg-composer-incognito"
                          )}>
                            <input
                              ref={fileInputRef}
                              type="file"
                              multiple
                              accept={ACCEPTED_FILE_TYPES}
                              onChange={handleFileSelect}
                              className="hidden"
                            />
                            {isStudio && <StudioCodeNotesBar />}
                            {/* Files dropped from the Files tab (the same chips as the chat box below a chat) */}
                            {fileMentions.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 px-4 pt-3">
                                {fileMentions.map((p) => (
                                  <span key={p} title={p} className="inline-flex max-w-full items-center gap-1 rounded-md border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.06] pl-1.5 pr-0.5 py-0.5 font-mono text-[12.5px] text-foreground">
                                    <FileBadge path={p} />
                                    <span className="min-w-0 truncate max-w-[240px]">{p.split("/").pop()}</span>
                                    <button
                                      type="button"
                                      onClick={() => setFileMentions((list) => list.filter((x) => x !== p))}
                                      className="flex items-center justify-center size-5 rounded text-muted-foreground hover:text-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
                                      aria-label={`Remove ${p}`}
                                    >
                                      <X className="size-3" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                            {(attachedFiles.length > 0 || pastedTexts.length > 0) && (
                              <div className="px-3 pt-3 pb-0 flex flex-wrap gap-1.5 max-h-[min(16.5rem,40vh)] overflow-y-auto chat-scrollbar">
                                {pastedTexts.map((pt, idx) => (
                                  <div
                                    key={`pasted-inline-${idx}`}
                                    className="group relative inline-flex items-center gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2.5 shadow-sm max-w-[220px] transition-all cursor-pointer hover:bg-muted/60"
                                    title="Too long to show in text field"
                                    onClick={() => setEditingMode(idx)}
                                  >
                                    <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0">
                                      <FileText className="h-4 w-4 text-blue-500" />
                                    </div>
                                    <div className="flex flex-col min-w-0 overflow-hidden text-left gap-0.5">
                                      <span className="text-[13px] font-medium text-foreground truncate leading-tight">
                                        Pasted text {pastedTexts.length > 1 ? idx + 1 : ""}
                                      </span>
                                      <span className="text-[12px] text-muted-foreground truncate leading-tight">
                                        Pasted text
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPastedTexts(prev => prev.filter((_, i) => i !== idx));
                                      }}
                                      className="absolute -top-2 -right-2 h-5 w-5 rounded-full bg-background border border-border flex items-center justify-center text-muted-foreground hover:text-foreground shadow-sm transition-colors z-10 cursor-pointer"
                                      title="Remove pasted text"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  </div>
                                ))}
                                {attachedFiles.map((att) => {
                                  const Icon = getFileIcon(att.type);
                                  const isImage = att.type.startsWith("image/");
                                  return (
                                    <div
                                      key={att.id}
                                      className={cn(
                                        "group relative inline-flex items-center gap-2 rounded-[10px] border px-3 py-2 pr-8 shadow-sm max-w-[200px] transition-all",
                                        att.status === "error" ? "border-red-500/50 bg-red-500/10" : "border-border/80 bg-muted/40",
                                        att.status === "uploading" ? "opacity-70 animate-pulse" : "opacity-100"
                                      )}
                                    >
                                      {isImage ? (
                                        /* eslint-disable-next-line @next/next/no-img-element */
                                        <img
                                          src={att.url || (att.file ? URL.createObjectURL(att.file) : "")}
                                          alt={att.name}
                                          className="h-6 w-6 rounded object-cover shrink-0"
                                        />
                                      ) : (
                                        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                                      )}
                                      <div className="flex flex-col min-w-0 overflow-hidden text-left gap-0">
                                        <span className="text-[11px] font-medium text-foreground truncate leading-tight">
                                          {att.name}
                                        </span>
                                        {att.status === "uploading" ? (
                                          <div className="h-1.5 w-full max-w-[80px] bg-muted-foreground/20 rounded-full overflow-hidden mt-1 mb-0.5">
                                            <motion.div
                                              initial={{ width: "0%" }}
                                              animate={{ width: "85%" }}
                                              transition={{ duration: 2.5, ease: "easeOut" }}
                                              className="h-full bg-emerald-500 rounded-full"
                                            />
                                          </div>
                                        ) : (
                                          <span className="text-[10px] text-muted-foreground/70 leading-tight">
                                            {att.status === "error" ? "Failed" : formatFileSize(att.size)}
                                          </span>
                                        )}
                                      </div>

                                      {/* Allow previewing the file immediately after successful upload */}
                                      {att.status === "done" && att.url && (
                                        <button
                                          type="button"
                                          onClick={() => showFile({ name: att.name, src: att.url!, mimeType: att.type })}
                                          className="absolute inset-0 w-full h-full cursor-pointer z-10"
                                          title="Preview file"
                                        />
                                      )}

                                      <button
                                        type="button"
                                        onClick={() => removeAttachedFile(att.id)}
                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors z-20 cursor-pointer"
                                        title={`Remove ${att.name}`}
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                            <div className="absolute top-3 right-3 z-10">
                              {input.trim().split(/\s+/).filter(w => w.length > 0).length >= 90 && (
                                <button
                                  type="button"
                                  onClick={() => setIsExpandedBox(!isExpandedBox)}
                                  className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-all cursor-pointer opacity-0 focus-within:opacity-100 group-hover:opacity-100"
                                  title={isExpandedBox ? "Collapse input" : "Expand input"}
                                >
                                  {isExpandedBox ? (
                                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                      <path d="M4 14h6v6" />
                                      <path d="M20 10h-6V4" />
                                      <path d="M14 10l7-7" />
                                      <path d="M3 21l7-7" />
                                    </svg>
                                  ) : (
                                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                      <path d="M20 10h-6V4" />
                                      <path d="M4 14h6v6" />
                                    </svg>
                                  )}
                                </button>
                              )}
                            </div>

                            {/* @ mention popover */}
                            <AnimatePresence>
                              {atMenuOpen && (
                                <motion.div
                                  initial={{ opacity: 0, y: -10 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: -10 }}
                                  transition={{ duration: 0.15 }}
                                  className="absolute top-[100%] mt-2 left-0 w-full max-h-[160px] overflow-y-auto bg-popover rounded-2xl border border-border shadow-2xl z-50 flex flex-col p-1.5 custom-scrollbar"
                                >
                                  {(() => {
                                    const filteredIntegrations = atMenuIntegrations.filter(item =>
                                      item.name.toLowerCase().includes(atMenuQuery.toLowerCase()) ||
                                      (item.description && item.description.toLowerCase().includes(atMenuQuery.toLowerCase()))
                                    );
                                    const baseItems = [
                                      { id: "add-photos", name: "Add photos & files", description: "Upload from computer", icon: Paperclip, action: () => fileInputRef.current?.click() },
                                      { id: "add-library", name: "Add from library", description: "Browse and search your files", icon: FileText, action: () => setShowFilesPanel(true) },
                                      { id: "create-image", name: "Create image", description: "Visualize anything", icon: FileImage },
                                      { id: "sketch", name: "Sketch", description: "Draw and attach an image", icon: FileImage },
                                      { id: "web-search", name: "Web search", description: "Find real-time news and info", imgUrl: WEB_SEARCH_LOGO },
                                      { id: "deep-research", name: "Deep research", description: "Get a detailed report", imgUrl: DEEP_RESEARCH_LOGO },
                                    ].filter(item => item.name.toLowerCase().includes(atMenuQuery.toLowerCase()));
                                    const menuItems = [...baseItems, ...notListedYet(baseItems, filteredIntegrations)];

                                    return (
                                      <>
                                        {menuItems.map((item, index) => {
                                          const isSelected = index === atMenuSelectedIndex;
                                          const IconComponent = item.icon;
                                          return (
                                            <button
                                              type="button"
                                              key={item.id}
                                              onClick={(e) => {
                                                e.preventDefault();
                                                if (item.action) {
                                                  item.action();
                                                } else {
                                                  const text = typedNow();
                                                  const cursorPosition = (inputRef.current as any)?.selectionStart || text.length;
                                                  const textBeforeCursor = text.slice(0, cursorPosition);
                                                  const textAfterCursor = text.slice(cursorPosition);
                                                  const lastAtIndex = textBeforeCursor.lastIndexOf('@');
                                                  const newInput = textBeforeCursor.slice(0, lastAtIndex) + '@' + item.name + ' ' + textAfterCursor;
                                                  setInput(newInput);
                                                  setTimeout(() => (inputRef.current as any)?.focus(), 0);
                                                }
                                                setAtMenuOpen(false);
                                              }}
                                              className={cn(
                                                "flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-left transition-colors",
                                                isSelected ? "bg-accent" : "hover:bg-accent/50"
                                              )}
                                              onMouseEnter={() => setAtMenuSelectedIndex(index)}
                                            >
                                              {item.imgUrl ? (
                                                <img
                                                  src={item.imgUrl}
                                                  alt={item.name}
                                                  className="w-5 h-5 object-contain"
                                                  style={{ filter: item.invertInDarkMode ? 'var(--icon-invert, none)' : item.invertInLightMode ? 'var(--icon-invert-light, none)' : 'none' }}
                                                />
                                              ) : IconComponent ? (
                                                <IconComponent className="w-5 h-5 text-popover-foreground/70 shrink-0" />
                                              ) : (
                                                <div className="w-5 h-5 shrink-0" />
                                              )}
                                              <div className="flex items-center gap-2 truncate">
                                                <span className="text-[14px] text-popover-foreground font-medium whitespace-nowrap">{item.name}</span>
                                                {item.description && (
                                                  <span className="text-[14px] text-muted-foreground truncate">{item.description}</span>
                                                )}
                                              </div>
                                            </button>
                                          );
                                        })}
                                        {menuItems.length === 0 && (
                                          <div className="px-4 py-3 text-sm text-muted-foreground text-center">No results found</div>
                                        )}
                                      </>
                                    );
                                  })()}
                                </motion.div>
                              )}
                            </AnimatePresence>
                            <SlashCommandMenu open={slashMenuOpen} items={slashItems} selectedIndex={slashMenuIndex} onHover={setSlashMenuIndex} onPick={pickSlashCommand} below />

                            {/* (Studio: the text sits in its own padded part, above the row of buttons) */}
                            <div className={studioBox ? "relative px-[18px] pt-[15px]" : "contents"}>
                            <RichChatInput
                              id="ask-ai-input"
                              name="askAiQuestion"
                              ref={inputRef as any}
                              disabled={isRecording || isTranscribing}
                              value={input}
                              mentions={mentionItems}
                              onChange={onTyped}
                              onPaste={handlePaste}
                              onKeyDown={(e) => {
                                if (slashMenuKey(e)) return;
                                if (atMenuOpen) {
                                  const filteredIntegrations = atMenuIntegrations.filter(item =>
                                    item.name.toLowerCase().includes(atMenuQuery.toLowerCase()) ||
                                    (item.description && item.description.toLowerCase().includes(atMenuQuery.toLowerCase()))
                                  );
                                  const baseItems = [
                                    { id: "add-photos", name: "Add photos & files", description: "Upload from computer", icon: Paperclip, action: () => fileInputRef.current?.click() },
                                    { id: "add-library", name: "Add from library", description: "Browse and search your files", icon: FileText, action: () => setShowFilesPanel(true) },
                                    { id: "create-image", name: "Create image", description: "Visualize anything", icon: FileImage },
                                    { id: "sketch", name: "Sketch", description: "Draw and attach an image", icon: FileImage },
                                    { id: "web-search", name: "Web search", description: "Find real-time news and info", imgUrl: WEB_SEARCH_LOGO },
                                    { id: "deep-research", name: "Deep research", description: "Get a detailed report", imgUrl: DEEP_RESEARCH_LOGO },
                                  ].filter(item => item.name.toLowerCase().includes(atMenuQuery.toLowerCase()));
                                  const menuItems = [...baseItems, ...notListedYet(baseItems, filteredIntegrations)];

                                  if (e.key === 'ArrowDown') {
                                    e.preventDefault();
                                    setAtMenuSelectedIndex(prev => (prev + 1) % menuItems.length);
                                    return;
                                  }
                                  if (e.key === 'ArrowUp') {
                                    e.preventDefault();
                                    setAtMenuSelectedIndex(prev => (prev - 1 + menuItems.length) % menuItems.length);
                                    return;
                                  }
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const selectedItem = menuItems[atMenuSelectedIndex];
                                    if (selectedItem) {
                                      if (selectedItem.action) {
                                        selectedItem.action();
                                      } else {
                                        const text = typedNow();
                                        const cursorPosition = (inputRef.current as any)?.selectionStart || text.length;
                                        const textBeforeCursor = text.slice(0, cursorPosition);
                                        const textAfterCursor = text.slice(cursorPosition);
                                        const lastAtIndex = textBeforeCursor.lastIndexOf('@');
                                        const newInput = textBeforeCursor.slice(0, lastAtIndex) + '@' + selectedItem.name + ' ' + textAfterCursor;
                                        setInput(newInput);
                                        setTimeout(() => (inputRef.current as any)?.focus(), 0);
                                      }
                                    }
                                    setAtMenuOpen(false);
                                    return;
                                  }
                                  if (e.key === 'Escape') {
                                    setAtMenuOpen(false);
                                    return;
                                  }
                                }

                                if (e.key === "Enter" && !e.shiftKey) {
                                  e.preventDefault();
                                  if (canSubmitWith(typedNow())) {
                                    submitInput();
                                    setIsExpandedBox(false);
                                    setAtMenuOpen(false);
                                  }
                                }
                              }}
                              placeholder="Ask anything, analyse a file, or schedule a task…"
                              className={studioBox ? composerInputLook(2) : cn(
                                "w-full resize-none bg-transparent mb-12 pb-1 pl-4 pr-4 pt-4 rounded-2xl text-[16px] sm:text-sm focus:outline-none overflow-y-auto chat-scrollbar leading-relaxed transition-all duration-300",
                                showFilesPanel ? "sm:pr-32" : "sm:pr-60",
                                "@max-[56rem]:!pl-4 @max-[56rem]:!pr-4", // a narrow chat column (Studio Mode) drops the wide side spaces
                                (isRecording || isTranscribing) ? "text-transparent placeholder:text-transparent" : "text-foreground",
                                isExpandedBox ? "min-h-[calc(60vh-3rem)] max-h-[calc(60vh-3rem)]" : "min-h-[40px] max-h-[132px]"
                              )}
                            />

                            {isRecording && (
                              <div className={cn("flex items-center pointer-events-none z-10", !studioBox ? "absolute left-14 right-4 top-4" : recBelow ? "relative mt-1 h-[26px]" : "absolute inset-x-[18px] top-[15px] h-[26px]")}>
                                <div className="w-2 h-2 bg-foreground rounded-full animate-pulse mr-3 shrink-0" />
                                <span className="text-sm font-mono mr-3 text-foreground shrink-0">
                                  {Math.floor(recordingTime / 60)}:{(recordingTime % 60).toString().padStart(2, '0')}
                                </span>
                                <LiveWaveform stream={micStream} level={editorLevel} />
                              </div>
                            )}
                            </div>

                            {/* The buttons. Studio's box: one row under the text ("+" and the AI Hub on the left; the
                                shield, the model, the mic and send on the right), each a round 36px button. The other
                                boxes: laid over the box's foot, as before */}
                            <div className={studioBox ? "flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 pb-2 pt-1.5" : "contents"}>
                            <div className={studioBox ? "flex items-center gap-1" : "absolute bottom-3 left-4 flex items-center gap-1"}>
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={attachedFiles.length >= maxFiles}
                                className={studioBox ? cn(composerBtn, "disabled:opacity-30") : "h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 disabled:opacity-30 transition-all cursor-pointer"}
                                title={attachedFiles.length >= maxFiles ? `Max ${maxFiles} files` : fileSizeKnown ? `Add photos and files (up to ${maxFileMb} MB each)` : "Add photos and files"}
                              >
                                {studioBox ? <Plus className="h-5 w-5" strokeWidth={1.75} /> : <Paperclip className="h-4 w-4 -rotate-45" />}
                              </button>
                              {/* (Studio's box: the shield, how much the agent may do without asking, sits beside "+") */}
                              {studioBox && showsPermissionMode && <PermissionModePicker value={permissionMode} onChange={setPermissionMode} studio />}
                              {/* (Classgrid Code: the AI Hub is in its Settings tab, the gear in the title bar) */}
                              {/* (Studio's box: the AI Hub is the strip's "Plugins" under the box, so the row keeps only "+") */}
                              {import.meta.env.VITE_EDITOR !== "1" && (!studioBox || projectPanel) && (
                                <button
                                  type="button"
                                  onClick={() => setIsAiHubOpen(true)}
                                  className={studioBox ? composerBtn : "h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-all cursor-pointer"}
                                  title="AI Hub"
                                >
                                  <CustomSlidersIcon className={studioBox ? "h-[18px] w-[18px]" : "h-4 w-4"} />
                                </button>
                              )}
                            </div>

                            {/* Bottom right: send */}
                            <div className={studioBox ? "ml-auto flex max-w-full flex-wrap items-center justify-end gap-x-1.5 gap-y-1" : "absolute bottom-3 right-3 flex items-center gap-0.5"}>
                              <AgentMapButton sessionId={sessionId} busy={isGenerating} renderAnswer={helperAnswer} />
                              {showsPermissionMode && !studioBox && <PermissionModePicker value={permissionMode} onChange={setPermissionMode} />}
                              <ModelPicker value={selectedModel} onChange={setSelectedModel} studio={studioBox} />
                              <button
                                type="button"
                                onClick={isRecording ? stopRecording : startRecording}
                                disabled={isTranscribing}
                                className={`${studioBox ? "h-9 w-9" : "h-8 w-8"} shrink-0 rounded-full flex items-center justify-center transition-all ${isTranscribing ? "opacity-50 cursor-not-allowed text-foreground bg-muted" : "cursor-pointer " + (isRecording ? "text-foreground bg-muted hover:bg-muted/80" : studioBox ? "text-[var(--cgc-btn)] hover:text-[var(--cgc-btn-on)] hover:bg-[var(--cgc-btn-hover)]" : "text-muted-foreground hover:text-foreground hover:bg-muted/80")}`}
                                title={isTranscribing ? "Transcribing..." : isRecording ? "Stop dictation" : "Dictate"}
                              >
                                {isTranscribing ? <Spinner className="h-4 w-4" /> : isRecording ? <Square className="h-4 w-4 fill-current" /> : <Mic className={studioBox ? "h-[18px] w-[18px]" : "h-4 w-4"} strokeWidth={studioBox ? 1.75 : 2} />}
                              </button>
                              {/* ONE button in this spot (owner, 2026-12-24): voice mode's waves while there is nothing to send,
                                  the send arrow otherwise. Same place, same size, same look: the row never shifts. */}
                              {!canSubmit && !voice.on && !isGenerating ? (
                                <TalkButton voice={voice} disabled={!!chatEnded} className={studioBox ? cn(composerSendBtn, "cg-composer-send") : "h-8 w-8 shrink-0 rounded-full bg-foreground text-background hover:bg-foreground/90 disabled:opacity-50 transition-all shadow-sm"} />
                              ) : (
                                <Button
                                  type="submit"
                                  variant="ghost"
                                  size="icon"
                                  disabled={!canSubmit}
                                  className={studioBox ? cn(composerSendBtn, "cg-composer-send") : "h-8 w-8 shrink-0 rounded-full bg-foreground text-background hover:bg-foreground/90 disabled:opacity-50 transition-all shadow-sm"}
                                >
                                  <ArrowUp className={studioBox ? "h-5 w-5" : "h-4 w-4"} strokeWidth={2} />
                                  <span className="sr-only">Send question</span>
                                </Button>
                              )}
                            </div>
                            </div>
                          </div>
                          {/* Studio, a new chat: the strip tucked under the box (the project, Files, Plugins and, on the
                              website, the desktop app). Not in Incognito: an Incognito chat belongs to no project */}
                          {studioBox && !projectPanel && !isIncognito && (
                            <div className="cg-composer-strip relative z-0 !-mt-3 mx-[13px] flex min-h-[64px] flex-wrap items-end justify-between gap-x-4 gap-y-2 rounded-b-2xl px-4 pb-3 pt-6 text-sm">
                              <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2 @max-[34rem]:gap-x-4">
                                {inputHeader}
                                <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("studio:open-tab", { detail: { kind: "files", sessionId } }))} className="cg-composer-strip-btn flex shrink-0 items-center gap-2 cursor-pointer">
                                  <FilesIcon className="h-4 w-4" strokeWidth={1.75} />Files
                                </button>
                                {import.meta.env.VITE_EDITOR !== "1" && (
                                  <button type="button" onClick={() => { setAiHubInitialTab("plugins"); setIsAiHubOpen(true); }} className="cg-composer-strip-btn flex shrink-0 items-center gap-2 cursor-pointer">
                                    <CustomSlidersIcon className="h-4 w-4" />Plugins
                                  </button>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-4">
                                {import.meta.env.VITE_DESKTOP !== "1" && (
                                  <a href="https://classgrid.in/download" target="_blank" rel="noreferrer" className="cg-composer-strip-btn hidden shrink-0 items-center gap-2 sm:flex @max-[42rem]:!hidden">
                                    <Monitor className="h-4 w-4" strokeWidth={1.75} />Open desktop app
                                  </a>
                                )}
                              </div>
                            </div>
                          )}
                        </form>
                      </>
                    )}
                    {isIncognito && (
                      <p className="mt-5 text-center text-[13.5px] leading-relaxed text-slate-500 dark:text-[#8a8a8a]">
                        Incognito chats are not saved to your history or search.<br className="hidden sm:block" /> They stay in this browser until you close them.
                      </p>
                    )}
                  </div>

                </div>
              </div>
            ) : (
              /* â”€â”€ Active conversation: messages scroll, input pinned at bottom â”€â”€ */
              <>
                {/* (Studio: the messages and their scrollbar start below the chat's top bar, never behind it. Studio's
                    Incognito has no such bar, so no room is left for one) */}
                <div
                  ref={chatScrollRef}
                  className={cn("flex-1 min-h-0 overflow-y-scroll overscroll-contain scroll-smooth chat-scrollbar [scrollbar-gutter:stable]", studioLook && !isIncognito && variant === "full-page" && "studio-chat-scroll mt-12")}
                >
                  {panelChat}
                </div>
                {/* Studio: no colour band behind the chat box (the light page showed one, the dark page does not) */}
                <div className={cn("shrink-0 pt-2 sm:pt-0 pb-3 sm:pb-6 px-3 sm:px-4 md:px-8 max-w-4xl w-full mx-auto", studioLook ? "bg-transparent" : "!bg-[#fafafa] dark:!bg-[#000000]")}>
                  {panelInput}
                </div>
              </>
            )}
          </div>
          {/* Files / Workspace Panel integrated into page layout */}
          <AnimatePresence>
            {showFilesPanel && pageContext?.path !== "/c/studio" && (
              <WorkspacePanel
                isOpen={showFilesPanel}
                onClose={() => setShowFilesPanel(false)}
                chatFiles={chatFiles}
                setPreviewFile={setPreviewFile}
                hasPlan={hasPlan}
                hasSandboxFiles={hasSandboxFiles}
                isStreaming={submitting}
                liveSiteUrl={liveSiteUrl}
                sandboxFiles={sandboxFiles}
                currentHtml={latestHtml}
                currentCss={latestCss}
                currentJs={latestJs}
                planNode={planNode}
                planSteps={planSteps}
                completedPlanSteps={completedPlanSteps}
                planStepStatus={planStepStatus}
              />
            )}
            {/* (outside Studio: in Studio Share Grid is a tab of the right pane, StudioShareGridView) */}
            {showGridPanel && !showFilesPanel && gridSessionId && pageContext?.path !== "/c/studio" && (
              <ShareGridPanel key="share-grid" sessionId={gridSessionId} myEmail={gridMyEmail} onClose={() => setShowGridPanel(false)} />
            )}
          </AnimatePresence>
          {/* Right-side TOC showing user questions */}
          {/* (Studio, in Incognito too: Studio's question marks on the left edge, not Agent mode's list on the right;
              owner, 2026-11-21) */}
          {tocItems.length > 0 && !showFilesPanel && !showGridPanel && !studioLook && <ScrollSpyTOC tocItems={tocItems} activeSection={activeSection} />}
          {studioLook && !isToolPage(sessionId) && <QuestionDots tocItems={tocItems} activeSection={activeSection} />}
        </div>
        </div>
      ) : null}

      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
          DESKTOP: Side Panel Layout
          â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {variant === "in-flow" ? (
        <div
          className={cn(
            "hidden sm:block shrink-0 overflow-hidden sticky top-0 h-[100dvh]",
            "transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            prefersReducedMotion && "!duration-0",
            open ? "w-[400px]" : "w-0"
          )}
        >
          <aside
            className="h-[100dvh] w-[400px] flex flex-col border-l border-border bg-background"
            aria-hidden={!open}
          >
            {panelHeader}
            {panelChat}
            {panelInput}
          </aside>
        </div>
      ) : null}

      {variant === "overlay" ? (
        <AnimatePresence>
          {!isMobile && open && (
            <motion.aside
              aria-hidden={!open}
              className="fixed inset-y-0 right-0 z-[120] w-[400px] flex flex-col border-l border-border !bg-[#fafafa] dark:!bg-[#000000] hidden sm:flex"
              style={overlayWidth ? { width: overlayWidth } : undefined}
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={prefersReducedMotion ? { duration: 0 } : panelTransition}
            >
              {onOverlayWidthChange && <OverlayDragHandle onChange={onOverlayWidthChange} onResizingChange={onOverlayResizingChange} />}
              {panelHeader}
              <div className={centerEmptyInput ? "flex-1" : "hidden"} />
              {centerEmptyInput && emptyGreeting}
              {panelChat}
              {panelInput}
              <div className={centerEmptyInput ? "flex-1" : "hidden"} />
            </motion.aside>
          )}
        </AnimatePresence>
      ) : null}

      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
          MOBILE: Fixed bottom-sheet (unchanged from production)
          â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      <AnimatePresence>
        {open && isMobile && variant !== "full-page" ? (
          <motion.button
            key="ask-ai-overlay"
            type="button"
            aria-label="Close Ask AI panel"
            onClick={() => onOpenChange(false)}
            className="fixed inset-0 z-[110] bg-background/70 backdrop-blur-sm sm:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
          />
        ) : null}
      </AnimatePresence>

      {/* The full-page chat has its own phone layout; this sheet is only for the small Ask AI panel */}
      {isMobile && variant !== "full-page" && (
        <motion.aside
          aria-hidden={!open}
          className={cn(
            "fixed z-[120] flex flex-col border-border bg-background shadow-2xl sm:hidden",
            "inset-x-0 bottom-0 h-[100dvh] w-full border-t",
            open ? "pointer-events-auto" : "pointer-events-none"
          )}
          initial={false}
          animate={
            open
              ? { y: 0, opacity: 1 }
              : { y: "100%", opacity: 0 }
          }
          transition={prefersReducedMotion ? { duration: 0 } : panelTransition}
        >
          {panelHeader}
          <div className={centerEmptyInput ? "flex-1" : "hidden"} />
          {centerEmptyInput && emptyGreeting}
          {panelChat}
          {panelInput}
          <div className={centerEmptyInput ? "flex-1" : "hidden"} />
        </motion.aside>
      )}

      {/* File Preview Modal */}
      {previewFile && !previewFile.mimeType?.startsWith("image/") && (
        <FilePreviewModal
          file={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      )}

      {/* DocsImageViewer for standalone image previews (e.g. from the input chip) */}
      {previewFile && previewFile.mimeType?.startsWith("image/") && (
        <DocsImageViewer
          images={[{
            id: previewFile.name,
            src: typeof previewFile.src === 'string' ? previewFile.src : URL.createObjectURL(previewFile.src as Blob),
            alt: previewFile.name
          }]}
          defaultOpenIndex={0}
          renderThumbnails={() => null}
          onClose={() => setPreviewFile(null)}
        />
      )}
      <ExpandedInputModal
        isOpen={editingMode !== null}
        onClose={() => setEditingMode(null)}
        title={typeof editingMode === 'number' ? `Pasted text ${pastedTexts.length > 1 ? editingMode + 1 : ''}.txt` : 'Edit input'}
        value={typeof editingMode === 'number' ? (pastedTexts[editingMode] || "") : input}
        onChange={(val) => {
          if (typeof editingMode === 'number') {
            setPastedTexts(prev => prev.map((pt, i) => i === editingMode ? val : pt));
          } else {
            setInput(val);
          }
        }}
        onSave={() => setEditingMode(null)}
      />
      <ExpandedInputModal
        isOpen={viewingPastedText !== null}
        onClose={() => setViewingPastedText(null)}
        onSave={() => { }}
        value={viewingPastedText?.content || ""}
        title={viewingPastedText?.title || "Pasted text"}
        readOnly={true}
      />
      <DangerConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title="Delete chat"
        description="This will permanently delete this chat and all its messages. This action cannot be undone."
        warningMessage="This chat will be permanently deleted."
        actionLabel="Delete chat"
        isLoading={isDeletingChat}
        onConfirm={handleDeleteChat}
      />
      <AiHubModal
        isOpen={isAiHubOpen}
        onClose={() => setIsAiHubOpen(false)}
        initialTab={aiHubInitialTab}
        // An app just connected: the AI carries on the task in the open chat. With no task open (a new chat) nothing is
        // sent: the message alone used to start an empty chat named after the app ("Gmail Connected")
        onSendPrompt={(text) => { if (!aiHubQuiet.current && sessionId && messages.some((m) => m.role === "user" && !m.hidden)) askQuestion(text, { hidden: true }); }}
      />
    </>
  );
}





