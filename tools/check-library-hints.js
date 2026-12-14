/* global require, __dirname, console */
// Run with: node tools/check-library-hints.js
// Library row hints: f labels visible collections/items and typing a label
// selects the row without opening it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const context = vm.createContext({
  Zotero: { debug() {}, locale: 'en-US', Reader: {} },
  Services: { focus: {} }, Components: {},
  setTimeout: () => 0, clearTimeout() {},
});
for (const file of ['zoteroVim.js', 'zoteroVimMain.js', 'zoteroVimSearch.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'content', file), 'utf8'), context);
}
const z = context.ZoteroVim;
z.getPref = (_key, fallback) => fallback;
z._isZhLocale = () => false;
z._mainShowStatus = (_win, message) => { statuses.push(message); };
const statuses = [];

function element(tag, id = '') {
  return {
    tagName: tag, localName: tag, id, style: {}, classList: { contains: () => false },
    children: [], parentNode: null, isConnected: true, attributes: {},
    setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener() {}, removeEventListener() {},
    appendChild(child) { this.children.push(child); child.parentNode = this; },
    removeChild(child) {
      this.children = this.children.filter(item => item !== child);
      child.parentNode = null;
    },
    querySelector(selector) { return selector === '.virtualized-table-body' ? this.viewport : null; },
    querySelectorAll() { return this.children; },
    getBoundingClientRect() { return { left: 10, top: 20, bottom: 120, width: 200, height: 100 }; },
    contains(node) {
      for (; node; node = node.parentNode) if (node === this) return true;
      return false;
    },
    focus() { this.focused = true; },
    remove() { this.isConnected = false; },
  };
}

function fixture(count = 4) {
  const doc = {
    body: element('body'), activeElement: null,
    createElementNS: (_ns, tag) => element(tag),
    addEventListener() {}, removeEventListener() {},
  };
  const viewport = element('div');
  const tree = element('tree', 'collection-tree');
  tree.viewport = viewport;
  viewport.parentNode = tree;
  doc.body.appendChild(tree);
  doc.getElementById = id => id === 'collection-tree' ? tree : null;
  doc.querySelector = () => null;

  const view = {
    id: 'collection-tree', domEl: tree, tree,
    selection: { select(index) { this.focused = index; }, focused: -1 },
    getRow: index => ({ id: 'C' + index, isObjectRow: true }),
    isSelectable: () => true,
    ensureRowIsVisible: () => {},
  };
  for (let i = 0; i < count; i++) {
    const row = element('div', 'collection-tree-row-' + i);
    viewport.appendChild(row);
  }
  const win = {
    document: doc, closed: false,
    Zotero_Tabs: { selectedID: 'library' },
    ZoteroPane: { collectionsView: view },
    addEventListener() {}, removeEventListener() {},
    MutationObserver: class { observe() {} disconnect() {} },
  };
  doc.activeElement = tree;
  return { win, state: {}, doc, tree, view };
}

let pass = 0;
function check(label, fn) {
  fn();
  pass++;
  console.log('  ok  ' + label);
}

check('f labels visible rows and a full label selects one', () => {
  const f = fixture();
  z._showMainLibraryHints(f.win, f.state);
  const session = f.state._mainLibraryHints;
  assert.ok(session);
  assert.equal(Array.from(session.targets, target => target.id).join(','), 'C0,C1,C2,C3');
  const label = session.targets[2].label;
  const event = {
    key: label, isComposing: false, keyCode: 0, repeat: false,
    preventDefault() { this.prevented = true; }, stopPropagation() {},
  };
  assert.equal(z._onMainLibraryHintKeyDown(event, f.win, f.state), true);
  assert.equal(event.prevented, true);
  assert.equal(f.view.selection.focused, 2);
  assert.equal(f.state._mainLibraryHints, null);
  assert.equal(session.targets[0].badge.parentNode.isConnected, false);
});

check('a hint overlay is dropped when its tab changes', () => {
  const f = fixture(3);
  z._showMainLibraryHints(f.win, f.state);
  assert.ok(f.state._mainLibraryHints);
  f.win.Zotero_Tabs.selectedID = 'reader';
  assert.equal(z._onMainLibraryHintKeyDown({
    key: 'a', isComposing: false, keyCode: 0, repeat: false,
    preventDefault() {}, stopPropagation() {},
  }, f.win, f.state), false);
  assert.equal(f.state._mainLibraryHints, null);
});

check('f does nothing without a focused library pane', () => {
  const f = fixture(2);
  f.doc.activeElement = f.doc.body;
  z._showMainLibraryHints(f.win, f.state);
  assert.equal(f.state._mainLibraryHints, null);
  assert.equal(statuses.at(-1), undefined);
});

console.log('Library hint checks passed (' + pass + ' cases).');
