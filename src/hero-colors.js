'use strict';
// The heroes' colour regions, for the Customize page. Each hero's model has body textures (clothes, bag, hands)
// and a face texture, so a region is a set of texels: the main process sorts each texture's texels
// by colour (classify, blendEdges), and the page repaints a region with the chosen colour (recolor) every time a
// colour changes, keeping each texel as much lighter or darker than the region's typical shade as it was on the
// disc. The colour maths is the SMS launcher's Mario customizer's (mario-colors.js).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ColoHeroColors = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const rgb = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
  const seeds = list => list.map(value => rgb(`#${value}`));

  // Seeds are a few shades of each region as the disc has them (the lightest, typical and darkest of each colour
  // of the model's textures). A `face` region is only looked for on the face; the rest only on the body.
  // `keep` seeds catch texels no region should take: the whites of the eyes, lines, the mouth; on the body too, unless
  // the hero has `keepBody` seeds of their own for it (none: every body texel is some region's).
  // `battle` is the hero's battle model (a pkx archive), `stand` the model shown standing when it isn't the battle
  // model: `file` the archive, `entry` the model's id in it, `idle` the clip it stands in. Wes stands as his field
  // model, as on the name screen: his battle model's idle is his battle stance, and the opening's (ken_c1) has his
  // goggles down and no Snag Machine. The Game Boy Advance heroes' battle models stand at ease, with more detail
  // than their field models, so they stand as those; `field` is their field model (Colosseum's agb_*_b1 and akami_*_b1,
  // which the game opens in Wes's place), whose walking and running are their own, at Wes's clip numbers, and are what
  // the game plays. XD's disc hasn't these models. `games` are the games whose disc has the hero (both, unless it says): XD's carries
  // Colosseum's battle models of all five, the same textures, but not Wes's field model (`xd` changes a hero there).
  // `drawn` are the models the page draws a hero as, where they aren't those above (whose clips the game moves onto the
  // other heroes): Michael in the costume he wears from the HQ lab on, with the Snag Machine (rinto_1000, and the
  // battle model of that costume), where his first field model and battle model are from before he puts it on.
  // Michael, XD's hero, is on XD's disc only: his battle model's textures are one atlas, face and all, with his eyes
  // on a texture of their own. His Snag Machine has textures of its own too, drawn in his shirt's greys: a region with a
  // `part` is that region's texels on a texture with little else of the hero's on it, but for its `keep` colours (the
  // Snag Machine's blue glow, nearer his green eyes than anything else of his), kept as they are.
  const HEROES = [
    { id: 'wes', label: 'Wes', from: 'Pokémon Colosseum', stand: { file: 'field_common.fsys', entry: 0x00f70400, idle: 1 }, battle: { file: 'pkx_ken_a1.fsys' }, xd: { stand: null }, regions: [
      { id: 'coat', label: 'Coat', seeds: seeds(['0a3f5f', '0d4f78', '10537e']) },
      { id: 'suit', label: 'Suit', seeds: seeds(['151515', '2b2526', '313131', '1d202e', '292839', '363547']) },
      { id: 'trim', label: 'Trim', seeds: seeds(['731e00', '7f2200', '843000', '421000', '4f1500', '9c2c00', 'ad3800', 'ce5900']) },
      { id: 'machine', label: 'Snag Machine', seeds: seeds(['6d657b', '94869c', 'd6cfde', '29345a', '473f76', '6b558c']) },
      { id: 'hair', label: 'Hair', seeds: seeds(['786d57', '867965', '91826d']) },
      { id: 'skin', label: 'Skin', face: true, body: true, seeds: seeds(['a16d44', 'c6925a', 'c8935d', 'bd865a', 'cb9b6b', 'd0a073', 'ac7147', 'bd794a', 'a66f55']) },
      { id: 'eyes', label: 'Eyes', face: true, body: false, onePatch: true, strays: 'sort', at: [[0.262, 0.545, 0.11, 0.085], [0.74, 0.545, 0.11, 0.085]], seeds: seeds(['8c5710', 'b57510', 'ce8a18', 'e79e08', '682709', '592409']) },
    ], keep: seeds(['d6c7b5', 'ded3c6', 'e7dfd6', '4a1410', '652f1d', '7b5139', '6b594a', '8c6a4f']), presets: [
      { id: 'crimson', label: 'Crimson', colors: { coat: '#8c1c24', trim: '#e0a43a' } },
      { id: 'forest', label: 'Forest', colors: { coat: '#1f5a32', trim: '#d2b44a', suit: '#1c211c' } },
      { id: 'midnight', label: 'Midnight', colors: { coat: '#20223a', suit: '#0d0d12', trim: '#3fa9f5' } },
      { id: 'snow', label: 'Snow', colors: { coat: '#d6dbe3', suit: '#3a3f4a', trim: '#2a7fd4' } },
    ] },
    { id: 'brendan', label: 'Brendan', from: 'Pokémon Ruby and Sapphire', battle: { file: 'pkx_agb_m_a1.fsys' }, field: { file: 'people_archive.fsys', entry: 0x0d220400 }, xd: { field: null }, regions: [
      { id: 'jacket', label: 'Jacket', seeds: seeds(['9f1d21', 'a41e23', 'a51e23', '631010', '751418', '841818']) },
      { id: 'black', label: 'Shirt and shorts', seeds: seeds(['212021', '2e2d2e', '2d2e2d']) },
      { id: 'white', label: 'Hat and white', seeds: seeds(['a2a0a2', 'c3c0c0', 'ffffff']) },
      { id: 'bag', label: 'Bag', seeds: seeds(['a59652', 'ada25a', 'b5a66b', '7e713c', '908346', '9c8e52']) },
      { id: 'skin', label: 'Skin', face: true, body: true, seeds: seeds(['ce925a', 'f4c08c', 'f7c38c', 'dbaa75']) },
      { id: 'eyes', label: 'Eyes', face: true, body: false, onePatch: true, at: [[0.273, 0.342, 0.045, 0.113], [0.727, 0.342, 0.045, 0.113]], seeds: seeds(['42414a', '524d4a', '75767b', '97989f']) },
    ], keep: seeds(['e7e7e7', 'fffbff', 'ffffff', 'efddcd', '736257', '90755e']), keepBody: seeds(['736257', '90755e']), presets: [
      { id: 'emerald', label: 'Emerald', colors: { jacket: '#2f8a4a', bag: '#d8c060' } },
      { id: 'ocean', label: 'Ocean', colors: { jacket: '#2459b0', black: '#1a2233' } },
      { id: 'shadow', label: 'Shadow', colors: { jacket: '#2a2a33', black: '#101014', white: '#7a7a86', bag: '#5a5a66' } },
    ] },
    { id: 'may', label: 'May', from: 'Pokémon Ruby and Sapphire', battle: { file: 'pkx_agb_f_a1.fsys' }, field: { file: 'people_archive.fsys', entry: 0x031e0400 }, xd: { field: null }, regions: [
      { id: 'shirt', label: 'Shirt and bandana', seeds: seeds(['811002', '9c2821', 'a42c21', 'a5261b', 'a52c21', 'ad3021']) },
      { id: 'shorts', label: 'Shorts', seeds: seeds(['333233', '363536']) },
      { id: 'white', label: 'White', seeds: seeds(['bdc3ce', 'dee3e7', 'ffffff']) },
      { id: 'details', label: 'Gloves and shoes', seeds: seeds(['292c5a', '393960', '4c497b']) },
      { id: 'bag', label: 'Bag', seeds: seeds(['9c7f2d', 'ad9239', 'baa74f']) },
      { id: 'hair', label: 'Hair', seeds: seeds(['755f4c', '816d5a', '8c7563']) },
      { id: 'skin', label: 'Skin', face: true, body: true, seeds: seeds(['c8a680', 'efcb9c', 'f1cba2', 'd6aa84', 'efc9a0']) },
      { id: 'eyes', label: 'Eyes', face: true, body: false, onePatch: true, at: [[0.273, 0.504, 0.055, 0.107], [0.719, 0.504, 0.055, 0.107]], seeds: seeds(['36436d', '4a5573', '7070a1', '7e85a1', '73a6bd', '31366a', '423c7b']) },
      { id: 'lips', label: 'Lips', face: true, body: false, follows: 'skin', at: [[0.5, 0.81, 0.15, 0.06]], seeds: seeds(['c6554a', 'c66152', 'd74e43', 'd0443f']) },
      { id: 'eyeshadow', label: 'Eyeshadow', face: true, body: false, follows: 'skin', at: [[0.29, 0.42, 0.14, 0.13], [0.71, 0.42, 0.14, 0.13]], seeds: seeds(['cd7c54', 'e79673', 'ef9a73', 'fa9e6d']) },
    ], keep: seeds(['cecbd6', 'e7e7ff', 'ffffff']), keepBody: [], presets: [
      { id: 'emerald', label: 'Emerald', colors: { shirt: '#2f8a4a' } },
      { id: 'sky', label: 'Sky', colors: { shirt: '#3a7ad8', shorts: '#1c2440' } },
      { id: 'sunset', label: 'Sunset', colors: { shirt: '#e07a20', shorts: '#3a2a5a', bag: '#c84a6a' } },
    ] },
    { id: 'red', label: 'Red', from: 'Pokémon FireRed and LeafGreen', battle: { file: 'pkx_akami_m_a1.fsys' }, field: { file: 'people_archive.fsys', entry: 0x0d270400 }, xd: { field: null }, regions: [
      { id: 'vest', label: 'Vest and cap', seeds: seeds(['993a31', 'a54539', 'aa4639', '6b2418', '782920', '833026']) },
      { id: 'jeans', label: 'Jeans', seeds: seeds(['4a697b', '5a7b8e', '5a7d8e']) },
      { id: 'shirt', label: 'Shirt and wristbands', seeds: seeds(['101029', '1b1a3c', '1c1c41']) },
      { id: 'white', label: 'White', seeds: seeds(['cec7ad', 'ffffff']) },
      { id: 'bag', label: 'Bag', seeds: seeds(['b5a252', 'c6ae5a', 'c8b460', '947d39', '9c8a42', 'a79444']) },
      { id: 'black', label: 'Shoes and straps', seeds: seeds(['292831', '393c42', '3f3f42']) },
      { id: 'hair', label: 'Hair', seeds: seeds(['8c6139', '906b45', 'ad794a']) },
      { id: 'skin', label: 'Skin', face: true, body: true, seeds: seeds(['d6a673', 'f7c38c', 'daa46f']) },
      { id: 'eyes', label: 'Eyes', face: true, body: false, onePatch: true, at: [[0.264, 0.4, 0.047, 0.098], [0.738, 0.4, 0.047, 0.098]], seeds: seeds(['6b594a', '6b5d52', '7b716b', '8e837b', '9c928c']) },
    ], keep: seeds(['dedbd6', 'efefef', 'ffffff', '3e3e49', '52494a']), keepBody: [], presets: [
      { id: 'leafgreen', label: 'Green', colors: { vest: '#2f8a4a' } },
      { id: 'navy', label: 'Navy', colors: { vest: '#24346e', jeans: '#2a2a33' } },
      { id: 'gold', label: 'Gold', colors: { vest: '#d8a832', jeans: '#3a3a44', shirt: '#2a1a10' } },
    ] },
    { id: 'leaf', label: 'Leaf', from: 'Pokémon FireRed and LeafGreen', battle: { file: 'pkx_akami_f_a1.fsys' }, field: { file: 'people_archive.fsys', entry: 0x0d260400 }, xd: { field: null }, regions: [
      { id: 'top', label: 'Top and socks', seeds: seeds(['6b9aad', '78a8b7']) },
      { id: 'skirt', label: 'Skirt and trim', seeds: seeds(['843831', '9c4942', 'a95145', '8c2c21', 'a74f42']) },
      { id: 'white', label: 'Hat and shoes', seeds: seeds(['ffffff', 'd0cdb7', 'e6e1d3', 'eeebde']) },
      { id: 'bag', label: 'Bag', seeds: seeds(['948344', 'b29c4a', 'c6b05a']) },
      { id: 'details', label: 'Details', seeds: seeds(['1b1a3c', '211c42', '424139', '4a4d4a']) },
      { id: 'hair', label: 'Hair', seeds: seeds(['86613c', '8e6944', '997144']) },
      { id: 'skin', label: 'Skin', face: true, body: true, seeds: seeds(['e7ba84', 'f1cba2', 'ce9e75', 'e9be99']) },
      { id: 'eyes', label: 'Eyes', face: true, body: false, onePatch: true, at: [[0.273, 0.523, 0.045, 0.098], [0.729, 0.523, 0.045, 0.098]], seeds: seeds(['5a4942', '63554a', '685e54', '8e817b', '9c938b']) },
      { id: 'lips', label: 'Lips', face: true, body: false, follows: 'skin', at: [[0.5, 0.86, 0.16, 0.06]], seeds: seeds(['c35f4f', 'd68673', 'cd322e', 'd54a48']) },
      { id: 'eyeshadow', label: 'Eyeshadow', face: true, body: false, follows: 'skin', at: [[0.21, 0.54, 0.05, 0.11], [0.79, 0.54, 0.05, 0.11]], seeds: seeds(['d38065', 'e7aa73', 'eda772', 'f1a670']) },
    ], keep: seeds(['efd7c6', 'fff7ff', 'ffffff']), keepBody: [], presets: [
      { id: 'rose', label: 'Rose', colors: { top: '#d86a8a', skirt: '#5a2a4a' } },
      { id: 'mint', label: 'Mint', colors: { top: '#6ad8b0', skirt: '#2a5a6a' } },
      { id: 'night', label: 'Night', colors: { top: '#2a2f4a', skirt: '#141420', white: '#9aa0b4' } },
    ] },
    { id: 'michael', label: 'Michael', from: 'Pokémon XD: Gale of Darkness', games: ['xd'], stand: { file: 'people_archive.fsys', entry: 0x16c90400, idle: 3 }, battle: { file: 'pkx_rinto_0101.fsys' },
      drawn: { stand: { file: 'people_archive.fsys', entry: 0x169f0400, idle: 3 }, battle: { file: 'pkx_rinto_1101.fsys' } }, regions: [
      { id: 'jacket', label: 'Jacket', seeds: seeds(['e6a519', 'd69914', 'bc8612', '9b6c0f']) },
      { id: 'jeans', label: 'Jeans', seeds: seeds(['253a64', '1e2f54', '12203a']) },
      { id: 'dark', label: 'Shirt and gloves', seeds: seeds(['342e2a', '45413f', '5b585a', '13151a']) },
      { id: 'machine', label: 'Snag Machine', seeds: [], part: 'dark', keep: seeds(['29494a', '315152', '4a6d6b', '63aaad', '80c4c6']) },
      { id: 'hair', label: 'Hair and stripes', seeds: seeds(['95412c', '7b2a1d', '8c291e', '9c3129', 'a63729', '7b2017']) },
      { id: 'skin', label: 'Skin', face: true, body: true, seeds: seeds(['eeb686', 'd6996b', 'ad7a57']) },
      { id: 'eyes', label: 'Eyes', face: true, body: true, seeds: seeds(['2a5541', '407458', '54916c', '16382a']) },
    ], keep: seeds(['fefefe', 'c3c0b7', '9c9992', '7b7873', 'a19c95', 'c2bdb2']), presets: [
      { id: 'crimson', label: 'Crimson', colors: { jacket: '#b02a2a', jeans: '#1c1c24' } },
      { id: 'sky', label: 'Sky', colors: { jacket: '#3a8ad8', jeans: '#e8e8f0' } },
      { id: 'shadow', label: 'Shadow', colors: { jacket: '#2a2a33', jeans: '#14141a', hair: '#d8d8e0' } },
    ] },
    // Rui is a companion appearance, never a playable or online trainer.
    { id: 'rui', label: 'Rui', from: 'Pokémon Colosseum · Companion', playable: false, companion: true, games: ['colosseum'],
      stand: { file: 'people_archive.fsys', entry: 0x0d4e0400, idle: 0 },
      battle: { file: 'people_archive.fsys', entry: 0x0d4e0400 }, regions: [
      { id: 'jacket', label: 'Jacket', seeds: seeds(['23516b', '38647b', '527e94', '163c52']) },
      { id: 'skirt', label: 'Skirt', seeds: seeds(['b4c5cb', 'cedbe0', 'e5edef', '96adb8']) },
      { id: 'trim', label: 'Pink trim', seeds: seeds(['bc8bab', 'd4aec7', '9f7897', 'ebd0e0']) },
      { id: 'shorts', label: 'Top', seeds: seeds(['481777', '63258d', '321057', '7b3f9e']) },
      { id: 'boots', label: 'Boots', seeds: seeds(['cf368e', 'e34ca0', 'ad2875', 'f062ae']) },
      { id: 'socks', label: 'Socks', body: false, spatial: true, seeds: [] },
      { id: 'hair', label: 'Hair', seeds: seeds(['ab5122', 'c5682a', 'df7e31', '7f3618']) },
      { id: 'skin', label: 'Skin', face: true, body: true, seeds: seeds(['e9ba8c', 'edc99b', 'd4a579', 'c68e61']) },
      { id: 'eyebrows', label: 'Eyebrows', face: true, body: false,
        at: [[0.19, 0.285, 0.21, 0.09], [0.81, 0.285, 0.21, 0.09]],
        seeds: seeds(['ba582c', 'cf6b35', 'df7e40', '9c4728', 'e99656']) },
      { id: 'eyes', label: 'Eyes', face: true, body: false, onePatch: true,
        at: [[0.25, 0.46, 0.10, 0.16], [0.75, 0.46, 0.10, 0.16]], seeds: seeds(['3b6394', '303f75', '638ec7', '89c5e8']) },
    ], keep: seeds(['ffffff', 'f1eff2', '151824', '342131', 'ba6255', 'dc8d79']), keepBody: [], presets: [
      { id: 'ocean', label: 'Ocean', colors: { jacket: '#284f94', skirt: '#284f94', trim: '#c9eaff', shorts: '#182548', boots: '#315b9e' } },
      { id: 'forest', label: 'Forest', colors: { jacket: '#386448', skirt: '#386448', trim: '#e6cf8e', shorts: '#243b31', boots: '#6b5139' } },
      { id: 'night', label: 'Night', colors: { jacket: '#292535', skirt: '#292535', trim: '#a878d4', shorts: '#181322', boots: '#4c255f' } },
    ] },
    { id: 'bike', label: 'Motorcycle', from: 'Pokémon Colosseum · Vehicle', playable: false, vehicle: true, games: ['colosseum'],
      stand: { file: 'people_archive.fsys', entry: 0x06af0400, idle: 0 },
      battle: { file: 'people_archive.fsys', entry: 0x06af0400 },
      previewTextures: [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,27,28,29,30],
      regions: [
        { id: 'body', label: 'Bodywork', spatial: true, seeds: [] },
        { id: 'decals', label: 'Decals and flames', spatial: true, seeds: [] },
        { id: 'seat', label: 'Seat and black trim', spatial: true, seeds: [] },
        { id: 'tires', label: 'Tyres', spatial: true, seeds: [] },
        { id: 'engine', label: 'Engine', spatial: true, seeds: [] },
        { id: 'grilles', label: 'Grilles', spatial: true, seeds: [] },
        { id: 'exhaust', label: 'Exhausts', spatial: true, seeds: [] },
        { id: 'metal', label: 'Light metal and details', spatial: true, seeds: [] },
        { id: 'lamps', label: 'Lights', spatial: true, seeds: [] },
        { id: 'chrome', label: 'Metallic reflections', spatial: true, seeds: [] },
        { id: 'blueReflection', label: 'Blue reflections', spatial: true, seeds: [] },
      ], keep: [], presets: [
        { id: 'ice', label: 'Ice', colors: { body: '#eeeeee', decals: '#56dce8', seat: '#252a32', engine: '#52616b', metal: '#c4d2db', lamps: '#9defff' } },
        { id: 'shadow', label: 'Shadow', colors: { body: '#252233', decals: '#9356e0', seat: '#14121c', metal: '#666479', lamps: '#bd84ff' } },
        { id: 'gold', label: 'Gold', colors: { body: '#c29b38', decals: '#272c36', seat: '#302821', metal: '#dcc785', lamps: '#fff0ae' } },
      ] },
  ];
  // Characters the player imported (model-import.js; the main process keeps them, model-import-store.js): each shows as a
  // hero of its own, in both games, with its own animations and Wes's moved onto it, and no colour regions. setImported
  // takes their list ({ id, label, joints, clips: [{ name, frames }] }) as the main process reads it.
  let IMPORTED = [];
  const setImported = list => {
    IMPORTED = (Array.isArray(list) ? list : []).filter(each => each && typeof each.id === 'string' && each.id.startsWith('import:')).map(each => ({
      id: each.id, label: String(each.label || 'Imported model'), from: 'Imported model', imported: true, joints: Number(each.joints) || 0,
      clips: Array.isArray(each.clips) ? each.clips.map(clip => ({ name: String(clip.name || ''), frames: Number(clip.frames) || 0 })) : [],
      roles: rolesOf(each), regions: [], keep: [], presets: [] }));
  };
  const hero = id => HEROES.find(each => each.id === id) || IMPORTED.find(each => each.id === id) || null;
  // The heroes a game's disc has, and a hero as that game has them (its `xd` changes applied), then the imported ones
  const heroesFor = (game = 'colosseum') => [...HEROES.filter(each => !each.games || each.games.includes(game)), ...IMPORTED];
  const heroIn = (id, game = 'colosseum') => {
    const found = heroesFor(game).find(each => each.id === id);
    return found ? { ...found, ...(found[game] || {}) } : null;
  };
  // The model the page draws a hero (as heroIn has them) as, `kind` 'stand', 'field' or 'battle': { file, entry, idle }
  const drawnModel = (found, kind) => found.drawn?.[kind] || (kind !== 'battle' && found[kind]) || found.battle;

  // What the page can play. `slot` is a trainer's battle motion slot (the game's wazaSequenceTrainerCreate
  // sequence): a hero whose model has none in that slot plays Wes's, moved onto their skeleton (hero-retarget.js).
  // Standing (idle) is the hero standing: their field model, else the battle model's slot 0. `field` is a clip of the
  // game's own hero's field model, by game (Colosseum's Wes, ken_b1: 2 walking, 3 running; XD's Michael, rinto_0000: 5
  // walking, 8 running), which every other hero plays moved onto them, as the game does for an imported character.
  const MOTIONS = [
    { id: 'idle', label: 'Standing', group: 'field' },
    { id: 'walk', label: 'Walking', group: 'field', field: { colosseum: 2, xd: 5 } },
    { id: 'run', label: 'Running', group: 'field', field: { colosseum: 3, xd: 8 } },
    { id: 'stance', label: 'Battle stance', slot: 0, group: 'battle' },
    { id: 'throw', label: 'Poké Ball throw', slot: 1 },
    { id: 'snag', label: 'Snag Ball throw', slot: 7 },
    { id: 'snagReady', label: 'Snag Machine ready', slot: 6 },
    // The game gives the rest no names: these say how they look (slot 9 plays slot 8's clip)
    { id: 'wide', label: 'Wide stance', slot: 2 },
    { id: 'lean', label: 'Leaning stance', slot: 3 },
    { id: 'guard', label: 'Guard stance', slot: 4 },
    { id: 'tall', label: 'Standing tall', slot: 5 },
    { id: 'turn', label: 'Quick turn', slot: 8 },
    { id: 'headDown', label: 'Head down', slot: 10 },
  ];
  // The motions an imported character can play one of its own animations for in the story, in place of the game's hero's
  // moved onto it (imported-moves.js): the clip number each game's field model plays it at (as `field` above, and 1 and
  // 3 standing), and the animation names that suggest it
  const ROLES = [
    { id: 'idle', label: 'Standing', slot: { colosseum: 1, xd: 3 }, names: /\b(idle|stand(ing)?|breath(e|ing)?)\b/i, paced: false },
    { id: 'walk', label: 'Walking', slot: { colosseum: 2, xd: 5 }, names: /walk/i, paced: true },
    { id: 'run', label: 'Running', slot: { colosseum: 3, xd: 8 }, names: /run|jog|sprint/i, paced: true },
  ];
  // The animation an imported character's entry ({ clips, roles }) plays for each of them ({ idle, walk, run }: the
  // animation's index, or null for the game's hero's). One that has never picked plays the animations named for them.
  const rolesOf = entry => {
    const clips = Array.isArray(entry?.clips) ? entry.clips : [], saved = entry?.roles && typeof entry.roles === 'object' ? entry.roles : null, out = {};
    for (const role of ROLES) {
      if (saved) {
        const index = saved[role.id];
        out[role.id] = Number.isInteger(index) && index >= 0 && index < clips.length ? index : null;
      } else {
        const index = clips.findIndex(clip => role.names.test(String(clip?.name || '')) && clip.frames > 1);
        out[role.id] = index >= 0 ? index : null;
      }
    }
    return out;
  };
  // An imported character's motions: its own animations (`own`, the clip's index), then Wes's, moved onto it; one with no
  // skeleton only stands still.
  const MOTION_GROUP = { own: 'Its own animations', field: 'Field', battle: 'Battle' };
  // whose field moves a game's other heroes play: its own hero's (battle moves are always Wes's)
  const fieldHero = (game = 'colosseum') => (game === 'xd' ? 'michael' : 'wes');
  const wesHas = (motion, game) => !motion.field || Boolean(heroIn(fieldHero(game), game)?.stand);
  const importedMotions = (found, game) => (found.joints ? [...found.clips.map((clip, own) => ({ id: `own:${own}`, label: clip.name || `Animation ${own + 1}`, own, group: 'own' })),
    ...MOTIONS.filter(motion => wesHas(motion, game)).map(motion => ({ ...motion, wes: true, group: motion.group || 'battle' }))] : [{ id: 'still', label: 'Standing still', still: true }]);
  const motionsOf = (id, game = 'colosseum') => {
    const found = hero(id);
    if (found?.imported) return importedMotions(found, game);
    return found?.playable === false ? MOTIONS.filter(motion => motion.id === 'idle')
      : MOTIONS.filter(motion => (!motion.only || motion.only === id) && wesHas(motion, game)).map(motion => ({ ...motion, group: motion.group || 'battle' }));
  };
  // Which model a motion is played on: the battle model, but for a hero's field motions when they have a model to stand as,
  // and for walking and running when they have a field model of their own
  const modelFor = (id, motion, game = 'colosseum') => {
    const found = heroIn(id, game), field = Boolean(MOTIONS.find(each => each.id === motion)?.field);
    if ((motion === 'idle' || field) && found?.stand) return 'stand';
    return field && found?.field ? 'field' : 'battle';
  };
  // a field motion's clip in the field hero's model (fieldHero), or its standing idle
  const fieldClip = (motion, game = 'colosseum') => (motion.field ? motion.field[game] ?? -1 : heroIn(fieldHero(game), game)?.stand?.idle ?? -1);

  // Vehicle atlas regions are spatial as well as chromatic: red bodywork and purple decals
  // share an atlas with tyres, radiator, engine, seat and pipes. Small reflection maps stay separate.
  function classifyBike(rgba, width, height, disc) {
    const mask = new Uint8Array(width * height).fill(255);
    const regions = hero('bike').regions, ids = Object.fromEntries(regions.map((r, i) => [r.id, i]));
    const atlas = disc.width === 256 && disc.height === 256;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x, o = i * 4;
      if (rgba[o + 3] < 8) continue;
      const r = rgba[o], g = rgba[o + 1], b = rgba[o + 2], u = (x + 0.5) / width, v = (y + 0.5) / height;
      let id;
      if (!atlas) id = disc.width === 32 && disc.height === 16 ? 'chrome' : b > r + 3 && b > g ? 'blueReflection' : 'chrome';
      else if (r > g * 1.22 + 8 && r > b * 1.10 + 5) id = 'body';
      else if (b > g * 1.14 + 4 && b > r * 1.08 + 3) id = 'decals';
      else if (v < 0.075 && u > 0.36 && u < 0.80) id = 'exhaust';
      else if (u > 0.11 && u < 0.245 && v > 0.675 && v < 0.79) id = 'lamps';
      else if (u > 0.51 && u < 0.9 && v > 0.70) id = 'tires';
      else if ((u < 0.38 && v > 0.43 && v < 0.54 || u > 0.80 && u < 0.91 && v < 0.08) && Math.max(r, g, b) < 105) id = 'seat';
      else if (u > 0.41 && u < 0.69 && v > 0.07 && v < 0.21 || u < 0.11 && v > 0.51 && v < 0.80 || u > 0.90 && v > 0.21 && v < 0.86) id = 'grilles';
      else if (u < 0.40 && v > 0.50) id = 'engine';
      else id = 'metal';
      mask[i] = ids[id];
    }
    return { mask, face: false };
  }

  // CIE Lab, with lightness counted at half weight so shading within a region matters less than its hue.
  const LINEAR = Float64Array.from({ length: 256 }, (_, v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  const lin = v => LINEAR[Math.max(0, Math.min(255, Math.round(v)))];
  function lab([r, g, b]) {
    const R = lin(r), G = lin(g), B = lin(b);
    const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
    const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  // A texture's colours repeat a great deal (an HD image is a million texels of a few thousand colours)
  function labCache() {
    const cache = new Map();
    return (r, g, b) => {
      const key = (r << 16) | (g << 8) | b;
      let value = cache.get(key);
      if (!value) cache.set(key, value = lab([r, g, b]));
      return value;
    };
  }
  function distance(a, b) { return ((a[0] - b[0]) * 0.5) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2; }
  function rgbFromLab([L, a, b]) {
    const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    const inv = t => t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787;
    const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
    const gamma = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
    return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z]
      .map(v => Math.max(0, Math.min(255, Math.round(gamma(Math.max(0, v))))));
  }

  // Each texel's CIE lightness (0-100), stored as 0-255.
  function lightness(rgba, labOf = labCache()) {
    const out = new Uint8Array(rgba.length / 4);
    for (let i = 0; i < out.length; i++) out[i] = Math.round(labOf(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2])[0] * 2.55);
    return out;
  }

  // Textures this small (a lens's gradient, 32x32 at most on every hero) are left as they are. It's the disc's size
  // that counts: an HD image of one is larger, and Michael's hair has a texture of its own of 24x64.
  const SMALLEST = 32 * 32;
  // A texture mostly skin is the face: only face regions are looked for on it
  const FACE_SHARE = 0.6;

  // A region index per texel (into the hero's regions, or 255 to leave as is), and whether it's the face.
  // A texel's colour picks its region, then where it is settles what colour can't: eye colours count as the eyes only
  // where they're ringed by the eye (not skin), and a speck of one region inside another goes with what's around it.
  function classify(heroId, rgba, width, height, labOf = labCache(), disc = { width, height }) {
    if (heroId === 'bike') return classifyBike(rgba, width, height, disc);
    const { regions, keep, keepBody = keep } = hero(heroId);
    const mask = new Uint8Array(width * height).fill(255);
    if (disc.width * disc.height <= SMALLEST) return { mask, face: false };
    const regionSeeds = regions.map(region => region.seeds.map(lab));
    const nearest = (c, allowed, keepSeeds) => {
      let best = 255, bestDistance = Infinity;
      for (const region of allowed) for (const seed of regionSeeds[region]) {
        const d = distance(c, seed);
        if (d < bestDistance) { bestDistance = d; best = region; }
      }
      for (const seed of keepSeeds) if (distance(c, seed) < bestDistance) { bestDistance = distance(c, seed); best = 255; }
      return best;
    };
    // a texel's region depends on its colour alone: each colour is worked out once (an HD image repeats them a lot)
    const run = (allowed, keepSeeds) => {
      const known = new Map();
      for (let i = 0; i < width * height; i++) {
        if (rgba[i * 4 + 3] < 8) { mask[i] = 255; continue; }
        const key = (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2];
        let best = known.get(key);
        if (best === undefined) known.set(key, best = nearest(labOf(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]), allowed, keepSeeds));
        mask[i] = best;
      }
    };
    const all = regions.map((_, i) => i), skin = regions.findIndex(region => region.id === 'skin');
    run(all.filter(i => regions[i].body !== false), keepBody.map(lab));
    let opaque = 0, skinCount = 0;
    for (let i = 0; i < mask.length; i++) if (rgba[i * 4 + 3] >= 8) { opaque++; if (mask[i] === skin) skinCount++; }
    const face = opaque > 0 && skinCount / opaque >= FACE_SHARE;
    if (face) {
      const faceRegions = all.filter(i => regions[i].face), keepSeeds = keep.map(lab);
      run(faceRegions, keepSeeds);
      // Some face regions are drawn in the same places on every copy of the face (their `at`: ellipses as shares of
      // the texture, which an HD image keeps): the irises, lips, eyeshadow. Their colours elsewhere (the shade under a
      // brow, lashes and brows drawn in the eye colour, a mouth corner) are sorted again without them: those like the
      // eyes' own colours are kept as drawn (lashes, brows), unless the eyes' `strays` are 'sort' (Wes's lids are
      // shaded in his eyes' orange), and the rest go with the nearest other region. In an iris's
      // ellipse only the iris itself (its largest patches) is the eye, not a corner of the lid line or a lash.
      const placed = faceRegions.filter(i => regions[i].at);
      if (placed.length) {
        const where = placed.map(region => {
          const inside = new Int8Array(mask.length).fill(-1);
          for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
            const u = (x + 0.5) / width, v = (y + 0.5) / height;
            inside[y * width + x] = regions[region].at.findIndex(([cu, cv, ru, rv]) => ((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2 <= 1);
          }
          return inside;
        });
        const sortAgain = (i, without) => {
          const allowed = faceRegions.filter(r => r !== without && (!regions[r].at || where[placed.indexOf(r)][i] >= 0));
          const kept = regions[without].onePatch && regions[without].strays !== 'sort' ? [...keepSeeds, ...regionSeeds[without]] : keepSeeds;
          const best = nearest(labOf(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]), allowed, kept);
          return best === without ? 255 : best;
        };
        placed.forEach((region, k) => {
          const inside = where[k];
          for (let i = 0; i < mask.length; i++) if (mask[i] === region && inside[i] < 0) mask[i] = sortAgain(i, region);
          if (!regions[region].onePatch) return;
          // the middle of an iris is all eye, line and highlight: a small texture's iris shades blend towards the skin's,
          // so there they're sorted without the skin (not on a larger one, whose blink frames have skin there: the lids)
          const { at: ellipses } = regions[region], noSkin = faceRegions.filter(r => r !== skin && (!regions[r].at || r === region));
          if (width * height <= SMALL_FACE) for (let i = 0; i < mask.length; i++) if (mask[i] === skin && inside[i] >= 0) {
            const [cu, cv, ru, rv] = ellipses[inside[i]], u = (i % width + 0.5) / width, v = (Math.floor(i / width) + 0.5) / height;
            if (((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2 <= IRIS_MIDDLE ** 2)
              mask[i] = nearest(labOf(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]), noSkin, keepSeeds);
          }
          // (a small texture's iris is cut into pieces by its pupil and highlight: those centred in the middle of the
          // ellipse are kept too, where a lid line's corner or lash would lie at its edge)
          const { at } = regions[region], parts = components(mask, rgba, width, height, region, i => inside[i]), largest = at.map(() => null);
          for (const part of parts) { const k = inside[part.texels[0]]; if (!largest[k] || part.texels.length > largest[k].texels.length) largest[k] = part; }
          const centred = part => {
            let u = 0, v = 0;
            for (const i of part.texels) { u += (i % width + 0.5) / width; v += (Math.floor(i / width) + 0.5) / height; }
            const [cu, cv, ru, rv] = at[inside[part.texels[0]]], n = part.texels.length;
            return ((u / n - cu) / ru) ** 2 + ((v / n - cv) / rv) ** 2 <= 0.5 ** 2;
          };
          // and an iris is tall: a closed eye's lash line in the eyes' colour (a blink frame's) is not one
          const tall = part => {
            let top = height, bottom = -1;
            for (const i of part.texels) { const y = Math.floor(i / width); top = Math.min(top, y); bottom = Math.max(bottom, y); }
            return width * height <= SMALL_FACE || bottom - top + 1 >= IRIS_HEIGHT * 2 * at[inside[part.texels[0]]][3] * height;
          };
          const kept = new Uint8Array(mask.length);
          for (const part of parts) if ((part === largest[inside[part.texels[0]]] || centred(part)) && tall(part)) for (const i of part.texels) kept[i] = 1;
          for (let i = 0; i < mask.length; i++) if (mask[i] === region && !kept[i]) mask[i] = sortAgain(i, region);
          // An iris's shade under the lid can be nearer the skin's colours: a patch of skin touching the iris and wholly
          // inside its ellipse is the iris (the lid's own shade runs on out of it)
          if (skin >= 0) for (const part of components(mask, rgba, width, height, skin, i => inside[i])) {
            let touches = false, rim = false;
            for (const i of part.border) {
              if (kept[i]) touches = true;
              else if (inside[i] !== inside[part.texels[0]]) { rim = true; break; }
            }
            if (!rim && touches) for (const i of part.texels) mask[i] = region;
          }
        });
      }
    }
    tidy(mask, rgba, width, height);
    // a part drawn on textures of its own in another region's colours (Michael's Snag Machine in his shirt's greys): on
    // a texture where that region is most of what there is of the hero, every texel of a region is the part's, but those
    // nearer its own `keep` colours than any region's (its glow), which are kept as they are
    regions.forEach((region, part) => {
      const from = regions.findIndex(each => each.id === region.part);
      if (from < 0 || face) return;
      let own = 0, other = 0;
      for (let i = 0; i < mask.length; i++) if (mask[i] !== 255 && rgba[i * 4 + 3] >= 8) { if (mask[i] === from) own++; else other++; }
      if (!own || other > own * PART_OTHERS) return;
      const kept = (region.keep || []).map(lab), seeded = all.filter(i => regionSeeds[i].length);
      for (let i = 0; i < mask.length; i++) if (mask[i] !== 255)
        mask[i] = kept.length && nearest(labOf(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]), seeded, kept) === 255 ? 255 : part;
    });
    if (heroId === 'rui' && !face) {
      // The white mini-skirt is the upper-right panel of the body atlas. The blue
      // long panels are part of the jacket; they must keep the Jacket control.
      const skirt = regions.findIndex(region => region.id === 'skirt');
      const socks = regions.findIndex(region => region.id === 'socks');
      const otherBody = all.filter(i => i !== skirt && regions[i].body !== false);
      const kept = keepBody.map(lab);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = y * width + x, o = i * 4, u = (x + 0.5) / width, v = (y + 0.5) / height;
        if (rgba[o + 3] < 8) continue;
        // Similar pale colours elsewhere (boot soles, trim) are not the skirt.
        if (mask[i] === skirt && !(u >= 0.60 && v <= 0.41))
          mask[i] = nearest(labOf(rgba[o], rgba[o + 1], rgba[o + 2]), otherBody, kept);
        // The dark sock panel has the jacket's blue in its shading, but is separate.
        if (u >= 0.895 && v >= 0.72 && v <= 0.88 && Math.max(rgba[o], rgba[o + 1], rgba[o + 2]) < 110)
          mask[i] = socks;
      }
    }
    return { mask, face };
  }

  // The most texels of the hero's other regions a part's texture has, against those of the region it's drawn in
  const PART_OTHERS = 0.5;
  // How far out from an iris ellipse's middle (as a share of its size) no skin is looked for, on a face this small
  const IRIS_MIDDLE = 0.6, SMALL_FACE = 64 * 64;
  // The least an iris patch spans of its ellipse's height (a shorter one is a closed eye's lashes)
  const IRIS_HEIGHT = 0.3;
  // The 8-connected patches of one region's texels, each in one `group` (none where it's below 0): each one's texels
  // and the opaque texels around it
  function components(mask, rgba, width, height, region, group = () => 0) {
    const seen = new Uint8Array(mask.length), out = [], stack = [];
    for (let start = 0; start < mask.length; start++) {
      if (seen[start] || mask[start] !== region || rgba[start * 4 + 3] < 8 || group(start) < 0) continue;
      const texels = [], border = new Set();
      seen[start] = 1; stack.push(start);
      while (stack.length) {
        const i = stack.pop(), x = i % width, y = (i - x) / width;
        texels.push(i);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const n = ny * width + nx;
          if (rgba[n * 4 + 3] < 8) continue;
          if (mask[n] === region && group(n) === group(i)) { if (!seen[n]) { seen[n] = 1; stack.push(n); } } else border.add(n);
        }
      }
      out.push({ texels, border });
    }
    return out;
  }
  // Specks: a patch this small (a few texels on the disc's textures, more on an HD image's) takes the region most of
  // its neighbours have, so a repainted region doesn't leave dots of its old colour (or carry dots into its neighbour).
  function tidy(mask, rgba, width, height) {
    const smallest = Math.max(3, Math.round(width * height / 12000));
    for (let pass = 0; pass < 2; pass++) {
      const labels = new Set(mask);
      let changed = false;
      for (const region of labels) for (const part of components(mask, rgba, width, height, region)) {
        if (part.texels.length >= smallest || !part.border.size) continue;
        const votes = new Map();
        for (const i of part.border) votes.set(mask[i], (votes.get(mask[i]) || 0) + 1);
        let best = region, most = 0;
        for (const [label, n] of votes) if (n > most) { most = n; best = label; }
        if (best !== region) { for (const i of part.texels) mask[i] = best; changed = true; }
      }
      if (!changed) break;
    }
  }

  // Each region's typical colour on the disc: the texel of median lightness across every texture, as #rrggbb, with
  // that lightness (0-100).
  // (The median by counting: the texel a stable sort by lightness would put in the middle, without sorting millions.)
  function references(heroId, textures) {
    const count = hero(heroId).regions.length, histogram = Array.from({ length: count }, () => new Uint32Array(256));
    for (const { mask, lightness: light } of textures) for (let i = 0; i < mask.length; i++)
      if (mask[i] < count) histogram[mask[i]][light[i]]++;
    return histogram.map((levels, region) => {
      const total = levels.reduce((sum, n) => sum + n, 0);
      if (!total) return null;
      let level = 0, before = 0;
      while (before + levels[level] <= total >> 1) before += levels[level++];
      let skip = (total >> 1) - before;
      for (const { rgba, mask, lightness: light } of textures) for (let i = 0; i < mask.length; i++)
        if (mask[i] === region && light[i] === level && !skip--)
          return { color: hex([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]), lightness: level / 2.55 };
      return null;
    });
  }

  // Texels on a border between two regions are a blend of both on the disc. For each, the neighbouring region it
  // blends with (`second`) and how much (`mix`, 0-255), from where its colour lies between the two regions' typical
  // colours.
  function blendEdges(texture, refs, labOf = labCache()) {
    const { rgba, mask, width, height } = texture;
    const second = new Uint8Array(mask.length).fill(255), mix = new Uint8Array(mask.length);
    const refLab = refs.map(ref => ref && lab(rgb(ref.color)));
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x, own = mask[i];
      if (own === 255 || !refLab[own]) continue;
      const c = labOf(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]), A = refLab[own];
      let best = null;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const other = mask[ny * width + nx];
        if (other === own || other === 255 || !refLab[other]) continue;
        const B = refLab[other], ab = [B[1] - A[1], B[2] - A[2]], length2 = ab[0] ** 2 + ab[1] ** 2;
        if (length2 < 100) continue;  // too alike in hue to tell apart
        const t = Math.max(0, Math.min(1, ((c[1] - A[1]) * ab[0] + (c[2] - A[2]) * ab[1]) / length2));
        const off = (c[1] - A[1] - ab[0] * t) ** 2 + (c[2] - A[2] - ab[1] * t) ** 2;
        if (!best || off < best.off) best = { other, t, off };
      }
      if (best && best.t > 0.04) { second[i] = best.other; mix[i] = Math.round(best.t * 255); }
    }
    return { second, mix };
  }

  // Everything the page needs to repaint a hero's textures: for each texture its region per texel, the region it
  // blends into and how much, and its lightness; and each region's typical colour. `discs` are the disc's textures
  // when `textures` are HD images of them (or the disc's, where there's none).
  function prepare(heroId, textures, discs = textures) {
    const labOf = labCache();
    const sorted = textures.map(({ rgba, width, height }, i) => {
      const { mask, face } = classify(heroId, rgba, width, height, labOf, discs[i]);
      return { rgba, width, height, mask, face, lightness: lightness(rgba, labOf) };
    });
    const refs = references(heroId, sorted);
    for (const texture of sorted) Object.assign(texture, blendEdges(texture, refs, labOf));
    return { refs, textures: sorted.map(({ mask, second, mix, lightness: light, face }) => ({ mask, second, mix, lightness: light, face })) };
  }

  // A region's colour for every original lightness: darker texels keep their share of the region's typical
  // lightness, and lighter ones as much more (fading towards white only for the lightest, the highlights). `chroma` is
  // how colourful the region's typical shade is on the disc: a white or grey one (Brendan's hat, May's skirt) has no
  // highlights, its lightest texels being as white as it is, so they take the colour too, as much lighter as they are.
  function ramp(color, reference, chroma = Infinity) {
    const [L, a, b] = lab(color), out = new Uint8Array(256 * 3), glossy = Math.min(1, (chroma / GREY_CHROMA) ** 2);
    for (let q = 0; q < 256; q++) {
      const level = q / 2.55;
      let shade;
      if (level <= reference) {
        const k = (level + 10) / (reference + 10);
        shade = [L * k, a * k, b * k];
      } else {
        // as much lighter as it was, as a share (as the darker side), and only towards white near the lightest: a
        // straight run to white made the lighter half of a dark colour steep enough to show the texture's 4x4 blocks
        const k = (level + 10) / (reference + 10), u = glossy * Math.min(1, (level - reference) / Math.max(1, 100 - reference)) ** 2;
        const lit = Math.min(100, L * k);
        shade = [lit + (100 - lit) * u, a * k * (1 - u), b * k * (1 - u)];
      }
      out.set(rgbFromLab(shade), q * 3);
    }
    return out;
  }

  // A region's typical shade this colourful (CIE a, b) or more has highlights; a greyer one less so, a grey none
  const GREY_CHROMA = 12;
  const chromaOf = value => { const [, a, b] = lab(rgb(value)); return Math.hypot(a, b); };

  // A region following another one's colour (lips the skin's), for every original lightness: each texel as much
  // lighter or darker than the one it follows as it was on the disc, in its own hue. (Its own ramp would take a
  // light lip line lighter than dark skin around it.)
  function followRamp(own, leadRef, leadColor) {
    const [, a, b] = lab(rgb(own)), to = lab(leadColor), k = (to[0] + 10) / (leadRef.lightness + 10);
    const chroma = Math.sqrt(Math.min(1.5, k)), out = new Uint8Array(256 * 3);
    for (let q = 0; q < 256; q++) out.set(rgbFromLab([Math.min(100, (q / 2.55 + 10) * k - 10), a * chroma, b * chroma]), q * 3);
    return out;
  }

  const hex = values => `#${values.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  const rgbOf = value => /^#[0-9a-f]{6}$/i.test(value || '') ? rgb(value) : null;

  // Repaints a texture (`rgba` the disc's or HD pack's, `sorted` prepare's for it) into `out` with the chosen colours
  // (region id -> #rrggbb). Regions without a choice keep their texels, except where they blend into a repainted
  // neighbour.
  // The colours a hero is painted in: those chosen, and for a region that `follows` another (lips and eyeshadow follow
  // the skin) and has none of its own, its disc colour made as much lighter or darker as the one it follows is now.
  function effectiveColors(heroId, refs, colors) {
    const { regions } = hero(heroId), out = { ...colors };
    regions.forEach((region, i) => {
      if (!region.follows || rgbOf(colors[region.id]) || !refs[i]) return;
      const lead = regions.findIndex(each => each.id === region.follows), chosen = rgbOf(colors[region.follows]);
      if (lead < 0 || !chosen || !refs[lead]) return;
      const [L, a, b] = lab(rgb(refs[i].color)), from = lab(rgb(refs[lead].color)), to = lab(chosen);
      const k = (to[0] + 10) / (from[0] + 10), chroma = Math.sqrt(Math.min(1.5, k));
      out[region.id] = hex(rgbFromLab([Math.min(100, L * k), a * chroma, b * chroma]));
    });
    return out;
  }

  function recolor(heroId, rgba, sorted, refs, chosenColors, out = new Uint8ClampedArray(rgba.length)) {
    const { regions } = hero(heroId), { mask, second, mix, lightness: light } = sorted, colors = effectiveColors(heroId, refs, chosenColors);
    out.set(rgba);
    const chosen = regions.map((region, i) => Boolean(refs[i] && rgbOf(colors[region.id])));
    if (!chosen.some(Boolean)) return out;
    const ramps = regions.map((region, i) => {
      if (!refs[i] || !chosen[i]) return null;
      const lead = region.follows && !rgbOf(chosenColors[region.id]) ? regions.findIndex(each => each.id === region.follows) : -1;
      return lead >= 0 ? followRamp(refs[i].color, refs[lead], rgbOf(colors[region.follows])) : ramp(rgbOf(colors[region.id]), refs[i].lightness, chromaOf(refs[i].color));
    });
    for (let i = 0; i < mask.length; i++) {
      const r1 = mask[i], r2 = second[i];
      if (!chosen[r1] && !chosen[r2]) continue;
      const o = i * 4, q = light[i] * 3, w = mix[i] / 255;
      for (let c = 0; c < 3; c++) {
        const one = ramps[r1] ? ramps[r1][q + c] : rgba[o + c];
        const two = r2 !== 255 && ramps[r2] ? ramps[r2][q + c] : rgba[o + c];
        out[o + c] = one + (two - one) * w;
      }
    }
    return out;
  }

  // A hero's chosen colours, kept only for real regions and as #rrggbb.
  function normalizeColors(heroId, colors) {
    const out = {}, found = hero(heroId);
    if (found && colors && typeof colors === 'object') for (const { id } of found.regions)
      if (rgbOf(colors[id])) out[id] = colors[id].toLowerCase();
    return out;
  }
  // Every hero's colours: { wes: { coat: '#…' }, … }, the hero shown last, the hero the player battles online as, and
  // the hero every story save plays as (null for each: their save's).
  function normalizeLooks(saved) {
    const colors = {};
    for (const { id } of HEROES) colors[id] = normalizeColors(id, saved?.colors?.[id]);
    // (an imported character plays the story, in Wes's place, but not online battles)
    const playable = id => Boolean(hero(id)) && hero(id).playable !== false;
    return { colors, shown: hero(saved?.shown) ? saved.shown : 'wes', online: playable(saved?.online) && !hero(saved.online).imported ? saved.online : null,
      story: playable(saved?.story) ? saved.story : null };
  }
  // A colour preset to share: heroes' chosen colours ({ wes: { coat: '#…' }, … }) as text, for a file or the clipboard.
  const PRESET_TYPE = 'orre-hero-colors', PRESET_LIMIT = 64 * 1024;
  function presetText(heroes, { pretty = false } = {}) {
    const out = {};
    for (const [id, chosen] of Object.entries(heroes || {})) if (hero(id)) out[id] = normalizeColors(id, chosen);
    return JSON.stringify({ type: PRESET_TYPE, version: 1, heroes: out }, null, pretty ? 2 : 0);
  }
  // A shared preset's heroes and their colours, each kept only for real heroes and regions: { heroes: { wes: {…} } }.
  // Throws, saying what's wrong, for text that isn't one.
  function readPreset(text) {
    let value = null;
    const source = String(text ?? '').trim();
    if (source.length <= PRESET_LIMIT) try { value = JSON.parse(source); } catch (_) {}
    if (!value || typeof value !== 'object' || value.type !== PRESET_TYPE || !value.heroes || typeof value.heroes !== 'object')
      throw new Error('That isn\'t a hero colour preset. Copy or save one from Customize first.');
    const heroes = {};
    for (const [id, chosen] of Object.entries(value.heroes)) if (hero(id)) heroes[id] = normalizeColors(id, chosen);
    if (!Object.keys(heroes).length) throw new Error('That preset has no colours for these heroes.');
    return { heroes };
  }

  // The hero the story plays as in `game` whatever its save says, or null for the save's own: the looks' choice, when
  // that game has the hero (Michael is only XD's)
  // (an imported character plays either game's story, in Wes's place: host/player.c and host/xd/player.c's COLO_HERO_MODEL)
  const importedStory = (id, game) => !hero(id)?.imported || game === 'colosseum' || game === 'xd';
  const storyHero = (looks, game = 'colosseum') => (looks?.story && heroIn(looks.story, game) && hero(looks.story).playable !== false && importedStory(looks.story, game) ? looks.story : null);

  return { HEROES, MOTIONS, MOTION_GROUP, ROLES, rolesOf, fieldHero, fieldClip, hero, heroesFor, heroIn, drawnModel, motionsOf, modelFor, setImported, importedStory, lab, classify, lightness, references, blendEdges, prepare, ramp, effectiveColors, recolor, normalizeColors, normalizeLooks, storyHero, hex,
    PRESET_TYPE, PRESET_LIMIT, presetText, readPreset };
});
