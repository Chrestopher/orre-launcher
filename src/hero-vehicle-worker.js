'use strict';
// Makes the rides between places with each hero on them off the main thread (hero-vehicle.js): Colosseum's motorcycle
// with each Game Boy Advance hero in Wes's place, XD's scooters with each of the five in Michael's, from their battle
// models on the player's disc, into a folder of `root`, the game's COLO_HERO_VEHICLES (host/player.c,
// host/xd/player.c): <hero>/<archive>/<entry>.dat. Made once for a disc: made.json says for which, and which couldn't be
// made (the game keeps the disc's for those). Answers { folder } or { error }.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { parentPort, workerData } = require('node:worker_threads');
const { Disc } = require('./disc');
const fsys = require('./fsys');
const heroVehicle = require('./hero-vehicle');
const heroField = require('./hero-field');
const colors = require('./hero-colors');
const { colosseumPkx } = require('./xd-disc');

try {
  const { rom, root, game } = workerData;
  const disc = new Disc(rom);
  try {
    const xd = game === 'xd', own = xd ? 'michael' : 'wes';
    const archives = new Map();
    const read = name => {
      if (!archives.has(name)) archives.set(name, disc.files.has(name) ? fsys.entries(disc.file(name)) : null);
      return archives.get(name);
    };
    // each hero's battle model, in Colosseum's layout (XD's disc has Colosseum's heroes' in its own)
    const playable = hero => hero.id !== own && hero.playable !== false && !hero.imported && hero.battle?.entry === undefined && disc.files.has(hero.battle?.file);
    const heroes = new Map(colors.heroesFor(game).filter(playable)
      .map(hero => {
        const data = Buffer.from(fsys.entries(disc.file(hero.battle.file))[0].data());
        return [hero.id, xd ? colosseumPkx(data) : data];
      }));
    const hash = crypto.createHash('sha256').update(`${game}:${heroVehicle.VERSION}:${heroField.VERSION}`);
    for (const spec of heroVehicle.VEHICLES[game] || []) for (const name of spec.archives) {
      const entry = read(name)?.find(each => each.id === spec.id);
      if (entry) hash.update(Buffer.from(entry.data()));
    }
    for (const [id, data] of heroes) hash.update(id).update(data);
    const key = hash.digest('hex').slice(0, 16), folder = path.join(root, key);
    if (!fs.existsSync(path.join(folder, 'made.json'))) {
      const temporary = `${folder}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.mkdirSync(temporary, { recursive: true });
      const failed = {};
      for (const [id, pkx] of heroes) {
        const made = heroVehicle.buildVehicles(game, pkx, read);
        for (const file of made.files) {
          fs.mkdirSync(path.dirname(path.join(temporary, id, file.path)), { recursive: true });
          fs.writeFileSync(path.join(temporary, id, file.path), file.data);
        }
        if (Object.keys(made.failed).length) failed[id] = made.failed;
      }
      fs.writeFileSync(path.join(temporary, 'made.json'), JSON.stringify({ heroes: [...heroes.keys()], failed }));
      fs.rmSync(folder, { recursive: true, force: true });
      fs.renameSync(temporary, folder);
      // only this disc's are kept
      for (const entry of fs.readdirSync(root)) if (entry !== key) fs.rmSync(path.join(root, entry), { recursive: true, force: true });
    }
    const { failed } = JSON.parse(fs.readFileSync(path.join(folder, 'made.json'), 'utf8'));
    parentPort.postMessage({ folder, failed });
  } finally { disc.close(); }
} catch (error) {
  parentPort.postMessage({ error: String(error?.message || error) });
}
