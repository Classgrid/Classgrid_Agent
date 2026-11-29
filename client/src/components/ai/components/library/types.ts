// Shared types for the Photos-style Library. Owned by the lead; helpers import, never edit.
export interface LibraryFile {
  _id: string;
  original_name: string;
  cdn_url: string;
  mime_type: string;
  file_type: 'image' | 'video' | 'pdf' | 'pptx' | 'doc' | 'audio' | 'other';
  size_bytes: number;
  source: 'uploaded' | 'generated';
  thumbnail_url?: string;
  created_at: string;
  deleted_at?: string | null;
  is_favorite?: boolean;
  width?: number;
  height?: number;
  description?: string;
  tags?: string[];
}

export type LayoutMode = 'river' | 'square' | 'roomy' | 'compact';

/** The Layout menu, like Photos: shape, density, how dates show, and zoom (0 = smallest tiles, 1 = biggest). */
export interface GridPrefs {
  shape: 'river' | 'square';
  density: 'roomy' | 'compact';
  date: 'dynamic' | 'inline';
  zoom: number;
}
export const DEFAULT_GRID: GridPrefs = { shape: 'square', density: 'compact', date: 'dynamic', zoom: 0.4 };
export type Orientation = 'landscape' | 'portrait' | 'square';
export type Resolution = 'low' | 'medium' | 'high'; // <1MP, 1-8MP, >8MP

export interface FilterState {
  types: Array<'image' | 'video' | 'pdf' | 'doc' | 'audio'>;
  onlyFavorites: boolean;
  sources: Array<'uploaded' | 'generated'>;
  orientations: Orientation[];
  resolutions: Resolution[];
}

export const EMPTY_FILTER: FilterState = { types: [], onlyFavorites: false, sources: [], orientations: [], resolutions: [] };

export interface Album {
  _id: string;
  name: string;
  file_ids: string[];
  file_count: number;
  cover_url?: string;
  /** the icon picked when the album was made (a key of ALBUM_ICONS, '' = none) */
  icon?: string;
  created_at: string;
}

export type LibraryView = 'gallery' | 'albums' | 'favorites' | 'sources' | 'trash';
