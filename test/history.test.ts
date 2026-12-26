import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { pruneHistory, recordView } from '../src/history.ts';

test('recordView keeps only the latest entry per path and trims old entries', () => {
  const now = 1_800_000_000_000;
  const history = [
    { path: 'A.md', viewedAt: now - 2_000 },
    { path: 'B.md', viewedAt: now - 1_000 },
    { path: 'A.md', viewedAt: now - 500 },
    { path: 'Old.md', viewedAt: now - 31 * 24 * 60 * 60 * 1000 },
  ];
  assert.deepEqual(recordView(history, 'B.md', now), [
    { path: 'A.md', viewedAt: now - 500 },
    { path: 'B.md', viewedAt: now },
  ]);
});

test('pruneHistory removes duplicate paths and malformed entries', () => {
  const now = 1_800_000_000_000;
  assert.deepEqual(pruneHistory([
    { path: 'A.md', viewedAt: now - 3_000 },
    { path: 'B.md', viewedAt: now - 2_000 },
    { path: 'A.md', viewedAt: now - 1_000 },
    { path: 'Bad.md', viewedAt: 'nope' as unknown as number },
  ], now), [
    { path: 'A.md', viewedAt: now - 1_000 },
    { path: 'B.md', viewedAt: now - 2_000 },
  ]);
});
