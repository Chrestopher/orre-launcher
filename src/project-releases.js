'use strict';

// Repository approvals and adventure releases change independently. Resolve a
// release to an immutable commit before reading its manifest or downloading it.
const fs = require('node:fs');
const path = require('node:path');
const catalog = require('./project-catalog');
const sdk = require('./orre-project');
const { compareVersions } = require('./changelog');

const versionTag = /^v\d{1,12}\.\d{1,12}\.\d{1,12}$/;
const betaTag = /^beta-[a-f0-9]{40}$/;

async function json(url, fetch, signal, limit = 256 * 1024) {
  const response = await fetch(url, { cache: 'no-cache', credentials: 'omit', redirect: 'error', signal });
  return JSON.parse(await catalog.bytes(response, limit));
}

async function published(listing, fetch, signal) {
  const { origin, hostname, pathname } = new URL(listing.repository);
  const repo = pathname.slice(1, -4);
  const github = hostname === 'github.com';
  const api = github ? 'https://api.github.com/repos/' + repo : origin + '/api/v4/projects/' + encodeURIComponent(repo);
  const get = suffix => json(api + suffix, fetch, signal, 2 * 1024 * 1024);
  const releases = await get('/releases?per_page=30');
  const beta = listing.channel === 'beta';
  const latest = releases.filter(r => !r.draft && !r.upcoming_release && typeof r.tag_name === 'string' &&
    (beta ? betaTag.test(r.tag_name) && Number.isFinite(Date.parse(r.published_at || r.released_at))
      : !r.prerelease && versionTag.test(r.tag_name)))
    .sort((a, b) => beta
      ? Date.parse(b.published_at || b.released_at) - Date.parse(a.published_at || a.released_at)
      : compareVersions(b.tag_name.slice(1), a.tag_name.slice(1)))[0];
  if (!latest) throw new Error('No published adventure release found.');
  // GitHub target_commitish can be a moving branch. Resolve the tag itself.
  const tag = latest.tag_name;
  const commit = github ? (await get('/commits/refs/tags/' + tag)).sha : latest.commit?.id;
  if (!catalog.validHash(commit) || (beta && tag !== 'beta-' + commit))
    throw new Error('Invalid adventure release commit.');
  const release = { commit, tag };
  if (beta) release.published = Date.parse(latest.published_at || latest.released_at);
  return { release, get };
}

function resolve(listing, record) {
  if (record.repository !== listing.repository) throw new Error('Campaign repository changed.');
  const item = catalog.resolveProject(listing, record, record.manifest);
  sdk.validate(record.manifest, item);
  if (listing.channel === 'beta') {
    if (record.tag !== 'beta-' + item.commit || !Number.isSafeInteger(record.published))
      throw new Error('Invalid adventure Beta.');
  } else if (record.tag !== 'v' + item.version) {
    throw new Error('Release tag does not match the version in orre.json.');
  }
  return item;
}

async function lookup(listing, fetch, previous) {
  catalog.validate({ revision: 1, projects: [listing] });
  const signal = AbortSignal.timeout(6000);
  const { release, get } = await published(listing, fetch, signal);
  if (previous && previous.commit === release.commit && previous.tag === release.tag) return previous;
  const base = catalog.rawBase(listing.repository, release.commit);
  const manifest = await json(base + '/orre.json', fetch, signal);
  if (catalog.isShadow(listing)) {
    // This first-party GitLab project runs generators. Cross-check the source
    // tree from the release API against Git objects before running any of them.
    const tree = await get('/repository/tree?per_page=100&ref=' + release.commit);
    release.sourceTree = tree.find(entry => entry.type === 'tree' && entry.path === 'src')?.id;
  }
  const record = { repository: listing.repository, ...release, manifest };
  const item = resolve(listing, record);
  if (previous) {
    const order = compareVersions(item.version, previous.manifest.version);
    if (order < 0 || (listing.channel === 'beta' ? record.published <= previous.published : order === 0))
      throw new Error('Ignoring an older or replaced adventure release.');
  }
  return record;
}

// Cache the release and its manifest as one unit. A broken or unavailable
// repository must not take the other adventures off the shelf.
async function load(directory, catalogData, fetch, log) {
  const enabled = catalog.validate(catalogData).projects.filter(item => item.enabled);
  const projects = await Promise.all(enabled.map(async listing => {
    const file = path.join(directory, listing.id + '.json');
    let previous, cached;
    try {
      const record = JSON.parse(fs.readFileSync(file, 'utf8'));
      cached = resolve(listing, record);
      previous = record;
    } catch { /* First check, or the cache no longer matches this listing. */ }
    try {
      const record = await lookup(listing, fetch, previous);
      if (record === previous) return cached;
      const item = resolve(listing, record);
      try {
        fs.mkdirSync(directory, { recursive: true });
        fs.writeFileSync(file + '.tmp', JSON.stringify(record), { mode: 0o600 });
        fs.renameSync(file + '.tmp', file);
      } catch (error) {
        log('Could not save the release for ' + listing.id + '. ' + error.message);
      }
      return item;
    } catch (error) {
      log('Could not check ' + listing.id + ' for updates. ' + error.message);
      return cached;
    }
  }));
  return projects.filter(Boolean);
}

module.exports = { lookup, load, resolve };
