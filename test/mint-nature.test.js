'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mints = require('../src/mint-nature');
const storyParty = require('../src/story-party');
const online = require('../src/online');

// The game port's review example: personality 0x1237003B is Brave (2); an Adamant Mint (3) leaves it as it is.
const RND = 0x1237003b, BRAVE = 2, ADAMANT = 3;

test('a mint\'s nature is its spare word\'s, read in place of its personality\'s', () => {
  assert.equal(RND % 25, BRAVE);
  assert.equal(mints.mintWord(ADAMANT), 0x4d03);
  assert.equal(mints.mintedNature(0x4d03), ADAMANT);
  assert.equal(mints.natureOf(RND, 0x4d03), ADAMANT);
  // anything else in the word (a GBA Pokémon's, say) is no mint's
  for (const other of [0, 0x1234, 0x4d19, 0x4dff, 0x4c03]) {
    assert.equal(mints.mintedNature(other), null, other.toString(16));
    assert.equal(mints.natureOf(RND, other), BRAVE);
  }
});

// A Pokémon of Colosseum's save (0x138 bytes): species, personality, and the spare word a mint writes
function pokemon(amari) {
  const b = Buffer.alloc(0x138);
  b.writeUInt16BE(25, 0);
  b.writeUInt32BE(RND, 0x04);
  b.writeUInt16BE(amari, 0xd4);
  return b;
}

test('a Story party member\'s minted nature goes to the room, and the battle line names it', () => {
  const minted = storyParty.readMember(pokemon(0x4d03), 0), plain = storyParty.readMember(pokemon(0), 0);
  assert.equal(minted.rnd, RND, 'the personality is the save\'s');
  assert.deepEqual(storyParty.wireNatures([{ mintNature: ADAMANT }, { mintNature: null }]), [ADAMANT, -1]);
  assert.equal(storyParty.wireNatures([{ mintNature: null }, {}]), undefined, 'a party without any says nothing new');
  assert.equal(minted.amari, 0x4d03);
  assert.equal(plain.amari, 0);

  const member = [25, RND, 2, 4, 0, 0, 70, 1, 0, 0, 0, 0, 0, 0, 0, 31, 31, 31, 31, 31, 31, 0, 0, 0, 0, 0, 0, '-'];
  assert.equal(storyParty.memberLine(0, 1, member, null, ADAMANT), `member 0 1 ${member.join(' ')} nature=3`);
  assert.equal(storyParty.memberLine(0, 1, member, 1, ADAMANT), `member 0 1 ${member.join(' ')} look=1 nature=3`);
  for (const none of [null, -1, 25, 1.5]) assert.equal(storyParty.memberLine(0, 1, member, null, none), `member 0 1 ${member.join(' ')}`);

  const lines = online.startLines({ seed: 7, players: [
    { name: 'A', party: [25, 25], members: [member, member], natures: [ADAMANT, -1] },
    { name: 'B', party: [25], members: [member] }] });
  assert.match(lines[0], /^member 0 0 25 .* - nature=3$/);
  assert.match(lines[1], /^member 0 1 25 .* -$/);
  assert.match(lines[2], /^member 1 0 25 .* -$/);
});
