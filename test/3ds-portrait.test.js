'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const DIR = path.join(__dirname, '..', 'scripts', '3ds2pkx');
const python = ['python3', 'python'].find(name => spawnSync(name, ['--version']).status === 0);

function run(code) {
  const result = spawnSync(python, ['-I', '-c', `import sys; sys.path.insert(0, sys.argv[1])\n${code}`, DIR], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test('3DS pictures: a cloud drawn by its far side shows around the body inside it, not over it (Gastly)', { skip: !python }, () => {
  const [middle, edge] = JSON.parse(run(`
import json, portrait
def quad(z, half, colour, outward, **extra):
    v = [(-half, -half, z), (half, -half, z), (half, half, z), (-half, half, z)]
    faces = [[0, 1, 2], [0, 2, 3]] if outward > 0 else [[0, 2, 1], [0, 3, 2]]
    return dict(vertices=v, faces=faces, normals=[(0.0, 0.0, outward)] * 6, uvs=[(0.0, 0.0)] * 6, image=None,
                wrap=('REPEAT', 'REPEAT'), kind='opaque', lit=False, head=[0.0] * 4, flat=colour, **{'cull': False, **extra})
ball = quad(0.0, 1.0, (0, 0, 0, 255), 1.0, cull=True)
cloud = [dict(quad(3.0, 3.0, (200, 150, 220, 255), 1.0), cull_front=True),    # its near side, facing the viewer
         dict(quad(-3.0, 3.0, (200, 150, 220, 255), -1.0), cull_front=True)]  # its far side, facing away
size = 64
px = portrait._draw(cloud + [ball], size, (-4.0, -4.0, 8.0))
at = lambda x, y: list(px[(y * size + x) * 4:(y * size + x) * 4 + 4])
print(json.dumps([at(32, 32), at(6, 32)]))
`));
  assert.deepEqual(middle, [0, 0, 0, 255], 'the ball shows through the cloud');
  assert.deepEqual(edge, [200, 150, 220, 255], 'the cloud shows around the ball');
});

test('3DS models: a see-through shell drawn before the solid part inside it shows only its far side (Spiritomb)', { skip: !python }, () => {
  const [spiritomb, after, solid, inside] = JSON.parse(run(`
import ast, json
src = open(sys.argv[1] + '/convert.py', encoding='utf-8').read()
fn = next(n for n in ast.parse(src).body if isinstance(n, ast.FunctionDef) and n.name == '_enclosing_cores')
scope = {}
exec(compile(ast.Module(body=[fn], type_ignores=[]), 'convert.py', 'exec'), scope)
enclosing = scope['_enclosing_cores']

def cube(half):
    return [(x, y, z) for x in (-half, half) for y in (-half, half) for z in (-half, half)]

def model(shell, face, face_half=1.0):
    gf = {'meshes': [{'submeshes': [{'name': 'Swirl', 'positions': cube(3.0)}]},
                     {'submeshes': [{'name': 'Face', 'positions': cube(face_half)}]}]}
    return enclosing(gf, {'Swirl': shell, 'Face': face}, {})

swirl = dict(shader='PDC_BodyGRE', blend_src=6, blend_dst=7, blend_enabled=True, depth_write=False,
             render_layer=1, render_priority=1)
face = dict(shader='PDC_pm_mikaruge_IncALW', blend_enabled=False, depth_write=True, render_layer=1, render_priority=2)
print(json.dumps([
    sorted(model(swirl, face)),
    sorted(model(swirl, dict(face, render_priority=0))),          # drawn before the shell: the shell covers it
    sorted(model(dict(swirl, depth_write=True), face)),           # a shell that writes depth hides it on the 3DS too
    sorted(model(swirl, face, face_half=4.0)),                    # not inside it
]))
`));
  assert.deepEqual(spiritomb, [[0, 0]], 'the swirl draws only its far side, so the face inside it shows');
  assert.deepEqual(after, []);
  assert.deepEqual(solid, []);
  assert.deepEqual(inside, []);
});

test('3DS pictures: a face is framed on eyes close together, and on the top of a Pokémon whose eyes are all over it (Stakataka)', { skip: !python }, () => {
  const [close, spread] = JSON.parse(run(`
import json, portrait
portrait._draw = lambda parts, size, window: bytearray(size * size * 4)   # only the framing is wanted here
def quad(x, y, half, **extra):
    v = [(x - half, y - half, 0.0), (x + half, y - half, 0.0), (x + half, y + half, 0.0), (x - half, y + half, 0.0)]
    return dict(vertices=v, faces=[[0, 1, 2], [0, 2, 3]], normals=[(0.0, 0.0, 1.0)] * 6, uvs=[(0.0, 0.0)] * 6, image=None,
                wrap=('REPEAT', 'REPEAT'), kind='opaque', lit=False, head=[0.0] * 4, flat=(90, 90, 90, 255), cull=False, **extra)
def window(eyes):
    layout = {}
    portrait.render([quad(0.0, 0.0, 5.0)] + [quad(x, y, 0.2, eye=True) for x, y in eyes], has_head=False, layout_cache=layout)
    view = [portrait._view(p) for e in eyes for p in quad(e[0], e[1], 0.2)['vertices']]
    body = [portrait._view(p) for p in quad(0.0, 0.0, 5.0)['vertices']]
    return [layout['face_window'], layout['body_window'], portrait._box(view), portrait._box(body)]
print(json.dumps([window([(-1.0, 2.0), (1.0, 2.0)]), window([(-4.0, 4.0), (4.0, 4.0), (-4.0, -4.0), (4.0, -4.0)])]))
`));
  const [face, body, eyes] = close;
  const side = Math.max((eyes[2] - eyes[0]) * 2, (eyes[3] - eyes[1]) * 3, body[2] * 0.12);
  assert.ok(Math.abs(face[2] - side) < 1e-9, 'eyes close together: twice as wide as they span, as before');
  assert.ok(Math.abs(face[0] - (eyes[0] + eyes[2] - side) / 2) < 1e-9);
  const [wide, wideBody, , box] = spread;
  assert.ok(Math.abs(wide[2] - wideBody[2] * 0.7) < 1e-9, 'eyes all over it: the face is 0.7 of the body picture');
  assert.ok(Math.abs(wide[0] + wide[2] / 2 - (box[0] + box[2]) / 2) < 1e-9, 'across its middle');
  assert.ok(Math.abs(wide[1] + wide[2] * 0.95 - box[3]) < 1e-9, 'with its top at the top of the picture');
});

test('3DS pictures: a face picture can be cropped closer and drawn the other way round, leaving the body picture alone', { skip: !python }, () => {
  const { windows, plain, mirrored, bodies } = JSON.parse(run(`
import json, portrait
from portrait import gftexture
gftexture.encode_png = lambda width, height, rgba: (width, bytes(rgba))
quad = lambda x, y, half, colour, **extra: dict(
    vertices=[(x - half, y - half, 0.0), (x + half, y - half, 0.0), (x + half, y + half, 0.0), (x - half, y + half, 0.0)],
    faces=[[0, 1, 2], [0, 2, 3]], normals=[(0.0, 0.0, 1.0)] * 6, uvs=[(0.0, 0.0)] * 6, image=None, wrap=('REPEAT', 'REPEAT'),
    kind='opaque', lit=False, head=[0.0] * 4, flat=colour, cull=False, **extra)
parts = [quad(0.0, 0.0, 5.0, (90, 90, 90, 255)), quad(-1.0, 2.0, 0.4, (250, 0, 0, 255), eye=True), quad(1.0, 2.0, 0.4, (0, 0, 250, 255), eye=True)]
def drawn(**how):
    layout = {}
    body, face = portrait.render(parts, has_head=False, layout_cache=layout, **how)
    return layout['face_window'], body[1], face
usual, cropped, turned = drawn(), drawn(crop=(0.5, 0.1, -0.2)), drawn(mirror=True)
rows = lambda face: [[list(face[1][(y * face[0] + x) * 4:(y * face[0] + x) * 4 + 3]) for x in range(face[0])] for y in range(0, face[0], 8)]
print(json.dumps(dict(windows=[usual[0], cropped[0]], plain=rows(usual[2]), mirrored=rows(turned[2]),
                      bodies=usual[1] == cropped[1] == turned[1])))
`));
  const [[x, y, side], [cx, cy, cside]] = windows, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} for ${b}`);
  near(cside, side * 0.5);
  near(cx + cside / 2, x + side / 2 + side * 0.1);
  near(cy + cside / 2, y + side / 2 - side * 0.2);
  assert.deepEqual(mirrored, plain.map(row => [...row].reverse()));
  assert.notDeepEqual(mirrored, plain, 'the two eyes differ, so the picture does');
  assert.ok(bodies);
});

test('3DS pictures: every Pokémon posed by hand is made again for players who have it already', { skip: !python }, () => {
  const { posed, remade } = JSON.parse(run(`
import json, poses
print(json.dumps(dict(posed=sorted(poses.PICTURES), remade=json.load(open(sys.argv[1] + '/remade.json', encoding='utf-8'))['remade'])))
`));
  const since = new Set(Object.entries(remade).filter(([version]) => Number(version) >= 36).flatMap(([, numbers]) => numbers));
  assert.deepEqual(posed.filter(number => !since.has(number)), []);
});
