'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const dir = path.join(__dirname, '..', 'scripts', '3ds2pkx');
const python = ['python3', 'python'].find(name => spawnSync(name, ['--version']).status === 0);

test('3DS Mega forms use their own voice and an extra one-shot section only when motion 7 exists', { skip: !python }, () => {
  const result = spawnSync(python, ['-I', '-c', `
import ast, sys, types
sys.path.insert(0, sys.argv[1])
import cries
voices = {'PV006_M01': 1, 'PV006_M02': 2, 'PV006_F01': 3, 'PV384_F01': 4}
assert cries.form_cry_entry(voices, 'PV006', 1, True) == 1
assert cries.form_cry_entry(voices, 'PV006', 2, True) == 2
assert cries.form_cry_entry(voices, 'PV006', 1, False) == 3
assert cries.form_cry_entry(voices, 'PV384', 1, True) == 4
assert cries.form_cry_entry(voices, 'PV384', 2, True) is None

# Load just the selector and the slot mappings. The rest of convert.py needs the GameCube add-on.
tree = ast.parse(open(sys.argv[1] + '/convert.py', encoding='utf-8').read())
tree.body = [n for n in tree.body if (isinstance(n, ast.FunctionDef) and n.name == '_select_battle_motions')
             or (isinstance(n, ast.Assign) and getattr(n.targets[0], 'id', '').endswith('SLOTS'))]
gfmotion = types.SimpleNamespace(read_gfmotion=lambda blob: blob)
exec(compile(tree, 'convert.py', 'exec'))
motion = {'frames': 90, 'bones': {'root': {}}}
bank = [motion] + [None] * 6 + [motion]
_, base, normal = _select_battle_motions(bank)
_, mega, clips = _select_battle_motions(bank, mega=True)
assert len(base) == 17 and 7 not in normal
assert mega == base + [(4, [7])] and clips == normal + [7]
assert _select_battle_motions(bank[:7], mega=True)[1] == base
`, dir], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});
