'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { installWindowsPackages } = require('../scripts/bootstrap-build-tools');

const failure = 'Error: failed to retrieve the file « pacman-mirrors-20261213-1-any.pkg.tar.zst » from repo.extreme-ix.org : The requested URL returned error: 416';
const update = 'pacman -Syu --noconfirm';
const prepare = update + ' --needed git make';

function fixture(t) {
  const msys = fs.mkdtempSync(path.join(os.tmpdir(), 'Orre tools '));
  t.after(() => fs.rmSync(msys, { recursive: true, force: true }));
  const write = (name, data) => {
    const file = path.join(msys, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    return file;
  };
  const mirrors = ['msys/$arch/', 'mingw/$repo/'].map(suffix => {
    const server = 'Server = https://repo.msys2.org/' + suffix;
    const file = write('etc/pacman.d/mirrorlist.' + suffix.split('/')[0],
      'Server = https://mirror.msys2.org/' + suffix + '\r\n' + server + '\r\nServer = https://repo.extreme-ix.org/\r\n');
    return { file, server };
  });
  return { msys, write, mirrors };
}

for (const phase of [update, prepare]) {
  test('Windows setup retries only the failed pacman phase after HTTP 416: ' + phase, async t => {
    const { msys, write, mirrors } = fixture(t);
    const pkg = write('var/cache/pacman/pkg/tools.pkg.tar.zst.part', 'partial');
    const db = write('var/lib/pacman/sync/msys.db.part', 'partial');
    const done = write('var/cache/pacman/pkg/other.pkg.tar.zst', 'complete');
    const env = { MSYSTEM: 'UCRT64' };
    const bashPath = path.join(msys, 'usr', 'bin', 'bash.exe');
    const commands = [];
    const retry = phase.replace('-Syu', '-Syyu');
    await installWindowsPackages(bashPath, { cwd: msys, env }, ['git', 'make'], async (bash, args, options, label) => {
      assert.equal(bash, bashPath);
      assert.deepEqual(options, { cwd: msys, env });
      commands.push(args[1]);
      if (args[1] === phase) {
        assert.ok(fs.existsSync(pkg));
        if (phase === update) throw new Error(label + ' exited with code 1: ' + failure + '. See the activity log.');
        throw Object.assign(new Error('Transaction failed'), { output: [failure, 'Errors occurred'] });
      }
      if (args[1] === retry) {
        for (const { file, server } of mirrors) assert.equal(fs.readFileSync(file, 'utf8'), server + '\n');
        assert.ok(!fs.existsSync(pkg) && !fs.existsSync(db));
        assert.equal(fs.readFileSync(done, 'utf8'), 'complete');
      }
    });
    assert.deepEqual(commands, phase === update ? [update, retry, prepare] : [update, prepare, retry]);
  });
}

test('a second HTTP 416 ends the retry and reports that failure', async t => {
  const { msys } = fixture(t);
  const second = new Error('HTTP 416 from repo.msys2.org');
  let calls = 0;
  await assert.rejects(installWindowsPackages('bash', { cwd: msys }, [], async () => {
    calls++;
    assert.ok(calls <= 2);
    throw calls === 1 ? new Error(failure) : second;
  }), caught => caught === second);
  assert.equal(calls, 2);
});

test('Windows setup respects Stop and leaves other failures alone', async () => {
  for (const stopped of [true, false]) {
    const error = new Error(stopped ? failure : 'failed to retrieve package-416.tar.zst: The requested URL returned error: 404');
    let calls = 0;
    await assert.rejects(installWindowsPackages('unused', {}, [], async () => {
      calls++;
      throw error;
    }, () => stopped), caught => caught === error);
    assert.equal(calls, 1);
  }
});
