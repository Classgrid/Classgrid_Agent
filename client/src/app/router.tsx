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
// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
/*
 * =========================================================================================
 * 🚨 CRITICAL AI & SYSTEM RULE 🚨
 * NO FRONTEND GITHUB ACTIONS: NEVER create yaml files that build/deploy the frontend to EC2.
 * The frontend is hosted 100% on Vercel. EC2 is only for the backend.
 * =========================================================================================
 */

/*
 * =========================================================================================
 * STRICT SECURITY POLICY:
 * NO ONE CAN EVER CHANGE THE ORGANIZATION TYPE FROM THE FRONTEND OR BACKEND.
 * NEVER ADD A DROPDOWN OR OPTION TO CHANGE IT ANYWHERE IN THE CODEBASE.
 * NO MEANS NO. THIS IS A FIXED PLATFORM RULE.
 * =========================================================================================
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 CRITICAL AI AND SYSTEM RULES 🚨
 * 1. NEVER DELETE ANY ENVIRONMENT VARIABLES.
 * 2. LOCALHOST TESTING IS STRICTLY BANNED. NO AI WILL EVER TRY TO WORK LOCALLY.
 * 3. THIS REPO IS PRODUCTION-FIRST. DO NOT TOUCH OR REMOVE KEYS.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 NAMING CONVENTION RULE 🚨
 * 1. "CLASSGRID PLATFORM" is strictly the REPO NAME.
 * 2. chat.classgrid.in (Classgrid AI) is the actual PRODUCT. The ERP is shut down.
 * 3. NEVER use "Classgrid Platform" anywhere in the frontend UI or user-facing text.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 HOSTING & ARCHITECTURE RULE 🚨
 * 1. BACKEND IS HOSTED ON AWS EC2 AT API.CLASSGRID.IN
 * 2. FRONTEND IS HOSTED ON VERCEL
 * ─────────────────────────────────────────────────────────
 */

/**
 * ==============================================================================
 * 🛑 AI AGENT WARNING: DO NOT MODIFY THE 5 LOGIN PAGES ROUTING 🛑
 * ==============================================================================
 * This application intentionally uses 5 distinct login pages:
 * 1. SuperAdminLoginPage.tsx (Super Admin)
 * 2. ClassgridSubdomainUserLoginPage.tsx (Subdomain Users)
 * 3. ClassgridSubdomainAdminLoginPage.tsx (Subdomain Admins)
 * 4. CustomDomainUserLoginPage.tsx (Custom Domain Users)
 * 5. CustomDomainAdminLoginPage.tsx (Custom Domain Admins)
 * 
 * DO NOT attempt to "simplify" or consolidate these login routes.
 * DO NOT overwrite the dynamic subdomain routing logic.
 * ==============================================================================
 */
import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { IN_APP_MOVES, setAppNavigate, linkMove, followLink } from "@/lib/appNavigate";

function NavigateWithQuery({ to, replace }: { to: string, replace?: boolean }) {
  const { search } = useLocation();
  return <Navigate to={{ pathname: to, search }} replace={replace} />;
}

// There is no Agent mode: it is merged into Studio, in the desktop app (owner, 2026-11-06) and on the website (owner,
// 2026-12-03). Every Agent address (an old link, a bookmark, a saved place, a back button, a reload) opens Studio
// instead, keeping the chat it names (a shared chat, Schedule, Library or Calls) and its query (?buy=, ?q=, ?welcome=);
// super admins stay under /superadmin.
// Only the desktop app also sends every unknown page to Studio, never a 404; the website keeps its "not found" page
const DESKTOP = import.meta.env.VITE_DESKTOP === "1";
function ToStudio() {
  const { pathname, search } = useLocation();
  const base = pathname.startsWith("/superadmin") ? "/superadmin/studio" : "/c/studio";
  const named = pathname.match(/^\/(?:superadmin\/agent|agent|c\/agent|c)\/([^/]+)(\/.*)?$/);
  const chat = named?.[1] || "";
  const rest = chat && !["agent", "studio", "project"].includes(chat) ? `/${chat}${named?.[2] || ""}` : "";
  return <Navigate to={{ pathname: base + rest, search }} replace />;
}
const agentPage = <ToStudio />;
// Project is part of Studio (owner, 2026-11-16): its page is /c/studio/project (super admins /superadmin/studio/project),
// with Studio's sidebar, search and icon. An old /c/project link (a bookmark, an email, the phone app, the desktop app's
// saved place) opens it there, keeping its chat and its query (?github_app=, ?openFolder=)
function ToStudioProject() {
  const { pathname, search } = useLocation();
  const base = pathname.startsWith("/superadmin") ? "/superadmin/studio/project" : "/c/studio/project";
  const chat = pathname.match(/\/project\/([^/]+)/)?.[1];
  return <Navigate to={{ pathname: chat ? `${base}/${chat}` : base, search }} replace />;
}

