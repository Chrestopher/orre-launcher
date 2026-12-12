// Customize: each hero's colours, on their model from the player's disc. A colour chosen repaints the
// model's textures at once (hero-colors.js recolor), from the regions the main process sorted them into
// (hero-look.js). Online battles show the player as one hero in its colours (src/hero-bake.js): the one chosen here,
// else their save's. The story shows every hero in their colours (src/hero-story.js) and can be played as one hero,
// whatever each save was made with (COLO_PLAYER). Nothing of it stays on the GPU while the page is hidden.
import { createViewer } from './model-viewer.js';

const $ = id => document.getElementById(id);
const colors = window.ColoHeroColors;
const message = error => String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
// The colours are saved this long after the last change, so dragging across a colour picker saves once
const SAVE_DELAY = 300;

let looks = null, visible = false, viewer = null, shown = null, request = 0, saveTimer = null, paintQueued = false, motion = 'idle';
// The motion held at a frame, and the slider being dragged (which the playing motion doesn't move then)
let paused = false, scrubbing = false;

function setStatus(text, { busy = false, retry = false } = {}) {
  $('customize-status-text').textContent = text;
  $('customize-status').classList.toggle('loading', busy);
  $('customize-retry').hidden = !retry;
  $('customize-status').hidden = !text;
}

// A fresh canvas for each view: one whose context was let go can't make another.
function startViewer() {
  if (viewer) return true;
  const canvas = $('customize-stage').cloneNode(false);
  canvas.classList.remove('ready');
  $('customize-stage').replaceWith(canvas);
  try { viewer = createViewer(canvas, { onFrame: showFrameNumber }); viewer.setPaused(paused); }
  catch (_) {
    setStatus('The 3D view couldn\'t start. Try again, or restart the launcher to reset its graphics.', { retry: true });
    return false;
  }
  return true;
}

function stopViewer() {
  viewer?.dispose();
  viewer = null;
}

const heroColors = () => looks.colors[shown.id];

// Every texture of the shown hero repainted with its colours: once a frame however fast they change. (An imported
// character has no colour regions: it's drawn as converted.)
function paint() {
  if (paintQueued || !colors.hero(shown?.id)?.regions.length) return;
  paintQueued = true;
  requestAnimationFrame(() => {
    paintQueued = false;
    if (!shown || !viewer) return;
    shown.originals.forEach((rgba, i) => {
      colors.recolor(shown.id, rgba, shown.textures[i], shown.refs, heroColors(), shown.painted[i]);
      viewer.setTexels(i, shown.painted[i]);
    });
  });
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try { await window.colo.saveHeroLooks(looks); }
    catch (error) { setStatus(message(error)); }
  }, SAVE_DELAY);
}

function setColors(next) {
  looks.colors[shown.id] = colors.normalizeColors(shown.id, next);
  paint();
  renderRegions();
  save();
}

// Who the player battles online as: the hero chosen for it, else their save's (the main process reads it, saveHero).
const onlineHero = () => looks.online || (colors.hero(looks.saveHero) ? looks.saveHero : 'wes');

function renderOnline() {
  // (an imported character plays the story, not online battles)
  const appearanceOnly = colors.hero(looks.shown)?.playable === false || Boolean(colors.hero(looks.shown)?.imported);
  $('customize-online').parentElement.hidden = appearanceOnly;
  if (appearanceOnly) return;
  const hero = colors.hero(looks.shown), current = colors.hero(onlineHero()), button = $('customize-online');
  const mine = current.id === hero.id;
  button.disabled = mine;
  button.textContent = mine ? `You battle online as ${hero.label}` : `Battle online as ${hero.label}`;
  $('customize-online-note').textContent = mine
    ? `Other players see you as ${hero.label}${looks.online ? '' : ', your save\'s hero,'} in these colours.`
    : `Online, you battle as ${current.label}${looks.online ? '' : ', your save\'s hero'}. Other players see you in your colours.`;
}

