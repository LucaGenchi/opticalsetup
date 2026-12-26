// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Phase matching in the crystal element, traced (step P6,
// docs/physics/phase-matching.md). Angles, factors and pulses are checked
// against validation/reference/phase_matching.py.
import test from 'node:test';
import assert from 'node:assert/strict';

import '../sketch/js/detector-instruments.js';
import { createElement, matchingReadoutText, mixStateText, registry } from '../sketch/js/elements.js';
import { detectorReading, matchingReading, mixReading, traceScene } from '../sketch/js/raytrace.js';
import { phaseMatchingAcceptance, phaseMatchingAngle, plateMismatch, signChanges, sincSquared, smoothPhase } from '../sketch/js/phase-matching.js';
import { enhancedReading } from '../sketch/js/detector-measurements.js';
import { joinArm } from './fixtures/one-axis.js';

const D = Math.PI / 180;
const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  Object.assign(el.params, params);
  el.rot = rot;
  return el;
};
const close = (a, b, tol, label = '') => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);
const cw = (params = {}) => place('cwlaser', -300, { beamMode: 'line', wavelength: 800, pol: 90, ...params });
const pulsed = (params = {}) => place('pulsedlaser', -300, { beamMode: 'line', wavelength: 800, pulseWidthFs: 100, pol: 90, ...params });
const bbo = (params = {}, rot = 0) => place('crystal', 0, { convert: 'shg', material: 'bbo', cutDeg: 29.2108265, lengthMm: 1, efficiency: 0.4, ...params }, 0, rot);
function read(source, crystal, ...between) {
  const detector = place('detector', 300, { aperture: 60 });
  const all = [source, ...between, crystal, detector].flat();
  traceScene(all);
  const reading = detectorReading(detector.id);
  const band = (wl, span = 20) => (reading?.spectrum || []).filter(s => Math.abs(s.wavelength - wl) <= span).reduce((sum, s) => sum + s.power, 0);
  return { reading, band, total: reading?.signal || 0, matching: matchingReading(crystal.id) };
}

test('at the phase-matching angle, s-polarized light converts with the set efficiency', () => {
  const { band, total } = read(cw(), bbo());
  close(band(400), 0.4, 1e-6, '400 nm');
  close(band(800), 0.6, 1e-6, '800 nm left');
  close(total, 1, 1e-6, 'power');
});

test('the default crystal does not use the material: any angle and polarization convert alike', () => {
  assert.equal(registry.crystal.params.find(p => p.key === 'material').def, 'set');
  for (const [pol, rot] of [[0, 0], [90, 5], [30, -5]]) {
    const crystal = place('crystal', 0, { convert: 'shg', efficiency: 0.4 }, 0, rot);
    const { band, matching } = read(cw({ pol }), crystal);
    close(band(400), 0.4, 1e-9, `pol ${pol}, turned ${rot}`);
    assert.deepEqual(matching, []);
  }
});

test('turning the crystal tunes it: sinc² of the plate at the real angle, both ways, from either side', () => {
  for (const rot of [0.1, -0.1, 0.3, -2]) for (const side of [0, 180]) {
    const { band, total } = read(cw(), bbo({}, rot + side));
    const nt = Math.sin(rot * D), found = plateMismatch({ material: 'bbo', lengthMm: 1, wavelengthNm: 800, nt1: nt, axis: { m: Math.cos(29.2108265 * D), t: Math.sin(29.2108265 * D) } });
    const mirrored = plateMismatch({ material: 'bbo', lengthMm: 1, wavelengthNm: 800, nt1: -nt, axis: { m: Math.cos(29.2108265 * D), t: Math.sin(29.2108265 * D) } });
    const factors = [found, mirrored].map(f => sincSquared(f.halfPhase));
    assert.ok(factors.some(f => Math.abs(0.4 * f - band(400)) < 1e-6), `turned ${rot + side}: ${band(400)} vs ${factors.map(f => 0.4 * f)}`);
    close(total, 1, 1e-6, 'power');
  }
  // The two senses differ: the axis is on one side of the normal.
  assert.ok(Math.abs(read(cw(), bbo({ cutDeg: 28.9 }, 0.5)).band(400) - read(cw(), bbo({ cutDeg: 28.9 }, -0.5)).band(400)) > 0.1);
});

