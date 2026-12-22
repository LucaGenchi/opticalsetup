// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The second and third harmonic of a pulse, traced (docs/physics/
// harmonic-pulses.md). The rules themselves are checked against
// validation/reference/harmonic_pulses.py.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createElement } from '../sketch/js/elements.js';
import { traceScene, detectorReading, probeAt, mixReading, opoReading } from '../sketch/js/raytrace.js';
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

// --- What a filter, a compressor or another crystal does to it --------------

const doubler = (x, params = {}) => place('crystal', x, { convert: 'shg', efficiency: 0.3, transmitPump: false, ...params });
const band = (x, center, width) => place('filter', x, { ftype: 'bandpass', center, band: width });

test('the harmonic of a filtered pulse lies where sums of the frequencies left can', () => {
  // 1092–1096 nm of a 1064 nm pulse, cut behind glass, doubles to 546–548 nm.
  const made = read(laser(), rod(30), band(60, 1094, 4), doubler(90));
  close(made.probe.wl, 547, 1e-6, 'wavelength');
  close(read(laser(), rod(30), band(60, 1094, 4), doubler(90), band(130, 547, 2.2)).signal, made.signal, 1e-9, 'all of it passes 545.9–548.1 nm');
  // The same light filtered before the glass gives the same band.
  close(read(laser(), band(8, 1094, 4), rod(30), doubler(90)).probe.wl, 547, 1, 'filtered before the glass, each sample inside 546–548 nm');
  const sample = place('sample', 100, { specimenType: 'nonlinear', transmitExc: false, channels: [{ ...newSampleChannel('shg'), eff: 0.5 }] }, 0, 90);
  close(read(laser(), rod(30), band(60, 1094, 4), sample).probe.wl, 547, 1e-6, 'in a specimen');
});

test('a filtered pulse behind glass does not mix with itself, and separate bands still mix', () => {
  const on = doubler(90), off = doubler(90, { mixEfficiency: 0 });
  const mixing = read(laser(), rod(30), band(60, 1064, 90), on);
  assert.equal(mixReading(on.id).state, 'oneBeam');
  assert.equal(mixing.pulse.trains.length, 1);
  close(mixing.signal, read(laser(), rod(30), band(60, 1064, 90), off).signal, 1e-12, 'no light from mixing');
  // Two channels an AOTF selects from one continuum, behind glass, are two
  // colours: 1000 and 1100 nm sum to 523.81 nm.
  const xtal = place('crystal', 200, { convert: 'shg', efficiency: 0.3, aperture: 60 });
  traceScene([place('sclaser', -52, { temporalMode: 'pulsed', beamMode: 'line', scMin: 900, scMax: 1200, pulseWidthFs: 500 }), rod(30),
    place('aotf', 100, { channels: [{ wl: 1000, eff: 1 }, { wl: 1100, eff: 1 }], passband: 4, deflect: 0, showDepleted: false }), xtal]);
  const reading = mixReading(xtal.id);
  assert.notEqual(reading.state, 'oneBeam');
  close(reading.wl ?? reading.pairs?.[0]?.wl, 523.81, 0.05, 'sum frequency');
});

test('a filtered pulse gives its harmonic one duration, wherever its chirp came from', () => {
  // 60 nm at 1064 nm cut to 30 nm, with 2500 fs²: authored in the laser, or
  // added by a compressor before the filter.
  const source = extra => laser({ transformLimited: false, bandwidth: 60, inputChirp: 'positive', chirpGddFs2: 0, ...extra });
  const authored = read(source({ chirpGddFs2: 2500 }), band(60, 1064, 30), doubler(90)).pulse;
  const onPath = read(source(), place('pulsecompressor', 20, { gddFs2: 2500 }), band(60, 1064, 30), doubler(90)).pulse;
  close(authored.stretchedPulseWidthFs, 82.10, 0.05, 'authored');
  close(onPath.stretchedPulseWidthFs, authored.stretchedPulseWidthFs, 1e-6, 'on the path');
  assert.equal(read(source({ chirpGddFs2: 2500 }), band(60, 1064, 30), doubler(90), rod(130)).pulse.stretchedPulseWidthFs, null, 'none after more glass');
});

