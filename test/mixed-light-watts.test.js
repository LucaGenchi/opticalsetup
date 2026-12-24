// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The watts of light mixed from two lasers. A crystal that mixes takes a share
// of both beams, so each part of the mixed light counts at the power of the
// laser it came from: no reading gives out more watts than the lasers send in.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createElement } from '../sketch/js/elements.js';
import { traceScene, detectorReading, probePowerAt, probeBeamsAt, probeAt, fiberReading, weakLightShortfallFromLastTrace } from '../sketch/js/raytrace.js';
import { probeAveragePowerW, probeBeamWeights } from '../sketch/js/probe.js';
import { enhancedReading } from '../sketch/js/detector-measurements.js';

await import('../sketch/js/detector-instruments.js');

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  Object.assign(el.params, params);
  el.rot = rot;
  return el;
};
const close = (a, b, tol, label) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);
const beam = (type, wavelength, avgPowerW, y = 0, params = {}) => place(type, -200, { beamMode: 'line', wavelength, avgPowerW, ...params }, y);
const crystal = (x, params = {}) => place('crystal', x, { convert: 'shg', efficiency: 0.2, mixEfficiency: 0.4, aperture: 60, ...params });
// 20 % doubling, then 40 % of the rest to the mixed line: 0.48 of each beam
// is left, 0.32 of each is in the sum frequency.
const pair = (a, b, type = 'cwlaser', params = {}) => [beam(type, 800, a, 0, params), beam(type, 1030, b, 4, params)];

// The watts a power meter and a probe read at the end of a bench.
function watts(elements, beams = []) {
  const meter = place('powermeter', 400, { aperture: 120 });
  const probe = [360, 2, 30];
  traceScene([...elements, meter], beams);
  const reading = enhancedReading(meter, elements);
  return { meter: reading.detectedPowerW, probe: probeAveragePowerW(probePowerAt(...probe), elements), reading };
}
const POWERS = [[1, 1], [1, 0.1], [0.1, 1], [1, 0.001], [0.001, 1], [1, 0], [0, 1]];

test('mixing two lasers of unequal power keeps the watts', () => {
  for (const type of ['cwlaser', 'pulsedlaser']) for (const mixDfg of [false, true]) for (const [a, b] of POWERS) {
    const read = watts([...pair(a, b, type), crystal(0, { mixDfg })]), label = `${type}, ${a} W + ${b} W${mixDfg ? ', with the difference' : ''}`;
    close(read.probe, a + b, 1e-9, `${label}, probe`);
    close(read.meter, a + b, 1e-9, `${label}, meter`);
  }
});

test('each laser pays for its own part of the mixed line', () => {
  const elements = [...pair(1, 0.1), crystal(0)];
  traceScene(elements);
  const beams = probeBeamsAt(100, 2, 12), { weights, absolute } = probeBeamWeights(beams, elements);
  assert.equal(absolute, true);
  const at = wl => weights[beams.findIndex(b => Math.abs(b.wl - wl) < 1)];
  close(at(450.27), 0.32 * 1.1, 1e-9, 'sum frequency');
  close(at(800), 0.48, 1e-9, '800 nm left');
  close(at(1030), 0.048, 1e-9, '1030 nm left');
  close(at(400), 0.2, 1e-9, 'harmonic of 800 nm');
});

