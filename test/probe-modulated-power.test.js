// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// The average power a beam probe reads behind a modulator: what a power meter
// in the same place would read, the pulses the modulator stops left out.

import test from 'node:test';
import assert from 'node:assert/strict';
import '../sketch/js/detector-instruments.js';
import { createElement, registry } from '../sketch/js/elements.js';
import { enhancedReading } from '../sketch/js/detector-measurements.js';
import { probeBeamsAt, probePowerAt, traceScene } from '../sketch/js/raytrace.js';
import { probeAveragePowerW, probeBeamWeights } from '../sketch/js/probe.js';

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  el.rot = rot;
  Object.assign(el.params, params);
  return el;
};
const laser = (params = {}, y = 0) => place('pulsedlaser', -60, {
  beamMode: 'line', wavelength: 800, avgPowerW: 1, repRateMHz: 80, pulseWidthFs: 200, ...params,
}, y);
const aom = (x, params = {}) => place('aom', x, {
  modulate: true, modShape: 'square', modFreqMHz: 1, chopDuty: 0.3, phaseNs: 0, eff: 1, deflect: 0, aperture: 40, ...params,
});
const near = (actual, expected, message, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual}, expected ${expected}`);
// The probe's watts at x = 460 and the meter's behind it, at x = 500.
const read = elements => {
  const all = [...elements, place('powermeter', 500, { aperture: 60 })];
  traceScene(all);
  return { probe: probeAveragePowerW(probePowerAt(460, 0, 20), all), meter: enhancedReading(all.at(-1), all)?.detectedPowerW ?? 0, all };
};

test('the power a probe reads follows the duty cycle of an AOM', () => {
  for (const chopDuty of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const { probe, meter } = read([laser(), aom(100, { chopDuty })]);
    near(probe, chopDuty, `duty ${chopDuty}`, 1e-3);
    near(probe, meter, `duty ${chopDuty}, meter`);
  }
});

test('a probe reads what a power meter reads behind any modulator', () => {
  const benches = {
    'wide beam': [laser({ beamMode: 'beam', beamWidth: 4 }), aom(100)],
    'sine drive': [laser(), aom(100, { modShape: 'sine', modDepth: 0.6 })],
    'half efficiency, both orders': [laser(), aom(100, { eff: 0.5, zero: true })],
    'chopper': [laser(), place('chopper', 100, { modulate: true, frequencyHz: 1000, chopDuty: 0.25 })],
    'two modulators open in turn': [laser(), aom(100, { chopDuty: 0.5 }), aom(200, { chopDuty: 0.5, phaseNs: 250 })],
    'second harmonic': [laser(), aom(100), place('crystal', 300, { convert: 'shg', efficiency: 0.2 })],
    'continuous laser': [place('cwlaser', -60, { beamMode: 'line', avgPowerW: 1 }), aom(100)],
    'no modulator': [laser()],
  };
  for (const [name, elements] of Object.entries(benches)) {
    const { probe, meter } = read(elements);
    assert.ok(meter > 0, name);
    near(probe, meter, name);
  }
  near(read([laser()]).probe, 1, 'nothing in the way');
});

test('an AOM at the repetition rate of the laser passes every pulse or none', () => {
  // Every pulse meets the same point of the drive. It passes whole when that
  // point is in the open part, whatever the duty cycle.
  for (const chopDuty of [0.1, 0.5, 0.9]) near(read([laser(), aom(100, { modFreqMHz: 80, chopDuty })]).probe, 1, `duty ${chopDuty}`);
  const closed = read([laser(), aom(100, { modFreqMHz: 80, chopDuty: 0.3, phaseNs: 6 })]);
  assert.equal(closed.meter, 0);
  assert.equal(closed.probe, 0, 'no pulse passes: 0 W, not the watts of the open modulator');
});

test('a probe before the modulator reads the whole beam', () => {
  const elements = [laser(), aom(300)];
  traceScene(elements);
  near(probeAveragePowerW(probePowerAt(100, 0, 5), elements), 1, 'before');
  near(probeAveragePowerW(probePowerAt(400, 0, 5), elements), 0.3, 'behind', 1e-3);
});

test('beams in one probe are weighed by their average power', () => {
  const elements = [laser(), laser({ wavelength: 1030 }, 12), place('aom', 100, {
    modulate: true, modShape: 'square', modFreqMHz: 1, chopDuty: 0.3, phaseNs: 0, eff: 1, deflect: 0, aperture: 10,
  })];
  traceScene(elements);
  const beams = probeBeamsAt(300, 6, 10), { weights, absolute } = probeBeamWeights(beams, elements);
  assert.equal(absolute, true);
  assert.deepEqual(beams.map(beam => beam.wl), [800, 1030]);
  near(weights[0], 0.3, 'modulated', 1e-3);
  near(weights[1], 1, 'untouched');
});

test('beams with every pulse stopped keep a finite record', () => {
  const elements = [laser(), aom(100, { modFreqMHz: 80, chopDuty: 0.3, phaseNs: 6 })];
  traceScene(elements);
  const [beam] = probeBeamsAt(300, 0, 5);
  assert.equal(beam.power, 0);
  assert.ok(Number.isFinite(beam.arrivalNs) && Number.isFinite(beam.oplMm));
});

test('the card of a probe shows the average power', () => {
  const elements = [laser(), aom(100, { chopDuty: 0.5 })];
  traceScene(elements);
  const probe = place('probe', 300, { prop: 'power' });
  assert.match(registry.probe.svg(probe, [...elements, probe]), />500(\.0+)? mW</);
});
