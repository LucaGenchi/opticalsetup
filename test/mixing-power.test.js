// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement, mixStateText, registry } from '../sketch/js/elements.js';
import {
  traceScene, detectorReading, probeAt, probeBeamsAt, mixReading, weakLightShortfallFromLastTrace,
  specimenIncidentBeams, mixingLeftOutFromLastTrace, MIXING_AVERAGED_NOTE, MIXING_LEFT_OUT_NOTE, mixingSameCrossingFromLastTrace, MIXING_SAME_CROSSING_NOTE,
} from '../sketch/js/raytrace.js';
import '../sketch/js/detector-instruments.js';
import { C_MM_PER_NS, averagedPulse, meanGateTransmission, pulseGateTransmission, pulseTransmissionAt, scopeTrace } from '../sketch/js/pulses.js';
import { probeAveragePowerW, slowestPeriodNs } from '../sketch/js/probe.js';
import { meet } from './fixtures/one-axis.js';

// Mixing crystals only move power between colours: whatever a bench of them
// sends to one large detector is what the lasers sent in.

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  el.rot = rot;
  Object.assign(el.params, params);
  return el;
};
const close = (got, want, tolerance, message = '') => assert.ok(Math.abs(got - want) <= tolerance, `${message}: ${got}, expected ${want}`);
const KINDS = ['cwlaser', 'pulsedlaser'];
const line = (type, wavelength, extra = {}, y = 0) => place(type, -52, { beamMode: 'line', wavelength, ...(type === 'pulsedlaser' ? { pulseWidthFs: 200 } : {}), ...extra }, y);
const mixer = (x, efficiency, mixEfficiency, extra = {}) => place('crystal', x, { convert: 'shg', efficiency, mixEfficiency, aperture: 60, ...extra });
const screen = () => place('detector', 600, { aperture: 80 });
// Mirrors that send light back through the crystals, 15 mm to the side.
const turn = (x, y, rot) => place('mirror', x, { length: 12 }, y, rot);
const returned = () => place('detector', 0, { aperture: 10 }, -15, 180);
// Mirrors that bring it round to the crystal at (60, 0) again, from the front at 30°,
// so that both crossings are in one place; and a detector for what leaves there.
const round = () => [turn(400, 0, 45), turn(400, -150, -45), turn(60 - 150 / Math.tan(Math.PI / 6), -150, 15)];
const rounded = () => place('detector', 60 + 300 * Math.cos(Math.PI / 6), { aperture: 60 }, 150, 30);
const untraced = () => weakLightShortfallFromLastTrace().reduce((sum, part) => sum + part.fraction, 0);
// The same, with the arm at y = `arm` joined to the beam along y = 0 at x = `at`.
const traceMet = (arm, at, elements, ...rest) => traceScene(meet(arm, at, elements), ...rest);
const signal = det => detectorReading(det.id)?.signal ?? 0;
const notes = det => detectorReading(det.id)?.approximations || [];

test('two crystals in a row give out what they receive', () => {
  for (const type of KINDS) for (const wavelengths of [[1064], [800, 1030], [800, 1030, 1550]]) for (const reversed of [false, true]) {
    const crystals = [mixer(60, 0.2, 0.4), mixer(120, 0.2, 0.4)], end = screen();
    traceScene([...wavelengths.map(wl => line(type, wl)), ...(reversed ? [...crystals].reverse() : crystals), end]);
    close(signal(end), wavelengths.length, 1e-9, `${type}, ${wavelengths} nm`);
    assert.equal(notes(end).length, 0);
  }
});

test('a wide beam and a thin one mix by their power, not by how many rays draw them', () => {
  const read = (modes) => {
    const end = screen();
    traceScene([line('cwlaser', 800, { beamMode: modes[0], beamWidth: 3 }), line('cwlaser', 1030, { beamMode: modes[1], beamWidth: 3 }), mixer(60, 0.2, 0.4), end]);
    close(signal(end), 2, 1e-9, modes.join(' + '));
    return probeBeamsAt(200, 0, 6).map(beam => beam.power);
  };
  const reference = read(['line', 'line']);
  assert.equal(reference.length, 5);
  for (const modes of [['line', 'beam'], ['beam', 'line'], ['beam', 'beam']]) {
    read(modes).forEach((power, i) => close(power, reference[i], 1e-9, `${modes.join(' + ')}, colour ${i}`));
  }
});

test('light sent back through its crystals keeps its power', () => {
  const cases = [
    [[800, 1030], () => [mixer(60, 0.2, 0.4)]],
    [[1064], () => [mixer(60, 0.5, 0.4), mixer(120, 0.2, 0.4)]],
    [[800, 1030], () => [mixer(60, 0.2, 0.4), mixer(120, 0.2, 0.4)]],
    [[1064], () => [100, 200, 300].map(x => mixer(x, 0.2, 0.4, { mixDfg: true }))],
  ];
  for (const type of KINDS) for (const [wavelengths, make] of cases) {
    const end = returned();
    traceScene([...wavelengths.map(wl => line(type, wl)), ...make(), turn(400, 0, 45), turn(400, -15, -45), end], [], { weakBranchBudget: 8192 });
    close(signal(end) + untraced(), wavelengths.length, 1e-6, `${type}, ${wavelengths} nm, ${make().length} crystals`);
  }
});

test('continuous light whose two crossings have no stable answer pairs only within a crossing, and says so', () => {
  const read = (type, mixEfficiency) => {
    const crystal = mixer(60, 0, mixEfficiency), end = rounded();
    traceScene([line(type, 800), line(type, 1030), crystal, ...round(), end]);
    close(signal(end), 2, 1e-9, `${type}, ${mixEfficiency}`);
    const kept = mixingSameCrossingFromLastTrace();
    assert.equal(notes(end).includes(MIXING_SAME_CROSSING_NOTE), kept);
    assert.equal(/mixes only with light that has crossed as often/.test(mixStateText(mixReading(crystal.id))), kept);
    assert.equal(mixingLeftOutFromLastTrace(), false);
    return { kept, lines: probeBeamsAt(60 + 200 * Math.cos(Math.PI / 6), 100, 3).map(beam => beam.power) };
  };
  // Pulses of the two crossings never meet: the same answer, with no note.
  const pulsed = read('pulsedlaser', 0.6), steady = read('cwlaser', 0.6);
  assert.equal(pulsed.kept, false);
  assert.equal(steady.kept, true);
  steady.lines.forEach((power, i) => close(power, pulsed.lines[i], 1e-9, `colour ${i}`));
  // Where all of it has a stable answer, all of it is paired.
  assert.equal(read('cwlaser', 0.2).kept, false);
});

test('light from outside mixes with light on its way back', () => {
  // A 532 nm beam joins 1064 nm that has been through the crystal once. The
  // two lasers' pulses arrive together, 715 mm from each.
  for (const type of KINDS) {
    const source = (wavelength, x, y, rot) => place(type, x, { beamMode: 'line', wavelength, ...(type === 'pulsedlaser' ? { pulseWidthFs: 200 } : {}) }, y, rot);
    const crystal = mixer(100, 0.3, 0.4), end = returned();
    traceScene([source(1064, -52, 0, 0), source(532, 250, -632, 90), crystal, place('dichroic', 250, { dtype: 'longpass', cutoff: 900, length: 14 }, -15, 45), turn(400, 0, 45), turn(400, -15, -45), end]);
    assert.equal(mixReading(crystal.id).state, 'mixing', type);
    close(mixReading(crystal.id).wl, 354.667, 0.01, type);
    // 1.7 returns: the dichroic sends the first harmonic, 0.3, elsewhere.
    close(signal(end), 1.7, 1e-9, type);
  }
});

test('a sum frequency is not mixed again by the crystal that made it, whatever else made that colour', () => {
  // With difference frequencies on, 1064 nm comes from two pairs of beams, only
  // one of them with light of an earlier crystal.
  for (const wavelength of [1064, 1550]) {
    const end = returned(), crystals = [100, 200, 300].map(x => mixer(x, 0.2, 0.4, { mixDfg: true }));
    traceScene([line('cwlaser', wavelength), ...crystals, turn(400, 0, 45), turn(400, -15, -45), end], [], { weakBranchBudget: 8192 });
    close(signal(end), 1, 1e-6, `${wavelength} nm`);
  }
});

