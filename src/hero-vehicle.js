'use strict';

// The rides between places with the story's hero on them. Colosseum's world map rides Wes on his motorcycle (with Rui,
// or Umbreon and Espeon, in its sidecar) and XD's rides Michael on his scooter (with Jovi on the back once she follows
// him). Each is one model with the rider in it: the vehicle's joints and meshes, and the rider's own skeleton and
// meshes on a joint of the vehicle, seated as the rider sits (the rest pose) and moved by the vehicle's clips. Played as
// someone else (host/player.c, host/xd/player.c), the ride still showed Wes or Michael.
//
// This makes each vehicle model with the hero in the rider's place: the vehicle's file as it is, its rider's meshes
// taken off (the rider's joints stay, with nothing on them, so every joint the game or the vehicle's effects name keeps
// its number), and the hero's battle model (its joints, meshes and textures) added as the last child of the joint the
// rider sits on, after every joint the vehicle has. The hero sits as the rider sits:
//   - the rider's pose is first made as the game draws it (their arms and legs are bent by inverse kinematics, and
//     some joints pinned to others: hero-snag.js withLimbsSet);
//   - then moved onto the hero's skeleton as hero-field.js moves Michael's field clips (the same matched joints, the
//     hips and spine turned from rest as the rider's are, each leg bent by its knee), but not scaled by leg length: on a
//     vehicle the hero's hips go where the rider's are (on the seat), and each ankle where the rider's is (on the
//     footrest);
//   - each arm is then turned at the shoulder and elbow to put the wrist where the rider's is (on the handlebars), the
//     hand keeping its own turn.
// The hero's rest pose is the rider's rest pose moved over, so the hero sits with no clip playing, and each of the
// vehicle's clips that moves the rider moves the hero too (a clip of the hero's joints added to it). The hero's legs
// are made plain joints (the game would bend them for the battle's foot targets) and the hero's own clips are left out.
// The hero's textures are the battle model's own, so the HD textures and the Customize colours (hero-story.js) find
// them by their names as they do in battle.

const crypto = require('node:crypto');
const hsd = require('./hsd-model');
const retarget = require('./hero-retarget');
const field = require('./hero-field');
const snag = require('./hero-snag');

// The files' version: made again when it changes (raise it whenever what buildVehicle makes changes)
const VERSION = 1;
const PKX_HEADER = 0x40;
// JObj: its display objects at +0x10, child +8, next +0x0C, rotation from +0x14, translation from +0x2C
const JOBJ_CHILD = 0x08, JOBJ_NEXT = 0x0c, JOBJ_DOBJ = 0x10, JOBJ_ROTATION = 0x14, JOBJ_TRANSLATION = 0x2c;
const align32 = n => (n + 31) & ~31;

// Each game's vehicle models: the entry (`id`) in each of `archives` (their copies are the same), and the joint the
// rider's skeleton hangs from (`rider`, the root of the rider's joints, all of them its subtree, `joints` long). The rest
// of the vehicle stays: Rui, or Umbreon and Espeon, in the motorcycle's sidecar; Jovi on the back of the scooter.
const VEHICLES = {
  colosseum: [
    // Wes with Rui in the sidecar: the world map's, and the people archive's (with more joints of the motorcycle's)
    { id: 0x0c6b0400, name: 'bike_hizuki', archives: ['world_map.fsys'], rider: 93, joints: 54 },
    { id: 0x0c6b0400, name: 'bike_hizuki', archives: ['people_archive.fsys'], rider: 102, joints: 54 },
    // Wes with Umbreon and Espeon in the sidecar (and parked outside Outskirt Stand)
    { id: 0x0c6c0400, name: 'bike_pokemon', archives: ['world_map.fsys', 's1_out.fsys', 'people_archive.fsys'], rider: 115, joints: 54 },
  ],
  xd: [
    // Michael's three costumes (rinto_0..., 1..., 2...); the second and fourth with Jovi behind him (her skeleton first)
    { id: 0x206d0400, name: 'scooter_0100', archives: ['worldmap_char.fsys'], rider: 2, joints: 77 },
    { id: 0x206e0400, name: 'scooter_1100', archives: ['worldmap_char.fsys'], rider: 85, joints: 79 },
    { id: 0x206f0400, name: 'scooter_2100', archives: ['worldmap_char.fsys', 'd3_out.fsys', 'people_archive.fsys'], rider: 2, joints: 82 },
    { id: 0x20700400, name: 'scooter_3100', archives: ['worldmap_char.fsys'], rider: 85, joints: 83 },
    // the scooter made over (each costume): it hovers
    { id: 0x20710400, name: 'scooter_4100', archives: ['worldmap_char.fsys'], rider: 2, joints: 77 },
    { id: 0x20720400, name: 'scooter_5100', archives: ['worldmap_char.fsys'], rider: 2, joints: 81 },
    { id: 0x20730400, name: 'scooter_6100', archives: ['worldmap_char.fsys'], rider: 2, joints: 84 },
  ],
};

