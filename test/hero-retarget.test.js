'use strict';

// hero-retarget.js on stick figures made here: Wes's layout (arms straight from the chest) and a Mixamo rig's
// (a collarbone before each shoulder, a longer spine).
const test = require('node:test');
const assert = require('node:assert/strict');
const retarget = require('../src/hero-retarget');

// A model as hsd-model.js gives one, from joints placed in the world ({ name, parent, at }), none turned at rest; each
// joint moves a vertex halfway to its first child (or a little past its end, for a last joint)
function figure(spec) {
  const index = new Map(spec.map((joint, j) => [joint.name, j]));
  const joints = spec.map(({ parent, at }) => {
    const p = parent ? spec[index.get(parent)].at : [0, 0, 0];
    return { parent: parent ? index.get(parent) : -1, scale: [1, 1, 1], rotation: [0, 0, 0], translation: at.map((v, k) => v - p[k]) };
  });
  const position = [], drawIndex = [];
  spec.forEach(({ name, parent, at }, j) => {
    const child = spec.find(joint => joint.parent === name);
    const from = parent ? spec[index.get(parent)].at : [at[0], at[1] - 1, at[2]];
    const offset = child ? child.at.map((v, k) => (v - at[k]) / 2) : at.map((v, k) => (v - from[k]) * 0.25);
    position.push(...offset);
    drawIndex.push(j);
  });
  return { joints, inverseBind: [], draw: spec.map((_, j) => ({ parts: [{ joint: j, weight: 1, inverse: false }] })),
    shapes: [{ drawIndex, position: Float32Array.from(position) }], index };
}

const legs = hips => ['L', 'R'].flatMap(side => {
  const x = side === 'L' ? 1 : -1;
  return [{ name: `${side}thigh`, parent: hips, at: [x, 8.5, 0] }, { name: `${side}knee`, parent: `${side}thigh`, at: [x, 4.5, 0] },
    { name: `${side}ankle`, parent: `${side}knee`, at: [x, 0.8, 0] }];
});

// Wes's layout: root, hips, two spine joints (the arms hang from the second), a head joint about level with the
// shoulders (as his are); an arm is shoulder, elbow, wrist
const WES = figure([
  { name: 'root', at: [0, 0, 0] }, { name: 'hips', parent: 'root', at: [0, 9, 0] },
  { name: 'spine', parent: 'hips', at: [0, 11, 0] }, { name: 'chest', parent: 'spine', at: [0, 13, 0] },
  { name: 'head', parent: 'chest', at: [0, 14.5, 0] },
  ...['L', 'R'].flatMap(side => {
    const x = side === 'L' ? 1 : -1;
    return [{ name: `${side}shoulder`, parent: 'chest', at: [1.5 * x, 14, 0] }, { name: `${side}elbow`, parent: `${side}shoulder`, at: [4 * x, 14, 0] },
      { name: `${side}wrist`, parent: `${side}elbow`, at: [6.5 * x, 14, 0] }];
  }),
  ...legs('hips'),
]);

// A Mixamo rig's: a collarbone between the chest and each shoulder, three spine joints (the third, the chest, nearer Wes's
// head joint than his chest) and a neck, a toe past each ankle
const MIXAMO = figure([
  { name: 'root', at: [0, 0, 0] }, { name: 'hips', parent: 'root', at: [0, 9, 0] },
  { name: 'spine', parent: 'hips', at: [0, 10.5, 0] }, { name: 'spine1', parent: 'spine', at: [0, 12, 0] },
  { name: 'spine2', parent: 'spine1', at: [0, 13.9, 0] }, { name: 'neck', parent: 'spine2', at: [0, 15, 0] },
  { name: 'head', parent: 'neck', at: [0, 16, 0] },
  ...['L', 'R'].flatMap(side => {
    const x = side === 'L' ? 1 : -1;
    return [{ name: `${side}collar`, parent: 'spine2', at: [0.4 * x, 14, 0] }, { name: `${side}shoulder`, parent: `${side}collar`, at: [1.5 * x, 14, 0] },
      { name: `${side}elbow`, parent: `${side}shoulder`, at: [4 * x, 14, 0] }, { name: `${side}wrist`, parent: `${side}elbow`, at: [6.5 * x, 14, 0] }];
  }),
  ...legs('hips'),
  { name: 'Ltoe', parent: 'Lankle', at: [1, 0.2, 0.8] }, { name: 'Rtoe', parent: 'Rankle', at: [-1, 0.2, 0.8] },
]);

const joint = (model, name) => model.index.get(name);
const rest = model => model.joints.flatMap(j => [...j.scale, ...j.rotation, ...j.translation]);
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
function places(model, values) {
  const world = [];
  model.joints.forEach((j, i) => { const l = retarget.jointLocal(values.slice(i * 9, i * 9 + 3), values.slice(i * 9 + 3, i * 9 + 6), values.slice(i * 9 + 6, i * 9 + 9)); world.push(j.parent >= 0 ? mul(world[j.parent], l) : l); });
  return world.map(m => [m[12], m[13], m[14]]);
}