test('a beam that is gated gives up only the pulses the pair used', () => {
  const aom = (x, params) => place('aom', x, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, phaseNs: 0, eff: 1, deflect: 0, ...params });
  const read = (first, second) => {
    // Each beam has its own modulator before the two are joined.
    const crystal = mixer(100, 0, 0.5), end = place('detector', 600, { aperture: 120 });
    traceMet(20, 70, [line('pulsedlaser', 800), line('pulsedlaser', 1030, {}, 20), ...(first ? [first] : []), ...(second ? [Object.assign(second, { y: 20 })] : []), crystal, end]);
    return { state: mixReading(crystal.id).state, power: signal(end), text: mixStateText(mixReading(crystal.id)) };
  };
  const every = { aperture: 8 }, second = { aperture: 8, modFreqMHz: 40 };
  close(read(aom(20, every)).power, 2, 1e-9, 'open for every pulse');
  // Every second pulse passes: half the power, and half the 800 nm pulses.
  close(read(null, aom(20, second)).power, 1.5, 1e-9, 'one gated beam');
  close(read(aom(20, second), aom(20, second)).power, 1, 1e-9, 'both gated alike');
  const apart = read(aom(20, second), aom(20, { ...second, phaseNs: 12.5 }));
  close(apart.power, 1, 1e-9, 'gates open in turn');
  assert.equal(apart.state, 'blocked');
  assert.match(apart.text, /gates never let light of both beams through together/);
});

test('light that returns to a crystal through a fiber is a crossing of its own', () => {
  // Both colours share a fiber to the crystal; what 800 nm has left comes back
  // through another fiber, which aims it at the crystal from the front at 30°.
  const fiber = (id, pts) => ({ id, kind: 'fiber', pts, propagate: true, inputNA: 0.9, lossDbPerM: 0, width: 4, out0: { mode: 'diverge', na: 0.001 }, out1: { mode: 'diverge', na: 0.001 } });
  const at = (from, distance) => ({ x: from + distance * Math.cos(Math.PI / 6), y: distance / 2 });
  for (const wavelengths of [[800, 1030], [1030, 800]]) {
    const side = place('detector', 220, { aperture: 40 }, -60, -90), last = at(150, 150), back = place('detector', last.x, { aperture: 40 }, last.y, 30), crystal = mixer(150, 0, 0.4);
    traceScene([...wavelengths.map(wl => line('cwlaser', wl)), crystal, place('dichroic', 220, { dtype: 'bandpass', center: 800, band: 20, length: 12 }, 0, 45), side, back],
      [fiber('in', [{ x: 20, y: 0 }, { x: 70, y: 0 }]), fiber('back', [{ x: 300, y: 0 }, { x: 340, y: 0 }, { x: 340, y: -160 }, at(150, -260), at(150, -200)])]);
    // What came back meets 1030 nm in the crystal, and it is a beam of its own there.
    assert.equal(specimenIncidentBeams(crystal.id).filter(beam => Math.abs(beam.wl - 800) < 1).length, 2, `${wavelengths} nm`);
    // What it has left and the sum frequency it makes go on at 30°: more than the 0.6 that came.
    assert.ok(signal(back) > 0.8, `${wavelengths} nm: ${signal(back)}`);
    close(signal(side) + signal(back) + untraced(), 2, 1e-9, `${wavelengths} nm, in all`);
  }
});

test('mixed light arrives at a tilted crystal as one beam, on time', () => {
  const read = (tilt, modulator) => {
    const second = place('crystal', 300, { convert: 'shg', efficiency: 0, mixEfficiency: 0.4, aperture: 60 }, 0, tilt), end = screen();
    const first = place('crystal', 200, { convert: 'shg', efficiency: 0, mixEfficiency: 0.4, aperture: 60 }, 0, tilt);
    traceScene([line('pulsedlaser', 800, { beamMode: 'beam', beamWidth: 3 }), line('pulsedlaser', 1030),
      ...(modulator ? [place('aom', 80, { modulate: true, modShape: 'square', modFreqMHz: 80, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 60, phaseNs: 0 })] : []),
      first, place('filter', 250, { ftype: 'notch', center: 800, band: 40, length: 60 }), second, place('filter', 450, { ftype: 'bandpass', center: 313.3, band: 10, length: 60 }), end]);
    assert.equal(specimenIncidentBeams(second.id).length, 2, `${tilt}°, ${modulator}`);
    return signal(end);
  };
  // 0.4 of the 0.8 of mixed light and of the 0.6 of 1030 nm.
  for (const tilt of [0, 10, -20]) for (const modulator of [false, true]) close(read(tilt, modulator), 0.56, 1e-9, `${tilt}°, ${modulator}`);
});

test('what is left of a beam that met its partner in some pulses says it is an average', () => {
  const left = (gated, efficiency = 0.5) => {
    const end = screen();
    traceMet(20, 70, [line('pulsedlaser', 800), line('pulsedlaser', 1030, {}, 20),
      place('aom', 20, { modulate: gated, modFreqMHz: 40, modShape: 'square', chopDuty: 0.5, phaseNs: 0, eff: 1, deflect: 0, aperture: 8 }, 20),
      mixer(100, 0, efficiency), place('filter', 300, { ftype: 'bandpass', center: 800, band: 40, length: 80 }), end]);
    return { power: signal(end), averaged: notes(end).includes(MIXING_AVERAGED_NOTE) };
  };
  assert.deepEqual(left(true), { power: 0.75, averaged: true });
  assert.deepEqual(left(false), { power: 0.5, averaged: false });
  assert.deepEqual(left(true, 0), { power: 1, averaged: false });
});

test('light mixed from such a beam says so too, whichever of the two colours emits it', () => {
  // What is left of the 800 nm light meets a second gated train.
  const gate = (x, y, phaseNs) => place('aom', x, { modulate: true, modFreqMHz: 40, modShape: 'square', chopDuty: 0.5, phaseNs, eff: 1, deflect: 0, aperture: 8 }, y);
  for (const wavelength of [650, 900]) for (const phaseNs of [0, 12.5]) {
    const end = place('detector', 600, { aperture: 120 }), sum = 800 * wavelength / (800 + wavelength);
    traceScene(meet(-45, 175, meet(20, 70, [line('pulsedlaser', 800), line('pulsedlaser', 1030, {}, 20), gate(20, 20, 0), mixer(100, 0, 0.5),
      place('filter', 150, { ftype: 'bandpass', center: 800, band: 40, length: 80 }), line('pulsedlaser', wavelength, {}, -45), gate(20, -45, phaseNs),
      mixer(200, 0, 0.5, { aperture: 100 }), place('filter', 300, { ftype: 'bandpass', center: sum, band: 10, length: 160 }), end])));
    assert.ok(signal(end) > 0.1, `${wavelength} nm, ${phaseNs} ns`);
    assert.ok(notes(end).includes(MIXING_AVERAGED_NOTE), `${wavelength} nm, ${phaseNs} ns`);
  }
});

test('a wide beam through a tilted modulator is one beam', () => {
  // Each ray crosses the modulator at another point of its way.
  for (const tilt of [0, 1, 20]) {
    const end = screen(), crystals = [mixer(120, 0.2, 0.4), mixer(210, 0.2, 0.4), mixer(300, 0.2, 0.4)];
    const modulator = place('aom', 60, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, phaseNs: 0, eff: 1, deflect: 0, aperture: 40 });
    modulator.rot = tilt;
    traceScene([line('pulsedlaser', 1064, { beamMode: 'beam', beamWidth: 3 }), modulator, ...crystals, end]);
    assert.deepEqual(crystals.map(c => specimenIncidentBeams(c.id).length), [1, 2, 5], `${tilt}°`);
    assert.equal(mixReading(crystals[2].id).state, 'mixing');
    close(signal(end), 1, 1e-9, `${tilt}°`);
  }
});

