'use strict';

// The characters the player imported on the Customize page (model-import.js), kept in the launcher's own folder:
// <userData>/imported-models/<folder>/ holds model.pkx (the model in the game's format), info.json (its name, what it
// has, any warnings), source.glb (the file it was made from, to make it again when the converter changes) and game/,
// the files the story plays it with (imported-hero.js). Each is known to the page as `import:<folder>`.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PREFIX = 'import:';
const directory = userData => path.join(userData, 'imported-models');
// A folder of the store's, from an id, or null for one that isn't (nothing outside the store is ever touched)
function folderOf(userData, id) {
  if (typeof id !== 'string' || !id.startsWith(PREFIX)) return null;
  const name = id.slice(PREFIX.length);
  return /^[a-z0-9-]{1,80}$/.test(name) ? path.join(directory(userData), name) : null;
}

// Every imported character: { id, label, created, joints, clips, triangles, warnings, ... }, the oldest first
function list(userData) {
  let names = [];
  try { names = fs.readdirSync(directory(userData)); } catch (_) { return []; }
  const out = [];
  for (const name of names) {
    const folder = folderOf(userData, PREFIX + name);
    if (!folder) continue;
    try {
      const info = JSON.parse(fs.readFileSync(path.join(folder, 'info.json'), 'utf8'));
      if (fs.existsSync(path.join(folder, 'model.pkx'))) out.push({ ...info, id: PREFIX + name });
    } catch (_) { /* a half-written or damaged one: left out */ }
  }
  return out.sort((a, b) => String(a.created).localeCompare(String(b.created)));
}

const slug = text => String(text).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'model';

// Keeps a converted model; returns its entry. `label` is what the page calls it (the file's name).
function save(userData, { label, glb, pkx, info }) {
  const name = `${slug(label)}-${crypto.randomBytes(3).toString('hex')}`, folder = path.join(directory(userData), name), staging = `${folder}.part`;
  fs.mkdirSync(staging, { recursive: true });
  const entry = { ...info, label: String(label).slice(0, 60) || 'Imported model', created: new Date().toISOString() };
  fs.writeFileSync(path.join(staging, 'model.pkx'), pkx);
  fs.writeFileSync(path.join(staging, 'source.glb'), glb);
  fs.writeFileSync(path.join(staging, 'info.json'), JSON.stringify(entry, null, 2));
  fs.renameSync(staging, folder);
  return { ...entry, id: PREFIX + name };
}

function remove(userData, id) {
  const folder = folderOf(userData, id);
  if (!folder || !fs.existsSync(folder)) return false;
  fs.rmSync(folder, { recursive: true, force: true });
  return true;
}

function readModel(userData, id) {
  const folder = folderOf(userData, id);
  if (!folder) throw new Error('There\'s no such imported model.');
  try { return fs.readFileSync(path.join(folder, 'model.pkx')); }
  catch (_) { throw new Error('That imported model\'s file is missing. Import it again.'); }
}

// Where a character's model and its game files are
function paths(userData, id) {
  const folder = folderOf(userData, id);
  if (!folder) throw new Error('There\'s no such imported model.');
  return { model: path.join(folder, 'model.pkx'), glb: path.join(folder, 'source.glb'), game: path.join(folder, 'game') };
}

// Sets which of a character's own animations it stands, walks and runs with in the story (imported-moves.js rolesOf:
// each an animation's index, or null for the game's hero's moves); returns its entry as kept.
function setRoles(userData, id, roles) {
  const folder = folderOf(userData, id);
  if (!folder) throw new Error('There\'s no such imported model.');
  const file = path.join(folder, 'info.json'), info = JSON.parse(fs.readFileSync(file, 'utf8'));
  const kept = require('./imported-moves').cleanRoles(info, roles), temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify({ ...info, roles: kept }, null, 2));
  fs.renameSync(temporary, file);
  return { ...info, roles: kept, id };
}

module.exports = { PREFIX, directory, folderOf, list, save, remove, readModel, paths, setRoles };
