'use strict';

// Announces a newly published Beta in a Discord channel. build.yml runs it
// after the "beta" pre-release is replaced, with the channel's webhook URL in
// the DISCORD_BETA_WEBHOOK secret; without the secret it does nothing. The
// post has the launcher and game versions and every note from changelog.json
// that the last Beta did not already have when PREVIOUS_CHANGELOG names its
// changelog.json, split over as many embeds and messages as Discord needs.
// A failed post is a warning: Beta is already published.
//
// With --release-notes it instead prints Markdown for the Beta release page:
// this Beta's new notes first, then the ones earlier Betas already had.
const fs = require('node:fs');
const path = require('node:path');

const DESCRIPTION = 4096; // Discord's limit for an embed's description
const MESSAGE = 6000;     // Discord's limit for all the embed text in one message
const FOOTER = 60;        // kept free in each message for the footer saying how many notes did not fit
const EMBEDS = 10;        // Discord's limit for embeds in one message
const MESSAGES = 5;       // the most messages one Beta posts; the rest are on the release page
const COLOR = 0xffc75a;   // the launcher's Play button

// Notes are plain text: keep Discord and GitHub from reading them as formatting.
function escape(text) { return String(text).replace(/[\\*_~`|>[\]]/g, '\\$&'); }

function strings(value) { return Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim()) : []; }

// Splits Beta's notes into the ones this Beta added and the ones the last Beta
// already had. Without the last Beta's notes, every note counts as new.
function split(beta, previous) {
  const sections = {};
  for (const key of ['launcher', 'game']) {
    const lines = strings(beta?.[key]);
    const seen = new Set(previous ? strings(previous[key]) : []);
    sections[key] = { added: lines.filter(line => !seen.has(line)), earlier: lines.filter(line => seen.has(line)) };
  }
  return sections;
}

function embedSize(embed) {
  return (embed.title || '').length + (embed.description || '').length + (embed.footer?.text || '').length +
    (embed.fields || []).reduce((sum, field) => sum + field.name.length + field.value.length, 0);
}

function bullet(line) {
  const text = `• ${escape(line)}`;
  return text.length > DESCRIPTION ? `${text.slice(0, DESCRIPTION - 1)}…` : text;
}

// Packs whole notes into embeds and messages within Discord's limits, in order.
// Returns the messages' embeds and how many notes did not fit in MESSAGES.
function pack(header, sections) {
  const messages = [[header]];
  let size = embedSize(header);
  let left = sections.reduce((sum, section) => sum + section.lines.length, 0);
  for (const { title, lines } of sections) {
    let embed = null;
    for (const line of lines.map(bullet)) {
      let current = messages[messages.length - 1];
      if (embed && embed.description.length + 1 + line.length <= DESCRIPTION && size + 1 + line.length <= MESSAGE - FOOTER) {
        embed.description += `\n${line}`;
        size += 1 + line.length;
      } else {
        const name = embed ? `${title} (continued)` : title;
        if (current.length >= EMBEDS || size + name.length + line.length > MESSAGE - FOOTER) {
          if (messages.length >= MESSAGES) return { messages, left };
          messages.push(current = []);
          size = 0;
        }
        embed = { title: name, color: COLOR, description: line };
        current.push(embed);
        size += name.length + line.length;
      }
      left--;
    }
  }
  return { messages, left };
}

// The webhook bodies, in order. `game` has the repository, version and commit
// Beta built; `previous` is the last Beta's notes, left out so each post has
// only what is new.
function messages({ launcherVersion, launcherSha, game, repository, beta, previous, now = new Date() }) {
  const repo = `https://github.com/${repository}`;
  const release = `${repo}/releases/tag/beta`;
  const gameRepo = String(game.repository || '').replace(/\.git$/, '');
  const notes = split(beta, previous);
  const header = {
    title: `Beta ${launcherVersion} is out`,
    url: release,
    color: COLOR,
    description: 'Beta launchers update to it automatically. To join, open Settings → Launcher and choose **Beta** under **Launcher updates**. Beta builds are for testing and may break.\n\n' +
      `All of Beta's notes, with this build's new ones first, are on [its release page](${release}).`,
    fields: [
      { name: 'Launcher', value: `[${launcherVersion}](${repo}/commit/${launcherSha})`, inline: true },
      { name: 'Game', value: gameRepo ? `[${game.version}](${gameRepo}/commit/${game.commit})` : game.version, inline: true }
    ],
    timestamp: now.toISOString()
  };
  if (previous && !notes.launcher.added.length && !notes.game.added.length)
    header.fields.push({ name: 'Changes', value: 'Nothing new in the changelog since the last Beta.' });
  const { messages: packed, left } = pack(header, [
    { title: 'Launcher changes', lines: notes.launcher.added },
    { title: 'Game changes', lines: notes.game.added }
  ]);
  if (left) {
    const last = packed[packed.length - 1];
    last[last.length - 1].footer = { text: `…and ${left} more on the release page.` };
  }
  return packed.map(embeds => ({ username: 'Orre Launcher', allowed_mentions: { parse: [] }, embeds }));
}

// Markdown for the Beta release page.
function releaseNotes({ launcherVersion, beta, previous, released }) {
  const notes = split(beta, previous);
  const block = (part, label) => {
    const out = [];
    for (const [key, name] of [['launcher', 'Launcher'], ['game', 'Game']]) {
      const lines = notes[key][part];
      if (lines.length) out.push(`**${name}**`, '', ...lines.map(line => `- ${escape(line)}`), '');
    }
    return out.length ? [`### ${label}`, '', ...out] : [];
  };
  const added = block('added', previous ? `New in Beta ${launcherVersion}` : `In Beta ${launcherVersion}`);
  const earlier = block('earlier', released ? `Already in earlier Betas since ${released}` : 'Already in earlier Betas');
  const nothing = previous && !added.length ? ['### Nothing new since the last Beta', ''] : [];
  return [...(added.length ? added : nothing), ...earlier].join('\n').trim();
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function post(url, body) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (response.ok) return;
    const text = await response.text();
    // Several messages in a row can meet Discord's rate limit: wait as it asks, once.
    if (response.status === 429 && !attempt) {
      let after = 1;
      try { after = Number(JSON.parse(text).retry_after) || 1; } catch (_) {}
      await wait(Math.min(after, 10) * 1000);
      continue;
    }
    throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
  }
}

function inputs(env, root) {
  const changelog = readJson(path.join(root, 'changelog.json'));
  return { beta: changelog?.beta, released: changelog?.releases?.[0]?.version,
    previous: env.PREVIOUS_CHANGELOG ? readJson(env.PREVIOUS_CHANGELOG)?.beta : undefined };
}

async function main(env = process.env, root = path.join(__dirname, '..')) {
  if (!env.DISCORD_BETA_WEBHOOK) {
    console.log('::notice::DISCORD_BETA_WEBHOOK is not set, so Discord was not told about this Beta.');
    return;
  }
  // Beta builds the newest game commit; the repository comes from the pin.
  const pinned = readJson(path.join(root, 'src', 'game-release.json'));
  if (!pinned) throw new Error('src/game-release.json is missing.');
  const game = { ...pinned, version: env.GAME_VERSION || pinned.version, commit: env.GAME_COMMIT || pinned.commit };
  const { beta, previous } = inputs(env, root);
  const bodies = messages({ launcherVersion: env.LAUNCHER_VERSION, launcherSha: env.LAUNCHER_SHA, game,
    repository: env.GITHUB_REPOSITORY, beta, previous });
  try {
    for (const body of bodies) await post(env.DISCORD_BETA_WEBHOOK, body);
    console.log(`Told Discord about Beta ${env.LAUNCHER_VERSION} with game ${game.version} in ${bodies.length} message${bodies.length === 1 ? '' : 's'}.`);
  } catch (error) {
    console.log(`::warning::Could not post the Beta to Discord: ${error.message}`);
  }
}

if (require.main === module) {
  if (process.argv.includes('--release-notes')) {
    const root = path.join(__dirname, '..');
    process.stdout.write(`${releaseNotes({ launcherVersion: process.env.LAUNCHER_VERSION, ...inputs(process.env, root) })}\n`);
  } else main().catch(error => { console.error(`::error::${error.message}`); process.exitCode = 1; });
}

module.exports = { messages, releaseNotes, escape, main, DESCRIPTION, MESSAGE, EMBEDS, MESSAGES };