// The link sent on WhatsApp after a call (chat.classgrid.in/calls/<id>) opens the call's read-only record under
// Calls, in Studio (owner, 2026-11-09; on the website too since Agent mode was merged into Studio, 2026-12-03)
function ToCalls() {
  const { pathname, search } = useLocation();
  const rest = pathname.replace(/^\/calls/, "");
  return <Navigate to={{ pathname: `/c/studio/calls${rest}`, search }} replace />;
}

import { ProjectModePage } from "@/features/superadmin/pages/ProjectModePage";
import { EditorPanelPage } from "@/features/superadmin/pages/EditorPanelPage";
import { EditorSettingsPage } from "@/features/superadmin/pages/EditorSettingsPage";
import { EditorReviewPage } from "@/features/superadmin/pages/EditorReviewPage";
import { StudioModePage } from "@/features/superadmin/pages/StudioModePage";
import { LeadsPage } from "@/features/superadmin/pages/LeadsPage";
import { LeadDetailsPage } from "@/features/superadmin/pages/LeadDetailsPage";
import { SupportTicketsPage } from "@/features/superadmin/pages/SupportTicketsPage";
import { ReviewsPage } from "@/features/superadmin/pages/ReviewsPage";
import { ChangelogPage } from "@/features/superadmin/pages/ChangelogPage";
import { ActivityLogPage } from "@/features/superadmin/pages/ActivityLogPage";
import { ConfigPage } from "@/features/superadmin/pages/ConfigPage";
import { UsersPage } from "@/features/superadmin/pages/UsersPage";
import { GlobalUsersPage } from "@/features/superadmin/pages/GlobalUsersPage";
import { UserDetailPage } from "@/features/superadmin/pages/UserDetailPage";
import { GdprPage } from "@/features/superadmin/pages/GdprPage";
import { BackupPage } from "@/features/superadmin/pages/BackupPage";
import { CustomDomainsPage } from "@/features/superadmin/pages/CustomDomainsPage";
import { AuditLogsPage } from "@/features/superadmin/pages/AuditLogsPage";
import { SuperadminChatAnalyticsPage } from "@/features/superadmin/pages/SuperadminChatAnalyticsPage";
import { TeamPage } from "@/features/superadmin/pages/TeamPage";
import { BillingPage } from "@/features/superadmin/pages/BillingPage"; // Original, may be repurposed
import PlansAndBillingPage from "@/features/superadmin/billing/pages/PlansAndBillingPage";
import RevenuePage from "@/features/superadmin/billing/pages/RevenuePage";
import { FeedbackPage } from "@/features/superadmin/pages/FeedbackPage";
import { SubscribersPage } from "@/features/superadmin/pages/SubscribersPage";
import { SubscriberDetailsPage } from "@/features/superadmin/pages/SubscriberDetailsPage";
import { ChatPage } from "@/features/chat/pages/ChatPage";
import { LogoutPage } from "@/features/auth/pages/LogoutPage";
import { SystemHealthPage } from "@/features/superadmin/pages/SystemHealthPage";
import { FeatureFlagsPage } from "@/features/superadmin/pages/FeatureFlagsPage";
import { LaunchPage } from "@/features/superadmin/pages/LaunchPage";
import TransactionsPage from "@/features/superadmin/billing/pages/TransactionsPage";
import TransactionDetailsPage from "@/features/superadmin/billing/pages/TransactionDetailsPage";
import FailedPaymentsPage from "@/features/superadmin/billing/pages/FailedPaymentsPage";
import FraudLogsPage from "@/features/superadmin/billing/pages/FraudLogsPage";
import FailedPaymentDetailsPage from "@/features/superadmin/billing/pages/FailedPaymentDetailsPage";
import { BillingShell } from "@/features/superadmin/billing/components/shared/BillingShell";
import { RollbackPage } from "@/features/superadmin/pages/RollbackPage";
import { ContentModerationPage } from "@/features/superadmin/pages/ContentModerationPage";
import { NotificationEnginePage } from "@/features/superadmin/pages/NotificationEnginePage";
import { OrganizationsPage } from "@/features/superadmin/pages/OrganizationsPage";

