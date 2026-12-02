'use strict';

// Makes src/generations/megas.json and the Mega Stones' rows of src/generations/gen6-items.json from the game's
// host/gen6_megas.h (its tools/gen6/make_megas.js, from Pokémon Showdown's generation 6 data): every Mega Evolution and
// Primal Reversion, with the item it needs (or Rayquaza's Dragon Ascent), its form's number in the 3DS games (as the
// converted models are numbered, forms/forms.json), its base stats, types, ability and weight; and each Mega Stone and
// orb as an item a Pokémon can hold (its number, name and the description the game shows).
//
// usage: node megas.js GAME_DIR
const fs = require('node:fs');
const path = require('node:path');

const TYPES = ['Normal', 'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel', '???', 'Fire', 'Water',
  'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark', 'Fairy'];
// (the small words lower case past the first, as Showdown names them: Guardian of Alola, Light That Burns the Sky)
const title = text => text.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\bX\b|\bY\b/gi, c => c.toUpperCase())
  .replace(/ (Of|The) /g, (_, w) => ` ${w.toLowerCase()} `);

function read(game) {
  const text = fs.readFileSync(path.join(game, 'host', 'gen6_megas.h'), 'utf8');
  const forms = [];
  for (const [, national, item, form, primal, stats, types, ability, weight, name, note] of
    text.matchAll(/\{ (\d+), (0x[0-9A-F]+), (\d+), (\d), \{ ([\d, ]+) \}, \{ (\d+, \d+) \}, (\d+), (\d+), "([^"]+)" \},\s*\/\* (.*?) \*\//g)) {
    const [t1, t2] = types.split(', ').map(Number);
    forms.push({ national: Number(national), item: Number(item) || null, move: Number(item) ? null : 'Dragon Ascent', form: Number(form),
      primal: primal === '1', name: title(name), showdown: note.split(', ')[0], stats: stats.split(', ').map(Number),
      types: [...new Set([TYPES[t1], TYPES[t2]])], ability: note.split(', ')[2], abilityId: Number(ability), weight: Number(weight) / 10 });
  }
  const items = [];
  const texts = new Map();
  for (const [, index, value] of text.matchAll(/\{ 0x500 \+ G6_MEGA_ROW \+ (\d+), "((?:[^"\\]|\\.)*)" \}/g)) texts.set(Number(index), value);
  let i = 0;
  for (const [, number, name] of text.matchAll(/\{ (0x[0-9A-F]+), G6_MEGA_ROW \+ \d+, G6_HOLD_\w+,[^}]*\},\s*\/\* (.*?) \*\//g)) {
    const id = Number(number), doc = texts.get(i++);
    const forWhom = forms.filter(f => f.item === id).map(f => f.national);
    items.push({ id, name, doc: doc.replace(/\{00\}/g, ' ').replace(/’/g, '\'').replace(/\s+/g, ' ').trim(), megaStone: forWhom[0] });
  }
  if (!forms.length || !items.length) throw new Error('host/gen6_megas.h has no Mega Evolutions.');
  // the Z-Crystals (host/gen6_zmoves.h, its tools/gen6/make_zmoves.js): after the Mega Stones
  const z = fs.readFileSync(path.join(game, 'host', 'gen6_zmoves.h'), 'utf8');
  const zTexts = new Map();
  for (const [, index, value] of z.matchAll(/\{ 0x500 \+ G6_Z_ROW \+ (\d+), "((?:[^"\\]|\\.)*)" \}/g)) zTexts.set(Number(index), value);
  const zNames = new Map();
  for (const [, index, value] of z.matchAll(/\{ M6Z_NAME \+ (\d+), "([^"]+)" \}/g)) zNames.set(Number(index), value);
  let k = 0;
  for (const [, number, type, name] of z.matchAll(/\{ (0x[0-9A-F]+), G6_Z_ROW \+ \d+, G6_HOLD_Z_CRYSTAL, (\d+),[^}]*\},\s*\/\* (.*?) \*\//g)) {
    const doc = zTexts.get(k);
    items.push({ id: Number(number), name, doc: doc.replace(/\{00\}/g, ' ').replace(/’/g, '\'').replace(/\s+/g, ' ').trim(),
      zCrystal: Number(type) === 0xff ? 'own' : TYPES[Number(type)], zMove: title(zNames.get(k)) });
    k++;
  }
  if (!k) throw new Error('host/gen6_zmoves.h has no Z-Crystals.');
  return { forms, items };
}

function main() {
  const game = process.argv[2];
  if (!game) throw new Error('usage: node megas.js GAME_DIR');
  const { forms, items } = read(game);
  const dir = path.join(__dirname, '..', '..', 'src', 'generations');
  fs.writeFileSync(path.join(dir, 'megas.json'), `${JSON.stringify({ generation: 6,
    source: 'the game port\'s host/gen6_megas.h (Pokémon Showdown\'s generation 6 data, MIT)', forms }, null, 2)}\n`);
  const file = path.join(dir, 'gen6-items.json'), data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.items = [...data.items.filter(item => !item.megaStone && !item.zCrystal), ...items];
  if (!/Mega Stones/.test(data.source)) data.source += '; the Mega Stones and the Red and Blue Orbs: the game port\'s host/gen6_megas.h';
  if (!/Z-Crystals/.test(data.source)) data.source += '; the Z-Crystals: host/gen6_zmoves.h';
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`${forms.length} forms, ${items.length} items (Mega Stones, orbs, Z-Crystals)`);
}

if (require.main === module) main();
module.exports = { read };
