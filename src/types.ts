export type OpenNoteBehavior = 'tab' | 'reuse' | 'window';
export type PreviewSize = 'small' | 'medium' | 'large' | 'full';

export interface FeedFilters {
  id: string;
  name: string;
  includeMediaOnlyNotes: boolean;
  showNonMarkdownFiles: boolean;
  simplifiedView: boolean;
  previewSize: PreviewSize;
  openNoteBehavior: OpenNoteBehavior;
  frontmatterImageProps: string[];
  frontmatterBeforeProps: string[];
  frontmatterAfterProps: string[];
  searchQuery: string;
  excludeTags: string[];
  excludeGlobs: string[];
  excludeFolders: string[];
  useObsidianExcludedFiles: boolean;
}

export interface PluginSettings {
  id: string;
  legacyFeedIds?: Record<string, string>;
  name: string;
  batchSize: number;
  infiniteScroll: boolean;
  headerScrollsWithFeed: boolean;
  includeMediaOnlyNotes: boolean;
  showNonMarkdownFiles: boolean;
  simplifiedView: boolean;
  reduceAnimations: boolean;
  previewSize: PreviewSize;
  openNoteBehavior: OpenNoteBehavior;
  excludeFolders: string[];
  excludeTags: string[];
  excludeGlobs: string[];
  useObsidianExcludedFiles: boolean;
  searchQuery: string;
  frontmatterImageProps: string[];
  frontmatterBeforeProps: string[];
  frontmatterAfterProps: string[];
  additionalFeeds: FeedFilters[];
}

export function isPreviewSize(value: unknown): value is PreviewSize {
  return (
    value === 'small' ||
    value === 'medium' ||
    value === 'large' ||
    value === 'full'
  );
}

// Persisted per note. path/title are omitted — path is the map key in
// PluginData.previews, and title is always the file basename, so both are
// cheap to derive at read time instead of duplicating them on disk.
export interface StoredNotePreview {
  mtime: number;
  // Omitted entirely (not `null`) when the note has no image — most notes
  // don't, and skipping the key avoids paying for "imagePath":null on each.
  imagePath?: string;
  mediaOnly?: true;
  // True when the feed item is a non-Markdown vault file rather than a note
  // containing an attachment embed.
  attachment?: true;
  // Legacy cached previews may still contain a snippet. New previews render
  // snippets on demand so this field is intentionally optional.
  snippet?: string;
}

export interface NotePreview extends StoredNotePreview {
  path: string;
  title: string;
}

export interface ViewHistoryEntry {
  path: string;
  viewedAt: number;
}

export interface PluginData {
  settings: PluginSettings;
  previews: Record<string, StoredNotePreview>;
  feedPreviews: Record<string, Record<string, StoredNotePreview>>;
  history: ViewHistoryEntry[];
  indexFormatVersion: number;
}

export function titleFromPath(path: string): string {
  const base = path.split('/').pop() ?? path;
  return base.replace(/\.md$/i, '');
}

export function toNotePreview(path: string, stored: StoredNotePreview): NotePreview {
  return { path, title: titleFromPath(path), ...stored };
}
