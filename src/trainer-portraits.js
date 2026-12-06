// The Story editor's trainer portraits: each trainer's battle model, as the game holds it at the start of its battle
// idle, drawn small on one hidden canvas (model-viewer.js, a portrait viewer), one model at a time, and kept as a
// picture for every card that shows a trainer with that model. A portrait is asked for when a card first shows it;
// the canvas and its WebGL context are let go a moment after the last one is drawn.

import { createViewer } from './model-viewer.js';

const SIZE = 80;          // the hidden canvas's size in CSS pixels (drawn at the screen's pixel ratio, up to 2)
const RELEASE_MS = 3000;  // how long the canvas waits for more portraits before it's let go
const pictures = new Map();   // `${game}:${model}` -> a PNG data URL, or null for one that couldn't be drawn
const waiting = [];
let game = null, holder = null, viewer = null, running = false, releaseTimer = null;

const keyOf = (gameId, model) => `${gameId}:${model}`;

// A trainer's portrait: its picture when it's been drawn, else a place for it that fillPortraits() fills
export function portraitHtml(gameId, model, extra = '') {
  if (!model) return '';
  const url = pictures.get(keyOf(gameId, model));
  return `<span class="se-portrait${extra ? ` ${extra}` : ''}${url !== undefined ? ' ready' : ''}" data-portrait="${Number(model)}" aria-hidden="true">${url ? `<img src="${url}" alt="" draggable="false">` : ''}</span>`;
}

// Draws the portraits in `root` not drawn yet (of `gameId`, the game whose disc the page shows)
export function fillPortraits(root, gameId) {
  if (gameId !== game) { game = gameId; waiting.length = 0; }
  for (const element of root.querySelectorAll('[data-portrait]:not(.ready)')) {
    const key = keyOf(gameId, element.dataset.portrait);
    if (pictures.has(key)) show(element, pictures.get(key));
    else if (!waiting.includes(key)) waiting.push(key);
  }
  run();
}

function show(element, url) {
  element.classList.add('ready');
  if (url) element.innerHTML = `<img src="${url}" alt="" draggable="false">`;
}

async function run() {
  if (running || !waiting.length) return;
  running = true;
  clearTimeout(releaseTimer);
  try {
    while (waiting.length) {
      const key = waiting.shift(), model = Number(key.slice(key.indexOf(':') + 1));
      if (pictures.has(key)) continue;
      let url = null;
      try {
        const data = await window.colo.storyTrainerModel(model);
        if (data) url = draw(data);
      } catch (error) { console.warn(`Story editor: no portrait for trainer model ${model}: ${error?.message || error}`); }
      // (a portrait of the other game's disc, asked for before the page changed games, isn't kept)
      if (!key.startsWith(`${game}:`)) continue;
      pictures.set(key, url);
      for (const element of document.querySelectorAll(`[data-portrait="${model}"]:not(.ready)`)) show(element, url);
    }
  } finally {
    running = false;
    releaseTimer = setTimeout(release, RELEASE_MS);
  }
}

function draw({ model, clip }) {
  if (!viewer) {
    holder = document.createElement('div');
    holder.style.cssText = `position:fixed;left:${-4 * SIZE}px;top:0;width:${SIZE}px;height:${SIZE}px;visibility:hidden;pointer-events:none`;
    const canvas = document.createElement('canvas');
    holder.append(canvas);
    document.body.append(holder);
    viewer = createViewer(canvas, { portrait: true });
  }
  viewer.setModel(model, clip);
  return viewer.portraitPicture();
}

function release() {
  if (running) return;
  viewer?.dispose();
  holder?.remove();
  viewer = holder = null;
}
