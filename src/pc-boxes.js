'use strict';

const fs = require('node:fs');
const path = require('node:path');
const xdSave = require('./xd-save');

// The port's PC has 32 boxes (host/pcboxes.c), room for one of every Pokémon. Boxes 1 to 3 are in the save as the
// original game keeps them. The others are in files beside it, in banks, each named from the save by a stamp in the part
// of the body no section owns: "CPBX", version 1 and the bank's box count, a counter, the boxes' 64-bit FNV-1a hash, and
// an FNV-1a check of the first 28 bytes. A bank's file keeps the boxes of the last few saves, each an entry of a
// 0x20-byte header ("CPBE", version, generation, size, the hash, its own check) and the bank's boxes as game memory
// holds them.
//
// Colosseum's boxes 4 to 10 are pokemon_colosseum.boxes, stamped at 0x1DF60, as builds with 10 boxes made them (those
// builds keep reading and writing them); boxes 11 to 32 are pokemon_colosseum.boxes2, stamped at 0x1DF40. XD's boxes 9
// to 32 are PokemonXD.boxes (host/xd/pcboxes.c), version 2, stamped 0x60 into the save's reserve section; its stamp
// also keeps the box last looked at (0 to 31) at +20, which the original game's own field can't hold.
const STAMP_MAGIC = 0x43504258;
const ENTRY_MAGIC = 0x43504245;
const ENTRY_HEAD = 0x20;
const ENTRIES = 6;
const PER_BOX = 30;

const COLOSSEUM_BOX = { boxSize: 0x24a4, boxHeader: 0x14, pokemon: 0x138, version: 1, name: n => `BOX${n}` };
const XD_BOX = { boxSize: 0x170c, boxHeader: 0x14, pokemon: 0xc4, version: 2, name: n => `BOX ${n}` };
// stamp: where it is in a card copy's plain bytes (Colosseum's save body starts 8 bytes into a slot), or a function of
// them (XD's sections move)
const BANKS = {
  colosseum: [
    { file: 'pokemon_colosseum.boxes', stamp: 8 + 0x1df60, first: 3, count: 7, ...COLOSSEUM_BOX },
    { file: 'pokemon_colosseum.boxes2', stamp: 8 + 0x1df40, first: 10, count: 22, ...COLOSSEUM_BOX }
  ],
  xd: [
    { file: 'PokemonXD.boxes', stamp: plain => xdSave.stampAt(plain) + 0x60, first: 8, count: 24, ...XD_BOX }
  ]
};
const RETAIL = { colosseum: 3, xd: 8 };
const stampOf = (bank, plain) => (typeof bank.stamp === 'function' ? bank.stamp(plain) : bank.stamp);
const FILE = BANKS.colosseum[0].file;
const STAMP = BANKS.colosseum[0].stamp;
const FILES = Object.values(BANKS).flat().map(bank => bank.file);

const bankSize = bank => bank.count * bank.boxSize;
const entrySize = bank => ENTRY_HEAD + bankSize(bank);
// a bank's place in the game's run of extra boxes (every box past the original game's, one after another)
const bankOffset = bank => (bank.first - Object.values(BANKS).find(banks => banks.includes(bank))[0].first) * bank.boxSize;

function fnv32(bytes) {
  let h = 0x811c9dc5;
  for (const byte of bytes) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h;
}

function fnv64(bytes) {
  let h = 0xcbf29ce484222325n;
  for (const byte of bytes) h = BigInt.asUintN(64, (h ^ BigInt(byte)) * 0x100000001b3n);
  return h;
}

// The hash a save names a bank's boxes by, or null when it has none (the original game's, or one made before them).
function stampedHash(plain, bank = BANKS.colosseum[0]) {
  let at;
  try { at = stampOf(bank, plain); } catch (_) { return null; }
  if (!Number.isInteger(at) || at < 0 || plain.length < at + 0x20 || plain.readUInt32BE(at) !== STAMP_MAGIC ||
    plain.readUInt32BE(at + 4) !== (bank.version << 16 | bank.count) || plain.readUInt32BE(at + 28) !== fnv32(plain.subarray(at, at + 28)))
    return null;
  return plain.readBigUInt64BE(at + 12);
}

function boxesFor(saveDir, hash, bank = BANKS.colosseum[0]) {
  let file;
  try { file = fs.readFileSync(path.join(saveDir, bank.file)); } catch (_) { return null; }
  const size = bankSize(bank);
  for (let at = 0; at + entrySize(bank) <= file.length && at < ENTRIES * entrySize(bank); at += entrySize(bank)) {
    const head = file.subarray(at, at + ENTRY_HEAD);
    if (head.readUInt32BE(0) !== ENTRY_MAGIC || head.readUInt32BE(4) !== bank.version || head.readUInt32BE(12) !== size ||
      head.readUInt32BE(28) !== fnv32(head.subarray(0, 28)) || head.readBigUInt64BE(16) !== hash) continue;
    const data = file.subarray(at + ENTRY_HEAD, at + entrySize(bank));
    if (fnv64(data) === hash) return data;
  }
  return null;
}

// A bank's boxes as the game makes them for a new game or a save with none: empty, named BOX n.
function emptyBank(bank) {
  const data = Buffer.alloc(bankSize(bank));
  for (let k = 0; k < bank.count; k++) {
    const name = bank.name(bank.first + k + 1);
    for (let i = 0; i < name.length; i++) data.writeUInt16BE(name.charCodeAt(i), k * bank.boxSize + i * 2);
  }
  return data;
}

