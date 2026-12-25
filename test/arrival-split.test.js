// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// A pulse of which one part is delayed arrives twice, also where nothing in the
// way of its rays names that: a probe record is one arrival, never the mean of two.

import test from 'node:test';
import assert from 'node:assert/strict';
import '../sketch/js/detector-instruments.js';
import { splitArrivals } from '../sketch/js/arrival-split.js';
import { createElement, newSampleChannel } from '../sketch/js/elements.js';
import { probeTimingLabel, probeTimingSummary } from '../sketch/js/probe.js';
import { detectorReading, mixReading, opaReading, probeBeamsAt, specimenIncidentBeams, specimenTimingReading, traceScene, weakLightShortfallFromLastTrace } from '../sketch/js/raytrace.js';

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  el.rot = rot;
  Object.assign(el.params, params);
  return el;
};
const close = (actual, expected, message, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual}, expected ${expected}`);
const pulsed = (params = {}) => place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1, ...params }, 0.15);
// A 1030 nm beam as wide as the pulse joins it at a dichroic: steady, or in pulses of the
// same train that come `late` after the early part of it.
const joining = () => place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45);
const second = () => [place('cwlaser', 340, { beamMode: 'beam', beamWidth: 10, wavelength: 1030, avgPowerW: 1 }, -200, 90), joining()];
const partner = (late = 0, beamWidth = 10) => [place('pulsedlaser', 340, { beamMode: 'beam', beamWidth, wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392 - late, 90), joining()];
// The same as a thin line, for light that a fiber has put on the axis.
const line1030 = () => [place('cwlaser', 340, { beamMode: 'line', wavelength: 1030, avgPowerW: 1 }, -200, 90), joining()];
// Two beams mix as far as they overlap in space, and either part of a pulse is a beam of its
// own there. What it makes is told from a bench on which the rest of the pulse is blocked.
const dump = (y, x = 150) => place('beamdump', x, { aperture: 12 }, y);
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
  // Steady light is there for both, and each makes what it makes alone.
  const made = reads([...bench, crystal()], 430, 470), alone = [6, -6].map(y => reads([pulsed(), dump(y), ...second(), crystal()], 430, 470));
  assert.ok(alone.every(power => power > 0.19), `${alone}`);
  close(made, alone[0] + alone[1], 'sum frequency');
  close(reads([...bench, crystal()], 730, 870) + reads([...bench, crystal()], 960, 1100) + made, 2, 'in all');
});

test('half of a pulse that a metalens has split into colours is two arrivals of each colour', () => {
  for (const [name, optics, blocked] of [['glass', [metalens(230), glass(280)], y => [metalens(230), glass(280), dump(y, 320)]], ['delay line', [metalens(100), half()], y => [metalens(100), half(), dump(y, 200)]]]) {
    const bench = [pulsed(), ...optics, ...second()], beams = arriving(bench, crystal());
    const colours = Map.groupBy(beams, beam => beam.wl);
    assert.equal(colours.size, 5, name);
    for (const [wl, both] of colours) {
      assert.equal(both.length, 2, `${name}, ${wl}`);
      close(Math.min(...both.map(beam => beam.opl)), 400, `${name}, ${wl}: early`, 0.02);
      close(Math.max(...both.map(beam => beam.opl)), 410.1, `${name}, ${wl}: late`, 0.15);
    }
    const alone = [6, -6].map(y => reads([pulsed(), ...blocked(y), ...second(), crystal()], 430, 470));
    assert.ok(alone.every(power => power > 0.18), `${name}: ${alone}`);
    close(reads([...bench, crystal()], 430, 470), alone[0] + alone[1], `${name}: sum frequency`, 1e-6);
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

test('a tilted crystal or specimen gives what an upright one does, at every arrival', () => {
  const C = 299.792458, tilts = [0, 5, 25, -25];
  const specimen = rot => place('sample', 200, { aperture: 60, activeThickness: 1, specimenType: 'nonlinear', transmission: 1, channels: [{ ...newSampleChannel('shg'), eff: 0.2 }] }, 0, 90 + rot);
  const read = (rot, optics, when, make) => reads([pulsed(), ...optics, ...partner(when), make ? make(rot) : crystal(0.2, rot)], 430, 470);
  for (const [name, make] of [['crystal', null], ['specimen', rot => Object.assign(specimen(rot), { x: 400 })]]) {
    // Each part alone, and nothing between them.
    const alone = [read(0, [dump(6)], 0, make), read(0, [half(1), dump(-6, 200)], 1, make)];
    assert.ok(alone.every(power => power > 0.01), `${name}: ${alone}`);
    for (const rot of tilts) [...alone, 0].forEach((made, i) => close(read(rot, [half(1)], [0, 1, 0.5][i], make), made, `${name} at ${rot}, partner ${[0, 1, 0.5][i]} mm late`, 1e-6));
  }
  // What it makes there is as late as the part that made it, also in a second crystal.
  const steady = [Object.assign(second()[0], { x: 140 }), Object.assign(joining(), { x: 140 })], only = place('filter', 235, { ftype: 'bandpass', center: 450, band: 40, length: 120 });
  for (const [name, make] of [['crystal', rot => Object.assign(crystal(0.2, rot), { x: 200 })], ['specimen', specimen]]) {
    const bench = rot => [pulsed(), half(1, 70), ...steady, make(rot), only];
    const made = tilts.map(rot => {
      const at = crystal();
      traceScene([...bench(rot), at], []);
      return specimenIncidentBeams(at.id).map(beam => +(beam.opl + (beam.pulse.phaseNs || 0) * C).toFixed(6)).sort((a, b) => a - b);
    });
    assert.deepEqual(made[0], [400, 401], name);
    for (const arrivals of made) assert.deepEqual(arrivals, made[0], name);
    const later = (rot, when) => reads([...bench(rot), ...partner(when), crystal()], 303, 323), upright = [0, 1, 0.5].map(when => later(0, when));
    assert.ok(upright[0] > 0.1 && upright[1] > 0.1 && upright[2] === 0, `${name}: ${upright}`);
    for (const rot of tilts) [0, 1, 0.5].forEach((when, i) => close(later(rot, when), upright[i], `${name} at ${rot}, then ${when} mm late`, 1e-6));
  }
  // The same for a pulse in one part: 2 ps long, half of it 0.3 mm late, with a short partner
  // in the middle (Andrea, #363); and for a partner at half the rate in coherent Raman.
  const single = (rot, make, front, joined, wl) => {
    const at = Object.assign(crystal(0), { x: 460 });
    traceScene([...front, ...joined, make(rot), at], []);
    return specimenIncidentBeams(at.id).filter(beam => Math.abs(beam.wl - wl) < 8).map(beam => +(beam.opl - 60 + (beam.pulse.phaseNs || 0) * C).toFixed(6));
  };
  const cars = rot => place('sample', 400, { aperture: 60, activeThickness: 1, specimenType: 'nonlinear', transmission: 1, channels: [{ ...newSampleChannel('cars'), eff: 0.2 }] }, 0, 90 + rot);
  for (const rot of tilts) {
    for (const make of [turn => crystal(0.2, turn), turn => Object.assign(specimen(turn), { x: 400 })]) {
      const [made, ...more] = single(rot, make, [pulsed({ pulseWidthFs: 2000 }), half(0.3)], partner(0.15), 450);
      close(made, 400.15, `short partner at ${rot}`, 1e-4);
      assert.equal(more.length, 0);
    }
    const slower = partner();
    slower[0].params.repRateMHz = 40;
    assert.deepEqual(single(rot, cars, [pulsed()], slower, 654), [400], `Raman light at ${rot}`);
  }
  // The light that a pulse has made runs beside it, and mixes with it in a tilted crystal.
  const both = rot => reads([pulsed(), half(1, 70), ...steady, Object.assign(crystal(), { x: 200 }), Object.assign(crystal(0.2, rot), { x: 350 })], 283, 293);
  assert.ok(both(0) > 0.2);
  for (const rot of tilts) close(both(rot), both(0), `288 nm at ${rot}`, 1e-6);
});

test('light made in a tilted crystal runs beside the pulse that made it, also where nothing is late', () => {
  const C = 299.792458, arrivals = (at, wl) => specimenIncidentBeams(at.id).filter(beam => Math.abs(beam.wl - wl) < 1).map(beam => beam.opl + (beam.pulse.phaseNs || 0) * C);
  const steady = [Object.assign(second()[0], { x: 140 }), Object.assign(joining(), { x: 140 })], first = rot => Object.assign(crystal(0.2, rot), { x: 200 });
  // Half of the light is blocked behind the crystal: what is left of either colour still meets.
  const made = [0, 25, -25].map(rot => {
    const next = Object.assign(crystal(), { x: 460 }), power = reads([pulsed(), ...steady, first(rot), dump(6, 230), next], 283, 293);
    for (const wl of [800, 450.27]) close(arrivals(next, wl)[0], 460, `${wl} nm at ${rot}`, 1e-6);
    return power;
  });
  assert.ok(made[0] > 0.1, `${made}`);
  for (const power of made) close(power, made[0], 'whatever the tilt', 1e-6);
  // A cone, of a lens or a fiber: early on one side and late on the other, and on time as a whole.
  const fiber = { id: 'f1', kind: 'fiber', pts: [{ x: 60, y: 0 }, { x: 110, y: 0 }], width: 20, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.03 }, out1: { mode: 'diverge', na: 0.03 } };
  for (const [name, optics, fibers] of [['lens', [place('lens', 60, { f: 100, dia: 40 })], []], ['fiber', [], [fiber]]]) for (const rot of [0, 35, -35]) {
    const next = Object.assign(crystal(), { x: 300 });
    traceScene([pulsed(), ...optics, ...steady, first(rot), next], fibers);
    close(arrivals(next, 450.27)[0], arrivals(next, 800)[0], `${name} at ${rot}`, 1e-3);
  }
  // Planning comes to an end: no crystal leaves its mixing out.
  for (const rot of [0, 38, -36]) {
    const next = Object.assign(crystal(0.3), { x: 450 });
    traceScene([pulsed({ beamWidth: 3 }), metalens(40), ...line1030(), crystal(0.2, rot), next], []);
    assert.equal(mixReading(next.id).state, 'mixing', `${rot}`);
  }
});

test('whichever beam is the pulsed one, light from a tilted element is on time (Andrea, #363)', () => {
  const C = 299.792458, arrivals = (at, wl) => specimenIncidentBeams(at.id).filter(beam => beam.pulse && Math.abs(beam.wl - wl) < 1).map(beam => +(beam.opl + (beam.pulse.phaseNs || 0) * C).toFixed(4)).sort((a, b) => a - b);
  const specimen = rot => place('sample', 200, { aperture: 60, activeThickness: 1, specimenType: 'nonlinear', transmission: 1, channels: [{ ...newSampleChannel('shg'), eff: 0.2 }] }, 0, 90 + rot);
  const steady = place('cwlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, avgPowerW: 1 }, 0.15), red = x => [place('pulsedlaser', x, { beamMode: 'beam', beamWidth: 10, wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -200, 90), Object.assign(joining(), { x: 140 })];
  const later = place('delayline', 146, { delayMm: 10, aperture: 12 }, -80, 90);
  for (const [name, make] of [['crystal', rot => Object.assign(crystal(0.2, rot), { x: 200 })], ['specimen', specimen]]) for (const rot of [0, 5, 25, -25]) {
    const next = () => Object.assign(crystal(), { x: 460 });
    let at = next();
    traceScene([steady, ...red(140), make(rot), at], []);
    assert.deepEqual([arrivals(at, 450.27), arrivals(at, 1030)], [[468], [468]], `${name} at ${rot}`);
    traceScene([steady, ...red(140.15), later, make(rot), at = next()], []);
    assert.deepEqual(arrivals(at, 450.27), [468, 478], `${name} at ${rot}, half of the pulse late`);
  }
  const power = (rot, ...more) => reads([steady, ...red(140), Object.assign(crystal(0.2, rot), { x: 200 }), ...more, Object.assign(crystal(), { x: 460 })], 303, 323);
  for (const more of [[], [dump(6, 230)]]) {
    assert.ok(power(0, ...more) > 0.1);
    for (const rot of [5, 25, -25]) close(power(rot, ...more), power(0, ...more), `313 nm at ${rot}, ${more.length} dumps`, 1e-6);
  }
});

test('a specimen times light made of two beams as a crystal does, however its rays came (Andrea, #363)', () => {
  // 2 ps long, half of it 0.3 mm late, and a short partner in the middle: made at 400.15 mm.
  const made = side => [Object.assign(pulsed({ pulseWidthFs: 2000 }), { y: 0.15 * side }), place('delayline', 60, { delayMm: 0.3, aperture: 12 }, 6 * side), Object.assign(partner()[0], { x: 140, y: -192.15 }), Object.assign(joining(), { x: 140 }),
    Object.assign(crystal(), { x: 200 }), place('filter', 235, { ftype: 'bandpass', center: 450, band: 40, length: 160 })];
  const specimen = kind => place('sample', 400, { aperture: 60, activeThickness: 1, specimenType: 'nonlinear', transmission: 1, channels: [{ ...newSampleChannel(kind), eff: 0.2 }] }, 0, 90);
  for (const [kind, lo, hi] of [['shg', 306, 320], ['cars', 281, 295]]) {
    const read = (side, late) => reads([...made(side), ...partner(late), specimen(kind)], lo, hi), there = read(1, 0.15);
    assert.ok(there > 0.05, `${kind}: ${there}`);
    for (const side of [1, -1]) {
      close(read(side, 0.15), there, `${kind}, side ${side}`, 1e-6);
      for (const late of [-0.15, 0, 0.3]) assert.equal(read(side, late), 0, `${kind}, side ${side}, ${late} mm late`);
    }
  }
});

test('Raman light of trains at two rates is one beam, however its rays came (Andrea, #363)', () => {
  const C = 299.792458, slow = (x, late) => [place('pulsedlaser', x, { beamMode: 'beam', beamWidth: 10, wavelength: 1030, pulseWidthFs: 50, repRateMHz: 40, avgPowerW: 1 }, (x === 340 ? -392 : -192) - late, 90), Object.assign(joining(), { x })];
  const read = (rot, optic) => {
    const at = crystal();
    const power = reads([pulsed({ pulseWidthFs: 2000 }), optic, ...slow(140, 0.15), place('sample', 200, { aperture: 60, activeThickness: 1, specimenType: 'nonlinear', transmission: 1, channels: [{ ...newSampleChannel('cars'), eff: 0.2 }] }, 0, 90 + rot),
      place('filter', 235, { ftype: 'bandpass', center: 654, band: 40, length: 160 }), ...slow(340, 0.15), at], 394, 406);
    return [power, specimenIncidentBeams(at.id).filter(beam => Math.abs(beam.wl - 654) < 9).map(beam => beam.opl + (beam.pulse.phaseNs || 0) * C)];
  };
  const [power] = read(0, place('delayline', 60, { delayMm: 0.156, aperture: 40 }));
  assert.ok(power > 0.2, `${power}`);
  for (const rot of [0, 25, -25]) for (const optic of [half(0.3, 60), place('delayline', 60, { delayMm: 0.156, aperture: 40 })]) {
    const [made, times] = read(rot, optic);
    assert.equal(times.length, 1, `at ${rot}`);
    close(times[0], 400.15, `at ${rot}`, 1e-4);
    close(made, power, `at ${rot}`, 1e-6);
  }
});

test('a modulator before or after the delay, upright or slanted, leaves each arrival its light at a specimen (Andrea, #363)', () => {
  const specimen = () => place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: 'nonlinear', transmission: 1, channels: [{ ...newSampleChannel('shg'), eff: 0.2 }] }, 0, 90);
  const picker = (x, rot = 0) => place('aom', x, { aperture: 40, deflect: 0, eff: 1, modulate: true, modShape: 'square', modFreqMHz: 80, chopDuty: 0.5 }, 0, rot);
  const read = (late, ...optics) => reads([pulsed(), ...optics, ...partner(late), specimen()], 430, 470);
  const [early, last] = [read(0, dump(6)), read(10, half(), dump(-6, 200))];
  for (const [name, modulator] of [['before', picker(60)], ['after', picker(230)], ['slanted, before', picker(60, 3)], ['slanted, after', picker(230, 3)]]) {
    close(read(0, half(), modulator), early, `${name}: early`, 1e-6);
    close(read(10, half(), modulator), last, `${name}: late`, 1e-6);
    assert.equal(read(5, half(), modulator), 0, `${name}: between them`);
  }
});

test('continuous light, and a delay shorter than the pulse, stay one beam', () => {
  const steady = place('cwlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, avgPowerW: 1 }, 0.15);
  const [beam, ...more] = arriving([steady, half(), ...second()], crystal());
  assert.equal(more.length, 0);
  close(beam.opl, 405.2, 'its mean, which says nothing');
  close(reads([steady, half(), ...second(), crystal()], 430, 470), reads([steady, ...second(), crystal()], 430, 470), 'sum frequency of two steady beams');
  assert.equal(arriving([pulsed({ pulseWidthFs: 50 }), half(0.01)], crystal()).length, 1);
  assert.equal(arriving([pulsed({ pulseWidthFs: 50 }), half(0.03)], crystal()).length, 2);
  assert.equal(arriving([pulsed({ pulseWidthFs: 5000 }), half(1)], crystal()).length, 1);
});

test('a partner timed to one arrival mixes with that part of the pulse alone', () => {
  const read = (late, ...more) => reads([pulsed(), half(), ...more, ...partner(late), crystal()], 430, 470);
  assert.ok(read(0) > 0.18 && read(10) > 0.18);
  close(read(0), reads([pulsed(), dump(6), ...partner(0), crystal()], 430, 470), 'early', 1e-9);
  close(read(10), read(10, dump(-6, 200)), 'late', 1e-9);
  close(read(5.2), 0, 'at the mean of the two, where nothing arrives');
});

test('steps from ray to ray, a beam with its middle blocked, and a compressed pulse (Andrea, #363)', () => {
  // One ray lies between the edges of two delay lines.
  const steps = [pulsed(), half(1), place('delayline', 240, { delayMm: 10, aperture: 12 }, 6.4)];
  assert.deepEqual(arriving(steps, crystal()).map(beam => +beam.opl.toFixed(6)).sort((a, b) => a - b), [400, 401, 411]);
  for (const [late, rest] of [[0, [dump(6, 290)]], [1, null], [11, [dump(-5.6, 290)]]]) {
    const made = reads([...steps, ...partner(late), crystal()], 430, 470);
    assert.ok(made > 0.01, `a partner ${late} mm late: ${made}`);
    if (rest) close(made, reads([...steps, ...rest, ...partner(late), crystal()], 430, 470), `a partner ${late} mm late`, 1e-6);
  }
  // A blocked middle leaves one ray far from the others, and a lens bends the beam.
  const blocked = [pulsed({ beamWidth: 24 }), place('beamdump', 100, { aperture: 16 }, -3.35), place('lens', 280, { f: 120, dia: 40 })];
  assert.equal(arriving(blocked, crystal()).length, 1);
  // 1.2 ps at the laser, 47 fs at the crystal: 0.1 mm is seven pulse lengths there.
  const compressed = [pulsed({ transformLimited: false, bandwidth: 20, inputChirp: 'positive', chirpGddFs2: 20000 }), place('pulsecompressor', 60, { gddFs2: -20000, aperture: 40 }), half(0.1)];
  assert.equal(arriving(compressed, crystal()).length, 2);
  assert.equal(arriving([compressed[0], half(0.1)], crystal()).length, 1, 'still 1.2 ps long');
  close(reads([...compressed, ...second(), crystal()], 430, 470), reads([pulsed(), half(), ...second(), crystal()], 430, 470), 'sum frequency', 1e-6);
});

test('a delay of one whole period stays one where a modulator picks pulses (Andrea, #363)', () => {
  const period = 299.792458 * 12.5, picker = (x, y = 0, rot = 0) => place('aom', x, { aperture: 40, deflect: 0, eff: 1, modulate: true, modShape: 'square', modFreqMHz: 40, chopDuty: 0.5 }, y, rot);
  const picked = [...partner(), picker(340, -200, 90)];
  const front = place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1 });
  for (const y of [6, -6]) {
    const late = place('delayline', 150, { delayMm: period, aperture: 12 }, y), gone = place('beamdump', 150, { aperture: 12 }, y);
    const [with_, without] = [late, gone].map(optic => reads([front, picker(60), optic, ...picked, crystal()], 430, 470));
    close(with_, without, `the undelayed half alone meets the partner, delay at ${y}`, 1e-6);
    assert.ok(with_ > 0.09, `${with_} at ${y}`);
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
  const centred = beamWidth => place('pulsedlaser', -52, { beamMode: 'beam', beamWidth, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1 });
  const fiber = { id: 'f1', kind: 'fiber', pts: [{ x: 260, y: 0 }, { x: 320, y: 0 }], width: 4, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  for (const side of [1, -1]) {
    const steps = [centred(24), place('delayline', 150, { delayMm: 1, aperture: 12 }, 15.5 * side), place('delayline', 240, { delayMm: 1, aperture: 12 }, 16.5 * side)];
    assert.deepEqual(arriving(steps, crystal()).map(beam => [+beam.opl.toFixed(6), +beam.power.toFixed(6)]).sort((a, b) => a[0] - b[0]), [[400, 0.88], [401, 0.04], [402, 0.08]]);
    const made = [0, 1, 2, 0.5, 1.5].map(late => reads([...steps, ...partner(late, 24), crystal()], 430, 470));
    close(made[0], reads([centred(24), place('beamdump', 150, { aperture: 12 }, 15.5 * side), ...partner(0, 24), crystal()], 430, 470), `side ${side}, early`);
    assert.ok(made[0] > 0.3 && made[1] > 0 && made[2] > 0 && !made[3] && !made[4], `side ${side}: ${made}`);
    // The same half is dispersed and late: its rays differ in dispersion from the others.
    const bench = [centred(10), place('pulsecompressor', 60, { gddFs2: 20000, aperture: 12 }, 6 * side), place('delayline', 150, { delayMm: 0.1, aperture: 12 }, 6 * side)];
    close(reads([...bench, ...second(), crystal()], 430, 470), reads([centred(10), half(), ...second(), crystal()].map(el => (el.type === 'delayline' ? { ...el, y: 6 * side } : el)), 430, 470), `side ${side}, no fiber`, 1e-6);
    close(reads([...bench, place('lens', 200, { f: 60, dia: 30 }), ...line1030(), crystal()], 430, 470, [fiber]), 0.6, `side ${side}, fiber`, 1e-6);
  }
});

test('a fiber hands on both arrivals, whether or not the pulse is split into colours', () => {
  const fiber = { id: 'f1', kind: 'fiber', pts: [{ x: 260, y: 0 }, { x: 320, y: 0 }], width: 4, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  const front = place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 10, wavelength: 800, pulseWidthFs: 50, avgPowerW: 1 }), lens = place('lens', 200, { f: 60, dia: 30 });
  for (const [name, optics, arrivals, sfg] of [['whole', [], 1, 0.4], ['delay line', [half()], 2, 0.6], ['metalens, delay line', [metalens(60), half()], 2, 0.6], ['glass', [glass(150)], 2, 0.5918464], ['metalens, glass', [metalens(60), glass(150)], 2, 0.5918464]]) {
    const bench = [front, ...optics, lens, ...line1030()], at = crystal();
    traceScene([...bench, at], [fiber]);
    assert.equal(new Set(specimenIncidentBeams(at.id).filter(beam => beam.originId === front.id).map(beam => Math.round(beam.opl))).size, arrivals, name);
    close(reads([...bench, crystal()], 430, 470, [fiber]), sfg, `${name}: sum frequency`, 1e-6);
  }
});

test('what a crystal makes of two arrivals reaches the next one as two', () => {
  // The 1030 nm beam is whole; at 640 nm the second beam emits the mixed light itself.
  for (const wavelength of [1030, 640]) for (const optics of [[half()], [metalens(60), half()]]) {
    const [other, dichroic] = second(), name = `${wavelength} nm, ${optics.length} optics`;
    other.params.wavelength = wavelength;
    if (wavelength < 800) Object.assign(dichroic.params, { dtype: 'longpass', cutoff: 720 });
    const next = crystal();
    next.x = 460;
    const end = place('detector', 600, { aperture: 120 });
    traceScene([pulsed(), ...optics, other, dichroic, crystal(), next, end], []);
    const mixed = specimenIncidentBeams(next.id).filter(beam => beam.photons?.pair);
    const at = new Set(mixed.map(beam => Math.round(beam.opl + (beam.pulse.phaseNs || 0) * 299.792458)));
    assert.deepEqual([...at].sort(), [460, 470], name);
    assert.equal(mixReading(next.id).state, 'mixing', name);
    // What is missing is colours too faint to follow, which the app says.
    const faint = weakLightShortfallFromLastTrace().reduce((sum, part) => sum + part.fraction, 0);
    close(detectorReading(end.id).signal + faint, 2, name, 1e-6);
  }
});

test('coherent Raman light is made at either arrival, not between them', () => {
  const read = (late, ...more) => {
    const sample = place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: 'nonlinear', channels: [{ ...newSampleChannel('cars'), eff: 0.2 }] }, 0, 90);
    return [reads([pulsed(), ...more, ...partner(late), sample], 600, 700), specimenTimingReading(sample.id).state];
  };
  for (const [late, alone] of [[0, [dump(6)]], [10, [half(), dump(-6, 200)]]]) {
    const [made, timing] = read(late, half());
    assert.ok(made > 0.05, `Stokes ${late} mm late: ${made}`);
    close(made, read(late, ...alone)[0], `Stokes ${late} mm late`);
    assert.equal(timing, 'mixing');
  }
  assert.deepEqual(read(5.2, half()), [0, 'unsynchronized']);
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

test('what an OPA makes is told by the pump and the seed that made it (Andrea, #363)', () => {
  const C = 299.792458, idler = 0, source = (x, y, wavelength, avgPowerW, pulseWidthFs) => place('pulsedlaser', x, { wavelength, avgPowerW, repRateMHz: 0.2, pulseWidthFs, beamMode: 'beam', beamWidth: 4 }, y);
  const opa = () => place('opa', 300, { signalWl: 780, gainBandwidthNm: 40, smallSignalGainDb: 40, maxDepletion: 0.5, outputBeamMm: 4 });
  const fiber = y => ({ id: 'f1', kind: 'fiber', pts: [{ x: 420, y }, { x: 480, y }], width: 14, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } });
  const near = (x, y, wl) => probeBeamsAt(x, y, 7).filter(beam => Math.abs(beam.wl - wl) < 40).map(beam => [beam.arrivalNs * C, beam.power]).sort((a, b) => a[0] - b[0]);
  for (const side of [1, -1]) {
    // Half of a short seed late, and a long pump in the middle: two of each output, before a fiber and behind it.
    const bench = more => [source(-0.15, -18, 515, 1, 2000), source(0, 18, 780, 1e-6, 50), place('delayline', 150, { delayMm: 0.3, aperture: 8 }, 18 + 4 * side), ...more, opa()];
    for (const [y, wl] of [[idler, 1516], [18, 780]]) {
      traceScene(bench([]), [fiber(y)]);
      const [before, behind] = [near(390, y, wl), near(520, y, wl)], name = `${wl} nm, side ${side}`;
      assert.equal(before.length, 2, name);
      assert.equal(behind.length, 2, `${name}, behind a fiber`);
      close(behind[1][0] - behind[0][0], before[1][0] - before[0][0], `${name}: apart`, 1e-6);
      behind.forEach(([, power], i) => close(power, before[i][1], `${name}: power`, 1e-9));
      traceScene(bench([place('beamdump', 200, { aperture: 8 }, 18 + 4 * side)]), [fiber(y)]);
      close(behind[0][0], near(520, y, wl)[0][0], `${name}: when the early half alone comes`, 1e-6);
    }
    // Half of the long pump late: one amplifier pulse, and the same light as for a pump late as a whole.
    const read = optic => {
      const at = place('crystal', 470, { convert: 'shg', efficiency: 0, mixEfficiency: 0.2, aperture: 14 }, idler), end = place('detector', 640, { aperture: 14 }, idler);
      traceScene([source(0, -18, 515, 1, 2000), source(-0.15, 18, 780, 1e-6, 50), optic, opa(), place('cwlaser', 440, { beamMode: 'beam', beamWidth: 4, wavelength: 1030, avgPowerW: 1 }, idler - 60, 90),
        place('dichroic', 440, { dtype: 'longpass', cutoff: 1200, length: 14 }, idler, -45), at, place('filter', 560, { ftype: 'bandpass', center: 613.3, band: 20, length: 14 }, idler), end], []);
      return [specimenIncidentBeams(at.id).filter(beam => beam.wl > 1400).length, detectorReading(end.id)?.signal];
    };
    const [records, made] = read(place('delayline', 150, { delayMm: 0.3, aperture: 8 }, -18 + 4 * side)), [, whole] = read(place('delayline', 150, { delayMm: 0.156, aperture: 14 }, -18));
    assert.equal(records, 1, `side ${side}`);
    assert.ok(whole > 0.1, `${whole}`);
    close(made, whole, `side ${side}`, 1e-9);
  }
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
  const at = optics => arriving([beam(), ...optics], crystal()).map(({ opl, power }) => [+opl.toFixed(6), +power.toFixed(6)]).sort((a, b) => a[0] - b[0]);
  for (const side of [1, -1]) {
    // Three strips, 1.000, 1.012 and 1.024 mm late; the pulse is 0.015 mm long.
    const strips = [late(90, -9.5 * side, 1.012, 6), late(170, -0.5 * side, 1, 6), late(250, 9.5 * side, 1.024, 6)];
    assert.deepEqual(at(strips), [[400, 0.28], [401.006, 0.48], [401.024, 0.24]], `strips, ${side}`);
    // A short delay on rays that are late already leaves the early ones where they are.
    const halves = [late(50, 14.5 * side, 1, 30), late(105, 15.5 * side, 0.014, 30)];
    assert.equal(at(halves)[0][0], 400, `halves, ${side}`);
    close(reads([beam(), ...halves, ...partner(), crystal()], 430, 470), reads([beam(), place('beamdump', 50, { aperture: 30 }, 14.5 * side), ...partner(), crystal()], 430, 470), `halves, ${side}`);
    // Delays shorter than the pulse one by one, and longer together.
    assert.equal(at([14.5, 17.5, 20.5, 23.5].map((y, i) => late(50 + 45 * i, y * side, 0.01, 30))).length, 3, `short delays, ${side}`);
    assert.equal(at([late(50, 14.5 * side, 0.014, 30)]).length, 1, `one short delay, ${side}`);
  }
});

test('an optic that only a part of the beam meets permits a step and does not make one', () => {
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
      place('cwlaser', 360, { beamMode: fiber ? 'line' : 'beam', beamWidth: 10, wavelength: 1030, avgPowerW: 1 }, -200, 90), dichroic(360), at, place('filter', 500, { ftype: 'bandpass', center: 313.3, band: 30, length: 120 }), end],
    fiber ? [{ id: 'f1', kind: 'fiber', pts: [{ x: 270, y: 0 }, { x: 320, y: 0 }], width: 20, propagate: true, inputNA: 0.22, groupIndex: 1.5, lengthM: 0, lossDbPerM: 0, beta2Ps2PerKm: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } }] : []);
    return detectorReading(end.id).signal;
  };
  for (const fiber of [false, true]) for (const side of [1, -1]) {
    const [one, two] = [0, 1].map(B => read({ B, fiber, side }));
    // Behind the fiber both parts of the new light are on the axis of the next beam.
    if (fiber) { close(one, 0.28, `whole, side ${side}`, 1e-3); close(two, 0.48, `in two parts, side ${side}`, 1e-3); } else assert.ok(one > 0.27 && two > 0.1, `${one}, ${two}, side ${side}`);
    for (const [B, made] of [[0, one], [1, two]]) for (const A of [0, 1]) {
      close(read({ A, B, fiber, side }), made, `A ${A}, B ${B}, side ${side}, fiber ${fiber}`, 1e-6);
      close(read({ A, B, fiber, side, gated: true }), made / 2, `picked, A ${A}, B ${B}, side ${side}, fiber ${fiber}`, 1e-6);
    }
    // More than half a period of the train, and whole ones.
    for (const [A, repRateMHz] of [[1873, 80], [1874, 80], [3747.405725, 80], [5000, 80], [936, 160], [937, 160]]) close(read({ A, fiber, side, repRateMHz }), one, `A ${A} at ${repRateMHz} MHz, fiber ${fiber}`, 1e-6);
    close(read({ B: 3747.405725, fiber, side }), two, `B one period, fiber ${fiber}`, 1e-6);
  }
});

test('each arrival at a specimen gives its own sum frequency', () => {
  const specimen = () => place('sample', 400, { aperture: 40, activeThickness: 1, specimenType: 'nonlinear', channels: [{ ...newSampleChannel('shg'), eff: 0.2 }] }, 0, 90);
  for (const side of [1, -1]) {
    const front = Object.assign(pulsed(), { y: 0.15 * side }), late = half();
    late.y *= side;
    const read = (when, ...optics) => reads([front, ...optics, ...partner(when), specimen()], 430, 470);
    const [first, last, middle] = [0, 10, 5.2].map(when => read(when, late));
    assert.ok(first > 0.05 && last > 0.05, `${side}: ${first}, ${last}`);
    close(first, read(0, dump(6 * side)), `early, ${side}`);
    close(last, read(10, late, dump(-6 * side, 200)), `late, ${side}`);
    assert.equal(middle, 0, 'nothing arrives at the mean');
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
      const out = 1 / (1 / wl + 1 / 1064), read = when => reads([...made, place('pulsedlaser', 360, { beamMode: fibers.length ? 'line' : 'beam', beamWidth: 10, wavelength: 1064, avgPowerW: 1, pulseWidthFs: 50 }, 40 - 52 - when, 90), short(360), crystal()], out - 12, out + 12, fibers);
      const [early, late] = specimenIncidentBeams(at.id).length ? [Math.min, Math.max].map(pick => pick(...specimenIncidentBeams(at.id).filter(beam => Math.abs(beam.wl - wl) < 12).map(beam => beam.opl + (beam.pulse.phaseNs || 0) * C))) : [];
      assert.ok(read(early) > 0.05 && read(late) > 0.05, `${text}: at its arrivals, ${read(early)}, ${read(late)}`);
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
  for (const [modFreqMHz, made] of [[80, 0.2], [40, 0.1]]) for (const rot of [0, 0.1, -0.1, 5]) {
    const aom = place('aom', 60, { aperture: 40, deflect: 0, eff: 1, modulate: true, modShape: 'square', modFreqMHz, chopDuty: 0.5 }, 0, rot);
    close(reads([pulsed(), aom, place('pulsedlaser', 340, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 50, avgPowerW: 1 }, -392, 90), place('dichroic', 340, { dtype: 'shortpass', cutoff: 900, length: 60 }, 0, -45), specimen('shg')], 430, 470), made, `${modFreqMHz} MHz at ${rot} degrees`, 4e-4);
  }
  // The curve of such a beam is no delay either, and makes no more light than an upright one.
  const fluorescence = rot => {
    traceScene([pulsed({ pulseWidthFs: 20 }), metalens(60), place('chopper', 100, {}, 0, rot), specimen('tpef')], []);
    return probeBeamsAt(400, 14, 8).filter(beam => Math.abs(beam.wl - 560) < 5).length;
  };
  assert.ok(fluorescence(0) > 0);
  assert.equal(fluorescence(3), fluorescence(0));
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
    // The same mirror where it takes only one half of the beam, and three that lead that half
    // round and through the delay line again.
    const halfWay = [[-30, []], [30, []], [-30, [place('beamdump', 200, { aperture: 12 }, -14 * side)]]].map(([y, more]) => [place('mirror', 300, { length: 60 }, y * side, -2 * side), ...more]);
    const round = [place('mirror', 260, { length: 40 }, -14.5 * side, 45), place('mirror', 260, { length: 60 }, 90, -45), place('mirror', -110, { length: 60 }, 90, 45), place('mirror', -110, { length: 60 }, 0, -45)];
    for (const more of [...halfWay, round]) {
      traceScene([Object.assign(pulsed(), { y: 0.15 * side }), place('delayline', 70, { delayMm: 10, aperture: 12 }, 6 * side), ...more], []);
      assert.deepEqual(reads(130, 0, 5).map(([arrival]) => arrival), [130, 140], `half a mirror, side ${side}, ${more.length} optics`);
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
