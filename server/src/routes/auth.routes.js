/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO BLOCKS RULE (owner's order, 2026-10-23) 🚫
 * Claude and every AI model are FORBIDDEN to add any kind of block, restriction, allowlist or
 * "only for X" rule (owner-only, super-admin-only, email checks, test-number-only, role checks)
 * unless the owner explicitly asks for that exact limit.
 * Every feature is for ALL users. Project Mode is for all users, never super-admin only.
 * ─────────────────────────────────────────────────────────
 */
/*
 * ─────────────────────────────────────────────────────────
 * 🚫 NO DISK BLAME RULE (owner's order, 2026-10-27) 🚫
 * Claude and every AI model are FORBIDDEN to say an error comes from a full disk or low disk space.
 * The owner's disks are not full. Never guess the cause of an error: read the real logs and code first,
 * and only name a cause that was actually seen.
 * ─────────────────────────────────────────────────────────
 */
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

import express from "express";
import passport from "passport";
import rateLimit from "express-rate-limit";
import * as authController from "../controllers/auth.controller.js";
import { isAuthenticated } from "../middleware/auth.middleware.js";
import {
    loginLimiter,
    emailCheckLimiter,
    resetPasswordLimiter,
    otpSendLimiter
} from "../middleware/rateLimiter.js";
import {
    createOAuthState,
    oauthStateCookieOptions,
    OAUTH_STATE_COOKIE,
    verifyOAuthState,
} from "../services/oauth-state.service.js";
import { saveLoginCode, takeLoginCode } from "../services/desktop-login-code.service.js";
import { CODE_TTL_MINUTES } from "../utils/code-lifetime.js";

const router = express.Router();

const rescueCallback = (req, provider) => req.viaRescue
    ? { callbackURL: `https://${req.get("host")}/api/rescue/api/auth/${provider}/callback` }
    : {};

const githubStrategy = (req) => req.viaRescue && passport._strategy("github-chat-rescue") ? "github-chat-rescue" : "github-chat";

const getFrontendUrl = () => {
    return process.env.FRONTEND_URL?.trim() || (process.env.NODE_ENV === "production" ? "https://classgrid.in" : "https://classgrid.in");
};

// Public System Config
router.get("/system-config", authController.getSystemConfig);

// Email-first login flow (secure check)
router.post("/check-email", emailCheckLimiter, authController.checkEmailForLogin);

// Manual Auth
router.post("/signup-init", authController.initiateSignup);
router.get("/verify-token/:token", authController.verifySignupToken);
router.post("/signup-complete", authController.completeSignup);
router.post("/check-admin-status", authController.checkAdminStatus);
router.post("/validate-activation-token", authController.validateActivationToken);
router.post("/activate-admin", authController.activateAdmin);
router.post("/finalize-onboarding", authController.finalizeOnboarding);
router.post("/resend-activation", authController.resendActivation);
router.post("/manual-activation-link", authController.resolveManualActivationLink);

router.post("/login", loginLimiter, authController.login);

// Native Google sign-in from the Classgrid Android app (ID token from the phone's account picker).
router.post("/chat/google-native", loginLimiter, authController.googleNativeLogin);
router.post("/request-login-otp", loginLimiter, authController.requestLoginOtp);
router.post("/resend-device-otp", otpSendLimiter, authController.resendDeviceOtp);
router.post("/verify-device", authController.verifyDeviceOtp);

// The old organisation sign-up codes (POST /onboarding-send-otp and /onboarding-verify-otp) are no longer mounted
// (2026-11-25). They belonged to the shut-down organisation sign-up, and the send route gave every phone the fixed
// code 123456 in the same code store the chat sign-up reads: anyone could put any WhatsApp number on a new chat
// account with it, and it wiped the number's real pending code. Nothing live calls them.
router.post("/check-username", authController.checkUsername);

router.post("/setup-org-admin", authController.setupOrgAdmin); // kept for backward compat
router.post("/logout", authController.logout);

// --- Chat Agent Real Auth Flow ---
router.post("/chat/send-email-otp", authController.chatSendEmailOtp);
router.post("/chat/verify-email-otp", authController.chatVerifyEmailOtp);
// The waitlist let-in link (the email "Make my account" button): counts as the email code
router.post("/chat/waitlist-invite", loginLimiter, authController.chatWaitlistInvite);
router.post("/chat/save-password", authController.chatSavePassword);
router.post("/chat/send-whatsapp-otp", authController.chatSendWhatsappOtp);
router.post("/chat/verify-whatsapp-otp-step", authController.chatVerifyWhatsappOtpStep);
router.post("/chat/finalize-onboarding", authController.chatFinalizeOnboarding);

// Chat Agent Google OAuth
router.get(
    "/chat/google",
    async (req, res, next) => {
        const loginTab = req.query.loginTab || req.query.role || 'student';
        const host = req.query.host || '';
        try {
            const { state, nonce } = await createOAuthState({ loginTab, host, intent: req.query.intent, next: req.query.next, desktop: req.query.desktop === "1", device: req.query.device, deviceModel: req.query.device_model });
            res.cookie(OAUTH_STATE_COOKIE, nonce, oauthStateCookieOptions());
            passport.authenticate("google-chat", {
                ...rescueCallback(req, "google"),
                scope: ["profile", "email"],
                state,
                prompt: 'select_account consent'
            })(req, res, next);
        } catch (error) {
            return res.status(400).json({ message: error.message || "Invalid login portal." });
        }
    }
);
router.get(
    "/chat/google/callback",
    async (req, res, next) => {
        const stateRaw = req.query.state || null;
        const defaultFrontendUrl = process.env.FRONTEND_URL?.trim() || (process.env.NODE_ENV === "production" ? "https://classgrid.in" : "https://classgrid.in");
        let oauthState;
        try {
            oauthState = await verifyOAuthState(stateRaw, req.cookies?.[OAUTH_STATE_COOKIE]);
        } catch (error) {
            res.clearCookie(OAUTH_STATE_COOKIE, oauthStateCookieOptions({ clear: true }));
            return res.redirect(`${defaultFrontendUrl}/login?error=invalid_oauth_state`);
        }
        res.clearCookie(OAUTH_STATE_COOKIE, oauthStateCookieOptions({ clear: true }));
        req.oauthState = oauthState;

        const { host, loginTab } = oauthState;
        const scheme = process.env.NODE_ENV === "production" ? "https://" : "http://";
        const TARGET_URL = host ? `${scheme}${host}` : defaultFrontendUrl;

        req.oauthProvider = "google"; // for the "Last used" login method
        passport.authenticate("google-chat", { session: false, ...rescueCallback(req, "google") }, (err, user) => {
            if (err) {
                if (err.code === "NO_ACCOUNT") {
                    return res.redirect(`${TARGET_URL}/login?error=no_account&email=${encodeURIComponent(err.email || "")}`);
                }
                // (the launch's sign-up limits: paused or full, the person is on the waitlist)
                if (err.code === "signup_waitlist") {
                    return res.redirect(`${TARGET_URL}/login?error=signup_waitlist&email=${encodeURIComponent(err.email || "")}`);
                }
                console.error("Google Chat OAuth Error Trace:", err.stack || err);
                return res.redirect(`${TARGET_URL}/login?error=google_blocked&message=${encodeURIComponent(err.message)}`);
            }
            if (!user) {
                return res.redirect(`${TARGET_URL}/login?error=AuthFailed`);
            }
            req.user = user;
            return authController.oauthCallback(req, res);
        })(req, res, next);
    }
);

// Chat Agent GitHub OAuth
router.get(
    "/chat/github",
    async (req, res, next) => {
        const loginTab = req.query.loginTab || req.query.role || 'student';
        const host = req.query.host || '';
        try {
            const { state, nonce } = await createOAuthState({ loginTab, host, intent: req.query.intent, next: req.query.next, desktop: req.query.desktop === "1", device: req.query.device, deviceModel: req.query.device_model });
            res.cookie(OAUTH_STATE_COOKIE, nonce, oauthStateCookieOptions());
            passport.authenticate(githubStrategy(req), {
                ...rescueCallback(req, "github"),
                scope: ["user:email"],
                state,
            })(req, res, next);
        } catch (error) {
            return res.status(400).json({ message: error.message || "Invalid login portal." });
        }
    }
);
router.get(
    "/github/callback",
    async (req, res, next) => {
        const stateRaw = req.query.state || null;
        
        // Detect if this is a GitHub Integration request (which has base64 JSON state)
        if (stateRaw) {
            try {
                const decoded = JSON.parse(Buffer.from(stateRaw, 'base64').toString('utf8'));
                if (decoded && decoded.userId) {
                    // It's an integration request! Pass to auth.github.routes.js
                    return next();
                }
            } catch (e) {
                // Not base64 JSON. Proceed as Login.
            }
        }
        
        const defaultFrontendUrl = process.env.FRONTEND_URL?.trim() || (process.env.NODE_ENV === "production" ? "https://classgrid.in" : "https://classgrid.in");
        let oauthState;
        try {
            oauthState = await verifyOAuthState(stateRaw, req.cookies?.[OAUTH_STATE_COOKIE]);
        } catch (error) {
            res.clearCookie(OAUTH_STATE_COOKIE, oauthStateCookieOptions({ clear: true }));
            return res.redirect(`${defaultFrontendUrl}/login?error=invalid_oauth_state`);
        }
        res.clearCookie(OAUTH_STATE_COOKIE, oauthStateCookieOptions({ clear: true }));
        req.oauthState = oauthState;

        const { host, loginTab } = oauthState;
        const scheme = process.env.NODE_ENV === "production" ? "https://" : "http://";
        const TARGET_URL = host ? `${scheme}${host}` : defaultFrontendUrl;

        req.oauthProvider = "github"; // for the "Last used" login method
        passport.authenticate(githubStrategy(req), { session: false, ...rescueCallback(req, "github") }, (err, user) => {
            if (err) {
                if (err.code === "NO_ACCOUNT") {
                    return res.redirect(`${TARGET_URL}/login?error=no_account&email=${encodeURIComponent(err.email || "")}`);
                }
                // (the launch's sign-up limits: paused or full, the person is on the waitlist)
                if (err.code === "signup_waitlist") {
                    return res.redirect(`${TARGET_URL}/login?error=signup_waitlist&email=${encodeURIComponent(err.email || "")}`);
                }
                console.error("GitHub Chat OAuth Error Trace:", err.stack || err);
                return res.redirect(`${TARGET_URL}/login?error=google_blocked&message=${encodeURIComponent(err.message)}`);
            }
            if (!user) {
                return res.redirect(`${TARGET_URL}/login?error=AuthFailed`);
            }
            req.user = user;
            return authController.oauthCallback(req, res);
        })(req, res, next);
    }
);


    // Fake endpoints removed

router.get("/me", isAuthenticated, authController.getCurrentUser);

// A sign-in refused by the plan's device limit (403 DEVICE_LIMIT) comes with a ticket (10 minutes, naming only the
// account: services/user-session.service.js). With it, in the X-Device-Ticket header, the login page lists the
// account's devices and logs out one, so the person can sign in again. Nothing else works with a ticket.
// GET    /api/auth/device-limit/devices      -> { devices, limit: { used, max }, note }   (as GET /api/user/devices)
// DELETE /api/auth/device-limit/devices/:id  -> { success, message }
const deviceTicketLimiter = rateLimit({ validate: { ip: false, xForwardedForHeader: false }, windowMs: 10 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { message: "Too many tries. Wait a few minutes." } });
const ticketAccount = async (req, res) => {
    const { readDeviceLimitTicket } = await import("../services/user-session.service.js");
    const uid = await readDeviceLimitTicket(req.headers["x-device-ticket"]);
    if (!uid) {
        res.status(401).json({ message: "This list has expired. Sign in again to see it." });
        return null;
    }
    const { default: User } = await import("../models/User.js");
    // (what the device list needs: the plan for the limit, and the password-changed time for ended sign-ins)
    const user = await User.findById(uid).select("plan role email passwordChangedAt").lean();
    if (!user) res.status(401).json({ message: "This list has expired. Sign in again to see it." });
    return user;
};
router.get("/device-limit/devices", deviceTicketLimiter, async (req, res) => {
    try {
        const user = await ticketAccount(req, res);
        if (!user) return;
        const { listDevices } = await import("../services/user-session.service.js");
        res.json(await listDevices(user, null));
    } catch (error) {
        console.error("DEVICE LIMIT LIST ERROR:", error.message);
        res.status(500).json({ message: "Couldn't load your devices." });
    }
});
router.delete("/device-limit/devices/:id", deviceTicketLimiter, async (req, res) => {
    try {
        const user = await ticketAccount(req, res);
        if (!user) return;
        const { default: mongoose } = await import("mongoose");
        const id = String(req.params.id || "");
        if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: "Device not found" });
        const { revokeDevice, afterSessionEnded } = await import("../services/user-session.service.js");
        const { found, row, rows } = await revokeDevice(user._id, id);
        if (!found) return res.status(404).json({ message: "Device not found" });
        for (const r of rows.length ? rows : [row]) await afterSessionEnded(user._id, r);
        res.json({ success: true, message: "Device logged out" });
    } catch (error) {
        console.error("DEVICE LIMIT LOGOUT ERROR:", error.message);
        res.status(500).json({ message: "Couldn't log out that device. Try again." });
    }
});