// Where the game finds a vehicle with a hero on it, in the folder of that hero's (host/player.c, host/xd/player.c):
// <archive's name without .fsys>/<entry id, 8 hex digits>.dat
const vehicleFile = (archive, id) => `${archive.replace(/\.fsys$/, '')}/${id.toString(16).padStart(8, '0')}.dat`;

// Each vehicle of the game's (VEHICLES) made with the hero (`heroPkx`, a battle model in Colosseum's layout) on it,
// from the disc's archives (`read(archive)`: its entries, as fsys.js reads them, or null when the disc hasn't it), each
// archive's copy from its own entry (one made once for copies that are the same): { files: [{ path (vehicleFile),
// data }], failed: { 'name (archive)': why } }. A vehicle that isn't as expected is left out (the game keeps the disc's).
function buildVehicles(game, heroPkx, read) {
  const files = [], failed = {}, made = new Map();
  for (const spec of VEHICLES[game] || []) for (const name of spec.archives) {
    try {
      const entry = read(name)?.find(each => each.id === spec.id);
      if (!entry) continue;
      const bytes = Buffer.from(entry.data()), key = `${spec.rider}:${crypto.createHash('sha256').update(bytes).digest('hex')}`;
      if (!made.has(key)) made.set(key, buildVehicle(bytes, heroPkx, spec));
      files.push({ path: vehicleFile(name, spec.id), data: made.get(key) });
    } catch (error) { failed[`${spec.name} (${name})`] = String(error?.message || error); }
  }
  return { files, failed };
}

// --- matrices ---------------------------------------------------------------------------------------------------------

function multiply(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return out;
}
function invertAffine(m) {
  const [a, b, c, , d, e, f, , g, h, i] = m, det = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e) || 1;
  const r = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, 0, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, 0,
    (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det, 0, 0, 0, 0, 1];
  for (let k = 0; k < 3; k++) r[12 + k] = -(r[k] * m[12] + r[4 + k] * m[13] + r[8 + k] * m[14]);
  return r;
}
const placeOf = m => [m[12], m[13], m[14]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = a => Math.hypot(a[0], a[1], a[2]);
function rotationOf(m) {
  const out = new Array(9);
  for (let c = 0; c < 3; c++) {
    const l = Math.hypot(m[c * 4], m[c * 4 + 1], m[c * 4 + 2]) || 1;
    for (let r = 0; r < 3; r++) out[c * 3 + r] = m[c * 4 + r] / l;
  }
  return out;
}
function mul3(a, b) {
  const out = new Array(9);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
  return out;
}
const transpose3 = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
// The turn by `angle` about `axis` (of length 1), as a 3x3
function turnAbout([x, y, z], angle) {
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c];
}

// Sets joint j's values on a frame so its turn in the model's space is `turn` (a 3x3), under its parent as posed
function setTurn(model, values, frame, world, j, turn) {
  const parent = model.joints[j].parent, mine = parent >= 0 ? mul3(transpose3(rotationOf(world[parent])), turn) : turn;
  values.set(retarget.eulerOf(mine), (frame * model.joints.length + j) * 9 + 3);
}

// --- the rider --------------------------------------------------------------------------------------------------------

// The joints of the subtree at `root` (hsd-model.js numbers a joint's subtree straight after it)
function subtree(model, root) {
  const out = [root];
  for (let j = root + 1; j < model.joints.length; j++) {
    let k = model.joints[j].parent;
    while (k > root) k = model.joints[k].parent;
    if (k !== root) break;
    out.push(j);
  }
  return out;
}

