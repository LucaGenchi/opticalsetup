// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// The average power a beam probe reads behind a modulator: what a power meter
// in the same place would read, the pulses the modulator stops left out.

import test from 'node:test';
import assert from 'node:assert/strict';
import '../sketch/js/detector-instruments.js';
import { createElement, registry } from '../sketch/js/elements.js';
import { enhancedReading } from '../sketch/js/detector-measurements.js';
import { detectorReading, probeAt, probeBeamsAt, probePowerAt, traceScene } from '../sketch/js/raytrace.js';
import { probeAveragePowerW, probeBeamWeights } from '../sketch/js/probe.js';
import { spectrumSupport } from '../sketch/js/spectrum.js';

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
    const { probe, meter, all } = read([laser(), aom(100, { chopDuty })]);
    near(probe, chopDuty, `duty ${chopDuty}`, 1e-3);
    near(probe, meter, `duty ${chopDuty}, meter`);
    near(probeAveragePowerW(probeAt(460, 0), all), meter, `duty ${chopDuty}, from one ray`);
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

test('a modulator that stops some colours of a drawn-out pulse leaves the others in the probe', () => {
  // 160 mm of glass spreads the colours of a 30 fs pulse in time, red first, and
  // the drive closes within it: only 810 to 840 nm pass (Andrea, #357).
  for (const beamMode of ['line', 'beam']) {
    const read = phaseNs => {
      const all = [laser({ beamMode, beamWidth: 4, pulseWidthFs: 30 }), place('glassrod', 140, { rodlen: 160, dia: 20, material: 'nbk7' }),
        ...(phaseNs === null ? [] : [aom(345, { modFreqMHz: 80, chopDuty: 0.5, phaseNs, aperture: 20 })]), place('powermeter', 500, { aperture: 60 })];
      traceScene(all);
      const beams = probeBeamsAt(460, 0, 10), [beam] = beams, single = probeAt(460, 0);
      assert.equal(beams.length, 1, 'one beam');
      near(single.wl, beam.wl, 'the same alone');
      near(single.bw, beam.bw, 'as wide alone');
      return { watts: probeAveragePowerW(single, all), beam, band: spectrumSupport(beam.spec), detector: detectorReading(all.at(-1).id) };
    };
    const open = read(null), cut = read(7.7), closed = read(4);
    near(open.beam.wl, 800, 'whole pulse', 0.01);
    assert.ok(cut.beam.power > 0.1 && cut.beam.power < 0.3, `part of the power: ${cut.beam.power}`);
    near(cut.beam.power, cut.detector.signal, 'its power');
    if (beamMode === 'line') near(cut.watts, cut.detector.signal, 'its power from one ray');
    near(cut.band[0], 810, 'from', 0.1);
    near(cut.band[1], 840, 'to', 0.1);
    assert.ok(cut.beam.wl > 810 && cut.beam.wl < 840);
    // The pulse record and its timing are those of the whole pulse. Its duration
    // here is not: the colours that pass are only a part of it, as a detector says.
    assert.equal(cut.beam.pulse.pulseWidthFs, open.beam.pulse.pulseWidthFs);
    assert.ok(open.beam.pulse.durationFs > 600, `whole: ${open.beam.pulse.durationFs}`);
    assert.equal(cut.detector.pulse.stretchedPulseWidthFs, null);
    assert.equal(cut.beam.pulse.durationFs, null);
    assert.equal(cut.beam.pulse.durationIssue, cut.detector.pulse.dispersionModel);
    near(closed.beam.pulse.durationFs, open.beam.pulse.durationFs, 'a stopped pulse keeps its duration');
    near(cut.beam.oplMm, open.beam.oplMm, 'its path');
    assert.equal(closed.beam.power, 0);
    near(closed.beam.wl, 800, 'a stopped pulse keeps its colours', 0.01);
  }
});

