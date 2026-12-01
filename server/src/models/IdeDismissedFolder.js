// A folder whose project the user deleted (owner, 2026-12-01: "I deleted that project 5 times, it comes back").
// Classgrid Code's Agent panel makes a project for the folder open in the editor by itself (POST /projects/local with
// auto: true); once the user has deleted that folder's project, that automatic call no longer makes it again. The
// folder becomes a project again only when the user opens it as one on purpose (any POST /projects/local without
// auto), which also takes it off this list.
import mongoose from "mongoose";

const ideDismissedFolderSchema = new mongoose.Schema({
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // The folder as a key: lower case, back slashes as /, no slash at the end (Windows paths match in any case)
    pathKey: { type: String, required: true },
    // The folder as it was shown
    path: { type: String, default: "" },
}, { timestamps: true });

ideDismissedFolderSchema.index({ owner: 1, pathKey: 1 }, { unique: true });

/** The key of a folder path: "C:\\Work\\App\\" and "c:/work/app" are the same folder */
export const folderKey = (path) => String(path || "").trim().replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

export default mongoose.models.IdeDismissedFolder || mongoose.model("IdeDismissedFolder", ideDismissedFolderSchema);
