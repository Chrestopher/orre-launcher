'use strict';

// Save model…, on the Pokédex and Customize pages: the model on screen as a file for model tools, such as the Gamecube
// Dat Model add-on for Blender, which opens .fsys, .pkx and .dat files with their animations. A model in an archive of
// its own (a Pokémon's pkx_<name>.fsys, a hero's battle model) is saved as that archive, byte for byte as the disc
// has it, or as the .pkx inside it when the player picks that; one that is an entry of a shared archive (a hero's
// field model, in people_archive.fsys or field_common.fsys) is saved as that entry, a bare .dat; a model the launcher
// made (Battle Revolution, 3DS, a pack's) is its .pkx.

const fsys = require('./fsys');

// A disc model's files, from an open disc (disc.js): `source` is { file, entry }, the archive and, for a model that is
// one entry of a shared archive, that entry's id. Answers the ways it can be saved, the first the one offered first:
// [{ name, data }], the archive then its model (the pkx as the disc has it, XD's header and all), or the entry alone.
function discModelFiles(disc, label, { file, entry }) {
  if (!disc.files.has(file)) throw new Error(`${label}'s model isn't on this disc.`);
  const archive = Buffer.from(disc.file(file)), members = fsys.entries(archive);
  if (entry === undefined) {
    const model = members[0];
    return [{ name: file, data: archive }, ...(model ? [{ name: `${model.name || file.replace(/^pkx_|\.fsys$/g, '')}.pkx`, data: Buffer.from(model.data()) }] : [])];
  }
  const found = members.find(each => each.id === entry);
  if (!found) throw new Error(`${label}'s model isn't on this disc.`);
  return [{ name: `${found.name || label}.dat`, data: Buffer.from(found.data()) }];
}

// The one of `files` a path the player chose is: by its extension, else the first.
function chosenFile(files, filePath) {
  const extension = extensionOf(filePath);
  return files.find(each => extensionOf(each.name) === extension) || files[0];
}

// A made model's file name: what the page calls it, kept to characters every system takes in a file name.
function madeModelName(label) {
  const name = String(label ?? '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${name || 'model'}.pkx`;
}

// What the save dialog lists a file as, by its extension.
const KINDS = { fsys: 'Game archive', pkx: 'Battle model', dat: 'Model' };
const extensionOf = name => (/\.([^./\\]+)$/.exec(String(name))?.[1] || '').toLowerCase();
const kindOf = name => {
  const extension = extensionOf(name);
  return { name: KINDS[extension] || 'Model', extensions: [extension] };
};

module.exports = { discModelFiles, chosenFile, madeModelName, kindOf };
