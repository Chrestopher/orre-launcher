'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mechanics = require('../src/mechanics');

test('each generation\'s rules are a preset of the mechanics up to it; Colosseum\'s have none', () => {
  assert.deepEqual(mechanics.preset(3), []);
  assert.deepEqual(mechanics.preset(4), ['physicalSpecialSplit', 'sandstormRockSpecialDefense']);
  const six = mechanics.preset(6);
  assert.equal(six.length, mechanics.MECHANICS.filter(each => each.generation <= 6).length);
  assert.ok(!six.includes('zMoves') && six.includes('megaEvolution'));
  assert.equal(mechanics.preset(7).length, mechanics.MECHANICS.filter(each => each.generation <= 7).length);
  assert.ok(mechanics.preset(7).includes('zMoves') && mechanics.preset(7).includes('burn'));
  assert.ok(six.includes('gen6Types') && six.includes('damage') && six.includes('hiddenAbilities'));
});

test('a player\'s changes go on top of the preset, and come back as the same changes', () => {
  const chosen = mechanics.choose(6, { criticalHits: false, bogus: true, sleep: 'no' });
  assert.ok(!chosen.includes('criticalHits') && chosen.includes('sleep'));
  assert.deepEqual(mechanics.changesFrom(6, chosen), { criticalHits: false });
  // the engine's need rules of generation 4 or later; the launcher's don't
  assert.deepEqual(mechanics.choose(3, { criticalHits: true, gen6Types: true, physicalSpecialSplit: true }), ['physicalSpecialSplit', 'gen6Types']);
  assert.deepEqual(mechanics.choose(4, { damage: true }), ['physicalSpecialSplit', 'sandstormRockSpecialDefense', 'damage']);
});

test('the game\'s features are a bit for each of its mechanics, as host/mechanics.h numbers them', () => {
  assert.equal(mechanics.features(mechanics.preset(6)), 0x1FFFF);   /* (Z-Moves, generation 7's, in no preset) */
  assert.equal(mechanics.features(['zMoves']), 1 << 17);
  assert.equal(mechanics.features(['physicalSpecialSplit', 'gen6Types', 'gen6Stats']), 1);
  const bits = mechanics.MECHANICS.filter(each => each.bit !== undefined).map(each => each.bit);
  assert.equal(new Set(bits).size, bits.length);
});

test('Dynamic Speed uses its own bit and leaves all existing presets unchanged', () => {
  const settings = require('../src/port').normalizeSettings;
  const formats = require('../src/formats');
  assert.equal(mechanics.features(mechanics.preset(7)), 0x1ffffff);
  assert.equal(mechanics.features(['dynamicSpeed']), 1 << 27);
  for (const battleRules of mechanics.GENERATIONS) {
    const changes = { dynamicSpeed: true };
    const chosen = settings({ battleRules, mechanicChanges: changes });
    const base = mechanics.preset(battleRules);
    assert.ok(!base.includes('dynamicSpeed'));
    assert.equal(mechanics.features(chosen.mechanics) ^ mechanics.features(base), battleRules >= 4 ? 1 << 27 : 0);
    assert.deepEqual(chosen.mechanicChanges, battleRules >= 4 ? changes : {});
    assert.deepEqual(settings(JSON.parse(JSON.stringify(chosen))).mechanics, chosen.mechanics);
    assert.deepEqual(formats.chosenMechanics({ battleRules, mechanics: changes }), chosen.mechanics);
  }
});