test('only the s part converts, taken twice, and the light made is p', () => {
  for (const [pol, expected] of [[90, 0.4], [0, 0], [45, 0.1], [60, 0.4 * 0.75 ** 2]]) {
    const { band, total } = read(cw({ pol }), bbo());
    close(band(400), expected, 1e-6, `pol ${pol}`);
    close(total, 1, 1e-6, 'power');
  }
  const alone = read(cw({ pol: 45 }), bbo({ transmitPump: false }));
  close(alone.reading.normalizedStokes.s1, 1, 1e-9, 'the harmonic is p');
  // What is left lost it from its s part: 0.5 p, 0.4 s of the 0.9.
  const left = read(cw({ pol: 45 }), bbo(), place('filter', 200, { ftype: 'longpass', cutoff: 600 }));
  close(left.total, 0.9, 1e-6, 'left');
  close(left.reading.normalizedStokes.s1, (0.5 - 0.4) / 0.9, 1e-6, 'its polarization');
});

test('a half-wave plate at 45° switches the conversion on', () => {
  const turned = read(cw({ pol: 0 }), bbo(), place('hwp', -50, { a: 45 }));
  const none = read(cw({ pol: 0 }), bbo());
  close(none.band(400), 0, 1e-9, 'p-polarized');
  close(turned.band(400), 0.4, 1e-6, 'turned to s');
});

test('light the crystal has no data for passes undoubled, and the panel says so', () => {
  const crystal = bbo();
  const { band, matching } = read(cw({ wavelength: 350 }), crystal);
  close(band(350), 1, 1e-9, 'all of it passes');
  assert.match(matching[0].issue, /188–5200 nm/);
  assert.match(matchingReadoutText(crystal.params, crystal), /350 nm: not doubled, .*188–5200 nm/);
  assert.match(phaseMatchingAngle('bbo', 400).issue, /no angle/);
});

test('a longer crystal narrows the harmonic of a short pulse and lengthens it', () => {
  const at = lengthMm => read(pulsed(), bbo({ lengthMm, transmitPump: false })).reading;
  const thin = at(0.01), thick = at(1), long = at(3);
  close(thin.pulse.stretchedPulseWidthFs, 100 / Math.SQRT2, 0.05, 'thin crystal: τ/√2');
  assert.ok(thick.pulse.stretchedPulseWidthFs > 2 * thin.pulse.stretchedPulseWidthFs);
  // Long enough for the two colours to separate, the harmonic's field is a box
  // as long as the difference of their group delays, 192.6 fs/mm, with edges
  // smoothed by E² (field FWHM 100 fs). The intensity is half where the field
  // is 1/√2, 0.5449 standard deviations inside each edge.
  const edge = 0.5449 * 100 / (2 * Math.sqrt(2 * Math.LN2));
  close(long.pulse.stretchedPulseWidthFs, 3 * 192.6 - 2 * edge, 3, 'group delay over 3 mm');
  assert.ok(thin.signal > thick.signal && thick.signal > long.signal);
});

test('glass before the crystal: the samples of one pulse convert as the pulse does', () => {
  // A thin rod, so that the pulse reaches the crystal hardly stretched.
  const rod = place('glassrod', -50, { rodlen: 1, dia: 20, material: 'silica', transEff: 100 });
  const sampled = read(pulsed(), bbo({ transmitPump: false }), rod).reading, whole = read(pulsed(), bbo({ transmitPump: false })).reading;
  const passed = read(pulsed(), place('crystal', 0, { convert: 'shg', efficiency: 0.4, transmitPump: false }), rod).reading.signal / 0.4;
  assert.ok(Math.abs(passed - 1) > 1e-6 || sampled.pulse.gddFs2 > 1, 'the rod is in the beam');
  close(sampled.signal / passed / whole.signal, 1, 0.02, 'power');
  close(sampled.pulse.stretchedPulseWidthFs / whole.pulse.stretchedPulseWidthFs, 1, 0.02, 'duration');
});

