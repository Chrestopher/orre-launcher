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
//   - walking and running are timed to the game's own hero's clips for them: the game moves a person by the length of
//     its walk and run clips, a PeopleInfo row's walk or run distance each time the clip plays through
//     (people.c peopleSetMotionIndex, peopleMoveAlongAngle), so a longer clip walks slower. Played over as many frames
//     as the hero's clip, the character moves as fast as the hero; its feet slide as much as its stride is longer or
//     shorter than the hero's, which no timing changes.

const hsd = require('./hsd-model');
const field = require('./hero-field');
const retarget = require('./hero-retarget');

// The motions an animation can stand in for, and the ones picked (hero-colors.js, which the page shares)
const { ROLES, rolesOf } = require('./hero-colors');
const roleOf = id => ROLES.find(role => role.id === id) || null;

// Roles as the page sends them, kept to what the entry has
function cleanRoles(entry, roles) {
  return rolesOf({ ...entry, roles: roles && typeof roles === 'object' ? roles : {} });
}

const placeOf = m => [m[12], m[13], m[14]];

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
// `frames`: how many frames the game's own hero's clip for the motion has (its end frame and the one it loops back to),
// for walking and running to take as long; null to keep the animation's own.
function prepare(model, clip, role, frames = null) {
  const count = model.joints.length, { values, moved } = withoutTravel(model, clip.values, clip.frames);
  if (!roleOf(role)?.paced || !(frames > 1) || clip.frames < 2 || frames === clip.frames) return { frames: clip.frames, values, pace: 1, moved };
  const pace = (clip.frames - 1) / (frames - 1), out = atPace(values, clip.frames, count, pace);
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

// How many frames a people model's clip has (`peopleDat`, a bare .dat; hero-field.js clipSlots): its end frame and the
// frame it loops back to, as the game counts it to pace walking and running. Null for an empty slot.
function clipFrames(peopleDat, index) {
  const slot = field.clipSlots(peopleDat)[index];
  return slot ? Math.ceil(slot.end) + 1 : null;
}

// The character's own animations picked for the field (`roles`, rolesOf), made ready, by the clip number `game` plays
// each motion at: a Map of { frames, values, pace, moved, role, index }. `framesOf(role)` is how many frames to walk or
// run over (the game's hero's clip's, clipFrames), or null for the animation's own.
function fieldClips(heroPkx, roles, game, framesOf = () => null) {
  const out = new Map();
  if (!roles || !ROLES.some(role => Number.isInteger(roles[role.id]))) return out;
  const model = hsd.parseModel(heroPkx);
  for (const role of ROLES) {
    const index = roles[role.id];
    if (!Number.isInteger(index) || index < 0 || index >= model.animations.length) continue;
    const clip = hsd.parseClip(heroPkx, index);
    if (clip.frames < 1) continue;
    out.set(role.slot[game], { ...prepare(model, clip, role.id, role.paced ? framesOf(role) : null), role: role.id, index });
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

module.exports = { ROLES, roleOf, rolesOf, cleanRoles, withoutTravel, atPace, prepare, movedJoints, clipFrames, fieldClips, unfolded, heldAtRest };
