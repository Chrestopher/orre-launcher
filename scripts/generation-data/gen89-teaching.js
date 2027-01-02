'use strict';

// node scripts/generation-data/gen89-teaching.js <PokeAPI data/v2/csv directory>
// https://github.com/PokeAPI/pokeapi/tree/master/data/v2/csv
// Only the moves in this rule. These are learners, not new items for the TM pocket.
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, '../../src/generations');
const dex = require(path.join(dir, 'gen7.json')).species;
const moves = new Map(require(path.join(dir, 'gen89-moves.json')).moves.map(m => [m.number, m.name]));
moves.set(595, 'Mystical Fire');
function* rows(file) {
  const data = fs.readFileSync(path.join(process.argv[2], file + '.csv'), 'utf8');
  for (const line of data.trimEnd().split(/\r?\n/).slice(1)) yield line.split(',');
}

const versions = new Set([...rows('version_groups')].filter(r => ['8', '9'].includes(r[2])).map(r => r[0]));
const tms = new Set();
for (const [number, version, , move] of rows('machines')) {
  if (version === '20' && Number(number) >= 100) continue; // Sword and Shield TRs
  if (versions.has(version)) tms.add(version + '/' + move);
}
const species = new Map(), byName = new Map();
for (const [id, name, national] of rows('pokemon')) {
  byName.set(name, id);
  if (id === national && dex[national]) species.set(id, Number(national));
}
const aliases = {
  'greninja-bond': 'greninja-battle-bond', 'meowstic-f': 'meowstic-female',
  'rockruff-dusk': 'rockruff-own-tempo', 'necrozma-dusk-mane': 'necrozma-dusk', 'necrozma-dawn-wings': 'necrozma-dawn'
};
for (const [index, entry] of Object.entries(dex)) {
  if (!entry.formOf) continue;
  const name = entry.name.toLowerCase().replace(/['%]/g, '');
  const id = byName.get(aliases[name] || name);
  if (!id) throw new Error('Unknown form ' + name);
  species.set(id, Number(index));
}
species.set(byName.get('zygarde-10-power-construct'), species.get(byName.get('zygarde-10')));
species.set(byName.get('zygarde-50-power-construct'), 718);

const egg = new Map(), tm = new Map();
function add(table, move, number) {
  if (!table.has(move)) table.set(move, new Set());
  table.get(move).add(number);
}
for (const [id, version, move, method] of rows('pokemon_moves')) {
  const name = moves.get(Number(move)), number = species.get(id);
  if (!name || !number || !versions.has(version)) continue;
  if (method === '2') add(egg, name, number);
  if (method === '4' && tms.has(version + '/' + move)) add(tm, name, number);
}
// Mt. Battle also teaches the Egg Moves of earlier stages, including branched evolutions.
for (const [move, family] of egg)
  for (const n of family)
    for (const { into } of dex[n].evolutions || []) if (dex[into]) add(egg, move, into);

function section(table) {
  return [...table].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([name, list]) =>
    '    ' + JSON.stringify(name) + ': ' + JSON.stringify([...list].sort((a, b) => a - b))).join(',\n');
}
fs.writeFileSync(path.join(dir, 'gen89-teaching.json'),
  `{\n  "egg": {\n${section(egg)}\n  },\n  "tm": {\n${section(tm)}\n  }\n}\n`);
