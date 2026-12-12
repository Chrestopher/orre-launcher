'use strict';

// Makes src/generations/item-prices.json: the price the game gives each item it adds past its own (0x224 on, by
// Colosseum's numbers), as its rows have them (host/gen4.c colo_gen4_item_row writes each row's price from these
// tables): Diamond and Pearl's (host/gen4_items.h), generation 6's held items (host/gen6_items.h), the Mega Stones and
// Orbs (host/gen6_megas.h), the Z-Crystals (host/gen6_zmoves.h) and generation 7's held items (host/gen7_items.h). The
// Story editor shows them in its shops (src/story-edits.js), and writes them for the game with the edits.
//
// usage: node item-prices.js GAME_DIR
//   GAME_DIR: a checkout of the game (https://git.softwareauralabs.com/chase/pokemon-colosseum)
const fs = require('node:fs');
const path = require('node:path');

const HEADERS = ['gen4_items.h', 'gen6_items.h', 'gen6_megas.h', 'gen6_zmoves.h', 'gen7_items.h'];
const FIRST_NEW_ITEM = 0x224;

// A G4Item row: item, its row, hold effect, parameter, Fling power and effect, Natural Gift's power and type, Pluck, price
function read(game) {
  const prices = {};
  for (const header of HEADERS) {
    const text = fs.readFileSync(path.join(game, 'host', header), 'utf8');
    for (const [, number, row, price] of text.matchAll(/\{ (0x[0-9A-F]+), ([^,{}]+), [GM]\w+, (?:-?\d+, ){6}(\d+) \}/g)) {
      const id = Number(number);
      if (id < FIRST_NEW_ITEM || row.trim() === '-1') continue;
      if (id in prices) throw new Error(`${header}: item ${number} is in two tables.`);
      prices[id] = Number(price);
    }
  }
  const count = Object.keys(prices).length;
  if (count < 100) throw new Error(`The game's headers gave only ${count} items' prices.`);
  return prices;
}

function main() {
  const game = process.argv[2];
  if (!game) throw new Error('usage: node item-prices.js GAME_DIR');
  const prices = read(game);
  const out = path.join(__dirname, '..', '..', 'src', 'generations', 'item-prices.json');
  const data = { source: 'the game port\'s item rows past its own (host/gen4_items.h, gen6_items.h, gen6_megas.h, gen6_zmoves.h, gen7_items.h)', prices };
  fs.writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`${Object.keys(prices).length} items' prices: ${path.relative(process.cwd(), out)}`);
}

if (require.main === module) main();
module.exports = { read };