import { OrgDetailsPage } from "@/features/superadmin/pages/OrgDetailsPage";
import { OrgHierarchyPage } from "@/features/superadmin/pages/OrgHierarchyPage";
import { OrgFacultyPage } from "@/features/superadmin/pages/OrgFacultyPage";
import { OrgStudentsPage } from "@/features/superadmin/pages/OrgStudentsPage";
import { OrgFeesPage } from "@/features/superadmin/pages/OrgFeesPage";
import { OrgAdmissionsPage } from "@/features/superadmin/pages/OrgAdmissionsPage";
import { PlatformAnnouncementsPage } from "@/features/superadmin/pages/PlatformAnnouncementsPage";
import { SharedChatPage } from "@/features/shared/pages/SharedChatPage";
import { GridJoinPage } from "@/components/ai/components/share-grid/GridJoinPage";
import { SharePagePage } from "@/features/share-pages/SharePagePage";
import { VideoOverlayHost } from "@/features/share-pages/videoOverlay";
import { SharedProfilePage } from "@/features/shared/pages/SharedProfilePage";
import { AgentProfilePage } from "@/features/public-chat/pages/AgentProfilePage";


import SandboxProfilePage from "@/features/shared/pages/SandboxProfilePage";
import DateTimePickerSandbox from "@/features/sandbox/pages/DateTimePickerSandbox";
import { SandboxPage } from "@/features/superadmin/pages/SandboxPage";
import { AgentUISandboxPage } from "@/features/superadmin/pages/AgentUISandboxPage";
import { AgentUITestingPage } from "@/features/superadmin/pages/AgentUITestingPage";
import { SimulatedAgentDemoPage } from "@/features/superadmin/pages/SimulatedAgentDemoPage";
import { PublicChatLoginPage } from "@/features/public-chat/pages/PublicChatLoginPage";
import { StorageLayout } from "@/components/layout/StorageLayout";
import { StorageFilesPage } from "@/features/superadmin/pages/StorageFilesPage";
import { StorageAnalyticsPage } from "@/features/superadmin/pages/StorageAnalyticsPage";
import { StorageS3ConfigPage } from "@/features/superadmin/pages/StorageS3ConfigPage";
import { NotesPage } from "@/features/superadmin/pages/NotesPage";
import { SharedSettingsPage } from "@/features/shared/pages/SharedSettingsPage";
import { JoinRequestPage } from "@/features/chat/pages/JoinRequestPage";
import { GroupAuditLogsPage } from "@/features/chat/pages/GroupAuditLogsPage";
import { ChatAnalyticsPage } from "@/features/chat/pages/ChatAnalyticsPage";
import { CheckoutPage } from "@/features/billing-portal/pages/CheckoutPage";
import { StudentBillingPortalPage } from "@/features/billing-portal/pages/StudentBillingPortalPage";
import { GenericPage } from "@/features/system/pages/GenericPage";
import { GlobeDemoPage } from "@/features/system/pages/GlobeDemoPage";
import { NotFoundPage } from "@/features/system/pages/NotFoundPage";

import { SuperAdminLoginPage } from "@/features/auth/pages/SuperAdminLoginPage";
import { TestFullScreenLoginPage } from "@/features/auth/pages/TestFullScreenLoginPage";