test('a gate that opens while a wide beam crosses it neither makes nor loses light', () => {
  const gate = (rot, extra) => Object.assign(place('aom', 60, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, phaseNs: 0.2, eff: 1, deflect: 0, aperture: 40, ...extra }), { rot });
  // Two crystals on one beam: 0.32 of what is admitted leaves at 355 nm.
  for (const tilt of [-20, 20]) {
    const crystals = [mixer(120, 0.2, 0.4), mixer(210, 0.2, 0.4)];
    const read = extra => { const end = screen(); traceScene([line('pulsedlaser', 1064, { beamMode: 'beam', beamWidth: 3 }), gate(tilt), ...crystals, ...extra, end]); return signal(end); };
    close(read([]), 0.52, 1e-9, `${tilt}° admitted`);
    close(read([place('filter', 400, { ftype: 'bandpass', center: 354.67, band: 20, length: 60 })]), 0.52 * 0.32, 1e-9, `${tilt}° at 355 nm`);
    assert.equal(mixReading(crystals[1].id).state, 'mixing');
  }
  // The gated order meets a second laser; the other order is measured apart.
  const chop = (frequencyHz, y) => place('chopper', 20, { modulate: true, frequencyHz, chopDuty: 0.5, diameter: 20, phaseNs: 0 }, y);
  const beside = (wide, thin, tilt, mod, { also = {}, band = null, off = false, rates = [80, 80], first: own, second } = {}) => {
    const first = place('detector', 180, { aperture: 12 }, -21), end = place('detector', 600, { aperture: 160 }, 20);
    const crystal = Object.assign(mixer(250, 0, off ? 0 : 0.5), { y: 20 });
    traceMet(40, 200, [line('pulsedlaser', wide, { beamMode: 'beam', beamWidth: 3, repRateMHz: rates[0] }), line('pulsedlaser', thin, { repRateMHz: rates[1] }, 40),
      ...(own ? [chop(own, 0), chop(second, 40)] : [place('aom', 20, { modulate: true, eff: 1, deflect: 0, aperture: 8, modShape: 'sine', modDepth: 0, modFreqMHz: 80, ...also })]),
      gate(tilt, { aperture: 8, deflect: -10, zero: true, ...mod }), first, crystal,
      ...(band ? [place('filter', 400, { ftype: 'bandpass', center: band, band: 20, length: 160 }, 20)] : []), end]);
    if (!off) assert.equal(mixReading(crystal.id).state, 'mixing');
    return { first: signal(first), end: signal(end), total: signal(first) + signal(end) + untraced() };
  };
  const triangle = { modShape: 'sawtooth', modSymmetry: 0.5 };
  for (const [wide, thin] of [[800, 1030], [1030, 800]]) for (const shape of [{ modShape: 'square' }, { modShape: 'sine' }, triangle]) for (const modFreqMHz of [80, 3]) {
    close(beside(wide, thin, 20, { ...shape, modFreqMHz }).total, 2, 1e-9, `${wide} nm, ${JSON.stringify(shape)}, ${modFreqMHz} MHz`);
  }
  // A slow gate as well: the pattern of both takes hundreds of pulses.
  for (const tilt of [-20, 20]) {
    for (const modFreqMHz of [0.5, 0.25]) close(beside(800, 1030, tilt, {}, { also: { modFreqMHz } }).total, 2, 1e-9, `${tilt}°, ${modFreqMHz} MHz`);
    const slow = { modFreqMHz: 0.1, modShape: 'square', modDepth: 1, chopDuty: 0.5 };
    close(beside(800, 1030, tilt, {}, { also: slow }).total, beside(800, 1030, tilt, {}, { also: slow, off: true }).total, 1e-9, `${tilt}°, slow square`);
  }
  // Trains at 192 and 64 MHz: samples spread over the slow modulator's cycle would see every second pulse only.
  for (const [wide, thin] of [[1030, 800], [800, 1030]]) for (const [slow, want] of [[{}, 2], [{ modShape: 'square', modDepth: 1, chopDuty: 0.5 }, 1.5]]) {
    close(beside(wide, thin, 20, { modFreqMHz: 96 }, { also: { modFreqMHz: 0.375, ...slow }, rates: [192, 64] }).total, want, 1e-9, `${wide} nm wide, ${want} W`);
  }
  // Patterns too long to count whole: 120 000 pulses, and 1 920 000 with a 100 Hz gate.
  close(beside(800, 1030, 20, { modFreqMHz: 2.503, phaseNs: 0 }, { rates: [120, 60] }).total, 2, 1e-9, '2.503 MHz');
  for (const [wide, thin] of [[1030, 800], [800, 1030]]) {
    const long = { also: { modFreqMHz: 1e-4, modShape: 'square', modDepth: 1, chopDuty: 0.5 }, rates: [192, 64] };
    const mixed = beside(wide, thin, 20, { modFreqMHz: 96 }, long).total;
    close(mixed, beside(wide, thin, 20, { modFreqMHz: 96 }, { ...long, off: true }).total, 1e-9, `${wide} nm wide, 100 Hz`);
    close(mixed, 1.5, 1e-9, `${wide} nm wide, 100 Hz`);
  }
  // Some rays that the tilted gate lets through find the chopper of their own beam closed.
  for (const [wide, thin] of [[800, 1030], [1030, 800]]) {
    const own = { first: 1500, second: 1503, rates: [3, 3] };
    const read = off => beside(wide, thin, 20, { modFreqMHz: 3, phaseNs: 0.2, deflect: 0 }, { ...own, off }).total;
    close(read(false), read(true), 1e-9, `${wide} nm wide, 1500 and 1503 Hz`);
  }
  // Rays that a slope treats a little differently are still one beam with one budget.
  const lines = tilt => [450.3, 800, 1030].map(band => beside(800, 1030, tilt, { ...triangle, modFreqMHz: 3 }, { band }).end);
  const straight = lines(0);
  close(straight[0], 0.5, 1e-9, 'sum frequency');
  for (const tilt of [1, 2, 10, 20]) lines(tilt).forEach((power, i) => close(power, straight[i], 1e-4, `${tilt}°, line ${i}`));
});

test('the light a cut beam mixes into has the pulses of all its rays', () => {
  // One of the two beams is wide and tilted over a modulator's edge; both bring 1 W.
  const read = (wide, thin, tilt, first, { slow = false, also = null, second = [], alone = false } = {}) => {
    const end = place('detector', 750, { aperture: 160 }, 20), square = { modulate: true, modShape: 'square', chopDuty: 0.5, eff: 1, deflect: 0 };
    (alone ? traceScene : list => traceMet(40, 200, list))([line('pulsedlaser', wide, { beamMode: 'beam', beamWidth: 3 }), ...(alone ? [] : [line('pulsedlaser', thin, slow ? { repRateMHz: 0.25 } : {}, 40)]),
      ...[[60, first, tilt], [140, also, 20]].filter(([, params]) => params).map(([x, params, rot]) => place('aom', x, { ...square, aperture: 8, ...params }, 0, rot)), Object.assign(mixer(250, 0, 0.5), { y: 20 }),
      ...(alone ? [] : [place('filter', 400, { ftype: 'bandpass', center: 450.3, band: 20, length: 160 }, 20)]),
      ...second.map((params, i) => place('aom', 500 + 40 * i, { ...square, aperture: 90, ...params }, 20)), end]);
    return signal(end);
  };
  // A slow gate closes across the beam at the one pulse in 320 that meets the slower laser.
  for (const [chopDuty, phaseNs] of [[0.25, -999.8], [0.2, -799.8]]) for (const tilt of [-20, 20]) {
    close(read(800, 1030, tilt, { modFreqMHz: 0.25, chopDuty, phaseNs }, { slow: true }), 0.48 * 0.5 * (1 + 1 / 320), 1e-9, `${tilt}°, duty ${chopDuty}`);
  }
  // A second modulator passes of the new light what it passes of the wide beam.
  for (const [wide, thin] of [[800, 1030], [1030, 800]]) {
    for (const [phaseNs, want] of [[0, 0.26], [12.5, 0.24]]) close(read(wide, thin, 20, { modFreqMHz: 40, phaseNs: 0.2 }, { second: [{ modFreqMHz: 40, phaseNs }] }), want, 1e-9, `${wide} nm wide, ${phaseNs} ns`);
    for (const first of [{ modFreqMHz: 3, phaseNs: 6.4 }, { modFreqMHz: 80, phaseNs: 0.2, modShape: 'sine' }, { modFreqMHz: 20, phaseNs: 6.45, modShape: 'sawtooth', modSymmetry: 0.5 }]) {
      const second = [{ modFreqMHz: 10, phaseNs: 0.1 }, { modFreqMHz: 3, phaseNs: 20, modShape: 'sine' }];
      close(read(wide, thin, 35, first, { second }), read(wide, thin, 35, first, { second, alone: true }), 1e-9, `${wide} nm wide, ${JSON.stringify(first)}`);
    }
    // Hundreds of pulses in one pattern, and a slope that each ray meets a little differently.
    const sloped = { modFreqMHz: 280, phaseNs: 0.2, modShape: 'sawtooth', modSymmetry: 0.05, modDepth: 1 };
    for (const [first, tilt, also, want] of [
      [{ modFreqMHz: 40, phaseNs: 0.2 }, 20, { modFreqMHz: 0.05, phaseNs: 0 }, [0.13, 0.12]],
      [{ modFreqMHz: 40, phaseNs: 0.2 }, 20, { modFreqMHz: 0.05, phaseNs: 0, modShape: 'sine', modDepth: 0 }, [0.26, 0.24]],
      [sloped, -35, null, [0.002877, 0.263137]], [sloped, 35, null, [0.002877, 0.263137]],
    ]) [0, 12.5].forEach((phaseNs, i) => close(read(wide, thin, tilt, first, { also, second: [{ modFreqMHz: 40, phaseNs }] }), want[i], 1e-6, `${wide} nm wide, ${tilt}°, ${JSON.stringify([first, also])}, ${phaseNs} ns`));
  }
});

