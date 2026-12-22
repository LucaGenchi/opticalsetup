// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Light sent back through an AOM or AOD (issue #344).
//
// Bragg diffraction conserves momentum: k1 = k0 + K. Reversed, the same sound
// wave couples the same two lines: -k1 + K = -k0 (the +1 order again) and
// -k0 - K = -k1. So a returning first order goes back along the incident
// line, and a returning zeroth order along the first-order line. See Donley
// et al., Rev. Sci. Instrum. 76, 063112 (2005), Fig. 2 and section IV.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from '../sketch/js/elements.js';
import { traceAll, detectorReading } from '../sketch/js/raytrace.js';
import { rememberIncidence, repeatPassDeflectionDeg } from '../sketch/js/acousto-optic.js';

const D2R = Math.PI / 180;
const place = (type, x, y, rot, params) => {
  const el = createElement(type, x, y);
  el.rot = rot;
  Object.assign(el.params, params);
  return el;
};
const laser = (params = {}) => place('cwlaser', 0, 0, 0, { beamMode: 'line', wavelength: 532, ...params });
const cell = (type, deg, rot = 0, params = {}) => place(type, 200, 0, rot, {
  aperture: 40, eff: 0.5, zero: true,
  ...(type === 'aom' ? { deflect: deg } : { centerDeflect: Math.abs(deg), order: deg < 0 ? '-1' : '1', designWavelength: 532 }),
  ...params,
});
// A flat mirror 200 mm behind the cell, square to a line leaving it at `deg`.
const mirrorAt = (deg, extra = 0) => place('mirror', 200 + 200 * Math.cos(deg * D2R), 200 * Math.sin(deg * D2R), deg + extra, { length: 6, refl: 100 });

// Directions, in degrees from straight back (-x), in which light leaves the
// cell towards the source, sorted.
function returnAngles(elements) {
  const angles = [];
  for (const path of traceAll(elements)) {
    if (path.type !== 'path') continue;
    path.pts.slice(1).forEach((b, i) => {
      const a = path.pts[i];
      if (Math.abs(a.x - 200) < 1 && Math.abs(a.y) < 19 && b.x < a.x) {
        angles.push(Math.atan2(-(b.y - a.y), -(b.x - a.x)) / D2R);
      }
    });
  }
  return [...new Set(angles.map(v => Number(v.toFixed(6)) + 0))].sort((a, b) => a - b);
}
const near = (actual, expected, what) => {
  const want = [...expected].sort((a, b) => a - b);
  assert.equal(actual.length, want.length, `${what}: ${actual} instead of ${want}`);
  actual.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-5, `${what}: ${actual} instead of ${want}`));
};

for (const type of ['aom', 'aod']) {
  test(`${type}: a first order sent back leaves along the incident line and its own`, () => {
    for (const deg of [4, -4, 1, 20]) {
      near(returnAngles([laser(), cell(type, deg), mirrorAt(deg)]), [0, deg], `${deg} deg`);
    }
  });

  test(`${type}: a zeroth order sent back leaves along its own line and the first order's`, () => {
    for (const deg of [4, -4]) {
      near(returnAngles([laser(), cell(type, deg), mirrorAt(0)]), [0, deg], `${deg} deg`);
    }
  });

  test(`${type}: how the cell is turned to the beam does not matter`, () => {
    // Square to the beam, at the Bragg angle either way, and back to front.
    for (const rot of [-2, 2, 15, 178, 180]) {
      near(returnAngles([laser(), cell(type, 4, rot), mirrorAt(4)]), [0, 4], `turned ${rot} deg`);
      near(returnAngles([laser(), cell(type, 4, rot), mirrorAt(0)]), [0, 4], `turned ${rot} deg, zeroth order`);
    }
  });

  test(`${type}: a return a little off the line keeps its error, not a second deflection`, () => {
    // Mirror 0.5 deg out: the light comes back 1 deg off the first-order line.
    near(returnAngles([laser(), cell(type, 4), mirrorAt(4, 0.5)]), [1, 5], 'mirror 0.5 deg out');
  });

  test(`${type}: light arriving only from behind deflects as it does from in front`, () => {
    const back = place('cwlaser', 400, 0, 180, { beamMode: 'line', wavelength: 532 });
    near(returnAngles([back, cell(type, 4)]), [0, 4], 'from behind');
  });
}