// The rider as a model of its own, as hero-retarget.js and hero-field.js read one: the joint the rider hangs from as its
// root (in its own place: the rider's model space is that joint's), then the rider's joints, with their meshes. Its rest
// pose is the one the rider's skin was bound in (each joint's inverse bind), which, as every hero's battle model's
// rest, stands upright, arms out; the rider's own rest pose sits on the vehicle, and is a clip here (riderPose).
function riderModel(vehicle, spec) {
  const joints = [vehicle.joints[spec.rider].parent, ...subtree(vehicle, spec.rider)], index = new Map(joints.map((j, k) => [j, k]));
  const rest = j => retarget.jointLocal(vehicle.joints[j].scale, vehicle.joints[j].rotation, vehicle.joints[j].translation);
  const vehicleWorld = j => (vehicle.joints[j].parent >= 0 ? multiply(vehicleWorld(vehicle.joints[j].parent), rest(j)) : rest(j));
  // each joint's place in the vehicle's space when the skin was bound: from its inverse bind, else from its parent's by
  // its rest values (the root, which the rider hangs from, as the vehicle has it at rest)
  const bound = [];
  joints.forEach((j, k) => {
    const inverse = k > 0 && vehicle.inverseBind[j];
    bound[k] = inverse ? invertAffine(Array.from(inverse)) : k ? multiply(bound[index.get(vehicle.joints[j].parent)], rest(j)) : vehicleWorld(j);
  });
  const draw = vehicle.draw.map(({ parts, node }) => (parts.every(part => index.has(part.joint))
    ? { parts: parts.map(part => ({ ...part, joint: index.get(part.joint) })), node } : { parts: [], node: null }));
  return {
    vehicleJoints: joints,
    joints: joints.map((j, k) => {
      if (!k) return { parent: -1, scale: [1, 1, 1], rotation: [0, 0, 0], translation: [0, 0, 0] };
      const parent = index.get(vehicle.joints[j].parent), local = multiply(invertAffine(bound[parent]), bound[k]);
      return { parent, scale: vehicle.joints[j].scale, rotation: retarget.eulerOf(rotationOf(local)), translation: placeOf(local) };
    }),
    // a skinned vertex is kept in the vehicle's space as bound, which each inverse bind takes to its joint's own: the
    // rider's joints as bound, in the rider's space, then put it in the rider's space
    inverseBind: joints.map((j, k) => (k && vehicle.inverseBind[j] ? vehicle.inverseBind[j] : null)),
    draw, shapes: vehicle.shapes.filter(shape => shape.drawIndex.every(d => draw[d].parts.length)),
  };
}

// The rider's pose on each frame of a clip of the vehicle's (nine values for each of its joints, as hsd-model.js bakes
// them), as the game draws it, in the rider's own model's joints: its root at rest (the rider's model space is its
// root joint's), the rider's joints as the vehicle has them.
function riderPose(vehicle, rig, rider, clip) {
  const drawn = snag.withLimbsSet(vehicle, rig, clip, { pins: true });
  const count = vehicle.joints.length, mine = rider.joints.length, values = new Float32Array(clip.frames * mine * 9);
  for (let frame = 0; frame < clip.frames; frame++) {
    rider.vehicleJoints.forEach((j, k) => {
      const at = (frame * mine + k) * 9;
      if (!k) values.set([1, 1, 1, 0, 0, 0, 0, 0, 0], at);
      else values.set(drawn.values.subarray((frame * count + j) * 9, (frame * count + j + 1) * 9), at);
    });
  }
  return { frames: clip.frames, values };
}

// --- the hero on it ---------------------------------------------------------------------------------------------------

// What moving the rider's pose onto the hero needs: hero-field.js's rig, with the hips' middle and the ankles where the
// rider's are rather than scaled about the hero's own, and no feet put on the ground; and each arm's shoulder, elbow and
// wrist, with the rider's wrist it reaches for
function rideRig(rider, hero) {
  const rig = field.rigFor(rider, hero);
  const sk = retarget.skeletonOf(hero), limbs = retarget.limbs(sk), at = sk.world.map(placeOf);
  const arms = limbs.arms.map(chain => {
    const groups = field.placeGroups(at, chain, sk.height);
    if (groups.length < 4) return null;
    const [shoulder, elbow, wrist] = groups.slice(1, 4).map(group => group[group.length - 1]);
    const goal = rig.match.map[wrist];
    return goal >= 0 ? { shoulder, elbow, wrist, goal } : null;
  }).filter(Boolean);
  return { ...rig, legScale: 1, heroCentre: rig.michaelCentre, hAnkles: rig.mAnkles, hFeet: { ground: 0, soles: rig.hLegs.map(() => []) }, arms };
}

