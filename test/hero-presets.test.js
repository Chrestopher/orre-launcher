'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const colors = require('../src/hero-colors');

const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'customize-page.js'), 'utf8');
const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.js'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');

test('a preset holds heroes\' colours as text and reads back the same', () => {
  const text = colors.presetText({ wes: { coat: '#8C1C24', trim: '#e0a43a' }, may: { shirt: '#2050A0' } });
  assert.deepEqual(JSON.parse(text), { type: 'orre-hero-colors', version: 1, heroes: { wes: { coat: '#8c1c24', trim: '#e0a43a' }, may: { shirt: '#2050a0' } } });
  assert.ok(!text.includes('\n'), 'one line, to paste anywhere');
  assert.deepEqual(colors.readPreset(text).heroes.wes, { coat: '#8c1c24', trim: '#e0a43a' });
  assert.deepEqual(colors.readPreset(colors.presetText({ michael: {} }, { pretty: true })), { heroes: { michael: {} } });
  assert.match(colors.presetText({ red: { vest: '#2f8a4a' } }, { pretty: true }), /\n  "heroes"/);
});

test('a preset keeps only real heroes, real regions and #rrggbb colours', () => {
  const text = JSON.stringify({ type: 'orre-hero-colors', version: 1, heroes: { wes: { coat: '#123456', wings: '#ffffff', suit: 'red', trim: '#12345' }, ash: { cap: '#ff0000' } } });
  assert.deepEqual(colors.readPreset(text), { heroes: { wes: { coat: '#123456' } } });
  assert.equal(colors.presetText({ ash: { cap: '#ff0000' } }), '{"type":"orre-hero-colors","version":1,"heroes":{}}');
});

test('text that isn\'t a preset says so', () => {
  for (const text of ['', 'hello', '{}', '[]', 'null', '{"heroes":{"wes":{}}}', JSON.stringify({ type: 'orre-hero-colors', heroes: 3 }), `{"type":"orre-hero-colors","heroes":{"wes":{"coat":"${'#'.repeat(70000)}"}}}`])
    assert.throws(() => colors.readPreset(text), /isn't a hero colour preset/, text.slice(0, 40));
  assert.throws(() => colors.readPreset('{"type":"orre-hero-colors","heroes":{"ash":{}}}'), /no colours for these heroes/);
});

test('the clipboard and files reach the main process, size-limited', () => {
  for (const [name, channel] of [['heroPresetCopy', 'hero-preset-copy'], ['heroPresetPaste', 'hero-preset-paste'], ['heroPresetSave', 'hero-preset-save'], ['heroPresetOpen', 'hero-preset-open']]) {
    assert.match(preload, new RegExp(`${name}: .*ipcRenderer\\.invoke\\('${channel}'`));
    assert.match(main, new RegExp(`ipcMain\\.handle\\('${channel}'`));
  }
  assert.match(main, /statSync\(file\)\.size > heroColors\.PRESET_LIMIT/);
  assert.match(main, /sharedText\(await clipboard\.readText\(\)\)/);   // Electron's clipboard reads are promises
});

test('every element the Customize page script looks up is in the page', () => {
  const ids = [...new Set([...source.matchAll(/\$\('([a-z-]+)'\)/g)].map(match => match[1]))];
  for (const id of ['customize-copy', 'customize-paste', 'customize-export', 'customize-import', 'customize-share-note'])
    assert.ok(html.includes(`id="${id}"`), `index.html has no #${id}`);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), `index.html has no #${id}`);
});

// --- The page itself, with a small fake DOM and launcher ---------------------------------------------------------

function fakeDocument() {
  const byId = new Map();
  function element(id = null) {
    const listeners = new Map(), names = new Set();
    const node = {
      id, hidden: false, disabled: false, checked: false, textContent: '', value: '', title: '', children: [], dataset: {}, attributes: {},
      style: { setProperty() {} },
      classList: { add: name => names.add(name), remove: name => names.delete(name), contains: name => names.has(name),
        toggle(name, on = !names.has(name)) { if (on) names.add(name); else names.delete(name); } },
      addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(callback); },
      dispatch(type) { for (const callback of listeners.get(type) || []) callback({ target: node, preventDefault() {} }); },
      click() { if (!node.disabled) node.dispatch('click'); },
      setAttribute(name, value) { node.attributes[name] = String(value); },
      append(...items) { node.children.push(...items); },
      replaceChildren(...items) { node.children = items; },
      cloneNode: () => element(id), replaceWith(other) { byId.set(id, other); },
      get parentElement() { return parent || (parent = element()); },
    };
    let parent = null;
    return node;
  }
  return { getElementById(id) { if (!byId.has(id)) byId.set(id, element(id)); return byId.get(id); }, createElement: () => element() };
}

async function settle() { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); }

