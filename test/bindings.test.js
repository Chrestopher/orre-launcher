'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bindings = require('../src/bindings');

test('only changed controls are kept, with keys the game knows', () => {
  assert.deepEqual(bindings.normalize({ A: ['SPACE', 'X'] }), {});
  assert.deepEqual(bindings.normalize({ A: ['Y', 'Y', 'NOT_A_KEY'], NOT_A_CONTROL: ['Y'] }), { A: ['Y'] });
  assert.deepEqual(bindings.normalize('nothing'), {});
  assert.deepEqual(bindings.normalizePads({ A: ['PAD_A'] }), {});
  assert.deepEqual(bindings.normalizePads({ A: ['PAD_LB+PAD_RB', 'PAD_NOPE'], B: [] }), { A: ['PAD_LB+PAD_RB'] });
});

test('browser key codes and controller indexes become the game\'s names', () => {
  assert.equal(bindings.keyFromCode('KeyQ'), 'Q');
  assert.equal(bindings.keyFromCode('Digit3'), '3');
  assert.equal(bindings.keyFromCode('Numpad8'), 'KP_8');
  assert.equal(bindings.keyFromCode('ShiftLeft'), 'LSHIFT');
  assert.equal(bindings.keyFromCode('Pause'), null);
  assert.equal(bindings.padFromIndex(0), 'PAD_A');
  assert.equal(bindings.padFromIndex(99), null);
  assert.equal(bindings.padLabel('PAD_LB+PAD_RB'), 'LB + RB');
  assert.equal(bindings.padCombo('PAD_LB', 'PAD_LB'), 'PAD_LB');
  assert.equal(bindings.keyLabel('KP_8'), 'KP 8');
});

test('the file lists every control, its keys, and only the changed controller buttons', () => {
  const text = bindings.fileText({ A: ['Y'] }, { B: ['PAD_X'] });
  assert.match(text, /^A = Y$/m);
  assert.match(text, /^B = LSHIFT C PAD_X$/m);
  assert.match(text, /^FAST_FORWARD = TAB$/m);
  assert.equal(text.split('\n').filter(line => line && !line.startsWith('#')).length, bindings.CONTROLS.length);
});

test('every control has defaults and no mouse buttons: the port reads keys and controller buttons', () => {
  for (const { id } of bindings.CONTROLS) assert.ok(Array.isArray(bindings.DEFAULTS[id]), id);
  assert.equal(Object.values(bindings.DEFAULTS).flat().some(key => key.startsWith('MOUSE')), false);
});

// The port's file of record, when its checkout is beside this one.
test('the defaults match the port\'s bindings.txt', { skip: !fs.existsSync(process.env.COLO_PORT_BINDINGS || '') }, () => {
  const text = fs.readFileSync(process.env.COLO_PORT_BINDINGS, 'utf8');
  for (const match of text.matchAll(/^# ([A-Z_]+) = ([^\n]+)$/gm)) {
    const [, id, value] = match, items = value.trim().split(/\s+/);
    if (!bindings.CONTROLS.some(control => control.id === id)) continue;
    if (items[0].startsWith('PAD_')) assert.deepEqual(bindings.PAD_DEFAULTS[id], items, id);
    else assert.deepEqual(bindings.DEFAULTS[id], items, id);
  }
  assert.ok(path.isAbsolute(process.env.COLO_PORT_BINDINGS));
});

test('the sticks\' directions are fixed: the left stick moves, the right stick is the C-Stick, read from the standard mapping', () => {
  assert.deepEqual(bindings.CONTROLS.filter(({ id }) => bindings.stickFor(id)).map(({ id }) => [id, bindings.stickFor(id).stick]), [
    ['STICK_UP', 'Left stick'], ['STICK_DOWN', 'Left stick'], ['STICK_LEFT', 'Left stick'], ['STICK_RIGHT', 'Left stick'],
    ['CSTICK_UP', 'Right stick'], ['CSTICK_DOWN', 'Right stick'], ['CSTICK_LEFT', 'Right stick'], ['CSTICK_RIGHT', 'Right stick']]);
  assert.equal(bindings.stickFor('A'), null);
  const pad = axes => ({ mapping: 'standard', axes });
  assert.deepEqual([...bindings.sticksPushed([pad([0, -0.9, 0, 0])])], ['STICK_UP']);
  assert.deepEqual([...bindings.sticksPushed([null, pad([0.8, 0, -0.7, 0.6])])].sort(), ['CSTICK_DOWN', 'CSTICK_LEFT', 'STICK_RIGHT']);
  assert.deepEqual([...bindings.sticksPushed([pad([0.3, -0.2, 0.1, 0])])], [], 'a stick resting a little off centre');
  assert.deepEqual([...bindings.sticksPushed([{ mapping: '', axes: [0, -1, 0, 0] }])], [], 'axes of a controller without the standard mapping mean anything');
});
