import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { build } from 'esbuild';

const bundle = await build({
  stdin: { contents: "export { default } from './main.ts'; export { DoomscrollView } from './view';", resolveDir: `${process.cwd()}/src`, loader: 'ts' },
  bundle: true, write: false, platform: 'node', format: 'esm',
  define: { __DEBUG__: 'false' },
  plugins: [{ name: 'host', setup(build) {
    build.onResolve({ filter: /^(obsidian|\.\/view)$/ }, (args) => ({ path: args.path, namespace: 'host' }));
    build.onLoad({ filter: /.*/, namespace: 'host' }, ({ path }) => ({ contents: path === './view'
      ? `export class DoomscrollView {
           constructor(indexer, data) { this.indexer = indexer; this.data = data; this.paths = []; }
           refreshForCurrentSettings() { return this.pending = this.indexer.refreshIfStale().then(changed => { if (changed) this.paths = Object.keys(this.data.previews); }); }
         }; export const VIEW_TYPE_DOOMSCROLL = 'doomscroll-view'`
      : `export class Plugin {
           constructor(app) { this.app = app; }
           async loadData() { return null; } async saveData() {}
           registerView() {} registerEvent() {} addRibbonIcon() {} addSettingTab(tab) { this.settingTab = tab; }
           addCommand(command) { return command; } removeCommand() {}
         }
         export class PluginSettingTab { update() {} } export class AbstractInputSuggest {} export class Modal {}
         export class Notice {} export class Setting {} export class TFile {}
         export const Platform = {}; export function normalizePath(path) { return path; }`,
    }));
  } }],
});
const { default: Plugin, DoomscrollView } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0]!.contents).toString('base64')}`);

test('reset clears folders added during a fresh installation', async () => {
  (globalThis as any).window = { setTimeout, clearTimeout };
  const app = {
    workspace: { getLeavesOfType: () => [] },
    vault: { on: () => {} }, metadataCache: { on: () => {} },
  };
  const plugin = new Plugin(app);
  await plugin.onload();
  plugin.data.settings.excludeFolders.push('Archive');
  plugin.data.settings.additionalFeeds.push({ id: 'feed', name: 'Feed' });
  plugin.data.settings.useObsidianExcludedFiles = false;
  await plugin.settingTab.resetDefaultFeed();
  assert.deepEqual(plugin.data.settings.excludeFolders, []);
  assert.equal(plugin.data.settings.useObsidianExcludedFiles, true);
  const fresh = new Plugin(app);
  await fresh.onload();
  assert.deepEqual(fresh.data.settings.excludeFolders, []);
  assert.equal(fresh.data.settings.useObsidianExcludedFiles, true);
  assert.deepEqual(fresh.data.settings.additionalFeeds, []);
  clearTimeout(plugin.settingsRefreshTimer);
});

test('resetting the default feed rebuilds cached images using default properties', async () => {
  (globalThis as any).window = { setTimeout, clearTimeout };
  const file = { path: 'Note.md', extension: 'md', stat: { mtime: 1 } };
  const app = {
    workspace: { getLeavesOfType: () => [] },
    vault: { on: () => {}, getFiles: () => [file], cachedRead: async () => 'note' },
    metadataCache: {
      on: () => {},
      getFileCache: () => ({ frontmatter: { custom: 'old.png', cover: 'new.png' } }),
    },
  };
  const plugin = new Plugin(app);
  await plugin.onload();
  plugin.data.settings.showNonMarkdownFiles = false;
  plugin.data.settings.frontmatterImageProps = ['custom'];
  await plugin.indexer.refreshIfStale();
  assert.equal(plugin.data.previews['Note.md'].imagePath, 'old.png');

  await plugin.settingTab.resetDefaultFeed();
  // Avoid attachment link lookup in the host stub; it does not affect image extraction.
  plugin.data.settings.showNonMarkdownFiles = false;
  await plugin.indexer.refreshIfStale();
  assert.equal(plugin.data.previews['Note.md'].imagePath, 'new.png');
  clearTimeout(plugin.settingsRefreshTimer);
});
test('a metadata change causes the next refresh to update feed membership', async () => {
  (globalThis as any).window = { setTimeout };
  const file = { path: 'Note.md', extension: 'md', stat: { mtime: 1 } };
  const cache: { tags: { tag: string }[] } = { tags: [] };
  const listeners: Record<string, () => void> = {};
  const app = {
    workspace: { getLeavesOfType: () => [] },
    vault: {
      on: (event: string, callback: () => void) => { listeners[event] = callback; },
      getFiles: () => [file], cachedRead: async () => 'note',
    },
    metadataCache: {
      on: (event: string, callback: () => void) => { listeners[event] = callback; },
      getFileCache: () => cache,
    },
  };
  const plugin = new Plugin(app);
  await plugin.onload();
  plugin.data.settings.showNonMarkdownFiles = false;
  plugin.data.settings.excludeTags = ['private'];
  await plugin.indexer.refreshIfStale();
  assert.ok(plugin.data.previews['Note.md']);

  cache.tags = [{ tag: '#private' }];
  file.stat.mtime++;
  listeners.changed!();
  await plugin.indexer.refreshIfStale();
  assert.equal(plugin.data.previews['Note.md'], undefined);
});

test('renaming a file invalidates its old path and keeps its reading history', async () => {
  (globalThis as any).window = { setTimeout };
  const file = { path: 'Notes/Old.md', extension: 'md', stat: { mtime: 1 } };
  const listeners: Record<string, (...args: any[]) => void> = {};
  const app = {
    workspace: { getLeavesOfType: () => [] },
    vault: {
      on: (event: string, callback: (...args: any[]) => void) => { listeners[event] = callback; },
      getFiles: () => [file], cachedRead: async () => 'note',
    },
    metadataCache: { on: () => {}, getFileCache: () => ({}) },
  };
  const plugin = new Plugin(app);
  await plugin.onload();
  plugin.data.settings.showNonMarkdownFiles = false;
  plugin.data.history = [{ path: file.path, viewedAt: 123 }];
  await plugin.indexer.refreshIfStale();
  file.path = 'Notes/New.md';
  listeners.rename!(file, 'Notes/Old.md');
  await plugin.indexer.refreshIfStale();
  assert.equal(plugin.data.previews['Notes/Old.md'], undefined);
  assert.ok(plugin.data.previews['Notes/New.md']);
  assert.deepEqual(plugin.data.history, [{ path: 'Notes/New.md', viewedAt: 123 }]);

  file.path = 'Moved';
  listeners.rename!(file, 'Notes');
  assert.equal(plugin.data.history[0].path, 'Moved/New.md');
});

test('a rename redraws both views sharing a feed index', async () => {
  (globalThis as any).window = { setTimeout };
  const file = { path: 'Old.md', extension: 'md', stat: { mtime: 1 } };
  const listeners: Record<string, (...args: any[]) => void> = {};
  const leaves: { view: any }[] = [];
  const app = {
    workspace: { getLeavesOfType: () => leaves },
    vault: {
      on: (event: string, callback: (...args: any[]) => void) => { listeners[event] = callback; },
      getFiles: () => [file], cachedRead: async () => 'note',
    },
    metadataCache: { on: () => {}, getFileCache: () => ({}) },
  };
  const plugin = new Plugin(app);
  await plugin.onload();
  plugin.data.settings.showNonMarkdownFiles = false;
  await plugin.indexer.refreshIfStale();
  const first = new DoomscrollView(plugin.indexer, plugin.data);
  const second = new DoomscrollView(plugin.indexer, plugin.data);
  first.paths = second.paths = ['Old.md'];
  leaves.push({ view: first }, { view: second });

  file.path = 'New.md';
  listeners.rename!(file, 'Old.md');
  await Promise.all([first.pending, second.pending]);
  assert.deepEqual(first.paths, ['New.md']);
  assert.deepEqual(second.paths, ['New.md']);
});

test('uses Obsidian excluded files by default and can be turned off', async () => {
  (globalThis as any).window = { setTimeout, clearTimeout };
  const files = ['Draft [1]/Note.md', 'Inbox/Note.md', 'Regex/Note.md', 'Notes/Keep.md'].map((path) => ({
    path, extension: 'md', stat: { mtime: 1 },
  }));
  let ignoreFilters: string[] | null = ['Draft [1]/', 'inbox/', '/^regex\\//'];
  const app = {
    workspace: { getLeavesOfType: () => [] },
    vault: {
      on: () => {}, getFiles: () => files, cachedRead: async () => 'note',
      getConfig: (key: string) => (key === 'userIgnoreFilters' ? ignoreFilters : undefined),
    },
    metadataCache: { on: () => {}, getFileCache: () => ({}) },
  };
  const plugin = new Plugin(app);
  await plugin.onload();
  plugin.data.settings.showNonMarkdownFiles = false;
  await plugin.indexer.refreshIfStale();
  assert.deepEqual(Object.keys(plugin.data.previews), ['Notes/Keep.md']);

  ignoreFilters = ['inbox/'];
  assert.equal(await plugin.indexer.refreshIfStale(), true);
  assert.deepEqual(Object.keys(plugin.data.previews).sort(), ['Draft [1]/Note.md', 'Notes/Keep.md', 'Regex/Note.md']);

  plugin.data.settings.useObsidianExcludedFiles = false;
  assert.equal(await plugin.indexer.refreshIfStale(), true);
  assert.deepEqual(Object.keys(plugin.data.previews).sort(), [
    'Draft [1]/Note.md', 'Inbox/Note.md', 'Notes/Keep.md', 'Regex/Note.md',
  ]);

  ignoreFilters = ['notes/'];
  assert.equal(await plugin.indexer.refreshIfStale(), false);
  assert.deepEqual(Object.keys(plugin.data.previews).sort(), [
    'Draft [1]/Note.md', 'Inbox/Note.md', 'Notes/Keep.md', 'Regex/Note.md',
  ]);
});

test('applies Obsidian excluded files independently per feed', async () => {
  (globalThis as any).window = { setTimeout, clearTimeout };
  const files = ['Inbox/Note.md', 'Notes/Keep.md'].map((path) => ({
    path, extension: 'md', stat: { mtime: 1 },
  }));
  const ignoreFilters = ['Inbox/'];
  const app = {
    workspace: { getLeavesOfType: () => [] },
    vault: {
      on: () => {}, getFiles: () => files, cachedRead: async () => 'note',
      getConfig: (key: string) => (key === 'userIgnoreFilters' ? ignoreFilters : undefined),
    },
    metadataCache: { on: () => {}, getFileCache: () => ({}) },
  };
  const plugin = new Plugin(app);
  await plugin.onload();
  plugin.data.settings.showNonMarkdownFiles = false;
  const extra = {
    id: 'feed-2', name: 'Feed 2',
    includeMediaOnlyNotes: true, showNonMarkdownFiles: false, simplifiedView: true,
    previewSize: 'medium', openNoteBehavior: 'tab', frontmatterImageProps: [],
    frontmatterBeforeProps: [], frontmatterAfterProps: [], searchQuery: '',
    excludeTags: [], excludeGlobs: [], excludeFolders: [], useObsidianExcludedFiles: false,
  };
  plugin.data.settings.additionalFeeds.push(extra);
  await plugin.indexer.refreshIfStale(undefined, false, plugin.data.settings, 'default');
  await plugin.indexer.refreshIfStale(undefined, false, extra, extra.id);
  assert.deepEqual(Object.keys(plugin.data.previews), ['Notes/Keep.md']);
  assert.deepEqual(Object.keys(plugin.data.feedPreviews[extra.id]).sort(), ['Inbox/Note.md', 'Notes/Keep.md']);
});