test('a pulse averaged over the rays of a beam passes gates as they do together', () => {
  const gate = (phaseNs, extra = {}) => ({ opl: 0, frequencyMHz: 40, duty: 0.5, phaseNs, shape: 'square', ...extra });
  const train = (phaseNs, ...gates) => ({ repRateMHz: 80, pulseWidthFs: 100, phaseNs, gates });
  // One part starts a pulse later and passes the other pulses.
  const mixed = averagedPulse([[3, train(1, gate(0))], [1, train(13.5, gate(0))]]);
  assert.equal(mixed.gates.length, 1);
  assert.deepEqual([1, 13.5, 26].map(t => pulseTransmissionAt(mixed, t)), [0.75, 0.25, 0.75]);
  close(pulseGateTransmission(mixed), 0.5, 1e-12);
  close(meanGateTransmission(mixed), 0.5, 1e-12);
  close(pulseGateTransmission({ ...mixed, gates: [...mixed.gates, gate(0)] }), 0.375, 1e-12);
  // An average is averaged again, and moved in time as a whole.
  const again = averagedPulse([[1, mixed], [1, train(1)]]);
  assert.deepEqual([1, 13.5].map(t => pulseTransmissionAt(again, t)), [0.875, 0.625]);
  const later = { ...again, gates: again.gates.map(g => ({ ...g, phaseNs: g.phaseNs + 12.5 })) };
  assert.deepEqual([1, 13.5].map(t => pulseTransmissionAt(later, t)), [0.625, 0.875]);
  // Nothing to average: one part, or no gates.
  assert.equal(averagedPulse([[1, train(1, gate(0))], [0, train(1)]]).gates[0].ways, undefined);
  assert.deepEqual(averagedPulse([[1, train(1)], [1, train(1)]]).gates, []);
});

test('too many returning beams leave the mixing out, and say so', () => {
  const read = options => {
    const end = returned(), crystals = [mixer(60, 0.2, 0.4), mixer(120, 0.2, 0.4)];
    traceScene([line('cwlaser', 800), line('cwlaser', 1030), ...crystals, turn(400, 0, 45), turn(400, -15, -45), end], [], options);
    return { total: signal(end) + untraced(), out: mixingLeftOutFromLastTrace(), told: notes(end).includes(MIXING_LEFT_OUT_NOTE), states: crystals.map(c => mixReading(c.id).state) };
  };
  const all = read({}), few = read({ mixPlanningPairs: 20 });
  assert.deepEqual([all.out, all.told, few.out, few.told], [false, false, true, true]);
  close(all.total, 2, 1e-9, 'every beam mixed');
  close(few.total, 2, 1e-9, 'mixing left out');
  assert.deepEqual([all.states, few.states], [['mixing', 'mixing'], ['tooMany', 'tooMany']]);
  assert.match(mixStateText({ state: 'tooMany' }), /too many beams/);
});

test('untraced light counts only the pulses its gates let through', () => {
  const end = place('detector', 600, { aperture: 120 });
  traceMet(20, 70, [line('pulsedlaser', 800), line('pulsedlaser', 1030, {}, 20),
    place('aom', 20, { modulate: true, modFreqMHz: 40, modShape: 'square', chopDuty: 0.5, phaseNs: 0, eff: 1, deflect: 0, aperture: 8 }, 20),
    mixer(100, 0.2, 0.01), end], [], { weakBranchBudget: 0 });
  assert.ok(untraced() > 0);
  close(signal(end) + untraced(), 1.5, 1e-9);
  // Behind gates that are always closed there is nothing to miss.
  traceScene([line('pulsedlaser', 800), place('aom', 20, { modulate: true, modFreqMHz: 80, modShape: 'square', chopDuty: 0.5, phaseNs: 6.25, eff: 1, deflect: 0, aperture: 40 }),
    mixer(100, 0.01, 0), place('detector', 600, { aperture: 120 })], [], { weakBranchBudget: 0 });
  assert.deepEqual(weakLightShortfallFromLastTrace(), []);
});

test('a small part that mixing leaves of a beam is passed on', () => {
  // 1030 nm gives nearly all of itself to two partners.
  const pulse = (wavelength, late = 0) => place('pulsedlaser', -200, { beamMode: 'line', wavelength, repRateMHz: 200, pulseWidthFs: 100000, pulsePhaseNs: late / C_MM_PER_NS });
  for (const [late, want] of [[0.6, 0.000444105], [1.2, 0.001774943]]) {
    const end = place('detector', 300, { aperture: 80 });
    traceScene([pulse(800), pulse(900), pulse(1030, late), mixer(0, 0.2, 0.5), place('filter', 80, { ftype: 'bandpass', center: 1030, band: 20, length: 60 }), end]);
    close(signal(end), want, 1e-8, `${late} mm late`);
  }
});

test('random benches of mixing crystals neither make nor lose light', () => {
  let state = 20261224;
  const random = () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };
  const pick = list => list[Math.floor(random() * list.length)];
  let mixing = 0, apart = 0, leftOut = 0;
  for (let i = 0; i < 120; i++) {
    const type = pick(KINDS), back = random() < 0.5, count = 1 + Math.floor(random() * 3), crystals = 1 + Math.floor(random() * 2);
    const wavelengths = [800, 1030, 1064, 1550, 532, 650, 900].map(wl => [random(), wl]).sort((a, b) => a[0] - b[0]).slice(0, count).map(([, wl]) => wl);
    const bench = Array.from({ length: crystals }, (_, k) => mixer(60 + 60 * k, pick([0, 0.2, 0.5]), pick([0.1, 0.4, 0.6, 1]), { mixDfg: random() < 0.4 }));
    const end = back ? rounded() : screen();
    traceScene([...wavelengths.map(wl => line(type, wl, back ? {} : { beamMode: pick(['line', 'beam']), beamWidth: pick([2, 3]) })), ...bench, ...(back ? round() : []), end]);
    close(signal(end) + untraced(), count, 1e-6, `bench ${i}: ${type}, ${wavelengths} nm, ${crystals} crystals${back ? ', back' : ''}`);
    assert.equal(notes(end).includes(MIXING_LEFT_OUT_NOTE), mixingLeftOutFromLastTrace());
    mixing += bench.some(c => mixReading(c.id)?.state === 'mixing'); apart += mixingSameCrossingFromLastTrace(); leftOut += mixingLeftOutFromLastTrace();
  }
  assert.ok(mixing > 60 && apart > 0, `${mixing} mixing, ${apart} apart, ${leftOut} left out`);
});

