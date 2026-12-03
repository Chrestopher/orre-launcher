'use strict';
// Makes an imported character's game files off the main thread (imported-hero.js): field.dat and battle.pkx, from the
// character's .glb (made again with the joints Wes's moves don't turn folded in, model-import.js) and Wes's models on
// the player's disc, into a folder of `root`, the game's COLO_HERO_MODEL (host/player.c). Made once for a model and disc:
// made.json says for which. `images` are the .glb's JPEG textures, decoded by the main process. Answers { folder } or
// { error }.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { parentPort, workerData } = require('node:worker_threads');
const { Disc } = require('./disc');
const fsys = require('./fsys');
const importedHero = require('./imported-hero');
const { convert } = require('./model-import');
const { decodePng } = require('./pokemon-packs');

try {
  const { rom, model, glb: glbFile, root, images } = workerData;
  const disc = new Disc(rom);
  let wesField, wesBattle;
  try {
    const entry = ({ file, entry: id }) => {
      const all = fsys.entries(disc.file(file)), found = id === undefined ? all[0] : all.find(each => each.id === id);
      if (!found) throw new Error('Wes\'s models aren\'t on this disc.');
      return Buffer.from(found.data());
    };
    wesField = entry(importedHero.WES_FIELD);
    wesBattle = entry(importedHero.WES_BATTLE);
  } finally { disc.close(); }
  const pkx = fs.readFileSync(model), glb = fs.readFileSync(glbFile);
  const decodeImage = (bytes, mimeType, index) => {
    if (images?.[index]) return images[index];
    const image = decodePng(Buffer.from(bytes), { maxSide: 8192 });
    return { width: image.width, height: image.height, rgba: image.rgba };
  };
  const remake = still => convert(glb, { decodeImage, still, weights: importedHero.GAME_WEIGHTS }).pkx;
  const key = crypto.createHash('sha256').update(`imported-hero:${importedHero.VERSION}`).update(glb).update(wesField).update(wesBattle).digest('hex').slice(0, 16);
  const folder = path.join(root, key);
  if (!fs.existsSync(path.join(folder, 'made.json'))) {
    const temporary = `${folder}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.mkdirSync(temporary, { recursive: true });
    fs.writeFileSync(path.join(temporary, 'field.dat'), importedHero.buildFieldModel(pkx, wesField, { remake }));
    fs.writeFileSync(path.join(temporary, 'battle.pkx'), importedHero.buildBattleModel(pkx, wesBattle, { remake }));
    fs.writeFileSync(path.join(temporary, 'made.json'), JSON.stringify({ version: importedHero.VERSION, key }));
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