import { ResetPasswordPage } from "@/features/auth/pages/ResetPasswordPage";
import { RequiredPasswordResetPage } from "@/features/auth/pages/RequiredPasswordResetPage";
import { OAuthConsentPage } from "@/features/oauth/pages/OAuthConsentPage";
import EditorSignedInPage, { EditorSignInWatcher } from "@/features/auth/pages/EditorSignedInPage";
import { RequireAuth } from "@/features/auth/components/RequireAuth";
import { getRedirectPath } from "@/features/auth/auth-helpers";
import { useCurrentUser } from "@/features/auth/queries/useCurrentUser";

import { SuperAdminLayout } from "@/components/layout/SuperAdminLayout";
import { DynamicRoleLayout } from "@/components/layout/DynamicRoleLayout";
import { AgentReviewsPage } from "@/features/superadmin/pages/AgentReviewsPage";
import { AiUsageDashboardPage } from "@/features/superadmin/pages/AiUsageDashboardPage";
import { AiModelsPage } from "@/features/superadmin/pages/AiModelsPage";
import { StudentApplicationsPage } from "@/features/superadmin/pages/StudentApplicationsPage";
import { PlaygroundPage } from "@/features/superadmin/pages/PlaygroundPage";
import { LiveDocPage } from "@/features/live-docs/LiveDocPage";
import { DocsHomePage } from "@/features/live-docs/DocsHomePage";
import { isChatHost } from "@/lib/chatHost";
import { catchPendingSendLink } from "@/lib/pendingSend";



// The desktop app: a click on a link never loads the app again and never takes this window somewhere else
// (lib/appNavigate.ts has the whole table). The router's own move is handed to appNavigate, and every click on a link
// is decided here: a page of the app opens in place, a file on the app's address and a plain link to another website
// open outside this window. (Until 2026-12-02 only links to the app's own pages were caught; the owner: "fix all types
// of link".)
function useInAppMoves() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!IN_APP_MOVES) return;
    setAppNavigate((to, options) => navigate(to, { replace: !!options?.replace }));
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      let url: URL;
      try { url = new URL(anchor.href, window.location.href); } catch { return; }
      const move = linkMove({
        href: anchor.getAttribute("href") || "",
        url,
        origin: window.location.origin,
        target: anchor.getAttribute("target"),
        download: anchor.hasAttribute("download"),
        editable: anchor.isContentEditable,
      });
      // (stopped first: whatever followLink does, the browser must not load the link in this window)
      if (!move) return;
      e.preventDefault();
      followLink(move);
    };
    document.addEventListener("click", onClick);
    return () => {
      setAppNavigate(null);
      document.removeEventListener("click", onClick);
    };
  }, [navigate]);
}