// Each arm turned at the shoulder, then the elbow (a few passes) to put its wrist where the rider's is; the wrist keeps
// the turn it had in the model's space
function handsOn(hero, rider, rig, pose, moved) {
  const values = Float32Array.from(moved.values);
  for (let frame = 0; frame < moved.samples; frame++) {
    const goals = field.worlds(rider, pose.values, Math.min(frame, pose.frames - 1));
    let world = field.worlds(hero, values, frame);
    for (const arm of rig.arms) {
      const goal = placeOf(goals[arm.goal]), held = rotationOf(world[arm.wrist]);
      for (let pass = 0; pass < 8; pass++) for (const j of [arm.elbow, arm.shoulder]) {
        const from = sub(placeOf(world[arm.wrist]), placeOf(world[j])), to = sub(goal, placeOf(world[j]));
        const axis = cross(from, to), sine = length(axis) / ((length(from) * length(to)) || 1);
        if (sine < 1e-6) continue;
        const angle = Math.atan2(sine, dot(from, to) / ((length(from) * length(to)) || 1));
        setTurn(hero, values, frame, world, j, mul3(turnAbout(axis.map(v => v / length(axis)), angle), rotationOf(world[j])));
        world = field.worlds(hero, values, frame);
      }
      setTurn(hero, values, frame, world, arm.wrist, held);
      world = field.worlds(hero, values, frame);
    }
  }
  return { ...moved, values };
}

// The hero's pose for the rider's
function heroPose(hero, rider, rig, pose) {
  const moved = field.fieldClip(rider, hero, rig, pose);
  return handsOn(hero, rider, rig, pose, moved);
}

// --- the file ---------------------------------------------------------------------------------------------------------

const asPkx = dat => { const pkx = Buffer.concat([Buffer.alloc(PKX_HEADER), dat]); pkx.writeUInt32BE(dat.length, 0); return pkx; };

// The hero's .dat (from a Colosseum-layout pkx) with its legs made plain joints and the pins on joints the poses set
// taken off (hero-field.js rigEdits), and its rest pose `rest` (nine values a joint; the root's left as it is)
function heroDat(heroPkx, match, rest) {
  const bytes = Buffer.from(heroPkx.subarray(PKX_HEADER, PKX_HEADER + heroPkx.readUInt32BE(0)));
  const rig = field.rigEdits(bytes, match), dat = field.readDat(bytes), { pointer } = field.reader(dat), joints = field.jointOffsets(dat, field.sceneSet(dat));
  const drop = new Set();
  for (const j of rig.plain) dat.data.writeUInt32BE((dat.data.readUInt32BE(joints[j] + 4) & ~0x600000) >>> 0, joints[j] + 4);
  for (const j of [...rig.plain, ...rig.unpinned]) if (pointer(joints[j] + 0x3c)) drop.add(joints[j] + 0x3c);
  for (const at of drop) dat.data.writeUInt32BE(0, at);
  dat.pointers = dat.pointers.filter(at => !drop.has(at));
  joints.forEach((at, j) => {
    if (!j) return;
    for (let k = 0; k < 3; k++) {
      dat.data.writeFloatBE(rest[j * 9 + 3 + k], at + JOBJ_ROTATION + k * 4);
      dat.data.writeFloatBE(rest[j * 9 + 6 + k], at + JOBJ_TRANSLATION + k * 4);
    }
  });
  return dat;
}

