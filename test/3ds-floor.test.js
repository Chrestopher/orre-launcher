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

// convert.py's floor rule on its own (the whole module needs the add-on): idle_box reads the 3DS's box around a model's
// idle from its slot's data, and _stand_on_floor raises a model that idle sinks into the floor.
const SETUP = `
import ast, json, math, struct
src = open(sys.argv[1] + '/convert.py', encoding='utf-8').read()
tree = ast.parse(src).body
want = {'idle_box', '_stand_on_floor'}
body = [n for n in tree if isinstance(n, ast.FunctionDef) and n.name in want]
body += [n for n in tree if isinstance(n, ast.Assign) and any(getattr(t, 'id', '') in ('FLOOR_SLACK', 'FLOOR_SUNK') for t in n.targets)]
scope = {'struct': struct, 'math': math}
exec(compile(ast.Module(body=body, type_ignores=[]), 'convert.py', 'exec'), scope)
def meta(low, high):   # the model data's first file: its box's corners at 16 and 28 (x, y, z each)
    return {'meta': [bytes(16) + struct.pack('<6f', -25.8, low, -25.8, 25.8, high, 24.2) + bytes(56)]}
def model(lowest):   # a model in its bind pose, its lowest vertex at this height, under a root bone
    return {'skeleton': [{'name': 'pm', 'parent': '', 'translation': (0.0, 0.0, 0.0)},
                         {'name': 'Waist', 'parent': 'pm', 'translation': (0.0, 30.0, 0.0)}],
            'meshes': [{'submeshes': [{'positions': [(0.0, lowest, 0.0), (0.0, 50.0, 0.0)], 'triangles': [(0, 1, 1)]}]}]}
def raised(lowest, box, motions=None):
    gf = model(lowest)
    lift = scope['_stand_on_floor'](gf, motions or {}, scope['idle_box'](box), lambda *a: None)
    return gf, lift
`;

test('3DS models: a Pokémon its idle sinks into the floor is raised onto it (Ferroseed on its spike)', { skip: !python }, () => {
  const out = JSON.parse(run(`${SETUP}
root_keys = {0: {'bones': {'pm': {'tracks': [[]] * 7 + [[(0.0, 2.0, 0.0)], []]}, 'Waist': {'tracks': [[]] * 7 + [[(0.0, 11.94, 0.0)], []]}}}}
gf, lift = raised(0.8, meta(-17.3, 41.4), root_keys)
print(json.dumps({'lift': round(lift, 2), 'root': gf['skeleton'][0]['translation'][1], 'waist': gf['skeleton'][1]['translation'][1],
                  'low': min(p[1] for p in gf['meshes'][0]['submeshes'][0]['positions']),
                  'root_key': root_keys[0]['bones']['pm']['tracks'][7][0][1], 'waist_key': root_keys[0]['bones']['Waist']['tracks'][7][0][1]}))
`));
  assert.equal(out.lift, 17.3);
  // the bones on the root carry the whole model up (the game puts the root itself where the Pokémon stands)
  assert.equal(out.root, 0);
  assert.ok(Math.abs(out.waist - 47.3) < 1e-4, String(out.waist));
  assert.ok(Math.abs(out.low - 18.1) < 1e-4, String(out.low));             // the vertices go up with them
  assert.ok(Math.abs(out.waist_key - 29.24) < 1e-4, String(out.waist_key)); // and a motion's key of their height
  assert.equal(out.root_key, 2.0);                                          // the root's own keys are the game's
});

test('3DS models: a model already under the floor in its bind pose, or only a little in its idle, stays as it is', { skip: !python }, () => {
  const lifts = JSON.parse(run(`${SETUP}
print(json.dumps([raised(-9.2, meta(-15.3, 134.7))[1],   # Ferrothorn: its spikes are in the floor in its bind pose too
                  raised(0.1, meta(-3.0, 35.2))[1],      # Manaphy: dips 8% of its height under
                  raised(0.0, meta(-0.1, 71.3))[1],      # Bulbasaur
                  raised(0.8, {'meta': []})[1]]))        # no box
`));
  assert.deepEqual(lifts, [0, 0, 0, 0]);
});