test('a collarbone turns with none of Wes\'s joints: only the shoulder in his shoulder\'s place turns as it', () => {
  const { map } = retarget.matchJoints(WES, MIXAMO);
  for (const side of ['L', 'R']) {
    assert.equal(map[joint(MIXAMO, `${side}collar`)], -1, `${side} collarbone`);
    for (const part of ['shoulder', 'elbow', 'wrist']) assert.equal(map[joint(MIXAMO, `${side}${part}`)], joint(WES, `${side}${part}`), `${side} ${part}`);
  }
});

test('the chest the arms hang from turns as Wes\'s, not as his head', () => {
  const { map } = retarget.matchJoints(WES, MIXAMO);
  assert.equal(map[joint(MIXAMO, 'spine2')], joint(WES, 'chest'));
  assert.equal(map[joint(MIXAMO, 'head')], joint(WES, 'head'));
});

test('a foot that runs on past Wes\'s ankle turns as his ankle all the way to its toe', () => {
  const { map } = retarget.matchJoints(WES, MIXAMO);
  for (const side of ['L', 'R']) {
    assert.equal(map[joint(MIXAMO, `${side}ankle`)], joint(WES, `${side}ankle`));
    assert.equal(map[joint(MIXAMO, `${side}toe`)], joint(WES, `${side}ankle`));
  }
});

test('Wes lowering his arms lowers the rig\'s from its own shoulders, which stay where they are', () => {
  // Wes's left arm turned 80 degrees down about Z at the shoulder, his right 80 degrees down the other way
  const values = rest(WES), down = 80 * Math.PI / 180;
  values[joint(WES, 'Lshoulder') * 9 + 5] = -down;
  values[joint(WES, 'Rshoulder') * 9 + 5] = down;
  const moved = retarget.retarget(WES, { frames: 1, fps: 30, values: Float32Array.from(values) }, MIXAMO);
  const at = places(MIXAMO, Array.from(moved.values)), was = places(MIXAMO, rest(MIXAMO));
  for (const side of ['L', 'R']) {
    const shoulder = joint(MIXAMO, `${side}shoulder`), wrist = joint(MIXAMO, `${side}wrist`);
    assert.ok(Math.hypot(...at[shoulder].map((v, k) => v - was[shoulder][k])) < 1e-4, `${side} shoulder stays put, not at ${at[shoulder]}`);
    const arm = at[wrist].map((v, k) => v - at[shoulder][k]), length = Math.hypot(...arm);
    assert.ok(Math.abs(arm[1] / length + Math.sin(down)) < 1e-4, `${side} arm points down as Wes's does`);
    assert.ok(Math.sign(arm[0]) === (side === 'L' ? 1 : -1), `${side} hand still on its own side`);
  }
});

test('a toe on the ground turns with Wes\'s ankle, never his hips, though his hips joint sits on the ground nearer it', () => {
  // Wes's layout with his hips joint on the ground between his feet (as his field model's is), his legs hanging from it
  const wes = figure([
    { name: 'root', at: [0, 0, 0] }, { name: 'hips', parent: 'root', at: [0, 0, 0.3] },
    { name: 'spine', parent: 'hips', at: [0, 11, 0] }, { name: 'chest', parent: 'spine', at: [0, 13, 0] },
    { name: 'head', parent: 'chest', at: [0, 14.5, 0] },
    ...['L', 'R'].flatMap(side => {
      const x = side === 'L' ? 1 : -1;
      return [{ name: `${side}shoulder`, parent: 'chest', at: [1.5 * x, 14, 0] }, { name: `${side}elbow`, parent: `${side}shoulder`, at: [4 * x, 14, 0] },
        { name: `${side}wrist`, parent: `${side}elbow`, at: [6.5 * x, 14, 0] }];
    }),
    ...legs('hips'),
  ]);
  // a hero whose toes reach in towards the middle, as a GBA hero's and some Mixamo rigs' do
  const hero = figure([
    { name: 'root', at: [0, 0, 0] }, { name: 'hips', parent: 'root', at: [0, 9, 0] },
    { name: 'spine', parent: 'hips', at: [0, 11, 0] }, { name: 'chest', parent: 'spine', at: [0, 13, 0] },
    { name: 'head', parent: 'chest', at: [0, 14.5, 0] },
    ...['L', 'R'].flatMap(side => {
      const x = side === 'L' ? 1 : -1;
      return [{ name: `${side}shoulder`, parent: 'chest', at: [1.5 * x, 14, 0] }, { name: `${side}elbow`, parent: `${side}shoulder`, at: [4 * x, 14, 0] },
        { name: `${side}wrist`, parent: `${side}elbow`, at: [6.5 * x, 14, 0] },
        { name: `${side}thigh`, parent: 'hips', at: [x, 8.5, 0] }, { name: `${side}knee`, parent: `${side}thigh`, at: [x, 4.5, 0] },
        { name: `${side}ankle`, parent: `${side}knee`, at: [x, 0.8, 0] }, { name: `${side}toe`, parent: `${side}ankle`, at: [0.5 * x, 0.1, 0.5] }];
    }),
  ]);
  const { map } = retarget.matchJoints(wes, hero);
  assert.equal(map[joint(hero, 'hips')], joint(wes, 'hips'));
  for (const side of ['L', 'R']) assert.equal(map[joint(hero, `${side}toe`)], joint(wes, `${side}ankle`), `${side} toe`);
});
