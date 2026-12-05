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
import mongoose from "mongoose";

// A Project Mode project: only its name, its GitHub repo and the chats inside it. The code itself is never stored
// here or kept on our servers for long; it is downloaded fresh from GitHub each time the project is opened.
const ideProjectSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    repo: { type: String, default: null }, // "owner/name" on GitHub
    logo: { type: String, default: null }, // the project's picture (R2 link), picked and cropped by the user
    chatSessionIds: { type: [String], default: [], index: true },
    // The chats of this project that happened on a computer (the desktop app, in a folder or a copy "On this
    // computer"). They stay on that computer's side: the website never lists them, even after the project gets a repo.
    // Not set on projects made before this existed (see pcChatIds in services/ide-project.service.js).
    pcChatSessionIds: { type: [String], default: undefined },
    lastOpenedAt: { type: Date, default: null },
    // Made a Mastero project (Studio's Mastero button): a folder from the user's computer put on GitHub, so it is the same
    // project on that computer and in the cloud, with GitHub as the master copy
    mastero: { type: Boolean, default: false },
    // Mastero started (repo made or kept, project linked) but not finished: the user still names it, adds its photo and
    // confirms in the chat. Until then nothing Mastero shows and nothing is pushed by itself.
    masteroPending: { type: Boolean, default: false },
    // Mastero was started on a project that was a cloud project already, so the website listed it before the press:
    // it stays listed there while Mastero waits for Finish. Without this a press that was never finished (the cards
    // closed or cancelled) took the project off the website's list for good (found 2026-12-05).
    masteroWasListed: { type: Boolean, default: false },
    // The repo Mastero made for this folder while its code isn't on it yet (the first push failed, or is still going):
    // pressing Mastero again pushes to this repo instead of making a second one. Cleared once the project is linked.
    masteroRepo: { type: String, default: null },
    // Unpushed work pushed to GitHub when the project left the sandbox, shown once on the next open
    lastBackup: { branch: { type: String }, at: { type: Date } },
    // The same backup, kept for the AI: lastBackup is cleared when the person is shown its toast, and the AI was
    // never told, so it went on from the main branch's older code and the parked work never came back
    // (ide-project.service.js parkedWorkNote, told once in the project's next cloud answer)
    parkedWork: { branch: { type: String }, at: { type: Date } },
    // "local": a folder on the user's own computer, run by the Classgrid desktop app (services/local-runner.service.js)
    location: { type: String, enum: ["cloud", "local"], default: "cloud" },
    localPath: { type: String, default: null }, // that folder, as the desktop app reported it (shown only)
    // A cloud project's copies on the user's computers (one per desktop app, by its deviceId), kept in step with the
    // cloud through GitHub. here: the user picked "On this computer" there, so that app's chats run in this copy.
    localCopies: {
      type: [{ _id: false, deviceId: { type: String, required: true }, path: { type: String, required: true }, at: { type: Date, default: Date.now }, here: { type: Boolean, default: true } }],
      default: [],
    },
  },
  { timestamps: true }
);

export default mongoose.models.IdeProject || mongoose.model("IdeProject", ideProjectSchema);