test('a sech² pulse keeps its converted power, and its harmonic declines a duration once its band is cut', () => {
  const { reading } = read(pulsed({ pulseShape: 'sech2' }), bbo({ lengthMm: 3, transmitPump: false }));
  assert.ok(reading.signal > 0);
  assert.equal(Number.isFinite(reading.pulse.stretchedPulseWidthFs), false);
});

test('a second doubling of a cut harmonic never reads the sign record of the first', () => {
  const second = place('crystal', 100, { convert: 'shg', efficiency: 0.4, transmitPump: false });
  const { reading } = read(pulsed({ wavelength: 1064 }), second, bbo({ cutDeg: 22.83, lengthMm: 5, transmitPump: false }));
  assert.ok(reading.signal > 0);
  assert.equal(reading.pulse.fieldSignChanges, undefined);
});

// Two beams on one axis, joined by a dichroic (fixtures/one-axis.js).
function pair({ pols = [90, 90], cutDeg = 25.93, material = 'bbo' } = {}) {
  const source = (id, wavelength, pol) => Object.assign(place('pulsedlaser', 0, { wavelength, pulseWidthFs: 200, repRateMHz: 80, power: 1, dia: 2, pol }), { id });
  const crystal = Object.assign(place('crystal', 300, { convert: 'shg', material, cutDeg, lengthMm: 0.2, efficiency: 0.2, mixEfficiency: 0.4, mixDfg: material === 'bbo', aperture: 80 }), { id: 'c' });
  const detector = Object.assign(place('detector', 600, { aperture: 120 }), { id: 'd' });
  traceScene([source('a', 1030, pols[0]), ...joinArm([source('b', 800, pols[1])], { long: false }), crystal, detector]);
  const reading = detectorReading('d');
  return { mix: mixReading('c'), signal: reading.signal, band: (wl, span = 8) => (reading.spectrum || []).filter(s => Math.abs(s.wavelength - wl) <= span).reduce((sum, s) => sum + s.power, 0) };
}
test('the sum frequency of two beams is phase matched at an angle of its own', () => {
  const free = pair({ material: 'set' }), at = pair(), off = pair({ cutDeg: 29.2 });
  close(at.band(450.3) / free.band(450.3), 1, 0.02, 'as without phase matching');
  assert.ok(at.band(400) < 0.01 * free.band(400), 'while 800 nm is not doubled there');
  assert.ok(off.band(450.3) < 0.02 * at.band(450.3), 'at the angle for 800 nm');
  assert.ok(off.band(400) > 0.5 * free.band(400), 'which is doubled');
  close(at.signal, free.signal, 1e-6, 'power');
  close(at.mix.match.phase, 1, 0.01, 'the reading');
  assert.match(mixStateText(at.mix), /phase matching leaves (9\d(\.\d)?|100)%/);
  assert.equal(at.mix.dfgWl, null, 'difference frequency is not modelled with a material');
  assert.equal(at.band(3582.6, 200), 0);
});
test('the sum frequency needs both beams s-polarized', () => {
  const crossed = pair({ pols: [0, 90] });
  assert.equal(crossed.band(450.3), 0);
  assert.equal(crossed.mix.state, 'unmatched');
  assert.match(mixStateText(crossed.mix), /both beams have to be s-polarized/);
  close(pair({ pols: [45, 90] }).band(450.3) / pair().band(450.3), 0.5, 0.02, 'half of one beam');
});

test('the kernel: zeros of sinc, widths and limits', () => {
  assert.deepEqual(signChanges(x => x, -1, 1), []);
  signChanges(x => x, -7, 10).forEach((x, i) => close(x, [-2, -1, 1, 2, 3][i] * Math.PI, 1e-9));
  assert.deepEqual(signChanges(() => null, 0, 1), []);
  assert.equal(sincSquared(0), 1);
  // An acceptance wider than the crystal's data or ±30° of turn is not given.
  const thin = phaseMatchingAcceptance('bbo', 800, 0.01);
  assert.ok(thin.turnDeg > 25);
  // Halving the length doubles the turn it accepts.
  close(phaseMatchingAcceptance('bbo', 800, 1).turnDeg / phaseMatchingAcceptance('bbo', 800, 2).turnDeg, 2, 1e-3);
});

