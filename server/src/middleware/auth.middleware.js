import { getJwtSecret } from "../utils/jwt-secret.js";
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

import jwt from "jsonwebtoken";
import User from "../models/User.js";
import SystemSettings from "../models/SystemSettings.js";
import Organization from "../models/Organization.js";
import connectDB from "../../config/db.js";
import { needsChatOnboarding, whatsappStepDone } from "../utils/chat-onboarding.js";
import { liftEndedBlock } from "../utils/account-block.js";
import { isOwnerEmail } from "../utils/owner-emails.js";
import { sessionState, legacyTokenState, touchSession, noteLegacyUse, nameSessionIfUnnamed, sessionCheckAnswer, DEVICE_TICKET_PURPOSE } from "../services/user-session.service.js";
import { dueToNote } from "../utils/last-seen.js";
import { requestTokens } from "../utils/request-tokens.js";

const JWT_SECRET = getJwtSecret();

/**
 * Shared account checks for an already-loaded user (used by isAuthenticated and by the OAuth
 * access-token check). Returns null when the user may continue, otherwise { status, body } to send.
 *
 * options.issuedAtMs        — when the credential was issued; rejected if older than passwordChangedAt
 * options.settings          — SystemSettings doc (undefined → loaded here)
 * options.allowStatusBypass — keep the two support accounts usable while inactive (false for OAuth apps)
 */
export async function getUserAccessBlock(user, { issuedAtMs, settings, allowStatusBypass = true } = {}) {
    // JWT Invalidation check after password change
    if (user.passwordChangedAt && typeof issuedAtMs === "number") {
        if (issuedAtMs < user.passwordChangedAt.getTime()) {
            return {
                status: 401,
                body: { message: "Token expired due to password change. Please log in again." },
            };
        }
    }

    if (settings === undefined) {
        settings = await SystemSettings.findOne();
    }

    // Check enforced system settings
    if (settings && user.role !== "super_admin") {
        if (settings.globalLock) {
            return { status: 403, body: { success: false, message: "Platform is under a global security lock. All access is temporarily suspended.", code: "GLOBAL_LOCK" } };
        }
        if (settings.maintenanceMode) {
            return { status: 503, body: { success: false, message: "Platform is currently under maintenance. Please try again later.", code: "MAINTENANCE_MODE" } };
        }
    }

    // A block set for a time ends once that time has passed
    await liftEndedBlock(User, user).catch((e) => console.error("[auth] ending a timed block failed:", e.message));

    // Status check — block suspended/blocked users
    const bypassesStatus = allowStatusBypass && isOwnerEmail(user.email);
    if (user.status !== "active" && !bypassesStatus) {
        return {
            status: 403,
            body: {
                success: false,
                message: "Your account is not active. Please contact support.",
                code: "USER_INACTIVE",
            },
        };
    }

    // Organization status check (kept in memory for a few seconds, see keptOrgStatus)
    if (user.organization_id && user.role !== "super_admin") {
        const orgStatus = await keptOrgStatus(user.organization_id);
        if (orgStatus && ["suspended", "blocked"].includes(orgStatus)) {
            return {
                status: 403,
                body: {
                    success: false,
                    message: "Your organization has been suspended or blocked. Contact support.",
                    code: "ORG_INACTIVE",
                },
            };
        }
    }

    return null;
}

/**
 * Core authentication middleware.
 * Handles both normal and impersonation tokens.
 *
 * Normal token:        { id, role, organizationId }
 * Impersonation token: { id (realUser), actingAs, role (realUser role), organizationId, impersonation: true }
 *
 * Sets on req:
 *   req.user                   — the acting user (from DB for data access)
 *   req.realUser               — { _id, role, organizationId } from token (no DB fetch) when impersonating; null otherwise
 *   req.isImpersonating        — boolean
 *   req.effectiveOrganizationId — always from JWT (authoritative)
 */
