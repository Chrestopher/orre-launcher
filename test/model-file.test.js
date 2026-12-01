'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const modelFile = require('../src/model-file');

// An archive laid out as the disc's are: header, list, one record per entry, names, then the entries' data.
function archive(members) {
  const records = 0x60, names = records + members.length * 0x40, data = 0x200;
  const offsets = [];
  let end = data;
  for (const member of members) { offsets.push(end); end += member.data.length; }
  const out = Buffer.alloc(end);
  out.write('FSYS', 0, 'latin1');
  out.writeUInt32BE(members.length, 0x0c);
  out.writeUInt32BE(0x40, 0x18);
  out.writeUInt32BE(0x50, 0x40);
  members.forEach((member, index) => {
    const record = records + index * 0x40, name = names + index * 0x20;
    out.writeUInt32BE(record, 0x50 + index * 4);
    out.writeUInt32BE(member.id, record);
    out.writeUInt32BE(offsets[index], record + 4);
    out.writeUInt32BE(member.data.length, record + 8);
    out.writeUInt32BE(member.data.length, record + 20);
    out.writeUInt32BE(name, record + 36);
    out.write(member.name, name, 'latin1');
    member.data.copy(out, offsets[index]);
  });
  return out;
}

// What discModelFile reads of an open disc (disc.js): its files by name, and a file's bytes.
function disc(files) {
  const map = new Map(Object.entries(files));
  return { files: map, file: name => map.get(name) };
}

test('a model in an archive of its own is saved as that archive, as the disc has it, or as the model in it', () => {
  const pkx = archive([{ id: 0x046f1e00, name: 'runpappa', data: Buffer.from('ludicolo model') }]);
  const files = modelFile.discModelFiles(disc({ 'pkx_runpappa.fsys': pkx }), 'Ludicolo', { file: 'pkx_runpappa.fsys' });
  assert.deepEqual(files.map(file => file.name), ['pkx_runpappa.fsys', 'runpappa.pkx']);
  assert.deepEqual(files[0].data, pkx);
  assert.equal(files[1].data.toString('latin1'), 'ludicolo model');
});

test('a model in a shared archive is saved as its own entry, named as the archive names it', () => {
  const people = archive([
    { id: 0x169e0400, name: 'rinto_0100', data: Buffer.from('another model') },
    { id: 0x16c90400, name: 'rinto_0000', data: Buffer.from('michael field model') },
  ]);
  const files = modelFile.discModelFiles(disc({ 'people_archive.fsys': people }), 'Michael', { file: 'people_archive.fsys', entry: 0x16c90400 });
  assert.deepEqual(files.map(file => file.name), ['rinto_0000.dat']);
  assert.equal(files[0].data.toString('latin1'), 'michael field model');
});

test('the file type the player picks chooses what is saved', () => {
  const files = [{ name: 'pkx_runpappa.fsys', data: 'archive' }, { name: 'runpappa.pkx', data: 'model' }];
  assert.equal(modelFile.chosenFile(files, '/home/me/Downloads/ludicolo.PKX').data, 'model');
  assert.equal(modelFile.chosenFile(files, 'C:\\Users\\me\\pkx_runpappa.fsys').data, 'archive');
  assert.equal(modelFile.chosenFile(files, '/home/me/ludicolo').data, 'archive');
});

test('a model the disc hasn\'t got says so', () => {
  const people = archive([{ id: 1, name: 'other', data: Buffer.from('x') }]);
  assert.throws(() => modelFile.discModelFiles(disc({}), 'Michael', { file: 'pkx_rinto_0101.fsys' }), /Michael's model isn't on this disc/);
  assert.throws(() => modelFile.discModelFiles(disc({ 'people_archive.fsys': people }), 'Michael', { file: 'people_archive.fsys', entry: 2 }),
    /Michael's model isn't on this disc/);
});

test('a made model is named as the page calls it, in characters every system takes', () => {
  assert.equal(modelFile.madeModelName('Ludicolo (Battle Revolution)'), 'Ludicolo (Battle Revolution).pkx');
  assert.equal(modelFile.madeModelName('Type: Null / "Shiny"?'), 'Type Null Shiny.pkx');
  assert.equal(modelFile.madeModelName(''), 'model.pkx');
  assert.equal(modelFile.madeModelName('x'.repeat(200)).length, 84);
});

test('the save dialog lists each file by what it is', () => {
  assert.deepEqual(modelFile.kindOf('pkx_runpappa.fsys'), { name: 'Game archive', extensions: ['fsys'] });
  assert.deepEqual(modelFile.kindOf('Ludicolo.pkx'), { name: 'Battle model', extensions: ['pkx'] });
  assert.deepEqual(modelFile.kindOf('rinto_0000.dat'), { name: 'Model', extensions: ['dat'] });
});
