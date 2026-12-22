'use strict';

// A saved Pokémon can carry any ball, ordinary item or berry, even without a battle effect.
// Both games use Colosseum's numbers here. XD's later items are shifted at the save boundary.
const { baseNames, items, otherItems } = require('./generations/gen4-items.json');
const gen6 = require('./generations/gen6-items.json');
const gen7 = require('./generations/gen7-items.json');
const { itemGeneration } = require('./team-sets');

// Only the original 12 balls share their caught-ball and bag numbers.
const BALLS = require('./balls').BALLS.slice(0, 12);

const all = [
  ...BALLS, ...Object.entries(baseNames).map(([id, name]) => ({ id: Number(id), name })),
  ...items, ...otherItems, ...gen6.items.filter(item => itemGeneration(item.id) > 4), ...gen7.items
];
const valid = new Set(all.map(item => item.id));

// Prefer the disc's names and bag descriptions when available, including for non-battle items.
function list(disc = new Map()) {
  return all.map(item => disc.get(item.id) || { doc: '', ...item }).sort((a, b) => a.name.localeCompare(b.name));
}

function problem(id, receiver) {
  if (!valid.has(id)) return 'Invalid held item.';
  const generation = itemGeneration(id);
  if (generation === 4 && !receiver.laterItems)
    return 'Turn on Generation 4 battle rules under Settings → Later generations to hold a Generation 4 item.';
  if (id >= 0x2a5 && id <= 0x2d5)
    return receiver.gen6Items || receiver.megaItems ? null : 'Turn on X and Y battle rules (or Mega Evolution) under Settings → Later generations to hold a Mega Stone or orb.';
  if (id >= 0x2d6 && id <= 0x2f7)
    return receiver.gen6Items || receiver.zItems ? null : 'Turn on Z-Moves under Settings → Later generations to hold a Z-Crystal.';
  if (generation === 6 && !receiver.gen6Items)
    return 'Turn on X and Y battle rules (or Gen 6 items) under Settings → Later generations to hold a Generation 5 or 6 item.';
  if (generation === 7 && !receiver.gen7Items)
    return 'Turn on Sun and Moon battle rules (or Gen 7 items) under Settings → Later generations to hold a Generation 7 item.';
  return null;
}

module.exports = { BALLS, list, problem };