// The database is about 150 ms away per read (measured from the server, 2026-11-10), and every API request read the
// system settings, the user's row and the organization's status before anything else: 300-450 ms in front of every
// answer, every poll, every click. They are kept in this process for a few seconds instead (a blocked user or a
// maintenance switch takes effect within that time).
const SETTINGS_KEEP_MS = 15000;
const USER_KEEP_MS = 15000;
const ORG_KEEP_MS = 30000;
let settingsKept = null; // { at, promise }
const usersKept = new Map(); // userId -> { at, promise of the lean row }
const orgStatusKept = new Map(); // orgId -> { at, promise of the status }
export function forgetAuthUser(userId) { usersKept.delete(String(userId)); }
export async function keptSettings() {
    if (settingsKept && Date.now() - settingsKept.at < SETTINGS_KEEP_MS) return settingsKept.promise;
    const promise = SystemSettings.findOne().lean().exec().catch(() => null);
    settingsKept = { at: Date.now(), promise };
    return promise;
}
export async function keptUser(userId) {
    const key = String(userId);
    const have = usersKept.get(key);
    if (have && Date.now() - have.at < USER_KEEP_MS) return have.promise;
    // .exec() so a real Promise is kept: a mongoose Query can only be awaited once ("Query was already executed").
    const promise = User.findById(userId).select("-password -verificationToken").maxTimeMS(5000).lean().exec();
    usersKept.set(key, { at: Date.now(), promise });
    promise.then((u) => { if (!u) usersKept.delete(key); }, () => usersKept.delete(key));
    if (usersKept.size > 20000) usersKept.clear();
    return promise;
}
export async function keptOrgStatus(orgId) {
    const key = String(orgId);
    const have = orgStatusKept.get(key);
    if (have && Date.now() - have.at < ORG_KEEP_MS) return have.promise;
    const promise = Organization.findById(orgId).select("status").lean().exec().then((o) => o?.status ?? null).catch(() => null);
    orgStatusKept.set(key, { at: Date.now(), promise });
    if (orgStatusKept.size > 20000) orgStatusKept.clear();
    return promise;
}

// A token that is bad itself: jsonwebtoken's own errors (a wrong signature or a broken token, one that has expired,
// one that is not valid yet). Only these, and a database that answered "no such user", are a 401.
const isTokenError = (err) => err instanceof jwt.JsonWebTokenError || err instanceof jwt.TokenExpiredError || err instanceof jwt.NotBeforeError;
// The sign-in could not be checked (the database is away, a read failed): 503 in the words the sign-in check already
// uses for it (user-session.service.js sessionCheckAnswer, code SESSION_CHECK_FAILED), so there is one wording
const checkNotMade = (res) => {
    const answer = sessionCheckAnswer("error");
    return res.status(answer.status).json(answer.body);
};

export const isAuthenticated = async (req, res, next) => {
    // The header's token first, then the cookie's when it is another one (utils/request-tokens.js)
    const [token, spare = null] = requestTokens(req);
    if (!token) {
        return res.status(401).json({ message: "Not authenticated" });
    }
    return signInWith(token, spare, req, res, next);
};

