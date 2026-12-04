'use strict';
// Where the Pokémon's models, icons and cries come from (Settings → Later generations → Pokémon models): a source for each range
// of them, apart from which generations are turned on (src/generations.js). A Pokémon whose source isn't chosen, or
// whose model isn't made yet, is Substitute's doll, silent (src/pokemon-packs.js dollLooks), so a missing model never
// looks like another Pokémon.
//   - ownModels: the game's own Pokémon, Bulbasaur to Deoxys: as on the disc ('original'), or the player's Battle
//     Revolution ('pbr') or 3DS ('3ds') models of them all (the game's LOOK chunk: host/packlooks.c);
//   - gen4Models: Generation 4's: 'auto' (Battle Revolution's with its disc chosen, else the 3DS ROM's), 'pbr', '3ds',
//     or 'substitute';
//   - laterModels: Generations 5 to 7's: '3ds' (Battle Revolution has none of them) or 'substitute'.
// The Battle Revolution disc has Pokémon to Arceus; the 3DS ROM (Ultra Sun, Ultra Moon, Sun, Moon) has every one to
// Zeraora.

const OPTIONS = {
  ownModels: ['original', 'pbr', '3ds'],
  gen4Models: ['auto', 'pbr', '3ds', 'substitute'],
  laterModels: ['3ds', 'substitute']
};
const DEFAULTS = { ownModels: 'original', gen4Models: 'auto', laterModels: '3ds' };
const OWN_LAST = 386, GEN4_LAST = 493;
const ownNationals = () => Array.from({ length: OWN_LAST }, (_, i) => i + 1);

// The choices as kept. A config from before them had a Replace all models switch (pbrReplaceAll: Battle Revolution
// models for the game's own Pokémon), and each generation's models from its one source: those are what it moves to.
function normalize(input = {}) {
  const pick = (key, fallback) => OPTIONS[key].includes(input[key]) ? input[key] : fallback;
  return {
    ownModels: pick('ownModels', input.pbrReplaceAll === true ? 'pbr' : DEFAULTS.ownModels),
    gen4Models: pick('gen4Models', DEFAULTS.gen4Models),
    laterModels: pick('laterModels', DEFAULTS.laterModels)
  };
}

// Each range's source as it plays now: { own, 4, 5, 6, 7 }, each 'original' (own only), 'pbr', '3ds' or 'substitute'.
// `files`: which of the player's files can be used ({ pbr, usum }), and whether the game can show its own Pokémon with
// other models (ownLooks: a game from before it can't, so they stay as on the disc).
function resolve(settings = {}, { pbr = false, usum = false, ownLooks = true } = {}) {
  const chosen = normalize(settings);
  const gen4 = chosen.gen4Models !== 'auto' ? chosen.gen4Models : pbr ? 'pbr' : usum ? '3ds' : 'pbr';
  return { own: ownLooks ? chosen.ownModels : 'original', 4: gen4, 5: chosen.laterModels, 6: chosen.laterModels, 7: chosen.laterModels };
}

// The source of one Pokémon's models by its National Pokédex number (a form's: its base's)
function sourceOf(resolved, national) {
  if (national <= OWN_LAST) return resolved.own;
  if (national <= GEN4_LAST) return resolved[4];
  return resolved[7];
}

// The National Pokédex numbers a source makes models of, for the generations turned on (generationPokemon: [4, 5, 6, 7]
// as settings keep them) and the game's own where that source is theirs. Gen 4 is 387 to 493; 5 and 6 are one choice
// in Settings but each has its own generation file, so their numbers come from `ranges` ({ generation: [first, last] }).
function wanted(resolved, source, generationPokemon = [], ranges = {}) {
  const numbers = [];
  for (const generation of generationPokemon) {
    if (resolved[generation] !== source || !ranges[generation]) continue;
    const [first, last] = ranges[generation];
    for (let n = first; n <= last; n++) numbers.push(n);
  }
  if (resolved.own === source) numbers.push(...ownNationals());
  return [...new Set(numbers)].sort((a, b) => a - b);
}

// For Settings and the setup guide: what each choice is called
const LABELS = {
  original: 'As in the game', pbr: 'Battle Revolution', '3ds': '3DS', substitute: 'Substitute doll',
  auto: 'Battle Revolution, or 3DS without the disc'
};

module.exports = { OPTIONS, DEFAULTS, LABELS, OWN_LAST, GEN4_LAST, normalize, resolve, sourceOf, wanted };
