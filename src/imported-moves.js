'use strict';

// An imported character's own animations in the field, in place of the game's own hero's moved onto it: the player
// picks one of its animations (model-import.js keeps them in its model) to stand, walk or run with, on the Customize
// page, and the story plays it at the clip number the game plays that motion at (Wes's field model in Colosseum,
// Michael's in XD). Unpicked, a motion is the game's own hero's, moved over (imported-hero.js).
//
// Before an animation stands in, two things are done to it, as the game moves the character itself:
//   - its travel is taken out: an animation that walks forward (Mixamo's without "In Place") would walk off and snap
//     back every loop, so the hips' move across the ground, from the first frame to the last, is taken off evenly (their
//     bob up and down stays);
//   - walking and running are played at the pace the game moves the character: the game moves it as fast as its own
//     hero, so a stride made for faster ground would skate. The ground's pace is how fast the foot on the ground slides
//     back (an animation in place is a treadmill); the animation is played slower or faster until its matches the game's
//     own hero's in its clip for that motion (in the game's units, so a taller character's steps come out longer).

const hsd = require('./hsd-model');
const field = require('./hero-field');
const retarget = require('./hero-retarget');
const snag = require('./hero-snag');

// The motions an animation can stand in for, and the ones picked (hero-colors.js, which the page shares)
const { ROLES, rolesOf } = require('./hero-colors');
const roleOf = id => ROLES.find(role => role.id === id) || null;
const MIN_PACE = 0.25, MAX_PACE = 4;

// Roles as the page sends them, kept to what the entry has
function cleanRoles(entry, roles) {
  return rolesOf({ ...entry, roles: roles && typeof roles === 'object' ? roles : {} });
}

const placeOf = m => [m[12], m[13], m[14]];

// How fast the ground goes by under the feet, a frame: the foot on the ground (the lower) sliding back across it, in
// the model's units, the middle of every frame's. `values` are nine a joint a frame (hsd-model.js's order).
function groundPace(model, values, frames) {
  if (frames < 2) return 0;
  const legs = retarget.limbs(retarget.skeletonOf(model)).legs, feet = legs.map(leg => leg[leg.length - 1]);
  const steps = [];
  let before = field.worlds(model, values, 0);
  for (let f = 1; f < frames; f++) {
    const now = field.worlds(model, values, f);
    const low = feet.reduce((a, b) => (now[a][13] <= now[b][13] ? a : b));
    const a = placeOf(before[low]), b = placeOf(now[low]);
    steps.push(Math.hypot(b[0] - a[0], b[2] - a[2]));
    before = now;
  }
  steps.sort((x, y) => x - y);
  return steps[Math.floor(steps.length / 2)];
}

// The animation with the hips' travel across the ground taken off evenly from the first frame to the last; `moved` is
// how far they went (in the model's units).
function withoutTravel(model, values, frames) {
  const count = model.joints.length, hips = retarget.limbs(retarget.skeletonOf(model)).hips;
  const out = Float32Array.from(values);
  if (frames < 2) return { values: out, moved: 0 };
  const start = placeOf(field.worlds(model, values, 0)[hips]), end = placeOf(field.worlds(model, values, frames - 1)[hips]);
  const travel = [end[0] - start[0], 0, end[2] - start[2]], moved = Math.hypot(travel[0], travel[2]);
  if (moved < 1e-6) return { values: out, moved: 0 };
  const parent = model.joints[hips].parent;
  for (let f = 0; f < frames; f++) {
    const share = f / (frames - 1), world = field.worlds(model, out, f), o = (f * count + hips) * 9;
    // the hips' world place moved back by their share of the travel, as a place under their parent
    let offset = travel.map(v => -v * share);
    if (parent >= 0) {
      const m = world[parent], columns = [0, 1, 2].map(c => [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]]);
      offset = columns.map(column => { const l2 = column[0] ** 2 + column[1] ** 2 + column[2] ** 2 || 1; return (column[0] * offset[0] + column[1] * offset[1] + column[2] * offset[2]) / l2; });
    }
    for (let k = 0; k < 3; k++) out[o + 6 + k] += offset[k];
  }
  return { values: out, moved };
}

// The animation played `pace` times as fast (slower under 1), frame by frame between its frames, its first and last
// frames kept (a loop still meets itself). Angles go the short way round between frames.
function atPace(values, frames, count, pace) {
  const length = Math.max(2, Math.round((frames - 1) / pace) + 1);
  const out = new Float32Array(length * count * 9), turn = 2 * Math.PI;
  for (let f = 0; f < length; f++) {
    const t = (f * (frames - 1)) / (length - 1), a = Math.min(frames - 1, Math.floor(t)), b = Math.min(frames - 1, a + 1), u = t - a;
    for (let i = 0; i < count * 9; i++) {
      const x = values[a * count * 9 + i], y = values[b * count * 9 + i], angle = i % 9 >= 3 && i % 9 < 6;
      const step = angle ? y - x - turn * Math.round((y - x) / turn) : y - x;
      out[f * count * 9 + i] = x + step * u;
    }
  }
  return { values: out, frames: length };
}

