'use strict';

// Posing a model's skeleton without drawing it (model-rig.js draws), for the Pokémon's walks (pokemon-walk.js): each
// joint's place from nine values a joint (scale, rotation, translation), where its vertices are, and turning and moving
// its joints in the model's space. Matrices are 4x4, column-major; turns are 3x3, column-major.

const IDENTITY3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => times(a, 1 / (length(a) || 1));
const place = m => [m[12], m[13], m[14]];

function multiply(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) {
    const x = b[c * 4], y = b[c * 4 + 1], z = b[c * 4 + 2], w = c === 3 ? 1 : 0;
    out[c * 4] = a[0] * x + a[4] * y + a[8] * z + a[12] * w;
    out[c * 4 + 1] = a[1] * x + a[5] * y + a[9] * z + a[13] * w;
    out[c * 4 + 2] = a[2] * x + a[6] * y + a[10] * z + a[14] * w;
    out[c * 4 + 3] = w;
  }
  return out;
}
const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
// null for a matrix flattened to nothing (a joint scaled to 0)
function invert(m) {
  const [a, b, c, , d, e, f, , g, h, i] = m, det = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e);
  if (!(Math.abs(det) > 1e-12)) return null;
  const r = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, 0, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, 0,
    (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det, 0, 0, 0, 0, 1];
  for (let k = 0; k < 3; k++) r[12 + k] = -(r[k] * m[12] + r[4 + k] * m[13] + r[8 + k] * m[14]);
  return r;
}
function mul3(a, b) {
  const out = new Array(9);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
  return out;
}
const apply3 = (m, [x, y, z]) => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
const transpose3 = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
// The turn in a matrix's (or turn's) columns, squared up: each of length 1, at right angles
function turnOf(m, stride = m.length === 9 ? 3 : 4) {
  let x = [m[0], m[1], m[2]], y = [m[stride], m[stride + 1], m[stride + 2]];
  const z = [m[stride * 2], m[stride * 2 + 1], m[stride * 2 + 2]];
  if (length(x) < 1e-9) x = cross(y, z);
  x = unit(x);
  y = sub(y, times(x, dot(x, y)));
  if (length(y) < 1e-9) y = cross(z, x);
  y = unit(y);
  let w = cross(x, y);
  if (dot(w, z) < 0) w = times(w, -1);   // (a mirrored joint stays mirrored)
  return [...x, ...y, ...w];
}
function turnAbout(axis, angle) {
  const [x, y, z] = unit(axis), c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c];
}
// The shortest turn from one direction to another
function turnBetween(from, to) {
  const a = unit(from), b = unit(to), axis = cross(a, b), s = length(axis), c = dot(a, b);
  if (s < 1e-7) return c > 0 ? IDENTITY3 : turnAbout(Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]), Math.PI);
  return turnAbout(axis, Math.atan2(s, c));
}
// A turn part of the way (1 the whole of it)
function partTurn(turn, part) {
  const c = Math.max(-1, Math.min(1, (turn[0] + turn[4] + turn[8] - 1) / 2)), angle = Math.acos(c);
  if (angle < 1e-5) return IDENTITY3;
  let axis = [turn[5] - turn[7], turn[6] - turn[2], turn[1] - turn[3]];
  if (length(axis) < 1e-5) axis = [Math.sqrt(Math.max(0, (turn[0] + 1) / 2)), Math.sqrt(Math.max(0, (turn[4] + 1) / 2)), Math.sqrt(Math.max(0, (turn[8] + 1) / 2))];
  return turnAbout(axis, angle * part);
}
// The rotation as a joint's values have it: about X, then Y, then Z; the one nearest `near`, of those that are the same
function eulerOf(r, near = null) {
  const sy = Math.max(-1, Math.min(1, -r[2]));
  const e = Math.abs(sy) < 0.99999 ? [Math.atan2(r[5], r[8]), Math.asin(sy), Math.atan2(r[1], r[0])] : [Math.atan2(-r[7], r[4]), Math.asin(sy), 0];
  if (!near) return e;
  let best = null;
  for (const each of [e, [e[0] + Math.PI, Math.PI - e[1], e[2] + Math.PI]]) {
    const turned = each.map((v, k) => v + 2 * Math.PI * Math.round((near[k] - v) / (2 * Math.PI)));
    const far = turned.reduce((sum, v, k) => sum + (v - near[k]) ** 2, 0);
    if (!best || far < best.far) best = { far, turned };
  }
  return best.turned;
}
function rotation(x, y, z) {
  const sx = Math.sin(x), cx = Math.cos(x), sy = Math.sin(y), cy = Math.cos(y), sz = Math.sin(z), cz = Math.cos(z);
  return [cz * cy, sz * cy, -sy, cz * sx * sy - cx * sz, sz * sx * sy + cx * cz, cy * sx, cz * cx * sy + sx * sz, sz * cx * sy - sx * cz, cy * cx];
}

