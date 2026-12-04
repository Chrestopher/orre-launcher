'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mac = require('../src/mac-tools');
const tools = require('../src/build-tools');

function fixture({ prefix = '/opt/homebrew', missing = [], sdk = true, cpu = 'arm64', rosetta = false, rosettaWorks = true,
  cmakeVersion = '3.31.6', sdks = [], unlinkable = [], linker = 'ld-1115.7.3' } = {}) {
  const files = new Set([
    ...['git', 'make', 'patch', 'curl', 'hdiutil', 'clang', 'clang++', 'python3'].map(name => `/usr/bin/${name}`),
    ...['brew', 'cmake', 'python3'].map(name => `${prefix}/bin/${name}`),
    ...['llvm-objcopy', 'llvm-nm', 'ld.lld', 'clang', 'clang++'].map(name => `${prefix}/opt/llvm/bin/${name}`)
  ].filter(file => !missing.includes(file.split('/').pop())));
  const calls = [];
  const exists = file => files.has(file);
  const list = directory => directory === '/SDK' ? sdks : [];
  const run = async (command, args, env) => {
    calls.push({ command, args, env });
    if (command === '/usr/bin/xcrun' && args[0] === 'ld') return { ok: true, stdout: '', stderr: `@(#)PROGRAM:ld PROJECT:${linker}\nBUILD 18:16:53 Apr  5 2023` };
    if (command === '/usr/bin/xcrun') return { ok: sdk, stdout: sdk ? '/SDK/MacOSX.sdk' : '' };
    if (command === '/usr/sbin/sysctl') return { ok: true, stdout: cpu === 'arm64' ? '1' : '0' };
    if (command === '/usr/bin/arch') return { ok: rosettaWorks, stdout: '' };
    if (args.includes('-isysroot')) return { ok: !unlinkable.includes(args[args.indexOf('-isysroot') + 1]), stdout: '' };
    if (!command || !exists(command)) return { ok: false, stdout: '' };
    return { ok: true, stdout: command.endsWith('/cmake') ? `cmake version ${cmakeVersion}` : 'version' };
  };
  return { exists, list, run, calls, cpu, rosetta };
}

test('Finder PATH resolves Homebrew tools on both Mac architectures without changing the parent environment', async () => {
  for (const prefix of ['/opt/homebrew', '/usr/local']) {
    const base = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: '/Users/player' };
    const fake = fixture({ prefix, silicon: prefix === '/opt/homebrew' });
    const report = mac.report(await mac.inspect(base, fake));
    assert.equal(report.ready, true);
    assert.equal(report.mode, 'system');
    assert.ok(fake.calls.some(call => call.command === `${prefix}/bin/cmake`));
    assert.ok(fake.calls.some(call => call.command === `${prefix}/opt/llvm/bin/clang++`));
    assert.equal(base.PATH, '/usr/bin:/bin:/usr/sbin:/sbin');
  }
});

test('fresh Mac is not ready and gets instructions for every missing requirement', async () => {
  assert.equal(tools.status('/unused', 'darwin').ready, false);
  const fake = fixture({ sdk: false, missing: ['cmake', 'python3', 'llvm-objcopy', 'brew'] });
  const report = mac.report(await mac.inspect({ PATH: '/usr/bin:/bin' }, fake));
  assert.equal(report.ready, false);
  assert.equal(report.needsHomebrew, true);
  assert.equal(report.commands, 'xcode-select --install\nbrew install cmake python3 llvm lld');
  assert.match(report.message, /CMake/);
});

test('the SDK is verified even when compiler executables exist', async () => {
  const report = mac.report(await mac.inspect({}, fixture({ sdk: false })));
  assert.equal(report.ready, false);
  assert.deepEqual(report.requirements.filter(item => !item.ready && !item.optional).map(item => item.id), ['apple']);
});

test('the game is native on Apple Silicon, so setup neither needs nor mentions Rosetta', async () => {
  const fake = fixture();
  const report = mac.report(await mac.inspect({}, fake));
  assert.equal(report.ready, true);
  assert.ok(!report.requirements.some(item => /rosetta/i.test(`${item.id} ${item.label}`)));
  assert.ok(!fake.calls.some(call => call.command === '/usr/bin/arch'));
});