// The AnimJoint tree of the joints from `first` on (it, its children, its next siblings and theirs), keying `keyed[j]`'s
// channels of joint j (numbered from `first`) with `clip`'s values; returns the first node's offset
function addJointsClip(added, dat, first, clip, { end, flags }, keyed, tolerances) {
  const { pointer } = field.reader(dat), count = keyed.length;
  let next = 0;
  const node = () => {
    const j = next++, anim = added.alloc(0x14);
    if (j >= count) throw new Error('A ride doesn\'t fit the hero\'s skeleton.');
    if (!keyed[j].size) return anim;
    const aobj = added.alloc(0x10);
    aobj.buffer.writeUInt32BE(flags, 0);
    aobj.buffer.writeFloatBE(end, 4);
    let previous = null;
    for (let channel = 0; channel < 9; channel++) {
      if (!keyed[j].has(channel)) continue;
      const values = new Float32Array(clip.samples);
      for (let frame = 0; frame < clip.samples; frame++) values[frame] = clip.values[(frame * count + j) * 9 + channel];
      const keys = field.encodeTrack(values, tolerances[Math.floor(channel / 3)]);
      const fobj = added.alloc(0x14), data = added.alloc(keys.length, 1);
      keys.copy(data.buffer);
      fobj.buffer.writeUInt32BE(keys.length, 4);
      fobj.buffer.writeUInt8([8, 9, 10, 1, 2, 3, 5, 6, 7][channel], 0x0c);
      added.pointer(fobj, 0x10, data.at);
      added.pointer(previous || aobj, previous ? 0 : 8, fobj.at);
      previous = fobj;
    }
    added.pointer(anim, 8, aobj.at);
    return anim;
  };
  const walk = start => {
    let head = null, previous = null;
    for (let joint = start; joint; joint = pointer(joint + JOBJ_NEXT)) {
      const anim = node(), child = walk(pointer(joint + JOBJ_CHILD));
      if (child) added.pointer(anim, 0, child.at);
      if (previous) added.pointer(previous, 4, anim.at);
      else head = anim;
      previous = anim;
    }
    return head;
  };
  const head = walk(first);
  if (next !== count) throw new Error('A ride doesn\'t fit the hero\'s skeleton.');
  return head.at;
}

// The node of each joint of a clip's AnimJoint tree, paired with the joints as the game pairs them (pre-order); a joint
// past the tree's end has none
function animNodes(dat, set, root) {
  const { pointer } = field.reader(dat), out = [];
  const walk = (joint, anim) => {
    for (; joint; joint = pointer(joint + JOBJ_NEXT), anim = anim ? pointer(anim + 4) : 0) {
      out.push(anim);
      walk(pointer(joint + JOBJ_CHILD), anim ? pointer(anim) : 0);
    }
  };
  walk(pointer(set), root);
  return out;
}

