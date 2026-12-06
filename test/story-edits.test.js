'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const se = require('../src/story-edits');

// A small stand-in for a disc's data: what normalizeVersion, compileEdits and the sharing functions need
function member(extra = {}) {
  return { species: 1, level: 10, item: 0, moves: [33, 0, 0, 0], ability: 0, nature: null, gender: null, ivs: null, evs: [0, 0, 0, 0, 0, 0], ...extra };
}
function coloData() {
  const rows = new Map();
  const base = () => Buffer.alloc(0x50);
  for (const row of [100, 101, 102, 103, 104, 105, 300]) rows.set(row, base());
  const shadowRow = rows.get(300);
  shadowRow[3] = 5;
  shadowRow.writeUInt16BE(153, 0x0a);
  const team = [{ row: 100, shadow: 0, ...member() }, { row: 101, shadow: 0, ...member({ species: 4 }) }, { row: 300, shadow: 5, ...member({ species: 153, level: 30 }) }, null, null, null];
  for (const [k, m] of team.entries()) if (m && !m.shadow) rows.get(100 + k).writeUInt16BE(m.species, 0x0a);
  return {
    game: 'colosseum', abilityRandom: true, ivRandom: true, evMax: 255,
    species: [{ id: 1, name: 'Bulbasaur', nameId: 0x400 }, { id: 4, name: 'Charmander', nameId: 0x403 }, { id: 25, name: 'Pikachu', nameId: 0x418 }, { id: 153, name: 'Bayleef', nameId: 0x498 }],
    moves: [{ id: 33, name: 'Tackle' }, { id: 85, name: 'Thunderbolt' }],
    items: [{ id: 1, name: 'Master Ball', price: 0 }, { id: 13, name: 'Potion', price: 300 }, { id: 200, name: 'Leftovers', price: 200 }],
    trainers: [{ key: 't20', index: 20, first: 100, className: 'Rider', name: 'Willie', team }],
    shadows: { 5: { id: 5, rows: [300], member: team[2] } },
    shops: [{ id: 0, kind: 0, items: [13], locked: false }, { id: 1, kind: 0, items: [13], locked: true }],
    raw: rows
  };
}

test('a version keeps only what the disc has: unknown species, moves, items and trainers are dropped', () => {
  const data = coloData();
  const version = se.normalizeVersion({ name: '  Hard mode  ', trainers: {
    t20: [member({ species: 25, level: 250, moves: [85, 999, 0, 0], item: 77 }), null, { shadow: 5 }, member({ species: 9999 }), null, null],
    t99: [member(), null, null, null, null, null]
  }, shops: { 0: [1, 13, 13, 4242], 1: [1] } }, data);
  assert.equal(version.name, 'Hard mode');
  assert.deepEqual(Object.keys(version.trainers), ['t20']);
  const [first, second, shadow, fourth] = version.trainers.t20;
  assert.equal(first.species, 25);
  assert.equal(first.level, 5, 'a level past 100 falls back');
  assert.deepEqual(first.moves, [85, 0, 0, 0]);
  assert.equal(first.item, 0);
  assert.equal(second, null);
  assert.deepEqual(shadow, { shadow: 5 }, 'a Shadow Pokémon\'s place stays its own');
  assert.equal(fourth, null);
  assert.deepEqual(version.shops, { 0: [1, 13] }, 'no repeats or unknown items, and a locked shop is left out');
});

test('Colosseum: changed, added and removed Pokémon become whole rows, and a Shadow Pokémon every row it has', () => {
  const data = coloData();
  const team = data.trainers[0].team;
  const version = se.normalizeVersion({ name: 'Test', trainers: { t20: [
    { ...team[0], species: 25, level: 22, moves: [85, 0, 0, 0], item: 200, nature: 3, ivs: [31, 31, 31, 31, 31, 31] },
    null, { shadow: 5 }, member({ species: 4, level: 15 }), null, null] },
  shadows: { 5: { ...team[2], species: 25, level: 35 } }, shops: { 0: [1, 200] } }, data);
  const { text } = se.compileEdits(data, version);
  const lines = text.trim().split('\n');
  assert.equal(lines[0], 'storyedits 1');
  assert.ok(lines.includes('shadow 5 153 25'));
  assert.ok(lines.includes('shop 0 1 200'));
  const rows = Object.fromEntries(lines.filter(line => line.startsWith('row 0 ')).map(line => line.split(' ')).map(([, , row, bytes]) => [row, Buffer.from(bytes, 'hex')]));
  assert.deepEqual(Object.keys(rows).sort(), ['100', '101', '103', '300']);
  assert.equal(rows[100].readUInt16BE(0x0a), 25);
  assert.equal(rows[100][4], 22);
  assert.equal(rows[100][2], 3, 'nature');
  assert.equal(rows[100][0x1c], 31, 'IVs');
  assert.equal(rows[100].readUInt16BE(0x12), 200);
  assert.equal(rows[100].readUInt16BE(0x36), 85);
  assert.equal(rows[100].readUInt32BE(0x14), 0x418, 'the species\' name');
  assert.equal(rows[101].readUInt16BE(0x0a), 0, 'removed: no species');
  assert.equal(rows[103].readUInt16BE(0x0a), 4, 'added in the empty place');
  assert.equal(rows[103][0x0d], 4, 'in a Poké Ball');
  assert.equal(rows[103][0x1c], 0xff, 'random IVs');
  assert.equal(rows[300][3], 5, 'still Shadow Pokémon 5');
  assert.equal(rows[300][4], 35);
});

