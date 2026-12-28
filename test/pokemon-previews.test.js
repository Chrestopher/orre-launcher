'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { EventEmitter } = require('node:events');
const v8 = require('node:v8');
const lookup = require('../src/texture-pack-lookup');

// Run the launcher's IPC handlers without Electron, real saves or a game disc.
function launcher(t, overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pokemon-previews-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const filename = path.resolve(__dirname, '../src/main.js'), local = createRequire(filename);
  const handlers = {}, worker = new EventEmitter();
  const modules = {
    electron: {
      ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
      protocol: { registerSchemesAsPrivileged() {} },
      app: { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true,
        getPath: () => root, on() {}, whenReady: () => ({ then() {} }) }
    },
    'node:worker_threads': { Worker: class { constructor() { return worker; } } },
    './port': { ...local('./port'), validateRom: rom => rom, pbrModelsScript: () => filename, usumModelsScript: () => filename },
    ...overrides
  };
  const context = vm.createContext({
    require: id => modules[id] || local(id), __dirname: path.dirname(filename), Buffer, setTimeout, setInterval,
    process: new Proxy(process, { get: (target, key) => key === 'on' ? () => {} : target[key] }),
    setImmediate() {}, // skip warming the player's memory cards
    configForTest: { game: 'colosseum', rom: filename, repo: root, pbrDisc: filename, usumRom: filename,
      settings: { generationPokemon: [4, 6], gen4Models: 'pbr', laterModels: '3ds' } }
  });
  vm.runInContext(fs.readFileSync(filename, 'utf8') + '\nconfig = configForTest; registerHandlers();', context, { filename });
  return { root, handlers, worker, context };
}

test('the trade and import species list keeps all six base stats for disc and pack Pokémon', t => {
  const { handlers, context } = launcher(t);
  const umbreon = [95, 65, 110, 60, 130, 65], custom = [55, 40, 34, 32, 30, 34];
  context.saveSpecies = () => ({
    species: [{ id: 197, name: 'Umbreon', stats: umbreon }],
    packs: [{ speciesId: 252, name: 'Moonfang', stats: custom }]
  });
  const list = handlers['pokemon-species']();
  assert.deepEqual(list.find(entry => entry.id === 197).stats, umbreon);
  assert.deepEqual(list.find(entry => entry.id === 252).stats, custom);
});

for (const [source, convert] of [['3DS', 'makeUsumModels'], ['Battle Revolution', 'makePbrModels']]) {
  test(`a stopped ${source} conversion keeps completed models, even if the startup preview arrives late`, async t => {
    const preview = () => ({ built: {}, fromGenerations: { pokemon: [{ doll: !fs.existsSync(model) }], problems: [] } });
    const { context, root, worker } = launcher(t, {
      './generations': { ...require('../src/generations'), build: () => ({}) },
      './pokemon-packs': { ...require('../src/pokemon-packs'), readGameTables: () => ({}), packTables: () => ({}),
        generationPokemon: () => preview().fromGenerations }
    });
    const model = path.join(root, 'model.pkx');
    context.pbrDiscProblem = context.usumRomProblem = () => '';
    context.usumWanted = context.pbrWanted = () => [403, 404];
    context.requireRepo = () => root;
    context.ensureBuildTools = async () => {};
    context.runToolScript = async () => {
      fs.writeFileSync(model, Buffer.alloc(0x140));
      throw new Error('Conversion stopped');
    };
    const doll = () => context.readPokemonPacks(context.configForTest.rom, undefined, { preview: 'save', respectBinary: false }).generationPokemon[0].doll;
    context.preloadPokemon();
    const stale = v8.serialize(preview());
    assert.equal(doll(), true);
    await assert.rejects(context[convert](), /Conversion stopped/);
    worker.emit('message', { preview: stale });
    assert.equal(doll(), false);
  });
}

test('reopening Edit Pokémon finds added and removed HD sprites in an existing custom folder', t => {
  const texture = { data: Buffer.alloc(32), width: 8, height: 8, format: 14 };
  const pikachu = { id: 25, national: 25, name: 'Pikachu', sprite: 'disc' };
  const { context, root } = launcher(t, {
    './pokedex': { ...require('../src/pokedex'), create: () => ({ list: () => [pikachu], spriteTexture: () => texture }) }
  });
  context.teamDiscReady = () => false;
  context.configForTest.game = 'xd';
  context.cardDirectory = () => root;
  const folder = path.join(root, 'custom-textures', 'nested');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'tex1_other.png'), '');
  const file = path.join(folder, lookup.textureNames(texture)[0] + '.png');
  const sprite = () => context.saveEditCatalog('xd').dex.find(entry => entry.id === 25).sprite;
  assert.equal(sprite(), 'disc');
  const stamp = context.pokemonPackStamp('xd', true);
  fs.writeFileSync(file, '');
  assert.equal(context.pokemonPackStamp('xd', false), stamp, 'live updates do not scan the folder');
  assert.equal(sprite(), 'colo-texture://sprite/25');
  const added = context.pokemonPackStamp('xd', false);
  assert.notEqual(added, stamp, 'the Pokémon page learns about changes found by the editor');
  fs.unlinkSync(file);
  assert.equal(sprite(), 'disc');
  const removed = context.pokemonPackStamp('xd', false);
  fs.writeFileSync(file, '');
  assert.notEqual(context.pokemonPackStamp('xd', true), removed, 'explicit refresh checks for new textures');
});

test('a custom texture takes priority until removed, without reindexing the downloaded pack', t => {
  let scans = 0;
  const { root, context } = launcher(t, {
    './texture-pack-lookup': { ...lookup, indexFolders(folders) {
      if (folders.includes(pack)) scans++;
      return lookup.indexFolders(folders);
    } }
  });
  const pack = path.join(root, 'downloaded'), custom = path.join(root, 'custom-textures');
  context.pbrTextureFolder = () => pack;
  for (const dir of [pack, custom]) fs.mkdirSync(dir);
  const file = dir => path.join(dir, 'tex1_sprite.png');
  const sprite = () => {
    context.withHdSprites('disc', [], false);
    return context.pokedexTextureIndex().get('tex1_sprite');
  };
  fs.writeFileSync(file(pack), '');
  assert.equal(sprite(), file(pack));
  fs.writeFileSync(file(custom), '');
  assert.equal(sprite(), file(custom));
  fs.unlinkSync(file(custom));
  assert.equal(sprite(), file(pack));
  assert.equal(scans, 1);
});