// The story: every save played as the hero chosen for it (the main process reads it, chosenStoryHero), else as the hero
// each save was made with
function renderStory() {
  const appearanceOnly = colors.hero(looks.shown)?.playable === false;
  $('customize-story').parentElement.hidden = appearanceOnly;
  if (appearanceOnly) {
    $('customize-story-note').textContent = colors.hero(looks.shown).vehicle
      ? "The motorcycle's colours apply the next time you launch the game. Classic restores its original colours."
      : "Rui's colours apply the next time you launch the game. Classic restores her original colours.";
    return;
  }
  const hero = colors.hero(looks.shown), story = colors.storyHero(looks, looks.game), button = $('customize-story');
  const mine = story === hero.id, saveHero = colors.hero(looks.saveHero) ? colors.hero(looks.saveHero).label : null;
  // an imported character plays Colosseum's story for now
  const elsewhere = !colors.importedStory(hero.id, looks.game);
  // (not offered at all where it can't be: a button that can't be pressed looks like the one already chosen)
  button.hidden = elsewhere;
  button.disabled = mine;
  button.textContent = mine ? `You play the story as ${hero.label}` : `Play the story as ${hero.label}`;
  $('customize-story-clear').hidden = !story;
  $('customize-story-note').textContent = elsewhere ? `${hero.label} plays Pokémon Colosseum's story for now. Choose Colosseum on the Play page.`
    : story && colors.hero(story).imported ? `Every save, new or old, plays as ${colors.hero(story).label} in ${colors.hero(colors.fieldHero(looks.game)).label}'s place, whoever it was made with. A New Game doesn't ask.`
    : story ? `Every save, new or old, plays as ${colors.hero(story).label}, whoever it was made with. A New Game doesn't ask.`
    : `Each save plays as the hero it was made with${saveHero ? ` (yours: ${saveHero})` : ''}.`;
}

function renderHeroes() {
  $('customize-heroes').replaceChildren(...looks.heroes.map(colors.hero).map(hero => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'customize-hero';
    button.setAttribute('role', 'tab');
    button.dataset.hero = hero.id;
    const label = Object.assign(document.createElement('span'), { textContent: hero.label });
    const from = Object.assign(document.createElement('small'), { textContent: hero.from });
    button.append(label, from);
    button.addEventListener('click', () => showHero(hero.id));
    return button;
  }));
}

function markHero(id) {
  for (const button of $('customize-heroes').children) {
    const current = button.dataset.hero === id;
    button.classList.toggle('selected', current);
    button.setAttribute('aria-selected', String(current));
    if (current) button.scrollIntoView?.({ block: 'nearest' });
  }
}

function renderPresets() {
  const hero = colors.hero(shown.id);
  $('customize-presets').replaceChildren(...[{ id: 'classic', label: 'Classic', colors: {} }, ...hero.presets].map(preset => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pokedex-filter';
    button.textContent = preset.label;
    button.addEventListener('click', () => setColors({ ...preset.colors }));
    return button;
  }));
}

// A row for each region the hero's textures have: its colour, and a button back to the disc's.
// (Lips and eyeshadow follow the skin until they're given a colour: their swatches show the colour they follow.)
function renderRegions() {
  const hero = colors.hero(shown.id), chosen = heroColors(), shownColors = colors.effectiveColors(shown.id, shown.refs, chosen);
  const followers = () => {
    const now = colors.effectiveColors(shown.id, shown.refs, heroColors());
    for (const region of hero.regions) if (region.follows && now[region.id]) {
      const swatch = $(`customize-color-${region.id}`);
      if (swatch) swatch.value = now[region.id];
    }
  };
  $('customize-regions').replaceChildren(...hero.regions.flatMap((region, i) => {
    const ref = shown.refs[i];
    if (!ref) return [];
    const row = document.createElement('div');
    row.className = 'customize-region';
    const input = Object.assign(document.createElement('input'), { type: 'color', value: shownColors[region.id] || ref.color, id: `customize-color-${region.id}` });
    input.setAttribute('aria-label', `${region.label} colour`);
    input.addEventListener('input', () => {
      looks.colors[shown.id] = { ...heroColors(), [region.id]: input.value };
      reset.hidden = false;
      followers();
      paint();
      save();
    });
    const label = Object.assign(document.createElement('label'), { textContent: region.label, htmlFor: input.id });
    const reset = Object.assign(document.createElement('button'), { type: 'button', className: 'subtle customize-region-reset', textContent: 'Reset', title: `${region.label} as on the disc` });
    reset.hidden = !chosen[region.id];
    reset.addEventListener('click', () => {
      const { [region.id]: _, ...rest } = heroColors();
      setColors(rest);
    });
    row.append(input, label, reset);
    return [row];
  }));
}