test('the two states behind a switching EOM are those of the colours that pass', () => {
  // A Faraday rotator turns each colour by its own angle, so the light the drive
  // lets through has another angle than the whole pulse (Andrea, #357).
  const angle = s => (Math.atan2(s.s2, s.s1) * 90 / Math.PI + 180) % 180;
  for (const beamMode of ['line', 'beam']) {
    const read = (phaseNs, switched) => {
      traceScene([laser({ beamMode, beamWidth: 4, pulseWidthFs: 30 }), place('glassrod', 140, { rodlen: 160, dia: 20, material: 'nbk7' }),
        ...(phaseNs === null ? [] : [aom(345, { modFreqMHz: 80, chopDuty: 0.5, phaseNs, aperture: 20 })]), place('faraday', 450, { fieldT: 2, lengthMm: 60, aperture: 20 }),
        ...(switched ? [place('eom', 560, { modulate: true, driveMode: 'switching', switchMode: 'flip', switchFreqMHz: 1, switchDuty: 0.25, aperture: 20 })] : [])]);
      return [probeBeamsAt(660, 0, 5)[0], probeAt(660, 0)];
    };
    const whole = angle(read(null, false)[0].stokes);
    for (const [phaseNs, name] of [[null, 'no drive'], [7.7, 'part of the colours'], [4, 'none pass']]) {
      const incoming = angle(read(phaseNs, false)[0].stokes);
      if (phaseNs === 7.7) assert.ok(incoming - whole > 20, `${incoming} against ${whole}`);
      else near(incoming, whole, name);
      for (const beam of read(phaseNs, true)) {
        near(angle(beam.polMod.stokesLow), incoming, `${name}, low`, 1e-6);
        near(Math.abs(angle(beam.polMod.stokesHigh) - incoming), 90, `${name}, high`, 1e-6);
      }
    }
  }
});

test('an AOM in step with the EOM gives each state its own colours', () => {
  // Every other pulse passes the AOM whole while the EOM is low, and only its
  // red colours while it is high. A polarizer at 0° and 45° gives the reference.
  const angle = s => (Math.atan2(s.s2, s.s1) * 90 / Math.PI + 180) % 180;
  const front = [laser({ pulseWidthFs: 30 }), place('glassrod', 140, { rodlen: 160, dia: 20, material: 'nbk7' }),
    aom(345, { modFreqMHz: 40, chopDuty: 0.75, phaseNs: 7.7, aperture: 20 }), place('faraday', 450, { fieldT: 2, lengthMm: 60, aperture: 20 })];
  // The second drive switches while the pulse crosses the EOM, colour after colour.
  for (const [phaseNs, expected] of [[0, [28.1, 143.83]], [2.16735, [27.69, 125.44]]]) {
    traceScene([...front, place('eom', 560, { modulate: true, driveMode: 'switching', switchMode: 'flip', switchFreqMHz: 40, switchDuty: 0.5, switchPhaseNs: phaseNs, aperture: 20 })]);
    const readings = [probeBeamsAt(660, 0, 5)[0], probeAt(660, 0)];
    // The pulses of one state alone, let through by an AOM in the EOM's place.
    const alone = offsetNs => {
      const through = pangle => {
        const all = [...front, aom(560, { modFreqMHz: 40, chopDuty: 0.5, phaseNs: offsetNs, aperture: 20 }), place('polarizer', 620, { pangle, length: 30 }), place('powermeter', 700, { aperture: 60 })];
        traceScene(all);
        return enhancedReading(all.at(-1), all).detectedPowerW;
      };
      return angle({ s1: through(0) - through(90), s2: through(45) - through(135) });
    };
    const low = alone(phaseNs + 12.5), high = (alone(phaseNs) + 90) % 180;
    near(low, expected[0], 'low', 0.01);
    near(high, expected[1], 'high', 0.01);
    for (const { polMod } of readings) {
      near(angle(polMod.stokesLow), low, 'low state', 1e-6);
      near(angle(polMod.stokesHigh), high, 'high state', 1e-6);
    }
  }
});

test('the duration weighs each colour by what the modulator passes of it, as a detector does', () => {
  // Behind an 805 nm longpass one of the three colours left passes the AOM only
  // half of the time (Andrea, #358).
  for (const beamMode of ['line', 'beam']) {
    const all = [laser({ beamMode, beamWidth: 4, pulseWidthFs: 30 }), place('glassrod', 140, { rodlen: 160, dia: 20, material: 'nbk7' }),
      place('filter', 235, { ftype: 'longpass', cutoff: 805, length: 30 }), aom(345, { modFreqMHz: 40, chopDuty: 0.75, phaseNs: 7.7, aperture: 20 }), place('detector', 500, { aperture: 60 })];
    traceScene(all);
    const expected = detectorReading(all.at(-1).id).pulse.stretchedPulseWidthFs;
    near(expected, 197.12, 'detector', 0.01);
    near(probeBeamsAt(460, 0, 10)[0].pulse.durationFs, expected, beamMode, 1e-6);
    near(probeAt(460, 0).pulse.durationFs, expected, `${beamMode}, alone`, 1e-6);
  }
});
