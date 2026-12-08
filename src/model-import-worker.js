'use strict';
// Converts a .glb for the Customize page off the main thread (model-import.js): a big model with big textures takes a
// few seconds. Asked { glb, images } (`images`: base colour images the main process decoded, by index: JPEGs, which
// need Electron), answers { pkx, info } or { error } (also for a model the game's moves can't be put on). PNGs are decoded here.
const { parentPort } = require('node:worker_threads');
const { convert, checkStands } = require('./model-import');
const { decodePng } = require('./pokemon-packs');

parentPort.on('message', ({ glb, images }) => {
  try {
    const decodeImage = (bytes, mimeType, index) => {
      if (images?.[index]) return images[index];
      const image = decodePng(Buffer.from(bytes), { maxSide: 8192 });
      return { width: image.width, height: image.height, rgba: image.rgba };
    };
    const { pkx, info } = convert(Buffer.from(glb), { decodeImage });
    checkStands(pkx, info);   // (refused, saying why, when the game's moves can't be put on it)
    parentPort.postMessage({ pkx, info });
  } catch (error) {
    parentPort.postMessage({ error: String(error?.message || error) });
  }
});