test('the watts hold through glass, a fiber, more crystals, and beams of a finite width', () => {
  const rod = place('glassrod', 100, { rodlen: 20, dia: 80, material: 'nbk7' });
  const fiber = params => ({ id: 'relay', kind: 'fiber', pts: [{ x: 100, y: 2 }, { x: 140, y: 2 }], propagate: true, inputNA: 0.5, lossDbPerM: 0, width: 40,
    out0: { mode: 'collimated', na: 0.01 }, out1: { mode: 'collimated', na: 0.01 }, ...params });
  for (const [a, b] of POWERS) {
    const label = `${a} W + ${b} W`;
    // Each face of the glass takes 4 % of every line.
    close(watts([...pair(a, b), crystal(0), rod]).probe, 0.96 ** 2 * (a + b), 1e-9, `${label}, glass`);
    close(watts([...pair(a, b), crystal(0)], [fiber()]).probe, a + b, 1e-9, `${label}, fiber`);
    close(watts([...pair(a, b, 'cwlaser', { beamMode: 'beam', beamWidth: 3 }), crystal(0)]).probe, a + b, 1e-9, `${label}, wide beams`);
    // The next crystal only doubles what the first mixed.
    close(watts([...pair(a, b), crystal(0), place('filter', 60, { ftype: 'bandpass', center: 450, band: 20, length: 100 }), crystal(120)]).probe,
      0.32 * (a + b), 1e-9, `${label}, second crystal`);
  }
});

test('the spectrum weighs the mixed line by what both lasers gave it', () => {
  const lines = (a, b) => {
    const { reading } = watts([...pair(a, b), crystal(0)]);
    const total = reading.spectrum.reduce((sum, l) => sum + l.power, 0);
    return Object.fromEntries(reading.spectrum.map(l => [Math.round(l.wavelength), l.power / total]));
  };
  for (const [a, b] of [[1, 0.1], [0.1, 1]]) {
    const read = lines(a, b);
    close(read[450], 0.32, 1e-9, `${a} W + ${b} W: sum frequency`);
    close(read[800], 0.48 * a / 1.1, 1e-9, `${a} W + ${b} W: 800 nm`);
    close(read[1030], 0.48 * b / 1.1, 1e-9, `${a} W + ${b} W: 1030 nm`);
  }
});

test('light of one laser has one payer, and the relative signal is unchanged', () => {
  // One laser's harmonic mixes with what is left of it: one source pays.
  const one = [beam('cwlaser', 1064, 2), crystal(0), crystal(80, { efficiency: 0 })];
  traceScene(one);
  assert.ok(probeBeamsAt(200, 0, 10).every(b => b.paidBy === null), 'one laser');
  // The a.u. signal still counts every laser as 1.
  const meter = place('detector', 400, { aperture: 120 });
  traceScene([...pair(1, 0.1), crystal(0), meter]);
  close(detectorReading(meter.id).signal, 2, 1e-9, 'relative signal');
});

// Andrea's review of #355: four readers that still priced the line at one laser.
test('a broadband laser on the same meter does not move the mixed line to one laser', () => {
  for (const interference of [true, false]) for (const [a, b] of [[1, 0.1], [0.1, 1]]) {
    const third = place('pulsedlaser', 100, { beamMode: 'beam', beamWidth: 6, wavelength: 700, pulseWidthFs: 50, avgPowerW: 0.2, interference }, 40);
    const elements = [...pair(a, b), crystal(0), third];
    const meter = place('powermeter', 400, { aperture: 160 });
    traceScene([...elements, meter]);
    close(enhancedReading(meter, elements).detectedPowerW, a + b + 0.2, 1e-6, `${a} W + ${b} W, interference ${interference}`);
  }
});

test('an argon capillary keeps the watts of a laser mixed with one at 0 W', () => {
  const capillary = { id: 'gas', kind: 'fiber', fiberModel: 'argon', pts: [{ x: 100, y: 2 }, { x: 140, y: 2 }], propagate: true, inputNA: 0.5,
    lossModel: 'manual', lossDbPerM: 0, lengthM: 1, kerrEnabled: false, width: 40, out0: { mode: 'collimated', na: 0.01 }, out1: { mode: 'collimated', na: 0.01 } };
  const lasers = (a, b) => [beam('pulsedlaser', 1000, a), beam('pulsedlaser', 1200, b, 4)];
  for (const [a, b] of [[1, 1], [0, 1], [1, 0], [1, 0.1]]) {
    const read = watts([...lasers(a, b), crystal(0)], [capillary]);
    close(read.probe, a + b, 1e-6, `${a} W + ${b} W, probe`);
    close(read.meter, a + b, 1e-6, `${a} W + ${b} W, meter`);
  }
});