test('malformed settings are bounded and never reach the trace', () => {
  for (const params of [{ lengthMm: NaN }, { lengthMm: -3 }, { lengthMm: 1e9 }, { cutDeg: 'x' }, { cutDeg: 1e6 }, { material: 'nope' }]) {
    const crystal = bbo(params), { total } = read(cw(), crystal);
    close(total, 1, 1e-6, JSON.stringify(params));
    assert.ok(typeof registry.crystal.svg(crystal) === 'string' && !registry.crystal.svg(crystal).includes('NaN'));
    assert.ok(!matchingReadoutText(crystal.params, crystal).includes('NaN'));
  }
});

test('the panel follows the crystal as it is turned: its readouts are refreshed after every edit', () => {
  assert.equal(registry.crystal.liveReadouts, true);
  const crystal = bbo(), panel = () => registry.crystal.params.find(p => p.key === 'matchState').readout(crystal.params, crystal);
  read(cw(), crystal);
  const before = panel();
  crystal.rot = 0.5;
  read(cw(), crystal);
  assert.match(before, /leaves 100%/);
  assert.notEqual(panel(), before);
});

test('the phase read from a few dozen waves is the phase of the waves themselves', () => {
  // The widest case in use: a 15 fs pulse's harmonic in 20 mm of BBO, met at 10°.
  const axis = { m: Math.cos(29.2 * D), t: Math.sin(29.2 * D) };
  const exact = nm => plateMismatch({ material: 'bbo', axis, lengthMm: 20, wavelengthNm: 2 * nm, nt1: Math.sin(10 * D) }).halfPhase;
  const smooth = smoothPhase(exact, 350, 450);
  for (let nm = 350; nm <= 450; nm += 0.37) close(smooth(nm), exact(nm), 1e-3, `${nm} nm`);
  assert.equal(smoothPhase(() => null, 1, 2)(1.5), null);
  // Doubling 380 nm reaches the end of the data, 188 nm: nothing past it, and
  // the same phase up to it.
  const edge = nm => { const found = plateMismatch({ material: 'bbo', axis, lengthMm: 1, wavelengthNm: 2 * nm }); return found.issue ? null : found.halfPhase; };
  const partly = smoothPhase(edge, 185, 195);
  assert.equal(partly(187.9), null);
  for (const nm of [188.001, 188.1, 190, 194.9]) close(partly(nm), edge(nm), 1e-3, `${nm} nm`);
});

// Andrea's review of #374.
const crossing = (pols = [90, 90]) => [[800, -1, pols[0]], [1030, 2, pols[1]]].map(([wavelength, deg, pol]) =>
  place('cwlaser', -300 * Math.cos(deg * D), { beamMode: 'line', wavelength, pol, power: 1 }, -300 * Math.sin(deg * D), deg));
test('the sum frequency of two crossing beams leaves between them, where their momenta add', () => {
  const at = (deg, material = 'bbo') => {
    const detector = place('detector', 319, { aperture: 4 }, 300 * Math.tan(deg * D));
    traceScene([...crossing(), place('crystal', 0, { convert: 'shg', material, cutDeg: 25.9, lengthMm: 0.2, efficiency: 0.2, mixEfficiency: 0.5, aperture: 80 }), detector]);
    return (detectorReading(detector.id)?.spectrum || []).filter(s => Math.abs(s.wavelength - 450.27) < 5).reduce((sum, s) => sum + s.power, 0);
  };
  const deg = Math.asin((Math.sin(-D) / 800 + Math.sin(2 * D) / 1030) / (1 / 800 + 1 / 1030)) / D;
  close(deg, 0.311, 1e-3, 'the direction');
  assert.ok(at(deg) > 0.5, 'it lands there');
  assert.equal(at(-1), 0, 'and not along the shorter wavelength');
  assert.ok(at(-1, 'set') > 0.5, 'which it follows without a material, as before');
});