// The motions the hero can play, in groups: an imported character's own animations, then the field's (standing,
// walking, running) and the battle's. One moved over from Wes's says so once it's chosen.
function renderMotions(id) {
  const list = colors.motionsOf(id, looks.game), found = colors.hero(id), imported = found?.imported;
  // (standing, walking or running as one of an imported character's own animations, when one is picked for the story)
  const option = each => {
    const index = imported && each.wes ? found.roles?.[each.id] : null, own = Number.isInteger(index) ? found.clips[index] : null;
    return Object.assign(document.createElement('option'), { value: each.id, textContent: own ? `${each.label}: ${own.name || `Animation ${index + 1}`}` : each.label });
  };
  const groups = [...new Set(list.map(each => each.group).filter(Boolean))];
  if (groups.length > 1) {
    const mover = key => (key === 'field' ? colors.hero(colors.fieldHero(looks.game)).label : 'Wes');
    const label = key => (imported && key !== 'own' ? `${mover(key)}'s ${colors.MOTION_GROUP[key].toLowerCase()} moves` : colors.MOTION_GROUP[key]);
    $('customize-motion').replaceChildren(...groups.map(key => {
      const element = Object.assign(document.createElement('optgroup'), { label: label(key) });
      element.append(...list.filter(each => each.group === key).map(option));
      return element;
    }));
  } else $('customize-motion').replaceChildren(...list.map(option));
  $('customize-motion').value = motion;
}

// An imported character's details: what it has, and anything the import couldn't keep.
function renderImported(id) {
  const entry = (looks.imported || []).find(each => each.id === id);
  if (!entry) return;
  const count = (n, word) => `${Number(n || 0).toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
  const textures = (entry.materials || []).map(each => `${each.width}×${each.height}`).join(', ');
  $('customize-imported-stats').textContent = `${count(entry.triangles, 'triangle')}, ${count(entry.joints, 'joint')}, ${count((entry.clips || []).length, 'animation')}`
    + `${textures ? `, textures ${textures}` : ''}. ${(entry.bytes / 1048576).toFixed(1)} MB in the game's format.`;
  $('customize-imported-motions').hidden = !entry.joints;
  renderRoles(id);
  $('customize-imported-warnings').replaceChildren(...(entry.warnings || []).map(text => Object.assign(document.createElement('li'), { textContent: text })));
}

// Which of an imported character's own animations it stands, walks and runs with in the story: a choice for each, the
// game's hero's moves (Wes's, or Michael's in XD) or one of its animations that moves.
function renderRoles(id) {
  const hero = colors.hero(id), clips = (hero?.clips || []).map((clip, index) => ({ ...clip, index })).filter(clip => clip.frames > 1);
  $('customize-imported-roles').hidden = !hero?.joints || !clips.length;
  if ($('customize-imported-roles').hidden) return;
  const mover = colors.hero(colors.fieldHero(looks.game)).label;
  $('customize-roles').replaceChildren(...colors.ROLES.flatMap(role => {
    const select = Object.assign(document.createElement('select'), { id: `customize-role-${role.id}` });
    select.append(Object.assign(document.createElement('option'), { value: '', textContent: `${mover}'s` }),
      ...clips.map(clip => Object.assign(document.createElement('option'), { value: String(clip.index), textContent: clip.name || `Animation ${clip.index + 1}` })));
    const index = hero.roles?.[role.id];
    select.value = Number.isInteger(index) ? String(index) : '';
    select.addEventListener('change', () => setRoles(id));
    return [Object.assign(document.createElement('label'), { textContent: role.label, htmlFor: select.id }), select];
  }));
}

