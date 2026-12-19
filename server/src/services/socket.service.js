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

import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import IORedis from "ioredis";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Message from "../models/Message.js";
import MeetingChat from "../models/MeetingChat.js";
import GoLive from "../models/GoLive.js";
import { dispatchNotification } from "./notification.service.js";
import User from "../models/User.js";
import accessLogger from "../config/logger.js";
import { primarySupabaseClient } from "../config/supabaseClient.js";
import { canAccessSession } from "./ai-chat-grid.service.js";
import { getSessionById } from "./ai-chat.service.js";
import { sessionState, noteLegacyUse, DEVICE_TICKET_PURPOSE } from "./user-session.service.js";
import { leftAt } from "../utils/last-seen.js";

// Live Chat Analytics: push fresh numbers to the "superadmin:analytics" room every 20 s,
// only while at least one super admin has the page open (the loop stops when the room is empty).
const ANALYTICS_ROOM = "superadmin:analytics";
const ANALYTICS_PUSH_MS = 20 * 1000;
let analyticsTimer = null;
function startAnalyticsPush() {
    if (analyticsTimer || !io) return;
    analyticsTimer = setInterval(async () => {
        const watchers = io.sockets.adapter.rooms.get(ANALYTICS_ROOM)?.size || 0;
        if (watchers === 0) { clearInterval(analyticsTimer); analyticsTimer = null; return; }
        try {
            const { getChatAnalytics } = await import("./chat-analytics.service.js");
            io.to(ANALYTICS_ROOM).emit("chat_analytics:update", await getChatAnalytics({ maxAgeMs: ANALYTICS_PUSH_MS - 1000 }));
        } catch (err) {
            console.warn("[ChatAnalytics] live push failed:", err.message);
        }
    }, ANALYTICS_PUSH_MS);
}

const JWT_SECRET = getJwtSecret();
const REDIS_URL = process.env.REDIS_URL; // No default localhost fallback to avoid forcing Redis

const isDev = process.env.NODE_ENV !== "production";

let pubClient, subClient, redisClient;

if (!isDev && REDIS_URL) {
    pubClient = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });
    subClient = pubClient.duplicate();
    redisClient = pubClient.duplicate();
    
    // Prevent missing Redis from crashing the server
    pubClient.on("error", (err) => console.warn("[Socket] pubClient Redis error:", err.message));
    subClient.on("error", (err) => console.warn("[Socket] subClient Redis error:", err.message));
    redisClient.on("error", (err) => console.warn("[Socket] redisClient Redis error:", err.message));
}

export let io;

// Adaptive worker configuration
const MAX_REDIS_STREAM_SIZE = 800; // 80% of 1000 threshold for emergency flush
const STREAM_GROUP = "chat_workers";
const STREAM_CONSUMER = `worker_${process.pid}`;

