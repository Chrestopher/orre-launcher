'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// The Pokédex's game-accurate material (src/hsd-material.js, an ES module on three.js)
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'hsd-material.js')).href);

function material(pe, extra = {}) {
  return { lit: false, diffuseSource: 0, alphaSource: 0, specular: false, xlu: false, zUpdate: true, zAlways: false,
    ambient: [1, 1, 1], diffuse: [1, 1, 1], specularColor: [1, 1, 1], alpha: 1, shininess: 50, pe, layers: [], ...extra };
}
const pe = (blendType, srcFactor, dstFactor) => ({ flags: 0x31, ref0: 0, ref1: 0, blendType, srcFactor, dstFactor, zCompare: 3,
  alphaCompare0: 4, alphaOp: 0, alphaCompare1: 7 });

test('Pokédex: a solid or cut-out material leaves what it draws opaque on the see-through canvas', async () => {
  const { createMaterial, createLighting } = await load();
  const shader = source => createMaterial(source, [], createLighting(), { shape: {} }).fragmentShader;
  const opaque = /gl_FragColor\.a = 1\.0;/;
  // A flame's core: blended ONE, ZERO and cut out by its alpha test. Its partial alpha let the page show through
  // its edges, pale lines round Moltres's and Infernape's flames.
  assert.match(shader(material(pe(1, 1, 0))), opaque);
  assert.match(shader(material(pe(0, 1, 0))), opaque);
  assert.match(shader(material(null)), opaque);
  // see-through materials keep their alpha
  assert.doesNotMatch(shader(material(pe(1, 4, 5))), opaque);
  assert.doesNotMatch(shader(material(pe(1, 4, 1))), opaque);
  assert.doesNotMatch(shader(material(null, { xlu: true })), opaque);
});
