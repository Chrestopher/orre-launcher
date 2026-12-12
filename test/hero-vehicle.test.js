'use strict';

// The rides between places with a hero on them (hero-vehicle.js). The vehicles and heroes are the disc's: the tests that
// make them run with a Colosseum disc (COLO_TEST_ROM) or an XD disc (COLO_TEST_XD_ROM), and are skipped without.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const hsd = require('../src/hsd-model');
const snag = require('../src/hero-snag');
const vehicles = require('../src/hero-vehicle');
const { colosseumPkx } = require('../src/xd-disc');

const asPkx = dat => { const pkx = Buffer.concat([Buffer.alloc(0x40), dat]); pkx.writeUInt32BE(dat.length, 0); return pkx; };

test('the game finds a vehicle by its archive and entry id', () => {
  assert.equal(vehicles.vehicleFile('world_map.fsys', 0x0c6b0400), 'world_map/0c6b0400.dat');
  assert.equal(vehicles.vehicleFile('people_archive.fsys', 0x206f0400), 'people_archive/206f0400.dat');
});

test('a joint\'s subtree is it and the joints numbered after it below it', () => {
  // 0 ─ 1 ─ 2      (0's children 1 and 4; 1's 2 and 3)
  //       └ 3
  //   └ 4
  const model = { joints: [-1, 0, 1, 1, 0].map(parent => ({ parent })) };
  assert.deepEqual(vehicles.subtree(model, 1), [1, 2, 3]);
  assert.deepEqual(vehicles.subtree(model, 4), [4]);
  assert.deepEqual(vehicles.subtree(model, 0), [0, 1, 2, 3, 4]);
});

test('every vehicle a game has is listed with its archives and a rider', () => {
  for (const [game, list] of Object.entries(vehicles.VEHICLES)) for (const spec of list) {
    assert.ok(spec.archives.length && spec.archives.every(name => name.endsWith('.fsys')), `${game} ${spec.name}`);
    assert.ok(spec.rider > 0 && spec.joints > 10, `${game} ${spec.name}`);
  }
});

// Each vehicle with each hero on it: every joint the vehicle had keeps its number and place, the rider's meshes are
// gone, the hero's joints come after the vehicle's, and on a frame of the vehicle's clip the hero's hips and wrists are
// where the rider's are
function checkGame(rom, game, heroFiles) {
  const { Disc } = require('../src/disc'), fsys = require('../src/fsys'), disc = new Disc(rom);
  try {
    const archives = new Map();
    const read = name => { if (!archives.has(name)) archives.set(name, disc.files.has(name) ? fsys.entries(disc.file(name)) : null); return archives.get(name); };
    const place = m => [m[12], m[13], m[14]], apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (const file of heroFiles) {
      const own = Buffer.from(fsys.entries(disc.file(file))[0].data()), heroPkx = game === 'xd' ? colosseumPkx(own) : own, hero = hsd.parseModel(heroPkx);
      const made = vehicles.buildVehicles(game, heroPkx, read);
      assert.deepEqual(made.failed, {}, file);
      assert.equal(made.files.length, vehicles.VEHICLES[game].reduce((n, spec) => n + spec.archives.filter(read).length, 0));
      for (const spec of vehicles.VEHICLES[game]) {
        const bytes = Buffer.from(read(spec.archives[0]).find(each => each.id === spec.id).data());
        const data = made.files.find(each => each.path === vehicles.vehicleFile(spec.archives[0], spec.id)).data;
        const vehicle = hsd.parseModel(asPkx(bytes)), merged = hsd.parseModel(asPkx(data)), count = vehicle.joints.length;
        assert.equal(merged.joints.length, count + hero.joints.length, `${file} ${spec.name}`);
        vehicle.joints.forEach((joint, j) => assert.deepEqual([merged.joints[j].parent, ...merged.joints[j].translation], [joint.parent, ...joint.translation]));
        const riders = new Set(vehicles.subtree(vehicle, spec.rider));
        const onRider = model => model.shapes.filter(shape => shape.drawIndex.some(d => model.draw[d].parts.some(part => riders.has(part.joint)))).length;
        assert.ok(onRider(vehicle) > 0);
        assert.equal(onRider(merged), 0, `${file} ${spec.name}: the rider's meshes are gone`);
        assert.equal(merged.joints[count].parent, vehicle.joints[spec.rider].parent, 'the hero sits on the rider\'s joint');

        const rider = vehicles.riderModel(vehicle, spec), rig = vehicles.rideRig(rider, hero);
        const index = vehicle.animations.findIndex(frames => frames > 2);
        const before = hsd.parseClip(asPkx(bytes), index), after = hsd.parseClip(asPkx(data), index), frame = Math.floor(before.frames / 2);
        const was = snag.posed(vehicle, snag.rigOfModel(vehicle), before.values, frame), is = snag.posed(merged, snag.rigOfModel(merged), after.values, frame);
        for (const arm of rig.arms) assert.ok(apart(place(is[count + arm.wrist]), place(was[rider.vehicleJoints[arm.goal]])) < rig.height * 0.02, `${file} ${spec.name}: a hand on the handlebars`);
        // (the hips' middle: where the legs meet the body)
        const middle = (world, legs, at) => [0, 1, 2].map(k => (place(world[at(legs[0].thigh)])[k] + place(world[at(legs[1].thigh)])[k]) / 2);
        const seat = apart(middle(is, rig.hLegs, j => count + j), middle(was, rig.mLegs, j => rider.vehicleJoints[j]));
        assert.ok(seat < rig.height * 0.02, `${file} ${spec.name}: on the seat`);
      }
    }
  } finally { disc.close(); }
}

const rom = process.env.COLO_TEST_ROM || '', xdRom = process.env.COLO_TEST_XD_ROM || '';
const GBA_HEROES = ['pkx_agb_m_a1.fsys', 'pkx_agb_f_a1.fsys', 'pkx_akami_m_a1.fsys', 'pkx_akami_f_a1.fsys'];

test('Colosseum: each Game Boy Advance hero rides Wes\'s motorcycle in his place', { skip: !fs.existsSync(rom) }, () => {
  checkGame(rom, 'colosseum', GBA_HEROES);
});

test('XD: each hero rides Michael\'s scooters in his place, Jovi still behind', { skip: !fs.existsSync(xdRom) }, () => {
  checkGame(xdRom, 'xd', ['pkx_ken_a1.fsys', ...GBA_HEROES]);
});
