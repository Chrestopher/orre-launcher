'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const releases = require('../src/project-releases');
const expanded = require('../src/expanded');
const { register } = require('../scripts/register-project');

const listing = { id: 'my-quest', repository: 'https://github.com/maker/quest.git', engine: 'xd', enabled: true };
const manifest = { id: listing.id, name: 'My Quest', version: '1.2.0', status: 'early-access',
  sdkVersion: 1, sdkRelease: '1.0.0-beta.2', recipe: 'game', engine: 'xd',
  inputs: { check: [], build: ['xd'], play: ['xd'] }, outputs: [] };
const commit = 'a'.repeat(40);
const api = 'https://api.github.com/repos/maker/quest';
const raw = 'https://raw.githubusercontent.com/maker/quest/';
const response = value => Response.json(value);
function folder(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'adventure-releases-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function github(data = manifest, revision = commit, visited = []) {
  return async (url, options) => {
    visited.push(url);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-cache');
    if (url === api + '/releases?per_page=30') return response([
      { tag_name: 'v99.0.0', draft: true }, { tag_name: 'v98.0.0', prerelease: true },
      { tag_name: 'v1.1.0' }, { tag_name: 'beta-' + commit }, { tag_name: 'v' + data.version, target_commitish: 'main' }
    ]);
    if (url === api + '/commits/refs/tags/v' + data.version) return response({ sha: revision });
    assert.equal(url, raw + revision + '/orre.json');
    return response(data);
  };
}

test('registration records only the approved publisher and identity, never a version or revision', async () => {
  const visited = [];
  const old = { ...listing, enabled: false, description: 'A quest' };
  const list = { revision: 2, projects: [old] };
  const next = await register(list, listing.id, listing.repository, listing.engine, github(manifest, commit, visited));
  assert.deepEqual(next, { ...list, revision: 3 });
  assert.deepEqual(visited, [api + '/releases?per_page=30', api + '/commits/refs/tags/v1.2.0', raw + commit + '/orre.json']);
  await assert.rejects(register(list, listing.id, 'https://github.com/other/repo.git', 'xd'), /already assigned/);
});

