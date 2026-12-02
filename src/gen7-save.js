'use strict';

// Pokémon Sun, Moon, Ultra Sun and Ultra Moon saves (Generation 7, Nintendo 3DS), for bringing their Pokémon into
// Colosseum or XD (src/save-import.js): which game, the trainer, the party and the PC boxes. Only a decrypted save
// reads: the "main" file a save manager (JKSM, Checkpoint) copies off the 3DS, 0x6BE00 bytes for Sun and Moon and
// 0x6CC00 for Ultra Sun and Ultra Moon. From PKHeX's documented structures (SaveUtil, BlockInfo3DS,
// SaveBlockAccessor7SM and 7USUM, SAV7, BoxLayout7, MyStatus7, PK7):
// - the save is blocks one after another, each rounded up to 0x200; 0x200 before the end is their table, as
//   Generation 6's: two timestamps, "BEEF" (0x42454546), then each block's length (u32), id (u16) and checksum;
// - the trainer (MyStatus), the party (six 260-byte Pokémon, then the count), the box layout (32 box names) and the
//   boxes (32 of 30 232-byte Pokémon) are where each game keeps them;
// - a Pokémon is a PK7, laid out and enciphered as Generation 6's PK6 (src/gen6-save.js decipher).
const gen6 = require('./gen6-save');

const BOXES = 32, PER_BOX = 30, BOX_SIZE = gen6.BOX_SIZE, PARTY_SIZE = gen6.PARTY_SIZE;
const GAMES = {
  sm: { name: 'Sun/Moon', size: 0x6BE00, status: 0x01200, party: 0x01400, layout: 0x04800, box: 0x04E00 },
  usum: { name: 'Ultra Sun/Ultra Moon', size: 0x6CC00, status: 0x01400, party: 0x01600, layout: 0x04A00, box: 0x05200 }
};
// the block table's entries, by block id: the trainer's, the party's, the box layout's and the boxes', with their lengths
const BLOCKS = { status: [3, 0xC0], party: [4, 0x61C], layout: [13, 0x5C4], box: [14, 0x36600] };
// the trainer's game (MyStatus7 +4), for the name shown
const VERSIONS = { 30: 'Sun', 31: 'Moon', 32: 'Ultra Sun', 33: 'Ultra Moon' };

// Which game the file is by its size and the table's "BEEF", or null
function detect(buffer) {
  for (const [id, game] of Object.entries(GAMES))
    if (buffer.length === game.size && buffer.readUInt32LE(game.size - 0x1F0) === gen6.BEEF) return id;
  return null;
}
// Whether the table has the block where and as long as it should be (each Pokémon has its own checksum besides)
function listed(buffer, game, [id, length]) {
  const entry = game.size - 0x200 + 0x14 + id * 8;
  return buffer.readUInt32LE(entry) === length && buffer.readUInt16LE(entry + 4) === id;
}

// What the save is, or an error with a reason for players: { game, gameName, trainer (codes), trainerId, secretId,
// party: [{ data, whole }], boxes: [{ name (codes), pokemon: [{ data, whole } | null] }] }, as src/gen6-save.js parse's.
function parse(buffer) {
  const id = detect(buffer);
  if (!id) throw new Error("This isn't a decrypted Pokémon Sun, Moon, Ultra Sun or Ultra Moon save (the \"main\" file), or it's damaged.");
  const game = GAMES[id];
  if (!listed(buffer, game, BLOCKS.status) || !listed(buffer, game, BLOCKS.party)) throw new Error(`This ${game.name} save's trainer or party is damaged.`);
  if (!listed(buffer, game, BLOCKS.layout) || !listed(buffer, game, BLOCKS.box)) throw new Error(`This ${game.name} save's PC boxes are damaged.`);
  const count = Math.min(6, buffer[game.party + 6 * PARTY_SIZE]);
  const party = [];
  for (let i = 0; i < count; i++) {
    const at = game.party + i * PARTY_SIZE;
    const mon = gen6.decipher(buffer.subarray(at, at + PARTY_SIZE));
    if (mon) party.push(mon);
  }
  const boxes = Array.from({ length: BOXES }, (_, b) => ({
    name: gen6.codes(buffer.subarray(game.layout + b * 0x22, game.layout + (b + 1) * 0x22), 16),
    pokemon: Array.from({ length: PER_BOX }, (_, i) => {
      const at = game.box + (b * PER_BOX + i) * BOX_SIZE;
      return gen6.decipher(buffer.subarray(at, at + BOX_SIZE));
    })
  }));
  const t = game.status;
  return { game: id, gameName: VERSIONS[buffer[t + 4]] || game.name, trainer: gen6.codes(buffer.subarray(t + 0x38, t + 0x38 + 0x1A), 12),
    trainerId: buffer.readUInt16LE(t), secretId: buffer.readUInt16LE(t + 2), party, boxes };
}

module.exports = { GAMES, BOXES, BLOCKS, VERSIONS, detect, parse };
