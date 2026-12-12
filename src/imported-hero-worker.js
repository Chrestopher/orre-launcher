'use strict';
// Makes an imported character's game files off the main thread (imported-hero.js): field.dat and battle.pkx, from the
// character's .glb (made again with the joints Wes's moves don't turn folded in, model-import.js) and Wes's models on
// the player's disc, into a folder of `root`, the game's COLO_HERO_MODEL (host/player.c). Made once for a model and disc:
// made.json says for which. `images` are the .glb's JPEG textures, decoded by the main process. `game` 'xd' makes XD's
// files from XD's disc instead (imported-hero.js buildXdModels: Michael's field and Snag clips, and fit.txt, for
// host/xd/player.c). Either game's rides between places with the character on them go in vehicles/ (hero-vehicle.js).
// `roles`: the character's own animations to stand, walk and run with (imported-moves.js rolesOf).
// Answers { folder } or { error }.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { parentPort, workerData } = require('node:worker_threads');
const { Disc } = require('./disc');
const fsys = require('./fsys');
const importedHero = require('./imported-hero');
const { convert } = require('./model-import');
const { decodePng } = require('./pokemon-packs');
const heroSnag = require('./hero-snag');
const heroVehicle = require('./hero-vehicle');
const { colosseumPkx } = require('./xd-disc');

try {
  const { rom, model, glb: glbFile, root, images, game = 'colosseum', roles = null } = workerData;
  const disc = new Disc(rom), xd = game === 'xd';
  let wesField, wesBattle, xdSources;
  // the rides between places (hero-vehicle.js VEHICLES) in each archive that has them, as they are on the disc
  const archives = new Map(), rideIds = new Set((heroVehicle.VEHICLES[game] || []).map(spec => spec.id));
  try {
    for (const spec of heroVehicle.VEHICLES[game] || []) for (const name of spec.archives)
      if (!archives.has(name)) archives.set(name, disc.files.has(name) ? fsys.entries(disc.file(name)).filter(each => rideIds.has(each.id)).map(each => ({ id: each.id, bytes: Buffer.from(each.data()) })) : null);
    const entry = ({ file, entry: id }) => {
      const all = fsys.entries(disc.file(file)), found = id === undefined ? all[0] : all.find(each => each.id === id);
      if (!found) throw new Error('The hero\'s models aren\'t on this disc.');
      return Buffer.from(found.data());
    };
    if (xd) {
      const people = id => entry({ file: 'people_archive.fsys', entry: id });
      xdSources = { michaelPeople: people(importedHero.XD_MICHAEL_FIELD), more: importedHero.XD_MICHAEL_MORE.map(people),
        wesBattleXd: entry(importedHero.WES_BATTLE), snagXd: entry({ file: heroSnag.MICHAEL_SNAG }), throwXd: entry({ file: heroSnag.MICHAEL_BATTLE }) };
      wesField = Buffer.concat([xdSources.michaelPeople, ...xdSources.more, xdSources.snagXd, xdSources.throwXd]);   // (for the key)
      wesBattle = xdSources.wesBattleXd;
    } else {
      wesField = entry(importedHero.WES_FIELD);
      wesBattle = entry(importedHero.WES_BATTLE);
    }
  } finally { disc.close(); }
  const pkx = fs.readFileSync(model), glb = fs.readFileSync(glbFile);
  const decodeImage = (bytes, mimeType, index) => {
    if (images?.[index]) return images[index];
    const image = decodePng(Buffer.from(bytes), { maxSide: 8192 });
    return { width: image.width, height: image.height, rgba: image.rgba };
  };
  const remake = still => convert(glb, { decodeImage, still, weights: importedHero.GAME_WEIGHTS }).pkx;
  const read = name => archives.get(name)?.map(each => ({ id: each.id, data: () => each.bytes })) || null;
  const rideSources = Buffer.concat((heroVehicle.VEHICLES[game] || []).flatMap(spec => spec.archives.map(name => read(name)?.find(each => each.id === spec.id)?.data()).filter(Boolean)));
  const key = crypto.createHash('sha256').update(`imported-hero:${game}:${importedHero.VERSION}:${heroSnag.VERSION}:${heroVehicle.VERSION}:${JSON.stringify(roles)}`).update(glb).update(wesField).update(wesBattle).update(rideSources).digest('hex').slice(0, 16);
  const folder = path.join(root, key);
  if (!fs.existsSync(path.join(folder, 'made.json'))) {
    const temporary = `${folder}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.mkdirSync(temporary, { recursive: true });
    let battle;
    if (xd) {
      const made = importedHero.buildXdModels(pkx, xdSources, { remake, roles });
      fs.writeFileSync(path.join(temporary, 'field.dat'), made.field);
      fs.writeFileSync(path.join(temporary, 'battle.pkx'), made.battle);
      fs.writeFileSync(path.join(temporary, 'fit.txt'), made.fit);
      battle = colosseumPkx(made.battle);
    } else {
      fs.writeFileSync(path.join(temporary, 'field.dat'), importedHero.buildFieldModel(pkx, wesField, { remake, roles }));
      fs.writeFileSync(path.join(temporary, 'battle.pkx'), battle = importedHero.buildBattleModel(pkx, wesBattle, { remake }));
    }
    // the rides between places with the character on them (vehicles/<archive>/<entry>.dat), from its battle model (the
    // mesh the game can hold); one that can't be made shows the disc's
    const rides = heroVehicle.buildVehicles(game, battle, read);
    for (const file of rides.files) {
      fs.mkdirSync(path.dirname(path.join(temporary, 'vehicles', file.path)), { recursive: true });
      fs.writeFileSync(path.join(temporary, 'vehicles', file.path), file.data);
    }
    fs.writeFileSync(path.join(temporary, 'made.json'), JSON.stringify({ version: importedHero.VERSION, key, rideFailures: rides.failed }));
    fs.mkdirSync(root, { recursive: true });
    fs.rmSync(folder, { recursive: true, force: true });
    fs.renameSync(temporary, folder);
    // one set of files a character: the ones for another disc or version go
    for (const name of fs.readdirSync(root)) if (name !== key) fs.rmSync(path.join(root, name), { recursive: true, force: true });
  }
  parentPort.postMessage({ folder });
} catch (error) {
  parentPort.postMessage({ error: String(error?.message || error) });
}