test('a sech² pulse is at its limit when its whole phase vanishes', () => {
  // Authored by its bandwidth with no chirp, or with a chirp a compressor
  // takes out: 12 nm at 1064 nm is a 99.1 fs limit, 68.1 fs of harmonic.
  const source = gdd => laser({ pulseShape: 'sech2', transformLimited: false, bandwidth: 12, inputChirp: gdd < 0 ? 'negative' : 'positive', chirpGddFs2: Math.abs(gdd) });
  const limit = read(source(0)).pulse.stretchedPulseWidthFs, expected = limit * 0.6873879674;
  close(read(source(0), doubler(90)).pulse.stretchedPulseWidthFs, expected, 1e-6, 'no chirp');
  close(expected, 68.14, 0.01);
  close(read(source(5000), place('pulsecompressor', 20, { gddFs2: -5000 }), doubler(90)).pulse.stretchedPulseWidthFs, expected, 1e-6, 'compressed');
  assert.equal(read(source(5000), doubler(90)).pulse.dispersionModel, HARMONIC_SECH_CHIRPED);
});

test('doubling twice is the fourth harmonic, or declined where the shape is not known', () => {
  const twice = pump => read(pump, doubler(40), doubler(120)).pulse;
  close(twice(laser()).stretchedPulseWidthFs, 15, 1e-9, 'Gaussian: τ / √4');
  close(twice(laser({ pulseShape: 'sech2', pulseWidthFs: 100 })).stretchedPulseWidthFs, 100 * Math.acosh(2 ** (1 / 8)) / Math.acosh(Math.SQRT2), 1e-6, 'sech⁸');
  const filtered = read(laser(), band(10, 1064, 20), doubler(40), doubler(120)).pulse;
  assert.equal(filtered.stretchedPulseWidthFs, null);
  assert.equal(filtered.dispersionModel, HARMONIC_UNKNOWN);
});

test('light another element generated has no field to raise, whatever its wavelength', () => {
  const line = outWl => place('crystal', 20, { convert: 'custom', outWl, efficiency: 0.5, transmitPump: false });
  for (const wl of [1080, 1200]) {
    const { pulse } = read(laser(), line(wl), doubler(90));
    assert.equal(pulse.stretchedPulseWidthFs, null, `${wl} nm`);
    assert.equal(pulse.dispersionModel, HARMONIC_UNKNOWN);
  }
});

// --- Cascades of a cut band, and what an OPO makes of a harmonic ------------

test('the harmonic of a cut band is a cut band: doubled again it stays where its sums lie', () => {
  // 1092–1096 nm → 546–548 nm → 273–274 nm.
  const chain = [laser(), rod(30), band(60, 1094, 4), doubler(90), doubler(120)];
  const made = read(...chain);
  close(made.probe.wl, 273.5, 1e-6, 'fourth harmonic');
  close(read(...chain, band(160, 273.5, 1.2)).signal, made.signal, 1e-9, 'all of it passes 272.9–274.1 nm');
});

test('two bands cut from one continuum stay two colours after a doubler', () => {
  const xtal = place('crystal', 230, { convert: 'shg', efficiency: 0.3, aperture: 60 });
  const first = place('crystal', 160, { convert: 'shg', efficiency: 0.3, mixEfficiency: 0, transmitPump: false, aperture: 60 });
  const sum = glass => {
    traceScene([place('sclaser', -52, { temporalMode: 'pulsed', beamMode: 'line', scMin: 900, scMax: 1200, pulseWidthFs: 500 }), ...glass,
      place('aotf', 100, { channels: [{ wl: 1000, eff: 1 }, { wl: 1100, eff: 1 }], passband: 4, deflect: 0, showDepleted: false }), first, xtal]);
    const reading = mixReading(xtal.id);
    assert.notEqual(reading.state, 'oneBeam');
    return reading.wl ?? reading.pairs?.[0]?.wl;
  };
  // 500 and 550 nm sum to 261.905 nm, sampled by glass or not.
  close(sum([]), 261.905, 0.05, 'without glass');
  close(sum([rod(30)]), 261.905, 0.05, 'behind glass');
});