// Classgrid desktop app sign-in with Google / GitHub: the login runs in the user's browser and ends here with a
// one-time code; this page hands it to the app (classgrid://), and the app swaps it for its in-app page.
router.get("/desktop-done", (req, res) => {
    const code = String(req.query.code || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
    const link = `classgrid://login?code=${code}`;
    res.set("Content-Type", "text/html").send(`<!doctype html><meta charset="utf-8"><title>Classgrid</title>
<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0a;color:#ededed;font-family:system-ui,sans-serif">
<div style="text-align:center;max-width:380px;padding:24px"><h1 style="font-size:22px;font-weight:600;margin:0 0 8px">You're signed in</h1>
<p style="color:#a1a1a1;font-size:14px;line-height:1.6;margin:0 0 20px">Go back to the Classgrid app. If it didn't open, click the button. The button works for ${CODE_TTL_MINUTES} minutes.</p>
<a href="${link}" style="display:inline-block;background:#ededed;color:#0a0a0a;border-radius:999px;padding:10px 20px;font-size:14px;font-weight:600;text-decoration:none">Open Classgrid</a></div>
<script>location.href=${JSON.stringify(link)};</script></body>`);
});
// The same sign-in on a device the account has not used before: the server has emailed a code; this page hands the
// code step to the app (classgrid://login?device_verify=true), which shows it and posts /api/auth/verify-device.
router.get("/desktop-verify", (req, res) => {
    const email = String(req.query.email || "").trim().slice(0, 254);
    const provider = String(req.query.provider || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 32);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).send("Missing email.");
    const shown = email.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const link = `classgrid://login?device_verify=true&email=${encodeURIComponent(email)}&provider=${encodeURIComponent(provider)}`;
    res.set("Content-Type", "text/html").send(`<!doctype html><meta charset="utf-8"><title>Classgrid</title>
<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0a;color:#ededed;font-family:system-ui,sans-serif">
<div style="text-align:center;max-width:380px;padding:24px"><h1 style="font-size:22px;font-weight:600;margin:0 0 8px">New device detected</h1>
<p style="color:#a1a1a1;font-size:14px;line-height:1.6;margin:0 0 20px">We emailed a 6-digit code to ${shown}. Go back to the Classgrid app and enter it there. The code works for ${CODE_TTL_MINUTES} minutes. If the app didn't open, click the button.</p>
<a href="${link}" style="display:inline-block;background:#ededed;color:#0a0a0a;border-radius:999px;padding:10px 20px;font-size:14px;font-weight:600;text-decoration:none">Open Classgrid</a></div>
<script>location.href=${JSON.stringify(link)};</script></body>`);
});
// Classgrid Code (the full editor): the Classgrid app hands its login to the editor with a one-time code (10 minutes,
// single use; services/desktop-login-code.service.js) that the editor swaps through /desktop-exchange, so the editor
// never shows a login of its own
router.post("/editor-code", isAuthenticated, async (req, res) => {
    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim() || req.cookies?.token;
    if (!token) return res.status(400).json({ message: "No login to hand over." });
    const { default: redis } = await import("../config/redis.js");
    const { randomBytes } = await import("node:crypto");
    const code = randomBytes(24).toString("base64url");
    // Sign-in started from the editor (browser login, PKCE): the code only works with the editor's secret verifier
    const challenge = String(req.body?.challenge || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 128);
    // Both kinds last 10 minutes (2026-11-25; before, 60 seconds for the Classgrid app's handoff and 5 minutes with
    // PKCE): the code with PKCE is pasted by hand and is useless without the editor's verifier, and every code works
    // once
    // A browser sign-in gets the extension's own login (client: "editor": no WhatsApp number needed there), its own
    // sign-in in Settings > Devices named by the editor (editor: its link scheme, e.g. "cursor"; app and device: the
    // editor's name and own id, when the extension sends them). The Classgrid app's handoff keeps handing over its own
    // login, so the desktop app and its Classgrid Code are one sign-in.
    let handed = token;
    if (challenge) {
        const clean = (v, max) => String(v || "").replace(/[^A-Za-z0-9 ._:+-]/g, "").trim().slice(0, max);
        try {
            handed = await authController.generateEditorToken(req.user, req, {
                scheme: clean(req.body?.editor, 40).toLowerCase(),
                app: clean(req.body?.app, 40),
                device: clean(req.body?.device, 128),
            });
        } catch (e) {
            if (e?.code === "DEVICE_LIMIT") return authController.sendDeviceLimit(res, e);
            console.error("Editor sign-in token error:", e.message);
            return res.status(500).json({ message: "Couldn't finish signing in to your editor." });
        }
    }
    // (the code and its PKCE challenge are saved in one step, so the code never works without the verifier)
    await saveLoginCode(redis, code, `/editor/project?token=${encodeURIComponent(handed)}`, challenge);
    res.json({ code });
});
router.post("/desktop-exchange", loginLimiter, async (req, res) => {
    const code = String(req.body?.code || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
    if (!code) return res.status(400).json({ message: "Missing code." });
    const { default: redis } = await import("../config/redis.js");
    // Taken in one step (read and deleted), so the code works once; PKCE: a code made for the editor's browser
    // sign-in needs the verifier whose sha256 is the stored challenge
    const taken = await takeLoginCode(redis, code, String(req.body?.verifier || ""));
    if (taken.error) return res.status(400).json({ message: taken.error });
    res.json({ path: taken.path });
});

router.post("/forgot-password", resetPasswordLimiter, authController.forgotPassword);
router.get("/verify-reset-token/:token", authController.verifyResetToken);
router.post("/reset-password", resetPasswordLimiter, authController.resetPassword);
router.post("/faculty-activate", resetPasswordLimiter, authController.facultyActivate);
router.post("/force-reset-password", isAuthenticated, authController.forceResetPassword);
router.post("/change-password", isAuthenticated, authController.changePassword);
router.post("/delete-account", isAuthenticated, authController.deleteAccount);
// (an account with no password of its own confirms Delete Account with a code sent to its email)
router.post("/delete-account/code", isAuthenticated, authController.sendDeleteAccountCode);

// Google OAuth
router.get(
    "/google",
    async (req, res, next) => {
        const loginTab = req.query.loginTab || req.query.role || 'student';
        const host = req.query.host || '';
        try {
            const { state, nonce } = await createOAuthState({ loginTab, host, intent: req.query.intent, next: req.query.next, desktop: req.query.desktop === "1", device: req.query.device, deviceModel: req.query.device_model });
            res.cookie(OAUTH_STATE_COOKIE, nonce, oauthStateCookieOptions());
            passport.authenticate("google", {
                ...rescueCallback(req, "google"),
                scope: ["profile", "email"],
                state,
                prompt: 'select_account consent'
            })(req, res, next);
        } catch (error) {
            return res.status(400).json({ message: error.message || "Invalid login portal." });
        }
    }
);
router.get(
    "/google/callback",
    async (req, res, next) => {
        const stateRaw = req.query.state || null;
        const defaultFrontendUrl = process.env.FRONTEND_URL?.trim() || (process.env.NODE_ENV === "production" ? "https://classgrid.in" : "https://classgrid.in");
        let oauthState;
        try {
            oauthState = await verifyOAuthState(stateRaw, req.cookies?.[OAUTH_STATE_COOKIE]);
        } catch (error) {
            res.clearCookie(OAUTH_STATE_COOKIE, oauthStateCookieOptions({ clear: true }));
            return res.redirect(`${defaultFrontendUrl}/login?error=invalid_oauth_state`);
        }
        res.clearCookie(OAUTH_STATE_COOKIE, oauthStateCookieOptions({ clear: true }));
        req.oauthState = oauthState;

        const { host, loginTab } = oauthState;
        const scheme = process.env.NODE_ENV === "production" ? "https://" : "http://";
        const TARGET_URL = host ? `${scheme}${host}` : defaultFrontendUrl;
        const errorPath = loginTab === 'super_admin' ? '/superadmin/login' : '/login';

        const strategy = (host && host.startsWith('chat.')) ? "google-chat" : "google";
        req.oauthProvider = "google"; // for the "Last used" login method
        passport.authenticate(strategy, { session: false, ...rescueCallback(req, "google") }, (err, user) => {
            if (err) {
                // Sign-in screen + no account (chat): back to the login page with the same red error as the email check
                if (err.code === "NO_ACCOUNT") {
                    return res.redirect(`${TARGET_URL}${errorPath}?error=no_account&email=${encodeURIComponent(err.email || "")}`);
                }
                console.error(`Google OAuth Error Trace (${strategy}):`, err.stack || err);
                return res.redirect(`${TARGET_URL}${errorPath}?error=google_blocked&message=${encodeURIComponent(err.message)}`);
            }
            if (!user) {
                return res.redirect(`${TARGET_URL}${errorPath}?error=AuthFailed`);
            }
            req.user = user;
            return authController.oauthCallback(req, res);
        })(req, res, next);
    }
);

export default router;
