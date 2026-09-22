// Boards are not a paid feature. Creating one must never be blocked by the Sync
// Deck plan — not on Free, not while syncing, not whatever limit the server
// happens to report.
const assert = require("assert");
const Module = require("module");

const notices = [];
const obsidian = {
  ItemView: class {},
  MarkdownRenderer: {},
  MarkdownView: class {},
  Menu: class {},
  Modal: class { constructor(app) { this.app = app; this.contentEl = { replaceChildren() {} }; } },
  Notice: class { constructor(message) { notices.push(String(message)); } },
  Plugin: class {},
  PluginSettingTab: class {},
  Setting: class {},
  TFile: class {},
  TFolder: class {},
  addIcon() {},
  arrayBufferToBase64() { return ""; },
  normalizePath: (p) => p,
  requestUrl: async () => ({ status: 200, json: {} }),
  setIcon() {},
};
const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === "obsidian") return obsidian;
  return originalLoad.call(this, request, parent, isMain);
};
global.window = { clearInterval() {}, clearTimeout() {}, setTimeout() {} };
const TaskDeckPlugin = require(process.env.TASK_DECK_ENTRY || "../src/plugin");
Module._load = originalLoad;

// The plan shapes a free, signed-in, actively-syncing account used to report a
// one-board cap — the exact state that used to block board creation.
function pluginWith(syncDeckData, boardCount) {
  const plugin = Object.create(TaskDeckPlugin.prototype);
  plugin.app = {
    vault: { getAbstractFileByPath: () => null, createFolder: async () => {}, getFiles: () => [] },
    workspace: { getLeavesOfType: () => [], getLeaf: () => ({ setViewState: async () => {} }), revealLeaf() {} },
  };
  plugin.data = {
    boards: Array.from({ length: boardCount }, (_, i) => ({ id: `board-${i}`, name: `B${i}`, lists: [] })),
    cards: {},
    labels: [],
  };
  plugin.getSyncDeckPlugin = () => (syncDeckData ? { data: syncDeckData } : null);
  plugin.saveData = async () => {};
  plugin.savePluginData = async () => {};
  plugin.refreshViews = () => {};
  plugin.writeBoardIndex = async () => {};
  plugin.ensureBoardFolder = async () => {};
  plugin.nextBoardFolder = async (name) => `Boards/${name}`;
  return plugin;
}

(async () => {
  // The gate is gone entirely — no method may reintroduce it by name.
  assert.equal(typeof TaskDeckPlugin.prototype.boardGate, "undefined",
    "the board gate must not come back");
  assert.equal(typeof TaskDeckPlugin.prototype.boardLimitReached, "undefined",
    "the board limit check must not come back");

  const freeSyncing = { signedIn: true, syncEnabled: true, plan: "free", boardLimit: 1 };
  for (const [label, sd] of [
    ["free, syncing, server still reporting a 1-board cap", freeSyncing],
    ["free, syncing, no limit reported", { signedIn: true, syncEnabled: true, plan: "free", boardLimit: null }],
    ["pro", { signedIn: true, syncEnabled: true, plan: "pro", boardLimit: null }],
    ["standalone (no Sync Deck)", null],
  ]) {
    const plugin = pluginWith(sd, 3);
    notices.length = 0;
    await plugin.createBoard("A fourth board");
    assert.equal(plugin.data.boards.length, 4, `the board must be added: ${label}`);
    const added = plugin.data.boards[plugin.data.boards.length - 1];
    assert.equal(added.name, "A fourth board", `the new board is the one asked for: ${label}`);
    assert.equal(plugin.data.activeBoardId, added.id, `it becomes active: ${label}`);
    assert.equal(
      notices.filter((n) => /free plan|Upgrade/i.test(n)).length,
      0,
      `no upgrade nag may be shown: ${label}`
    );
  }

  console.log("board limit checks passed");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
