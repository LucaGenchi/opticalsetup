// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// A pulse of which one part is delayed arrives twice, also where nothing in the
// way of its rays names that: a probe record is one arrival, never the mean of two.

import test from 'node:test';
import assert from 'node:assert/strict';
import '../sketch/js/detector-instruments.js';
import { splitArrivals, turnedApart } from '../sketch/js/arrival-split.js';
import { createElement, newSampleChannel } from '../sketch/js/elements.js';
import { probeTimingLabel, probeTimingSummary } from '../sketch/js/probe.js';
import { detectorReading, mixReading, opaReading, probeBeamsAt, specimenIncidentBeams, specimenTimingReading, traceScene } from '../sketch/js/raytrace.js';

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  el.rot = rot;
  Object.assign(el.params, params);
  return el;
};
const close = (actual, expected, message, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual}, expected ${expected}`);
const pulsed = (params = {}) => place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1, ...params }, 0.15);
// A 1030 nm CW beam joins at a dichroic.
const second = () => [place('cwlaser', 340, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 }, -200, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
const half = (delayMm = 10, x = 150) => place('delayline', x, { delayMm, aperture: 12 }, 6);
const metalens = x => place('metalens', x, { designWavelength: 800, f: 1e4, focusEff: 100 });
const glass = (x, y = 15) => place('glassrod', x, { rodlen: 20, dia: 30, material: 'nbk7' }, y);
const crystal = (mixEfficiency = 0.2, rot = 0) => place('crystal', 400, { convert: 'shg', efficiency: 0, mixEfficiency, aperture: 80 }, 0, rot);
const reads = (elements, lo, hi, fibers = []) => {
  const end = place('detector', 600, { aperture: 120 });
  traceScene([...elements, place('filter', 500, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 120 }), end], fibers);
  return detectorReading(end.id)?.signal ?? 0;
};
const arriving = (elements, at) => {
  traceScene([...elements, at], []);
  return specimenIncidentBeams(at.id).filter(beam => beam.originId === elements[0].id);
};

test('half of a wide pulse delayed is two arrivals at a crystal', () => {
  const bench = [pulsed(), half(), ...second()], beams = arriving(bench, crystal());
  assert.deepEqual(beams.map(beam => +beam.opl.toFixed(6)).sort(), [400, 410]);
  close(beams.reduce((sum, beam) => sum + beam.power, 0), 1, 'all of the power');
  assert.notEqual(beams[0].key, beams[1].key);
  close(reads([...bench, crystal()], 430, 470), 0.6, 'sum frequency');
  close(reads([...bench, crystal()], 730, 870), 0.8, '800 nm left');
  close(reads([...bench, crystal()], 960, 1100), 0.6, '1030 nm left');
});

test('half of a pulse that a metalens has split into colours is two arrivals of each colour', () => {
  for (const [name, optics, sfg] of [['glass', [metalens(230), glass(280)], 0.5918464], ['delay line', [metalens(100), half()], 0.6]]) {
    const bench = [pulsed(), ...optics, ...second()], beams = arriving(bench, crystal());
    const colours = Map.groupBy(beams, beam => beam.wl);
    assert.equal(colours.size, 5, name);
    for (const [wl, both] of colours) {
      assert.equal(both.length, 2, `${name}, ${wl}`);
      close(Math.min(...both.map(beam => beam.opl)), 400, `${name}, ${wl}: early`, 0.02);
      close(Math.max(...both.map(beam => beam.opl)), 410.1, `${name}, ${wl}: late`, 0.15);
    }
    close(reads([...bench, crystal()], 430, 470), sfg, `${name}: sum frequency`, 1e-6);
    close(reads([...bench, crystal()], 960, 1100), 0.6, `${name}: 1030 nm left`, 1e-6);
  }
});

test('a wide pulse on a tilted crystal, behind a lens or at a focus stays one beam', () => {
  const lens = x => place('lens', x, { f: 180, dia: 40 });
  for (const [name, optics, rot] of [['tilted', [], 60], ['tilted the other way', [], -70], ['lens', [lens(200)], 0], ['focus', [lens(220)], 0], ['lens, tilted', [lens(150)], 50]]) {
    const beams = arriving([pulsed(), ...optics], crystal(0.2, rot));
    assert.equal(beams.length, 1, name);
    assert.ok(!beams[0].key.includes('arrival'), name);
  }
});

test('on a tilted crystal the two parts are as far apart as the delay', () => {
  for (const rot of [0, 60, -60]) {
    const [one] = arriving([pulsed()], crystal(0.2, rot)), beams = arriving([pulsed(), half(3)], crystal(0.2, rot));
    const [early, late] = beams.map(beam => beam.opl).sort((a, b) => a - b);
    assert.equal(beams.length, 2);
    // Each part arrives with the whole beam that any partner is timed as.
    close(early, one.opl, `early at ${rot}`, 1e-6);
    close(late, one.opl + 3, `late at ${rot}`, 1e-6);
  }
});

test('continuous light, and a delay shorter than the pulse, stay one beam', () => {
  const steady = place('cwlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, avgPowerW: 1 }, 0.15);
  const [beam, ...more] = arriving([steady, half(), ...second()], crystal());
  assert.equal(more.length, 0);
  close(beam.opl, 405.2, 'its mean, which says nothing');
  close(reads([steady, half(), ...second(), crystal()], 430, 470), 0.4, 'sum frequency of two steady beams');
  assert.equal(arriving([pulsed({ pulseWidthFs: 50 }), half(0.01)], crystal()).length, 1);
  assert.equal(arriving([pulsed({ pulseWidthFs: 50 }), half(0.03)], crystal()).length, 2);
  assert.equal(arriving([pulsed({ pulseWidthFs: 5000 }), half(1)], crystal()).length, 1);
});

test('a partner timed to one arrival mixes with that part of the pulse alone', () => {
  // 1 W of 1030 nm in pulses of the same train, `late` after the early part.
  const partner = late => [place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392 - late, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
  const read = late => reads([pulsed(), half(), ...partner(late), crystal()], 430, 470);
  // 48 % of the rays come early and 52 % late.
  close(read(0), 0.2 * 0.48 + 0.2, 'early', 1e-6);
  close(read(10), 0.2 * 0.52 + 0.2, 'late', 1e-6);
  close(read(5.2), 0, 'at the mean of the two, where nothing arrives');
});

test('steps from ray to ray, a beam with its middle blocked, and a compressed pulse (Andrea, #363)', () => {
  const partner = late => [place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392 - late, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
  // One ray lies between the edges of two delay lines.
  const steps = [pulsed(), half(1), place('delayline', 240, { delayMm: 10, aperture: 12 }, 6.4)];
  assert.deepEqual(arriving(steps, crystal()).map(beam => +beam.opl.toFixed(6)).sort((a, b) => a - b), [400, 401, 411]);
  for (const [late, share] of [[0, 0.48], [1, 0.04], [11, 0.48]]) close(reads([...steps, ...partner(late), crystal()], 430, 470), 0.2 * (1 + share), `a partner ${late} mm late`, 1e-6);
  // A blocked middle leaves one ray far from the others, and a lens bends the beam.
  const blocked = [pulsed({ beamWidth: 24 }), place('beamdump', 100, { aperture: 16 }, -3.35), place('lens', 280, { f: 120, dia: 40 })];
  assert.equal(arriving(blocked, crystal()).length, 1);
  close(reads([...blocked, ...second(), crystal()], 430, 470), 0.272, 'one beam of 0.36 W', 1e-6);
  // 1.2 ps at the laser, 47 fs at the crystal: 0.1 mm is seven pulse lengths there.
  const compressed = [pulsed({ transformLimited: false, bandwidth: 20, inputChirp: 'positive', chirpGddFs2: 20000 }), place('pulsecompressor', 60, { gddFs2: -20000, aperture: 40 }), half(0.1)];
  assert.equal(arriving(compressed, crystal()).length, 2);
  assert.equal(arriving([compressed[0], half(0.1)], crystal()).length, 1, 'still 1.2 ps long');
  close(reads([...compressed, ...second(), crystal()], 430, 470), 0.6, 'sum frequency', 1e-6);
});

test('a delay of one whole period stays one where a modulator picks pulses (Andrea, #363)', () => {
  const period = 299.792458 * 12.5, picker = (x, y = 0, rot = 0) => place('aom', x, { aperture: 40, deflect: 0, eff: 1, modulate: true, modShape: 'square', modFreqMHz: 40, chopDuty: 0.5 }, y, rot);
  const partner = [place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392, 90), picker(340, -200, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
  const front = place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1 });
  for (const y of [6, -6]) {
    const late = place('delayline', 150, { delayMm: period, aperture: 12 }, y), gone = place('beamdump', 150, { aperture: 12 }, y);
    const [with_, without] = [late, gone].map(optic => reads([front, picker(60), optic, ...partner, crystal()], 430, 470));
    close(with_, without, `the undelayed half alone meets the partner, delay at ${y}`, 1e-6);
    close(with_, 0.148, `at ${y}`, 1e-6);
    // Also where the modulator comes after the fiber that the two arrivals went through.
    const fiber = { id: 'f1', kind: 'fiber', pts: [{ x: 260, y: 0 }, { x: 300, y: 0 }], width: 4, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
    const at = crystal();
    traceScene([front, late, place('lens', 200, { f: 60, dia: 30 }), picker(320), at], [fiber]);
    const both = specimenIncidentBeams(at.id).map(beam => beam.opl).sort((a, b) => a - b);
    assert.equal(both.length, 2);
    close(both[1] - both[0], period, `behind a fiber, delay at ${y}`, 1e-6);
  }
});

test('two delays near the edge of a beam, and glass in half of it before a fiber, from either side (Andrea, #363)', () => {
  const partner = late => [place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392 - late, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
  const centred = beamWidth => place('pulsedlaser', -52, { beamMode: 'beam', beamWidth, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1 });
  const fiber = { id: 'f1', kind: 'fiber', pts: [{ x: 260, y: 0 }, { x: 320, y: 0 }], width: 4, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  for (const side of [1, -1]) {
    const steps = [centred(24), place('delayline', 150, { delayMm: 1, aperture: 12 }, 15.5 * side), place('delayline', 240, { delayMm: 1, aperture: 12 }, 16.5 * side)];
    assert.deepEqual(arriving(steps, crystal()).map(beam => [+beam.opl.toFixed(6), +beam.power.toFixed(6)]).sort((a, b) => a[0] - b[0]), [[400, 0.88], [401, 0.04], [402, 0.08]]);
    for (const [late, share] of [[0, 0.88], [1, 0.04], [2, 0.08]]) close(reads([...steps, ...partner(late), crystal()], 430, 470), 0.2 * (1 + share), `side ${side}, ${late} mm late`, 1e-6);
    // The same half is dispersed and late: its rays differ in dispersion from the others.
    const bench = [centred(10), place('pulsecompressor', 60, { gddFs2: 20000, aperture: 12 }, 6 * side), place('delayline', 150, { delayMm: 0.1, aperture: 12 }, 6 * side)];
    close(reads([...bench, ...second(), crystal()], 430, 470), 0.6, `side ${side}, no fiber`, 1e-6);
    close(reads([...bench, place('lens', 200, { f: 60, dia: 30 }), ...second(), crystal()], 430, 470, [fiber]), 0.6, `side ${side}, fiber`, 1e-6);
  }
});

test('a fiber hands on both arrivals, whether or not the pulse is split into colours', () => {
  const fiber = { id: 'f1', kind: 'fiber', pts: [{ x: 260, y: 0 }, { x: 320, y: 0 }], width: 4, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  const front = place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1 }), lens = place('lens', 200, { f: 60, dia: 30 });
  for (const [name, optics, arrivals, sfg] of [['whole', [], 1, 0.4], ['delay line', [half()], 2, 0.6], ['metalens, delay line', [metalens(60), half()], 2, 0.6], ['glass', [glass(150)], 2, 0.5918464], ['metalens, glass', [metalens(60), glass(150)], 2, 0.5918464]]) {
    const bench = [front, ...optics, lens, ...second()], at = crystal();
    traceScene([...bench, at], [fiber]);
    assert.equal(new Set(specimenIncidentBeams(at.id).filter(beam => beam.originId === front.id).map(beam => Math.round(beam.opl))).size, arrivals, name);
    close(reads([...bench, crystal()], 430, 470, [fiber]), sfg, `${name}: sum frequency`, 1e-6);
  }
});

test('what a crystal makes of two arrivals reaches the next one as two', () => {
  // The 1030 nm beam is whole; at 640 nm the second beam emits the mixed light itself.
  for (const wavelength of [1030, 640]) for (const optics of [[half()], [metalens(60), half()]]) {
    const [other, joining] = second(), name = `${wavelength} nm, ${optics.length} optics`;
    other.params.wavelength = wavelength;
    if (wavelength < 800) Object.assign(joining.params, { dtype: 'longpass', cutoff: 720 });
    const next = crystal();
    next.x = 460;
    const end = place('detector', 600, { aperture: 120 });
    traceScene([pulsed(), ...optics, other, joining, crystal(), next, end], []);
    const mixed = specimenIncidentBeams(next.id).filter(beam => beam.photons?.pair);
    const at = new Set(mixed.map(beam => Math.round(beam.opl + (beam.pulse.phaseNs || 0) * 299.792458)));
    assert.deepEqual([...at].sort(), [460, 470], name);
    assert.equal(mixReading(next.id).state, 'mixing', name);
    // What is missing is colours too faint to follow, which the app says.
    const total = detectorReading(end.id).signal;
    assert.ok(total <= 2 + 1e-9 && total > 1.98, `${name}: ${total}`);
  }
});

test('coherent Raman light is made at either arrival, not between them', () => {
  const read = late => {
    const sample = place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: 'nonlinear', channels: [{ ...newSampleChannel('cars'), eff: 0.2 }] }, 0, 90);
    const stokes = [place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392 - late, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
    return [reads([pulsed(), half(), ...stokes, sample], 600, 700), specimenTimingReading(sample.id).state];
  };
  for (const [late, share, state] of [[0, 0.48, 'mixing'], [10, 0.52, 'mixing'], [5.2, 0, 'unsynchronized']]) {
    const [made, timing] = read(late);
    close(made, 0.2 * share, `Stokes ${late} mm late`, 1e-6);
    assert.equal(timing, state);
  }
});

test('each arrival at a specimen emits for its own power, once', () => {
  const beams = optics => {
    const sample = place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: 'linear', channels: [{ ...newSampleChannel('fluor'), eff: 0.2, autoWl: false, wl: 560 }] }, 0, 90);
    traceScene([pulsed({ wavelength: 488 }), ...optics, sample], []);
    return specimenIncidentBeams(sample.id);
  };
  const both = beams([half()]);
  assert.equal(beams([]).length, 1);
  assert.deepEqual(both.map(beam => +beam.power.toFixed(6)).sort(), [0.48, 0.52]);
  // Its mid-line and its side edges are one specimen: from the edge too, two beams.
  const edgeOn = place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: 'nonlinear', channels: [] });
  traceScene([pulsed(), half(), place('lens', 340, { f: 60, dia: 30 }), edgeOn], []);
  assert.equal(specimenIncidentBeams(edgeOn.id).length, 2);
});

test('an OPA amplifies the part of the seed that meets the pump, and takes one pump', () => {
  const source = (y, wavelength, avgPowerW) => place('pulsedlaser', 0, { wavelength, avgPowerW, repRateMHz: 0.2, pulseWidthFs: 300, beamMode: 'beam', beamWidth: 4 }, y);
  const plan = optics => {
    const opa = place('opa', 300, { signalWl: 780, gainBandwidthNm: 40, smallSignalGainDb: 40, maxDepletion: 0.5 });
    traceScene([source(-18, 515, 1), source(18, 780, 1e-6), ...optics, opa], []);
    return opaReading(opa.id);
  };
  const late = y => [place('delayline', 150, { delayMm: 10, aperture: 8 }, y)];
  const seeds = plan(late(22)).seeds;
  assert.deepEqual(seeds.map(seed => seed.state).sort(), ['amplifying', 'unsynchronized']);
  close(seeds.find(seed => seed.state === 'amplifying').seedW, 0.48e-6, 'the early part', 1e-12);
  assert.equal(plan(late(22)).unplannedInput, undefined);
  assert.equal(plan(late(-14)).state, 'multiplePumps');
  assert.equal(plan([]).state, 'amplifying');
});

test('a phase step delays a part of the beam at one surface, a ramp or a bump does not (Andrea, #363)', () => {
  const beam = () => place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 24, wavelength: 800, pulseWidthFs: 20, avgPowerW: 1 });
  const plate = (profile, x, y) => place('phaseplate', x, { profile, opdUm: 20, aperture: 90 }, y);
  for (const [profile, first, next] of [['step', 9.5, 10.5], ['bar', 24.5, 25.5]]) for (const side of [1, -1]) {
    // The step is late above its middle; turned over, below it.
    const plates = [[150, first], [240, next]].map(([x, y]) => Object.assign(plate(profile, x, y * side), { rot: side > 0 ? 0 : 180 }));
    const beams = arriving([beam(), ...plates], crystal()), name = `${profile}, ${side}`;
    assert.deepEqual(beams.map(({ opl }) => +opl.toFixed(6)).sort(), [400, 400.02, 400.04], name);
    close(beams.reduce((sum, { power }) => sum + power, 0), 1, name);
  }
  for (const profile of ['ramp', 'bump']) assert.equal(arriving([beam(), plate(profile, 150, 9.5), plate(profile, 240, 10.5)], crystal()).length, 1, profile);
});

test('arrivals are grouped in time, wherever in the beam they are, and short delays count (Andrea, #363)', () => {
  const beam = () => place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 24, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1 }), late = (x, y, delayMm, aperture) => place('delayline', x, { delayMm, aperture }, y);
  const partner = [place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
  const at = optics => arriving([beam(), ...optics], crystal()).map(({ opl, power }) => [+opl.toFixed(6), +power.toFixed(6)]).sort((a, b) => a[0] - b[0]);
  for (const side of [1, -1]) {
    // Three strips, 1.000, 1.012 and 1.024 mm late; the pulse is 0.015 mm long.
    const strips = [late(90, -9.5 * side, 1.012, 6), late(170, -0.5 * side, 1, 6), late(250, 9.5 * side, 1.024, 6)];
    assert.deepEqual(at(strips), [[400, 0.28], [401.006, 0.48], [401.024, 0.24]], `strips, ${side}`);
    close(reads([beam(), ...strips, ...second(), crystal()], 430, 470), 0.8, `strips, ${side}`, 1e-6);
    // A short delay on rays that are late already leaves the early ones where they are.
    const halves = [late(50, 14.5 * side, 1, 30), late(105, 15.5 * side, 0.014, 30)];
    assert.equal(at(halves)[0][0], 400, `halves, ${side}`);
    close(reads([beam(), ...halves, ...partner, crystal()], 430, 470), 0.296, `halves, ${side}`, 1e-6);
    // Delays shorter than the pulse one by one, and longer together.
    assert.equal(at([14.5, 17.5, 20.5, 23.5].map((y, i) => late(50 + 45 * i, y * side, 0.01, 30))).length, 3, `short delays, ${side}`);
    assert.equal(at([late(50, 14.5 * side, 0.014, 30)]).length, 1, `one short delay, ${side}`);
  }
});

test('an optic that only a part of the beam meets permits a step and does not make one', () => {
  const partner = late => [place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392 - late, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
  // Rays beside a small metalens, two of them late (the review agent, #363): the early light
  // mixes as if a beam dump stood in place of the delay line.
  const wide = () => Object.assign(pulsed({ beamWidth: 16 }), { y: 0.086 }), small = () => place('metalens', 60, { designWavelength: 800, f: 1e4, focusEff: 100 });
  const read = optic => reads([wide(), small(), optic, ...partner(0), crystal()], 430, 470);
  close(read(place('delayline', 150, { delayMm: 5, aperture: 12 }, 1.45)), read(place('beamdump', 150, { aperture: 12 }, 1.45)), 'early light alone', 1e-5);
  // No delay at all: filters, plates and lenses that end within the beam.
  for (const [name, optics] of Object.entries({
    filter: [place('filter', 100, { ftype: 'bandpass', center: 800, band: 45, length: 12 }, 7)], waveplate: [place('hwp', 100, {}, 14)],
    lens: [place('lens', 100, { f: 200, dia: 12 })], 'late by nothing': [place('delayline', 100, { delayMm: 0, aperture: 12 }, 6)],
    // Neighbours at the middle of a slanted telescope meet its two lenses in another order.
    telescope: [place('telescope', 200, { f1: 100, f2: 100, dia: 25.4 }, 0, 7.25)],
  })) {
    const arrivals = new Set(arriving([Object.assign(pulsed({ beamWidth: 24 }), { y: 0 }), ...optics], crystal()).map(({ key }) => /arrival/.test(key)));
    assert.deepEqual([...arrivals], [false], name);
  }
});

test('light made of a steady beam and a pulse arrives when the pulse does, also through a fiber (Andrea, #363)', () => {
  // A delay in half of the steady beam changes nothing (A); one in half of the new light does (B).
  const read = ({ A = 0, B = 0, fiber = false, side = 1, repRateMHz = 80, gated = false }) => {
    const picker = place('aom', 140, { aperture: 40, deflect: 0, eff: 1, modulate: true, modShape: 'square', modFreqMHz: 40, chopDuty: 0.5 }, -100, 90), dichroic = x => place('dichroic', x, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45);
    const first = Object.assign(crystal(), { x: 200 }), at = crystal(), end = place('detector', 600, { aperture: 120 });
    traceScene([place('cwlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, avgPowerW: 1 }, 0.15 * side), place('delayline', 70, { delayMm: A, aperture: 12 }, 6 * side),
      place('pulsedlaser', 140, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, repRateMHz, avgPowerW: 1 }, -200, 90), ...(gated ? [picker] : []), dichroic(140), first,
      place('filter', 215, { ftype: 'bandpass', center: 450, band: 40, length: 120 }), place('delayline', 235, { delayMm: B, aperture: 12 }, -6 * side),
      place('cwlaser', 360, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 }, -200, 90), dichroic(360), at, place('filter', 500, { ftype: 'bandpass', center: 313.3, band: 30, length: 120 }), end],
    fiber ? [{ id: 'f1', kind: 'fiber', pts: [{ x: 270, y: 0 }, { x: 320, y: 0 }], width: 20, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } }] : []);
    return detectorReading(end.id).signal;
  };
  for (const fiber of [false, true]) for (const side of [1, -1]) {
    for (const [A, B, made] of [[0, 0, 0.28], [1, 0, 0.28], [0, 1, 0.48], [1, 1, 0.48]]) {
      close(read({ A, B, fiber, side }), made, `A ${A}, B ${B}, side ${side}, fiber ${fiber}`, 1e-6);
      close(read({ A, B, fiber, side, gated: true }), made / 2, `picked, A ${A}, B ${B}, side ${side}, fiber ${fiber}`, 1e-6);
    }
    // More than half a period of the train, and whole ones.
    for (const [A, repRateMHz] of [[1873, 80], [1874, 80], [3747.405725, 80], [5000, 80], [936, 160], [937, 160]]) close(read({ A, fiber, side, repRateMHz }), 0.28, `A ${A} at ${repRateMHz} MHz, fiber ${fiber}`, 1e-6);
    close(read({ B: 3747.405725, fiber, side }), 0.48, `B one period, fiber ${fiber}`, 1e-6);
  }
});

test('each arrival at a specimen gives its own sum frequency', () => {
  for (const side of [1, -1]) {
    const made = [0, 10, 5.2].map(late => {
      const sample = place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: 'nonlinear', channels: [{ ...newSampleChannel('shg'), eff: 0.2 }] }, 0, 90);
      return reads([pulsed(), place('delayline', 150, { delayMm: 10, aperture: 12 }, 6 * side), place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392 - late, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45), sample], 430, 470);
    });
    assert.ok(made[0] > 0 && Math.abs(made[0] - made[1]) < 1e-9, `${side}: ${made}`);
    assert.equal(made[2], 0, 'nothing arrives at the mean');
  }
});

test('light made of a pulse in two parts is there at each arrival, in a second crystal, behind a fiber and at a probe (Andrea, #363)', () => {
  const C = 299.792458, mixer = x => Object.assign(crystal(), { x }), line = (wavelength, x, y, rot, type = 'cwlaser') => place(type, x, { beamMode: 'line', wavelength, avgPowerW: 1, pulseWidthFs: 50 }, y, rot);
  const specimen = kind => place('sample', 200, { aperture: 60, activeThickness: 1, specimenType: 'nonlinear', transmission: 1, channels: [{ ...newSampleChannel(kind), eff: 0.2 }] }, 0, 90);
  const fiber = { id: 'f1', kind: 'fiber', pts: [{ x: 270, y: 0 }, { x: 320, y: 0 }], width: 20, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  const short = x => place('dichroic', x, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45);
  for (const side of [1, -1]) {
    // Either beam is the late one: the 800 nm pulse beside a steady 1030 nm beam, or the reverse.
    const blue = optics => [Object.assign(pulsed(), { y: 0.15 * side }), ...optics, place('delayline', 70, { delayMm: 10, aperture: 12 }, 6 * side), line(1030, 140, -200, 90), short(140)];
    const red = [line(800, -52, 0, 0), place('pulsedlaser', 140 + 0.15 * side, { beamMode: 'beam', beamWidth: 10, wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -200, 90), place('delayline', 140 + 6 * side, { delayMm: 10, aperture: 12 }, -80, 90), short(140)];
    for (const [name, front, maker, wl] of [['crystal', blue([]), mixer(200), 450], ['crystal, red late', red, mixer(200), 450], ['specimen', blue([]), specimen('shg'), 450], ['specimen, metalens', blue([metalens(30)]), specimen('shg'), 450],
      ['specimen, red late', red, specimen('shg'), 450], ['specimen harmonic', blue([]), specimen('shg'), 400]]) for (const fibers of [[], [fiber]]) {
      const made = [...front, maker, place('filter', 215, { ftype: 'bandpass', center: wl, band: 30, length: 120 })], text = `${name}, ${wl} nm, side ${side}, ${fibers.length} fibers`, at = crystal();
      traceScene([...made, at], fibers);
      const arrivals = [...new Set(specimenIncidentBeams(at.id).filter(beam => Math.abs(beam.wl - wl) < 12).map(beam => +(beam.opl + (beam.pulse.phaseNs || 0) * C).toFixed(1)))].sort((a, b) => a - b);
      assert.equal(arrivals.length, 2, `${text}: ${arrivals}`);
      close(arrivals[1] - arrivals[0], 10, text, 0.11);
      // A pulse timed to either of them mixes, one timed between them does not.
      const out = 1 / (1 / wl + 1 / 1064), read = when => reads([...made, line(1064, 360, 40 - 52 - when, 90, 'pulsedlaser'), short(360), crystal()], out - 12, out + 12, fibers);
      const [early, late] = specimenIncidentBeams(at.id).length ? [Math.min, Math.max].map(pick => pick(...specimenIncidentBeams(at.id).filter(beam => Math.abs(beam.wl - wl) < 12).map(beam => beam.opl + (beam.pulse.phaseNs || 0) * C))) : [];
      assert.ok(read(early) > 0.1 && read(late) > 0.1, `${text}: at its arrivals`);
      assert.equal(read((early + late) / 2), 0, `${text}: between them`);
    }
  }
  // Fluorescence and Raman light, gathered by a lens.
  for (const [kind, type] of [['tpef', 'nonlinear'], ['raman', 'linear']]) {
    const arrivals = optics => {
      const sample = place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: type, transmitExc: false, channels: [{ ...newSampleChannel(kind), eff: 0.5, autoWl: kind === 'raman', wl: 560 }] }, 0, 90);
      traceScene([pulsed(), ...optics, sample, place('lens', 412, { f: 12, dia: 30 })], []);
      return probeBeamsAt(440, 0, 14).filter(beam => Math.abs(beam.wl - 800) > 5).map(beam => beam.oplMm);
    };
    const whole = arrivals([]), both = arrivals([half()]);
    assert.equal(both.length, 2 * whole.length, kind);
    // Those of the early part are where they were, and the others 10 mm later.
    assert.ok(Math.abs(Math.min(...both) - Math.min(...whole)) < 1 && Math.abs(Math.max(...both) - Math.max(...whole) - 10) < 1, `${kind}: ${Math.min(...both)} to ${Math.max(...both)}`);
  }
});

test('a beam probe reads the arrivals that a crystal in its place has (Andrea, #363)', () => {
  const C = 299.792458, fiber = (x1, x2) => ({ id: 'f1', kind: 'fiber', pts: [{ x: x1, y: 0 }, { x: x2, y: 0 }], width: 20, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } });
  const at = (elements, x, wl, fibers = [], radius = 12) => {
    traceScene([...elements, place('beamdump', x + 60, { aperture: 60 })], fibers);
    return probeBeamsAt(x, 0, radius).filter(beam => Math.abs(beam.wl - wl) < 12).map(beam => [+(beam.arrivalNs * C).toFixed(3), +beam.power.toFixed(6)]).sort((a, b) => a[0] - b[0]);
  };
  const line = (wavelength, x, y, rot) => place('cwlaser', x, { beamMode: 'line', wavelength, avgPowerW: 1 }, y, rot), short = x => place('dichroic', x, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45);
  for (const side of [1, -1]) {
    const front = () => Object.assign(pulsed(), { y: 0.15 * side }), late = place('delayline', 150, { delayMm: 10, aperture: 12 }, 6 * side);
    // The pulse itself, whole, half late, and at a focus; steady light has no arrivals.
    assert.deepEqual(at([front()], 380, 800), [[380, 1]]);
    assert.deepEqual(at([front(), late], 380, 800), [[380, 0.48], [390, 0.52]]);
    assert.equal(at([front(), place('lens', 200, { f: 60, dia: 30 })], 300, 800).length, 1);
    assert.equal(at([front(), late, place('lens', 200, { f: 60, dia: 30 })], 300, 800).length, 2);
    assert.equal(at([place('cwlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, avgPowerW: 1 }, 0.15 * side), late], 380, 800).length, 1);
    // What is made of it, by a crystal or a specimen; with a delay in the steady beam alone, one.
    const soon = place('delayline', 70, { delayMm: 10, aperture: 12 }, 6 * side), filter = place('filter', 215, { ftype: 'bandpass', center: 450, band: 40, length: 120 });
    const makers = [() => Object.assign(crystal(), { x: 200 }), () => place('sample', 200, { aperture: 60, activeThickness: 1, specimenType: 'nonlinear', transmission: 1, channels: [{ ...newSampleChannel('shg'), eff: 0.2 }] }, 0, 90)];
    for (const make of makers) for (const fibers of [[], [fiber(270, 320)]]) {
      const [first, last, ...more] = at([front(), soon, line(1030, 140, -200, 90), short(140), make(), filter], 380, 450, fibers).map(([arrival]) => arrival);
      close(last - first, 10, `made light, ${fibers.length} fibers`, 0.11);
      assert.equal(more.length, 0);
    }
    const steady = [place('cwlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, avgPowerW: 1 }, 0.15 * side), soon, place('pulsedlaser', 140, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -200, 90), short(140), makers[0](), filter];
    for (const fibers of [[], [fiber(270, 320)]]) assert.equal(at(steady, 380, 450, fibers).length, 1, `steady beam in two parts, ${fibers.length} fibers`);
    // Fluorescence and Raman light that a fiber has gathered keeps the two apart as well.
    for (const [kind, type] of [['tpef', 'nonlinear'], ['raman', 'linear']]) {
      const sample = place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: type, transmitExc: false, channels: [{ ...newSampleChannel(kind), eff: 0.5, autoWl: kind === 'raman', wl: 560 }] }, 0, 90), gather = [sample, place('lens', 412, { f: 12, dia: 30 }), place('lens', 440, { f: 25, dia: 30 })];
      const arrivals = optics => { traceScene([front(), ...optics, ...gather], [fiber(465, 515)]); return probeBeamsAt(545, 0, 12).filter(beam => Math.abs(beam.wl - 800) > 5).map(beam => beam.oplMm).sort((a, b) => a - b); };
      const whole = arrivals([]), both = arrivals([late]);
      assert.ok(whole.length > 0, kind);
      assert.equal(both.length, 2 * whole.length, kind);
      assert.ok(both[0] < whole.at(-1) + 1 && both.at(-1) > whole[0] + 9, `${kind}: ${both[0]} to ${both.at(-1)}`);
    }
  }
});

test('a probe is not changed by what comes after it, a fiber keeps the power of each arrival, and any ID will do (Andrea, #363)', () => {
  const C = 299.792458, reads = (x, radius, wl) => probeBeamsAt(x, 0, radius).filter(beam => Math.abs(beam.wl - wl) < 12).map(beam => [+(beam.arrivalNs * C).toFixed(3), +beam.power.toFixed(6)]).sort((a, b) => a[0] - b[0]);
  for (const side of [1, -1]) {
    const front = () => Object.assign(pulsed(), { y: 0.15 * side }), late = delayMm => place('delayline', 150, { delayMm, aperture: 12 }, 6 * side), blocked = y => place('beamdump', 150, { aperture: 12 }, y * side);
    // Five rays cross this probe. An optic behind it that takes two of them says nothing here.
    const small = more => { traceScene([front(), late(10), ...more], []); return reads(380, 1, 800); };
    assert.deepEqual(small([]).map(([arrival]) => arrival), [380, 390]);
    assert.deepEqual(small([place('beamdump', 440, { aperture: 12 }, 6.4 * side)]), small([]));
    // Fluorescence of both arrivals through one fiber: as much of each as with the other blocked.
    for (const [kind, type, delayMm] of [['tpef', 'nonlinear', 2], ['raman', 'linear', 4], ['tpef', 'nonlinear', 0.4]]) {
      const sample = () => place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: type, transmitExc: false, channels: [{ ...newSampleChannel(kind), eff: 0.5, autoWl: kind === 'raman', wl: 560 }] }, 0, 90);
      const through = (optics, id = 'link') => {
        traceScene([front(), ...optics, sample(), place('lens', 412, { f: 12, dia: 30 }), place('lens', 440, { f: 25, dia: 30 })], [{ id, kind: 'fiber', pts: [{ x: 465, y: 0 }, { x: 515, y: 0 }], width: 20, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } }]);
        const beams = probeBeamsAt(545, 0, 12).filter(beam => Math.abs(beam.wl - 800) > 5), line = Math.min(...beams.map(beam => beam.wl));
        return beams.filter(beam => Math.abs(beam.wl - line) < 1).map(beam => [beam.oplMm, beam.power]).sort((a, b) => a[0] - b[0]);
      };
      const both = through([late(delayMm)]), [early] = through([blocked(6)]), [other] = through([late(delayMm), blocked(-6.1)]), name = `${kind}, ${delayMm} mm, side ${side}`;
      assert.equal(both.length, 2, name);
      for (const [[path, power], [alone, its]] of [[both[0], early], [both[1], other]]) { close(path, alone, `${name}: arrival`, 1e-6); close(power, its, `${name}: power`); }
      // The name of a fiber is the user's own.
      for (const id of ['arrival-fiber', 'arrival1', 'x_arrival2']) {
        assert.deepEqual(through([], id), through([]), `${id}: whole`);
        assert.deepEqual(through([late(delayMm)], id), both, `${id}: half late`);
      }
    }
  }
});

test('parts of a pulse that a plate or glass has set apart make their light at a specimen like any others (Andrea, #363)', () => {
  const plates = { 'half-wave plate': y => place('hwp', 200, { length: 12, a: 0 }, y), glass: y => place('glassrod', 200, { rodlen: 5, dia: 12, material: 'nbk7' }, y) };
  for (const side of [1, -1]) for (const [name, plate] of Object.entries(plates)) {
    const front = () => Object.assign(pulsed(), { y: 0.15 }), late = place('delayline', 150, { delayMm: 10, aperture: 12 }, 6 * side), halves = [front(), late, plate(6 * side)], text = `${name}, side ${side}`;
    const incident = () => place('crystal', 400, { convert: 'shg', efficiency: 0, mixEfficiency: 0, aperture: 80 }), at = incident();
    traceScene([...halves, at], []);
    const times = specimenIncidentBeams(at.id).map(beam => beam.opl).sort((a, b) => a - b), [early, last] = [times[0], times.at(-1)];
    assert.ok(last - early > 9.9, text);
    // Its sum frequency, with a partner timed to each part and between them.
    const sum = when => reads([...halves, place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, 8 - when, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45),
      place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: 'nonlinear', channels: [{ ...newSampleChannel('shg'), eff: 0.2 }] }, 0, 90)], 430, 470);
    const [first, middle, second] = [early, (early + last) / 2, last].map(sum);
    assert.ok(first > 0.007 && second > 0.007, `${text}: ${first}, ${second}`);
    assert.equal(middle, 0, text);
    // Its fluorescence, gathered by a fiber: as much of each, and when, as with the other blocked.
    // (Behind glass one colour of a pulse excites for all.)
    if (name === 'glass') continue;
    for (const [kind, type] of [['tpef', 'nonlinear'], ['raman', 'linear']]) {
      const through = optics => {
        traceScene([front(), ...optics, place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: type, transmitExc: false, channels: [{ ...newSampleChannel(kind), eff: 0.5, autoWl: kind === 'raman', wl: 560 }] }, 0, 90), place('lens', 412, { f: 12, dia: 30 }), place('lens', 440, { f: 25, dia: 30 })],
          [{ id: 'link', kind: 'fiber', pts: [{ x: 465, y: 0 }, { x: 515, y: 0 }], width: 20, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } }]);
        const beams = probeBeamsAt(545, 0, 12).filter(beam => Math.abs(beam.wl - 800) > 5), line = Math.min(...beams.map(beam => beam.wl));
        return beams.filter(beam => Math.abs(beam.wl - line) < 1).map(beam => [beam.oplMm, beam.power]).sort((a, b) => a[0] - b[0]);
      };
      const both = through([late, plate(6 * side)]), [alone] = through([place('beamdump', 150, { aperture: 12 }, 6 * side)]), [other] = through([late, place('beamdump', 150, { aperture: 12 }, -6 * side + 0.05 * side), plate(6 * side)]);
      assert.equal(both.length, 2, `${text}, ${kind}`);
      for (const [[path, power], [its, own]] of [[both[0], alone], [both[1], other]]) { close(path, its, `${text}, ${kind}: arrival`, 1e-6); close(power, own, `${text}, ${kind}: power`, 1e-9); }
    }
  }
});

test('one beam behind a slanted modulator makes its light at a specimen once, and three arrivals are three (Andrea, #363)', () => {
  const specimen = (kind, more = {}) => place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: 'nonlinear', channels: [{ ...newSampleChannel(kind), eff: kind === 'shg' ? 0.2 : 0.5, autoWl: kind === 'shg', wl: 560 }], ...more }, 0, 90);
  for (const [modFreqMHz, made] of [[80, 0.008], [40, 0.004]]) for (const rot of [0, 0.1, -0.1, 5]) {
    const aom = place('aom', 60, { aperture: 40, deflect: 0, eff: 1, modulate: true, modShape: 'square', modFreqMHz, chopDuty: 0.5 }, 0, rot);
    close(reads([pulsed(), aom, place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45), specimen('shg')], 430, 470), made, `${modFreqMHz} MHz at ${rot} degrees`);
  }
  // The curve of such a beam is no delay either. Each of its rays emits a fan, and the light of
  // all fans reads as it did before arrivals were told apart: marks would divide it further.
  const fluorescence = rot => {
    traceScene([pulsed({ pulseWidthFs: 20 }), metalens(60), place('chopper', 100, {}, 0, rot), specimen('tpef')], []);
    return probeBeamsAt(400, 14, 8).filter(beam => Math.abs(beam.wl - 560) < 5).length;
  };
  assert.deepEqual([fluorescence(0), fluorescence(3)], [82, 242]);
  // The third arrival is stretched: which arrival each is does not depend on that.
  const fiber = { id: 'link', kind: 'fiber', pts: [{ x: 465, y: 0 }, { x: 515, y: 0 }], width: 20, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  const read = gddFs2 => {
    traceScene([pulsed(), place('delayline', 150, { delayMm: 0.1, aperture: 12 }, 4), place('pulsecompressor', 230, { gddFs2, aperture: 12 }, 8), place('delayline', 300, { delayMm: 10, aperture: 12 }, 8), specimen('tpef', { transmitExc: false }), place('lens', 412, { f: 12, dia: 30 }), place('lens', 440, { f: 25, dia: 30 })], [fiber]);
    return probeBeamsAt(545, 0, 12).filter(beam => Math.abs(beam.wl - 560) < 5).map(beam => [+beam.oplMm.toFixed(6), +beam.power.toFixed(9)]).sort((a, b) => a[0] - b[0]);
  };
  assert.equal(read(0).length, 3);
  for (const gddFs2 of [5900, 6000, 10000, -10000]) assert.deepEqual(read(gddFs2), read(0), `${gddFs2} fs²`);
});

test('the verdict of a time probe is that of whole trains, and says where gates are left out (Andrea, #363)', () => {
  const period = 12.5 * 299.792458, front = () => Object.assign(pulsed(), { y: 0 });
  const picker = (x, more = {}) => place('aom', x, { aperture: 40, deflect: 0, eff: 1, modulate: true, modShape: 'square', modFreqMHz: 40, chopDuty: 0.5, ...more }), late = periods => place('delayline', 150, { delayMm: period * periods, aperture: 12 }, 6);
  const label = (optics, order = beams => beams) => { traceScene([front(), ...optics, place('beamdump', 450, { aperture: 80 })], []); return probeTimingLabel(probeTimingSummary(order(probeBeamsAt(380, 0, 20)))); };
  const other = (wavelength, y) => place('pulsedlaser', -52, { beamMode: 'line', wavelength, pulseWidthFs: 50, avgPowerW: 1 }, y);
  // A picker makes the two parts alternate: their trains are in step, which is all that is said.
  for (const order of [beams => beams, beams => [...beams].reverse()]) {
    assert.equal(label([picker(60), late(1)], order), 'synced · gates not compared');
    assert.equal(label([picker(60, { aperture: 12 }), late(1), other(700, -8)], order), 'synced · gates not compared');
  }
  assert.match(label([picker(60), late(0.1)]), /^delayed .* · gates not compared$/);
  // One train with a gate, or none: every pulse of it has one of the other beside it.
  assert.equal(label([picker(60, { aperture: 12 }), other(700, -8)]), 'synced');
  assert.equal(label([other(700, -8)]), 'synced');
});

test('a probe beside a mirror reads one beam once, and a late part of it late (Andrea and the review agent, #363)', () => {
  const C = 299.792458, reads = (x, y, radius) => probeBeamsAt(x, y, radius).map(beam => [+(beam.arrivalNs * C).toFixed(3), +beam.power.toFixed(6)]).sort((a, b) => a[0] - b[0]);
  for (const side of [1, -1]) {
    const bench = (y, optic) => traceScene([Object.assign(pulsed(), { y: 0.15 * side }), ...(y === null ? [] : [place('delayline', 70, { delayMm: 10, aperture: 12 }, y * side)]), optic], []);
    // Five rays cross this probe before the mirror and one after it.
    const flat = () => place('mirror', 200, { length: 60 }, 0, 45 * side);
    for (const [y, powers] of [[null, [0.24]], [6, [0.2, 0.04]], [-6, [0.04, 0.2]], [-10, [0.12, 0.12]]]) {
      bench(y, flat());
      const beams = reads(190, -8 * side, 5);
      assert.deepEqual(beams.map(([, power]) => power), powers, `delay at ${y}, side ${side}`);
      // The early part comes when the whole beam does without a delay, the late one 10 mm after.
      bench(null, flat());
      const [[alone]] = reads(190, -8 * side, 5);
      beams.forEach(([arrival], i) => close(arrival, alone + 10 * i, `delay at ${y}, side ${side}`, 2e-3));
    }
    // 30 crossings of 25 rays: the time is that of all crossings, as without a delay.
    for (const y of [null, 6, -6]) {
      bench(y, flat());
      assert.deepEqual(reads(196, -4 * side, 5).map(([arrival]) => arrival), y === null ? [200] : [200, 210], `twice, delay at ${y}, side ${side}`);
    }
    // A mirror far behind sends the light back through the delay line, past the probe: what the
    // rays meet there on their way back says nothing about their way out.
    for (const more of [[], [place('beamdump', 101, { aperture: 12 }, 14 * side)]]) {
      traceScene([Object.assign(pulsed(), { y: 0.15 * side }), place('delayline', 70, { delayMm: 10, aperture: 12 }, 6 * side), place('mirror', 300, { length: 60 }, 0, -2 * side), ...more], []);
      assert.deepEqual(reads(130, 0, 5).map(([arrival]) => arrival), [130, 140], `sent back, side ${side}, ${more.length} dumps`);
    }
    // Other probes at a flat, a curved and a steep mirror.
    for (const optic of [flat, () => place('cmirror', 200, {}, 0, 45 * side), () => place('mirror', 200, { length: 60 }, 0, 20 * side)]) {
      bench(null, optic());
      const whole = reads(196, 0, 9);
      assert.equal(whole.length, 1, `${optic().type}, whole`);
      bench(6, optic());
      const both = reads(196, 0, 9);
      assert.equal(both.length, 2, `${optic().type}, half late`);
      both.forEach(([arrival], i) => close(arrival, whole[0][0] + 10 * i, `${optic().type}, half late`, 0.02));
    }
  }
});

test('a probe at a corner or a small mirror reads one beam once, and a late half of it late (review agent, #363)', () => {
  // What a dichroic reflects is a route of its own, with a last digit of its own in the wavelength.
  const C = 299.792458, reads = (x, y) => probeBeamsAt(x, y, 5).filter(beam => beam.wl === 800).map(beam => +(beam.arrivalNs * C).toFixed(3)).sort((a, b) => a - b);
  // Half of the beam meets the two mirrors of a corner in one order, half in the other.
  const mirrors = kind => [place(kind, 220, { length: 60, ...(kind === 'dichroic' ? { dtype: 'longpass', cutoff: 900 } : {}) }, 21.2, 45), place('mirror', 220, { length: 60 }, -21.2, -45)];
  const benches = { retroreflector: () => [place('retroreflector', 220)], 'two mirrors': () => mirrors('mirror'), 'a dichroic and a mirror': () => mirrors('dichroic'),
    // The other half passes beside it, and crosses the reflected light.
    'a mirror in half of the beam': () => [place('mirror', 200, { length: 30 }, 12, 45)], 'a small mirror': () => [place('mirror', 200, { length: 5 }, 0, 45)] };
  for (const side of [1, -1]) for (const [name, optics] of Object.entries(benches)) {
    const bench = late => traceScene([Object.assign(pulsed(), { y: 0.15 * side }), ...(late ? [place('delayline', 70, { delayMm: 10, aperture: 12 }, 6 * side)] : []), ...optics()], []);
    const wrong = [];
    bench(false);
    for (let x = 180; x <= 250; x += 2) for (let y = -16; y <= 16; y += 2) if (reads(x, y).length > 1) wrong.push([x, y, ...reads(x, y)]);
    assert.deepEqual(wrong, [], `${name}, side ${side}`);
  }
  // With half of the pulse late, the same place reads it when the whole beam comes, and 10 mm after.
  for (const side of [1, -1]) for (const [name, x, y] of [['retroreflector', 212, -8], ['retroreflector', 218, 6], ['retroreflector', 218, -6], ['two mirrors', 232, -8], ['two mirrors', 240, 6], ['two mirrors', 240, -6],
    // Here the light on its way back meets that on its way out.
    ['retroreflector', 212, 6], ['two mirrors', 232, 6]]) {
    const bench = late => traceScene([Object.assign(pulsed(), { y: 0.15 * side }), ...(late ? [place('delayline', 70, { delayMm: 10, aperture: 12 }, 6 * side)] : []), ...benches[name]()], []);
    bench(false);
    const [alone] = reads(x, y * side);
    bench(true);
    const both = reads(x, y * side);
    assert.equal(both.length, 2, `${name} at ${y}, half late, side ${side}`);
    both.forEach((arrival, i) => close(arrival, alone + 10 * i, `${name} at ${y}, half late, side ${side}`, 2e-3));
  }
});

test('a real delay stays where a lens crosses the light, and where a mirror sends some of it back (Andrea, #366 and #367)', () => {
  const C = 299.792458, reads = (x, y, radius) => probeBeamsAt(x, y, radius).filter(beam => beam.wl === 800).map(beam => [+(beam.arrivalNs * C).toFixed(3), +beam.power.toFixed(2)]).sort((a, b) => a[0] - b[0]);
  const mirror = (x, y, rot, length = 60) => place('mirror', x, { length }, y, rot);
  for (const side of [1, -1]) {
    const beam = (beamWidth = 10, y = 0.15) => Object.assign(pulsed({ beamWidth }), { y: y * side });
    // The two halves meet at the focus at 56 degrees, and no mirror is there.
    for (const late of [false, true]) {
      const focused = [beam(24, 0), ...(late ? [place('delayline', 70, { delayMm: 10, aperture: 16 }, 8 * side)] : []), place('beamdump', 130, { aperture: 14 }), place('lens', 250, { f: 15, dia: 40 })];
      const expected = late ? [[268.066, 0.2], [278.066, 0.2]] : [[268.066, 0.4]];
      traceScene(focused, []);
      assert.deepEqual(reads(265, 0, 5), expected, `focus, late ${late}, side ${side}`);
      assert.deepEqual(arriving(focused, place('crystal', 265, { convert: 'shg', aperture: 80 })).map(({ opl, power }) => [+opl.toFixed(3), +power.toFixed(2)]).sort((a, b) => a[0] - b[0]), expected, `crystal at the focus, late ${late}, side ${side}`);
    }
    // Two mirrors send half of the beam on a way that is 20 mm longer. A third one, behind the
    // probe, sends light back to them.
    const longer = [mirror(105, 5 * side, -45 * side, 14), mirror(130, 50 * side, -45 * side, 90)];
    for (const third of [[], [mirror(400, 10 * side, -7 * side)]]) {
      traceScene([beam(), ...longer, ...third], []);
      assert.deepEqual(reads(200, 10 * side, 16), [[200, 0.48], [220, 0.52]], `longer way, ${third.length} mirrors behind, side ${side}`);
    }
    // All pass the first mirror and half the delay line; the far mirror sends all of them back
    // to the first, or only the late ones, or none.
    for (const delayMm of [0, 10]) for (const x of [null, 200, 230]) {
      traceScene([beam(), mirror(200, 0, 45 * side), place('delayline', 206, { delayMm, aperture: 12 }, -50 * side, 90 * side), ...(x === null ? [] : [mirror(x, -300 * side, 88 * side)])], []);
      assert.deepEqual(reads(200, -100 * side, 5), delayMm ? [[300, 0.48], [310, 0.48]] : [[300, 0.96]], `far mirror at ${x}, ${delayMm} mm, side ${side}`);
    }
    // Only the light that is not late comes back through the delay line, past the probe.
    traceScene([beam(), place('delayline', 70, { delayMm: 10, aperture: 12 }, 6 * side), mirror(300, -5 * side, -2 * side, 9)], []);
    assert.deepEqual(reads(130, 0, 5), [[130, 0.48], [140, 0.48]], `half sent back, side ${side}`);
    // One ray of it comes back through the probe.
    const back = late => { traceScene([beam(7.35), place('delayline', 70.3, { delayMm: late, aperture: 30 }, 14.7 * side), mirror(285.1, -5.7 * side, -2.8 * side, 11.3)], []); return reads(105.18, 5.76 * side, 8.45); };
    const [[alone]] = back(0);
    assert.deepEqual(back(1).map(([, power]) => power), [0.36, 0.56], `one ray back, side ${side}`);
    back(1).forEach(([arrival], i) => close(arrival, alone + i, `one ray back, side ${side}`, 2e-3));
  }
});

test('a second visit to a mirror takes back no delay, and a mirror across the beam tells none (Andrea, #367)', () => {
  const C = 299.792458, beams = (x, y, radius = 5) => probeBeamsAt(x, y, radius).map(beam => [beam.wl, +(beam.arrivalNs * C).toFixed(3), +beam.power.toFixed(2)]).sort((a, b) => a[1] - b[1]);
  const mirror = (x, y, rot, length) => place('mirror', x, { length }, y, rot), verdict = (x, y) => probeTimingLabel(probeTimingSummary(probeBeamsAt(x, y, 5)));
  for (const side of [1, -1]) {
    // The light meets A, then B, and half of it the delay line. Only a long A is met again, behind the probe.
    for (const length of [60, 120]) for (const delayMm of [0, 10]) {
      traceScene([Object.assign(pulsed(), { y: 0.15 * side }), mirror(200, 0, -6 * side, length), mirror(4, 42 * side, -6 * side, 30), place('delayline', 60, { delayMm, aperture: 40 }, 62 * side)], []);
      assert.deepEqual(beams(100, 42 * side), delayMm ? [[800, 496.449, 0.48], [800, 506.449, 0.48]] : [[800, 496.449, 0.96]], `A of ${length} mm, ${delayMm} mm, side ${side}`);
    }
    // One half passes at 202 mm, the other comes across it by a mirror at 218 mm: at 210 mm, the mean, there is nothing.
    for (const filter of [[], [place('filter', 196, { ftype: 'nd', trans: 1, length: 20 }, -6 * side, -45 * side)]]) for (const other of [[], [Object.assign(pulsed({ beamMode: 'line', wavelength: 1030 }), { x: 464, y: -8 * side, rot: 180 })]]) {
      const name = `${filter.length} filter, ${other.length} partner, side ${side}`;
      traceScene([Object.assign(pulsed({ beamWidth: 24 }), { y: 0 }), place('beamdump', 130, { aperture: 14 }), mirror(200, 10 * side, 45 * side, 14), ...filter, ...other], []);
      assert.match(verdict(202, -8 * side), /^delay not told: a mirror/, name);
      assert.deepEqual(probeBeamsAt(202, -8 * side, 5).map(beam => [beam.wl, beam.arrivalUntold === true]), [[800, true], ...other.map(() => [1030, false])], name);
    }
    // The whole beam at the same mirror is one beam, before and after it, and can be compared.
    traceScene([Object.assign(pulsed(), { y: 0.15 * side }), mirror(200, 0, 45 * side, 60)], []);
    assert.ok(probeBeamsAt(196, -4 * side, 5).every(beam => !beam.arrivalUntold), `whole beam, side ${side}`);
  }
  // Unlike rays that a lens or a curved mirror brings together, those that a mirror turns part at once.
  const fan = (turns, met) => turns.map((turn, place) => ({ place, d: { x: Math.cos(turn), y: Math.sin(turn) }, met: met(place) }));
  const half = i => (i < 3 ? '/a:w' : '/m:w<');
  assert.equal(turnedApart(fan([0, 0, 0, 1.5, 1.5, 1.5], half)), true);
  assert.equal(turnedApart(fan([0, 0, 0, 0, 0, 0], half)), false);
  assert.equal(turnedApart(fan([-0.5, -0.3, -0.1, 0.1, 0.3, 0.5], half)), false);
  assert.equal(turnedApart(fan([0, 0, 0, 1.5, 1.5, 1.5], i => (i < 3 ? '/a:w' : '/b:w'))), false);
  assert.equal(turnedApart([]), false);
});

test('splitArrivals: a step stands where rays met different things, and nowhere else', () => {
  // `late(i)` is the delay of ray i; rays with another delay met something else.
  const rays = (n, path, late = () => 0, met = late) => Array.from({ length: n }, (_, i) => ({ place: i, path: path(i, (i - (n - 1) / 2) / ((n - 1) / 2)) + late(i), weight: 1, met: String(met(i)) }));
  const split = (list, apartMm = 0.015) => splitArrivals(list, { apartMm }), from = (at, mm) => i => (i >= at ? mm : 0);
  const smooth = { flat: () => 0, tilt: i => 2.5 * i, focus: (i, x) => 5 * x * x, coma: (i, x) => 3 * x ** 3, spherical: (i, x) => 8 * x ** 4 - 5 * x * x, axicon: (i, x) => 6 * Math.abs(x), 'steep edge': (i, x) => -20 * Math.sqrt(1.02 - x * x), noise: i => 1e-9 * ((i * 7919) % 13) };
  const sorted = parts => (parts || []).map(part => [...part.rays].sort((a, b) => a - b).join()).sort();
  for (const [name, path] of Object.entries(smooth)) for (const n of [5, 6, 7, 9, 19, 25, 48]) {
    // However steep, one beam: also where a ray of it met something that delays nothing.
    assert.equal(split(rays(n, path)), null, `${name}, ${n} rays`);
    if (name !== 'steep edge' && name !== 'axicon' && n >= 19) for (let at = 1; at < n; at++) assert.equal(split(rays(n, path, () => 0, from(at, 1))), null, `${name}, ${n} rays, an edge at ${at}`);
  }
  // Any two steps, on any beam, from either side and up to the outermost rays.
  for (const [name, path] of Object.entries({ flat: () => 0, tilt: i => 0.3 * i, curve: i => 0.002 * (i - 12) ** 2, coma: i => 0.0004 * (i - 12) ** 3 })) {
    for (const [a, b] of [[1, 1], [1, 10], [10, 1], [5, -5], [5, -3], [2, 2.5]]) for (let i = 1; i < 25; i++) for (let j = i + 1; j < 25; j++) {
      const late = k => from(i, a)(k) + from(j, b)(k), list = rays(25, path, late, k => (k >= i) + 2 * (k >= j)), text = `${name}: ${a} from ${i}, ${b} from ${j}`;
      const found = split(list), expected = new Map();
      list.forEach((_, k) => expected.set(late(k), [...(expected.get(late(k)) || []), k]));
      assert.deepEqual(sorted(found), [...expected.values()].map(part => part.join()).sort(), text);
      assert.deepEqual(sorted(split(list.map(ray => ({ ...ray, place: 24 - ray.place })))), sorted(found), `${text}, mirrored`);
      const mean = list.reduce((sum, ray, k) => sum + ray.path - late(k), 0) / 25;
      for (const part of found) close(part.path, mean + late(part.rays[0]), text, 0.02);
    }
  }
  // Steps from every ray to the next, as long as three pairs show the beam without one.
  assert.deepEqual(split(rays(12, () => 0, i => Math.max(0, i - 4))).map(part => part.path), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(split(rays(12, () => 0, i => Math.max(0, i - 2))), null);
  // One ray left on the far side of a wide gap.
  const missing = (list, first, last) => list.filter(ray => ray.place < first || ray.place > last);
  for (const [first, last] of [[1, 16], [1, 8], [5, 12], [16, 23]]) {
    for (const name of ['focus', 'coma']) assert.equal(split(missing(rays(25, smooth[name], () => 0, from(first, 1)), first, last)), null, `${name}, ${first} to ${last} missing`);
    assert.equal(split(missing(rays(25, () => 0, from(first, 40)), first, last)).length, 2, `delayed beside ${first} to ${last}`);
  }
  // Light that passes beside a lens: a step at an angle, which could hide a delay.
  const cone = (late, parted) => rays(12, () => 0, late, i => i > 5).map(ray => {
    const slope = (ray.place - 5.5) * 0.02 + (parted && ray.place > 5 ? 0.4 : 0), x = 100, y = slope * x, long = Math.hypot(x, y);
    return { ...ray, path: long + ray.path, at: { x, y }, d: { x: x / long, y: y / long }, index: 1 };
  });
  assert.equal(split(cone(() => 0, false)), null, 'a cone on a plane');
  assert.equal(split(cone(() => 0, true)), null, 'a cone in two halves');
  assert.equal(split(cone(from(6, 5), false)).length, 2, 'a cone, half of it late');
  assert.equal(split(cone(from(6, 5), true)), null, 'a delay that the angle could hide');
  // Too few rays, rays without a place or two in one place, no length: nothing to tell by.
  const half = () => rays(9, () => 0, from(5, 5));
  assert.equal(split(half()).length, 2);
  assert.equal(split(rays(4, () => 0, from(2, 5))), null);
  assert.equal(split(half().map(ray => ({ ...ray, place: null }))), null);
  assert.equal(split(half().map(ray => ({ ...ray, place: ray.place % 5 }))), null);
  assert.equal(split(half().map(ray => ({ ...ray, path: ray.place > 4 ? NaN : 0 }))), null);
  assert.equal(split(half(), 0), null);
  assert.equal(split(half().map(ray => ({ ...ray, met: '' }))), null, 'one way for all: no step');
  // Rays that carry no power still have an arrival.
  assert.ok(split(half().map(ray => ({ ...ray, weight: 0 }))).every(part => Number.isFinite(part.path)));
});