export const initSocket = (server, { path } = {}) => {
    io = new Server(server, {
        ...(path ? { path } : {}),
        pingTimeout: 86400000, // 24 HOURS — stays alive all day, only closes on logout/tab close
        pingInterval: 25000,   // Heartbeat every 25 seconds to keep connection alive
        cors: {
            origin: (origin, callback) => {
                callback(null, true); // Allow all domains including subdomains and custom domains
            },
            methods: ["GET", "POST"],
            credentials: true
        }
    });

    // Hook up socket.io-redis adapter for PM2 multi-node scaling (production only)
    if (!isDev && pubClient && subClient) {
        io.adapter(createAdapter(pubClient, subClient));
    }

    // Middleware for Auth
    io.use((socket, next) => {
        const token = socket.handshake.auth.token || socket.handshake.query.token;
        if (!token) return next(new Error("Authentication error: No token provided"));

        let decoded;
        try {
            decoded = jwt.verify(token, JWT_SECRET);
        } catch (err) {
            return next(new Error("Authentication error: Invalid token"));
        }
        // A refused sign-in's ticket only lists and logs out devices: never a connection
        if (decoded?.purpose === DEVICE_TICKET_PURPOSE) return next(new Error("Authentication error: Invalid token"));
        socket.userId = decoded.id; // User ID
        socket.orgId = decoded.organizationId; // Tenant isolation
        // A sign-in that was logged out (Settings > Devices, logout, Log out from all devices: user-session.service.js)
        // gets no live connection, like the API refuses it. Its sid also names a room, so logging it out closes this
        // connection (endSessionSockets). When the check itself can't be made (the database or Redis not answering), the
        // connection is let in: the API still checks every request, and refusing here would send every app connecting at
        // that moment to the rescue server.
        const sid = typeof decoded.sid === "string" && !decoded.impersonation && !decoded.isProvisional ? decoded.sid : null;
        socket.sid = sid;
        Promise.all([
            sid ? sessionState(sid, decoded.exp) : "ok",
            // "Log out from all devices" and a password change also end tokens without a sid (User.passwordChangedAt)
            decoded.id && !decoded.impersonation && mongoose.isValidObjectId(decoded.id) ? User.findById(decoded.id).select("passwordChangedAt").maxTimeMS(3000).lean() : null,
        ]).then(([state, user]) => {
            const changed = user?.passwordChangedAt ? new Date(user.passwordChangedAt).getTime() : 0;
            if (state === "revoked" || (changed && decoded.iat * 1000 < changed)) return next(new Error("Authentication error: Invalid token"));
            // An older sign-in (no sid) connecting: listed in Settings > Devices from now on (the desktop app may only
            // reconnect its socket and never call /api/auth/me)
            if (!sid && user?._id && !decoded.impersonation && !decoded.impersonatedBy && !decoded.isProvisional && !decoded.purpose) {
                noteLegacyUse({ user, req: { headers: socket.handshake.headers || {} }, token, exp: decoded.exp, deviceOpts: { editor: decoded.client === "editor" } });
            }
            next();
        }, (e) => {
            console.error("[socket] sign-in check failed, connection let in:", e?.message);
            next();
        });
    });

    io.on("connection", (socket) => {
        // Studio Mode's live browser: the Browser tab watches the user's own browser through this socket
        import("./studio-browser.service.js").then((m) => m.registerBrowserSocket(socket)).catch((e) => console.error("[Studio browser] socket:", e.message));
        // Classgrid desktop app: runs the user's local-folder project tools on their computer
        import("./local-runner.service.js").then((m) => m.registerRunnerSocket(socket)).catch((e) => console.error("[Local runner] socket:", e.message));
        // The phone app's voice mode as a live talk: the microphone comes in and the answer goes out on this socket
        import("./voice-live.service.js").then((m) => m.registerVoiceLiveSocket(socket, { io })).catch((e) => console.error("[Voice live] socket:", e.message));
        const orgId = socket.orgId;
        const orgStreamKey = `chat:stream:org_${orgId}`;

        accessLogger.info(`🔌 Socket connected: ${socket.userId} (Org: ${orgId})`, {
            provider: 'socket',
            event: 'connect',
            userId: socket.userId,
            orgId: orgId,
            ip: socket.handshake.address
        });

        if (socket.userId) {
            io.emit("platform_user_status_changed", { userId: socket.userId, isOnline: true });
        }
        // When this connection last answered a ping: a connection that died without a goodbye is closed much later,
        // and "Last seen" must then be the time it went quiet, not the time it was found (utils/last-seen.js leftAt)
        let lastBeat = Date.now();
        socket.conn?.on("heartbeat", () => { lastBeat = Date.now(); });

        // Ensure consumer group exists (catch if it already exists)
        if (orgId && redisClient) {
            redisClient.xgroup("CREATE", orgStreamKey, STREAM_GROUP, "0", "MKSTREAM").catch(() => {});
        }

        // Join global organization room for org-wide broadcasts (e.g. new public groups)
        const effectiveOrgId = orgId || "classgrid";
        socket.join(`org:${effectiveOrgId}`);

        // Join personal room for private direct messages
        socket.join(`${effectiveOrgId}:${socket.userId}`);
        socket.join(socket.userId.toString());
        // This sign-in's own room: logging it out closes its connections (user-session.service.js endSessionSockets)
        if (socket.sid) socket.join(`sid:${socket.sid}`);

        socket.on("join_classroom", (classroomId) => {
            const roomName = `${orgId}:${classroomId}`;
            socket.join(roomName);
            console.log(`User ${socket.userId} joined room ${roomName}`);
        });

        // ── Thread Chat (replaces Supabase Realtime) ──
        socket.on("join_thread", async (threadId) => {
            if (!threadId) return;
            // Only members get a thread's live messages (same check as the thread REST routes)
            try {
                const { data } = await primarySupabaseClient
                    .from("chat_thread_members")
                    .select("id")
                    .eq("thread_id", String(threadId))
                    .eq("user_id", String(socket.userId))
                    .maybeSingle();
                if (!data) return;
            } catch {
                return; // can't check right now: don't join
            }
            socket.join(`thread:${threadId}`);
        });

        // ── Share Grid: live updates for a shared Classgrid AI chat (owner and members only) ──
        socket.on("join_ai_grid", async (sessionId) => {
            if (!sessionId) return;
            try {
                const [session, user] = await Promise.all([
                    getSessionById(String(sessionId)),
                    User.findById(socket.userId).select("email").lean(),
                ]);
                if (!user?.email || !(await canAccessSession(session, user.email))) return;
            } catch {
                return;
            }
            socket.join(`aigrid:${sessionId}`);
        });

        socket.on("leave_ai_grid", (sessionId) => {
            if (sessionId) socket.leave(`aigrid:${sessionId}`);
        });

        socket.on("leave_thread", (threadId) => {
            if (!threadId) return;
            const roomName = `thread:${threadId}`;
            socket.leave(roomName);
        });

        socket.on("join_user_channel", (userId) => {
            // Only your own private channel (it carries your messages, notifications and block events)
            if (!userId || String(userId) !== String(socket.userId)) return;
            const roomName = `user:${userId}`;
            socket.join(roomName);
        });

        socket.on("thread_typing", ({ threadId, isTyping, activityType }) => {
            // Only someone who joined the thread (a member) can show "typing" in it
            if (!threadId || !socket.rooms.has(`thread:${threadId}`)) return;
            socket.to(`thread:${threadId}`).emit("thread:typing", {
                userId: socket.userId,
                isTyping,
                activityType: activityType || "typing",
            });
        });

        socket.on("join_org_support", () => {
            const roomName = `org_support:${orgId}`;
            socket.join(roomName);
            console.log(`User ${socket.userId} joined org support room ${roomName}`);
        });

        socket.on("join_support_thread", (threadId) => {
            if (!threadId) return;
            const roomName = `support:${threadId}`;
            socket.join(roomName);
            console.log(`User ${socket.userId} joined support thread ${roomName}`);
        });

        socket.on("join_superadmin_support", () => {
            socket.join("superadmin:support");
            console.log(`Super admin socket ${socket.userId} joined superadmin:support`);
        });

        // Live Chat Analytics (superadmin portal → Analytics): only real super admins may join
        socket.on("join_superadmin_analytics", async () => {
            try {
                const u = await User.findById(socket.userId).select("role").lean();
                if (u?.role !== "super_admin") return socket.emit("chat_analytics:error", { error: "forbidden" });
                socket.join(ANALYTICS_ROOM);
                const { getChatAnalytics } = await import("./chat-analytics.service.js");
                socket.emit("chat_analytics:update", await getChatAnalytics({ maxAgeMs: ANALYTICS_PUSH_MS }));
                startAnalyticsPush();
            } catch (err) {
                socket.emit("chat_analytics:error", { error: err.message });
            }
        });
        socket.on("leave_superadmin_analytics", () => socket.leave(ANALYTICS_ROOM));

        socket.on("join_superadmin_storage", () => {
            socket.join("superadmin:storage");
        });

        socket.on("leave_superadmin_storage", () => {
            socket.leave("superadmin:storage");
        });

        // Super admin Revenue page: the Razorpay webhook sends "billing_payments_updated" (no payment data in it) to
        // this room when a payment is saved, fails or is refunded, and the open page loads its numbers again
        socket.on("join_superadmin_billing", () => {
            socket.join("superadmin:billing");
        });

        socket.on("leave_superadmin_billing", () => {
            socket.leave("superadmin:billing");
        });

        // Super Admin > Launch: "launch_updated" (nothing in it) when the settings change, someone is turned away or
        // let in, or a new account takes a place in the sign-up window; the open page reads its numbers again.
        // Only real super admins may join.
        socket.on("join_superadmin_launch", async () => {
            try {
                const u = await User.findById(socket.userId).select("role").lean();
                if (u?.role === "super_admin" || u?.role === "co_super_admin") socket.join("superadmin:launch");
            } catch (e) { /* ignore */ }
        });

        socket.on("leave_superadmin_launch", () => {
            socket.leave("superadmin:launch");
        });

        socket.on("join_superadmin_ai_usage", () => {
            socket.join("superadmin:ai_usage");
            console.log(`Super admin socket ${socket.userId} joined superadmin:ai_usage`);
        });

        socket.on("leave_superadmin_ai_usage", () => {
            socket.leave("superadmin:ai_usage");
        });

        // --- Superadmin AI Usage Dashboard Realtime Updates ---
        socket.on("join_ai_usage_dashboard", async () => {
            // Super admins only (role read from the database, never trusted from the client)
            try {
                const u = await User.findById(socket.userId).select("role").lean();
                if (u?.role === "super_admin" || u?.role === "co_super_admin") socket.join("superadmin:ai_usage");
            } catch (e) { /* ignore */ }
        });

        socket.on("leave_ai_usage_dashboard", () => {
            socket.leave("superadmin:ai_usage");
        });

        socket.on("leave_classroom", (classroomId) => {
            const roomName = `${orgId}:${classroomId}`;
            socket.leave(roomName);
        });

        // --- Day 17: Synced Meeting Chat ---
        socket.on("join_meeting", (meetingId) => {
            const roomName = `meeting:${meetingId}`;
            socket.join(roomName);
            console.log(`User ${socket.userId} joined meeting room ${roomName}`);
        });

        socket.on("send_meeting_message", async (data) => {
            try {
                const { meetingId, message } = data;
                const meeting = await GoLive.findById(meetingId);
                
                if (!meeting || meeting.status !== 'active') return;

                const relativeTimestamp = Math.floor((Date.now() - meeting.startTime) / 1000);

                const chatEntry = await MeetingChat.create({
                    orgId: socket.orgId,
                    meeting: meetingId,
                    user: socket.userId,
                    message,
                    timestamp: relativeTimestamp
                });

                // Emit to meeting room
                io.to(`meeting:${meetingId}`).emit("new_meeting_message", {
                    _id: chatEntry._id,
                    user: socket.userId,
                    message,
                    timestamp: relativeTimestamp,
                    createdAt: chatEntry.createdAt
                });
            } catch (err) {
                console.error("[Socket] send_meeting_message error:", err);
            }
        });

        socket.on("send_message", async (data, callback) => {
            try {
                const { classroom, receiver, content, messageType, fileUrl, fileName, fileType, fileSize } = data;
                
                const messageObj = {
                    _id: new mongoose.Types.ObjectId().toString(),
                    classroom,
                    sender: socket.userId,
                    receiver: receiver || null,
                    content,
                    messageType: messageType || "group",
                    fileUrl: fileUrl || null,
                    fileName: fileName || null,
                    fileType: fileType || null,
                    fileSize: fileSize || null,
                    createdAt: new Date().toISOString()
                };

                // 1) Fast emit to clients in the room (optimistic delivery)
                if (messageType === "private" && receiver) {
                    // Send to sender and receiver
                    io.to(`${orgId}:${socket.userId}`).to(`${orgId}:${receiver}`).emit("new_message", messageObj);
                    
                    // 🔔 Push notification for private message
                    dispatchNotification({
                        recipientId: receiver,
                        type: "chat",
                        title: "💬 New Message",
                        message: `Msg from ${socket.userId}: ${content.substring(0, 50)}${content.length > 50 ? '...' : ''}`,
                        link: `/chat/private/${socket.userId}`,
                        sendPush: true,
                        sendEmail: false
                    }).catch(e => console.error("[Socket] Push error:", e));

                } else {
                    // Group chat
                    const roomName = `${orgId}:${classroom}`;
                    io.to(roomName).emit("new_message", messageObj);

                    // 🔔 Push notification for group message (Optional: could be filtered by mentions)
                    // For now, let's just log it or send to a specific subset if needed.
                    // Implementation note: Sending group push usually requires checking who is offline.
                }
                
                // Return immediate positive response to sender
                if (typeof callback === "function") callback({ success: true, message: messageObj });

                // 2) Push to Redis Stream
                const messageString = JSON.stringify(messageObj);
                await redisClient.xadd(orgStreamKey, "*", "payload", messageString);

                // 3) Check Emergency Flush
                const streamLength = await redisClient.xlen(orgStreamKey);
                if (streamLength >= MAX_REDIS_STREAM_SIZE) {
                    console.log(`[Socket] Emergency flush triggered for ${orgStreamKey}. Size: ${streamLength}`);
                    flushChatStream(orgId); 
                }
            } catch (error) {
                console.error("[Socket] send_message error:", error);
                if (typeof callback === "function") callback({ success: false, error: "Failed to process message" });
            }
        });

        // Typing indicators
        socket.on("typing", ({ classroomId, targetId, isTyping, userName }) => {
            if (targetId) {
                // Private chat typing
                socket.to(`${orgId}:${targetId}`).emit("typing", { userId: socket.userId, userName, isTyping, classroomId });
            } else if (classroomId) {
                // Group chat typing
                socket.to(`${orgId}:${classroomId}`).emit("typing", { userId: socket.userId, userName, isTyping, classroomId });
            }
        });

        // --- Day 17: Video Call Signaling ---
        socket.on("initiate_call", ({ targetId, channelName, type, callerName }) => {
            // 1. Instant Socket delivery (if they are online)
            io.to(`${orgId}:${targetId}`).emit("incoming_call", {
                from: socket.userId,
                callerName: callerName || "A user",
                channelName,
                type // 'video' or 'voice'
            });
            console.log(`[Call] ${socket.userId} calling ${targetId} on ${channelName}`);

            // 2. Guaranteed Push Notification (if they are offline/locked)
            const callType = type === 'video' ? '📹 Video Call' : '📞 Voice Call';
            dispatchNotification({
                recipientId: targetId,
                type: "alert",
                title: `${callType} Incoming`,
                message: `${callerName || "Someone"} is calling you. Tap to answer.`,
                link: `/chat/call/${channelName}`, 
                sendPush: true,
                sendEmail: false,
                isCall: true // Tells FCM to ring aloud!
            }).catch(e => console.error("[Socket Call] Push error:", e));
        });

        socket.on("answer_call", ({ targetId, accepted }) => {
            // Signal the caller about the answer
            io.to(`${orgId}:${targetId}`).emit("call_answered", {
                from: socket.userId,
                accepted
            });
        });

        socket.on("end_call", ({ targetId }) => {
            io.to(`${orgId}:${targetId}`).emit("call_ended", {
                from: socket.userId
            });
        });

        // --- Day 16: Admission Broadcasts ---
        socket.on("join_admission_broadcast", () => {
            const roomName = `org_${orgId}_admission`;
            socket.join(roomName);
            console.log(`📡 User ${socket.userId} joined ADMISSION broadcast room: ${roomName}`);
        });

        // --- Day 15: Canteen KDS Room ---
        socket.on("join_canteen_kitchen", () => {
            const roomName = `org_${orgId}_canteen_kitchen`;
            socket.join(roomName);
            console.log(`🍔 User ${socket.userId} joined CANTEEN KDS room: ${roomName}`);
        });

        // (why it ended is written down, and whether it was a desktop app's runner connection: on 2026-11-21 the app's
        // connection was dropped several times while helpers worked and the log could not say by whom)
        socket.on("disconnect", async (reason) => {
            accessLogger.info(`🔌 Socket disconnected: ${socket.userId}`, {
                provider: 'socket',
                event: 'disconnect',
                reason: String(reason || ""),
                runner: socket.handshake?.auth?.runner === true,
                userId: socket.userId,
                orgId: orgId,
                ip: socket.handshake.address
            });
            
            if (socket.userId) {
                const now = leftAt(lastBeat);
                // ($max: never back behind a newer time, written while the person went on using another app)
                const save = () => User.findByIdAndUpdate(socket.userId, { $max: { lastSeen: now } });
                try {
                    await save();
                } catch (e) {
                    console.error("[Socket] Failed to update lastSeen:", e.message);
                    setTimeout(() => save().catch((err) => console.error("[Socket] Failed to update lastSeen again:", err.message)), 5000);
                }
                io.emit("platform_user_status_changed", { userId: socket.userId, isOnline: false, lastSeen: now });
            }
        });
    });

    return io;
};