test('a focused pulse lasts as long whichever side its rays come from', () => {
  const at = (cutDeg, rot) => read(pulsed({ beamMode: 'beam', beamWidth: 1 }), bbo({ cutDeg, lengthMm: 0.5, transmitPump: false }, rot), place('lens', -100, { f: 100 })).reading;
  const one = at(29.2, 0.3), other = at(-29.2, -0.3);
  close(one.signal, other.signal, 1e-12, 'power');
  close(one.pulse.stretchedPulseWidthFs, other.pulse.stretchedPulseWidthFs, 1e-9, 'duration');
  // Longer than from a thin crystal, no longer than its slowest rays.
  assert.ok(one.pulse.stretchedPulseWidthFs > 71 && one.pulse.stretchedPulseWidthFs < 120, `${one.pulse.stretchedPulseWidthFs}`);
});

test('of light a modulator switches, each state converts and loses by its own s part', () => {
  const eom = () => place('eom', -100, { modulate: true, driveMode: 'switching', aperture: 40 });
  for (const source of [cw(), pulsed({ pulseWidthFs: 2000 })]) {
    const behind = pangle => {
      const crystal = bbo({ lengthMm: 0.01 }), detector = place('detector', 300, { aperture: 60 });
      traceScene([source, eom(), crystal, place('filter', 50, { ftype: 'longpass', cutoff: 600 }), place('polarizer', 120, { pangle }), detector]);
      return detectorReading(detector.id)?.signal || 0;
    };
    close(behind(0), 0.5, 1e-6, 'the p half is untouched');
    close(behind(90), 0.3, 1e-6, 'the s half gave 40 %');
  }
});

test('two beams mix behind a switching modulator only through a polarizer, which makes it a gate', () => {
  // Rates, modulator frequency and offset; the light behind the polarizer and
  // the sum frequency expected of it (Andrea's reviews of #374).
  const bench = ({ rates = [80, 80], switchFreqMHz = 80, switchPhaseNs, polarizer, own = false, efficiency = 0 }) => {
    const source = (id, wavelength, repRateMHz) => Object.assign(place('pulsedlaser', 0, { wavelength, avgPowerW: 1, beamWidth: 2, pulseWidthFs: 2000, repRateMHz, pol: 90 }), { id });
    const eom = x => place('eom', x, { modulate: true, driveMode: 'switching', aperture: 40, switchFreqMHz, switchPhaseNs });
    const crystal = Object.assign(place('crystal', 400, { convert: 'shg', material: 'bbo', cutDeg: 25.93, lengthMm: 0.2, efficiency, mixEfficiency: 0.4, aperture: 80 }), { id: 'c' });
    const detector = place('detector', 700, { aperture: 120 });
    const list = [source('a', 1030, rates[0]), ...(own ? [eom(80)] : []), ...joinArm([source('b', 800, rates[1]), ...(own ? [eom(120)] : [])], { long: false }), ...(own ? [] : [eom(230)]),
      ...(polarizer ? [place('polarizer', 280, { pangle: 90 })] : []), crystal, detector];
    const watts = () => { traceScene(list); return enhancedReading(detector, list)?.detectedPowerW || 0; };
    crystal.params.convert = 'none';
    const before = watts();
    crystal.params.convert = 'shg';
    const after = watts();
    return { before, after, text: mixStateText(mixReading('c')),
      sfg: (detectorReading(detector.id)?.spectrum || []).filter(s => Math.abs(s.wavelength - 450.27) < 6).reduce((sum, s) => sum + s.power, 0) };
  };
  for (const [setup, passed, sfg] of [
    [{ switchPhaseNs: 3 }, 2, 0.8], [{ switchPhaseNs: 9 }, 0, 0],
    [{ rates: [80, 40], switchFreqMHz: 40, switchPhaseNs: 3 }, 1.5, 0.6], [{ rates: [80, 40], switchFreqMHz: 40, switchPhaseNs: 16 }, 0.5, 0],
    [{ rates: [40, 80], switchFreqMHz: 40, switchPhaseNs: 16 }, 0.5, 0],
  ]) {
    const name = JSON.stringify(setup), gated = bench({ ...setup, polarizer: true });
    close(gated.before, passed, 1e-3, `${name}: behind the polarizer`);
    close(gated.after, gated.before, 1e-3, `${name}: power`);
    close(gated.sfg, sfg, 0.005, `${name}: sum frequency`);
    const bare = bench(setup);
    assert.equal(bare.sfg, 0, `${name}: declined without it`);
    close(bare.after, 2, 1e-4, `${name}: and all of the light passes`);
    assert.match(bare.text, /Put a polarizer behind the modulator/);
  }
  // Doubling goes on beside it, with an EOM in each arm too.
  for (const own of [false, true]) for (const switchPhaseNs of [0.2, 3, 9]) {
    const { before, after, sfg } = bench({ own, switchPhaseNs, efficiency: 0.3 });
    close(before, 2, 1e-4, 'all of the light arrives');
    close(after, before, 1e-4, `own ${own}, ${switchPhaseNs} ns: power`);
    assert.equal(sfg, 0, 'and none mixes');
  }
});

