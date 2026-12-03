// The Substitute doll's menu pictures (pokemon-packs.js dollLooks: a later generation's Pokémon without a model of its
// own is the doll): drawn here from the doll's own model on the player's disc, as the game's Pokémon's are renders of
// their models, by the Pokédex's turntable (model-viewer.js) on a canvas out of sight. Its body sprite (and XD's box
// icon) is the whole doll turned a little to the side, centred; its face a close-up of its head, the top of the same
// view. main.js keeps them.
import { createViewer } from './model-viewer.js';

// the view drawn (model-viewer.js snapshot), and each picture's size and how much of it is margin
const VIEW = { size: 256, yaw: 0.42, pitch: 0.14, zoom: 1 };
const SIZE = 128, BODY_MARGIN = 0.06, FACE_SPAN = 0.62, FACE_ABOVE = 0.02;

// The box round a picture's drawn pixels: { x, y, w, h } (null when it's empty)
function drawnBox(image, size) {
  let left = size, top = size, right = -1, bottom = -1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (image.data[(y * size + x) * 4 + 3] < 8) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

// A square of the drawing (sx, sy, side) as a SIZE PNG, mirrored for a face: the game's faces look to the picture's
// right (it mirrors them in the box on the left of the screen), where this view turns the doll to the left
function square(source, sx, sy, side, mirror = false) {
  const out = document.createElement('canvas');
  out.width = out.height = SIZE;
  const context = out.getContext('2d');
  context.imageSmoothingQuality = 'high';
  if (mirror) context.setTransform(-1, 0, 0, 1, SIZE, 0);
  context.drawImage(source, sx, sy, side, side, 0, 0, SIZE, SIZE);
  return out.toDataURL('image/png');
}

export async function renderDollIcons({ model, clip }) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-10000px;top:0;width:256px;height:256px;pointer-events:none;';
  const canvas = document.createElement('canvas');
  box.append(canvas);
  document.body.append(box);
  const viewer = createViewer(canvas);
  let shot;
  try {
    viewer.setModel(model, clip || null);
    viewer.setPaused(true);
    viewer.setFrame(0);
    shot = viewer.snapshot(VIEW);
  } finally {
    viewer.dispose();
    box.remove();
  }
  const image = new Image();
  image.src = shot;
  await image.decode();
  const drawing = document.createElement('canvas');
  drawing.width = drawing.height = VIEW.size;
  drawing.getContext('2d').drawImage(image, 0, 0);
  const drawn = drawnBox(drawing.getContext('2d').getImageData(0, 0, VIEW.size, VIEW.size), VIEW.size);
  if (!drawn) throw new Error('the doll drew nothing');
  // the whole doll, centred, with a margin round it
  const side = Math.max(drawn.w, drawn.h) / (1 - BODY_MARGIN * 2);
  const body = square(drawing, drawn.x + drawn.w / 2 - side / 2, drawn.y + drawn.h / 2 - side / 2, side);
  // its head: a square across the top of it
  const head = Math.max(drawn.w, drawn.h) * FACE_SPAN;
  const face = square(drawing, drawn.x + drawn.w / 2 - head / 2, drawn.y - head * FACE_ABOVE, head, true);
  return { body, face };
}
