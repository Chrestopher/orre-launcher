'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const keepRoms = require('../src/keep-roms');

function folder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'colo keep roms-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

// A file of `size` bytes with `header` at its start.
function write(file, header = Buffer.alloc(0), size = header.length) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const data = Buffer.alloc(Math.max(size, header.length));
  header.copy(data);
  fs.writeFileSync(file, data);
  return file;
}

const BIG = 256 * 1024;

test('discs and ROMs are told by their extension, whatever its case', t => {
  const root = folder(t);
  for (const name of ['Colosseum.iso', 'XD.GCM', 'PBR.rvz', 'Emerald.gba', 'Platinum.nds', 'Ultra Moon.3ds', 'game.cia', 'red.gb'])
    assert.equal(keepRoms.isRom(write(path.join(root, name), Buffer.from('x'))), true, name);
  for (const name of ['notes.txt', 'game.o', 'pack.zip', 'card.gci'])
    assert.equal(keepRoms.isRom(write(path.join(root, name), Buffer.from('x'))), false, name);
});

test('a disc or ROM under another name is told by how it starts', t => {
  const root = folder(t);
  const header = (offset, bytes) => { const data = Buffer.alloc(0x200); Buffer.from(bytes).copy(data, offset); return data; };
  const gamecube = header(0x1c, [0xc2, 0x33, 0x9f, 0x3d]);
  const wii = header(0x18, [0x5d, 0x1c, 0x9e, 0xa3]);
  const gba = header(0x04, [0x24, 0xff, 0xae, 0x51, 0x69, 0x9a, 0xa2, 0x21]); gba[0xb2] = 0x96;
  const ds = header(0xc0, [0x24, 0xff, 0xae, 0x51, 0x69, 0x9a, 0xa2, 0x21]);
  const threeDs = header(0x100, [...Buffer.from('NCSD')]);
  const gcz = header(0, [0x01, 0xc0, 0x0b, 0xb1]);
  const [ciso, wbfs, rvz, wia] = ['CISO', 'WBFS', 'RVZ\x01', 'WIA\x01'].map(magic => header(0, [...Buffer.from(magic, 'latin1')]));
  for (const [name, data] of Object.entries({ gamecube, wii, gba, ds, threeDs, gcz, ciso, wbfs, rvz, wia }))
    assert.equal(keepRoms.isRom(write(path.join(root, `${name}.bin`), data, BIG)), true, name);
  assert.equal(keepRoms.isRom(write(path.join(root, 'zeros.bin'), Buffer.alloc(0), BIG)), false);
  // Small files aren't read.
  assert.equal(keepRoms.isRom(write(path.join(root, 'small.bin'), gamecube)), false);
});

test('a link is never a disc: removing it leaves what it points at', { skip: process.platform === 'win32' }, t => {
  const root = folder(t);
  const disc = write(path.join(root, 'elsewhere', 'Colosseum.iso'), Buffer.from('disc'));
  fs.symlinkSync(disc, path.join(root, 'link.iso'));
  assert.equal(keepRoms.isRom(path.join(root, 'link.iso')), false);
});

test('removing a folder leaves every disc and ROM where it was, with the folders that hold one', async t => {
  const root = folder(t);
  const target = path.join(root, 'old version');
  const disc = write(path.join(target, 'Colosseum.iso'), Buffer.from('disc'));
  const pak = write(path.join(target, 'roms', 'gba', 'Emerald.GBA'), Buffer.from('pak'));
  write(path.join(target, 'build', 'game.o'), Buffer.from('object'));
  write(path.join(target, 'roms', 'readme.txt'), Buffer.from('notes'));
  write(path.join(target, 'empty', 'deep', 'file'), Buffer.from('x'));
  const { gone, kept } = await keepRoms.removeKeepingRoms(target);
  assert.equal(gone, false);
  assert.deepEqual(kept.sort(), [disc, pak].sort());
  assert.equal(fs.readFileSync(disc, 'utf8'), 'disc');
  assert.equal(fs.readFileSync(pak, 'utf8'), 'pak');
  assert.deepEqual(fs.readdirSync(target).sort(), ['Colosseum.iso', 'roms']);
  assert.deepEqual(fs.readdirSync(path.join(target, 'roms')), ['gba']);
});