test('double-passed light leaves on one line whatever the deflection', () => {
  // Cat's eye: cell, lens and mirror one focal length apart each.
  const lens = place('lens', 300, 0, 0, { f: 100, dia: 60 });
  const mirror = place('mirror', 400, 0, 0, { length: 60, refl: 100 });
  for (const deg of [2, 3, 5, 8]) {
    near(returnAngles([laser(), cell('aod', deg, 0, { zero: false, eff: 1 }), lens, mirror]), [0], `${deg} deg`);
  }
});

test('a wavelength an AOD fans out comes back onto the incident line', () => {
  const lens = place('lens', 300, 0, 0, { f: 100, dia: 60 });
  const mirror = place('mirror', 400, 0, 0, { length: 60, refl: 100 });
  const source = place('pulsedlaser', 0, 0, 0, { beamMode: 'line', wavelength: 532, transformLimited: false, bandwidth: 40 });
  near(returnAngles([source, cell('aod', 4, 0, { zero: false }), lens, mirror]), [0], 'broadband');
});

test('the double-diffracted beam leaves a PBS by its side port with the power of two diffractions', () => {
  const elements = [
    laser({ pol: 0 }), place('pbs', 100, 0, 0, {}), place('qwp', 140, 0, 0, { a: 45 }),
    cell('aom', 6, 0, { eff: 0.8, zero: false }), mirrorAt(6),
  ];
  const above = place('detector', 100, -80, -90, {}), below = place('detector', 100, 80, 90, {});
  traceAll([...elements, above, below]);
  const signals = [above, below].map(d => detectorReading(d.id)?.signal || 0);
  assert.ok(Math.abs(Math.max(...signals) - 0.64) < 1e-9, `side ports read ${signals}, expected 0.8 x 0.8`);
  assert.ok(Math.min(...signals) < 1e-9);
});

test('the return pass is decided by the nearer line, for each way the light went in', () => {
  const at = (deg, sign = 1) => ({ x: sign * Math.cos(deg * D2R), y: sign * Math.sin(deg * D2R) });
  // Nothing remembered, or the same way in again: the angle set.
  assert.equal(repeatPassDeflectionDeg(undefined, at(4), 4), 4);
  assert.equal(repeatPassDeflectionDeg([at(0)], at(0), 4), 4);
  // Halfway between the two lines, either side.
  assert.equal(repeatPassDeflectionDeg([at(0)], at(1.9, -1), 4), 4);
  assert.equal(repeatPassDeflectionDeg([at(0)], at(2.1, -1), 4), -4);
  assert.equal(repeatPassDeflectionDeg([at(0)], at(-2.1, -1), -4), 4);
  // Two ways in (a four-pass arrangement): each return answers to its own.
  const ways = rememberIncidence(rememberIncidence(null, at(0), 4), at(10), 4);
  assert.equal(ways.length, 2);
  assert.equal(repeatPassDeflectionDeg(ways, at(14, -1), 4), -4);
  assert.equal(repeatPassDeflectionDeg(ways, at(10, -1), 4), 4);
  assert.equal(repeatPassDeflectionDeg(ways, at(4, -1), 4), -4);
  // A return is not a new way in.
  assert.equal(rememberIncidence(ways, at(4, -1), 4), ways);
  // No drive, no turn.
  assert.equal(Math.abs(repeatPassDeflectionDeg([at(0)], at(1, -1), 0)), 0);
});