test('nothing changed, nothing for the game but its header', () => {
  const data = coloData();
  const version = se.normalizeVersion({ name: 'Same', trainers: { t20: data.trainers[0].team.map(m => m?.shadow ? { shadow: m.shadow } : m) }, shops: { 0: [13] } }, data);
  assert.equal(se.compileEdits(data, version).changes, 0);
  assert.deepEqual(se.summarize(data, version), { trainers: 0, shadows: 0, shops: 0 });
});

test('XD: an added Pokémon goes in a row past the deck\'s, and a Shadow Pokémon\'s level and Shadow moves in its DDPK row', () => {
  const raw = new Map([['1:7', Buffer.alloc(0x20)], ['1:9', Buffer.alloc(0x20)]]);
  const team = [{ row: 7, ...member({ nature: 0, gender: 0, ivs: [0, 0, 0, 0, 0, 0] }) }, { row: 9, shadow: 3, ...member({ species: 4, level: 20, shadowMoves: [356, 0, 0, 0], nature: 0, gender: 0, ivs: [0, 0, 0, 0, 0, 0] }) }, null, null, null, null];
  const data = { ...coloData(), game: 'xd', abilityRandom: false, ivRandom: false, raw,
    moves: [{ id: 33, name: 'Tackle' }, { id: 85, name: 'Thunderbolt' }, { id: 356, name: 'Shadow Blitz', shadow: true }, { id: 364, name: 'Shadow Bolt', shadow: true }],
    trainers: [{ key: '1:12', deck: 1, index: 12, className: 'Hunter', name: 'Cyle', team }],
    shadows: { 3: { id: 3, rows: [9], member: team[1] } }, decks: { 1: { kind: 1, count: 823, used: [0, 7, 9] } } };
  const version = se.normalizeVersion({ name: 'XD', trainers: { '1:12': [{ ...team[0], species: 25 }, { shadow: 3 }, member({ species: 1, nature: 5, gender: 1, ivs: [31, 0, 0, 0, 0, 31] }), null, null, null] },
    shadows: { 3: { ...team[1], level: 25, shadowMoves: [356, 364, 0, 0] } } }, data);
  const lines = se.compileEdits(data, version).text.trim().split('\n');
  assert.ok(lines.includes('team 1 12 2 823'), lines.join('\n'));
  assert.ok(lines.includes('dark 3 25 356 364 0 0'));
  const added = Buffer.from(lines.find(line => line.startsWith('row 1 823 ')).split(' ')[3], 'hex');
  assert.equal(added.readUInt16BE(0), 1);
  assert.equal(added[0x1e], 5 << 3 | 1 << 1, 'nature, gender and ability bits');
  assert.equal(added[0x08], 31);
  const random = se.xdRow(null, { ...member({ species: 1 }), nature: null });
  assert.equal(random[0x1f] & 0x80, 0x80, 'a random nature rolls the rest');
});