test('a game marked for Rosetta keeps it on Apple Silicon: setup checks for it, and the SDK is checked for x86_64', async () => {
  const fake = fixture({ rosetta: true, rosettaWorks: false, sdks: ['MacOSX.sdk'] });
  const report = mac.report(await mac.inspect({}, fake));
  assert.equal(report.ready, false);
  assert.deepEqual(report.requirements.filter(item => !item.ready).map(item => item.id), ['rosetta']);
  assert.equal(report.commands, 'softwareupdate --install-rosetta');
  assert.ok(fake.calls.find(call => call.args.includes('-isysroot')).args.includes('x86_64'));
  assert.equal(mac.report(await mac.inspect({}, fixture({ rosetta: true }))).ready, true);
  assert.ok(!mac.report(await mac.inspect({}, fixture({ rosetta: true, cpu: 'x64' }))).requirements.some(item => item.id === 'rosetta'));
});

// Issue #318: Command Line Tools 14.3 (AppleClang 14.0.3, ld64-857.1) failed the build's last step on Apple Silicon.
test('Apple\'s linker from Xcode 14 or older is asked to be updated on Apple Silicon, where it can\'t link the game', async () => {
  const old = mac.report(await mac.inspect({}, fixture({ linker: 'ld64-857.1' })));
  assert.equal(old.ready, false);
  assert.deepEqual(old.requirements.filter(item => !item.ready).map(item => item.id), ['apple-linker']);
  assert.match(old.requirements.find(item => item.id === 'apple-linker').problem, /ld64-857\.1/);
  assert.equal(old.commands, 'sudo rm -rf /Library/Developer/CommandLineTools && xcode-select --install');
  assert.match(old.message, /^Install Apple Command Line Tools 15 or newer/);
  // Xcode 15 and later (ld-prime, or its classic ld64-907 and up) link it, as CI's Xcode 16 does
  for (const linker of ['dyld-1015.7', 'ld-1115.7.3', 'ld64-907', 'ld64-951.9', 'something new']) assert.equal(mac.report(await mac.inspect({}, fixture({ linker }))).ready, true, linker);
  // an Intel Mac's game, and a game for Rosetta, sit below 4 GiB: any linker reaches them, and it isn't asked
  for (const options of [{ cpu: 'x64' }, { rosetta: true }]) {
    const fake = fixture({ linker: 'ld64-857.1', ...options });
    assert.equal(mac.report(await mac.inspect({}, fake)).ready, true);
    assert.ok(!fake.calls.some(call => call.args[0] === 'ld'));
  }
  assert.equal(mac.oldAppleLinker('@(#)PROGRAM:ld  PROJECT:ld64-820.1\nBUILD 20:07:01 Nov  7 2022'), 'ld64-820.1');
  assert.equal(mac.oldAppleLinker(''), '');
});

test('rejects old CMake', async () => {
  const old = mac.report(await mac.inspect({}, fixture({ cmakeVersion: '3.19.8' })));
  assert.equal(old.ready, false);
  assert.equal(old.commands, 'brew install cmake');
});

test('supports an explicit Homebrew prefix for tools installed outside the defaults', async () => {
  const fake = fixture({ prefix: '/custom/brew', silicon: false });
  assert.equal(mac.report(await mac.inspect({ HOMEBREW_PREFIX: '/custom/brew' }, fake)).ready, true);
});

test('private tools take priority and managed setup asks only for Apple installs', async () => {
  const fake = fixture({ sdk: false, missing: ['cmake', 'python3', 'llvm-objcopy', 'brew'] });
  const report = mac.report(await mac.inspect({ PATH: '/usr/bin:/bin' }, fake), { managed: true });
  assert.equal(report.commands, 'xcode-select --install');
  assert.equal(report.needsHomebrew, false);
  assert.ok(!fake.calls.some(call => ['/usr/bin/git', '/usr/bin/python3', '/usr/bin/clang', '/usr/bin/clang++'].includes(call.command)));
  const env = mac.environment({ PATH: '/usr/bin:/bin', COLO_BUILD_TOOLS_BIN: '/Users/player/Library/Application Support/Colosseum Launcher/build-tools/macos-arm64/env/bin' }, fixture().exists);
  assert.equal(env.PATH.split(':')[0], '/Users/player/Library/Application Support/Colosseum Launcher/build-tools/macos-arm64/env/bin');
});

test('keeps the default SDK when Apple\'s linker accepts it', async () => {
  const fake = fixture({ sdks: ['MacOSX.sdk', 'MacOSX26.5.sdk'] });
  const inspection = await mac.inspect({}, fake);
  assert.equal(inspection.sdkPath, '/SDK/MacOSX.sdk');
  const probes = fake.calls.filter(call => call.args.includes('-isysroot'));
  assert.deepEqual(probes.map(call => [call.command, call.env.SDKROOT]), [['/usr/bin/clang++', '/SDK/MacOSX.sdk']]);
  assert.ok(probes[0].args.includes('arm64'));
});

