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
import { traceAll, detectorReading, probeAt, probeBeamsAt } from '../sketch/js/raytrace.js';
import { rememberPass, returnPassDeflectionDeg } from '../sketch/js/acousto-optic.js';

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

const at = (deg, sign = 1) => ({ x: sign * Math.cos(deg * D2R), y: sign * Math.sin(deg * D2R) });

test('a return is decided by the nearer line of the latest pass it has not yet undone', () => {
  // Nothing remembered: the angle set.
  assert.equal(returnPassDeflectionDeg(undefined, at(4), 4), 4);
  // Halfway between the two lines, either side.
  assert.equal(returnPassDeflectionDeg([at(0)], at(1.9, -1), 4), 4);
  assert.equal(returnPassDeflectionDeg([at(0)], at(2.1, -1), 4), -4);
  assert.equal(returnPassDeflectionDeg([at(0)], at(-2.1, -1), -4), 4);
  // In at 0 and again at 10 deg (a four-pass arrangement), then back out: each
  // return answers to the pass it undoes, the last one first.
  const both = rememberPass(rememberPass(null, at(0)), at(10));
  assert.equal(both.length, 2);
  assert.equal(returnPassDeflectionDeg(both, at(14, -1), 4), -4);
  assert.equal(returnPassDeflectionDeg(both, at(10, -1), 4), 4);
  const first = rememberPass(both, at(14, -1));
  assert.deepEqual(first, [at(0)]);
  assert.equal(returnPassDeflectionDeg(first, at(4, -1), 4), -4);
  assert.equal(returnPassDeflectionDeg(first, at(0, -1), 4), 4);
  // Everything undone: light meets the cell as if for the first time.
  assert.equal(returnPassDeflectionDeg(rememberPass(first, at(4, -1)), at(4, -1), 4), 4);
  // No drive, no turn.
  assert.equal(Math.abs(returnPassDeflectionDeg([at(0)], at(1, -1), 0)), 0);
});

test('light going forward is always turned by the angle set', () => {
  for (const deg of [4, -4]) {
    for (const off of [0, 1, -1, 2.5, 4, -4, 10]) {
      assert.equal(returnPassDeflectionDeg([at(0)], at(off), deg), deg);
    }
  }
});

for (const type of ['aom', 'aod']) {
  test(`${type}: a fourth pass undoes the third, although an earlier pass shares its direction`, () => {
    // The mirror behind returns the zeroth order. The one in front sends the
    // light this diffracts through again at about -4 deg, so that its first
    // order (about 0 deg) runs parallel to the input. Sent back, that must
    // return at about -4 deg, not +4, also when the two directions differ by
    // the hundredth of a degree a mirror is easily out by.
    for (const nudge of [0, 0.005, -0.005]) {
      const front = place('mirror', 200 - 100 * Math.cos(4 * D2R), -100 * Math.sin(4 * D2R), nudge, { length: 6, refl: 100 });
      const back = place('mirror', 400, 0, 0, { length: 50, refl: 100 });
      const angles = new Set();
      for (const path of traceAll([laser(), cell(type, 4, 0, { aperture: 60 }), back, front])) {
        if (path.type !== 'path') continue;
        path.pts.slice(1).forEach((b, i) => {
          const a = path.pts[i];
          if (Math.abs(a.x - 200) < 1 && a.y < -5 && a.y > -25 && b.x < a.x) {
            angles.add(Number((Math.atan2(-(b.y - a.y), -(b.x - a.x)) / D2R).toFixed(6)) + 0);
          }
        });
      }
      // Third pass in at -4 + 2n. The mirror behind sends its two orders back
      // along 4 - 2n (missing the cell) and -2n; the latter goes back 4 lower.
      near([...angles].sort((a, b) => a - b), [-4 - 2 * nudge, -2 * nudge], `front mirror ${nudge} deg out`);
    }
  });
}