export function AppRouter() {
  useInAppMoves();
  // ── SUBDOMAIN DETECTION ──
  const hostname = window.location.hostname;
  const isCustomDomain =
    hostname !== "localhost" &&
    hostname !== "classgrid.in" &&
    !hostname.endsWith(".classgrid.in");
  const subdomain = hostname.split(".")[0];
  // "Ask Classgrid" links (chat.classgrid.in/?q=...) fill the message box: kept for the chat page, also across a login
  // (with &send=1 the message is sent by itself instead, in Studio: lib/pendingSend.ts, below)
  try {
    const query = new URLSearchParams(window.location.search);
    const q = query.get("q");
    if (q && query.get("send") !== "1") sessionStorage.setItem("classgrid:pendingPrompt", q);
  } catch { /* storage blocked: the link just opens the chat */ }
  // Only chat.classgrid.in (Classgrid AI) and the staff/billing addresses are live: every other *.classgrid.in
  // address (old school subdomains, typos) goes to chat.classgrid.in, same page
  const LIVE_SUBDOMAINS = ["chat", "superadmin", "billing", "studentbilling", "onboard", "onboarding"];
  if (hostname.endsWith(".classgrid.in") && !LIVE_SUBDOMAINS.includes(subdomain)) {
    window.location.replace(`https://chat.classgrid.in${window.location.pathname}${window.location.search}${window.location.hash}`);
    return null;
  }
  // A message from the website to send in Studio (?q=<text>&send=1): kept for Studio's chat, also across a login, and
  // taken out of the address so a refresh doesn't send it again (here, after the move to chat.classgrid.in above:
  // this tab's storage belongs to one address)
  catchPendingSendLink();
  const isSuperAdmin = subdomain === "superadmin";
  const isOnboarding = subdomain === "onboard" || subdomain === "onboarding" || window.location.pathname.startsWith("/onboard");
  const isBilling = subdomain === "billing" || subdomain === "studentbilling" || window.location.pathname.startsWith("/checkout");

  if (isOnboarding) {
    return (
      <Routes>
        <Route path="/*" element={<NotFoundPage />} />
      </Routes>
    );
  }

  if (isBilling) {
    return (
      <Routes>
        <Route path="/" element={<NavigateWithQuery to="/checkout" replace />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="*" element={<NavigateWithQuery to="/checkout" replace />} />
      </Routes>
    );
  }

  return (
    <>
    {/* Sign-in started from an editor (Classgrid Code, VS Code, Cursor): hands the login back after any sign-in */}
    <EditorSignInWatcher />
    {/* A video opened from its card in the chat plays over the chat, which stays as it is under it */}
    <VideoOverlayHost />
    <Routes>
      <Route path="/test-full-login" element={<TestFullScreenLoginPage />} />
      <Route path="/sandbox-profile" element={<SandboxProfilePage />} />
      <Route path="/sandbox/datetime" element={<DateTimePickerSandbox />} />
      <Route path="/agent-sandbox" element={<AgentUISandboxPage />} />
      <Route path="/agent-sandbox-testing" element={<AgentUITestingPage />} />
      <Route path="/agent-simulation-demo" element={<SimulatedAgentDemoPage />} />
      <Route path="/public-chat-login" element={<PublicChatLoginPage />} />
      {/* Classgrid Code's right side: only the Agent panel (classgrid-editor/extension); its login comes from the
          Classgrid app, so it isn't behind the login page */}
      <Route path="/editor/project" element={<EditorPanelPage />} />
      <Route path="/editor/project/:sessionId" element={<EditorPanelPage />} />
      {/* Classgrid Code's Settings tab (the gear in its title bar): Profile, Appearance and Docs */}
      {import.meta.env.VITE_EDITOR === "1" && <Route path="/editor/settings" element={<EditorSettingsPage />} />}
      {import.meta.env.VITE_EDITOR === "1" && <Route path="/editor/review/:sessionId" element={<EditorReviewPage />} />}
      {/* Local dev only: look at the OAuth consent screen with sample data */}
      {import.meta.env.DEV && <Route path="/oauth/preview" element={<OAuthConsentPage preview />} />}

      <Route path="/logout" element={<LogoutPage />} />
      {/* The browser half of signing in to the Classgrid extension (features/auth/editorHandoff.ts) */}
      <Route path="/editor-signed-in" element={<EditorSignedInPage />} />
      {/* ── DYNAMIC AUTH ROUTES (Based on Subdomain) ── */}
      <Route
        path="/login"
        element={
          isSuperAdmin ? <SuperAdminLoginPage /> : <PublicChatLoginPage />
        }
      />
      {/* The waitlist's let-in link ("Make my account" in the email): sign-up goes on from the password, no new code */}
      <Route path="/join/:invite" element={<PublicChatLoginPage />} />
      {/* ── Department-specific login portals ── */}
      <Route path="/superadmin" element={<SuperAdminLoginPage />} />
      <Route path="/superadmin/login" element={<SuperAdminLoginPage />} />



      {/* TODO: Build ForgotPasswordPage */}
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/activate" element={<ResetPasswordPage />} />
      <Route path="/demo/globe" element={<GlobeDemoPage />} />

      {/* ── CANDIDATE PORTAL ROUTES ── */}

      {/* ── DASHBOARD ROUTES ── */}
      <Route element={<RequireAuth />}>
        <Route path="/required-password-reset" element={<RequiredPasswordResetPage />} />
        <Route path="/oauth/authorize" element={<OAuthConsentPage />} />
        <Route path="/docs" element={<DocsHomePage />} />
        <Route path="/docs/:id" element={<LiveDocPage />} />


        {/* NEW SUPER ADMIN SHELL */}
        <Route element={<SuperAdminLayout />}>
          <Route path="/superadmin/dashboard" element={<NavigateWithQuery to="/superadmin/studio" replace />} />
          <Route path="/superadmin/agent" element={agentPage} />
          <Route path="/superadmin/project" element={<ToStudioProject />} />
          <Route path="/superadmin/project/:sessionId" element={<ToStudioProject />} />
          <Route path="/superadmin/studio/project" element={<ProjectModePage />} />
          <Route path="/superadmin/studio/project/:sessionId" element={<ProjectModePage />} />
          <Route path="/superadmin/studio" element={<StudioModePage />} />
          <Route path="/superadmin/studio/:sessionId" element={<StudioModePage />} />
          {/* (Schedule's, Library's and Calls' pages live in Studio, /superadmin/studio/schedule/<id>) */}
          <Route path="/superadmin/studio/:sessionId/*" element={<StudioModePage />} />
          <Route path="/superadmin/agent/:sessionId" element={agentPage} />
          <Route path="/superadmin/agent/:sessionId/*" element={agentPage} />
          <Route path="/superadmin/agent-reviews" element={<AgentReviewsPage />} />
          <Route path="/superadmin/ai-usage" element={<AiUsageDashboardPage />} />
          <Route path="/superadmin/ai-usage/models" element={<AiModelsPage />} />
          <Route path="/superadmin/students" element={<StudentApplicationsPage />} />
          <Route path="/superadmin/playground" element={<PlaygroundPage />} />
          <Route path="/superadmin/analytics" element={<SuperadminChatAnalyticsPage />} />
          <Route path="/superadmin/audit-logs" element={<AuditLogsPage />} />

          {/* The ERP's organization pages are gone (owner, 2026-11-17: "what is this, delete it"): their addresses open
              Global Users, where the people are */}
          <Route path="/superadmin/orgs" element={<Navigate to="/superadmin/global-users" replace />} />
          <Route path="/superadmin/domains" element={<CustomDomainsPage />} />
          <Route path="/superadmin/detail/*" element={<Navigate to="/superadmin/global-users" replace />} />
          <Route path="/superadmin/leads" element={<LeadsPage />} />
          <Route path="/superadmin/leads/:id" element={<LeadDetailsPage />} />
          {/* NEW BILLING ROUTES */}
          <Route path="/super-admin/billing" element={<BillingShell />}>
            <Route index element={<NavigateWithQuery to="/super-admin/billing/plans" replace />} />
            <Route path="plans" element={<PlansAndBillingPage />} />
            <Route path="revenue" element={<RevenuePage />} />
            <Route path="transactions" element={<TransactionsPage />} />
            <Route path="transactions/:id" element={<TransactionDetailsPage />} />
            <Route path="failed-payments" element={<FailedPaymentsPage />} />
            <Route path="failed-payments/:id" element={<FailedPaymentDetailsPage />} />
            <Route path="fraud-logs" element={<FraudLogsPage />} />
          </Route>
          <Route path="/superadmin/billing" element={<NavigateWithQuery to="/super-admin/billing/plans" replace />} />
          <Route path="/superadmin/billing/plans" element={<NavigateWithQuery to="/super-admin/billing/plans" replace />} />
          <Route path="/superadmin/billing/revenue" element={<NavigateWithQuery to="/super-admin/billing/revenue" replace />} />
          <Route path="/superadmin/billing/transactions" element={<NavigateWithQuery to="/super-admin/billing/transactions" replace />} />
          <Route path="/superadmin/billing/failed-payments" element={<NavigateWithQuery to="/super-admin/billing/failed-payments" replace />} />

          {/* LEGACY REDIRECTS (if users visit the old URLs) */}
          <Route path="/superadmin/revenue" element={<NavigateWithQuery to="/super-admin/billing/revenue" replace />} />
          <Route path="/superadmin/transactions" element={<NavigateWithQuery to="/super-admin/billing/transactions" replace />} />
          <Route path="/superadmin/failed-payments" element={<NavigateWithQuery to="/super-admin/billing/failed-payments" replace />} />
          <Route path="/superadmin/users" element={<UsersPage />} />
          <Route path="/superadmin/global-users" element={<GlobalUsersPage />} />
          <Route path="/superadmin/global-users/:userId" element={<UserDetailPage />} />
          <Route path="/superadmin/activity-log" element={<ActivityLogPage />} />
          <Route path="/superadmin/announcements" element={<PlatformAnnouncementsPage />} />
          <Route path="/superadmin/config" element={<ConfigPage />} />
          <Route path="/superadmin/support" element={<SupportTicketsPage />} />
          <Route path="/superadmin/support/:id" element={<SupportTicketsPage />} />
          {/* Support for email links so they auto-open the chat and assign */}
          <Route path="/superadmin/support/view/:id" element={<SupportTicketsPage />} />
          <Route path="/superadmin/feedback" element={<FeedbackPage />} />
          <Route path="/superadmin/reviews" element={<ReviewsPage />} />
          <Route path="/superadmin/talk" element={<NavigateWithQuery to="/superadmin/support" replace />} />
          <Route path="/superadmin/classgrid-talk" element={<NavigateWithQuery to="/superadmin/support" replace />} />
          <Route path="/superadmin/system-health" element={<SystemHealthPage />} />
          <Route path="/superadmin/feature-flags" element={<FeatureFlagsPage />} />
          <Route path="/superadmin/launch" element={<LaunchPage />} />
          <Route path="/superadmin/content-moderation" element={<ContentModerationPage />} />
          <Route path="/superadmin/notification-engine" element={<NotificationEnginePage />} />
          <Route path="/superadmin/sandbox" element={<SandboxPage />} />
          <Route path="/superadmin/team" element={<TeamPage />} />
          <Route path="/superadmin/gdpr" element={<GdprPage />} />
          <Route path="/superadmin/backup" element={<BackupPage />} />
          <Route path="/superadmin/profile" element={<SharedProfilePage />} />
          <Route path="/superadmin/settings" element={<SharedSettingsPage />} />
          <Route path="/superadmin/chat" element={<ChatPage />} />
          <Route path="/superadmin/subscribers" element={<SubscribersPage />} />
          <Route path="/superadmin/subscribers/:email" element={<SubscriberDetailsPage />} />


          <Route path="/superadmin/organizations" element={<NavigateWithQuery to="/superadmin/orgs" replace />} />
          <Route path="/superadmin/*" element={<NavigateWithQuery to="/superadmin/studio" replace />} />
        </Route>

        {/* VERCEL STYLE SUPER ADMIN STORAGE SHELL */}
        <Route path="/superadmin/storage" element={<StorageLayout />}>
          <Route index element={<NavigateWithQuery to="files" replace />} />
          <Route path="files" element={<StorageFilesPage />} />
          <Route path="analytics" element={<StorageAnalyticsPage />} />
          <Route path="s3" element={<StorageS3ConfigPage />} />
          <Route path="notes" element={<NotesPage />} />
        </Route>


        <Route path="/" element={<DefaultDashboardRedirect />} />

        {/* ── DYNAMIC ROLE LAYOUT (Wraps all 10 Dept Dashboards & Common Pages) ── */}
        <Route element={<DynamicRoleLayout />}>
          {/* PUBLIC CHAT DASHBOARD (every /agent and /c address opens Studio: agentPage above) */}
          <Route path="/agent" element={agentPage} />
          <Route path="/agent/:sessionId" element={agentPage} />
          <Route path="/agent/:sessionId/*" element={agentPage} />
          <Route path="/c/agent" element={agentPage} />
          <Route path="/c/project" element={<ToStudioProject />} />
          <Route path="/c/project/:sessionId" element={<ToStudioProject />} />
          <Route path="/c/studio/project" element={<ProjectModePage />} />
          <Route path="/c/studio/project/:sessionId" element={<ProjectModePage />} />
          <Route path="/c/studio" element={<StudioModePage />} />
          <Route path="/c/studio/:sessionId" element={<StudioModePage />} />
          <Route path="/c/studio/:sessionId/*" element={<StudioModePage />} />
          <Route path="/c/agent/:sessionId" element={agentPage} />
          <Route path="/c/agent/:sessionId/*" element={agentPage} />
          <Route path="/c" element={agentPage} />
          <Route path="/c/:sessionId" element={agentPage} />
          <Route path="/c/:sessionId/*" element={agentPage} />
          <Route path="/agent/chat" element={<ChatPage />} />
          <Route path="/requests" element={<JoinRequestPage />} />
          <Route path="/requests/:groupId" element={<JoinRequestPage />} />
          <Route path="/agent/profile" element={<SharedProfilePage />} />
          <Route path="/agent/settings" element={<SharedSettingsPage />} />
          {/* Website CMS */}

          {/* 3. Admissions Department Dashboard */}

          {/* 4. Fees Department Dashboard */}

          {/* 5. Examination Department Dashboard */}

          {/* 6. Library Department Dashboard */}

          {/* 7. Attendance Department Dashboard */}

          {/* 8. HR & Payroll Department Dashboard */}

          {/* 9. Hostel & Transport Dashboard */}

          {/* 10. Faculty Dashboard */}

          {/* 11. Student Dashboard */}

          {/* ── Common pages ── */}
          <Route path="/tools" element={<GenericPage title="Schedule" />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/notifications" element={<GenericPage title="Notifications" />} />
          <Route path="/forum" element={<GenericPage title="Forum" />} />
          <Route path="/classgrid-ai" element={<GenericPage title="Classgrid AI" />} />
          <Route path="/drive" element={<GenericPage title="Google Drive" />} />
          <Route path="/virtual-id" element={<GenericPage title="Virtual ID" />} />
          <Route path="/join-requests/:groupId" element={<JoinRequestPage />} />
          <Route path="/join-requests" element={<JoinRequestPage />} />
          <Route path="/whats-new" element={<GenericPage title="What's New" />} />
          <Route path="/organization" element={<GenericPage title="Organization" />} />
          <Route path="/platform-feedback" element={<GenericPage title="Platform Feedback" />} />
          <Route path="/marketplace" element={<GenericPage title="Marketplace" />} />
          <Route path="/my-requests" element={<JoinRequestPage />} />
            {/* chat.classgrid.in: group audit logs & analytics */}
            <Route path="/analytics" element={isChatHost() ? <ChatAnalyticsPage /> : <Navigate to="/dashboard" />} />
            <Route path="/audit" element={isChatHost() ? <GroupAuditLogsPage /> : <NotFoundPage />} />
          <Route path="profile" element={<SharedProfilePage />} />
          <Route path="settings" element={<SharedSettingsPage />} />

          {/* ── Wildcard sub-routes ── */}
          <Route path="/dept/admissions/*" element={<GenericPage title="Admissions Module" />} />
          <Route path="/dept/fees/*" element={<GenericPage title="Fees Module" />} />
          <Route path="/dept/exams/*" element={<GenericPage title="Examination Module" />} />
          <Route path="/dept/library/*" element={<GenericPage title="Library Module" />} />
          <Route path="/dept/attendance/*" element={<GenericPage title="Attendance Module" />} />
          <Route path="/dept/hr/*" element={<GenericPage title="HR & Payroll Module" />} />
          <Route path="/dept/hostel/*" element={<GenericPage title="Hostel & Transport Module" />} />
          <Route path="/dept/transport/*" element={<GenericPage title="Transport Module" />} />
          <Route path="/student/*" element={<GenericPage title="Student Module" />} />
        </Route>
      </Route>
      {/* Old /work links go to Studio */}
      <Route path="/work/*" element={<Navigate to="/c/studio" replace />} />
      {/* The link sent on WhatsApp after a call: the call's record under Calls */}
      <Route path="/calls" element={<ToCalls />} />
      <Route path="/calls/*" element={<ToCalls />} />
      {/* (an unknown address: Studio in the desktop app, which has no 404; "not found" on the website) */}
      <Route path="*" element={DESKTOP ? <ToStudio /> : <NotFoundPage />} />

      {/* Public shared chat viewer (no auth required) */}
      <Route path="/shared/:shareId" element={<SharedChatPage />} />
      {/* Share Grid invite (checks login itself, so a signed-out visitor sees the invite first) */}
      <Route path="/grid/join/:token" element={<GridJoinPage />} />
      {/* Share pages the AI published (checks login itself) */}
      <Route path="/p/:id" element={<SharePagePage />} />
    </Routes>
    </>
  );
}

function DefaultDashboardRedirect() {
  const { data: user } = useCurrentUser();

  // (Removed ERP Domain Guard to allow Admins to use the ERP domain)

  return <NavigateWithQuery to={getRedirectPath(user?.role)} replace />;
}

