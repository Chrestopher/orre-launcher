'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const colors = require('../src/hero-colors');
const bake = require('../src/hero-bake');
const story = require('../src/hero-story');
const hsd = require('../src/hsd-model');

function flat(width, height, rgb) {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) rgba.set([...rgb, 255], i * 4);
  return { width, height, rgba };
}

test('Rui and the motorcycle are Colosseum appearances, never playable or online trainers', () => {
  for (const id of ['rui', 'bike']) {
    const looks = colors.normalizeLooks({ shown: id, story: id, online: id, colors: { [id]: { [colors.hero(id).regions[0].id]: '#AABBCC' } } });
    assert.equal(looks.shown, id);
    assert.equal(looks.story, null);
    assert.equal(looks.online, null);
    assert.equal(colors.storyHero({ story: id }), null);
    assert.equal(colors.heroIn(id, 'xd'), null);
    assert.equal(bake.normalizeLook({ hero: id, colors: {} }), null);
    assert.equal(bake.onlineLook({ online: id }, 'red').hero, 'red');
    assert.deepEqual(colors.motionsOf(id).map(motion => motion.id), ['idle']);
  }
});

test('both appearance tabs expose English names, colour controls and presets', () => {
  assert.equal(colors.hero('rui').from, 'Pokémon Colosseum · Companion');
  assert.equal(colors.hero('bike').label, 'Motorcycle');
  assert.equal(colors.hero('bike').from, 'Pokémon Colosseum · Vehicle');
  assert.deepEqual(colors.hero('rui').regions.map(region => region.label),
    ['Jacket', 'Skirt', 'Pink trim', 'Top', 'Boots', 'Socks', 'Hair', 'Skin', 'Eyebrows', 'Eyes']);
  assert.deepEqual(colors.hero('bike').regions.map(region => region.label),
    ['Bodywork', 'Decals and flames', 'Seat and black trim', 'Tyres', 'Engine', 'Grilles', 'Exhausts', 'Light metal and details', 'Lights', 'Metallic reflections', 'Blue reflections']);
  assert.deepEqual(colors.hero('rui').presets.map(preset => preset.label), ['Ocean', 'Forest', 'Night']);
  assert.deepEqual(colors.hero('bike').presets.map(preset => preset.label), ['Ice', 'Shadow', 'Gold']);
});

test('Rui white mini-skirt is separate from the blue jacket and dark socks', () => {
  const texture = flat(256, 256, [0x38, 0x64, 0x7b]);
  for (let y = 16; y < 98; y++) for (let x = 158; x < 254; x++) texture.rgba.set([206, 219, 224, 255], (y * 256 + x) * 4);
  for (let y = 198; y < 220; y++) for (let x = 232; x < 252; x++) texture.rgba.set([30, 30, 45, 255], (y * 256 + x) * 4);
  const { textures: [sorted], refs } = colors.prepare('rui', [texture]);
  const ids = colors.hero('rui').regions.map(region => region.id);
  const skirt = sorted.mask.findIndex(region => ids[region] === 'skirt');
  const jacket = sorted.mask.findIndex(region => ids[region] === 'jacket');
  assert.ok(skirt >= 0 && jacket >= 0);
  assert.equal(ids[sorted.mask[55 * 256 + 190]], 'skirt');
  assert.equal(ids[sorted.mask[100 * 256 + 50]], 'jacket');
  assert.equal(ids[sorted.mask[205 * 256 + 240]], 'socks');
  const repainted = colors.recolor('rui', texture.rgba, sorted, refs, { skirt: '#dd2222' });
  assert.ok(repainted[skirt * 4] > repainted[skirt * 4 + 2]);
  assert.deepEqual([...repainted.subarray(jacket * 4, jacket * 4 + 4)], [...texture.rgba.subarray(jacket * 4, jacket * 4 + 4)]);
  assert.deepEqual([...colors.recolor('rui', texture.rgba, sorted, refs, {})], [...texture.rgba]);
});

test('motorcycle reflections can be repainted even on the small reflection textures', () => {
  const texture = flat(8, 8, [60, 60, 60]);
  const { textures: [sorted], refs } = colors.prepare('bike', [texture]);
  const region = colors.hero('bike').regions.findIndex(region => region.id === 'chrome');
  assert.ok(sorted.mask.every(value => value === region));
  const repainted = colors.recolor('bike', texture.rgba, sorted, refs, { chrome: '#ee3333' });
  assert.ok(repainted[0] > repainted[2]);
  assert.equal(repainted[3], 255);
  assert.deepEqual([...colors.recolor('bike', texture.rgba, sorted, refs, {})], [...texture.rgba]);
});

test('shared motorcycle models select disjoint textures for the vehicle and its riders', t => {
  const textures = Array.from({ length: 40 }, (_, index) => ({ index }));
  t.mock.method(hsd, 'parseModel', () => ({ textures }));
  for (const file of ['people_archive.fsys', 'world_map.fsys']) {
    const specs = ['bike', 'rui', 'wes'].map(id => story.STORY_MODELS.colosseum[id].find(model => model.file === file && model.entry === 0x0c6b0400));
    assert.ok(specs.every(Boolean));
    const sets = specs.map(spec => new Set(story.storyTextures({ pkx: Buffer.alloc(1), textureIndices: spec.textureIndices }).map(texture => texture.index)));
    for (let a = 0; a < sets.length; a++) for (let b = a + 1; b < sets.length; b++) {
      assert.ok([...sets[a]].every(index => !sets[b].has(index)));
    }
    assert.deepEqual([...sets[1]], [20, 21]);
  }
});
