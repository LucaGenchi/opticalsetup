// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// A pulse that glass or a metalens has split into its colours mixes with a second
// beam like the whole pulse: the other beam gives its share once, not once for
// each colour the pulse is traced as.

import test from 'node:test';
import assert from 'node:assert/strict';
import '../sketch/js/detector-instruments.js';
import { createElement } from '../sketch/js/elements.js';
import { mixOverlap } from '../sketch/js/parametric.js';
import { detectorReading, specimenIncidentBeams, traceScene } from '../sketch/js/raytrace.js';

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  el.rot = rot;
  Object.assign(el.params, params);
  return el;
};
const close = (actual, expected, message, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual}, expected ${expected}`);
const glass = (x, y = 0, rot = 0, rodlen = 20) => place('glassrod', x, { rodlen, dia: 30, material: 'nbk7' }, y, rot);
const metalens = (x, y = 0, rot = 0) => place('metalens', x, { designWavelength: 800, f: 1e4, focusEff: 100 }, y, rot);
const crystal = (efficiency, mixEfficiency) => place('crystal', 400, { convert: 'shg', efficiency, mixEfficiency, aperture: 80 });
// The power behind a crystal, in all and between two wavelengths.
const behind = (elements, crystalAt, far = 200) => (lo = 0, hi = Infinity) => {
  const end = place('detector', 400 + far, { aperture: 120 });
  const band = hi < Infinity ? [place('filter', 400 + far / 2, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 120 })] : [];
  traceScene([...elements, crystalAt, ...band, end]);
  return detectorReading(end.id)?.signal ?? 0;
};

test('a pulse split by glass or a metalens mixes with a second laser as if it were whole', () => {
  for (const beamMode of ['line', 'beam']) for (const [efficiency, mix] of [[0, 0.3], [0.2, 0.3], [0, 0.6]]) {
    for (const optics of [[], [glass(300, -150, 90)], [glass(300, -150, 90, 40)], [metalens(300, -150, 90)]]) {
      // The 800 nm pulse comes from the side and joins the 1030 nm beam at a dichroic.
      const front = [place('cwlaser', -60, { beamMode, beamWidth: 3, wavelength: 1030, avgPowerW: 1 }), place('pulsedlaser', 300, { beamMode, beamWidth: 3, wavelength: 800, avgPowerW: 1, pulseWidthFs: 50 }, -300, 90),
        ...optics, place('dichroic', 300, { cutoff: 900, length: 40 }, 0, -45)];
      const [p800, p1030] = [[730, 870], [960, 1100]].map(band => behind(front, crystal(0, 0))(...band)), read = behind(front, crystal(efficiency, mix)), name = `${beamMode}, ${efficiency}, ${mix}, ${optics[0]?.type || 'nothing'}`;
      const left = (1 - efficiency) * (1 - mix);
      assert.ok(p800 > 0.9 && p1030 > 0.99, name);
      close(read(430, 470), mix * (1 - efficiency) * (p800 + p1030), `${name}: sum frequency`);
      close(read(730, 870), left * p800, `${name}: 800 nm left`);
      close(read(960, 1100), left * p1030, `${name}: 1030 nm left`);
      close(read(), p800 + p1030, `${name}: in all`);
    }
  }
});

test('the two bands a notch leaves of a split pulse each give their share once', () => {
  const notch = x => place('filter', x, { ftype: 'notch', center: 800, band: 3, length: 60 });
  for (const [name, optics] of Object.entries({ notch: [notch(100)], 'metalens, notch': [metalens(60), notch(100)], 'glass, notch': [glass(60), notch(100)], 'notch, glass': [notch(60), glass(110)] })) {
    const front = [place('pulsedlaser', 0, { beamMode: 'line', wavelength: 800, pulseWidthFs: 50 }), ...optics], made = behind(front, crystal(0, 0.4))(0, 550);
    const at = crystal(0, 0);
    traceScene([...front, at]);
    const beams = specimenIncidentBeams(at.id), red = beams.filter(beam => beam.wl > 800), blue = beams.filter(beam => beam.wl < 800);
    const sum = list => list.reduce((all, beam) => all + beam.power, 0);
    // Each colour gives 0.4 of itself, shared over the colours of the other band and
    // less where glass has moved the two apart in time.
    const gives = (from, to) => from.reduce((all, a) => all + 0.4 * a.power * to.reduce((met, b) => met + b.power / sum(to) * mixOverlap(a, b).factor, 0), 0);
    assert.ok(red.length && blue.length && made > 0.05, name);
    close(made, gives(red, blue) + gives(blue, red), name);
    assert.ok(made <= 0.4 * sum(beams) + 1e-9, `${name}: no more than its share`);
  }
});

test('two arms of a split pulse stay two partners', () => {
  // The arms arrive 3 mm apart: a second laser gives its share to each, split or not.
  const read = optics => {
    const front = [place('pulsedlaser', -50, { beamMode: 'line', wavelength: 800, avgPowerW: 1, pulseWidthFs: 50 }, -150, 45), ...optics, place('bs', 100, { ratio: 0.5 }, 0, 45),
      ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), place('delayline', 325, { delayMm: side === 1 ? 3 : 0, aperture: 30 }, 75 * side, -45 * side)]), place('cwlaser', 330, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 })];
    return [[730, 870], [430, 470], [960, 1100]].map(band => behind(front, crystal(0, 0.2), 40)(...band));
  };
  // They leave the crystal 45° to either side, so the detector is close to it.
  const whole = read([]), split = read([metalens(0, -100, 45)]);
  assert.ok(whole[1] > 0.1);
  whole.forEach((value, i) => close(split[i], value, `band ${i}`, 1e-6));
});