test('a few pulses that pass only some rays of a beam are shared without loss', () => {
  // Pulse 4 of 200 000 passes 13 of the 25 rays, pulse 5 all of them.
  const chop = (x, rot, phaseNs) => place('chopper', x, { modulate: true, frequencyHz: 1000, chopDuty: 0.5, diameter: 100, phaseNs }, 0, rot);
  for (const [wide, thin] of [[800, 1030], [1030, 800]]) for (const share of [0, 0.5]) {
    const crystal = mixer(250, 0, share), end = place('detector', 600, { aperture: 160 });
    crystal.params.aperture = 100;
    traceScene([line('pulsedlaser', wide, { beamMode: 'beam', beamWidth: 3, repRateMHz: 200 }), line('pulsedlaser', thin, { repRateMHz: 200 }), chop(60, 20, 20.2), chop(140, 0, 500026), crystal, end]);
    close(signal(end) + untraced(), 17.6e-6, 1e-12, `${wide} nm wide, share ${share}`);
  }
});

test('a fast square AOM after a chopper keeps all the light the chopper lets through', () => {
  const chop = place('chopper', 60, { modulate: true, frequencyHz: 640, chopDuty: 0.05, diameter: 100, phaseNs: 725000 });
  const aom = place('aom', 140, { modulate: true, modShape: 'square', modFreqMHz: 4.997, chopDuty: 0.5, eff: 1, deflect: -10, zero: true, aperture: 8, phaseNs: 0 });
  const order = place('detector', 600, { aperture: 20 }), deflected = place('detector', 600, { aperture: 20 }, 460 * Math.tan(-10 * Math.PI / 180));
  traceScene([line('pulsedlaser', 800), chop, aom, order, deflected]);
  close(signal(order), 0.025, 1e-9, 'zeroth order'); close(signal(deflected), 0.025, 1e-9, 'first order');
});

test('one pulse in 200 000 that passes two gates still meets a slow laser', () => {
  // The 200 MHz beam is open for 5 ns of each millisecond, when the 1 kHz pulse comes.
  // The zeroth order of an AOM is open while its square drive is off.
  for (const shift of [0, 15]) for (const inverted of [false, true]) {
    const crystal = Object.assign(mixer(250, 0, 0.5), { y: 20 }), end = place('detector', 600, { aperture: 160 }, 20), chop = (x, phaseNs) => place('chopper', x, { modulate: true, frequencyHz: 1000, chopDuty: 0.5, diameter: 20, phaseNs });
    crystal.params.aperture = 60;
    traceMet(40, 200, [line('pulsedlaser', 800, { repRateMHz: 200 }), line('pulsedlaser', 1030, { repRateMHz: 0.001, pulsePhaseNs: shift }, 40), inverted ? place('aom', 60, { modulate: true, modShape: 'square', modFreqMHz: 0.001, chopDuty: 0.5, eff: 1, deflect: 20, zero: true, aperture: 8, phaseNs: 500000 + shift }) : chop(60, shift), chop(140, 500005 + shift), crystal, place('filter', 400, { ftype: 'bandpass', center: 450.3, band: 20, length: 160 }, 20), end]);
    assert.equal(mixReading(crystal.id).state, 'mixing', `${shift} ns`);
    close(signal(end), 0.5000025, 1e-9, `${shift} ns`);
  }
});

test('two fast gates of one frequency let the one pulse through that meets a slow laser', () => {
  for (const shift of [0, 16]) {
    const crystal = Object.assign(mixer(250, 0, 0.5), { y: 20 }), end = place('detector', 600, { aperture: 160 }, 20);
    crystal.params.aperture = 60;
    const aom = (x, phaseNs) => place('aom', x, { modulate: true, modShape: 'square', modFreqMHz: 15.823, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 8, phaseNs });
    traceMet(40, 200, [line('pulsedlaser', 800, { repRateMHz: 250, pulseWidthFs: 100 }), line('pulsedlaser', 1030, { repRateMHz: 0.001, pulseWidthFs: 100, pulsePhaseNs: shift }, 40), aom(60, 0.2 + shift), aom(120, 32 + shift), crystal, place('filter', 400, { ftype: 'bandpass', center: 450.3, band: 20, length: 160 }, 20), end]);
    close(signal(end), 0.500002, 1e-6, `${shift} ns`);
  }
});

test('light behind two equal sine or ramp modulators mixes by both of them', () => {
  // Four pulses in turn pass about 1, 1/2, 0 and 1/2 of a sine; 0, 1/4, 1/2 and 3/4 of a ramp, and a
  // little more because the ramp goes on while they fly the 60 mm.
  const later = 60 / 299.792458 / 50;
  for (const [modShape, share] of [['sine', 3 / 8], ['sawtooth', 7 / 32 + 3 / 4 * later + later ** 2]]) for (const x of [60, 60.001]) {
    const crystal = Object.assign(mixer(250, 0, 0.5), { y: 20 }), end = place('detector', 600, { aperture: 160 }, 20);
    crystal.params.aperture = 60;
    const aom = (x, y) => place('aom', x, { modulate: true, modShape, modFreqMHz: 20, modDepth: 1, eff: 1, deflect: 0, aperture: 8, phaseNs: 0 }, y);
    traceMet(40, 200, [line('pulsedlaser', 800), line('pulsedlaser', 1030, {}, 40), aom(60, 0), aom(x, 40), crystal, place('filter', 400, { ftype: 'bandpass', center: 450.3, band: 20, length: 160 }, 20), end]);
    close(signal(end), share, 1e-4, `${modShape}, ${x} mm`);
  }
});

test('gates that open together for a moment of a long pulse let that moment mix', () => {
  const crystal = Object.assign(mixer(250, 0, 0.5), { y: 20 }), end = place('detector', 600, { aperture: 160 }, 20);
  crystal.params.aperture = 60;
  const aom = (phaseNs, y) => place('aom', 67.5, { modulate: true, modShape: 'square', modFreqMHz: 80, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 8, phaseNs }, y);
  traceMet(40, 200, [line('pulsedlaser', 800, { pulseWidthFs: 3e6 }), line('pulsedlaser', 1030, { pulseWidthFs: 3e6 }, 40), aom(0.2, 0), aom(-6, 40), crystal, place('filter', 400, { ftype: 'bandpass', center: 450.3, band: 20, length: 160 }, 20), end]);
  assert.equal(mixReading(crystal.id).state, 'mixing');
  // Of the pulse they make, which is √2 shorter.
  close(signal(end), 0.05 / 3 * Math.SQRT2, 1e-6, '50 ps of 3 ns');
});

// Two beams, each behind its own modulator, that meet in one crystal.
const gatedPair = ({ widths = [3e6, 3e6], duty = 0.5, offsets, delayNs = 0, rateMHz = 80 }) => {
  const crystal = Object.assign(mixer(250, 0, 0.5), { y: 20 }), sum = place('filter', 400, { ftype: 'bandpass', center: 450.3, band: 20, length: 160 }, 20);
  const aom = (phaseNs, y) => place('aom', 60, { modulate: true, modShape: 'square', modFreqMHz: rateMHz, chopDuty: duty, eff: 1, deflect: 0, aperture: 8, phaseNs }, y);
  const read = parts => {
    const end = place('detector', 600, { aperture: 160 }, 20);
    traceMet(40, 200, [line('pulsedlaser', 800, { pulseWidthFs: widths[0] }), line('pulsedlaser', 1030, { pulseWidthFs: widths[1], pulsePhaseNs: delayNs }, 40), aom(offsets[0], 0), aom(offsets[1], 40), ...parts, end]);
    return signal(end);
  };
  return { watts: read([crystal, sum]), reading: mixReading(crystal.id), after: read([crystal]), before: read([]) };
};

test('a pulse a femtosecond longer changes nothing where gates cut long pulses', () => {
  for (const [duty, offsets, watts] of [[0.5, [0.2, -6], 0.05 / 3 * Math.SQRT2], [0.4, [0.2, -4.9], 0]]) for (const width of [3e6, 3000001]) {
    const { watts: got, before, after, reading } = gatedPair({ widths: [3e6, width], duty, offsets });
    close(got, watts, 1e-6, `${width} fs, duty ${duty}`);
    close(after, before, 1e-9, 'balance');
    assert.equal(reading.state, watts ? 'mixing' : 'blocked');
  }
});

