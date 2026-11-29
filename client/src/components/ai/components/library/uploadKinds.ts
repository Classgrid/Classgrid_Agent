// What "Add a folder" (and Upload folder, Import photos) takes from a folder (owner, 2026-11-29: "it can be any folder,
// but not code files: videos, photos, pptx and so on"). Pictures, videos, audio and documents are kept; code, programs,
// archives, hidden files and the insides of node_modules / .git are left out.
const KEEP = new Set([
  // pictures
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'heic', 'heif', 'avif', 'tif', 'tiff', 'svg', 'ico',
  // videos
  'mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v', 'wmv', '3gp', 'mpg', 'mpeg',
  // audio
  'mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'opus', 'wma', 'amr',
  // documents, sheets, slides
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'txt', 'epub', 'pages', 'key', 'numbers',
]);
const SKIP_DIRS = /(^|\/)(node_modules|\.git|\.svn|\.hg|__pycache__|\.venv|venv|dist|build|\.next|\.cache)(\/|$)/i;

/** The file's path inside the picked folder ("Holiday/day1/a.jpg"), or just its name */
const relPath = (f: File) => ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name).replace(/\\/g, '/');

export function libraryKeeps(f: File): boolean {
  const path = relPath(f);
  const name = path.split('/').pop() || '';
  if (!name || name.startsWith('.') || name.startsWith('~$')) return false; // hidden files, Office's lock files
  if (SKIP_DIRS.test(path) || path.split('/').some((part) => part.startsWith('.') && part.length > 1)) return false;
  const ext = (name.match(/\.([A-Za-z0-9]{1,8})$/)?.[1] || '').toLowerCase();
  if (KEEP.has(ext)) return true;
  // (a file with no known ending is kept only when the browser says it is a picture, video or sound)
  return !ext && /^(image|video|audio)\//.test(f.type);
}

/** The files of a folder the Library keeps, and how many were left out */
export function keptFromFolder(files: File[]) {
  const kept = files.filter(libraryKeeps);
  return { kept, skipped: files.length - kept.length };
}
