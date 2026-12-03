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

test('3DS colours: greys, white and black stay as they are, and alpha is kept', { skip: !python }, () => {
  assert.equal(run(`
import colour
px = bytes([239, 239, 239, 255, 0, 0, 0, 128, 255, 255, 255, 0, 116, 116, 116, 7])
print(colour.vivid(px) == px)
`), 'True');
});

test('3DS colours: a pale texture comes out more colourful, its hue and lightness about the same', { skip: !python }, () => {
  const [skin, yellow, blue, alpha] = JSON.parse(run(`
import colour, json
out = colour.vivid(bytes([238, 138, 119, 255, 240, 225, 120, 255, 123, 174, 214, 255, 238, 138, 119, 9]))
print(json.dumps([list(out[i:i + 4]) for i in range(0, 16, 4)]))
`));
  // Charmeleon's salmon skin: redder (the gap between red and the others grows), not darker than it was by much
  assert.ok(skin[0] >= 238 && skin[1] < 125 && skin[2] < 105, String(skin));
  // Pikachu's yellow and Mudkip's blue keep their hue: yellow is still mostly red and green, blue mostly blue
  assert.ok(yellow[0] > 230 && yellow[1] > 200 && yellow[2] < 80, String(yellow));
  assert.ok(blue[2] > 214 && blue[0] < 123 && Math.abs(blue[1] - 174) < 10, String(blue));
  // the same colour gives the same result, whatever its alpha
  assert.deepEqual(alpha, [...skin.slice(0, 3), 9]);
});

test('3DS colours: every colour stays inside 0..255 and the converter uses it', { skip: !python }, () => {
  assert.equal(run(`
import colour
px = bytes(c for r in range(0, 256, 17) for g in range(0, 256, 17) for b in range(0, 256, 17) for c in (r, g, b, 255))
out = colour.vivid(px)
assert len(out) == len(px) and all(0 <= c <= 255 for c in out)
assert all(out[i + 3] == 255 for i in range(0, len(out), 4))
src = open(sys.argv[1] + '/convert.py', encoding='utf-8').read()
assert 'colour.vivid(px)' in src
print('ok')
`), 'ok');
});
