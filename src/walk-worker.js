'use strict';
// Makes the Pokémon's walks off the main thread (walks.js): each takes a few tenths of a second. Asked
// { id, clip: { pkx, which, national, form, female }, motions } for one of the Pokédex's, answers { id, result } or
// { id, error }; asked { id, keep: [{ national, form, female, file | pkx | rom, archive }], folder, motions, out } for
// the game's, answers { id, done, total } as it goes, then { id, result: { made, problems, kept } }.
// `motions`: the file of the 3DS games' (walk-motions.js), or null.
const fs = require('node:fs');
const { parentPort } = require('node:worker_threads');
const { Disc } = require('./disc');
const fsys = require('./fsys');
const xdDisc = require('./xd-disc');
const walks = require('./walks');
const { openMotions } = require('./walk-motions');

let opened = { file: null, motions: null };
function motionsIn(file) {
  if (opened.file !== file) {
    opened.motions?.close();
    opened = { file, motions: null };
    if (file) opened.motions = openMotions(file);
  }
  return opened.motions;
}

let disc = { rom: null, disc: null };
function fromDisc(rom, archive) {
  if (disc.rom !== rom) { disc.disc?.close(); disc = { rom, disc: new Disc(rom) }; }
  const pkx = Buffer.from(fsys.entries(disc.disc.file(archive))[0].data());
  return xdDisc.isXd(disc.disc) ? xdDisc.colosseumPkx(pkx) : pkx;
}

parentPort.on('message', async ({ id, clip, keep, folder, motions, out }) => {
  try {
    const source = motionsIn(motions || null);
    if (clip) {
      const result = walks.clip(Buffer.from(clip.pkx), source && clip.national ? source.find(clip.national, clip.form || 0, Boolean(clip.female)) : null, clip.which);
      parentPort.postMessage({ id, result });
      return;
    }
    fs.mkdirSync(folder, { recursive: true });
    walks.tidy(folder);
    let made = 0, problems = 0, told = 0;
    for (const [i, job] of keep.entries()) {
      try { if (walks.keep(folder, job.pkx ? Buffer.from(job.pkx) : job.file ? fs.readFileSync(job.file) : fromDisc(job.rom, job.archive), job, source && source.find)) made++; }
      catch { problems++; }   // (a model that can't be read plays its idle)
      if (Date.now() - told > 500) {
        told = Date.now();
        parentPort.postMessage({ id, done: i + 1, total: keep.length });
        // those made so far, for a game already running
        if (made && made % 40 === 0) walks.compile(folder, out);
        await new Promise(resolve => setImmediate(resolve));
      }
    }
    parentPort.postMessage({ id, result: { made, problems, kept: walks.compile(folder, out) } });
  } catch (error) {
    parentPort.postMessage({ id, error: String(error?.message || error) });
  }
});
