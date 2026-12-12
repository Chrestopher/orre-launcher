'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const gx = require('../src/gx-texture');
const packs = require('../src/pokemon-packs');
const hdSprites = require('../src/hd-sprites');
const lookup = require('../src/texture-pack-lookup');
const { png } = require('../src/pokedex');

const header = (width, height) => { const out = Buffer.alloc(0x80); out.writeUInt16BE(width, 0); out.writeUInt16BE(height, 2); out[0x0b] = 0x45; out.writeUInt32BE(0x80, 0x28); return out; };
const HEADERS = { face: header(42, 84), body: header(64, 64) };
// a picture whose left half is red and right half blue, so a mirror shows
function picture(size, alpha = 255) {
  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) rgba.set(i % size < size / 2 ? [255, 0, 0, alpha] : [0, 0, 255, alpha], i * 4);
  return png(size, size, rgba);
}
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hd-sprites-'));

test('a sprite from a picture at least twice its size is HD in the file compile makes, at a whole multiple of its size', () => {
  const face = packs.spriteFile('face', HEADERS.face, picture(128), null, packs.threeDsFace);
  const body = packs.spriteFile('body', HEADERS.body, picture(128));
  const small = packs.spriteFile('face', HEADERS.face, picture(48));
  const bytes = packs.compile({ forms: [{ id: 37, form: 1, model: Buffer.alloc(0x100), face, body, displayName: 'ALOLA VULPIX' },
    { id: 38, form: 1, model: Buffer.alloc(0x100), face: small }] });
  const sprites = packs.hdSprites(bytes);
  assert.deepEqual(sprites.map(each => [each.kind, each.width, each.height, each.scale]), [['face', 42, 84, 3], ['body', 64, 64, 2]]);
  assert.deepEqual(sprites[0].data, face.subarray(0x80));
  const image = sprites[0].image();
  assert.deepEqual([image.width, image.height], [126, 252]);
  // the face's reader (mirrored) is the HD image's too: blue on the left now, in the normal face and the shiny one below
  assert.deepEqual([...image.rgba.subarray(0, 4)], [0, 0, 255, 255]);
  assert.deepEqual([...image.rgba.subarray((126 * 251 + 125) * 4, (126 * 251 + 125) * 4 + 4)], [255, 0, 0, 255]);
  assert.deepEqual([sprites[1].image().width, sprites[1].image().height], [128, 128]);
  // a file made without them has none
  assert.deepEqual(packs.hdSprites(packs.compile({ forms: [] })), []);
});

test('XD\'s face texels are the game\'s: RGB5A3, clear outside each square\'s circle', () => {
  const face = packs.spriteFile('face', HEADERS.face, picture(42));
  const data = face.subarray(0x80), texels = hdSprites.xdTexels(data, 42, 84);
  assert.equal(texels.length, gx.textureSize(5, 42, 84));
  const rgba = gx.decode(5, 42, 84, texels), at = (x, y) => [...rgba.subarray((y * 42 + x) * 4, (y * 42 + x) * 4 + 4)];
  assert.deepEqual(at(0, 0), [0, 0, 0, 0]);            // a corner of the normal face
  assert.deepEqual(at(41, 42), [0, 0, 0, 0]);          // and of the shiny one
  assert.deepEqual(at(5, 21), [255, 0, 0, 255]);       // inside: opaque, as it was
  assert.deepEqual(at(36, 63), [0, 0, 255, 255]);
  // half see-through: 3 bits of alpha and 4 of each colour
  const soft = hdSprites.xdTexels(packs.spriteFile('face', HEADERS.face, picture(42, 0x80)).subarray(0x80), 42, 84, false);
  assert.equal(soft.readUInt16BE(0), (0x80 >> 5) << 12 | 0xf << 8);
});

test('the names are the game\'s for each game, and XD has no body sprites', () => {
  const face = { kind: 'face', width: 42, height: 84, data: packs.spriteFile('face', HEADERS.face, picture(84)).subarray(0x80) };
  assert.equal(hdSprites.textureName(face, 'colosseum'), lookup.textureNames({ data: face.data, format: 6, width: 42, height: 84 })[0]);
  assert.match(hdSprites.textureName(face, 'xd'), /^tex1_42x84_[0-9a-f]{16}_5$/);
  assert.equal(hdSprites.textureName({ ...face, kind: 'body', width: 64, height: 64 }, 'xd'), null);
});

test('the folder keeps the file\'s images: made once, and an image of a sprite gone is removed', () => {
  const folder = temp();
  try {
    const one = packs.spriteFile('face', HEADERS.face, picture(128)), two = packs.spriteFile('body', HEADERS.body, picture(128));
    const sprites = packs.hdSprites(packs.compile({ forms: [{ id: 37, form: 1, model: Buffer.alloc(0x100), face: one, body: two }] }));
    assert.deepEqual(hdSprites.writeFolder(folder, sprites, 'colosseum'), { folder, written: 2, kept: 0, removed: 0 });
    const faceFile = `${hdSprites.textureName(sprites[0], 'colosseum')}.png`;
    const image = packs.decodePng(fs.readFileSync(path.join(folder, faceFile)));
    assert.deepEqual([image.width, image.height], [126, 252]);
    assert.deepEqual(hdSprites.writeFolder(folder, sprites, 'colosseum'), { folder, written: 0, kept: 2, removed: 0 });
    assert.deepEqual(hdSprites.writeFolder(folder, sprites.slice(0, 1), 'colosseum'), { folder, written: 0, kept: 1, removed: 1 });
    assert.deepEqual(fs.readdirSync(folder).filter(file => file.endsWith('.png')), [faceFile]);
    assert.deepEqual(hdSprites.writeFolder(folder, [], 'colosseum'), { folder: null, written: 0, kept: 0, removed: 1 });
    // XD's: the face only, round
    const xd = hdSprites.writeFolder(folder, sprites, 'xd');
    assert.deepEqual(xd, { folder, written: 1, kept: 0, removed: 0 });
    const round = packs.decodePng(fs.readFileSync(path.join(folder, `${hdSprites.textureName(sprites[0], 'xd')}.png`)));
    assert.equal(round.rgba[3], 0);
    assert.equal(round.rgba[(63 * 126 + 63) * 4 + 3], 255);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
