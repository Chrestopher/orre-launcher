'use strict';

// imported-moves.js: an imported character's own animations made ready to stand, walk and run with in the story, on a
// stick figure made here.
const test = require('node:test');
const assert = require('node:assert/strict');
const moves = require('../src/imported-moves');
const field = require('../src/hero-field');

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

const BODY = figure([
  { name: 'root', at: [0, 0, 0] }, { name: 'hips', parent: 'root', at: [0, 9, 0] },
  { name: 'spine', parent: 'hips', at: [0, 11, 0] }, { name: 'chest', parent: 'spine', at: [0, 13, 0] },
  { name: 'head', parent: 'chest', at: [0, 15, 0] },
  ...['L', 'R'].flatMap(side => {
    const x = side === 'L' ? 1 : -1;
    return [{ name: `${side}shoulder`, parent: 'chest', at: [1.5 * x, 13.5, 0] }, { name: `${side}hand`, parent: `${side}shoulder`, at: [6 * x, 13.5, 0] },
      { name: `${side}finger`, parent: `${side}hand`, at: [6.5 * x, 13.5, 0] },
      { name: `${side}thigh`, parent: 'hips', at: [x, 8.5, 0] }, { name: `${side}knee`, parent: `${side}thigh`, at: [x, 4.5, 0] },
      { name: `${side}ankle`, parent: `${side}knee`, at: [x, 0.8, 0] }];
  }),
]);
const joint = name => BODY.index.get(name);
const count = BODY.joints.length;

// `frames` frames of the figure at rest, each changed by `pose(values, frame)`
function clip(frames, pose) {
  const rest = field.restValues(BODY), values = new Float32Array(frames * count * 9);
  for (let f = 0; f < frames; f++) { values.set(rest, f * count * 9); pose(values, f); }
  return { frames, values };
}
const set = (values, frame, name, channel, value) => { values[(frame * count + joint(name)) * 9 + channel] = value; };

test('an animation named for standing, walking or running is picked for it until the player picks', () => {
  const clips = [{ name: 'Running', frames: 20 }, { name: 'mixamo.com|Walking', frames: 32 }, { name: 'Idle', frames: 1 }, { name: 'Breathing Idle', frames: 60 }];
  assert.deepEqual(moves.rolesOf({ clips }), { idle: 3, walk: 1, run: 0 }, 'a one-frame idle is a pose, not an animation to stand with');
  assert.deepEqual(moves.rolesOf({ clips, roles: { idle: null, walk: 0 } }), { idle: null, walk: 0, run: null }, 'once picked, only what was picked');
  assert.deepEqual(moves.cleanRoles({ clips }, { idle: 9, walk: '1', run: 2 }), { idle: null, walk: null, run: 2 }, 'only animations it has, by index');
  assert.deepEqual(moves.rolesOf({ clips: [{ name: 'Dance', frames: 40 }] }), { idle: null, walk: null, run: null });
});

test('an animation that walks forward has its travel taken off, keeping its bob', () => {
  const walking = clip(5, (values, f) => { set(values, f, 'hips', 8, f * 2); set(values, f, 'hips', 7, 9 + (f % 2) * 0.3); });
  const { values, moved } = moves.withoutTravel(BODY, walking.values, walking.frames);
  assert.ok(Math.abs(moved - 8) < 1e-5, `moved ${moved}`);
  for (let f = 0; f < 5; f++) {
    const hips = field.worlds(BODY, values, f)[joint('hips')];
    assert.ok(Math.abs(hips[14]) < 1e-4 && Math.abs(hips[12]) < 1e-4, `frame ${f} stays put, not at ${hips[12]}, ${hips[14]}`);
    assert.ok(Math.abs(hips[13] - (9 + (f % 2) * 0.3)) < 1e-4, 'the bob stays');
  }
});

test('played slower, an animation keeps its first and last frames, and an angle goes the short way round', () => {
  const turning = clip(3, (values, f) => set(values, f, 'chest', 4, [3.0, -3.0, -2.9][f]));
  const slow = moves.atPace(turning.values, turning.frames, count, 0.5);
  assert.equal(slow.frames, 5);
  const angle = f => slow.values[(f * count + joint('chest')) * 9 + 4];
  assert.ok(Math.abs(angle(0) - 3.0) < 1e-6 && Math.abs(angle(4) + 2.9) < 1e-6);
  // halfway from 3.0 to -3.0 the short way round is past pi, not through 0
  assert.ok(Math.abs(Math.abs(angle(1)) - Math.PI) < 1e-3, `through pi, not ${angle(1)}`);
});

test('walking plays at the pace the game moves the character: its planted foot slides as fast as the game\'s hero\'s', () => {
  // the left foot on the ground sliding back 0.2 a frame, the right one lifted
  const walking = clip(11, (values, f) => { set(values, f, 'Lankle', 8, -0.2 * f); set(values, f, 'Rankle', 7, -2.7); });
  assert.ok(Math.abs(moves.groundPace(BODY, walking.values, walking.frames) - 0.2) < 1e-5);
  const ready = moves.prepare(BODY, walking, 'walk', 0.1);
  assert.ok(Math.abs(ready.pace - 0.5) < 1e-6, `pace ${ready.pace}`);
  assert.equal(ready.frames, 21);
  assert.ok(Math.abs(moves.groundPace(BODY, ready.values, ready.frames) - 0.1) < 1e-5);
  assert.equal(moves.prepare(BODY, walking, 'idle', 0.1).frames, 11, 'standing is never paced');
  assert.equal(moves.prepare(BODY, walking, 'walk', 0.001).pace, 0.25, 'nor slowed past a quarter');
});

test('of the joints its own animations turn, those between joints the game\'s moves turn keep turning; fingers stay folded', () => {
  // the game's moves turn all but the shoulders and fingers (as a Mixamo rig's collarbones and fingers)
  const map = BODY.joints.map((_, j) => ([joint('Lshoulder'), joint('Rshoulder'), joint('Lfinger'), joint('Rfinger')].includes(j) ? -1 : 0));
  const waving = clip(2, (values, f) => { set(values, f, 'Lshoulder', 5, f * 0.5); set(values, f, 'Lfinger', 5, f * 0.5); });
  const turned = moves.movedJoints(BODY, [waving]);
  assert.deepEqual([...turned].sort(), [joint('Lshoulder'), joint('Lfinger')].sort());
  assert.deepEqual([...moves.unfolded(BODY, map, turned)], [joint('Lshoulder')]);
});