test('a pulse that its gate rejects stays rejected, in every crystal', () => {
  // One gate passes only even pulses and the other only odd ones; the pulses
  // overlap by their tails alone.
  const apart = gatedPair({ offsets: [2, 2], delayNs: 4, rateMHz: 40 });
  assert.equal(apart.watts, 0);
  assert.equal(apart.reading.fromCentres, true);
  assert.match(mixStateText(apart.reading), /never .* timed from the centre of each pulse/);
  close(apart.after, apart.before, 1e-9, 'balance');
  // The sum frequency of odd pulses meets even ones of a third laser in a second crystal.
  const aom = (x, phaseNs, y) => place('aom', x, { modulate: true, modShape: 'square', modFreqMHz: 40, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 20, phaseNs }, y);
  const total = (mix, only) => {
    const end = place('detector', 700, { aperture: 160 }, 20), second = Object.assign(mixer(360, 0, mix), { y: 20 });
    const infrared = y => line('pulsedlaser', 1030, { pulseWidthFs: 3e6, pulsePhaseNs: 2.5 }, y);
    traceScene(meet(-40, 330, meet(40, 130, [line('pulsedlaser', 800, { pulseWidthFs: 3e6 }), infrared(40), aom(60, 2, 0),
      Object.assign(mixer(160, 0, 0.5), { y: 20 }), place('filter', 230, { ftype: 'bandpass', center: 450.3, band: 20, length: 160 }, 20), infrared(-40), aom(300, 0.2, -40), second,
      ...(only ? [place('filter', 500, { ftype: 'bandpass', center: only, band: 20, length: 160 }, 20)] : []), end])));
    return signal(end);
  };
  assert.equal(total(0.5, 313.3), 0);
  close(total(0.5), total(0), 1e-9, 'second crystal');
});

test('a filter that makes the harmonic longer brings no rejected pulse back', () => {
  const aom = (x, phaseNs, more = {}) => place('aom', x, { modulate: true, modShape: 'square', modFreqMHz: 80, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 20, phaseNs, ...more });
  const band = (x, center, width) => place('filter', x, { ftype: 'bandpass', center, band: width, length: 16 });
  const run = (efficiency, gates, { extra = [], mix = 0, only } = {}) => {
    const end = place('detector', 600, { aperture: 160 });
    (extra.length ? list => traceMet(20, 165, list) : traceScene)([line('pulsedlaser', 1064, { pulseWidthFs: 1500 }), ...extra, gates[0], band(130, 1064, 1), mixer(200, efficiency, mix), ...gates.slice(1), ...(only ? [place('filter', 500, { ftype: 'bandpass', center: only, band: 20, length: 160 })] : []), end]);
    return signal(end);
  };
  // Every pulse is rejected.
  const closed = [aom(59.7, 0.2)];
  assert.equal(run(0, closed), 0);
  assert.equal(run(0.5, closed), 0);
  // Neither does a plot in time show them, in the probe or in the detector.
  const shown = gates => {
    const end = place('detector', 600, { aperture: 160 });
    traceScene([line('pulsedlaser', 1064, { pulseWidthFs: 1500 }), ...gates, band(130, 1064, 1), mixer(200, 0.5, 0), place('filter', 400, { ftype: 'bandpass', center: 532, band: 20, length: 160 }), end]);
    const pulse = detectorReading(end.id)?.pulse;   // none where nothing arrives
    return [probeAt(500, 0).pulse, ...probeBeamsAt(500, 0, 16).map(beam => beam.pulse), ...(pulse?.trains || [])].filter(Boolean).map(train => [0, 1, 2].map(k => pulseTransmissionAt(train, train.phaseNs + 12.5 * k)));
  };
  for (const seen of shown(closed)) assert.deepEqual(seen, [0, 0, 0]);
  for (const seen of shown([aom(59.7, 0.2, { modFreqMHz: 40, chopDuty: 0.65 })])) assert.deepEqual(seen.map(Boolean), [false, true, false]);
  // Every second one is, and a later modulator picks those.
  const odd = [aom(59.7, 0.2, { modFreqMHz: 40, chopDuty: 0.65 }), aom(300, -2, { modFreqMHz: 40 })];
  close(run(0.5, odd, { only: 532 }), 0, 1e-12, 'rejected pulses');
  // Cut in part, before a crystal that doubles and mixes.
  // The second laser joins the first behind the filter.
  const other = place('pulsedlaser', -52, { beamMode: 'line', wavelength: 800, pulseWidthFs: 3000 }, 20);
  assert.ok(run(0.5, [aom(59.7, 0.1991)], { extra: [other], mix: 0.5, only: 456.7 }) > 0.01, 'the two mix');
  assert.equal(run(0.5, [aom(59.7, 0.1991)], { extra: [other], only: 456.7 }), 0, 'and only then');
  for (const phaseNs of [0.1987, 0.1991, 0.1995, 0.2]) close(run(0.5, [aom(59.7, phaseNs)], { extra: [other], mix: 0.5 }), run(0, [aom(59.7, phaseNs)], { extra: [other] }), 1e-9, `balance at ${phaseNs} ns`);
});

test('a ramp that rises within a pulse is followed for pump and harmonic alike', () => {
  const read = (efficiency, more = []) => {
    const end = place('detector', 600, { aperture: 160 }), aom = (x, params) => place('aom', x, { modulate: true, modFreqMHz: 1, modShape: 'sawtooth', eff: 1, deflect: 0, aperture: 20, ...params });
    traceScene([line('pulsedlaser', 800, { pulseWidthFs: 3e5, repRateMHz: 2 }), aom(60, { phaseNs: 0, modSymmetry: 0.0004 }), aom(120, { phaseNs: 0.2, modSymmetry: 0.0004 }), mixer(200, efficiency, 0), ...more.map(params => aom(300, { phaseNs: 0, modDepth: 0, modFreqMHz: 80, ...params })), end]);
    return { watts: signal(end), said: notes(end).includes(MIXING_AVERAGED_NOTE) };
  };
  const { watts } = read(0);
  for (const more of [[], [{ modShape: 'sine' }], [{}]]) {
    close(read(0, more).watts, watts, 1e-9, 'without the crystal');
    close(read(0.5, more).watts, watts, 1e-9, 'behind it');
    assert.equal(read(0.5, more).said, true);
  }
});

test('gates that almost keep step with the pulses are counted and reported alike', () => {
  const read = (first, efficiency, second) => {
    const end = place('detector', 600, { aperture: 160 }), aom = (x, params) => place('aom', x, { modulate: true, modShape: 'square', chopDuty: 0.5, phaseNs: 0, eff: 1, deflect: 0, aperture: 20, ...params });
    traceScene([line('pulsedlaser', 800, { pulseWidthFs: 3e6 }), aom(60, first), mixer(200, efficiency, 0), ...(second ? [aom(300, second)] : []), end]);
    return { watts: signal(end), said: notes(end).includes(MIXING_AVERAGED_NOTE) };
  };
  // One that passes everything has no part in it, whatever its frequency.
  const slow = { modFreqMHz: 1.00001, phaseNs: 500 };
  for (const efficiency of [0, 0.5]) for (const second of [null, ...['sine', 'sawtooth'].map(modShape => ({ ...slow, modShape, modDepth: 0 }))]) close(read(slow, efficiency, second).watts, 0.5, 1e-9, `${efficiency} ${second?.modShape}`);
  // Every place in the turn comes up, also on an edge.
  const drifting = { modFreqMHz: 40.01 };
  for (const phaseNs of [1.2, 13.703126]) assert.equal(read(drifting, 0.5, { modFreqMHz: 39.99, phaseNs }).said, true, `offset ${phaseNs}`);
  assert.equal(read(drifting, 0, { modFreqMHz: 39.99, phaseNs: 1.2 }).said, false);
});

