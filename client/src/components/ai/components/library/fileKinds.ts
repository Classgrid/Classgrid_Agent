// What a Library file really is, from its name and its type (owner, 2026-11-30: "here show PDF, PPTX, PDF, EXCEL,
// PHOTOS, SVG and other like ZIP, APK etc all separate"): the server keeps only a few kinds (image, video, audio, pdf,
// pptx, doc, other), so a .zip, a .apk, a .svg and a .xlsx all arrive as "other". This reads the ending of the name
// instead, so every kind can be shown and counted on its own. One place for every Library screen.
import type { LibraryFile } from './types';

export type Kind =
  | 'image' | 'svg' | 'video' | 'audio'
  | 'pdf' | 'word' | 'excel' | 'powerpoint' | 'text'
  | 'archive' | 'app' | 'design' | 'font' | 'code' | 'other';

const ext = (f: LibraryFile) => (f.original_name.match(/\.([A-Za-z0-9]{1,8})$/)?.[1] || '').toLowerCase();
const mime = (f: LibraryFile) => (f.mime_type || '').toLowerCase();

const SETS: Record<Exclude<Kind, 'image' | 'video' | 'audio' | 'pdf' | 'other'>, string[]> = {
  svg: ['svg', 'svgz'],
  word: ['doc', 'docx', 'docm', 'dot', 'dotx', 'rtf', 'odt', 'pages'],
  excel: ['xls', 'xlsx', 'xlsm', 'xlsb', 'csv', 'tsv', 'ods', 'numbers'],
  powerpoint: ['ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'odp', 'key'],
  text: ['txt', 'md', 'markdown', 'log', 'json', 'xml', 'yaml', 'yml', 'html', 'htm', 'epub', 'mobi', 'tex'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'iso', 'cab', 'lz', 'lzma', 'zst'],
  app: ['apk', 'aab', 'exe', 'msi', 'msix', 'appx', 'dmg', 'pkg', 'deb', 'rpm', 'appimage', 'bat', 'cmd', 'jar'],
  design: ['psd', 'ai', 'xd', 'fig', 'sketch', 'indd', 'afdesign', 'afphoto', 'blend', 'obj', 'fbx', 'stl', '3ds'],
  font: ['ttf', 'otf', 'woff', 'woff2', 'eot'],
  code: ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'java', 'c', 'h', 'cpp', 'hpp', 'cs', 'go', 'rs', 'rb', 'php', 'swift', 'kt', 'sh', 'ps1', 'sql', 'css', 'scss', 'vue', 'svelte', 'dart', 'lua', 'r', 'pl'],
};

/** The file's kind: the ending of its name first (a .zip is an archive even when the server called it "other") */
export function kindOf(f: LibraryFile): Kind {
  const e = ext(f);
  const m = mime(f);
  if (e === 'svg' || e === 'svgz' || m === 'image/svg+xml') return 'svg';
  if (f.file_type === 'image' || m.startsWith('image/')) return 'image';
  if (f.file_type === 'video' || m.startsWith('video/')) return 'video';
  if (f.file_type === 'audio' || m.startsWith('audio/')) return 'audio';
  if (f.file_type === 'pdf' || m === 'application/pdf' || e === 'pdf') return 'pdf';
  for (const [kind, list] of Object.entries(SETS) as Array<[Kind, string[]]>) if (list.includes(e)) return kind;
  if (f.file_type === 'pptx' || m.includes('presentation') || m.includes('powerpoint')) return 'powerpoint';
  if (f.file_type === 'doc' || m.includes('word') || m.includes('opendocument.text')) return 'word';
  if (m.includes('spreadsheet') || m.includes('ms-excel')) return 'excel';
  if (m.startsWith('text/')) return 'text';
  return 'other';
}

/** The kind's name, as a folder on This PC and in the filter */
export const KIND_NAME: Record<Kind, string> = {
  image: 'Photos', svg: 'SVG', video: 'Videos', audio: 'Audio',
  pdf: 'PDF', word: 'Word', excel: 'Excel', powerpoint: 'PowerPoint', text: 'Text',
  archive: 'Archives', app: 'Apps & installers', design: 'Design files', font: 'Fonts', code: 'Code', other: 'Other',
};

/** The order the folders are shown in: the ones people look for first */
export const KIND_ORDER: Kind[] = [
  'image', 'video', 'pdf', 'powerpoint', 'excel', 'word', 'svg', 'text',
  'archive', 'app', 'design', 'font', 'code', 'audio', 'other',
];

/** The short label drawn on a tile's corner ("ZIP", "APK", "XLSX") */
export const kindBadge = (f: LibraryFile) => (ext(f) || '').toUpperCase().slice(0, 5);

/** Can this file be shown as a picture in a tile (a photo, a video's frame, a PDF page, an SVG)? */
export const hasPicture = (f: LibraryFile) => {
  const k = kindOf(f);
  return k === 'image' || k === 'svg' || k === 'video' || k === 'pdf' || !!f.thumbnail_url;
};

/** The kind a filter chip means: the server's own kinds map onto these */
export const filterKind = (f: LibraryFile): 'image' | 'video' | 'pdf' | 'doc' | 'audio' => {
  const k = kindOf(f);
  if (k === 'image' || k === 'svg') return 'image';
  if (k === 'video') return 'video';
  if (k === 'audio') return 'audio';
  if (k === 'pdf') return 'pdf';
  if (k === 'word' || k === 'excel' || k === 'powerpoint' || k === 'text') return 'doc';
  return 'doc';
};