async function setRoles(id) {
  const roles = Object.fromEntries(colors.ROLES.map(role => {
    const value = $(`customize-role-${role.id}`)?.value;
    return [role.id, value ? Number(value) : null];
  }));
  try {
    await window.colo.heroImportRoles(id, roles);
    await refreshHeroes();
    if (looks.shown !== id) return;
    renderRoles(id);
    renderMotions(id);
    if (colors.ROLES.some(role => role.id === motion)) show(id, motion);
  } catch (error) { setStatus(message(error), { retry: true }); }
}

// The hero playing `motionId`, on the model it's played on: Wes stands as his field model and battles as his battle
// model, so a motion can bring another model (and its textures, repainted) as well as its clip.
async function show(id, motionId) {
  const mine = ++request, hero = colors.hero(id), kind = colors.modelFor(id, motionId, looks.game);
  const sameModel = shown?.id === id && shown.kind === kind && viewer;
  if (!sameModel) {
    $('customize-stage').classList.remove('ready');
    setStatus(`Reading ${hero.label} from your disc…`, { busy: true });
  }
  try {
    const wesMoves = hero.playable !== false && !hero.imported && id !== 'wes' && $('customize-wes-moves').checked;
    const [data, played] = await Promise.all([sameModel ? null : window.colo.heroModel(id, kind), window.colo.heroClip(id, motionId, wesMoves)]);
    if (mine !== request || !visible || !startViewer()) return;
    if (data) {
      // The texels as read stay put; the model's own arrays are the ones drawn, repainted from them
      shown = { id, kind, refs: data.refs, textures: data.textures, originals: data.model.textures.map(texture => texture.rgba.slice()),
        painted: data.model.textures.map(texture => new Uint8ClampedArray(texture.rgba.length)) };
      viewer.setModel(data.model, played.clip);
      if (!hero.imported) {
        renderPresets();
        renderRegions();
        paint();
      }
      $('customize-hd').hidden = !data.hd;
    }
    viewer.setClip(played.clip);
    $('customize-frame').max = String(Math.max(0, (played.clip?.frames || 1) - 1));
    showFrameNumber(0, played.clip?.frames || 0);
    // (moved over from Wes's, or in XD the field's from Michael's)
    const mover = played.from && colors.hero(played.from)?.label;
    // (an imported character's own animation, picked for the story: as the story plays it)
    const own = Number.isInteger(played.own) ? hero.clips?.[played.own] : null, pacer = colors.hero(colors.fieldHero(looks.game))?.label;
    // (walking and running timed as the game's hero's, whose length sets how fast the game moves the character)
    const pace = !own || !played.pace || Math.abs(played.pace - 1) < 0.005 ? ''
      : `, played at ${Math.round(played.pace * 100)}% to last as long as ${pacer}'s, so it moves at the usual speed`;
    $('customize-motion-note').hidden = !mover && !own;
    $('customize-motion-note').textContent = own ? `Its own animation "${own.name || `Animation ${played.own + 1}`}", as the story plays it${pace}.`
      : !mover ? '' : wesMoves || hero.imported ? `${mover}'s moves, on ${hero.label}.`
      : `${hero.label}'s model has no motion of its own for this: these are ${mover}'s moves, on ${hero.label}.`;
    const still = colors.motionsOf(id, looks.game).find(each => each.id === motionId)?.still;
    setStatus(played.clip || hero.vehicle || still ? '' : `${hero.label} has no such motion.`);
    if (!sameModel) requestAnimationFrame(() => requestAnimationFrame(() => $('customize-stage').classList.add('ready')));
  } catch (error) {
    if (mine !== request) return;
    // An imported character that can't be shown says how to get rid of it (trying again can't help one that doesn't
    // stand on two feet: the model itself has to change)
    const text = message(error), fixed = hero.imported && /two feet/.test(text);
    setStatus(hero.imported ? `${text} Remove this one with Remove… below.` : text, { retry: !fixed });
  }
}

