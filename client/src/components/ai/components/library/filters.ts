import type { LibraryFile, FilterState } from './types';
import { kindOf } from './fileKinds';

const MP = 1_000_000;

export function applyFilters(files: LibraryFile[], f: FilterState): LibraryFile[] {
  return files.filter((file) => {
    if (f.types.length) {
      const t = file.file_type === 'pptx' ? 'doc' : file.file_type;
      if (!(f.types as string[]).includes(t)) return false;
    }
    // The exact kind (SVG, PowerPoint, Excel, Word, Text, Archives, Apps, Design, Fonts, Code): read from the name
    if (f.kinds?.length && !f.kinds.includes(kindOf(file))) return false;
    if (f.onlyFavorites && !file.is_favorite) return false;
    if (f.sources.length && !f.sources.includes(file.source)) return false;
    const w = file.width, h = file.height;
    const hasSize = !!w && !!h;
    if (f.orientations.length && hasSize) {
      const o = w! === h! ? 'square' : w! > h! ? 'landscape' : 'portrait';
      if (!f.orientations.includes(o)) return false;
    }
    if (f.resolutions.length && hasSize) {
      const mp = (w! * h!) / MP;
      const r = mp < 1 ? 'low' : mp <= 8 ? 'medium' : 'high';
      if (!f.resolutions.includes(r)) return false;
    }
    return true;
  });
}

export function activeFilterCount(f: FilterState): number {
  return f.types.length + (f.kinds?.length ?? 0) + (f.onlyFavorites ? 1 : 0) + f.sources.length + f.orientations.length + f.resolutions.length;
}
