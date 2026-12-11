"""Every Pokémon's walk and run from the player's own 3DS ROM, for the launcher's walking Pokémon.

usage: walks.py ROM OUT [NATIONAL...]

Each Pokémon's model in the 3DS games comes with a set of field motions (its slot's seventh archive in /a/0/9/4): a
standing one (0), a walk (2) and a run (3), which they never show. This reads them all, every form and female model
with a set of its own too, into one file the launcher (src/walk-motions.js) reads:

  'PKWK', u32 the header's length (little-endian, as everything here), the header (JSON), then each Pokémon's bytes.
  The header: {version, pokemon: [{n: National Dex number, f: form, w: 1 for a female model, at, size}]}, `at` counted
  from the header's end. The bytes are zlib's, of:
    u16 bones, u16 points, u16 walk frames, u16 run frames, u16 standing frames
    each bone, parents first in the order convert.py gives the model's joints: i16 its parent (-1), u8 its name's
      length, the name, 9 f32 at rest (scale, rotation, translation), 9 f32 as it stands, as the model's joints have
      them (the translation in the model's units, a scale with its parent's undone where the bone compensates for it)
    each point, some of its model's vertices as it stands: u16 the bone that moves it most, 3 f32
    the walk, then the run, then standing: for each bone a u16 of which of its nine values move, then each value: 2 f32 (the lowest,
      and the step) and a u16 a frame (how many steps up from the lowest, then how many more each frame, modulo 65536)
      for one that moves, its f32 for one that doesn't
Nothing of it goes anywhere but the player's own data folder.
"""
import json
import math
import multiprocessing
import os
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gfmodel     # noqa: E402
import gfmotion    # noqa: E402
import rom3ds      # noqa: E402

VERSION = 2
UNIT = 0.1         # 3DS centimetres to the model's units (convert.py's UNIT, ten times over as its scene composer does)
STAND, WALK, RUN = 0, 2, 3
POINTS = 600
MOST = 150   # frames of standing
STEP = [1e-3] * 6 + [2e-3] * 3   # what a value is kept to: scales, turns (radians), places (the model's units)


def order_of(skeleton):
    """The bones' order as the converter's _prepare_skeleton has it (depth first), and each one's parent's place."""
    by_name = {b['name']: i for i, b in enumerate(skeleton)}
    children, roots = [[] for _ in skeleton], []
    for i, b in enumerate(skeleton):
        p = by_name.get(b['parent']) if b['parent'] else None
        (children[p] if p is not None and p != i else roots).append(i)
    order, seen = [], set()

    def walk(i):
        if i in seen:
            return
        seen.add(i)
        order.append(i)
        for c in children[i]:
            walk(c)
    for r in roots + list(range(len(skeleton))):
        walk(r)
    place = {i: k for k, i in enumerate(order)}
    parents = []
    for i in order:
        p = by_name.get(skeleton[i]['parent']) if skeleton[i]['parent'] else None
        parents.append(place[p] if p is not None and p != i else -1)
    return order, parents


def sample(skeleton, order, parents, motion, frames):
    """Each bone's nine values on each frame, as the model's joints have them."""
    moved = motion['bones'] if motion else {}
    raw = []
    for i in order:
        b, mb = skeleton[i], moved.get(skeleton[i]['name'])
        rest = list(b['scale']) + list(b['rotation']) + list(b['translation'])
        if not mb:
            raw.append([[v] * frames for v in rest])
            continue
        tl, tracks = [float(f) for f in range(frames)], mb['tracks']
        values = [gfmotion.evaluate_timeline(tracks[k], tl, rest[k]) for k in (0, 1, 2)]
        if tracks[3] or tracks[4] or tracks[5]:
            if mb['is_axis_angle']:
                turn = [gfmotion.evaluate_timeline(tracks[k], tl, 0.0) for k in (3, 4, 5)]
                turn = [gfmotion.axis_angle_to_euler_xyz(*r) for r in zip(*turn)]
                values += [list(v) for v in zip(*turn)]
            else:
                values += [gfmotion.evaluate_timeline(tracks[k], tl, rest[k]) for k in (3, 4, 5)]
        else:
            values += [[rest[k]] * frames for k in (3, 4, 5)]
        values += [gfmotion.evaluate_timeline(tracks[k], tl, rest[k]) for k in (6, 7, 8)]
        raw.append(values)
    out = []
    for k, i in enumerate(order):
        values, p = raw[k], parents[k]
        if p >= 0 and skeleton[i].get('flags', 0) & 1:   # (it compensates its parent's scale: convert.py _uncompensated)
            scale = [[s / q if abs(q) > 1e-4 else s for s, q in zip(values[c], raw[p][c])] for c in range(3)]
        else:
            scale = values[:3]
        turns = [list(values[3 + c]) for c in range(3)]
        for f in range(1, frames):   # (each turn on from the last, so that the keys between them don't spin)
            last = [turns[c][f - 1] for c in range(3)]
            x, y, z = (turns[c][f] for c in range(3))
            best = None
            for e in ((x, y, z), (x + math.pi, math.pi - y, z + math.pi)):
                e = [v + 2 * math.pi * round((w - v) / (2 * math.pi)) for v, w in zip(e, last)]
                far = sum((v - w) ** 2 for v, w in zip(e, last))
                if best is None or far < best[0]:
                    best = (far, e)
            for c in range(3):
                turns[c][f] = best[1][c]
        out.append(scale + turns + [[v * UNIT for v in values[6 + c]] for c in range(3)])
    return out


