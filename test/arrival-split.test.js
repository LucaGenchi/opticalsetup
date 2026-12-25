// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// A pulse of which one part is delayed arrives twice, also where nothing in the
// way of its rays names that: a probe record is one arrival, never the mean of two.

import test from 'node:test';
import assert from 'node:assert/strict';
import '../sketch/js/detector-instruments.js';
import '../sketch/js/etalon.js';
import '../sketch/js/vipa.js';
import { splitArrivals } from '../sketch/js/arrival-split.js';
import { createElement, newSampleChannel, registry } from '../sketch/js/elements.js';
import { detectorReading, fiberReading, mixReading, opaReading, specimenIncidentBeams, specimenTimingReading, traceScene } from '../sketch/js/raytrace.js';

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

test('delays that overlap at the edge of a beam are measured from the rays none of them delays (Andrea, #363)', () => {
  const partner = late => [place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392 - late, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45)];
  const front = place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 24, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1 }), line = (delayMm, x, y, aperture = 12) => place('delayline', x, { delayMm, aperture }, y);
  // 22 rays that nothing delays, then one ray 1 mm late and two 2 mm late.
  for (const side of [1, -1]) {
    const bench = [front, line(1, 150, 15.5 * side), line(1, 240, 16.5 * side)];
    assert.deepEqual(arriving(bench, crystal()).map(beam => +beam.opl.toFixed(6)).sort((a, b) => a - b), [400, 401, 402], `at ${side}`);
    for (const [late, share] of [[0, 0.88], [1, 0.04], [2, 0.08]]) close(reads([...bench, ...partner(late), crystal()], 430, 470), 0.2 * (1 + share), `a partner ${late} mm late, at ${side}`, 1e-6);
  }
  // Rays beside a metalens are few: here six, of which two are late.
  const beside = [{ ...pulsed({ beamWidth: 16 }), y: 0.086 }, place('metalens', 60, { designWavelength: 800, f: 1e4, focusEff: 100 })], middle = [150, 1.45, 12];
  const [late, blocked] = [line(5, middle[0], middle[1], middle[2]), place('beamdump', middle[0], { aperture: middle[2] }, middle[1])].map(optic => reads([...beside, optic, ...partner(0), crystal()], 430, 470));
  close(late, blocked, 'the early part mixes as if the late one were blocked', 1e-4);
  assert.ok(late > 0.4, 'and it does mix');
  // Four delay lines, ending one ray after the other: more steps in a row than a search alone follows.
  const stairs = [front, ...[0, 1, 2, 3].map(i => line(2 ** i, 100 + 40 * i, 6.5 + i))];
  assert.deepEqual(arriving(stairs, crystal()).map(beam => +beam.opl.toFixed(6)).sort((a, b) => a - b), [400, 401, 403, 407, 415]);
});

test('the two faces of a VIPA send a pulse back as two arrivals (Andrea, #364)', () => {
  // At normal incidence the coated front reflects 18 rays, and the output face the 7 that
  // came in through the window, two plate thicknesses (2.83024 mm) later.
  const front = { ...pulsed(), x: 0, y: 0 }, vipa = place('vipa', 200, { tilt: 0 }), at = () => ({ ...crystal(), x: 100 });
  const [early, late, ...more] = arriving([front, vipa], at()).map(beam => beam.opl).filter(opl => opl > 100).sort((a, b) => a - b);
  assert.equal(more.length, 0);
  close(late - early, 2 * 2.83024, 'the way through the plate and back', 1e-4);
  // A 1030 nm pulse joins them on their way back, and the mixed light is sent aside.
  const mixed = opl => {
    const end = place('detector', 60, { aperture: 60 }, 80, 90), partner = place('pulsedlaser', 150, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -2 - opl, 90);
    traceScene([front, vipa, partner, place('dichroic', 150, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, 45), at(), place('dichroic', 60, { dtype: 'longpass', cutoff: 600, length: 80 }, 0, 45), end], []);
    return detectorReading(end.id)?.signal ?? 0;
  };
  close(mixed(early), 0.2 * (0.72 * 0.999 + 1), 'timed to the front face, which reflects 99.9 %', 1e-6);
  close(mixed(late), 0.2 * (0.24696 + 1), 'timed to the output face', 1e-5);
  close(mixed((18 * early + 7 * late) / 25), 0, 'between them, where nothing arrives');
});