test('the files and folders the player chose stay too, whatever they are', async t => {
  const root = folder(t);
  const target = path.join(root, 'build');
  const bios = write(path.join(target, 'gba_bios.bin'), Buffer.from('bios'));
  const cards = path.join(target, 'cards');
  write(path.join(cards, 'card-1.raw'), Buffer.from('card'));
  write(path.join(target, 'game.o'), Buffer.from('object'));
  const { gone, kept } = await keepRoms.removeKeepingRoms(target, { keep: [bios, cards, null] });
  assert.equal(gone, false);
  assert.deepEqual(kept.sort(), [bios, cards].sort());
  assert.deepEqual(fs.readdirSync(target).sort(), ['cards', 'gba_bios.bin']);
  assert.equal(fs.readFileSync(path.join(cards, 'card-1.raw'), 'utf8'), 'card');
});

test('a folder without a disc or ROM goes whole, and a link in it is removed without following it', async t => {
  const root = folder(t);
  const target = path.join(root, 'old');
  const outside = write(path.join(root, 'outside', 'Colosseum.iso'), Buffer.from('disc'));
  write(path.join(target, 'a', 'b.txt'), Buffer.from('x'));
  fs.symlinkSync(path.dirname(outside), path.join(target, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.deepEqual(await keepRoms.removeKeepingRoms(target), { gone: true, kept: [] });
  assert.equal(fs.existsSync(target), false);
  assert.equal(fs.readFileSync(outside, 'utf8'), 'disc');
  assert.deepEqual(await keepRoms.removeKeepingRoms(target), { gone: true, kept: [] }, 'gone already');
});

test('removing stops partway when asked', async t => {
  const root = folder(t);
  write(path.join(root, 'old', 'a.txt'), Buffer.from('x'));
  assert.deepEqual(await keepRoms.removeKeepingRoms(path.join(root, 'old'), { shouldStop: () => true }), { gone: false, kept: [] });
  assert.equal(fs.existsSync(path.join(root, 'old', 'a.txt')), true);
});

test('discs and ROMs carry to the same places in a new folder, never over a file there', t => {
  const root = folder(t);
  const from = path.join(root, 'build.previous'), to = path.join(root, 'build');
  write(path.join(from, 'Colosseum.iso'), Buffer.from('disc'));
  write(path.join(from, 'gba', 'Emerald.gba'), Buffer.from('pak'));
  write(path.join(from, 'game.exe'), Buffer.from('old game'));
  write(path.join(to, 'gba', 'Emerald.gba'), Buffer.from('the new one'));
  const moved = keepRoms.carryRoms(from, to);
  assert.deepEqual(moved, [{ from: path.join(from, 'Colosseum.iso'), to: path.join(to, 'Colosseum.iso') }]);
  assert.equal(fs.readFileSync(path.join(to, 'Colosseum.iso'), 'utf8'), 'disc');
  assert.equal(fs.readFileSync(path.join(to, 'gba', 'Emerald.gba'), 'utf8'), 'the new one');
  assert.equal(fs.readFileSync(path.join(from, 'gba', 'Emerald.gba'), 'utf8'), 'pak');
  assert.equal(fs.existsSync(path.join(to, 'game.exe')), false);
});

test('the Windows installer keeps the same extensions', () => {
  const script = fs.readFileSync(path.join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
  const listed = new Set([...script.matchAll(/\$2 == "(\.[a-z0-9]+)"/g)].map(match => match[1]));
  assert.deepEqual([...listed].sort(), [...keepRoms.ROM_EXTENSIONS].sort());
});