test('the direction of one wavelength behind an AOD does not depend on the rest of the band', () => {
  // The zeroth order is relayed round to the front and through again at
  // 6.5 deg, then sent back. 6.5 deg is within half the deflection of the
  // first-order line for some wavelengths of the band and not for others.
  const turned = (from, to, x, y, length = 20) =>
    place('mirror', x, y, Math.atan2(to.y - from.y, to.x - from.x) / D2R, { length, refl: 100 });
  const east = at(0), west = at(180), north = at(90), south = at(-90), again = at(6.5);
  const x = 200 - 120 * again.x, y = -120 * again.y;
  const bench = source => [
    source, cell('aod', 4, 0, { aperture: 60, designWavelength: 500 }),
    turned(east, south, 400, 0, 6), turned(south, west, 400, -150),
    turned(west, north, x, -150), turned(north, again, x, y, 6),
    place('mirror', 200 + 150 * again.x, 150 * again.y, 6.5, { length: 4, refl: 100 }),
  ];
  const band = (wavelength, bandwidth) => place('pulsedlaser', 0, 0, 0, { beamMode: 'line', wavelength, transformLimited: false, bandwidth });
  for (const source of [band(500, 100), band(600, 100), laser({ wavelength: 575 })]) {
    const out = new Set(), back = new Set();
    for (const path of traceAll(bench(source))) {
      if (path.type !== 'path') continue;
      path.pts.slice(1).forEach((b, i) => {
        const a = path.pts[i];
        if (Math.abs(a.x - 200) > 1.5 || Math.abs(a.y) > 1.5) return;
        const sign = b.x < a.x ? -1 : 1;
        (sign < 0 ? back : out).add(Number((Math.atan2(sign * (b.y - a.y), sign * (b.x - a.x)) / D2R).toFixed(6)) + 0);
      });
    }
    // What each wavelength is turned by, from its first pass. Sent back along
    // 6.5 deg it is turned by the same, and what is not turned retraces the
    // relay and does it all again on the input line.
    const own = [...out].filter(angle => angle > 0 && angle < 6.4);
    assert.ok(own.length > 0);
    near([...out].sort((a, b) => a - b), [0, ...own, 6.5, ...own.map(v => 6.5 + v)], 'forward');
    near([...back].sort((a, b) => a - b), [0, ...own, 6.5, ...own.map(v => 6.5 + v)], 'sent back');
  }
});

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

// The AOD itself draws a band as wavelength samples. Brought back together,
// they are one beam again, as samples cut in glass are.
const fannedBench = (extra = [], deg = 1) => [
  place('pulsedlaser', 0, 0, 0, { beamMode: 'line', wavelength: 800, transformLimited: true, pulseWidth: 200, avgPower: 1 }),
  place('pbs', 100, 0, 0, {}), place('qwp', 150, 0, 0, { angle: 45 }),
  cell('aod', deg, 0, { zero: false, eff: 1, designWavelength: 800 }), ...extra,
];
const catsEye = () => [
  place('lens', 300, 0, 0, { f: 100, dia: 60 }), place('mirror', 400, 0, 0, { length: 60, refl: 100 }),
];

test('the colours an AOD fans out read as one beam once a double pass rejoins them', () => {
  traceAll(fannedBench(catsEye()));
  const before = probeAt(50, 0, 3), out = probeAt(100, 30, 3);
  assert.ok(Math.abs(out.intensity - 1) < 1e-6, `intensity ${out.intensity}`);
  assert.ok(out.bw > 4 && out.bw < before.bw * 1.01, `bandwidth ${out.bw} of ${before.bw}`);
  assert.ok(Math.abs(out.wl - 800) < 0.5, `centre ${out.wl}`);
  const beams = probeBeamsAt(100, 30, 3);
  assert.equal(beams.length, 1, `beams at ${beams.map(beam => beam.wl)}`);
  assert.ok(Math.abs(beams[0].power - 1) < 1e-6, `power ${beams[0].power}`);
});

test('colours an AOD has sent apart are still read one by one', () => {
  traceAll(fannedBench([], 20));
  // 600 mm on, the colours, turned by about 0.4 mrad/nm, are tenths of a mm apart.
  const centre = probeAt(800, 600 * Math.tan(20 * D2R), 0.5);
  // One colour: its own slice of the band and its own share of the light.
  assert.ok(centre.bw < 4.5, `bandwidth ${centre.bw}`);
  assert.ok(centre.intensity < 0.9, `intensity ${centre.intensity}`);
});
