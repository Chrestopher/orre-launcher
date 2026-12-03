'use strict';

// An imported character's game files, made from Wes's models on a Colosseum disc (COLO_TEST_ROM; skipped without one).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const hsd = require('../src/hsd-model');
const field = require('../src/hero-field');
const importedHero = require('../src/imported-hero');
const modelImport = require('../src/model-import');

const rom = process.env.COLO_TEST_ROM || '';
const glbFile = process.env.COLO_TEST_GLB || '';   // a rigged character .glb with PNG textures
const ready = fs.existsSync(rom) && fs.existsSync(glbFile);

function wesModels() {
  const { Disc } = require('../src/disc'), fsys = require('../src/fsys'), disc = new Disc(rom);
  try {
    const entry = ({ file, entry: id }) => { const all = fsys.entries(disc.file(file)); return Buffer.from((id === undefined ? all[0] : all.find(e => e.id === id)).data()); };
    return { wesField: entry(importedHero.WES_FIELD), wesBattle: entry(importedHero.WES_BATTLE) };
  } finally { disc.close(); }
}

test('a character plays Wes\'s field and battle clips, at his clip indices, with his battle slots on its own joints', { skip: !ready }, () => {
  const { decodePng } = require('../src/pokemon-packs');
  const decodeImage = bytes => { const i = decodePng(Buffer.from(bytes), { maxSide: 8192 }); return { width: i.width, height: i.height, rgba: i.rgba }; };
  const glb = fs.readFileSync(glbFile), { pkx } = modelImport.convert(glb, { decodeImage });
  const remake = still => modelImport.convert(glb, { decodeImage, still, weights: importedHero.GAME_WEIGHTS }).pkx;
  const { wesField, wesBattle } = wesModels();
  const fieldModel = hsd.parseModel(field.asPkx(importedHero.buildFieldModel(pkx, wesField, { remake })));
  assert.deepEqual(fieldModel.animations, hsd.parseModel(field.asPkx(wesField)).animations);
  assert.ok(fieldModel.shapes.length <= 120, `${fieldModel.shapes.length} meshes`);
  const battle = importedHero.buildBattleModel(pkx, wesBattle, { remake }), battleModel = hsd.parseModel(battle), wes = hsd.parseModel(wesBattle);
  assert.equal(battleModel.animations.length, wes.animations.length);
  assert.deepEqual(battleModel.motions, wes.motions);
  assert.equal(battleModel.blink, -1);
  assert.equal(battle.readUInt32BE(0x10), 5);
  const slots = 0x40 + Math.ceil(battle.readUInt32BE(0) / 32) * 32;
  for (let i = 0; i < battle.readUInt32BE(8); i++) for (let k = 0; k < 16; k++) {
    const joint = battle.readInt32BE(slots + i * 0xd0 + 0x4c + k * 4);
    assert.ok(joint === -1 || (joint >= 2 && joint < battleModel.joints.length), `slot ${i} joint ${joint}`);
  }
});