// One token through every check. spare: the request's other token (the cookie's, when the header carried one too), tried
// in the same way, once, when this one is dead by itself: broken or run out, its sign-in logged out, issued before a
// password change, naming nobody. Never for a refusal that is about the account (blocked, a lock, onboarding) or for a
// check that couldn't be made: those answer as they are.
async function signInWith(token, spare, req, res, next) {
    const dead = (body) => (spare ? signInWith(spare, null, req, res, next) : res.status(401).json(body));

    // The token is checked first and by itself, before anything that can fail for another reason (owner, 2026-12-08).
    // The apps take any 401 as "this sign-in is dead" and throw the sign-in away (the phone clears the token, the
    // account and the chats kept for offline). Everything below used to share one catch that answered 401 "Token
    // invalid", so a database that could not be reached for a few seconds signed people out although their token was
    // fine. Now: 401 only for a token that is bad itself (jsonwebtoken's own errors) and for the answers of a database
    // that DID answer ("User no longer exists"); every other failure is 503 "the check couldn't be made"
    // (checkNotMade), and the person stays signed in.
    let decoded;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
        console.error("Auth Middleware Error:", err.message);
        if (isTokenError(err)) return dead({ message: "Token invalid" });
        return checkNotMade(res);
    }

    try {
        // A refused sign-in's ticket (it only lists and logs out devices, routes/auth.routes.js) is never a login
        if (decoded?.purpose === DEVICE_TICKET_PURPOSE) {
            return dead({ message: "Token invalid" });
        }

        // Ensure DB is connected (critical for serverless cold starts)
        await connectDB();

        // The settings, the user's row and the organization's status are each 150 ms away: on a miss they are read
        // together, not one after another (the token names the organization, so its status is warmed here and found
        // ready in getUserAccessBlock)
        const settingsP = keptSettings();
        const normalMode = !decoded.isProvisional && !decoded.impersonation;
        const userRowP = normalMode ? keptUser(decoded.id) : null;
        const orgHint = decoded.organization_id || decoded.orgId;
        if (normalMode && orgHint && decoded.role !== "super_admin") keptOrgStatus(orgHint).catch(() => {});
        // The token's own sign-in (Settings > Devices, services/user-session.service.js): one Redis GET, asked together
        // with the reads above. A token without a sid (signed before sign-in rows existed) works as before, unless the row
        // /api/auth/me gave it was logged out (legacyTokenState: also one Redis GET). Support's "log in as" token
        // (impersonatedBy) is never given a row, so it is not asked. (a check that fails comes back as "error": 503, see
        // sessionCheckAnswer)
        const sid = normalMode && typeof decoded.sid === "string" ? decoded.sid : null;
        const failed = (e) => { console.error("[auth] sign-in check failed:", e.message); return "error"; };
        const sessionP = sid
            ? sessionState(sid, decoded.exp).catch(failed)
            : normalMode && !decoded.impersonatedBy ? legacyTokenState(token).catch(failed) : null;
        // Dynamically check system settings for emergency locks (kept in memory for a few seconds, see keptSettings)
        const settings = await settingsP;

        if (decoded.isProvisional) {
            // Strictly limit what endpoints a provisional token can access.
            // Basically just /api/auth/me 
            if (req.originalUrl !== "/api/auth/me") {
                return res.status(403).json({ message: "Provisional tokens cannot access this endpoint." });
            }
            req.user = {
                _id: decoded.id,
                role: decoded.role,
                organization_id: decoded.orgId,
                email: decoded.email,
                isProvisional: true
            };
            req.effectiveOrganizationId = decoded.orgId;
            req.authToken = token;
            return next();
        }

        if (decoded.impersonation) {
            // ── IMPERSONATION MODE ──
            // Single DB fetch: only load the user being acted as
            const actingUser = await User.findById(decoded.actingAs).select("-password -verificationToken").maxTimeMS(5000);
            if (!actingUser) {
                return res.status(401).json({ message: "Impersonated user no longer exists" });
            }

            req.user = actingUser;
            req.realUser = {
                _id: decoded.id,
                role: decoded.role,
                organizationId: decoded.organizationId,
            };
            req.isImpersonating = true;

            // Set impersonation response header for frontend detection
            res.setHeader("X-Impersonation", "true");
        } else {
            // ── NORMAL MODE ──
            // (the row is kept in memory for a few seconds and hydrated into a fresh document per request, so handlers
            // that change and save req.user keep working)
            const userRow = await userRowP;
            if (!userRow) {
                return dead({ message: "User no longer exists" });
            }
            const user = User.hydrate(userRow);

            // A sign-in logged out in Settings > Devices (or by logout, or Log out from all devices) or one that is gone:
            // 401. When the check itself couldn't be made: 503, so the app doesn't log the person out for it.
            const sessionAnswer = sessionP ? sessionCheckAnswer(await sessionP) : null;
            if (sessionAnswer) {
                if (sessionAnswer.status === 401) return dead(sessionAnswer.body);
                return res.status(sessionAnswer.status).json(sessionAnswer.body);
            }

            // Password change, global lock / maintenance, user status and organization status checks
            // (the 401 is the token's own: it was issued before the password changed)
            const block = await getUserAccessBlock(user, { issuedAtMs: decoded.iat * 1000, settings });
            if (block) {
                if (block.status === 401) return dead(block.body);
                return res.status(block.status).json(block.body);
            }

            const isAuthOrOnboardingRoute = req.originalUrl.startsWith('/api/auth');
            // (a Classgrid extension login, client: "editor", needs no WhatsApp number: the extension has no WhatsApp or
            // schedules; the website and the desktop app still ask for it)
            // (a person who chose Skip on the WhatsApp step is through: utils/chat-onboarding.js whatsappStepDone)
            if (user.role === 'user' && decoded.client !== 'editor' && !whatsappStepDone(user) && !isAuthOrOnboardingRoute) {
                return res.status(403).json({
                    success: false,
                    message: 'Account onboarding incomplete. You must verify your WhatsApp number.',
                    code: 'INCOMPLETE_ONBOARDING',
                });
            }

            req.user = user;
            req.realUser = null;
            req.isImpersonating = false;
            // This request's sign-in (Settings > Devices marks it "This device"), and its last used time (written at
            // most once every 5 minutes, without holding up the answer)
            req.authSid = sid;
            // (when this sign-in was issued: the live voice line checks each of its turns against it, as each request
            // is checked here: services/voice-live.service.js)
            req.authIssuedAtMs = decoded.iat * 1000;
            // (each time the last used time is written, at most every 5 minutes, a sign-in still without a name, made by
            // an app's request that had no user agent, is named from this request)
            if (sid) touchSession(sid).then((wrote) => { if (wrote) nameSessionIfUnnamed(sid, req, { editor: decoded.client === "editor" }); }).catch(() => {});
            // An older sign-in (no sid): listed in Settings > Devices from this request on, even if it never calls /me
            else if (!decoded.impersonatedBy && !decoded.isProvisional && !decoded.purpose && !decoded.internal) {
                noteLegacyUse({ user, req, token, exp: decoded.exp, deviceOpts: { editor: decoded.client === "editor" } });
            }
            // The person is using Classgrid now: their "Last seen" (utils/last-seen.js), written at most once every
            // 5 minutes and without holding up the answer. Never for support's "log in as" or the server's own token.
            if (!decoded.impersonatedBy && !decoded.impersonation && !decoded.internal && !decoded.isProvisional && !decoded.purpose && dueToNote(user._id)) {
                User.updateOne({ _id: user._id }, { $max: { lastSeen: new Date() } }, { timestamps: false })
                    .catch((e) => console.error("[last seen] not saved:", e.message));
            }
            // Support's "log in as" token (super-admin.controller.js impersonateUser): /api/auth/me hands it back as it
            // is, never as one of the person's own sign-ins
            req.authImpersonatedBy = decoded.impersonatedBy || null;
            req.authInternal = decoded.internal === true; // the server's own token (never a device)
        }

        // Organization ID always sourced from JWT (authoritative)
        req.effectiveOrganizationId = decoded.organizationId || null;
        req.authRememberMe = decoded.rememberMe === true;
        // Signed in from the Classgrid extension (Classgrid Code, VS Code, Cursor): auth.controller.js generateEditorToken
        req.editorClient = decoded.client === "editor";
        // The token that signed this request in: not always the header's (utils/request-tokens.js signedInToken)
        req.authToken = token;

        next();
    } catch (err) {
        console.error("Auth Middleware Error:", err.message);
        // The token was good (checked above). What failed here is the check: the database connection, a read that
        // timed out or threw, anything unexpected. Never a 401: the person is still signed in.
        // (one thing here is the token's own fault: an id in it that is no id at all, which the read refuses before
        // it asks the database. That token names nobody, so it stays the 401 it always was.)
        if (err?.name === "CastError") return dead({ message: "Token invalid" });
        return checkNotMade(res);
    }
}