// Every box past the original game's that a save (a card copy's plain bytes) has, one after another as the game holds
// them, and the hash each bank's stamp names (null for none). extra is null when the first bank isn't there (a save the
// port's boxes never touched, or its file is gone): the game then shows those boxes empty, and nothing is edited there.
// A later bank that isn't there (a save made by a build with fewer boxes) is empty, as the game shows it.
function readExtra(saveDir, plain, game = 'colosseum') {
  const banks = BANKS[game] || [];
  const hashes = banks.map(bank => stampedHash(plain, bank));
  const parts = banks.map((bank, i) => (hashes[i] === null ? null : boxesFor(saveDir, hashes[i], bank)));
  if (!banks.length || !parts[0]) return { extra: null, hashes };
  return { extra: Buffer.concat(parts.map((part, i) => (part ? Buffer.from(part) : emptyBank(banks[i])))), hashes };
}

// A bank's boxes in a run of extra boxes (a copy, or null when the run is too short to have them: an older game's).
function bankData(extra, bank) {
  const at = bankOffset(bank);
  return extra && extra.length >= at + bankSize(bank) ? extra.subarray(at, at + bankSize(bank)) : null;
}

// How many Pokémon a save (the plain copy the game would load) holds in the boxes past the original game's.
function extraBoxPokemon(saveDir, plain, game = 'colosseum') {
  const { extra } = readExtra(saveDir, plain, game);
  if (!extra) return 0;
  const box = BANKS[game][0];
  let count = 0;
  for (let b = 0; b * box.boxSize < extra.length; b++)
    for (let slot = 0; slot < PER_BOX; slot++)
      if (extra.readUInt16BE(b * box.boxSize + box.boxHeader + slot * box.pokemon)) count++;
  return count;
}

// A save's stamp naming a bank's boxes by hash, as the game writes it (host/pcboxes.c make_stamp): the counter one past
// the old stamp's, and what the old stamp kept at +20 (XD's box last looked at).
function writeStamp(plain, hash, bank = BANKS.colosseum[0]) {
  const at = stampOf(bank, plain);
  const old = plain.readUInt32BE(at) === STAMP_MAGIC && stampedHash(plain, bank) !== null;
  const counter = old ? plain.readUInt32BE(at + 8) + 1 : 1;
  const kept = old ? Buffer.from(plain.subarray(at + 20, at + 28)) : Buffer.alloc(8);
  plain.fill(0, at, at + 0x20);
  kept.copy(plain, at + 20);
  plain.writeUInt32BE(STAMP_MAGIC, at);
  plain.writeUInt32BE(bank.version << 16 | bank.count, at + 4);
  plain.writeUInt32BE(counter >>> 0, at + 8);
  plain.writeBigUInt64BE(hash, at + 12);
  plain.writeUInt32BE(fnv32(plain.subarray(at, at + 28)), at + 28);
}

function entryHead(hash, generation, bank) {
  const head = Buffer.alloc(ENTRY_HEAD);
  head.writeUInt32BE(ENTRY_MAGIC, 0);
  head.writeUInt32BE(bank.version, 4);
  head.writeUInt32BE(generation >>> 0, 8);
  head.writeUInt32BE(bankSize(bank), 12);
  head.writeBigUInt64BE(hash, 16);
  head.writeUInt32BE(fnv32(head.subarray(0, 28)), 28);
  return head;
}

// Rewrites a bank's file with the entries of `keep` (hashes the save's copies name now) and the new ones (each { hash,
// data }), newest last, no more than the game reads (6). Written beside it and renamed.
function writeEntries(saveDir, added, keep, bank = BANKS.colosseum[0]) {
  const file = path.join(saveDir, bank.file);
  const kept = [];
  let newest = 0;
  for (const hash of new Set(keep)) {
    if (added.some(entry => entry.hash === hash)) continue;
    const data = boxesFor(saveDir, hash, bank);
    if (data) kept.push({ hash, data: Buffer.from(data) });
  }
  try {
    const old = fs.readFileSync(file);
    for (let at = 0; at + ENTRY_HEAD <= old.length; at += entrySize(bank)) if (old.readUInt32BE(at) === ENTRY_MAGIC) newest = Math.max(newest, old.readUInt32BE(at + 8));
  } catch (_) { /* none yet */ }
  const fresh = [];
  for (const entry of added) if (!fresh.some(each => each.hash === entry.hash)) fresh.push(entry);
  const all = [...kept, ...fresh].slice(-ENTRIES);
  if (all.length < kept.length + fresh.length && fresh.length > ENTRIES) throw new Error('Too many copies of the save to keep their boxes.');
  const out = Buffer.concat(all.map((entry, i) => Buffer.concat([entryHead(entry.hash, newest + 1 + i, bank), entry.data])));
  const temporary = path.join(saveDir, `.${bank.file}.shadowtrade-${process.pid}`);
  try {
    fs.writeFileSync(temporary, out, { mode: 0o600 });
    fs.renameSync(temporary, file);
  } finally { fs.rmSync(temporary, { force: true }); }
}

module.exports = { FILE, FILES, BANKS, RETAIL, STAMP, extraBoxPokemon, readExtra, bankData, emptyBank, stampedHash, boxesFor, writeStamp,
  writeEntries, fnv32, fnv64 };