def local(v):
    s, r, t = v[:3], v[3:6], v[6:]
    sx, cx, sy, cy, sz, cz = math.sin(r[0]), math.cos(r[0]), math.sin(r[1]), math.cos(r[1]), math.sin(r[2]), math.cos(r[2])
    return [[cz * cy * s[0], (cz * sy * sx - sz * cx) * s[1], (cz * sy * cx + sz * sx) * s[2], t[0]],
            [sz * cy * s[0], (sz * sy * sx + cz * cx) * s[1], (sz * sy * cx - cz * sx) * s[2], t[1]],
            [-sy * s[0], cy * sx * s[1], cy * cx * s[2], t[2]]]


def mul(a, b):
    return [[a[r][0] * b[0][c] + a[r][1] * b[1][c] + a[r][2] * b[2][c] + (a[r][3] if c == 3 else 0.0) for c in range(4)] for r in range(3)]


def worlds(parents, values):
    out = []
    for p, v in zip(parents, values):
        out.append(mul(out[p], local(v)) if p >= 0 else local(v))
    return out


def inverse(m):
    (a, b, c, x), (d, e, f, y), (g, h, i, z) = m
    det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
    if abs(det) < 1e-12:
        return None
    r = [[(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det],
         [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det],
         [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det]]
    return [row + [-(row[0] * x + row[1] * y + row[2] * z)] for row in r]


def points(model, order, parents, rest, stand):
    """Some of the model's vertices where they are as it stands, each with the bone that moves it most."""
    skins = [None if q is None else mul(w, q) for w, q in zip(worlds(parents, stand), (inverse(m) for m in worlds(parents, rest)))]
    place = {i: k for k, i in enumerate(order)}
    every = []
    for mesh in model['meshes']:
        for sm in mesh['submeshes']:
            used = sorted({v for t in sm['triangles'] for v in t})
            every += [(sm['positions'][v], sm['weights'][v]) for v in used]
    step = max(1.0, len(every) / POINTS)
    out = []
    for k in range(int(len(every) / step)):
        position, weights = every[int(k * step)]
        weights = [(place[b], w) for b, w in weights if b in place and skins[place[b]]]
        if not weights:
            continue
        x, y, z = (v * UNIT for v in position)
        total = sum(w for _, w in weights) or 1.0
        at = [sum(w * (m[r][0] * x + m[r][1] * y + m[r][2] * z + m[r][3]) for m, w in ((skins[b], w) for b, w in weights)) / total for r in range(3)]
        out.append((max(weights, key=lambda bw: bw[1])[0], at))
    return out


def pokemon(rom, garc, national, form, female):
    slot, flags, target = rom.resolve_model_slot(national, form, female)
    asset = target if flags == 7 else slot
    read = lambda s, k: (rom3ds.parse_mini(garc.get_entry(1 + s * 9 + k)) or (None, []))[1]
    motions = {}
    sources = [asset] + ([target] if target != asset else [])
    if national == 774:   # (Minior's shells have none: its core's)
        sources.append(slot + 7 - form if form < 7 else slot)
    for s in sources:
        archive = read(s, 6)
        for k in (STAND, WALK, RUN):
            if k not in motions and k < len(archive) and archive[k]:
                m = gfmotion.read_gfmotion(archive[k])
                if m and m['bones']:
                    motions[k] = m
    if WALK not in motions:
        return None
    if STAND not in motions:
        archive = read(asset, 4)
        m = gfmotion.read_gfmotion(archive[0]) if archive and archive[0] else None
        motions[STAND] = m or motions[WALK]
    model = gfmodel.read_gfmodel(read(asset, 0)[0])
    skeleton = model['skeleton']
    order, parents = order_of(skeleton)
    rest = [[v[0] for v in bone] for bone in sample(skeleton, order, parents, None, 1)]
    stand = [[v[0] for v in bone] for bone in sample(skeleton, order, parents, motions[STAND], 1)]
    clips = [sample(skeleton, order, parents, motions[k], motions[k]['frames']) if k in motions else None for k in (WALK, RUN, STAND)]
    if motions[STAND]['frames'] > MOST:   # (a long one's is its start and back again)
        half = [[v[:MOST // 2] for v in bone] for bone in clips[2]]
        clips[2] = [[v + v[-2:0:-1] for v in bone] for bone in half]
    cloud = points(model, order, parents, rest, stand)
    out = struct.pack('<5H', len(order), len(cloud), *(len(c[0][0]) if c else 0 for c in clips))
    for k, i in enumerate(order):
        name = skeleton[i]['name'].encode('ascii', 'replace')[:255]
        out += struct.pack('<hB', parents[k], len(name)) + name + struct.pack('<18f', *rest[k], *stand[k])
    for bone, at in cloud:
        out += struct.pack('<H3f', bone, *at)
    for clip in clips:
        if not clip:
            continue
        for bone in clip:
            moving = [c for c in range(9) if max(bone[c]) - min(bone[c]) > STEP[c]]
            out += struct.pack('<H', sum(1 << c for c in moving))
            for c in range(9):
                lo, hi = min(bone[c]), max(bone[c])
                if c not in moving:
                    out += struct.pack('<f', bone[c][0])
                    continue
                step = max((hi - lo) / 65535, STEP[c])
                at = [int(round((v - lo) / step)) for v in bone[c]]
                out += struct.pack('<2f', lo, step) + struct.pack('<%dH' % len(at), at[0], *((b - a) & 0xFFFF for a, b in zip(at, at[1:])))
    return zlib.compress(bytes(out), 6)


def every_look(rom, garc, national):
    """Each of a Pokémon's looks with motions: [(form, female, its bytes)]"""
    out = []
    for form, female in [(0, False)] + [(f, w) for f, w, _ in rom.variations(national)]:
        try:
            data = pokemon(rom, garc, national, form, female)
        except (ValueError, IndexError, KeyError, struct.error) as e:
            print('  #%d form %d: %s' % (national, form, e), flush=True)
            continue
        if data:
            out.append((form, female, data))
    return out


def some(work):
    """A worker's share of the Pokémon: [(number, every_look)]"""
    path, numbers = work
    rom = rom3ds.Rom3DS(path)
    garc = rom.garc('/a/0/9/4')
    return [(n, every_look(rom, garc, n)) for n in numbers]


def main(argv):
    rom = rom3ds.Rom3DS(argv[0])
    wanted = [int(a) for a in argv[2:]] or list(range(1, len(rom.model_index()[0]) + 1))
    shares = [(argv[0], wanted[i:i + 8]) for i in range(0, len(wanted), 8)]
    jobs = max(1, min(6, (os.cpu_count() or 2) - 1, len(shares)))
    read = {}
    if jobs > 1:
        with multiprocessing.Pool(jobs) as pool:
            for share in pool.imap_unordered(some, shares):
                read.update(share)
                print('Read %d of %d walks' % (len(read), len(wanted)), flush=True)
    else:
        for share in shares:
            read.update(some(share))
    rows, blobs, at = [], [], 0
    for national in wanted:
        for form, female, data in read.get(national, []):
            rows.append({'n': national, 'f': form, 'w': int(bool(female)), 'at': at, 'size': len(data)})
            blobs.append(data)
            at += len(data)
    if not rows:
        raise SystemExit('The ROM has no walks in it.')
    header = json.dumps({'version': VERSION, 'pokemon': rows}, separators=(',', ':')).encode()
    part = argv[1] + '.part'
    with open(part, 'wb') as f:
        f.write(b'PKWK' + struct.pack('<I', len(header)) + header)
        for blob in blobs:
            f.write(blob)
    os.replace(part, argv[1])
    print('Read %d of %d walks' % (len(wanted), len(wanted)), flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