function showHero(id) {
  const hero = colors.hero(id);
  shareNote('');
  looks.shown = id;
  save();
  markHero(id);
  $('customize-name').textContent = hero.label;
  $('customize-from').textContent = hero.from;
  renderOnline();
  renderStory();
  $('customize-colour-sections').hidden = Boolean(hero.imported);
  $('customize-imported').hidden = !hero.imported;
  if (hero.imported) renderImported(id);
  motion = hero.imported ? colors.motionsOf(id, looks.game)[0].id : 'idle';
  renderMotions(id);
  $('customize-motion').disabled = Boolean(hero.vehicle);
  $('customize-play').parentElement.hidden = Boolean(hero.vehicle);
  $('customize-wes-moves-field').hidden = id === 'wes' || hero.playable === false || Boolean(hero.imported);
  show(id, motion);
}

// Where the motion is: the slider follows it, unless it's being dragged.
function showFrameNumber(frame, frames) {
  if (!scrubbing) $('customize-frame').value = String(frame);
  $('customize-frame-text').textContent = frames ? `${frame + 1} / ${frames}` : '';
}

function setPaused(on) {
  paused = on;
  $('customize-play').textContent = paused ? 'Play' : 'Pause';
  viewer?.setPaused(paused);
}

$('customize-play').addEventListener('click', () => setPaused(!paused));
$('customize-frame').addEventListener('input', event => {
  scrubbing = true;
  if (!paused) setPaused(true);
  viewer?.setFrame(Number(event.target.value));
});
$('customize-frame').addEventListener('change', () => { scrubbing = false; });
$('customize-wes-moves').addEventListener('change', () => { if (looks) show(looks.shown, motion); });

$('customize-motion').addEventListener('change', event => {
  motion = event.target.value;
  if (looks) show(looks.shown, motion);
});
$('customize-reset').addEventListener('click', () => { if (shown) setColors({}); });