test('surfaces of one element that the tracer does not tell apart are one surface (Andrea, #364)', () => {
  // Where a step can stand is read from which surfaces the rays met, so two that lie apart
  // need a `topologyKey` each. The two lenses of a telescope are ideal and delay nothing.
  const told = [];
  for (const [type, definition] of Object.entries(registry)) {
    const variants = [{}, ...(definition.params || []).flatMap(param => (param.type === 'checkbox' ? [{ [param.key]: !param.def }]
      : (param.options || []).map(option => ({ [param.key]: Array.isArray(option) ? option[0] : option?.value ?? option }))))];
    for (const variant of variants) {
      const el = createElement(type, 0, 0);
      Object.assign(el.params, variant);
      const live = (definition.surfaces?.(el) || []).filter(({ kind }) => kind !== 'absorb');
      for (const same of Map.groupBy(live, ({ kind, data }) => `${kind}:${data?.topologyKey || ''}`).values()) {
        const ends = ({ x1, y1, x2, y2 }) => [[x1, y1], [x2, y2]], touch = (a, b) => ends(a).some(p => ends(b).some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6));
        const line = (a, b) => ends(b).every(([x, y]) => Math.abs((a.x2 - a.x1) * (y - a.y1) - (a.y2 - a.y1) * (x - a.x1)) < 1e-6);
        const joined = [same[0]];
        for (const next of joined) joined.push(...same.filter(one => !joined.includes(one) && (touch(next, one) || line(next, one))));
        if (joined.length < same.length && !told.includes(type)) told.push(type);
      }
    }
  }
  assert.deepEqual(told, ['telescope']);
});

test('a fiber tells two arrivals whichever ray comes first, and a capillary behind it one from two (Andrea, #363)', () => {
  const fiber = { id: 'f1', kind: 'fiber', pts: [{ x: 260, y: 0 }, { x: 320, y: 0 }], width: 4, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  const front = place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1 }), lens = place('lens', 200, { f: 60, dia: 30 });
  // One half is stretched and late, and it holds the first ray or the last one.
  for (const y of [6, -6]) for (const fibers of [[], [fiber]]) {
    const bench = [front, place('pulsecompressor', 60, { gddFs2: 20000, aperture: 12 }, y), place('delayline', 150, { delayMm: 0.1, aperture: 12 }, y), lens, ...second()];
    close(reads([...bench, crystal()], 430, 470, fibers), 0.6, `at ${y}, ${fibers.length} fibers`, 1e-6);
  }
  // 10 um late is one pulse of 50 fs, wherever a common delay puts it.
  const wide = (id, from, to, params) => ({ id, kind: 'fiber', pts: [{ x: from, y: 0 }, { x: to, y: 0 }], width: 20, propagate: true, inputNA: 0.9, lossDbPerM: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 }, ...params });
  for (const common of [0.489, 0.495, 0.501]) for (const [delayMm, state] of [[0.01, 'field'], [0.02, 'linearOnly']]) {
    traceScene([place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 2, wavelength: 800, pulseWidthFs: 50, avgPowerW: 0.01, repRateMHz: 0.001 }),
      place('delayline', 30, { delayMm: common, aperture: 6 }), place('delayline', 60, { delayMm, aperture: 4 }, 2.04)],
    [wide('p', 100, 199), wide('one', 200, 300, { fiberModel: 'argon', lengthM: 1, lossModel: 'manual', lossDbPerM: 0, width: 40 })]);
    assert.equal(fiberReading('one').state, state, `${delayMm} mm late beside ${common} mm`);
  }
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