export const getIO = () => {
    if (!io) {
        throw new Error("Socket.io is not initialized!");
    }
    return io;
};

/**
 * Adaptive Worker: Pulls from Redis Stream, Bulk inserts to MongoDB, then ACKs.
 * This can be run explicitly (emergency flush) or tracked via a background interval worker.
 */
export const flushChatStream = async (orgId) => {
    const orgStreamKey = `chat:stream:org_${orgId}`;
    try {
        // Read unacked messages from Stream for our consumer group
        // Read up to 1000 messages at once
        const streams = await redisClient.xreadgroup(
            "GROUP", STREAM_GROUP, STREAM_CONSUMER,
            "COUNT", 1000,
            "STREAMS", orgStreamKey, ">"
        );

        if (!streams || !streams.length) return { success: true, count: 0 };

        const messages = streams[0][1]; // Array of [messageId, [ 'payload', '{"..."}' ]]
        if (!messages.length) return { success: true, count: 0 };

        const bulkOps = [];
        const messageIdsToAck = [];

        messages.forEach(([messageId, fields]) => {
            const dataString = fields[1]; 
            const msgData = JSON.parse(dataString);

            bulkOps.push({
                insertOne: {
                    document: {
                        _id: msgData._id,
                        classroom: msgData.classroom,
                        sender: msgData.sender,
                        receiver: msgData.receiver,
                        content: msgData.content,
                        messageType: msgData.messageType,
                        fileUrl: msgData.fileUrl,
                        fileName: msgData.fileName,
                        fileType: msgData.fileType,
                        fileSize: msgData.fileSize,
                        createdAt: new Date(msgData.createdAt)
                    }
                }
            });
            messageIdsToAck.push(messageId);
        });

        if (bulkOps.length > 0) {
            // Adaptive Worker Phase 1: mongo.insertMany equivalent via bulkWrite
            await Message.bulkWrite(bulkOps);
            
            // Adaptive Worker Phase 2: redis.ack()
            await redisClient.xack(orgStreamKey, STREAM_GROUP, ...messageIdsToAck);
            
            // Cleanup standard stream to keep memory minimal
            await redisClient.xdel(orgStreamKey, ...messageIdsToAck);
            
            // Adaptive Worker Phase 3: emit 'message_saved'
            if (io) {
                // Emit to the organization that the batch was persisted
                // Useful for UI updates or read receipts marking
                io.to(orgId).emit('message_saved', { orgId, count: bulkOps.length });
                console.log(`[Socket Adaptive Worker] Flushed & ACKed ${bulkOps.length} messages for org ${orgId}`);
            }
        }
        
        return { success: true, count: bulkOps.length };
    } catch (err) {
        console.error(`[Socket Adaptive Worker] Failed to flush stream for org ${orgId}:`, err);
        return { success: false, error: err.message };
    }
};