test('sharing: an exported version imports as a new one, renamed when the name is taken, and only into its own game', () => {
  const data = coloData();
  const version = se.normalizeVersion({ name: 'Hard mode', trainers: { t20: [member({ species: 25 }), null, { shadow: 5 }, null, null, null] }, shops: { 0: [1] } }, data);
  const file = JSON.stringify(se.exportVersion(version, 'colosseum'));
  const imported = se.importVersion(file, data, ['Hard mode']);
  assert.equal(imported.name, 'Hard mode (2)');
  assert.notEqual(imported.id, version.id);
  assert.deepEqual(imported.trainers, version.trainers);
  assert.deepEqual(imported.shops, version.shops);
  assert.throws(() => se.importVersion(file, { ...data, game: 'xd' }), /for Pokémon Colosseum/);
  assert.throws(() => se.importVersion('{"format":"other"}', data), /isn't a set of story edits/);
  assert.throws(() => se.importVersion('not json', data), /isn't a set of story edits/);
  assert.throws(() => se.importVersion(JSON.stringify({ ...JSON.parse(file), formatVersion: 99 }), data), /newer launcher/);
});

test('the store keeps each game\'s versions apart, with a chosen one that exists', () => {
  const store = se.normalizeStore({ colosseum: { active: 'gone', versions: [{ id: 'a', name: 'A' }, { id: 'a', name: 'B' }] }, xd: null });
  assert.equal(store.colosseum.active, null);
  assert.equal(store.colosseum.versions.length, 2);
  assert.notEqual(store.colosseum.versions[0].id, store.colosseum.versions[1].id);
  assert.deepEqual(store.xd, { active: null, versions: [] });
});

test('place names: the game\'s capitals as names', () => {
  assert.equal(se.placeName('MAYOR\'S HOUSE'), 'Mayor\'s House');
  assert.equal(se.placeName('REALGAMTWR DOME'), 'Realgam Tower Dome');
  assert.equal(se.placeName('REALGAM TOWER 2F'), 'Realgam Tower 2F');
  assert.equal(se.placeName('FRONT OF LAB'), 'Front of Lab');
  assert.equal(se.placeName('POKéMON HQ LAB'), 'Pokémon HQ Lab');
  assert.equal(se.placeName('MT.BTL COLOSSEUM'), 'Mt. Battle Colosseum');
});

test('a battle the game plays once its Shadow Pokémon is snagged pairs with the one before it', () => {
  const team = (...list) => ({ team: [...list, ...Array(6 - list.length).fill(null)] });
  const noctowl = { species: 164, shadow: 5 }, ledyba = { species: 165 }, wingull = { species: 278 }, doduo = { species: 84 };
  assert.ok(se.snagPair(team(noctowl, ledyba, wingull), team(doduo, ledyba, wingull)));
  assert.ok(!se.snagPair(team(noctowl, ledyba, wingull), team(noctowl, ledyba, wingull)), 'the Shadow Pokémon is still there');
  assert.ok(!se.snagPair(team(ledyba, wingull), team(doduo, wingull)), 'no Shadow Pokémon to snag');
  assert.ok(!se.snagPair(team(noctowl, ledyba, wingull), team(doduo, ledyba, doduo)), 'another team');
  assert.ok(se.snagPair(team(noctowl, ledyba, wingull), team(ledyba, wingull)), 'the others moved up in its place');
});

// --- The real discs: COLO_TEST_DISC=/path/to/GC6E01.iso COLO_TEST_XD_DISC=/path/to/GXXE01.iso npm test --------------
const colosseumDisc = process.env.COLO_TEST_DISC, xdDisc = process.env.COLO_TEST_XD_DISC;
const withDisc = file => ({ skip: file && fs.existsSync(file) ? false : 'set COLO_TEST_DISC / COLO_TEST_XD_DISC to your discs to run this' });

test('Colosseum\'s disc: its trainers, Shadow Pokémon and shops', withDisc(colosseumDisc), () => {
  const data = se.readStoryData(colosseumDisc);
  assert.equal(data.game, 'colosseum');
  assert.equal(Object.keys(data.shadows).length, 48);
  assert.equal(data.shops.length, 14);
  const willie = data.trainers.find(trainer => trainer.key === 't10');
  assert.equal(`${willie.className} ${willie.name}`, 'Rider Willie');
  assert.deepEqual(willie.team.filter(Boolean).map(m => [m.species, m.level]), [[288, 24], [288, 24]]);
  assert.equal(data.shadows[1].member.level, 30, 'Makuhita as the story has it');
  assert.equal(data.shops[3].name, 'Phenac City Poké Mart');
});

test('XD\'s disc: its decks\' trainers, Shadow Pokémon and shops', withDisc(xdDisc), () => {
  const data = se.readStoryData(xdDisc);
  assert.equal(data.game, 'xd');
  assert.equal(Object.keys(data.shadows).length, 83);
  assert.equal(data.shops.length, 21);
  const resix = data.trainers.find(trainer => trainer.key === '1:33');
  assert.equal(`${resix.className} ${resix.name}`, 'Cipher Peon Resix');
  assert.ok(data.shadows[73].fixed, 'XD-001 keeps its species');
});

// The places a room's cards are in: { area, room, card } for a trainer's key
function whereIs(data, key) {
  for (const area of data.places) for (const room of area.rooms) for (const card of room.cards)
    if (card.stages.some(stage => stage.keys.includes(key))) return { area: area.name, room: room.name, card };
  return null;
}

test('Colosseum\'s disc: every story trainer has a place, in story order, with each battle and its snagged side', withDisc(colosseumDisc), () => {
  const data = se.readStoryData(colosseumDisc);
  assert.deepEqual(data.places.map(area => area.name), ['Outskirt Stand', 'Phenac City', 'Pyrite Town', 'Agate Village', 'Mt. Battle', 'The Under',
    'Cipher Lab', 'Realgam Tower', 'Snagem Hideout', 'Battle Mode and the rest']);
  const story = data.trainers.filter(trainer => trainer.group === 'Story');
  assert.deepEqual(story.filter(trainer => !whereIs(data, trainer.key) || whereIs(data, trainer.key).area === 'Battle Mode and the rest').map(t => t.key), []);
  const willie = whereIs(data, 't10');
  assert.equal(`${willie.area} › ${willie.room}`, 'Outskirt Stand › Outskirt Stand');
  assert.deepEqual(willie.card.stages.map(stage => stage.keys), [['t10'], ['t11'], ['t781']]);
  const trudly = whereIs(data, 't15');
  assert.equal(trudly.room, 'Mayor\'s House');
  assert.deepEqual(trudly.card.stages.map(stage => stage.keys), [['t15', 't782'], ['t16', 't17']], 'each battle with its side once Makuhita is snagged');
  assert.deepEqual(whereIs(data, 't57').card.stages.map(stage => stage.keys), [['t57', 't58'], ['t59', 't60'], ['t61', 't62']]);
  assert.equal(whereIs(data, 't428').area, 'Realgam Tower', 'Realgam Tower 2F is in the tower');
  assert.deepEqual(whereIs(data, 't162').card.stages.map(stage => stage.keys), [['t162', 't793']], 'Miror B. without Sudowoodo, his Ludicolo moved up');
  assert.equal(whereIs(data, 't218').room, 'Mt. Battle\'s 100 trainers');
});

test('XD\'s disc: its story trainers by place, Mt. Battle\'s and the Orre Colosseum\'s in rooms of their own', withDisc(xdDisc), () => {
  const data = se.readStoryData(xdDisc);
  assert.deepEqual(data.places.slice(0, 6).map(area => area.name), ['Pokémon HQ Lab', 'Gateon Port', 'Kaminko\'s House', 'Agate Village', 'Mt. Battle', 'Cipher Lab']);
  assert.equal(whereIs(data, '1:12').area, 'Gateon Port', 'Cyle');
  assert.deepEqual(whereIs(data, '1:34').card.stages[0].keys, ['1:34', '1:40'], 'Blusix, before and after Spheal is snagged');
  assert.equal(whereIs(data, '2:1').room, 'Mt. Battle\'s 100 trainers');
  const placed = data.trainers.filter(trainer => whereIs(data, trainer.key) && !data.places.find(area => area.other)?.rooms.some(room => room.cards.some(card => card.stages[0].keys.includes(trainer.key))));
  assert.ok(placed.length >= 380, `${placed.length} of XD's trainers are in a place`);
});

// Each trainer's battle model, for the portrait on its card: its archive, and the model held at its idle's first frame
test('both discs: every trainer\'s battle model, read as its portrait draws it', { skip: withDisc(colosseumDisc).skip || withDisc(xdDisc).skip }, () => {
  const heroLook = require('../src/hero-look');
  for (const [rom, checks] of [[colosseumDisc, { t15: 'pkx_hunter_m_a2.fsys', t162: 'pkx_boss555_a1.fsys', t425: 'pkx_boss_s_a1.fsys' }],
    [xdDisc, { '1:12': 'pkx_ojisan1_0101.fsys', '1:2': 'pkx_mirrabo_0101.fsys', '1:199': 'pkx_bigboss_1101.fsys', '1:200': 'pkx_bigboss_0101.fsys' }]]) {
    const data = se.readStoryData(rom), byKey = new Map(data.trainers.map(trainer => [trainer.key, trainer]));
    assert.deepEqual(data.trainers.filter(trainer => !data.trainerModels[trainer.model]).map(trainer => trainer.key), [], `${data.game}: a model for every trainer`);
    for (const [key, file] of Object.entries(checks)) assert.equal(data.trainerModels[byKey.get(key).model].file, file, `${data.game} ${key}`);
    assert.equal(se.view(data).trainerModels, undefined, 'the archives stay in the main process');
    const { model, clip } = heroLook.readTrainer(rom, data.game, data.trainerModels[byKey.get(Object.keys(checks)[0]).model]);
    assert.ok(model.joints.length && model.textures.length, `${data.game}: the model`);
    assert.equal(clip.frames, 1);
    assert.equal(clip.values.length, model.joints.length * 9, `${data.game}: its idle's first frame`);
  }
});