test('splitArrivals: a step is told from a tilt, a curve, a kink and noise', () => {
  const rays = (n, path, weight = () => 1) => Array.from({ length: n }, (_, i) => ({ place: i, path: path(i, (i - (n - 1) / 2) / ((n - 1) / 2)), weight: weight(i) }));
  const split = (list, apartMm = 0.015) => splitArrivals(list, { apartMm });
  const smooth = { tilt: i => 2.5 * i, focus: (i, x) => 5 * x * x, coma: (i, x) => 3 * x ** 3, spherical: (i, x) => 8 * x ** 4 - 5 * x * x, axicon: (i, x) => 6 * Math.abs(x), 'steep edge': (i, x) => -20 * Math.sqrt(1.02 - x * x), noise: i => 1e-9 * ((i * 7919) % 13) };
  for (const n of [5, 6, 7, 9, 19, 25, 48]) {
    for (const [name, path] of Object.entries(smooth)) {
      assert.equal(split(rays(n, path)), null, `${name}, ${n} rays`);
      for (const at of [Math.ceil(n / 2), n - 1, 1]) {
        if (n < 9 || name === 'steep edge' || (n < 19 && name === 'spherical')) continue;
        const parts = split(rays(n, (i, x) => path(i, x) + (i >= at ? 40 : 0)));
        assert.equal(parts?.length, 2, `${name}, ${n} rays, delayed from ${at}`);
        assert.deepEqual(parts.map(part => part.rays.length), [at, n - at]);
        close(parts[1].path - parts[0].path, 40, `${name}, ${n} rays, delayed from ${at}`, 10);
      }
    }
  }
  // The middle delayed: the two sides are one arrival.
  const middle = split(rays(9, i => (i > 2 && i < 6 ? 5 : 0)));
  assert.deepEqual(middle.map(part => part.rays), [[0, 1, 2, 6, 7, 8], [3, 4, 5]]);
  assert.deepEqual(split(rays(9, i => (i === 4 ? 5 : 0))).map(part => part.rays.length), [8, 1]);
  // Steps from ray to ray do not count into each other's height (Andrea, #363).
  assert.deepEqual(split(rays(25, i => (i > 12 ? 11 : i > 11 ? 1 : 0))).map(part => [part.rays.length, +part.path.toFixed(9)]), [[12, 0], [1, 1], [12, 11]]);
  // One ray left on the far side of a wide gap: its slope is another without any step.
  const missing = (n, path, from, to) => rays(n, path).filter(ray => ray.place < from || ray.place > to);
  for (const path of [(i, x) => 5 * x * x, (i, x) => 3 * x ** 3, (i, x) => 8 * x ** 4 - 5 * x * x]) {
    for (const [from, to] of [[1, 16], [1, 8], [5, 12], [16, 23]]) assert.equal(split(missing(25, path, from, to)), null, `${path}, ${from} to ${to} missing`);
  }
  assert.equal(split(missing(25, i => (i > 0 ? 40 : 0), 1, 16)).length, 2, 'a real delay beside the gap');
  // One ray between two delays, and light that passes beside a lens: a step at an angle.
  assert.deepEqual(split(rays(12, i => (i > 6 ? 9.5 : i > 5 ? 4.3 : 0))).map(part => part.rays.length), [6, 1, 5]);
  const cone = (extra, parted) => rays(12, i => extra(i)).map(ray => {
    const slope = (ray.place - 5.5) * 0.02 + (parted && ray.place > 5 ? 0.4 : 0), x = 100, y = slope * x, long = Math.hypot(x, y);
    return { ...ray, path: long + ray.path, at: { x, y }, d: { x: x / long, y: y / long }, index: 1 };
  });
  assert.equal(split(cone(() => 0, false)), null, 'a cone on a plane');
  assert.equal(split(cone(() => 0, true)), null, 'a cone in two halves');
  assert.equal(split(cone(i => (i > 5 ? 5 : 0), false)).length, 2, 'a cone, half of it late');
  assert.equal(split(cone(i => (i > 5 ? 5 : 0), true)), null, 'a delay that the angle could hide');
  // What the rays met tells where a step can stand: only between two that met different things.
  const met = (list, of) => list.map(ray => ({ ...ray, met: of(ray.place) })), late = i => (i > 21 ? 1 : 0) + (i > 22 ? 1 : 0);
  assert.deepEqual(split(met(rays(25, late), i => `${late(i)}`)).map(part => [part.rays.length, +part.path.toFixed(9)]), [[22, 0], [1, 1], [2, 2]]);
  assert.equal(split(met(rays(25, i => (i > 12 ? 40 : 0)), () => 'the same')), null, 'nothing that only one half met');
  assert.equal(split(met(rays(25, i => 0.3 * i * i), i => `${i > 12}`)), null, 'different ways, no delay');
  assert.equal(split(met(rays(25, i => (i > 12 ? 40 : 0)), () => undefined)).length, 2, 'not known: told by the paths alone');
  // Too few rays, rays without a place or two in one place: nothing to tell by.
  assert.equal(split(rays(4, i => (i > 1 ? 5 : 0))), null);
  assert.equal(split(rays(9, i => (i > 4 ? 5 : 0)).map(ray => ({ ...ray, place: null }))), null);
  assert.equal(split(rays(9, i => (i > 4 ? 5 : 0)).map(ray => ({ ...ray, place: ray.place % 5 }))), null);
  assert.equal(split(rays(9, i => (i > 4 ? NaN : 0))), null);
  assert.equal(split(rays(9, i => (i > 4 ? 5 : 0)), 0), null);
  // Rays that carry no power still have an arrival.
  assert.ok(split(rays(9, i => (i > 4 ? 5 : 0), () => 0)).every(part => Number.isFinite(part.path)));
});