async function page({ game = 'colosseum', clipboard = '', file = null, saved = {} } = {}) {
  const document = fakeDocument(), calls = [];
  const heroes = colors.heroesFor(game).map(hero => hero.id);
  let looks = null;
  const window = {
    ColoHeroColors: colors,
    colo: {
      heroLooks: async () => ({ ...colors.normalizeLooks(saved), saveHero: 'wes', game, heroes }),
      heroModel: async () => ({ refs: [], textures: [], model: { textures: [] }, hd: false }),
      heroClip: async () => ({ clip: { frames: 10, fps: 30 }, from: null }),
      saveHeroLooks: async value => { looks = JSON.parse(JSON.stringify(value)); },
      heroClose: async () => {},
      heroPresetCopy: async text => { calls.push(['copy', text]); clipboard = text; return true; },
      heroPresetPaste: async () => clipboard,
      heroPresetSave: async (text, name) => { calls.push(['save', text, name]); return `${name} colours.json`; },
      heroPresetOpen: async () => file,
    },
  };
  const viewer = { setModel() {}, setClip() {}, setPaused() {}, setFrame() {}, setTexels() {}, dispose() {} };
  const context = vm.createContext({ document, window, console, requestAnimationFrame: callback => callback(0),
    setTimeout: callback => { callback(); return 0; }, clearTimeout() {}, Uint8ClampedArray, Promise });
  context.createViewer = () => viewer;
  vm.runInContext(source.replace(/^import \{ createViewer \} from .*$/m, ''), context);
  await window.coloCustomize.show();
  await settle();
  const $ = id => document.getElementById(id);
  return { $, calls, saved: () => looks, shownHero: () => $('customize-name').textContent };
}

test('Copy puts the shown hero\'s colours on the clipboard, and Paste brings them back in', async () => {
  const one = await page({ saved: { colors: { wes: { coat: '#8c1c24' } } } });
  one.$('customize-copy').click();
  await settle();
  const [[, text]] = one.calls;
  assert.deepEqual(colors.readPreset(text), { heroes: { wes: { coat: '#8c1c24' } } });
  assert.match(one.$('customize-share-note').textContent, /Copied Wes's colours/);

  // someone else's launcher, showing Wes with no colours of his own, pastes them
  const other = await page({ clipboard: text });
  other.$('customize-paste').click();
  await settle();
  assert.deepEqual(other.saved().colors.wes, { coat: '#8c1c24' });
  assert.equal(other.$('customize-share-note').textContent, 'Wes now has the shared colours.');
});

test('Save file names the file after the hero; Open file takes another hero\'s colours and shows that hero', async () => {
  const one = await page({ saved: { shown: 'may', colors: { may: { skin: '#704030' } } } });
  one.$('customize-export').click();
  await settle();
  const [[kind, text, name]] = one.calls;
  assert.equal(kind, 'save');
  assert.equal(name, 'May');
  assert.deepEqual(colors.readPreset(text).heroes, { may: { skin: '#704030' } });
  assert.match(text, /\n/, 'a file is pretty-printed');
  assert.equal(one.$('customize-share-note').textContent, 'Saved May\'s colours as May colours.json.');

  const other = await page({ file: text });
  assert.equal(other.shownHero(), 'Wes');
  other.$('customize-import').click();
  await settle();
  assert.equal(other.shownHero(), 'May');
  assert.deepEqual(other.saved().colors.may, { skin: '#704030' });
  assert.equal(other.$('customize-share-note').textContent, 'May now has the shared colours.');
});

test('Michael\'s colours opened in Colosseum are kept for XD, and XD shows him in them', async () => {
  const text = colors.presetText({ michael: { skin: '#5a3a2a' } });
  const colo = await page({ file: text });
  colo.$('customize-import').click();
  await settle();
  assert.equal(colo.shownHero(), 'Wes');
  assert.deepEqual(colo.saved().colors.michael, { skin: '#5a3a2a' });
  assert.match(colo.$('customize-share-note').textContent, /^Michael isn't in this game: the colours are kept for the other one\.$/);

  const xd = await page({ game: 'xd', file: text });
  xd.$('customize-import').click();
  await settle();
  assert.equal(xd.shownHero(), 'Michael');
});

test('a paste that isn\'t a preset changes nothing and says why; a cancelled file dialog changes nothing', async () => {
  const one = await page({ clipboard: 'my favourite colours', saved: { colors: { wes: { coat: '#8c1c24' } } } });
  one.$('customize-paste').click();
  await settle();
  assert.match(one.$('customize-share-note').textContent, /isn't a hero colour preset/);
  assert.notEqual(one.$('customize-share-note').hidden, true);
  one.$('customize-import').click();
  await settle();
  assert.match(one.$('customize-share-note').textContent, /isn't a hero colour preset/);
  assert.deepEqual(one.saved()?.colors.wes ?? { coat: '#8c1c24' }, { coat: '#8c1c24' });
});
