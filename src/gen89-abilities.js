'use strict';

// Species rows have one byte per regular ability. Keep these IDs in sync with
// host/gen6_abilities_text.h. Packs use the National ability number or the name.
const abilities = [
  { number: 274, id: 235, name: 'Wind Rider',
    doc: 'Blocks wind moves and raises Attack by 1 when hit by one or when Tailwind starts or is active on entry.' }
];

// Regular slots are zero-based. Omitted slots retain their current ability.
// A single-ability species clears the other regular slot inherited from its pack base.
const assignments = [
  { national: 275, name: 'Shiftry', slot: 1, number: 274 },
  { national: 946, name: 'Bramblin', slot: 0, number: 274, single: true },
  { national: 947, name: 'Brambleghast', short: 'BRAMBLGHST', slot: 0, number: 274, single: true }
].map(entry => ({ ...entry, ability: abilities.find(a => a.number === entry.number) }));

function assignment(national, name) {
  if (national != null) return assignments.find(a => a.national === Number(national));
  const upper = name?.toUpperCase();
  return assignments.find(a => upper && (a.name.toUpperCase() === upper || a.short === upper));
}

function applySlots(ids, change) {
  const result = [...ids];
  result[change.slot] = change.ability.id;
  if (change.single) result[1] = 0;
  return result;
}

module.exports = { abilities, assignment, applySlots };
