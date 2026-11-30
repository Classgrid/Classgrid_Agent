// A folder the person made in the Library's This PC with "Add a folder" (owner, 2026-11-30: "it must ask for the folder
// name, create the new folder and add the files inside it"). The files point to it (AiLibraryFile.folder_id); they are
// listed in it on This PC and not under Uploaded.
import mongoose from 'mongoose';

const aiLibraryFolderSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
});

export default mongoose.model('AiLibraryFolder', aiLibraryFolderSchema);
