// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Two pulses meet with the duration they have where they meet: glass, a filter or a
// compressor on the way changes it. In crystals and specimens, for what is made as for
// what the panels say (docs/physics/beam-overlap.md).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import '../sketch/js/detector-instruments.js';
import { channelWarning, createElement, mixStateText, newSampleChannel, specimenRamanReadout, specimenTimingReadout } from '../sketch/js/elements.js';
import { MIN_OVERLAP, detectorReading, mixReading, specimenIncidentBeams, specimenRamanReading, specimenTimingReading, traceScene } from '../sketch/js/raytrace.js';
import { transformLimitedBandwidthNm } from '../sketch/js/spectrum.js';
import { sceneFromFile } from '../tools/update-golden.mjs';
import { joinArm } from './fixtures/one-axis.js';

const C = 299.792458;   // nm/fs, and mm/ns
const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  el.rot = rot;
  Object.assign(el.params, params);
  return el;
};
const close = (actual, expected, tolerance, message) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual}, expected ${expected}`);
const signal = el => detectorReading(el.id)?.signal ?? 0;
const pulsed = (wavelength, x = 0, params = {}) => place('pulsedlaser', x, { wavelength, repRateMHz: 80, pulseWidthFs: 100, beamMode: 'line', avgPowerW: 1, ...params });
// A laser whose pulse, 100 fs at its shortest, leaves with this GDD.
const chirped = (wavelength, x, gdd, params = {}) => pulsed(wavelength, x, { transformLimited: false, bandwidth: transformLimitedBandwidthNm(100, wavelength), inputChirp: gdd < 0 ? 'negative' : 'positive', chirpGddFs2: Math.abs(gdd), ...params });
const gddOnTheWay = (gddFs2, x = 60) => place('pulsecompressor', x, { gddFs2 });
const crystal = (x, params = {}) => place('crystal', x, { convert: 'shg', efficiency: 0, mixEfficiency: 0.5, aperture: 80, ...params });
const specimen = (x, kind, params = {}) => place('sample', x, { aperture: 80, specimenType: 'nonlinear', transmitExc: true, transmission: 1, channels: [{ ...newSampleChannel(kind), eff: 0.5, ...params }] }, 0, 90);
const only = (x, center, band = 20) => place('filter', x, { ftype: 'bandpass', center, band, length: 200 });
const sum = (a, b) => 1 / (1 / a + 1 / b), cars = (pump, stokes) => 1 / (2 / pump - 1 / stokes);
const afterGdd = (fs, gdd) => fs * Math.sqrt(1 + (4 * Math.LN2 * gdd / fs ** 2) ** 2);
// What one of the three makes with these beams at x = 460, against what it makes at most.
const kinds = {
  crystal: { target: () => crystal(460), band: sum(800, 1040), full: 1, orders: [1, 1] },
  'specimen, sum frequency': { target: () => specimen(460, 'shg'), band: sum(800, 1040), full: 0.5, orders: [1, 1] },
  'specimen, CARS': { target: () => specimen(460, 'cars'), band: cars(800, 1040), full: 0.5, orders: [2, 1] },
};
function made(kind, beams) {
  const { target, band, full } = kinds[kind], at = target(), end = place('detector', 700, { aperture: 200 });
  traceScene([...beams, at, only(600, band), end]);
  const overlap = signal(end) / full, pulse = detectorReading(end.id)?.pulse;
  const all = (traceScene([...beams, at, end]), signal(end));
  return { at, overlap, pulse, all };
}
// The normalised overlap of two Gaussian envelopes of these durations, summed up point by point.
function integral(a, b, delay, [n, m]) {
  const envelope = (t, fs) => Math.exp(-4 * Math.LN2 * (t / fs) ** 2), reach = 4 * Math.max(a, b) + Math.abs(delay), steps = 40000;
  let top = 0, bottom = 0;
  for (let i = 0; i <= steps; i++) {
    const t = -reach + 2 * reach * i / steps;
    top += envelope(t, a) ** n * envelope(t - delay, b) ** m;
    bottom += envelope(t, a) ** n * envelope(t, b) ** m;
  }
  return top / bottom;
}

test('two pulses meet with the duration they arrive with, not the one they left with', () => {
  const late = 300 * C * 1e-6;   // 300 fs of path
  const long = afterGdd(100, 60000);
  for (const kind of Object.keys(kinds)) {
    const { orders, full } = kinds[kind];
    const expect = (name, beams, fs) => {
      const { overlap, at } = made(kind, beams), share = integral(fs, fs, 300, orders);
      close(overlap, share < MIN_OVERLAP ? 0 : share, 1e-6, `${kind}, ${name}`);
      return at;
    };
    expect('as they left', [pulsed(800), pulsed(1040, -late)], 100);
    expect('stretched on the way', [pulsed(800), pulsed(1040, -late), gddOnTheWay(60000)], long);
    expect('chirped by the laser', [chirped(800, 0, 60000), chirped(1040, -late, 60000)], long);
    expect('recompressed on the way', [chirped(800, 0, 60000), chirped(1040, -late, 60000), gddOnTheWay(-60000)], 100);
    // Whatever the durations, two that arrive together overlap in full.
    for (const gdd of [0, 60000]) close(made(kind, [pulsed(800), pulsed(1040), gddOnTheWay(gdd)]).overlap, 1, 1e-9, `${kind}, together, ${gdd} fs²`);
    assert.ok(full > 0);
  }
});

test('what the panels say agrees with what comes out', () => {
  const late = 300 * C * 1e-6;
  for (const [name, beams, works] of [
    ['stretched', [pulsed(800), pulsed(1040, -late), gddOnTheWay(60000)], true],
    ['recompressed', [chirped(800, 0, 60000), chirped(1040, -late, 60000), gddOnTheWay(-60000)], false],
  ]) {
    const { at, overlap } = made('specimen, CARS', beams), channel = at.params.channels[0];
    const raman = specimenRamanReading(at.id, channel), timing = specimenTimingReading(at.id), warning = channelWarning(channel, specimenIncidentBeams(at.id));
    assert.equal(overlap > 0, works, name);
    assert.equal(raman.state, works ? 'resolved' : 'unsynchronized', name);
    assert.equal(timing.state, works ? 'mixing' : 'unsynchronized', name);
    if (works) {
      // Chirped alike, a delay moves the Raman shift that is probed: light comes out there.
      close(raman.pump.durationFs, afterGdd(100, 60000), 1e-6, 'pump duration');
      assert.equal(raman.delayShift, 'computed');
      assert.ok(Math.abs(raman.shiftCm - raman.carrierShiftCm) > 10);
      assert.match(specimenRamanReadout(raman), /probed/);
      assert.equal(warning, null);
    } else {
      assert.match(specimenRamanReadout(raman), /arrive 300 fs apart, so nothing is excited/);
      assert.match(warning, /CARS is not drawn/);
    }
    const mixing = made('crystal', beams).at;
    assert.equal(mixReading(mixing.id).state, works ? 'mixing' : 'unsynchronized', name);
    assert.doesNotMatch(mixStateText(mixReading(mixing.id)) + specimenTimingReadout(timing), /not known/);
  }
});

test('stimulated Raman and trains of two rates are timed the same way', () => {
  const late = 300 * C * 1e-6;
  const srs = beams => { const at = specimen(460, 'srs', { transferEff: 0.1 }); traceScene([...beams, at]); return specimenTimingReading(at.id); };
  for (const rate of [80, 40]) {
    // At one rate a modulator says which beam gives; at half the rate the slower train does.
    const gate = rate === 80 ? joinArm([{ ...pulsed(1040), x: -late }, place('aom', 60, { modulate: true, modShape: 'square', modFreqMHz: 10, duty: 0.5, eff: 1, deflect: 0, aperture: 30 })], { at: 200 }) : [pulsed(1040, -late, { repRateMHz: rate })];
    const short = srs([pulsed(800), ...gate]), long = srs([pulsed(800), ...gate, gddOnTheWay(60000, 260)]);
    assert.equal(short.state, 'unsynchronized', `${rate} MHz`);
    assert.equal(long.state, 'mixing', `${rate} MHz`);
    close(long.overlap, integral(afterGdd(100, 60000), afterGdd(100, 60000), 300, [1, 1]), 1e-6, `${rate} MHz`);
    if (rate === 40) assert.equal(long.ratio, 2);
  }
});

test('any two arriving pulses overlap as the integral of their envelopes says', () => {
  let seed = 20261225;
  const random = (lo, hi) => { seed = (seed * 1103515245 + 12345) % 2147483648; return lo + (hi - lo) * seed / 2147483648; };
  for (let i = 0; i < 60; i++) {
    const kind = Object.keys(kinds)[i % 3], { orders } = kinds[kind];
    const [ta, tb, chirpA, gddA, gddB, both, delay] = [random(40, 400), random(40, 400), random(-20000, 20000), random(-20000, 20000), random(-20000, 20000), random(-10000, 10000), random(-600, 600)];
    // One arm with a chirped laser, one without; dispersion in each and in both together.
    const first = [pulsed(800, 0, { transformLimited: false, bandwidth: transformLimitedBandwidthNm(ta, 800), inputChirp: chirpA < 0 ? 'negative' : 'positive', chirpGddFs2: Math.abs(chirpA) }), gddOnTheWay(gddA)];
    const second = joinArm([{ ...pulsed(1040, 0, { pulseWidthFs: tb }), x: -delay * C * 1e-6 }, gddOnTheWay(gddB)], { at: 200 });
    const { overlap, all } = made(kind, [...first, ...second, gddOnTheWay(both, 300)]);
    const expected = integral(afterGdd(ta, chirpA + gddA + both), afterGdd(tb, gddB + both), delay, orders);
    close(overlap, expected < MIN_OVERLAP ? 0 : expected, 2e-4, `${i}: ${kind}`);
    if (kind === 'crystal') close(all, 2, 1e-9, `${i}: power`);
  }
});

test('the colours of a pulse behind glass come as one stretched pulse', () => {
  const arm = delay => joinArm([{ ...pulsed(1040), x: -delay * C * 1e-6 }, place('glassrod', 200, { material: 'nsf11', rodlen: 100, dia: 25 })], { at: 350 });
  const probe = crystal(460), end = place('detector', 460, { aperture: 80 });
  traceScene([...arm(0), end]);
  const lengthFs = detectorReading(end.id).pulse.stretchedPulseWidthFs;
  assert.ok(lengthFs > 340 && lengthFs < 370, `${lengthFs}`);
  // How much later than the other beam it comes, by the power of its colours.
  traceScene([pulsed(800), ...arm(0), probe]);
  const beams = specimenIncidentBeams(probe.id), slow = beams.filter(b => b.wl > 900), all = slow.reduce((total, b) => total + b.power, 0);
  assert.ok(slow.length > 1, 'it is traced as several colours');
  const lag = (slow.reduce((total, b) => total + b.power * b.opl, 0) / all - beams.find(b => b.wl < 900).opl) / C * 1e6;
  for (const kind of Object.keys(kinds)) {
    const { orders } = kinds[kind], at = delay => made(kind, [pulsed(800, -lag * C * 1e-6), ...arm(delay)]);
    const most = at(0).overlap;
    let last = Infinity;
    for (const delay of [0, 60, 120, 200, 280, 340, 600]) {
      const { overlap } = at(delay), expected = integral(100, lengthFs, delay, orders);
      close(overlap / most, expected < MIN_OVERLAP ? 0 : expected, 2e-3, `${kind}, ${delay} fs`);
      assert.ok(overlap < last, `${kind}: the later, the less`);
      last = overlap;
    }
  }
});

test('behind a prism compressor a pulse is as short as a detector there reads it', async () => {
  const file = new URL('../Examples/Ultrashort Pulses/Prism compressor — undoing the chirp of a glass rod.json', import.meta.url);
  const load = async () => sceneFromFile(await readFile(file, 'utf8')).elements;
  for (const i of [1, 2]) {
    const elements = await load(), instrument = elements.filter(el => el.type === 'autocorrelator')[i], bench = elements.filter(el => el.type !== 'autocorrelator');
    const face = place('detector', instrument.x, { aperture: 40 }, instrument.y, instrument.rot);
    traceScene([...bench, face]);
    const lengthFs = detectorReading(face.id).pulse.stretchedPulseWidthFs;
    // The same place with a specimen, whose Raman panel states the duration it works with,
    // and a second laser that comes with the pulse through the last mirrors.
    const at = place('sample', instrument.x, { aperture: 80, specimenType: 'nonlinear', transmitExc: true, transmission: 1, channels: [{ ...newSampleChannel('cars'), eff: 0.5 }] }, instrument.y, instrument.rot + 90);
    traceScene([...bench, at]);
    const [beam] = specimenIncidentBeams(at.id);
    assert.ok(beam, `line ${i}`);
    const joining = [place('dichroic', instrument.x - 30, { dtype: 'shortpass', cutoff: 950, length: 20 }, instrument.y, -45), place('pulsedlaser', instrument.x - 30, { wavelength: 1040, repRateMHz: 80, pulseWidthFs: 100, avgPowerW: 1, beamMode: 'line' }, instrument.y - 100, 90)];
    at.params.channels[0].requireOverlap = false;
    traceScene([...bench, ...joining, at]);
    const reading = specimenRamanReading(at.id, at.params.channels[0]);
    if (lengthFs > 0) close(reading.pump.durationFs, lengthFs, 1e-3 * lengthFs, `line ${i}`);
    else assert.equal(reading.pump.durationFs, null, `line ${i}`);
  }
});

test('a filter that lengthens a pulse lengthens the time in which it mixes', () => {
  const band = place('filter', 100, { ftype: 'bandpass', center: 1040, band: 3, length: 40 }), arm = delay => joinArm([{ ...pulsed(1040), x: -delay * C * 1e-6 }, band], { at: 300 });
  const end = place('detector', 460, { aperture: 80 });
  traceScene([...arm(0), end]);
  const lengthFs = detectorReading(end.id).pulse.stretchedPulseWidthFs;
  assert.ok(lengthFs > 900, `${lengthFs}`);
  for (const kind of Object.keys(kinds)) {
    const most = made(kind, [pulsed(800), ...arm(0)]).overlap;
    for (const delay of [300, 900]) close(made(kind, [pulsed(800), ...arm(delay)]).overlap / most, integral(100, lengthFs, delay, kinds[kind].orders), 1e-6, `${kind}, ${delay} fs`);
  }
});

test('on a tilted element the colours behind glass are timed the same', () => {
  const arm = [...joinArm([{ ...pulsed(1040, 0, { beamMode: 'beam', beamWidth: 3 }), x: -40 }, place('glassrod', 200, { material: 'nsf11', rodlen: 100, dia: 25 })], { at: 350 })];
  for (const kind of Object.keys(kinds)) {
    const at = (turn, lead) => {
      const target = kinds[kind].target();
      target.rot += turn;
      traceScene([pulsed(800, lead, { beamMode: 'beam', beamWidth: 3 }), ...arm, target]);
      return { beams: specimenIncidentBeams(target.id), reading: kind === 'crystal' ? mixReading(target.id) : specimenTimingReading(target.id) };
    };
    const { beams } = at(0, 0), slow = beams.filter(b => b.wl > 900), power = slow.reduce((total, b) => total + b.power, 0);
    const lead = beams.find(b => b.wl < 900).opl - slow.reduce((total, b) => total + b.power * b.opl, 0) / power - 150 * C * 1e-6;
    const straight = at(0, lead).reading.overlap;
    assert.ok(straight > 0.3 && straight < 0.9, `${kind}: ${straight}`);
    for (const turn of [5, 25, -25, 180]) close(at(turn, lead).reading.overlap, straight, 1e-6, `${kind}, ${turn}°`);
  }
});

test('the light two pulses make lasts as long as both are there', () => {
  // 1.667 ps pulses make a long sum, recompressed ones a short one, whatever they left with.
  for (const [name, beams, fs] of [
    ['stretched', [pulsed(800), pulsed(1040, -1e-6), gddOnTheWay(60000)], afterGdd(100, 60000)],
    ['recompressed', [chirped(800, 0, 60000), chirped(1040, -1e-6, 60000), gddOnTheWay(-60000)], 100],
  ]) for (const kind of ['crystal', 'specimen, sum frequency']) {
    const { pulse } = made(kind, beams);
    close(pulse.stretchedPulseWidthFs, fs / Math.SQRT2, 1e-3, `${kind}, ${name}`);
    close(pulse.pulseWidthFs, fs / Math.SQRT2, 1e-3, `${kind}, ${name}, as it leaves`);
  }
});

test('a crystal gives out what it receives, also of pulses compressed behind a modulator', () => {
  // The modulator cuts into the long pulses, a compressor makes them short (Andrea, #372).
  for (const phaseNs of [0.2, 0.2002]) for (const gdd of [0, -60000]) for (const efficiency of [0, 0.3]) {
    const beams = [chirped(800, 0, 60000), chirped(1040, 0, 60000), place('aom', 112, { modulate: true, modShape: 'square', modFreqMHz: 80, duty: 0.5, eff: 1, deflect: 0, aperture: 30, phaseNs }), ...(gdd ? [gddOnTheWay(gdd, 200)] : [])];
    const power = (...crystals) => { const end = place('detector', 700, { aperture: 200 }); traceScene([...beams, ...crystals, end]); return signal(end); };
    const before = power();
    assert.ok(before > 0.9 && before < 1.2, 'the modulator cuts the pulses');
    close(power(crystal(400, { efficiency })), before, 1e-9, `${phaseNs} ns, ${gdd} fs², doubling ${efficiency}`);
    close(power(crystal(400, { efficiency }), crystal(500, { efficiency: 0.3 })), before, 1e-9, `${phaseNs} ns, ${gdd} fs², doubling ${efficiency}, two crystals`);
  }
});

test('the light of trains at f and f/2 lasts as long as both pulses are there', () => {
  for (const [name, beams, fs] of [
    ['stretched', [pulsed(800), pulsed(1040, 0, { repRateMHz: 40 }), gddOnTheWay(60000)], afterGdd(100, 60000)],
    ['recompressed', [chirped(800, 0, 60000), chirped(1040, 0, 60000, { repRateMHz: 40 }), gddOnTheWay(-60000)], 100],
  ]) {
    const { pulse } = made('specimen, CARS', beams);
    close(pulse.pulseWidthFs, fs / Math.sqrt(3), 1e-3, name);
    close(pulse.stretchedPulseWidthFs, fs / Math.sqrt(3), 1e-3, `${name}, on the detector`);
  }
});

test('Finding time zero reads the same in either order of the sources', async () => {
  const file = new URL('../Examples/Ultrashort Pulses/Finding time zero — sum frequency of two beams.json', import.meta.url), text = await readFile(file, 'utf8');
  const [one, other] = [list => list, list => list.reverse()].map(order => {
    const scene = sceneFromFile(text), elements = order(scene.elements);
    traceScene(elements, scene.beams || []);
    const { mixed, pulseWidthFs, stretchedPulseWidthFs, dispersionModel, transformLimited, transformLimitFs } = detectorReading(elements.find(el => el.type === 'spectrometer').id).pulse;
    return { mixed, dispersionModel, transformLimited, transformLimitFs, widths: [pulseWidthFs, stretchedPulseWidthFs].map(fs => fs.toFixed(6)) };
  });
  assert.equal(one.mixed, false);
  assert.deepEqual(other, one);
});

test('two lasers of nearly one duration stay two settings where their shapes or arriving durations differ', () => {
  // Read as one, the first of them decided what an autocorrelator shows (Andrea, #372).
  for (const [name, params, gdd] of [['shape', { pulseWidthFs: 2001, pulseShape: 'sech2' }, 0], ['arriving duration', { pulseWidthFs: 2000.5 }, 288000]]) for (const reversed of [false, true]) {
    const end = place('autocorrelator', 460), beams = [pulsed(800, 0, { pulseWidthFs: 2000 }), ...joinArm([pulsed(1040, 0, params), ...(gdd ? [gddOnTheWay(gdd)] : [])], { at: 200 })];
    traceScene([...(reversed ? beams.reverse() : beams), end]);
    const { pulse } = detectorReading(end.id);
    assert.equal(pulse.trains.length, 2);
    assert.equal(pulse.mixed, true, name);
  }
});

test('where the arriving duration is not known, the one it left with counts, and the panels say so', () => {
  // Light mixed from two pulses has a duration, but no phase that is known here: what a
  // compressor does to it nobody can tell. A second element mixes it with a third laser.
  const blue = sum(800, 1040), left = 100 / Math.SQRT2;
  const bench = (target, x) => [pulsed(800), pulsed(1040, -1e-6), crystal(200), gddOnTheWay(3000, 260), only(300, blue), ...joinArm([{ ...pulsed(1550), x }], { at: 350, cutoff: 1000 }), target];
  const first = crystal(460), arrival = beam => beam.opl + (beam.pulse.phaseNs || 0) * C;
  traceScene(bench(first, 0));
  const beams = specimenIncidentBeams(first.id), lag = arrival(beams.find(b => b.wl < 500)) - arrival(beams.find(b => b.wl > 1500));
  for (const kind of ['crystal', 'specimen']) for (const delay of [0, 60]) {
    const at = kind === 'crystal' ? crystal(460) : specimen(460, 'shg');
    traceScene(bench(at, -lag - delay * C * 1e-6));
    const reading = kind === 'crystal' ? mixReading(at.id) : specimenTimingReading(at.id), text = kind === 'crystal' ? mixStateText(reading) : specimenTimingReadout(reading);
    close(reading.overlap, integral(left, 100, delay, [1, 1]), 1e-6, `${kind}, ${delay} fs`);
    // Together, no duration matters.
    if (delay) assert.match(text, /How long the 452\.2 nm pulse is here is not known, so it is timed with the duration it left its source with/, kind);
    else assert.doesNotMatch(text, /not known/, kind);
  }
});