test('light going forward again on the first-order line is turned back onto the incident one', () => {
  const at = (deg, sign = 1) => ({ x: sign * Math.cos(deg * D2R), y: sign * Math.sin(deg * D2R) });
  for (const deg of [4, -4]) {
    assert.equal(repeatPassDeflectionDeg([at(0)], at(deg), deg), -deg);
    // Either line is one the light is already on, so neither is a new way in.
    const held = [at(0)];
    assert.equal(rememberIncidence(held, at(0), deg), held);
    assert.equal(rememberIncidence(held, at(deg), deg), held);
    // Farther from both lines than half their separation, it is a new way in,
    // turned by the angle set, as on a first pass.
    assert.equal(repeatPassDeflectionDeg(held, at(2.5 * deg), deg), deg);
    assert.equal(rememberIncidence(held, at(2.5 * deg), deg).length, 2);
    assert.equal(repeatPassDeflectionDeg(held, at(-deg), deg), deg);
  }
});

for (const type of ['aom', 'aod']) {
  test(`${type}: light that goes back and forth stays on the two lines the cell couples`, () => {
    for (const deg of [4, -4]) {
      // The mirror behind the cell returns the zeroth order. The one in front
      // stands on the first-order line extended backwards, clear of the input,
      // and sends what the return pass diffracted through a third time.
      const front = place('mirror', 200 - 150 * Math.cos(deg * D2R), -150 * Math.sin(deg * D2R), deg, { length: 4, refl: 100 });
      const elements = [laser(), cell(type, deg), mirrorAt(0), front];
      const forward = new Map();
      for (const path of traceAll(elements)) {
        if (path.type !== 'path') continue;
        path.pts.slice(1).forEach((b, i) => {
          const a = path.pts[i];
          if (Math.abs(a.x - 200) < 1 && Math.abs(a.y) < 19 && b.x > a.x) {
            const angle = Number((Math.atan2(b.y - a.y, b.x - a.x) / D2R).toFixed(6)) + 0;
            forward.set(angle, (forward.get(angle) || 0) + 1);
          }
        });
      }
      near([...forward.keys()].sort((a, b) => a - b), [0, deg], `${deg} deg`);
      assert.ok([...forward.values()].reduce((a, b) => a + b) >= 4, 'the third pass was reached');
    }
  });
}

test('a return exactly halfway between the two lines does not depend on how the bench is turned', () => {
  const angles = new Set();
  for (const turn of [0, 1, 2, 7, 33, 90, 181, -14]) {
    const c = Math.cos(turn * D2R), s = Math.sin(turn * D2R);
    // The first order meets the mirror 1 deg off its normal, so it returns
    // 2 deg from each line.
    const elements = [laser(), cell('aom', 4, 0, { zero: false, eff: 1 }), mirrorAt(3)];
    elements[2].params.length = 40;
    for (const el of elements) {
      [el.x, el.y, el.rot] = [el.x * c - el.y * s, el.x * s + el.y * c, el.rot + turn];
    }
    for (const path of traceAll(elements)) {
      if (path.type !== 'path') continue;
      path.pts.slice(1).forEach((b, i) => {
        const a = path.pts[i], dx = b.x - a.x, dy = b.y - a.y;
        if (Math.hypot(a.x - 200 * c, a.y - 200 * s) > 19 || dx * c + dy * s > 0) return;
        const off = Math.atan2(-dy, -dx) / D2R - turn;
        angles.add(Number((((off + 180) % 360 + 360) % 360 - 180).toFixed(6)));
      });
    }
  }
  // Undecided light is turned by the angle set.
  assert.deepEqual([...angles], [6]);
});

test('an AOM or AOD may have any ID a saved sketch can hold', () => {
  for (const type of ['aom', 'aod']) {
    for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      const second = { ...cell(type, 4), x: 260, id };
      const scene = other => [laser(), { ...cell(type, 4), id: 'first' }, { ...second, id: other }, mirrorAt(0)];
      const drawn = other => traceAll(scene(other)).filter(p => p.type === 'path').map(p => p.pts);
      assert.deepEqual(drawn(id), drawn('second'), `${type} called ${id}`);
    }
  }
});
