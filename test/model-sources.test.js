'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const sources = require('../src/model-sources');
const port = require('../src/port');

const ranges = { 4: [387, 493], 6: [494, 721], 7: [722, 807] };

test('Pokémon models start as the game\'s own, Generation 4 from whichever file there is, and 5 to 7 from the 3DS ROM', () => {
  assert.deepEqual(sources.normalize({}), { ownModels: 'original', gen4Models: 'auto', laterModels: '3ds' });
  // a choice that isn't one of a range's is its default
  assert.deepEqual(sources.normalize({ ownModels: 'gba', gen4Models: 'pbr', laterModels: 'pbr' }), { ownModels: 'original', gen4Models: 'pbr', laterModels: '3ds' });
});

test('Replace all models moves to Battle Revolution models of the game\'s own Pokémon, and is still written for older launchers', () => {
  assert.equal(sources.normalize({ pbrReplaceAll: true }).ownModels, 'pbr');
  // once chosen, the new setting wins over the old switch
  assert.equal(sources.normalize({ pbrReplaceAll: true, ownModels: '3ds' }).ownModels, '3ds');
  const moved = port.normalizeSettings({ pbrReplaceAll: true }, 'linux');
  assert.equal(moved.ownModels, 'pbr');
  assert.equal(moved.pbrReplaceAll, true);
  assert.equal(port.normalizeSettings({ ownModels: '3ds' }, 'linux').pbrReplaceAll, false);
  assert.equal(port.normalizeSettings({}, 'linux').pbrReplaceAll, false);
});

test('Generation 4 on auto is Battle Revolution\'s with its disc, else the 3DS ROM\'s; a game that can\'t show other models keeps its own', () => {
  assert.equal(sources.resolve({}, { pbr: true, usum: true })[4], 'pbr');
  assert.equal(sources.resolve({}, { pbr: false, usum: true })[4], '3ds');
  assert.equal(sources.resolve({}, {})[4], 'pbr');
  assert.equal(sources.resolve({ gen4Models: '3ds' }, { pbr: true })[4], '3ds');
  assert.equal(sources.resolve({ gen4Models: 'substitute' }, { pbr: true })[4], 'substitute');
  assert.equal(sources.resolve({ ownModels: '3ds' }, { ownLooks: false }).own, 'original');
  const resolved = sources.resolve({ ownModels: '3ds', laterModels: 'substitute' }, { pbr: true });
  assert.deepEqual([1, 386, 387, 493, 494, 807].map(n => sources.sourceOf(resolved, n)), ['3ds', '3ds', 'pbr', 'pbr', 'substitute', 'substitute']);
});

test('each source makes the models of the ranges it\'s chosen for, among the generations on', () => {
  // everything from the 3DS ROM: the game's own, Generation 4 and 5 to 7
  const all3ds = sources.resolve({ ownModels: '3ds', gen4Models: '3ds' }, { usum: true });
  const numbers = sources.wanted(all3ds, '3ds', [4, 6, 7], ranges);
  assert.equal(numbers.length, 807);
  assert.deepEqual(sources.wanted(all3ds, 'pbr', [4, 6, 7], ranges), []);
  // Generation 4 and the game's own from Battle Revolution, the rest from the 3DS ROM
  const split = sources.resolve({ ownModels: 'pbr' }, { pbr: true, usum: true });
  assert.equal(sources.wanted(split, 'pbr', [4, 6], ranges).length, 386 + 107);
  assert.deepEqual(sources.wanted(split, '3ds', [4, 6], ranges), Array.from({ length: 228 }, (_, i) => 494 + i));
  // a generation that isn't on has none made
  assert.deepEqual(sources.wanted(split, '3ds', [4], ranges), []);
});