const opo = params => place('crystal', 150, { convert: 'opo', pumpWl: 532, pumpAcceptanceNm: 20, signalWl: 800, linewidthMode: 'signal', signalLinewidthCm: 300, efficiency: 0.5,
  transmitPump: false, outputPhase: 'positiveChirp', durationFactor: 1, ...params });
const signalPulse = (...elements) => { const crystal = elements.at(-1); traceScene(elements); return opoReading(crystal.id).pulses.signal; };

test('an OPO times its outputs from the pump that arrives', () => {
  // One 60 nm Gaussian with 2500 fs², authored or added by a compressor.
  const source = gdd => laser({ transformLimited: false, bandwidth: 60, inputChirp: 'positive', chirpGddFs2: gdd });
  const compressor = place('pulsecompressor', 20, { gddFs2: 2500 });
  const pump = read(source(2500), doubler(90)).pulse.stretchedPulseWidthFs;
  close(signalPulse(source(2500), doubler(90), opo()).outputDurationFs, pump, 1e-6, 'authored');
  close(signalPulse(source(0), compressor, doubler(90), opo()).outputDurationFs, pump, 1e-6, 'on the path');
  close(signalPulse(source(0), compressor, doubler(90), opo({ durationFactor: 2 })).outputDurationFs, 2 * pump, 1e-6, 'twice the pump');
});

test('an OPO claims no duration from a pump that has none, except at its own limit', () => {
  // A sech² harmonic behind glass.
  const chain = [laser({ pulseShape: 'sech2', pulseWidthFs: 100 }), doubler(20), rod(60)];
  for (const outputPhase of ['positiveChirp', 'unknown']) {
    const crystal = opo({ outputPhase });
    const signal = signalPulse(...chain, crystal);
    assert.equal(signal.outputDurationFs, null, outputPhase);
    assert.ok(signal.durationUnknown);
    assert.equal(read(...chain, crystal, band(180, 800, 60)).pulse.stretchedPulseWidthFs, null);
  }
  const limited = signalPulse(...chain, opo({ outputPhase: 'transformLimited' }));
  assert.ok(limited.outputDurationFs > 0 && limited.transformLimited);
});

test('an OPO behind glass shows the duration its detector reads, and its transform limit ignores the pump', () => {
  const chain = params => [laser({ wavelength: 800, pulseWidthFs: 50 }), rod(50), opo({ pumpWl: 800, pumpAcceptanceNm: 40, signalWl: 1200, ...params })];
  const shown = signalPulse(...chain()).outputDurationFs;
  assert.ok(shown > 50.5, `${shown} fs`);
  const { trains } = read(...chain(), band(190, 1200, 20)).pulse;
  close(trains.length, 1, 0);
  close(shown, read(laser({ wavelength: 800, pulseWidthFs: 50 }), rod(50)).pulse.stretchedPulseWidthFs, 1e-6, 'the pump at the crystal');
  // No dispersion of the pump changes an output at its own limit.
  const limit = glass => signalPulse(laser({ wavelength: 800, pulseWidthFs: 50 }), ...glass, opo({ pumpWl: 800, signalWl: 1200, outputPhase: 'transformLimited' })).outputDurationFs;
  close(limit([place('pulsecompressor', 20, { gddFs2: 5000 })]), limit([]), 1e-9, 'compressor');
});