test('the SDK is checked for the processor the game is built for', async () => {
  const silicon = fixture({ sdks: ['MacOSX.sdk'] });
  await mac.inspect({}, silicon);
  assert.ok(silicon.calls.find(call => call.args.includes('-isysroot')).args.includes('arm64'));
  const fake = fixture({ cpu: 'x64', sdks: ['MacOSX.sdk'] });
  await mac.inspect({}, fake);
  assert.ok(fake.calls.find(call => call.args.includes('-isysroot')).args.includes('x86_64'));
});

test('uses the newest installed SDK that links when the default is newer than the linker', async () => {
  const fake = fixture({ sdks: ['MacOSX.sdk', 'MacOSX26.4.sdk', 'MacOSX26.5.sdk', 'MacOSX26.10.sdk', 'MacOSX27.0.sdk', 'notes.txt'],
    unlinkable: ['/SDK/MacOSX.sdk', '/SDK/MacOSX27.0.sdk', '/SDK/MacOSX26.10.sdk'] });
  const inspection = await mac.inspect({}, fake);
  assert.equal(inspection.sdkPath, '/SDK/MacOSX26.5.sdk');
  assert.deepEqual(fake.calls.filter(call => call.args.includes('-isysroot')).map(call => call.env.SDKROOT),
    ['/SDK/MacOSX.sdk', '/SDK/MacOSX27.0.sdk', '/SDK/MacOSX26.10.sdk', '/SDK/MacOSX26.5.sdk']);
  assert.equal(mac.report(inspection).ready, true);
});

test('falls back to the default SDK when no SDK links', async () => {
  const fake = fixture({ sdks: ['MacOSX27.0.sdk'], unlinkable: ['/SDK/MacOSX.sdk', '/SDK/MacOSX27.0.sdk'] });
  assert.equal((await mac.inspect({}, fake)).sdkPath, '/SDK/MacOSX.sdk');
});

test('a tool that fails to start says why: its exit code and error, a signal, or a timeout',
  { skip: process.platform === 'win32' && 'Uses a POSIX shell.' }, async () => {
  const sh = (script, timeout) => mac.probe('/bin/sh', ['-c', script], process.env, timeout);
  assert.deepEqual(await sh('echo cmake version 3.31.6'), { ok: true, stdout: 'cmake version 3.31.6', stderr: '' });
  // what a tool says on stderr, as `ld -v` does
  assert.equal((await sh('echo "@(#)PROGRAM:ld PROJECT:ld64-857.1" >&2')).stderr, '@(#)PROGRAM:ld PROJECT:ld64-857.1');
  assert.equal((await sh('echo "dyld: Library not loaded" >&2; exit 6')).problem, 'sh exited with code 6: dyld: Library not loaded');
  assert.equal((await sh('kill -9 $$')).problem, 'sh was stopped by SIGKILL');
  assert.equal((await sh('exec sleep 5', 200)).problem, 'sh did not start within 0.2 s');
  assert.match((await mac.probe('/nonexistent/cmake', [], process.env)).problem, /^cmake could not start: /);
});

test('when the launcher\'s own tools do not run, the message names each one and why', async () => {
  const fake = fixture({ missing: ['7zz'] });
  const run = fake.run;
  fake.run = async (command, args, env, timeout) => {
    assert.equal(timeout, 60000);
    if (command?.endsWith('/cmake')) return { ok: false, stdout: '', problem: 'cmake did not start within 60 s' };
    if (command?.endsWith('/llvm-objcopy')) return { ok: false, stdout: '', problem: 'llvm-objcopy was stopped by SIGKILL' };
    return run(command, args, env);
  };
  const report = mac.report(await mac.inspect({}, { ...fake, timeout: 60000 }), { managed: true });
  assert.equal(report.ready, false);
  assert.equal(report.message, 'The downloaded build tools did not run: CMake 3.20 or newer (cmake did not start within 60 s); ' +
    'LLVM build tools (llvm-objcopy was stopped by SIGKILL). ' +
    'Try again, and if it happens again, share the activity log.');
  const old = mac.report(await mac.inspect({}, fixture({ cmakeVersion: '3.19.8' })), { managed: true });
  assert.match(old.message, /CMake 3\.20 or newer \(cmake is too old: cmake version 3\.19\.8\)/);
  // Apple's installs are still the player's to do, and named as before.
  assert.match(mac.report(await mac.inspect({}, fixture({ sdk: false })), { managed: true }).message,
    /^Install Apple Command Line Tools to continue/);
});