// Joint j's matrix in the model's space, made from its values (nine a joint from `at`) and its parent's, into `world`,
// and the scale it passes on into `scales`, as the game makes them (model-rig.js posePlain)
function step(joints, values, at, world, scales, j) {
  const { parent, classicalScale } = joints[j], o = at + j * 9, up = parent >= 0 ? scales[parent] : null;
  const s = [values[o], values[o + 1], values[o + 2]], q = rotation(values[o + 3], values[o + 4], values[o + 5]), m = new Array(16);
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) m[c * 4 + r] = q[c * 3 + r] * s[c] * (up && Math.abs(up[r]) > 1e-3 ? up[c] / up[r] : 1);
    m[c * 4 + 3] = 0;
  }
  m[12] = values[o + 6]; m[13] = values[o + 7]; m[14] = values[o + 8]; m[15] = 1;
  scales[j] = classicalScale ? up : up ? [s[0] * up[0], s[1] * up[1], s[2] * up[2]] : s;
  world[j] = parent >= 0 ? multiply(world[parent], m) : m;
}
// Every joint's
function worlds(joints, values, at = 0) {
  const world = new Array(joints.length), scales = new Array(joints.length);
  for (let j = 0; j < joints.length; j++) step(joints, values, at, world, scales, j);
  return world;
}

// Where the model's vertices are with its joints at `world`, each with the joint that moves it most: at most `most` of
// them, taken evenly, and (but with `every`) only those there to see (model-rig.js's draw matrices)
function vertices(model, world, most = Infinity, every = false) {
  const inverse = model.inverseBind.map(m => m && Array.from(m));
  const node = ({ owner, skeleton, kind }) => {
    if (kind === 'bind') return inverse[skeleton] ? invert(inverse[skeleton]) : null;
    const frame = kind === 'root' || !inverse[skeleton] ? world[skeleton] : multiply(world[skeleton], inverse[skeleton]), back = invert(frame);
    return back && multiply(back, world[owner]);
  };
  const draw = model.draw.map(({ parts, node: own }) => {
    const m = new Array(16).fill(0);
    let main = parts[0];
    for (const part of parts) {
      const matrix = part.inverse && inverse[part.joint] ? multiply(world[part.joint], inverse[part.joint]) : world[part.joint];
      for (let e = 0; e < 16; e++) m[e] += matrix[e] * part.weight;
      if (part.weight > main.weight) main = part;
    }
    const turned = own ? node(own) : null;
    // a part scaled away to nothing isn't there to see
    const hidden = Math.abs(m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5])) < 1e-4;
    return { m: turned ? multiply(m, turned) : m, joint: hidden ? -1 : main.joint };
  });
  const total = model.shapes.reduce((sum, shape) => sum + shape.drawIndex.length, 0), step = Math.max(1, total / most), out = [];
  let seen = 0, next = 0;
  for (const shape of model.shapes) for (let i = 0; i < shape.drawIndex.length; i++) {
    if (seen++ < next) continue;
    next += step;
    const { m, joint } = draw[shape.drawIndex[i]];
    if (joint < 0 && !every) continue;
    out.push({ at: apply(m, [shape.position[i * 3], shape.position[i * 3 + 1], shape.position[i * 3 + 2]]), joint });
  }
  return every ? out : out.filter(({ at }) => at.every(Number.isFinite));
}