// One of the character's animations (`clip`, hsd-model.js parseClip on its model) made ready to stand in for `role`:
// { frames, values, pace (how much faster it plays than made, 1 for as made), moved (the travel taken off) }.
// `groundGoal`: how fast the game's own hero's feet pass the ground in its clip for the motion, a frame, in the game's
// units (groundPace), or null to play it at its own pace.
function prepare(model, clip, role, groundGoal = null) {
  const count = model.joints.length, { values, moved } = withoutTravel(model, clip.values, clip.frames);
  let out = { values, frames: clip.frames }, pace = 1;
  if (roleOf(role)?.paced && groundGoal > 0) {
    const own = groundPace(model, values, clip.frames);
    if (own > 0) pace = Math.min(MAX_PACE, Math.max(MIN_PACE, groundGoal / own));
    if (Math.abs(pace - 1) > 0.02) out = atPace(values, clip.frames, count, pace);
    else pace = 1;
  }
  return { frames: out.frames, values: out.values, pace, moved };
}

// The joints any of the clips move from the model's rest (by index in the model's joints)
function movedJoints(model, clips) {
  const count = model.joints.length, rest = field.restValues(model), moved = new Set();
  for (const clip of clips) for (let f = 0; f < clip.frames; f++) for (let j = 0; j < count; j++) {
    if (moved.has(j)) continue;
    for (let k = 3; k < 9; k++) if (Math.abs(clip.values[(f * count + j) * 9 + k] - rest[j * 9 + k]) > 1e-4) { moved.add(j); break; }
  }
  return moved;
}

// How fast the ground passes under the game's own hero in one of their clips (clip `index` of `pkx`, a frame, in their
// model's units): with their bent limbs where the game draws them (hero-snag.js), since a bent leg's own values aren't
// where its foot is
function goalPace(pkx, index) {
  const model = hsd.parseModel(pkx), clip = snag.withLimbsSet(model, snag.rigOfModel(model), hsd.parseClip(pkx, index), { pins: true });
  return groundPace(model, clip.values, clip.frames);
}

// The character's own animations picked for the field (`roles`, rolesOf), made ready, by the clip number `game` plays
// each motion at: a Map of { frames, values, pace, moved, role, index }. `goalOf(role)` is the pace to walk or run at
// (goalPace, in the game's units), or null for the animation's own.
function fieldClips(heroPkx, roles, game, goalOf = () => null) {
  const out = new Map();
  if (!roles || !ROLES.some(role => Number.isInteger(roles[role.id]))) return out;
  const model = hsd.parseModel(heroPkx);
  for (const role of ROLES) {
    const index = roles[role.id];
    if (!Number.isInteger(index) || index < 0 || index >= model.animations.length) continue;
    const clip = hsd.parseClip(heroPkx, index);
    if (clip.frames < 1) continue;
    out.set(role.slot[game], { ...prepare(model, clip, role.id, role.paced ? goalOf(role) : null), role: role.id, index });
  }
  return out;
}

// Of the joints the character's own animations turn (`moved`), those the game's files must turn too though the game's
// hero's moves turn none of them (`map`, hero-retarget.js matchJoints: -1 for those): the ones between joints the moves do
// turn (a Mixamo rig's collarbones, its shoulders hanging from them). A joint with none past it (a finger, a bag's
// strap) stays folded into the joint above it, as the files' model has it (imported-hero.js), keeping the model small.
function unfolded(model, map, moved) {
  const leads = new Set();
  for (let j = model.joints.length - 1; j >= 0; j--) if (map[j] >= 0 || leads.has(j)) { const parent = model.joints[j].parent; if (parent >= 0) leads.add(parent); }
  return new Set([...moved].filter(j => map[j] < 0 && leads.has(j)));
}

// An animation's values with `joints` held at the model's rest (`rest`, nine a joint): the folded ones, which move nothing
function heldAtRest(values, frames, rest, joints) {
  const count = rest.length / 9;
  for (let f = 0; f < frames; f++) for (const j of joints) values.set(rest.subarray(j * 9, j * 9 + 9), (f * count + j) * 9);
  return values;
}

module.exports = { ROLES, roleOf, rolesOf, cleanRoles, groundPace, withoutTravel, atPace, prepare, movedJoints, goalPace, fieldClips, unfolded, heldAtRest };
