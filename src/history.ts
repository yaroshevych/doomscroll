import type { ViewHistoryEntry } from './types';

const HISTORY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function pruneHistory(
  history: ViewHistoryEntry[],
  now: number
): ViewHistoryEntry[] {
  const cutoff = now - HISTORY_RETENTION_MS;
  const latestByPath = new Map<string, number>();

  for (const entry of history) {
    if (
      !entry ||
      typeof entry.path !== 'string' ||
      typeof entry.viewedAt !== 'number' ||
      !Number.isFinite(entry.viewedAt) ||
      entry.viewedAt < cutoff
    ) {
      continue;
    }

    const previous = latestByPath.get(entry.path);
    if (previous === undefined || entry.viewedAt > previous) {
      latestByPath.set(entry.path, entry.viewedAt);
    }
  }

  return Array.from(latestByPath, ([path, viewedAt]) => ({ path, viewedAt }));
}

export function recordView(
  history: ViewHistoryEntry[],
  path: string,
  now: number
): ViewHistoryEntry[] {
  return pruneHistory([...history, { path, viewedAt: now }], now);
}