/**
 * Returns the effective role for permission checks.
 * During impersonation → admin's real role.
 * Normal mode → user's own role.
 *
 * Usage:  if (getEffectiveRole(req) === "org_admin") { ... }
 */
export const getEffectiveRole = (req) => {
    return req.realUser?.role || req.user.role;
};

/**
 * Role-based access control middleware.
 * Always uses effective role (admin's role during impersonation).
 * Usage: router.post("/admin-action", isAuthenticated, requireRole("org_admin"), handler)
 */
export const requireRole = (...roles) => {
    return (req, res, next) => {
        const effectiveRole = getEffectiveRole(req);
        
        // Always allow super_admins to bypass this check.
        // Also allow the god user emails.
        const isGodUser = isOwnerEmail(req.user.email);
        const isSuperAdmin = req.realUser?.role === "super_admin" || req.user.role === "super_admin";

        if (!effectiveRole || (!roles.includes(effectiveRole) && !isGodUser && !isSuperAdmin)) {
            return res.status(403).json({
                message: `Access denied. Required role: ${roles.join(" or ")}`,
            });
        }
        next();
    };
};

/**
 * Organization access middleware.
 * Blocks requests from users not linked to any organization.
 * Uses effectiveOrganizationId from JWT.
 */
export const requireOrganization = (req, res, next) => {
    const effectiveRole = getEffectiveRole(req);

    // Admins bypass org requirement
    if (effectiveRole === "super_admin" || effectiveRole === "org_admin") {
        return next();
    }
    if (!req.effectiveOrganizationId && !req.user.organization_id) {
        return res.status(403).json({
            message: "Organization access required. Please connect to an organization first.",
            code: "NO_ORG",
        });
    }
    next();
};

/**
 * Blocks dashboard API access for org_admin users who haven't set their password yet.
 * Apply this to all sensitive org admin routes.
 */
export const requirePasswordSet = (req, res, next) => {
    // Only enforce for org_admin role
    if (req.user && req.user.role === 'org_admin' && req.user.mustResetPassword) {
        return res.status(403).json({
            message: "You must set your password before accessing the dashboard.",
            code: "MUST_RESET_PASSWORD",
        });
    }
    next();
};

/**
 * Blocks the AI for public chat accounts that haven't finished sign-up (verified WhatsApp number + age).
 */
export const requireChatOnboarding = (req, res, next) => {
    // The Classgrid extension needs no WhatsApp number or age (no WhatsApp or schedules there)
    if (!req.isImpersonating && !req.editorClient && needsChatOnboarding(req.user)) {
        return res.status(403).json({
            message: "Please finish signing up by verifying your WhatsApp number.",
            code: "CHAT_ONBOARDING_REQUIRED",
        });
    }
    next();
};


