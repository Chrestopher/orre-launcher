'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('the party renders before sprites, follows a save during loading, and ignores old game sprites', async () => {
  const nodes = new Map();
  const element = () => ({
    children: [], classList: { toggle() {}, add() {} }, addEventListener() {}, setAttribute() {},
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; }
  });
  const getElementById = id => {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  };
  let game = 'colosseum', slot = 1, level = 20, changed, extraRequests = 0;
  const page = () => ({ game, slot, model: { party: [{ species: 197, area: 'party', slot: 0, level }], boxes: [] } });
  const first = Promise.withResolvers(), sprites = [];
  const window = { colo: {
    pokemonPage: async () => first.promise,
    pokemonSpecies: () => { const request = Promise.withResolvers(); sprites.push(request); return request.promise; },
    battleData: async () => { extraRequests++; }, pokedex: async () => { extraRequests++; },
    ecardState: async () => ({ cards: [] }), shadowtradeSync: async () => {},
    onlineTrade: async () => null, localTrade: async () => null,
    onPokemonChanged: callback => { changed = callback; }, onLocalTrades() {}, onOnlineTrades() {},
    onShadowtrade() {}, onShadowtradeWaiting() {}
  } };
  const filename = path.resolve(__dirname, '../src/pokemon-page.js');
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { document: { getElementById, createElement: element }, window }, { filename });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const title = () => getElementById('pokemon-grid').children[0].title;
  window.coloPokemon.show();
  await tick();
  const old = page();
  window.colo.pokemonPage = async () => page();
  level = 21;
  changed();
  first.resolve(old);
  await tick();
  assert.match(title(), /level 21/);
  assert.equal(sprites.length, 1);
  game = 'xd';
  window.coloPokemon.resetDex();
  await tick();
  sprites[1].resolve([{ id: 197, name: 'Umbreon' }]);
  await tick();
  sprites[0].resolve([{ id: 197, name: 'Outdated' }]);
  await tick();
  level = 22;
  changed();
  await tick();
  assert.match(title(), /^Umbreon, level 22/);
  assert.equal(sprites.length, 2);

  // An external save while the tab is hidden doesn't send a launcher event.
  window.coloPokemon.hide();
  level = 23;
  const sync = Promise.withResolvers();
  window.colo.shadowtradeSync = () => sync.promise;
  window.coloPokemon.show();
  await tick();
  assert.match(title(), /^Umbreon, level 23/, 'check the save on entry before trade sync finishes');
  assert.equal(sprites.length, 2, 'reuse the sprites when only the save changed');
  sync.resolve();
  await tick();

  slot = 2;
  changed();
  await tick();
  assert.equal(sprites.length, 3, 'another save slot has its own pack registry');
  sprites[2].resolve([{ id: 197, name: 'Umbreon' }]);
  await tick();
  assert.equal(extraRequests, 0);
});