test('a modulator that only dims a beam mixes like a filter', () => {
  const read = (drive, more = []) => [800, 1030, 450.3].map(center => {
    const end = place('detector', 700, { aperture: 160 }, 20);
    traceMet(40, 200, [line('pulsedlaser', 800, {}, 40), line('pulsedlaser', 1030), place('eom', 60, { modulate: true, aperture: 8, a: 22.5, ...drive }), place('polarizer', 120, { pangle: -45, length: 12 }), ...more,
      Object.assign(mixer(250, 0, 0.5), { y: 20 }), place('filter', 500, { ftype: 'bandpass', center, band: 20, length: 160 }, 20), end]);
    return { watts: signal(end), said: notes(end).includes(MIXING_AVERAGED_NOTE) };
  });
  const alike = (a, b, name) => a.forEach((light, i) => { close(light.watts, b[i].watts, 1e-9, `${name}, line ${i}`); assert.equal(light.said, b[i].said, name); });
  const still = { driveMode: 'static', retardance: 0 }, switching = { driveMode: 'switching', switchMode: 'custom', switchFreqMHz: 40, switchDuty: 0.5, switchPhaseNs: 0 };
  // Half of every pulse passes, whether the drive is still or switches between equal states.
  const dimmed = read(still);
  [0.5, 0.25, 0.75].forEach((watts, i) => close(dimmed[i].watts, watts, 1e-9, `dimmed, line ${i}`));
  assert.ok(dimmed.every(light => !light.said));
  alike(read({ ...switching, retardanceLow: 0, retardanceHigh: 0 }), dimmed, 'equal states');
  // Half of every second pulse passes: as behind the still one and a modulator.
  const every2nd = place('aom', 150, { modulate: true, modShape: 'square', modFreqMHz: 40, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 8, phaseNs: 90 / C_MM_PER_NS });
  alike(read({ ...switching, retardanceLow: 180, retardanceHigh: 0 }), read(still, [every2nd]), 'none or half');
});

test('the zeroth order of an AOM is one beam to a mixing crystal', () => {
  const read = params => [800, 1030, 450.3].map(center => {
    const end = place('detector', 700, { aperture: 100 }, 20);
    traceMet(40, 300, [line('pulsedlaser', 800, {}, 40), line('pulsedlaser', 1030), place('aom', 60, { modulate: true, modShape: 'sine', modFreqMHz: 20, aperture: 8, phaseNs: 0, ...params }),
      Object.assign(mixer(400, 0, 0.5), { y: 20 }), place('filter', 500, { ftype: 'bandpass', center, band: 20, length: 120 }, 20), end]);
    if (center === 450.3) made = detectorReading(end.id).pulse;
    return signal(end);
  });
  let made;
  const alike = (a, b, name) => a.forEach((watts, i) => close(watts, b[i], 1e-6, `${name}, line ${i}`));
  const zeroth = { deflect: -60, zero: true };
  // The same pulses, once as what is left and once as what is diffracted.
  alike(read({ ...zeroth, eff: 0.4, modDepth: 0.5 }), read({ eff: 0.8, modDepth: 0.25, deflect: 0, zero: false, phaseNs: 25 }), 'zeroth and first');
  // An oscilloscope shows the mixed light at the rate of the AOM, over two of its periods.
  for (const params of [{ ...zeroth, eff: 0.4, modDepth: 0.5 }, { eff: 0.8, modDepth: 0.25, deflect: 0, zero: false }]) {
    read(params);
    close(slowestPeriodNs(made), 50, 1e-9, 'slowest period');
    const trace = scopeTrace(made.trains[0]);
    close(trace.modulationMHz, 20, 1e-9, 'modulation');
    close(trace.spanNs, 100, 1e-9, 'time window');
  }
  alike(read({ ...zeroth, eff: 0.5, modDepth: 1e-6 }), read({ ...zeroth, eff: 0.5, modDepth: 0 }), 'hardly modulated');
  alike(read({ ...zeroth, eff: 0, modDepth: 1 }), [0.5, 0.5, 1], 'no diffraction');
});

test('a probe reads light made from a dimmed beam as the detector does', () => {
  for (const drive of [{ driveMode: 'static', retardance: 0 }, { driveMode: 'switching', switchMode: 'custom', switchFreqMHz: 40, switchDuty: 0.5, switchPhaseNs: 0, retardanceLow: 0, retardanceHigh: 0 }]) {
    const end = place('detector', 700, { aperture: 100 }, 20);
    traceMet(40, 300, [line('pulsedlaser', 800, {}, 40), line('pulsedlaser', 1030), place('eom', 60, { modulate: true, aperture: 8, a: 22.5, ...drive }), place('polarizer', 120, { pangle: 85, length: 12 }),
      Object.assign(mixer(400, 0, 0.5), { y: 20 }), place('filter', 500, { ftype: 'bandpass', center: 450.3, band: 20, length: 120 }, 20), end]);
    const probed = probeBeamsAt(600, 0, 6).reduce((all, beam) => all + beam.power, 0);
    assert.ok(signal(end) > 0.5);
    close(probed, signal(end), 1e-6, drive.driveMode);
  }
});

test('light made from a nearly extinguished beam keeps its pulses in the plots', () => {
  // Dimmed by an analyzer to 3e-10, still or under a modulator that never changes it.
  for (const pangle of [85, 89.95, 89.999]) {
    const seen = [{ driveMode: 'static', retardance: 0 }, { driveMode: 'switching', switchMode: 'custom', switchFreqMHz: 40, switchDuty: 0.5, switchPhaseNs: 0, retardanceLow: 0, retardanceHigh: 0 }].map(drive => {
      const end = place('detector', 700, { aperture: 100 }, 20), probe = place('probe', 600, { prop: 'time', timeSpanNs: 50, sampleDiameterMm: 6 }, 0);
      const elements = meet(40, 300, [line('pulsedlaser', 800, { avgPowerW: 1 }, 40), line('pulsedlaser', 1030, { avgPowerW: 1 }), place('eom', 60, { modulate: true, aperture: 8, a: 22.5, ...drive }), place('polarizer', 120, { pangle, length: 12 }),
        Object.assign(mixer(400, 0, 0.5), { y: 20 }), place('filter', 500, { ftype: 'bandpass', center: 450.3, band: 20, length: 120 }, 20), end, probe]);
      traceScene(elements);
      const ray = probeAt(600, 0);
      return { spikes: (registry.probe.svg(probe, elements).match(/<line [^>]*stroke-linecap="round"/g) || []).length, height: Math.max(...scopeTrace(ray.pulse, { spanNs: 50 }).pulses.map(p => p.amplitude)),
        watts: probeAveragePowerW(ray, elements), meter: signal(end), trace: Math.max(...scopeTrace(detectorReading(end.id).pulse, { spanNs: 50 }).pulses.map(p => p.amplitude)) };
    });
    assert.ok(seen[0].spikes >= 4 && seen[0].meter > 0.49, `${pangle}`);
    // The oscilloscope's full height is one whole laser, here 1 W.
    close(seen[0].trace, seen[0].meter, 1e-6, `${pangle}, oscilloscope`);
    for (const key of ['spikes', 'height', 'watts', 'meter', 'trace']) close(seen[1][key], seen[0][key], 1e-6, `${pangle}, ${key}`);
  }
});

test('a detector says when a crystal took more from some pulses than from others', () => {
  const read = (efficiency, offset, gated = true, duty = 0.65) => {
    const end = place('detector', 600, { aperture: 160 }), aom = (x, phaseNs, chopDuty) => place('aom', x, { modulate: true, modShape: 'square', modFreqMHz: 40, chopDuty, eff: 1, deflect: 0, aperture: 20, phaseNs });
    traceScene([line('pulsedlaser', 800, { pulseWidthFs: 3e6 }), ...(gated ? [aom(60, 1.3, duty)] : []), mixer(200, efficiency, 0), ...(offset === null ? [] : [aom(300, offset, 0.5)]), end]);
    return { watts: signal(end), said: notes(end).includes(MIXING_AVERAGED_NOTE) };
  };
  close(read(0.5, null).watts, read(0, null).watts, 1e-9, 'balance');
  for (const offset of [null, -2, 10.5]) assert.equal(read(0.5, offset).said, true, `offset ${offset}`);
  // Also where pump and harmonic pass alike on average.
  for (const offset of [null, -2, 10.5]) assert.equal(read(0.5, offset, true, 0.5).said, true, `half duty, offset ${offset}`);
  // Ramps change within a pulse without a jump; a waveform of no depth does not.
  const ramps = (list, offset, efficiency = 0.5) => {
    const end = place('detector', 600, { aperture: 160 }), aom = (x, phaseNs, more) => place('aom', x, { modulate: true, modFreqMHz: 40, modDepth: 1, eff: 1, deflect: 0, aperture: 20, phaseNs, ...more });
    traceScene([line('pulsedlaser', 800, { pulseWidthFs: 1e7 }), ...list.map(([shape, phaseNs, more], i) => aom(60 + 60 * i, phaseNs, { modShape: shape, ...more })), mixer(200, efficiency, 0), aom(300, offset, { modShape: 'square', chopDuty: 0.5 }), end]);
    return { watts: signal(end), said: notes(end).includes(MIXING_AVERAGED_NOTE) };
  };
  const pair = [['sawtooth', -6, { modSymmetry: 0.5 }], ['sawtooth', -5.8]];
  for (const offset of [-5.2, 7.3]) assert.equal(ramps(pair, offset).said, true, `ramps, offset ${offset}`);
  close(ramps(pair, -5.2).watts + ramps(pair, 7.3).watts, ramps(pair, -5.2, 0).watts + ramps(pair, 7.3, 0).watts, 1e-9, 'balance of the ramps');
  for (const shape of ['sawtooth', 'sine']) assert.equal(ramps([[shape, 1.3, { modDepth: 0 }]], 7.3).said, false, `${shape} of no depth`);
  assert.equal(read(0, -2).said, false);
  assert.equal(read(0.5, -2, false).said, false, 'no modulator before the crystal');
});

