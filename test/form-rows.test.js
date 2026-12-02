'use strict';
const test = require('node:test');
const assert = require('node:assert');
const formRows = require('../src/form-rows');
const gen6 = require('../src/generations/gen6.json');
const gen7 = require('../src/generations/gen7.json');

test('every form row of generation 6\'s file and generation 7\'s is listed, with its base', () => {
  const rows = [...Object.entries(gen6.species), ...Object.entries(gen7.species).filter(([n]) => Number(n) >= 10878)]
    .filter(([n, s]) => Number(n) >= 10000 && s.formOf);
  assert.strictEqual(formRows.ROWS.length, rows.length);
  for (const [n, s] of rows) {
    const each = formRows.formOfRow(Number(n) - 10000);
    assert.ok(each, `${s.name} is listed`);
    assert.strictEqual(each.national, s.formOf, s.name);
  }
  assert.deepStrictEqual(formRows.formOfRow(748), { file: 10748, national: 386, form: 1, row: 748, base: 410 });   // Deoxys: Hoenn's order
  assert.strictEqual(formRows.rowOf(410, 1), 748);
  assert.strictEqual(formRows.rowOf(672, 2), 764);   // Kyurem (646) Black
  assert.strictEqual(formRows.rowOf(410, 0), 0);
  assert.strictEqual(formRows.rowOf(1, 1), 0);
  // generation 7's: its bases 70 past their National Pokédex numbers (Lycanroc 745, Necrozma 800)
  assert.strictEqual(formRows.rowOf(815, 2), 879);
  assert.strictEqual(formRows.rowOf(870, 1), 884);
  assert.strictEqual(formRows.rowOf(744, 1), 886);   // Zygarde (718), generation 6's
});

function pokemon(game, species, variant) {
  const bytes = Buffer.alloc(game === 'xd' ? 0xc4 : 0x138);
  bytes.writeUInt16BE(species, 0);
  if (variant !== undefined) { const at = formRows.VARIANT_AT[game]; bytes[at] = 0x46; bytes[at + 1] = 0x56; bytes[at + 2] = variant; }
  return bytes;
}

test('a form is kept as its base and form, and read back as its row', () => {
  for (const [game, row, base] of [['colosseum', 753, 505], ['xd', 755, 507]]) {   // Rotom-Heat (479 + 26, XD 2 later)
    const bytes = pokemon(game, row);
    assert.ok(formRows.toStored(bytes, game));
    assert.strictEqual(bytes.readUInt16BE(0), base);
    const at = formRows.VARIANT_AT[game];
    assert.deepStrictEqual([...bytes.subarray(at, at + 3)], [0x46, 0x56, 1]);
    assert.ok(!formRows.toStored(bytes, game), 'kept already');
    assert.ok(formRows.toRow(bytes, game));
    assert.strictEqual(bytes.readUInt16BE(0), row);
    assert.deepStrictEqual([...bytes.subarray(at, at + 3)], [0, 0, 0]);
    assert.ok(!formRows.toRow(bytes, game), 'a row already');
  }
});

test('Deoxys (a Hoenn-ordered base) and a forced female model', () => {
  const bytes = pokemon('colosseum', 750, 0x80);   // Deoxys-Speed, its female model forced (not that it has one)
  formRows.toStored(bytes, 'colosseum');
  assert.strictEqual(bytes.readUInt16BE(0), 410);
  assert.strictEqual(bytes[0x137], 0x83);
  formRows.toRow(bytes, 'colosseum');
  assert.strictEqual(bytes.readUInt16BE(0), 750);
  assert.deepStrictEqual([...bytes.subarray(0x135, 0x138)], [0x46, 0x56, 0x80]);
});

test('looks that are no form with a row stay looks', () => {
  const vivillon = pokemon('colosseum', 692, 5);   // Vivillon's pattern
  assert.ok(!formRows.toRow(vivillon, 'colosseum'));
  assert.strictEqual(vivillon[0x137], 5);
  const plain = pokemon('colosseum', 410, 0);   // Deoxys, its plain model forced
  assert.ok(!formRows.toRow(plain, 'colosseum'));
  assert.ok(!formRows.toStored(pokemon('colosseum', 6), 'colosseum'));
  assert.ok(!formRows.toRow(pokemon('colosseum', 410), 'colosseum'), 'no variant: the base itself');
});

test('the FROW chunk lists only the rows loaded', () => {
  const pokemonPacks = require('../src/pokemon-packs');
  assert.deepStrictEqual(formRows.chunkEntries(new Set([748, 505, 773, 746])), [{ row: 748, base: 410, form: 1 }, { row: 773, base: 746, form: 1 }]);
  const file = pokemonPacks.compile({ pokemon: [], rules: null });
  assert.ok(!file.includes(Buffer.from('FROW')));
});
