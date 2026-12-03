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

// Fearow's level-up moves in Ultra Sun start with Drill Run (move 529, 0x211) at level 1, so the entry's first byte is
// 0x11, the LZSS mark. Reading it as LZSS crashed the 3DS model build with "bytearray index out of range".
const FEAROW = 'bytes.fromhex("11020100" "6d010100" "40000100" "2d000100" "ffffffff")';

test('3DS reader: plain data starting with 0x11 is not taken for LZSS', { skip: !python }, () => {
  assert.equal(run(`
import rom3ds
try:
    rom3ds.decompress_lzss11(${FEAROW})
    print('decompressed')
except ValueError:
    print('ValueError')
`), 'ValueError');
});

test('3DS reader: the level-up move, evolution, personal and text GARCs come back as they are', { skip: !python }, () => {
  assert.equal(run(`
import rom3ds
for p in ('/a/0/1/3', '/a/0/1/4', '/a/0/1/7', '/a/0/3/2'):
    assert p in rom3ds.PLAIN_GARCS, p
g = object.__new__(rom3ds.GARCReader)
g.get_entry_raw = lambda idx, sub_idx=0: ${FEAROW}
g.plain = True
assert g.get_entry(22) == ${FEAROW}
g.plain = False
assert g.get_entry(22) == ${FEAROW}  # not a whole LZSS stream: the raw bytes, not a crash
print('ok')
`), 'ok');
});

test('3DS reader: real LZSS streams still decompress', { skip: !python }, () => {
  assert.equal(run(`
import rom3ds
a = rom3ds.decompress_lzss11(bytes.fromhex("11080000" "20" "6162" "5001")).decode()
b = rom3ds.decompress_lzss11(bytes.fromhex("11050000" "00" "68656c6c6f" "000000")).decode()
print(a + ' ' + b)
`), 'abababab hello');
});
