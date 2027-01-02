'use strict';

// Species rows have one byte per regular ability. Keep these IDs in sync with
// host/gen6_abilities_text.h. Packs use the National ability number or the name.
const abilities = [
  { number: 256, id: 236, name: 'Neutralizing Gas',
    doc: 'Suppresses most other Abilities on both sides while this Pokémon is in battle.' },
  { number: 274, id: 235, name: 'Wind Rider',
    doc: 'Blocks wind moves and raises Attack by 1 when hit by one or when Tailwind starts or is active on entry.' }
];

// Regular slots are zero-based. Omitted slots retain their current ability.
const assignments = [
  { national: 109, name: 'Koffing', slot: 1, number: 256 },
  { national: 110, name: 'Weezing', slot: 1, number: 256 },
  { national: 275, name: 'Shiftry', slot: 1, number: 274 }
].map(entry => ({ ...entry, ability: abilities.find(a => a.number === entry.number) }));

function assignment(national, name) {
  if (national != null) return assignments.find(a => a.national === Number(national));
  const upper = name?.toUpperCase();
  return assignments.find(a => a.name.toUpperCase() === upper);
}

function applySlots(ids, change) {
  const result = [...ids];
  result[change.slot] = change.ability.id;
  return result;
}

module.exports = { abilities, assignment, applySlots };