test('a switch edge inside a long pulse takes from the pump what the harmonic carries', () => {
  for (const pol of [90, 45]) for (const switchPhaseNs of [-1.5, -0.5, 0, 0.5, 1.5, 3, 13]) {
    const crystal = place('crystal', 400, { convert: 'shg', material: 'bbo', cutDeg: 29.2, lengthMm: 1, efficiency: 0.4 }), detector = place('detector', 600, { aperture: 60 });
    const list = [place('pulsedlaser', 0, { wavelength: 800, avgPowerW: 1, pulseWidthFs: 3e6, repRateMHz: 1, pol, beamMode: 'line' }),
      place('eom', 230, { modulate: true, driveMode: 'switching', aperture: 40, switchFreqMHz: 1, switchPhaseNs }), crystal, detector];
    traceScene(list);
    close(enhancedReading(detector, list).detectedPowerW, 1, 1e-6, `${pol}°, ${switchPhaseNs} ns`);
  }
});

test('the polarizer is suggested for pulses, not for continuous beams', () => {
  const source = (id, wavelength) => Object.assign(place('cwlaser', 0, { wavelength, power: 1, dia: 2, pol: 90 }), { id });
  traceScene([source('a', 1030), ...joinArm([source('b', 800)], { long: false }), place('eom', 230, { modulate: true, driveMode: 'switching', aperture: 40 }),
    Object.assign(place('crystal', 300, { convert: 'shg', material: 'bbo', cutDeg: 25.93, lengthMm: 0.2, aperture: 80 }), { id: 'c' })]);
  assert.match(mixStateText(mixReading('c')), /With two pulsed beams.*of continuous light it knows only the average/);
});

test('a beam in several pairs keeps its p part', () => {
  const source = (wavelength, pol) => cw({ wavelength, pol, power: 1 }), detector = place('detector', 300, { aperture: 60 });
  traceScene([source(790, 90), source(800, 45), source(810, 90), bbo({ cutDeg: 29.2, lengthMm: 0.1, efficiency: 0.1, mixEfficiency: 0.6 }), detector]);
  const left = detectorReading(detector.id).spectrum.filter(s => Math.abs(s.wavelength - 800) < 2).reduce((sum, s) => sum + s.power, 0);
  assert.ok(left >= 0.5, `${left}`);
});

test('an acceptance is found wherever the data reach', () => {
  // 1036 to 2400 nm: further down than half the wavelength would be.
  close(phaseMatchingAcceptance('bbo', 2000, 0.1).bandNm, 1364.2, 0.5, 'both half-power points');
  assert.equal(phaseMatchingAcceptance('bbo', 800, 0.001).turnDeg, Infinity);
  const crystal = bbo({ lengthMm: 0.01 });
  read(cw(), crystal);
  assert.match(matchingReadoutText(crystal.params, crystal), /A narrow line met head-on keeps half within/);
});
