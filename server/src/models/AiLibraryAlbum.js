// An album in the user's Library (Photos-style): a named list of Library file ids. The files themselves stay in
// AiLibraryFile; deleting an album never deletes its files.
import mongoose from 'mongoose';

const aiLibraryAlbumSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  file_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'AiLibraryFile' }],
  cover: { type: mongoose.Schema.Types.ObjectId, ref: 'AiLibraryFile', default: null }, // null = the newest file in it
  icon: { type: String, default: '', maxlength: 40 }, // the album's icon, picked when it is made ('' = none)
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
});

export default mongoose.model('AiLibraryAlbum', aiLibraryAlbumSchema);
