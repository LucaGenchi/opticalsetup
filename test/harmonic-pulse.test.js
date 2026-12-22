// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The second and third harmonic of a pulse, traced (docs/physics/
// harmonic-pulses.md). The rules themselves are checked against
// validation/reference/harmonic_pulses.py.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createElement } from '../sketch/js/elements.js';
import { traceScene, detectorReading, probeAt, mixReading } from '../sketch/js/raytrace.js';
import { glassGVD } from '../sketch/js/glass.js';
import { HARMONIC_UNKNOWN, HARMONIC_SECH_CHIRPED } from '../sketch/js/parametric.js';
import { newSampleChannel } from '../sketch/js/elements.js';

await import('../sketch/js/detector-instruments.js');

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  Object.assign(el.params, params);
  el.rot = rot;
  return el;
};
const close = (a, b, tol, label = '') => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);
const laser = (params = {}) => place('pulsedlaser', -52, { beamMode: 'line', wavelength: 1064, pulseWidthFs: 30, ...params });
const rod = (x, length = 20) => place('glassrod', x, { rodlen: length, dia: 20, material: 'nbk7' });
const crystal = (x, convert = 'shg') => place('crystal', x, { convert, efficiency: 0.3 });
const keepBlue = x => place('filter', x, { ftype: 'shortpass', cutoff: 700 });
const stretched = (tau, gdd) => tau * Math.sqrt(1 + (4 * Math.LN2 * gdd / tau ** 2) ** 2);
function read(...elements) {
  const det = place('detector', 300, { aperture: 40 });
  traceScene([...elements, det]);
  return { pulse: detectorReading(det.id)?.pulse, signal: detectorReading(det.id)?.signal, probe: probeAt(240, 0) };
}

test('a harmonic is √n shorter and √n wider in frequency, at the crystal', () => {
  for (const [convert, n] of [['shg', 2], ['thg', 3]]) {
    const alone = crystal(20, convert);
    alone.params.transmitPump = false;
    const { pulse, probe } = read(laser(), alone);
    close(pulse.stretchedPulseWidthFs, 30 / Math.sqrt(n), 1e-9, `${convert} duration`);
    close(probe.pulse.durationFs, 30 / Math.sqrt(n), 1e-9, `${convert} at the probe`);
    const pump = read(laser()).probe;
    close(probe.wl, 1064 / n, 1e-9, 'wavelength');
    close(probe.bw / probe.wl ** 2, Math.sqrt(n) * pump.bw / pump.wl ** 2, 1e-12, 'frequency width');
  }
});

test('glass after the crystal disperses the harmonic at its own wavelength, for the detector and the probe alike', () => {
  const { pulse, probe } = read(laser(), crystal(20), keepBlue(60), rod(120));
  const gdd = 20 * glassGVD('nbk7', 532);
  close(pulse.gddFs2, gdd, 1e-6, 'GDD at 532 nm');
  close(pulse.stretchedPulseWidthFs, stretched(30 / Math.SQRT2, gdd), 1e-6, 'duration');
  close(probe.pulse.durationFs, pulse.stretchedPulseWidthFs, 1e-9, 'probe and detector');
});

test('a chirped pump gives a harmonic √n shorter than it arrives, with 1/n of its GDD', () => {
  // The chirp from glass on the way, and authored in the laser.
  const pumpGdd = 20 * glassGVD('nbk7', 1064);
  const chirped = read(laser(), rod(30), crystal(70), keepBlue(90));
  close(chirped.pulse.gddFs2, pumpGdd / 2, 1e-6, 'GDD');
  close(chirped.pulse.stretchedPulseWidthFs, stretched(30, pumpGdd) / Math.SQRT2, 1e-6, 'duration');
  const more = 20 * glassGVD('nbk7', 532);
  close(read(laser(), rod(30), crystal(70), keepBlue(90), rod(130)).pulse.stretchedPulseWidthFs,
    stretched(30 / Math.SQRT2, pumpGdd / 2 + more), 1e-6, 'and after more glass');
  const authored = { transformLimited: false, bandwidth: 10, inputChirp: 'negative', chirpGddFs2: 40000 };
  const pump = read(laser(authored)).pulse.stretchedPulseWidthFs;
  close(read(laser(authored), crystal(20), keepBlue(60)).pulse.stretchedPulseWidthFs, pump / Math.SQRT2, 1e-6, 'an authored chirp');
});

test('glass does not make one pulse sum with itself', () => {
  // Glass carries a pulse as five wavelength samples: they are one pulse,
  // whose harmonic already holds the sums of its frequencies. Two pulses of
  // different colours still mix behind the same glass.
  const xtal = crystal(70);
  const { pulse } = read(laser(), rod(30), xtal, keepBlue(90));
  assert.equal(mixReading(xtal.id).state, 'oneBeam');
  assert.equal(pulse.trains.length, 1, 'only the harmonic arrives');
  const both = place('crystal', 200, { convert: 'shg', efficiency: 0.2, aperture: 80 });
  traceScene([laser({ pulseWidthFs: 200 }), place('pulsedlaser', -52, { beamMode: 'line', wavelength: 800, pulseWidthFs: 200 }, 6),
    place('glassrod', 80, { rodlen: 20, dia: 40, material: 'nbk7' }), both]);
  assert.notEqual(mixReading(both.id).state, 'oneBeam');
});

test('a sech² pulse gives its harmonic\'s duration at the limit, and none once dispersed', () => {
  const sech = { pulseShape: 'sech2', pulseWidthFs: 100 };
  close(read(laser(sech), crystal(20), keepBlue(60)).pulse.stretchedPulseWidthFs, 68.7388, 1e-3, 'sech⁴ FWHM');
  const after = read(laser(sech), crystal(20), keepBlue(60), rod(120)).pulse;
  assert.equal(after.stretchedPulseWidthFs, null);
  assert.match(after.dispersionModel, /not a sech² pulse/);
  const before = read(laser(sech), rod(30), crystal(70), keepBlue(90)).pulse;
  assert.equal(before.stretchedPulseWidthFs, null);
  assert.equal(before.dispersionModel, HARMONIC_SECH_CHIRPED);
});

test('light whose shape in time is not known makes a harmonic without a duration', () => {
  const continuum = place('sclaser', -52, { temporalMode: 'pulsed', beamMode: 'line', scMin: 1000, scMax: 1100, pulseWidthFs: 500 });
  const { pulse, signal } = read(continuum, crystal(20), keepBlue(60));
  assert.ok(signal > 0, 'the light is there');
  assert.equal(pulse.stretchedPulseWidthFs, null);
  assert.equal(pulse.dispersionModel, HARMONIC_UNKNOWN);
});

test('a specimen\'s second harmonic follows the same rule', () => {
  const sample = place('sample', 100, { specimenType: 'nonlinear', transmitExc: false, channels: [{ ...newSampleChannel('shg'), eff: 0.5 }] }, 0, 90);
  const { pulse } = read(laser({ pulseWidthFs: 100 }), sample);
  close(pulse.stretchedPulseWidthFs, 100 / Math.SQRT2, 1e-6, 'duration');
});

test('power is kept: the harmonic\'s samples carry the converted share, whole or behind glass', () => {
  const whole = read(laser(), crystal(20), keepBlue(60)).signal, split = read(laser(), rod(30), crystal(70), keepBlue(90)).signal;
  close(whole, 0.3, 1e-6, 'whole');
  close(split, 0.3 * read(laser(), rod(30)).signal, 1e-6, 'as wavelength samples');
});