test('the panel qualifies a "never" where one pulse is long and the other arrives apart', () => {
  const said = (widths, delayNs) => mixStateText(gatedPair({ widths, offsets: [0.4, 0.4], delayNs }).reading);
  assert.match(said([3e6, 200], 0.5), /never .* timed from the centre of each pulse/);
  assert.doesNotMatch(said([200, 200], 0), /centre of each pulse/);
});

test('gates before and after a crystal act together on the light it makes', () => {
  const aom = (x, phaseNs, more = {}) => place('aom', x, { modulate: true, modShape: 'square', modFreqMHz: 80, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 20, phaseNs, ...more });
  const passed = (efficiency, gates, only400 = false) => {
    const end = place('detector', 600, { aperture: 160 }), [before, after] = gates;
    traceScene([line('pulsedlaser', 800, { pulseWidthFs: 3e6 }), ...before, mixer(200, efficiency, 0), after, ...(only400 ? [place('filter', 400, { ftype: 'bandpass', center: 400, band: 20, length: 160 })] : []), end]);
    return signal(end);
  };
  // Both gates are open for a moment of the pump. The harmonic is √2 shorter, so
  // that moment is a √2 times larger part of it.
  const gates = [[aom(60, 0.2)], aom(300, -5.2)], pump = passed(0, gates);
  assert.ok(pump > 0.01 && pump < 0.02);
  close(passed(0.5, gates), pump * (1 + Math.SQRT2) / 2, 1e-4, 'half of it doubled');
  // A modulator that lets everything through changes nothing further on.
  for (const clear of [aom(60, 0, { modShape: 'sine', modDepth: 0 }), aom(60, -2)]) {
    close(passed(0.5, [[clear], aom(300, 2.2)], true), passed(0.5, [[], aom(300, 2.2)], true), 1e-9, 'clear modulator, end of the pulse');
    close(passed(0.5, [[clear], aom(300, 1.2)], true), passed(0.5, [[], aom(300, 1.2)], true), 1e-9, 'clear modulator, part of the pulse');
  }
});

test('a harmonic follows the edge of its pump without a jump', () => {
  // The pump is cut to its end, which a √2 shorter harmonic hardly reaches.
  const watts = (widthFs, only400) => {
    const end = place('detector', 600, { aperture: 160 }), aom = (x, phaseNs) => place('aom', x, { modulate: true, modShape: 'square', modFreqMHz: 80, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 20, phaseNs });
    traceScene([line('pulsedlaser', 800, { pulseWidthFs: widthFs }), aom(60, 1.3), mixer(200, only400 === null ? 0 : 0.5, 0), ...(only400 ? [place('filter', 400, { ftype: 'bandpass', center: 400, band: 20, length: 160 })] : []), end]);
    return signal(end);
  };
  close(watts(3110879, true), watts(3110878, true), 1e-6, '1 fs');
  for (const width of [2e6, 3e6, 3110879, 5e6]) close(watts(width), watts(width, null), 1e-9, `balance, ${width} fs`);
});

test('a second crystal takes exactly what it gives, also from gated long pulses', () => {
  for (const tilt of [-35, -20, 20]) for (const widthFs of [1e4, 3e6]) {
    const total = mix => {
      const end = place('detector', 600, { aperture: 160 }), first = Object.assign(mixer(200, 0, 0.5), { rot: tilt }), second = mixer(350, 0, mix);
      for (const crystal of [first, second]) crystal.params.aperture = 60;
      traceScene([line('pulsedlaser', 800, { beamMode: 'beam', beamWidth: 3, pulseWidthFs: widthFs }), line('pulsedlaser', 1030, { pulseWidthFs: widthFs }),
        place('aom', 60, { modulate: true, modShape: 'square', modFreqMHz: 80, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 60, phaseNs: 0.2 }), first, second, end]);
      return signal(end);
    };
    close(total(0.5), total(0), 1e-9, `${tilt}°, ${widthFs} fs`);
  }
});

test('a small change of a modulator frequency is not lost', () => {
  const total = (modFreqMHz, share) => {
    const crystal = Object.assign(mixer(250, 0, share), { y: -20 }), end = place('detector', 600, { aperture: 160 }, -20);
    crystal.params.aperture = 100;
    traceMet(-40, 200, [line('pulsedlaser', 1030, { beamMode: 'beam', beamWidth: 3 }), line('pulsedlaser', 800, {}, -40), place('aom', 60, { modulate: true, modShape: 'square', modFreqMHz, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 20, phaseNs: 0 }, 0, 20), crystal, end]);
    return signal(end) + untraced();
  };
  // One after the other in both directions: the second must not be taken for the first.
  for (const [frequency, watts] of [[160, 2], [160.0000001, 1.5], [160, 2], [160.0000002, 1.5]]) for (const share of [0.5, 0]) close(total(frequency, share), watts, 1e-9, `${frequency} MHz, share ${share}`);
});

test('light made from a gated pulse keeps the share that the gate let through', () => {
  // The light that a crystal makes is shorter than the pulses it is made from,
  // so a gate that cuts those would let it through whole, or not at all.
  const total = (pulseWidthFs, partner, share, crystals) => {
    const end = place('detector', 600, { aperture: 160 });
    const aom = place('aom', 60, { modulate: true, modShape: 'square', modFreqMHz: 80, chopDuty: 0.5, eff: 1, deflect: 0, aperture: 8, phaseNs: 0.2 });
    (partner ? list => traceMet(9, 200, list) : traceScene)([line('pulsedlaser', 800, { pulseWidthFs }), ...(partner ? [line('pulsedlaser', 1030, { pulseWidthFs: partner }, 9)] : []), aom, ...crystals.map(x => { const crystal = mixer(x, 0.5, share); crystal.params.aperture = 60; return crystal; }), end]);
    return signal(end) + untraced();
  };
  for (const width of [900, 1200, 1414, 3000, 1e5]) for (const partner of [0, 200, 5e4]) {
    const before = total(width, partner, 0, []);
    for (const share of [0, 0.5]) for (const crystals of [[250], [250, 400]]) close(total(width, partner, share, crystals), before, 1e-9, `${width} fs, partner ${partner}, share ${share}, ${crystals.length} crystals`);
  }
  close(total(1200, 0, 0, [250]), 0.615383, 1e-5, 'the bench that made light');
});

test('gates are said never to open together only where every pulse was counted', () => {
  const crystal = Object.assign(mixer(250, 0, 0.5), { y: 20 }), chop = (phaseNs, y) => place('chopper', 60, { modulate: true, frequencyHz: 1000, chopDuty: 0.4, diameter: 20, phaseNs }, y);
  crystal.params.aperture = 60;
  traceMet(40, 200, [line('pulsedlaser', 800, { repRateMHz: 2 }), line('pulsedlaser', 1030, { repRateMHz: 2 }, 40), chop(0, 0), chop(500000, 40), crystal]);
  const reading = mixReading(crystal.id);
  assert.equal(reading.state, 'blocked');
  assert.match(mixStateText(reading), /never let light of both beams through/);
  assert.match(mixStateText({ ...reading, sampled: true }), /no sampled pulse found/);
});