// A model's values as its meshes are bound to its joints, which is how it was made: standing, or stretched out
function boundValues(model) {
  const { joints } = model, values = new Float32Array(joints.length * 9), world = [], scales = [];
  joints.forEach((joint, j) => {
    const o = j * 9, bound = model.inverseBind[j] && invert(Array.from(model.inverseBind[j])), back = joint.parent >= 0 ? invert(world[joint.parent]) : null;
    values.set([...joint.scale, ...joint.rotation, ...joint.translation], o);
    if (bound && (back || joint.parent < 0)) {
      const local = back ? multiply(back, bound) : bound;
      values.set([...eulerOf(turnOf(local)), local[12], local[13], local[14]], o + 3);
    }
    step(joints, values, 0, world, scales, j);
  });
  return values;
}

function boundsOf(points) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const { at } of points) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], at[k]); high[k] = Math.max(high[k], at[k]); }
  return { low, high };
}

// A model's joints being posed: `values` (nine a joint, changed in place from `at` on) and `world`, kept in step
class Pose {
  constructor(joints, values, at = 0) {
    Object.assign(this, { joints, values, at, world: worlds(joints, values, at) });
  }
  refresh() { this.world = worlds(this.joints, this.values, this.at); }
  place(j) { return place(this.world[j]); }
  // the joint's turn in the model's space made `turn`, about where it is
  setTurn(j, turn) {
    const o = this.at + j * 9, parent = this.joints[j].parent;
    const up = parent >= 0 ? turnOf(this.world[parent]) : IDENTITY3;
    const mine = eulerOf(mul3(transpose3(up), turn), [this.values[o + 3], this.values[o + 4], this.values[o + 5]]);
    for (let k = 0; k < 3; k++) this.values[o + 3 + k] = mine[k];
    this.refresh();
  }
  turn(j, by) { this.setTurn(j, mul3(by, turnOf(this.world[j]))); }
  // the joint (and all on it) put at `to` in the model's space
  put(j, to) {
    const o = this.at + j * 9, parent = this.joints[j].parent, back = parent >= 0 ? invert(this.world[parent]) : null;
    if (parent >= 0 && !back) return;
    const mine = back ? apply(back, to) : to;
    for (let k = 0; k < 3; k++) this.values[o + 6 + k] = mine[k];
    this.refresh();
  }
  // a limb bent so that its end (a joint on `end`, `reach` on from it) is at `to`: the thigh and the shin turned, the
  // knee kept the way it bends now, or bent toward `pole`
  bend(hip, knee, end, to, pole = null) {
    const h = this.place(hip), k = this.place(knee), e = this.place(end), thigh = length(sub(k, h)), shin = length(sub(e, k));
    const toward = sub(to, h), far = length(toward);
    if (thigh < 1e-5 || shin < 1e-5 || far < 1e-5) return;
    const u = times(toward, 1 / far), d = Math.min(Math.max(far, Math.abs(thigh - shin) * 1.001 + 1e-5), (thigh + shin) * 0.9995);
    const along = (thigh * thigh - shin * shin + d * d) / (2 * d), out = Math.sqrt(Math.max(0, thigh * thigh - along * along));
    if (!pole) {
      const line = unit(sub(e, h));
      pole = sub(k, h);
      pole = sub(pole, times(line, dot(pole, line)));
      if (length(pole) < 1e-3 * thigh) pole = [0, 0, 1];
      pole = apply3(turnBetween(line, u), pole);
    }
    pole = sub(pole, times(u, dot(pole, u)));
    if (length(pole) < 1e-6) return;
    const bent = add(h, add(times(u, along), times(unit(pole), out)));
    this.turn(hip, turnBetween(sub(k, h), sub(bent, h)));
    this.turn(knee, turnBetween(sub(this.place(end), this.place(knee)), sub(add(h, times(u, d)), this.place(knee))));
  }
}

module.exports = { IDENTITY3, sub, add, times, dot, cross, length, unit, place, multiply, apply, invert, mul3, apply3, transpose3, turnOf, turnAbout, turnBetween, partTurn,
  eulerOf, rotation, step, worlds, vertices, boundValues, boundsOf, Pose };