// Sharing colours: the shown hero's as a preset (hero-colors.js presetText), copied as text or saved as a file, and a
// preset pasted or opened, which may hold any heroes' colours. Each hero in it gets its colours; the shown one is
// repainted, else the first of them this game has is shown. A hero this game hasn't (Michael in Colosseum) keeps them.
function shareNote(text) {
  $('customize-share-note').textContent = text;
  $('customize-share-note').hidden = !text;
}
function usePreset(text) {
  const { heroes } = colors.readPreset(text), ids = Object.keys(heroes);
  for (const id of ids) looks.colors[id] = heroes[id];
  save();
  const here = ids.filter(id => looks.heroes.includes(id)), away = ids.filter(id => !here.includes(id));
  if (shown && ids.includes(shown.id)) { paint(); renderRegions(); }
  else if (here.length) showHero(here[0]);
  const names = list => list.map(id => colors.hero(id).label).join(', ').replace(/, ([^,]*)$/, ' and $1');
  return [here.length ? `${names(here)} now ${here.length > 1 ? 'have' : 'has'} the shared colours.` : '',
    away.length ? `${names(away)} isn't in this game: the colours are kept for the other one.` : ''].filter(Boolean).join(' ');
}
const sharedPreset = () => colors.presetText({ [shown.id]: heroColors() });
async function share(action) {
  if (!looks || ((action === 'copy' || action === 'export') && !shown)) return;
  try {
    if (action === 'copy') {
      await window.colo.heroPresetCopy(sharedPreset());
      shareNote(`Copied ${colors.hero(shown.id).label}'s colours. Paste them anywhere to share, and Paste here takes them back in.`);
    } else if (action === 'export') {
      const file = await window.colo.heroPresetSave(colors.presetText({ [shown.id]: heroColors() }, { pretty: true }), colors.hero(shown.id).label);
      if (file) shareNote(`Saved ${colors.hero(shown.id).label}'s colours as ${file}.`);
    } else {
      const text = action === 'paste' ? await window.colo.heroPresetPaste() : await window.colo.heroPresetOpen();
      if (text !== null && text !== undefined) shareNote(usePreset(text));
    }
  } catch (error) { shareNote(message(error)); }
}
for (const action of ['copy', 'paste', 'export', 'import']) $(`customize-${action}`).addEventListener('click', () => share(action));
// Save model…: the model shown (the battle model, or the field model a motion stands in), as the disc has it: the colours
// chosen and the HD pack's images are the page's, not the file's.
$('customize-save-model').addEventListener('click', async () => {
  if (!shown) return;
  const button = $('customize-save-model'), note = $('customize-model-note'), label = colors.hero(shown.id).label;
  button.disabled = true;
  try {
    const file = await window.colo.heroSaveModel(shown.id, shown.kind);
    if (file) { note.textContent = `Saved ${label}'s model as ${file}, with all its motions, in the disc's own colours.`; note.hidden = false; }
  } catch (error) { note.textContent = message(error); note.hidden = false; }
  finally { button.disabled = false; }
});
// Import model…: a .glb of the player's own made into a character (the main process converts and keeps it), then shown
function importNote(text) {
  $('customize-import-note').textContent = text;
  $('customize-import-note').hidden = !text;
}
async function refreshHeroes() {
  const fresh = await window.colo.heroLooks();
  colors.setImported(fresh.imported);
  looks = { ...looks, heroes: fresh.heroes, imported: fresh.imported };
  renderHeroes();
}
$('customize-import-model').addEventListener('click', async () => {
  if (!looks) return;
  const button = $('customize-import-model');
  button.disabled = true;
  importNote('Converting…');
  try {
    const entry = await window.colo.heroImportModel();
    if (!entry) { importNote(''); return; }
    await refreshHeroes();
    importNote(`Imported ${entry.label}.`);
    showHero(entry.id);
  } catch (error) { importNote(message(error)); }
  finally { button.disabled = false; }
});
$('customize-remove-model').addEventListener('click', async () => {
  // The character picked, not the model last drawn: one whose model couldn't be shown (it doesn't stand on two feet) has
  // none drawn, and must still be removable.
  const hero = looks && colors.hero(looks.shown);
  if (!hero?.imported || !window.confirm(`Remove ${hero.label}? Its converted model is deleted; your .glb file stays where it is.`)) return;
  try {
    stopViewer();
    shown = null;
    await window.colo.heroRemoveModel(hero.id);
    await refreshHeroes();
    importNote(`Removed ${hero.label}.`);
    showHero(looks.heroes.includes(looks.shown) && looks.shown !== hero.id ? looks.shown : 'wes');
  } catch (error) { importNote(message(error)); }
});
$('customize-online').addEventListener('click', () => {
  if (!looks || colors.hero(looks.shown)?.playable === false) return;
  looks.online = looks.shown;
  save();
  renderOnline();
});
$('customize-story').addEventListener('click', () => {
  if (!looks || colors.hero(looks.shown)?.playable === false) return;
  looks.story = looks.shown;
  save();
  renderStory();
});
$('customize-story-clear').addEventListener('click', () => {
  if (!looks) return;
  looks.story = null;
  save();
  renderStory();
});
$('customize-retry').addEventListener('click', () => {
  stopViewer();
  shown = null;
  setStatus('');
  if (looks) show(looks.shown, motion);
});

window.coloCustomize = {
  async show() {
    visible = true;
    // the game chosen on the Play page decides whose disc, and so which heroes: its own each time the page shows
    try {
      const fresh = await window.colo.heroLooks();
      colors.setImported(fresh.imported);
      looks = looks ? { ...looks, game: fresh.game, heroes: fresh.heroes, saveHero: fresh.saveHero, imported: fresh.imported } : fresh;
    }
    catch (error) { setStatus(message(error), { retry: true }); return; }
    if (!visible) return;
    renderHeroes();
    showHero(looks.heroes.includes(looks.shown) ? looks.shown : looks.heroes[0]);
  },
  hide() {
    visible = false;
    request++;
    shown = null;
    stopViewer();
    window.colo.heroClose().catch(() => {});
  },
};