test('new releases refresh independently of catalog revision and offline startup keeps the last compatible release', async t => {
  const dir = folder(t), list = { revision: 3, projects: [listing] };
  const logs = [];
  const check = async fetch => (await releases.load(dir, list, fetch, msg => logs.push(msg)))[0];
  const first = await check(github());
  assert.equal(first.version, manifest.version);
  const next = { ...manifest, version: '1.10.0', inputs: { check: [], build: ['xd', 'ultra'], play: ['xd'] } };
  const current = await check(github(next, 'b'.repeat(40)));
  assert.equal(current.version, next.version);
  assert.deepEqual(current.build, next.inputs.build);
  assert.equal(current.commit, 'b'.repeat(40));
  const installed = expanded.create(first).folders(dir);
  const updated = expanded.create(current).folders(dir);
  assert.equal(installed.profile, updated.profile);
  assert.notEqual(installed.root, updated.root);
  fs.mkdirSync(path.join(installed.root, '.git'), { recursive: true });
  fs.mkdirSync(path.dirname(installed.marker), { recursive: true });
  fs.writeFileSync(path.join(installed.root, '.git', 'HEAD'), first.commit);
  fs.writeFileSync(installed.marker, first.commit);
  fs.writeFileSync(path.join(installed.root, 'orre.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(installed.root, 'preview', listing.id + '-xd' + (process.platform === 'win32' ? '.exe' : '')), 'game');
  const status = expanded.create(current).status(updated, { games: {} });
  assert.ok(status.needsUpdate);
  assert.equal(status.installedVersion, first.version);
  assert.equal(status.version, current.version);
  const hits = [];
  assert.deepEqual(await check(github(next, current.commit, hits)), current);
  assert.equal(hits.length, 2);
  assert.equal(logs.length, 0);
  for (const broken of [github(), github(next, 'c'.repeat(40)), github({ ...next, version: '2.0.0', sdkRelease: '9.0.0' }),
    () => Promise.reject(new Error('offline')), () => response([]), () => new Response(null, { status: 429 })])
    assert.deepEqual(await check(broken), current);
  assert.equal(logs.length, 6);
  assert.deepEqual(await releases.load(dir, { revision: 4, projects: [{ ...listing, enabled: false }] },
    () => assert.fail('disabled'), assert.fail), []);
});

test('only validated published manifests can provide an adventure version and game requirements', async () => {
  const record = await releases.lookup(listing, github());
  for (const patch of [{ id: 'other' }, { engine: 'colosseum' }, { version: '1.2.1' }, { version: 'two' },
    { sdkVersion: 9 }, { command: 'other' }, { play: 'other' }, { outputs: ['assets/setup.exe'] },
    { outputs: ['../script.sh'] }, { recipe: 'shadow' }, { inputs: { ...manifest.inputs, play: ['ultra'] } }])
    assert.throws(() => releases.resolve(listing, { ...record, manifest: { ...manifest, ...patch } }));
  await assert.rejects(releases.lookup(listing, github(manifest, 'main')), /commit/);
  await assert.rejects(releases.lookup(listing, () => response([{ tag_name: 'v1.2.0', draft: true }])), /published/);
  await assert.rejects(releases.lookup(listing, () => new Response('x'.repeat(2 * 1024 * 1024 + 1))), /too large/);
});

test('a GitLab source Beta must name its commit and the Shadow Legacy adapter checks the published source tree', async t => {
  const dir = folder(t);
  const game = { id: 'shadow-legacy', repository: 'https://git.softwareauralabs.com/chase/shadow-legacy.git',
    enabled: true, engine: 'xd', channel: 'beta' };
  const list = { revision: 1, projects: [listing, game] };
  const tree = 'd'.repeat(40);
  const logs = [];
  const check = (sha, time, tag = 'beta-' + sha) => releases.load(dir, list, async url => {
    if (url.startsWith(api)) throw new Error('unrelated outage');
    if (url.includes('releases?')) return response([{ tag_name: tag, commit: { id: sha }, released_at: time },
      { tag_name: 'beta-' + '1'.repeat(40), upcoming_release: true, released_at: '2099-01-01' }]);
    if (url.includes('repository/tree?')) {
      assert.ok(url.endsWith('ref=' + sha));
      return response([{ type: 'tree', path: 'src', id: tree }]);
    }
    assert.equal(url, 'https://git.softwareauralabs.com/chase/shadow-legacy/-/raw/' + sha + '/orre.json');
    return response({ ...manifest, id: game.id, name: 'Shadow Legacy',
      inputs: { check: [], build: ['xd','colosseum','ultra'], play: ['xd','colosseum'] } });
  }, msg => logs.push(msg));
  const [first] = await check(commit, '2026-01-01');
  assert.equal(first.sourceTree, tree);
  const [next] = await check('b'.repeat(40), '2026-01-02');
  assert.equal(next.version, first.version);
  assert.notEqual(next.commit, first.commit);
  assert.deepEqual(await check(commit, '2026-01-01'), [next]);
  assert.deepEqual(await check(commit, '2026-01-03', 'beta-' + 'c'.repeat(40)), [next]);
  assert.ok(logs.some(msg => msg.includes('Invalid adventure release commit')));
});

test('a public Beta channel can be registered without embedding a game version', async () => {
  const tag = 'beta-' + commit;
  const fetch = async url => {
    if (url === api + '/releases?per_page=30') return response([
      { tag_name: 'v9.0.0' }, { tag_name: tag, prerelease: true, published_at: '2026-01-02' }
    ]);
    if (url === api + '/commits/refs/tags/' + tag) return response({ sha: commit });
    assert.equal(url, raw + commit + '/orre.json');
    return response(manifest);
  };
  const list = await register({ revision: 1, projects: [] }, listing.id, listing.repository, 'xd', fetch, 'beta');
  assert.deepEqual(list.projects, [{ ...listing, channel: 'beta' }]);
});

test('a release remains usable when the cache directory is unavailable', async t => {
  const file = path.join(folder(t), 'file');
  fs.writeFileSync(file, 'occupied');
  const logs = [];
  const [item] = await releases.load(file, { revision: 1, projects: [listing] }, github(), msg => logs.push(msg));
  assert.equal(item.commit, commit);
  assert.match(logs[0], /Could not save/);
});
