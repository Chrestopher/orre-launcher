'use strict';

// The forms with stats of their own (Deoxys' Attack Forme, Rotom's appliances, Giratina's Origin Forme...): a species row
// of their own in the game and in the launcher (their number in the launcher's files is their row plus 10000:
// src/generations.js FIRST_FORM), but kept in a save, or anywhere else that outlives this version, as their base species and
// their form, as the 3DS games keep a form. The form goes in the variant bytes the game's look reads (Colosseum's
// 0x135-0x137 of a Pokémon, XD's 0xC1-0xC3: 'F' 'V' then the form, its number in the 3DS games, with 0x80 for a forced
// female model: src/save-pokemon-edit.js, the game's host/pokemonlook.c), so a game from before this shows it as its base
// species with the form's look, and this one reads it back as the form.
//
// The game turns its save's Pokémon so itself (host/formids.c, from the FROW chunk: src/pokemon-packs.js); the launcher
// turns a Pokémon it reads (toRow) and one it writes (toStored). A form's row number is never written again, and never
// means anything else: a save, team or file made before this keeps them, and they still read as those forms.
//
// Shared by the main process and the server's copy of src/formats.js, so it needs nothing but itself.
(function (root) {
  // [its row in the game (Colosseum's numbers), its base's National number, its form (the 3DS games' number, as PKHeX's)]
  const FORMS = [
    [748, 386, 1], [749, 386, 2], [750, 386, 3],   // Deoxys: Attack, Defense, Speed Forme
    [751, 413, 1], [752, 413, 2],   // Wormadam: Sandy, Trash Cloak
    [753, 479, 1], [754, 479, 2], [755, 479, 3], [756, 479, 4], [757, 479, 5],   // Rotom: Heat, Wash, Frost, Fan, Mow
    [758, 487, 1],   // Giratina: Origin Forme
    [759, 492, 1],   // Shaymin: Sky Forme
    [760, 550, 1],   // Basculin: Blue-Striped Form
    [761, 641, 1], [762, 642, 1], [763, 645, 1],   // Tornadus, Thundurus, Landorus: Therian Forme
    [764, 646, 2], [765, 646, 1],   // Kyurem: Black, White
    [766, 678, 1],   // Meowstic: female
    [767, 710, 1], [768, 710, 2], [769, 710, 3],   // Pumpkaboo: Small, Large, Super Size
    [770, 711, 1], [771, 711, 2], [772, 711, 3],   // Gourgeist: Small, Large, Super Size
    [773, 720, 1],   // Hoopa: Unbound
    // the Alola forms (form 1 of each)
    ...[19, 20, 26, 27, 28, 37, 38, 50, 51, 52, 53, 74, 75, 76, 88, 89, 103, 105].map((national, i) => [774 + i, national, 1]),
    // generation 7's, after its Pokémon's rows (792 to 877)
    [878, 745, 1], [879, 745, 2],   // Lycanroc: Midnight, Dusk Form
    [880, 744, 1],   // Rockruff: its Own Tempo one (Dusk Form's)
    [881, 741, 1], [882, 741, 2], [883, 741, 3],   // Oricorio: Pom-Pom, Pa'u, Sensu Style
    [884, 800, 1], [885, 800, 2],   // Necrozma: Dusk Mane, Dawn Wings
    [886, 718, 1],   // Zygarde: 10% Forme
    [887, 658, 1]   // Greninja: its Battle Bond one
  ];
  const LATER_OFFSET = 26, GEN7_OFFSET = 70, FIRST_GEN7 = 722, RULES_SPECIES = 413, XD_SHIFT = 2;
  // Colosseum's number of a National number: the first 251 as they are, Hoenn's in the game's own order (the only base
  // here among them is Deoxys, 410), the fourth to sixth generations' 26 past theirs, the seventh's 70
  const HOENN = { 386: 410 };
  const gameOfNational = national => (national <= 251 ? national : national <= 386 ? HOENN[national] || 0
    : national >= FIRST_GEN7 ? national + GEN7_OFFSET : national + LATER_OFFSET);
  // XD's number of one of Colosseum's (a later generation's Pokémon come 2 later: src/trade-convert.js)
  const xdOf = species => (species >= RULES_SPECIES ? species + XD_SHIFT : species);
  const colosseumOf = species => (species >= RULES_SPECIES + XD_SHIFT ? species - XD_SHIFT : species);

  // each form in Colosseum's numbers: { file (its number in the launcher's files), national, row, base, form }
  const FIRST_FORM = 10000;   // a form's number in the launcher's files: its row plus this
  const ROWS = FORMS.map(([row, national, form]) => ({ file: row + FIRST_FORM, national, form, row, base: gameOfNational(national) }));
  const byRow = new Map(ROWS.map(each => [each.row, each]));
  const byBase = new Map(ROWS.map(each => [`${each.base}:${each.form}`, each]));

  // in Colosseum's numbers: a row's base and form (null for a species that isn't a form's row), and the row of a base's
  // form (0 none)
  const formOfRow = row => byRow.get(row) || null;
  const rowOf = (base, form) => (form ? byBase.get(`${base}:${form & 0x7f}`)?.row || 0 : 0);
  const isRow = species => byRow.has(species);
  // the same in a game's numbers ('colosseum' or 'xd')
  const inGame = (game, species) => (game === 'xd' ? xdOf(species) : species);
  const fromGame = (game, species) => (game === 'xd' ? colosseumOf(species) : species);

  // A Pokémon's bytes (Colosseum's 0x138, XD's 0xC4) as kept, edited in place: a form's row to its base and form
  // (toStored), and its base and form back to its row (toRow). Each says whether it changed anything.
  const SPECIES_AT = 0, VARIANT_AT = { colosseum: 0x135, xd: 0xc1 }, MARK = [0x46, 0x56], FEMALE = 0x80;
  const marked = (bytes, at) => bytes[at] === MARK[0] && bytes[at + 1] === MARK[1];
  function toStored(bytes, game) {
    const at = VARIANT_AT[game];
    if (at === undefined || bytes.length < at + 3) return false;
    const each = formOfRow(fromGame(game, bytes.readUInt16BE(SPECIES_AT)));
    if (!each) return false;
    const female = marked(bytes, at) ? bytes[at + 2] & FEMALE : 0;
    bytes.writeUInt16BE(inGame(game, each.base), SPECIES_AT);
    bytes[at] = MARK[0]; bytes[at + 1] = MARK[1]; bytes[at + 2] = each.form | female;
    return true;
  }
  function toRow(bytes, game) {
    const at = VARIANT_AT[game];
    if (at === undefined || bytes.length < at + 3 || !marked(bytes, at)) return false;
    const variant = bytes[at + 2], row = rowOf(fromGame(game, bytes.readUInt16BE(SPECIES_AT)), variant & 0x7f);
    if (!row) return false;
    bytes.writeUInt16BE(inGame(game, row), SPECIES_AT);
    if (variant & FEMALE) bytes[at + 2] = FEMALE;   // (its forced female model stays)
    else bytes.fill(0, at, at + 3);
    return true;
  }
  // copies: a Pokémon's bytes as kept, and as the launcher reads them
  const stored = (bytes, game) => { const out = Buffer.from(bytes); toStored(out, game); return out; };
  const asRow = (bytes, game) => { const out = Buffer.from(bytes); toRow(out, game); return out; };

  // The FROW chunk's entries (host/formids.c): the forms whose rows `ids` (Colosseum's numbers) has
  // (and whose base the game has: without its base's row a form stays its row in a save, as a save made before this)
  const chunkEntries = ids => ROWS.filter(each => ids.has(each.row) && (each.base < 413 || ids.has(each.base))).map(({ row, base, form }) => ({ row, base, form }));

  const api = { FORMS, ROWS, formOfRow, rowOf, isRow, toStored, toRow, stored, asRow, chunkEntries, VARIANT_AT };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.coloFormRows = api;
})(typeof self !== 'undefined' ? self : this);
