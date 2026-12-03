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