// The vehicle model (an archive entry's bytes, an HSD .dat) with the hero (`heroPkx`, a battle model in Colosseum's
// layout) in the rider's place. `spec` is the vehicle's VEHICLES row.
function buildVehicle(vehicleBytes, heroPkx, spec) {
  const vehiclePkx = asPkx(vehicleBytes), vehicle = hsd.parseModel(vehiclePkx), hero = hsd.parseModel(heroPkx);
  const riderJoints = subtree(vehicle, spec.rider), seat = vehicle.joints[spec.rider].parent;
  if (riderJoints.length !== spec.joints || seat < 0) throw new Error(`${spec.name} isn't as expected.`);
  // the hero goes after every joint the vehicle has: the seat's subtree must run to the last
  if (subtree(vehicle, seat).length !== vehicle.joints.length - seat) throw new Error(`${spec.name} isn't as expected.`);
  const rider = riderModel(vehicle, spec), vehicleRig = snag.rigOfModel(vehicle), rig = rideRig(rider, hero);

  // the rider's rest pose, then each clip that moves the rider, moved onto the hero
  const restClip = { frames: 1, values: Float32Array.from(vehicle.joints.flatMap(joint => [...joint.scale, ...joint.rotation, ...joint.translation])) };
  const heroRest = field.restValues(hero), seated = heroPose(hero, rider, rig, riderPose(vehicle, vehicleRig, rider, restClip));
  field.steadyTurns(seated.values, 1, heroRest);
  const rest = seated.values.subarray(0, hero.joints.length * 9);
  const dat0 = field.readDat(vehicleBytes), set0 = field.sceneSet(dat0), slots = field.clipSlots(vehicleBytes);
  const longer = field.longerClips(vehicleBytes, slots);
  const riderSet = new Set(riderJoints);
  const clips = slots.map((slot, index) => {
    // only a clip that moves the rider's joints: the others leave the hero seated (the seat's moves move the hero as
    // they moved the rider)
    if (!slot || !slotMoves(dat0, set0, index, riderSet)) return null;
    const raw = hsd.parseClip(longer, index);
    if (raw.frames !== Math.ceil(slot.end) + 1) throw new Error(`${spec.name} isn't as expected.`);
    const moved = heroPose(hero, rider, rig, riderPose(vehicle, vehicleRig, rider, raw));
    field.steadyTurns(moved.values, moved.samples, rest);
    return { ...moved, end: slot.end, flags: slot.flags };
  });
  const keyed = field.movedChannels(clips.filter(Boolean), rest);
  const tolerances = [1e-4, Math.PI / 3600, rig.height * 1e-4];

  // the vehicle's file, the rider's meshes off its joints
  const dat = field.readDat(vehicleBytes), { pointer } = field.reader(dat), set = field.sceneSet(dat), joints = field.jointOffsets(dat, set);
  const off = new Set();
  for (const j of riderJoints) if (pointer(joints[j] + JOBJ_DOBJ)) off.add(joints[j] + JOBJ_DOBJ);
  const riderMeshes = [...off].map(at => dat.data.readUInt32BE(at));
  for (const at of off) dat.data.writeUInt32BE(0, at);
  dat.pointers = dat.pointers.filter(at => !off.has(at));

  // the hero's .dat after it, its pointers moved with it
  const h = heroDat(heroPkx, rig.match, rest), hset = field.sceneSet(h), heroRoot = field.reader(h).pointer(hset);
  const added = new field.Added(align32(dat.data.length)), lead = added.base - dat.data.length;
  const block = added.alloc(h.data.length, 32), heroBase = block.at;
  h.data.copy(block.buffer);
  for (const at of h.pointers) added.pointer(block, at, h.data.readUInt32BE(at) + heroBase);
  // ...as the seat joint's last child
  const link = (at, target) => { dat.data.writeUInt32BE(target, at); if (!dat.pointers.includes(at)) dat.pointers.push(at); };
  let last = pointer(joints[seat] + JOBJ_CHILD);
  if (!last) link(joints[seat] + JOBJ_CHILD, heroBase + heroRoot);
  else {
    while (pointer(last + JOBJ_NEXT)) last = pointer(last + JOBJ_NEXT);
    link(last + JOBJ_NEXT, heroBase + heroRoot);
  }
  // each clip that moves the rider moves the hero: the hero's joints' nodes as the seat's last child's in its tree
  const lists = field.reader(dat).list(pointer(set + 4)), linked = new Set();
  clips.forEach((clip, index) => {
    if (!clip) return;
    const nodes = animNodes(dat, set, lists[index]), seatNode = nodes[seat];
    if (!seatNode) return;
    const first = addJointsClip(added, h, heroRoot, clip, clip, keyed, tolerances);
    let at = seatNode;
    if (pointer(at)) for (at = pointer(at); pointer(at + 4);) at = pointer(at + 4);
    const place = at === seatNode ? seatNode : at + 4;
    // (two clips sharing the seat's nodes would share the hero's)
    if (linked.has(place)) throw new Error(`${spec.name} isn't as expected.`);
    linked.add(place);
    link(place, first);
  });
  const file = field.writeDat(dat, Buffer.concat([Buffer.alloc(lead), added.bytes()]), added.pointers.map(at => at + lead));
  // what's left out: the rider's meshes and the hero's file but its joints (its scene, clips, material animations),
  // where nothing kept points to them
  const objects = field.objectsOf(field.readDat(file)), goes = objects.reach(riderMeshes);
  const end = heroBase + h.data.length;
  return field.compactDat(file, objects.starts, new Set(objects.starts.filter((at, r) => goes.has(r) || (at >= heroBase && at < end))));
}

// Whether clip `index` of the set keys any joint of `joints`
function slotMoves(dat, set, index, joints) {
  const { pointer, list } = field.reader(dat), root = list(pointer(set + 4))[index];
  let moves = false;
  const walk = (joint, anim, j) => {
    for (; joint; joint = pointer(joint + JOBJ_NEXT), anim = anim ? pointer(anim + 4) : 0) {
      const mine = j.next++;
      if (anim && pointer(anim + 8) && joints.has(mine)) moves = true;
      walk(pointer(joint + JOBJ_CHILD), anim ? pointer(anim) : 0, j);
    }
  };
  walk(pointer(set), root, { next: 0 });
  return moves;
}

module.exports = {
  VERSION, VEHICLES, vehicleFile, buildVehicles, buildVehicle,
  // for the tests
  riderModel, rideRig, subtree,
};
