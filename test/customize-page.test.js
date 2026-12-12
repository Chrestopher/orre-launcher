'use strict';

// customize-page.js: an imported character whose model can't be shown (it doesn't stand on two feet) can still be removed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const colors = require('../src/hero-colors');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'customize-page.js'), 'utf8');

// Just enough of a page: elements that keep what's set on them and run their listeners.
function fakeDocument() {
  const byId = new Map();
  function element(id = null) {
    const listeners = new Map(), names = new Set();
    const node = {
      id, hidden: false, disabled: false, checked: false, textContent: '', value: '', max: '', title: '', children: [], dataset: {}, attributes: {},
      parentElement: null, style: { setProperty() {} },
      classList: { add: name => names.add(name), remove: name => names.delete(name), contains: name => names.has(name),
        toggle(name, on = !names.has(name)) { if (on) names.add(name); else names.delete(name); } },
      addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(callback); },
      dispatch(type, event = {}) { return Promise.all((listeners.get(type) || []).map(callback => callback({ target: node, preventDefault() {}, ...event }))); },
      setAttribute(name, value) { node.attributes[name] = String(value); },
      append(...items) { node.children.push(...items); },
      replaceChildren(...items) { node.children = items; },
      cloneNode: () => element(id), scrollIntoView() {},
      replaceWith(other) { byId.set(id, other); },
    };
    node.parentElement = { hidden: false };
    return node;
  }
  return { getElementById(id) { if (!byId.has(id)) byId.set(id, element(id)); return byId.get(id); }, createElement: () => element() };
}

const IMPORTED = { id: 'import:no-legs-abc123', label: 'No Legs', joints: 159, clips: [], triangles: 17226, bytes: 2 * 1048576, warnings: [] };
const TWO_FEET = 'This model doesn\'t stand on two feet: the game\'s moves are put on a character by its legs, and no leg with the mesh on it was found '
  + 'on each side of its body. Check that it stands upright, facing forward, and that each leg is weighted to its own bones (Mixamo rigs a model this way for free), then import it again.';

async function settle() { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); }

// The page showing the imported character, as the report's: every motion of it fails as the main process fails it.
async function page() {
  const document = fakeDocument(), removed = [];
  let imported = [IMPORTED];
  const looks = () => ({ ...colors.normalizeLooks({ shown: IMPORTED.id }), shown: IMPORTED.id, game: 'colosseum', saveHero: 'wes',
    heroes: colors.heroesFor('colosseum').filter(hero => !hero.imported).map(hero => hero.id).concat(imported.map(each => each.id)), imported });
  const window = {
    ColoHeroColors: colors,
    confirm: () => true,
    colo: {
      heroLooks: async () => looks(),
      saveHeroLooks: async () => {},
      heroClose: async () => {},
      heroModel: async () => ({ model: { textures: [] }, refs: [], textures: [], hd: 0 }),
      heroClip: async id => {
        if (id === IMPORTED.id) throw new Error(`Error invoking remote method 'hero-clip': Error: ${TWO_FEET}`);
        return { clip: null, from: null };
      },
      heroRemoveModel: async id => { removed.push(id); imported = imported.filter(each => each.id !== id); return true; },
    },
  };
  const context = vm.createContext({ document, window, console, requestAnimationFrame: callback => callback(0), Promise, setTimeout, clearTimeout });
  context.createViewer = () => ({ setModel() {}, setClip() {}, setPaused() {}, setFrame() {}, setTexels() {}, dispose() {} });
  vm.runInContext(source.replace(/^import \{ createViewer \} from .*$/m, ''), context);
  colors.setImported([IMPORTED]);
  await window.coloCustomize.show();
  await settle();
  return { $: id => document.getElementById(id), removed };
}

test('an imported character that doesn\'t stand on two feet says what to do, and Remove… removes it', async () => {
  try {
    const { $, removed } = await page();
    assert.equal($('customize-name').textContent, 'No Legs');
    assert.equal($('customize-status').hidden, false);
    assert.equal($('customize-status-text').textContent, `${TWO_FEET} Remove this one with Remove… below.`);
    assert.equal($('customize-retry').hidden, true, 'trying again can\'t make it stand');
    await $('customize-remove-model').dispatch('click');
    await settle();
    assert.deepEqual(removed, [IMPORTED.id]);
    assert.equal($('customize-import-note').textContent, 'Removed No Legs.');
    assert.equal($('customize-name').textContent, 'Wes');
  } finally { colors.setImported([]); }
});