test('mixed light too weak to follow is missing from both lasers', () => {
  const elements = [...pair(1, 0.1), crystal(0, { mixEfficiency: 0.01 })];
  traceScene(elements, [], { weakBranchBudget: 0 });
  const missing = weakLightShortfallFromLastTrace();
  for (const laser of elements.slice(0, 2)) {
    close(missing.find(m => m.sourceId === laser.id)?.fraction, 0.008, 1e-9, `${laser.params.wavelength} nm laser`);
  }
});

test('the reading of a single ray prices mixed light at both lasers', () => {
  const elements = [...pair(1, 0.1), crystal(0), place('filter', 60, { ftype: 'bandpass', center: 450, band: 20, length: 100 })];
  traceScene(elements);
  close(probeAveragePowerW(probeAt(100, 0, 10), elements), 0.352, 1e-9, 'sum frequency');
});

// A pulse behind a metalens is five samples. Where the longer wavelength is the
// one sampled, the lasers give each mixed line another ratio of their powers,
// and one line launches the whole output of an OPO.
const lensOn = (wavelength, y) => place('metalens', -100, { designWavelength: wavelength, f: 3000, dia: 4, focusEff: 100 }, y);
const sampled = (wavelength, a, b) => [...pair(a, b, 'pulsedlaser'), lensOn(wavelength, wavelength === 800 ? 0 : 4), crystal(0, { mixDfg: true })];

test('an OPO pumped by mixed light keeps the watts, also from the samples of a pulse', () => {
  for (const wavelength of [800, 1030]) for (const [a, b] of POWERS) {
    for (const opo of [crystal(120, { convert: 'opo', transmitPump: true, pumpWl: 450, pumpAcceptanceNm: 30, signalWl: 700, opoDepletion: 0.5 }), null]) {
      const read = watts([...sampled(wavelength, a, b), ...(opo ? [opo] : [])]), label = `${wavelength} nm sampled, ${a} W + ${b} W${opo ? ', OPO' : ''}`;
      close(read.probe, a + b, 1e-9, `${label}, probe`);
      close(read.meter, a + b, 1e-9, `${label}, meter`);
      const lit = probeBeamsAt(360, 2, 30).some(line => Math.abs(line.wl - 700) < 1);
      assert.equal(lit, Boolean(opo), `${label}, signal`);
    }
  }
});

test('an argon capillary counts the energy of mixed light it passes on in parts', () => {
  const capillary = { id: 'gas', kind: 'fiber', fiberModel: 'argon', pts: [{ x: 100, y: 2 }, { x: 140, y: 2 }], propagate: true, inputNA: 0.5,
    lossModel: 'manual', lossDbPerM: 0, lengthM: 1, kerrEnabled: false, width: 40, out0: { mode: 'collimated', na: 0.01 }, out1: { mode: 'collimated', na: 0.01 } };
  const lasers = (a, b) => [beam('pulsedlaser', 1000, a), beam('pulsedlaser', 1500, b, 4)];
  const line = place('filter', 60, { ftype: 'bandpass', center: 600, band: 60, length: 100 });
  for (const [a, b] of [[1, 1], [0, 1], [1, 0.1]]) {
    const label = `${a} W + ${b} W`, read = watts([...lasers(a, b), lensOn(1000, 0), crystal(0, { efficiency: 0 }), line], [capillary]);
    assert.ok(read.probe > 0, label);
    close(read.meter, read.probe, 1e-9, `${label}, meter`);
    close(fiberReading('gas').energyJ * lasers(a, b)[0].params.repRateMHz * 1e6, read.probe, 1e-9, `${label}, pulse energy times the rate`);
  }
});
