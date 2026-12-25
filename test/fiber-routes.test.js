// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from '../sketch/js/elements.js';
import { mixOverlap } from '../sketch/js/parametric.js';
import { traceScene, detectorReading, fiberReading, probeBeamsAt, mixReading, specimenIncidentBeams } from '../sketch/js/raytrace.js';
import { bandOverlap } from './fixtures/two-bands.js';
import '../sketch/js/detector-instruments.js';
import { joinArm } from './fixtures/one-axis.js';

const place = (type, x, params = {}, y = 0, rot = 0) => {
  const el = createElement(type, x, y);
  el.rot = rot;
  Object.assign(el.params, params);
  return el;
};
const close = (got, want, tolerance, message = '') => assert.ok(Math.abs(got - want) <= tolerance, `${message}: ${got}, expected ${want}`);
const pulsed = (wavelength, params = {}) => place('pulsedlaser', -52, { beamMode: 'line', wavelength, pulseWidthFs: 200, ...params });
const mixer = (x, efficiency, mixEfficiency) => place('crystal', x, { convert: 'shg', efficiency, mixEfficiency, aperture: 60 });
const fiber = (id, pts, params = {}) => ({ id, kind: 'fiber', pts, propagate: true, inputNA: 0.9, lossDbPerM: 0, width: 20,
  out0: { mode: 'diverge', na: 0.0005 }, out1: { mode: 'diverge', na: 0.0005 }, ...params });

test('a pulse that a fiber brings back to its crystal is not averaged with its first pass', () => {
  // The return comes 1.4 ns late, so the crystal mixes on the first pass only.
  const loop = fiber('loop', [{ x: 260, y: 0 }, { x: 300, y: 0 }, { x: 300, y: -15 }, { x: 260, y: -15 }], { inputNA: 0.22, width: 4 });
  const read = beams => {
    const crystal = mixer(100, 0.2, 0.4);
    traceScene([pulsed(800), pulsed(1030), crystal, place('dichroic', 200, { dtype: 'longpass', cutoff: 900, length: 12 }, 0, 45)], beams);
    return { state: mixReading(crystal.id).state, lines: probeBeamsAt(150, 0, 3).map(b => [b.wl, b.power]) };
  };
  const without = read([]), returned = read([loop]);
  assert.equal(returned.state, 'mixing');
  assert.equal(returned.lines.length, 5);
  returned.lines.forEach(([wl, power], i) => { close(wl, without.lines[i][0], 1e-6, 'line'); close(power, without.lines[i][1], 1e-9, `${wl} nm`); });
});

test('a crystal and a probe behind a fiber tell two arms of a pulse apart', () => {
  const relay = fiber('one', [{ x: 400, y: 0 }, { x: 500, y: 0 }]);
  const crystal = mixer(700, 0, 0);
  traceScene([place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode: 'line' }, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45),
    ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), place('delayline', 325, { delayMm: side === 1 ? 2 : 0, aperture: 30 }, 75 * side, -45 * side)]), crystal], [relay]);
  for (const beams of [probeBeamsAt(600, 0, 8), specimenIncidentBeams(crystal.id)]) {
    assert.equal(beams.length, 2);
    for (const beam of beams) close(beam.power, 0.5, 1e-9, 'arm');
  }
  const [early, late] = probeBeamsAt(600, 0, 8);
  // The delay line's 2 mm, there as set.
  close(late.arrivalNs - early.arrivalNs, 2 / 299.792458, 1e-9, 'delay');
});

// Optics that cut a pulse into wavelength samples and leave them as bare lines,
// or name them within a longer step.
const layer = (orders, lines = 300) => ({ type: 'grating', orders, lines });
const slm = (...layers) => [place('slm', 120, { transmissive: true, zeroOrder: false, length: 40, layers })];
const grating = (x, orders) => place('grating', x, { transmissive: true, lines: 300, orders });
const SPLIT = {
  metalens: [place('metalens', 120, { designWavelength: 800, f: 300 })],
  'two gratings': [grating(120, '1'), grating(121, '-1')],
  SLM: slm(layer('1'), layer('-1')),
  'SLM, zero order first': slm(layer('0'), layer('1'), layer('-1')),
  'SLM, lens first': slm({ type: 'lensarray', n: 1, f: 1e9 }, layer('1'), layer('-1')),
  metasurface: [{ ...slm(layer('0'), layer('1'), layer('-1'))[0], type: 'metasurface' }],
  'glass rod': [place('glassrod', 120)],
  displacer: [place('beamdisplacer', 120, { lengthMm: 20, aperture: 40, axisDeg: 45 })],
};

test('one pulse does not mix with itself, whatever cut it into wavelength samples', () => {
  const patch = fiber('patch', [{ x: 160, y: 0 }, { x: 180, y: 0 }]);
  const bandpass = place('filter', 60, { ftype: 'bandpass', center: 800, band: 14, length: 60 });
  for (const [label, optics] of Object.entries(SPLIT)) for (const before of [[], [bandpass]]) for (const beams of [[], [patch]]) {
    const what = `${label}, ${before.length} filter, ${beams.length} fiber`;
    const doubled = mixEfficiency => {
      const end = place('detector', 500, { aperture: 100 });
      traceScene([pulsed(800, { pulseWidthFs: 50 }), ...before, ...optics, mixer(300, 0.3, mixEfficiency), place('filter', 400, { ftype: 'shortpass', cutoff: 550, length: 80 }), end], beams);
      return detectorReading(end.id).signal;
    };
    const alone = doubled(0);
    assert.ok(alone > 0.1, `${what}: ${alone}`);
    close(doubled(0.4), alone, 1e-9, what);
  }
});

test('a band of a pulse keeps its name through a metalens and a fiber', () => {
  const patch = fiber('patch', [{ x: 160, y: 0 }, { x: 220, y: 0 }]);
  const rod = x => place('glassrod', x, { rodlen: 20, dia: 30, material: 'nbk7' });
  const filter = (x, params) => place('filter', x, { length: 60, ...params });
  const notch = x => filter(x, { ftype: 'notch', center: 800, band: 3 }), bandpass = x => filter(x, { ftype: 'bandpass', center: 800, band: 14 });
  const metalens = place('metalens', 120, { designWavelength: 800, f: 2000, focusEff: 100 });
  const read = (optics, beams, mixEfficiency) => {
    const crystal = mixer(300, 0.3, mixEfficiency), end = place('detector', 600, { aperture: 100 });
    traceScene([pulsed(800, { pulseWidthFs: 50 }), ...optics, crystal, filter(400, { ftype: 'shortpass', cutoff: 550, length: 100 }), end], beams);
    return { state: mixReading(crystal.id).state, signal: detectorReading(end.id).signal };
  };
  // One band: a filter after the glass cuts its outer samples and passes the
  // others whole, and they stay one band.
  for (const [label, optics] of [['bandpass', [rod(0), bandpass(60)]], ['longpass', [rod(0), filter(60, { ftype: 'longpass', cutoff: 798 })]],
    ['two filters', [rod(0), filter(60, { ftype: 'longpass', cutoff: 798 }), bandpass(80)]], ['filter first', [bandpass(-10), rod(60)]], ['metalens', [rod(0), bandpass(60), metalens]]]) {
    for (const beams of [[], [patch]]) {
      const alone = read(optics, beams, 0), mixed = read(optics, beams, 0.4), what = `${label}, ${beams.length} fiber`;
      assert.equal(mixed.state, 'oneBeam', what);
      assert.ok(alone.signal > 0.1, what);
      close(mixed.signal, alone.signal, 1e-9, what);
    }
  }
  // Two bands: the sides of a notch, however they come.
  for (const [optics, beams] of [[[notch(60)], []], [[notch(60)], [patch]], [[notch(60), metalens], []], [[notch(60), metalens], [patch]]]) {
    assert.equal(read(optics, beams, 0.4).state, 'mixing', `${optics.length} optics, ${beams.length} fiber`);
  }
});

test('the sides of a notch and the channels of an AOTF are bands of their own, in any order and behind a fiber', () => {
  const filter = (x, params) => place('filter', x, { length: 60, ...params });
  const at = { notch: x => filter(x, { ftype: 'notch', center: 800, band: 3 }), bandpass: x => filter(x, { ftype: 'bandpass', center: 800, band: 30 }),
    longpass: x => filter(x, { ftype: 'longpass', cutoff: 790 }), glass: x => place('glassrod', x, { rodlen: 20, dia: 30, material: 'nbk7' }),
    metalens: x => place('metalens', x, { designWavelength: 800, f: 2000, focusEff: 100 }) };
  for (const passband of [10.6, 10.7, 20]) at[`aotf ${passband}`] = x => place('aotf', x, { channels: [{ wl: 788, eff: 1 }, { wl: 812, eff: 1 }], passband, deflect: 0, aperture: 40 });
  const wide = Object.keys(at).filter(name => name.startsWith('aotf'));
  const read = (optics, beams) => {
    const crystal = place('crystal', 400, { convert: 'shg', efficiency: 0, mixEfficiency: 0.4, aperture: 60 }), end = place('detector', 600, { aperture: 100 });
    traceScene([pulsed(800, { pulseWidthFs: 50 }), ...optics.map((name, i) => at[name](30 + i * 80)), crystal, filter(450, { ftype: 'shortpass', cutoff: 550, length: 100 }), end], beams);
    return { state: mixReading(crystal.id).state, signal: detectorReading(end.id)?.signal ?? 0 };
  };
  for (const optics of [['bandpass', 'notch'], ['bandpass', 'notch', 'metalens'], ['longpass', 'notch', 'metalens'], ['notch', 'bandpass', 'metalens'], ['metalens', 'notch'], ['metalens', 'bandpass', 'notch'],
    ...wide.flatMap(aotf => [[aotf], ['metalens', aotf], ['glass', aotf], [aotf, 'metalens']])]) {
    const bare = read(optics, []), behind = read(optics, [fiber('patch', [{ x: 330, y: 0 }, { x: 360, y: 0 }])]);
    assert.equal(bare.state, 'mixing', optics.join(', '));
    assert.ok(bare.signal > 0.1, optics.join(', '));
    // The fiber keeps no spectrum of a channel that an AOTF cut out of samples, so behind
    // glass its duration is known only without the fiber.
    if (optics[0] === 'glass') { assert.ok(behind.signal > 0.1, `${optics.join(', ')}, fiber`); continue; }
    close(behind.signal, bare.signal, 1e-9, `${optics.join(', ')}, fiber`);
  }
  // A filter that only narrows the band leaves one.
  for (const optics of [['metalens'], ['metalens', 'bandpass'], ['bandpass', 'metalens'], ['glass', 'bandpass', 'metalens']]) assert.deepEqual(read(optics, []), { state: 'oneBeam', signal: 0 }, optics.join(', '));
});

test('what stays one stretch of a pulse behind a filter is one band', () => {
  const split = { metalens: place('metalens', 30, { designWavelength: 800, f: 2000, focusEff: 100 }), glass: place('glassrod', 30, { rodlen: 20, dia: 30, material: 'nbk7' }) };
  const read = (cutter, optic, beams) => {
    const crystal = place('crystal', 400, { convert: 'shg', efficiency: 0, mixEfficiency: 0.4, aperture: 60 });
    traceScene([pulsed(800, { pulseWidthFs: 50 }), split[cutter], optic, crystal], beams);
    return mixReading(crystal.id).state;
  };
  const notch = bandRefl => place('dichroic', 120, { dtype: 'notch', center: 800, band: 6, bandRefl, length: 60 });
  // A sample lies on the edge itself, or the edges cut nothing away.
  const whole = [...[799, 800, 801].flatMap(cutoff => ['longpass', 'shortpass'].map(ftype => [`${ftype} ${cutoff}`, place('filter', 120, { ftype, cutoff, length: 60 })])),
    ['clear notch', notch(0)], ['half notch', notch(50)]];
  for (const beams of [[], [fiber('patch', [{ x: 330, y: 0 }, { x: 360, y: 0 }])]]) {
    for (const cutter of ['metalens', 'glass']) for (const [label, optic] of whole) assert.equal(read(cutter, optic, beams), 'oneBeam', `${cutter}, ${label}, ${beams.length} fiber`);
    assert.equal(read('metalens', notch(100), beams), 'mixing', `full notch, ${beams.length} fiber`);
  }
});

// What a crystal that mixes 0.4 should make of two bands of one pulse: each colour
// gives 0.4 of itself, shared over the colours of the other band that are at least
// 1 nm away, and less where the two arrive apart in time.
const fromTwoBands = beams => beams.reduce((all, a) => {
  const others = beams.filter(b => b.bandKey !== a.bandKey && Math.abs(b.wl - a.wl) >= 1), power = others.reduce((sum, b) => sum + b.power, 0);
  return all + others.reduce((sum, b) => sum + 0.4 * a.power * b.power / power * mixOverlap(a, b).factor, 0);
}, 0);

test('what was selected from a pulse travels with its light, wherever a fiber stands', () => {
  const filter = params => x => place('filter', x, { length: 60, ...params }), channels = [788, 812].map(wl => ({ wl, eff: 1 }));
  const layers = ['1', '-1'].map(orders => ({ type: 'grating', orders, lines: 300 }));
  const at = { wide: filter({ ftype: 'bandpass', center: 800, band: 30 }), narrow: filter({ ftype: 'bandpass', center: 800, band: 14 }), long: filter({ ftype: 'longpass', cutoff: 800 }), short: filter({ ftype: 'shortpass', cutoff: 800 }),
    half: x => place('dichroic', x, { dtype: 'notch', center: 800, band: 6, bandRefl: 50, length: 60 }), notch: filter({ ftype: 'notch', center: 800, band: 3 }),
    glass: x => place('glassrod', x, { rodlen: 20, dia: 30, material: 'nbk7' }), metalens: x => place('metalens', x, { designWavelength: 800, f: 2000, focusEff: 100 }),
    slm: x => place('slm', x, { transmissive: true, zeroOrder: false, length: 40, layers }),
    aotf: x => place('aotf', x, { channels, passband: 10.7, deflect: 0, aperture: 40 }), reversed: x => place('aotf', x, { channels: [...channels].reverse(), passband: 10.7, deflect: 0, aperture: 40 }) };
  let expected = 0, arrives = 0;
  // `before`: how many of the optics the light has passed where it enters a fiber.
  const paths = before => (before === null ? [] : [fiber('patch', [{ x: before * 45 + 20, y: 0 }, { x: before * 45 + 40, y: 0 }])]);
  const read = (optics, before) => {
    const crystal = place('crystal', 400, { convert: 'shg', efficiency: 0, mixEfficiency: 0.4, aperture: 80 }), end = place('detector', 600, { aperture: 120 });
    const x = i => i * 45 + (before !== null && i >= before ? 45 : 0);
    traceScene([pulsed(800, { pulseWidthFs: 50, beamMode: 'line' }), ...optics.map((name, i) => at[name](x(i) + 30)), crystal, filter({ ftype: 'shortpass', cutoff: 550, length: 120 })(450), end],
      paths(before));
    const beams = specimenIncidentBeams(crystal.id), got = { state: mixReading(crystal.id).state, signal: detectorReading(end.id)?.signal ?? 0 };
    arrives = beams.reduce((sum, beam) => sum + beam.power, 0);
    // Each band is a pulse with a duration of its own. A detector does not know it behind a
    // metalens or a fiber: there each colour counts as it left the laser.
    const overlap = got.state === 'mixing' && optics.includes('notch') ? bandOverlap(optics.map((name, i) => at[name](x(i) + 30)).concat(pulsed(800, { pulseWidthFs: 50, beamMode: 'line' })), paths(before), 400, 800, beams) : null;
    expected = overlap === null ? fromTwoBands(beams) : 0.4 * arrives * overlap;
    return got;
  };
  for (const optics of [['slm'], ['glass', 'narrow'], ['glass', 'long'], ['metalens', 'long'], ['half', 'glass'], ['wide', 'half'], ['wide', 'glass', 'narrow'], ['slm', 'narrow'], ['wide', 'slm', 'half'],
    // Either side of a notch alone.
    ['glass', 'notch', 'long'], ['notch', 'glass', 'long'], ['glass', 'notch', 'short'], ['notch', 'glass', 'short']]) {
    for (const before of [null, ...optics.keys(), optics.length]) assert.deepEqual(read(optics, before), { state: 'oneBeam', signal: 0 }, `${optics.join(', ')}, fiber at ${before}`);
  }
  for (const optics of [['wide', 'metalens', 'notch'], ['metalens', 'wide', 'notch'], ['glass', 'notch'], ['notch', 'glass'], ['wide', 'aotf', 'glass'], ['wide', 'aotf', 'slm'], ['aotf', 'wide', 'metalens']]) {
    for (const before of [null, ...optics.keys(), optics.length]) {
      const got = read(optics, before);
      assert.equal(got.state, 'mixing', `${optics.join(', ')}, fiber at ${before}`);
      assert.ok(got.signal > 0.03, `${optics.join(', ')}, fiber at ${before}: ${got.signal}`);
      // The channels of an AOTF overlap here: there only the most they can give is sure.
      if (optics.includes('aotf')) assert.ok(got.signal <= 0.4 * arrives + 1e-9, `${optics.join(', ')}, fiber at ${before}: ${got.signal} of ${arrives}`);
      else close(got.signal, expected, 1e-9, `${optics.join(', ')}, fiber at ${before}`);
    }
  }
  close(read(['wide', 'reversed', 'glass'], null).signal, read(['wide', 'aotf', 'glass'], null).signal, 1e-12, 'channels in the other order');
});

test('fluorescence that a fiber collects is one beam behind it', () => {
  const dye = place('sample', 100, { aperture: 30, specimenType: 'nonlinear', channels: [{ kind: 'tpef', wl: 520, eff: 0.1, epi: false, autoWl: false }] });
  traceScene([pulsed(920, { pulseWidthFs: 100 }), dye], [fiber('collect', [{ x: 104, y: 0 }, { x: 140, y: 0 }])]);
  assert.equal(probeBeamsAt(200, 0, 8).filter(beam => Math.abs(beam.wl - 520) < 1).length, 1);
});

test('two arms of a wide beam leave a fiber as far apart as their delays, however small', () => {
  const read = (beamMode, one, other) => {
    const crystal = mixer(700, 0, 0);
    traceScene([place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode, beamWidth: 2 }, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45),
      ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), place('delayline', 325, { delayMm: side === 1 ? one : other, aperture: 30 }, 75 * side, -45 * side)]), crystal],
    [fiber('one', [{ x: 400, y: 0 }, { x: 500, y: 0 }])]);
    return specimenIncidentBeams(crystal.id).map(beam => [beam.opl, beam.power]).sort((a, b) => a[0] - b[0]);
  };
  for (const beamMode of ['line', 'beam']) {
    const [[start]] = read(beamMode, 0, 0);
    for (const [one, other] of [[0, 0.3], [0.3, 0.6], [0.45, 0.55], [2, 0]]) {
      const arms = read(beamMode, one, other), want = [one, other].sort((a, b) => a - b);
      assert.equal(arms.length, 2, `${beamMode}, ${one} and ${other} mm`);
      arms.forEach(([opl, power], i) => { close(opl - start, want[i], 1e-9, `${beamMode}, arrival`); close(power, 0.5, 1e-9, `${beamMode}, arm`); });
    }
  }
});

test('the channels of two AOTFs are told by what they select, not by their number', () => {
  const channels = list => list.map(wl => ({ wl, eff: 1 }));
  let expected = 0;
  const read = (cutter, one, other, params = {}) => {
    const crystal = mixer(700, 0, 0.4), end = place('detector', 900, { aperture: 140 });
    traceScene([place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode: 'line' }, -150, 45), Object.assign(cutter, { x: 0, y: -100, rot: 45 }), place('bs', 100, { ratio: 0.5 }, 0, 45),
      ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), place('delayline', 325, { delayMm: 0, aperture: 30 }, 75 * side, -45 * side),
        place('aotf', 175, { channels: channels(side === 1 ? one : other), passband: 2, deflect: 0, aperture: 30, ...params }, 75 * side, 45 * side)]),
      crystal, place('filter', 760, { ftype: 'shortpass', cutoff: 550, length: 120 }), end], [fiber('one', [{ x: 400, y: 0 }, { x: 500, y: 0 }])]);
    expected = fromTwoBands(specimenIncidentBeams(crystal.id));
    return { state: mixReading(crystal.id).state, signal: detectorReading(end.id)?.signal ?? 0 };
  };
  for (const cutter of [place('metalens', 0, { designWavelength: 800, f: 1e4, focusEff: 100 }), place('glassrod', 0, { rodlen: 20, dia: 30, material: 'nbk7' })]) {
    const apart = read(cutter, [788], [812]);
    assert.equal(apart.state, 'mixing');
    assert.ok(apart.signal > 0.005);
    close(apart.signal, expected, 1e-9, cutter.type);
    // A channel outside the pulse, before the one that selects, changes nothing.
    for (const [one, other] of [[[788], [532, 812]], [[532, 788], [812]]]) assert.deepEqual(read(cutter, one, other), apart, `${one} / ${other}`);
    for (const other of [[788], [532, 788]]) assert.deepEqual(read(cutter, [788], other), { state: 'oneBeam', signal: 0 }, `788 / ${other}`);
    // One that takes nothing leaves the light it passes on as it was.
    for (const [one, other] of [[[532], [1064]], [[532], []], [[], [532]], [[532], [532]]]) {
      assert.deepEqual(read(cutter, one, other, { showDepleted: true }), { state: 'oneBeam', signal: 0 }, `passed by ${one} / ${other}`);
    }
  }
});

test('two arms of a pulse that were cut in two ways are one light where they overlap', () => {
  const filter = params => () => place('filter', 175, { length: 30, ...params }), pass = (ftype, cutoff) => filter({ ftype, cutoff }), band = (ftype, width) => filter({ ftype, center: 800, band: width });
  const between = (lo, hi) => filter({ ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo });
  const aotf = (wl, passband = 1, showDepleted = true) => () => place('aotf', 175, { channels: [{ wl, eff: 1 }], passband, deflect: 0, showDepleted, aperture: 30 }), wide = (wl, passband) => aotf(wl, passband, false);
  const cutters = { none: [], glass: [place('glassrod', 0, { rodlen: 20, dia: 30, material: 'nbk7' }, -100, 45)], metalens: [place('metalens', 0, { designWavelength: 800, f: 1e4, focusEff: 100 }, -100, 45)] };
  const read = (cutter, one, other, beams, common = []) => {
    const crystal = place('crystal', 500, { convert: 'shg', efficiency: 0, mixEfficiency: 0.4, aperture: 300 }), arm = (optics, side) => [optics].flat().filter(Boolean).map((optic, i) => Object.assign(optic(), { x: 175 + 30 * i, y: (75 + 30 * i) * side, rot: 45 * side }));
    traceScene([place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode: 'line' }, -150, 45), ...cutters[cutter], ...common, place('bs', 100, { ratio: 0.5 }, 0, 45),
      ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), place('delayline', 325, { delayMm: 0, aperture: 30 }, 75 * side, -45 * side)]),
      ...arm(one, 1), ...arm(other, -1), Object.assign(crystal, { x: beams.length ? 700 : 400 })], beams);
    return mixReading(crystal.id).state;
  };
  for (const cutter of Object.keys(cutters)) for (const beams of [[], [fiber('one', [{ x: 400, y: 0 }, { x: 500, y: 0 }])]]) {
    const same = [[band('bandpass', 14), null], [band('bandpass', 14), band('bandpass', 30)], [pass('longpass', 790), null], [null, pass('shortpass', 805)],
      // One edge in common, on which a line of the metalens lies.
      [between(800, 810), between(800, 820)], [between(790, 800), between(780, 800)], [pass('longpass', 800), between(800, 810)],
      // Both channels also pass lines beside their windows.
      [wide(800, 20), wide(800, 20.1)], [wide(800, 20), wide(800, 20.0001)], [wide(800, 20), wide(803, 26)], [wide(800, 19), between(790, 810)], [wide(800, 20), null],
      // Channels between the five lines of a metalens take nothing from them.
      ...(cutter === 'metalens' ? [[aotf(806), null], [aotf(794), aotf(806)]] : [])];
    const apart = [[pass('longpass', 800.5), pass('shortpass', 800.5)], [pass('longpass', 806), pass('shortpass', 794)], [band('notch', 3), null], [wide(788, 4), wide(812, 4)]];
    same.forEach(([one, other], i) => assert.equal(read(cutter, one, other, beams), 'oneBeam', `${cutter}, ${beams.length} fiber, pair ${i}`));
    apart.forEach(([one, other], i) => assert.equal(read(cutter, one, other, beams), 'mixing', `${cutter}, ${beams.length} fiber, apart ${i}`));
  }
  // The order of two channels in one arm changes nothing, nor does a filter
  // before both arms that takes away the middle of their channels.
  for (const [other, want] of [[between(780, 802), 'mixing'], [between(780, 803), 'oneBeam'], [pass('shortpass', 802), 'mixing']]) for (const [first, second] of [[800, 805], [805, 800]]) {
    assert.equal(read('metalens', [wide(first, 20), wide(second, 20)], other, []), want, `${first} then ${second} nm`);
  }
  for (const cutoff of [799, 800, 801, 806]) {
    assert.equal(read('metalens', wide(799, 20), wide(799, 20.1), [], [place('filter', 50, { length: 30, ftype: 'longpass', cutoff }, -50, 45)]), 'oneBeam', `longpass at ${cutoff} nm`);
  }
  // Two channels far apart leave a stretch around each, equally strong, wherever
  // a filter that takes nothing from either has its edge. Between them is neither.
  for (const cutoff of [770, 776.3, 778, 779, 780, 783]) for (const pair of [[788, 812], [812, 788]]) {
    const common = [place('filter', 50, { length: 30, ftype: 'longpass', cutoff }, -50, 45)], both = pair.map(wl => wide(wl, 15));
    for (const [other, want] of [[between(810, 814), 'oneBeam'], [between(786, 790), 'oneBeam'], [between(798, 802), 'mixing']]) {
      assert.equal(read('metalens', both, other, [], common), want, `${pair} nm, longpass at ${cutoff} nm`);
    }
  }
});

test('the channels an AOTF takes from a pulse mix, also from its samples behind a fiber or a metalens', () => {
  const aotf = place('aotf', 250, { channels: [{ wl: 788, eff: 1 }, { wl: 812, eff: 1 }], passband: 4, deflect: 0, aperture: 40 });
  const patch = fiber('patch', [{ x: 100, y: 0 }, { x: 160, y: 0 }]);
  for (const [label, optics, beams] of [['whole', [], []], ['glass', [place('glassrod', 0, { rodlen: 20, dia: 30, material: 'nbk7' })], []],
    ['glass and fiber', [place('glassrod', 0, { rodlen: 20, dia: 30, material: 'nbk7' })], [patch]],
    ['metalens', [place('metalens', 60, { designWavelength: 800, f: 2000, focusEff: 100 })], []]]) {
    const crystal = mixer(300, 0.3, 0.4);
    traceScene([pulsed(800, { pulseWidthFs: 50 }), ...optics, aotf, crystal], beams);
    assert.equal(mixReading(crystal.id).state, 'mixing', label);
  }
});

test('two different bands of a pulse still mix, and so do its samples with another laser', () => {
  const crystal = mixer(300, 0.3, 0.4);
  traceScene([pulsed(800, { pulseWidthFs: 50 }), place('filter', 60, { ftype: 'notch', center: 800, band: 3 }), crystal]);
  assert.equal(mixReading(crystal.id).state, 'mixing');
  for (const optics of [SPLIT.metalens, SPLIT.SLM]) {
    const beside = mixer(300, 0.3, 0.4);
    traceScene([pulsed(800, { pulseWidthFs: 50 }), ...joinArm([place('cwlaser', 150, { beamMode: 'line', wavelength: 1030 })], { at: 250 }), ...optics, beside]);
    assert.equal(mixReading(beside.id).state, 'mixing');
    const { driverWl, partnerWl } = mixReading(beside.id);
    assert.equal(Math.max(driverWl, partnerWl), 1030);
  }
});

test('two arms of a wide beam that enter one fiber at an angle keep their own arrivals and power', () => {
  // The rays of a 3 mm beam at 45 degrees reach the fiber with up to 2 mm of
  // path between them, so a late arm overlaps the early one in path length.
  const relay = params => fiber('one', [{ x: 400, y: 0 }, { x: 500, y: 0 }], params);
  const c = Math.SQRT1_2, X = 650;
  for (const [label, link] of [['fiber', relay()], ['capillary', relay({ fiberModel: 'argon', lossModel: 'manual' })]]) {
    for (const [beamWidth, lateMm] of [[2, 1], [3, 0.3], [3, 1], [3, 2], [4, 3]]) for (const late of [1, -1]) {
      const what = `${label}, ${beamWidth} mm beam, ${lateMm} mm late, ${late}`;
      const arms = blocked => [place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode: 'beam', beamWidth }, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45),
        ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), place('delayline', 325, { delayMm: side === late ? lateMm : 0, aperture: 30 }, 75 * side, -45 * side)]),
        ...(blocked ? [place('blocker', 175, {}, 75 * blocked, 45 * blocked)] : [])];
      const read = blocked => { traceScene(arms(blocked), [link]); return probeBeamsAt(600, 0, 8); };
      const alone = [read(late), read(-late)].map(beams => { assert.equal(beams.length, 1, what); return beams[0]; });
      const both = read(0);
      assert.equal(both.length, 2, what);
      both.forEach((beam, k) => {
        close(beam.power, alone[k].power, 1e-9, `${what}: power ${k}`);
        close(beam.arrivalNs, alone[k].arrivalNs, 1e-9, `${what}: arrival ${k}`);
      });
      // A pulse that meets one arm converts as much of it whether the other
      // arm is there or not.
      if (beamWidth !== 3 || lateMm !== 1) continue;
      for (const met of [0, 1]) {
        const way = alone[met].arrivalNs * 299.792458 + (X - 600) + 52;
        const mixed = blocked => {
          const end = place('detector', 800, { aperture: 80 });
          traceScene([...arms(blocked), place('pulsedlaser', X - way * c, { beamMode: 'line', wavelength: 1030, pulseWidthFs: 1000 }, -way * c, 45), mixer(X, 0, 0.4),
            place('filter', 720, { ftype: 'bandpass', center: 450, band: 40, length: 60 }), end], [link]);
          return detectorReading(end.id)?.signal || 0;
        };
        const expected = mixed(met ? -late : late);
        assert.ok(expected > 0.1, `${what}: arm ${met} mixes, ${expected}`);
        close(mixed(0), expected, 1e-9, `${what}: mixing with arm ${met}`);
      }
    }
  }
});

test('arms that arrive together, parts of one beam and steady light still leave a fiber as one', () => {
  const relay = fiber('one', [{ x: 400, y: 0 }, { x: 500, y: 0 }]);
  const arms = type => [place(type, -50, { wavelength: 800, beamMode: 'beam', beamWidth: 3 }, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45), place('mirror', 250, {}, 150, 90), place('mirror', 250, {}, -150, 90)];
  for (const elements of [arms('pulsedlaser'), arms('cwlaser'),
    [place('pulsedlaser', -50, { wavelength: 800, beamMode: 'beam', beamWidth: 3 }), place('slm', 300, { transmissive: true, zeroOrder: false, length: 40, layers: [{ type: 'lensarray', n: 4, f: 200 }] })]]) {
    traceScene(elements, [relay]);
    const beams = probeBeamsAt(600, 0, 8);
    assert.equal(beams.length, 1, elements[0].type);
    assert.ok(beams[0].power > 0.9, `${beams[0].power}`);
  }
});

const ARGON = { fiberModel: 'argon', lengthM: 1, lossModel: 'manual', lossDbPerM: 0, width: 40 };

test('an arm that comes through one more fiber is not lost', () => {
  // The patch fiber's 66 mm of glass are as long as the other arm's delay, to
  // a fraction of a millimetre: both arrive at one time, a hop apart.
  const patch = fiber('patch', [{ x: 340, y: -60 }, { x: 385, y: -15 }], { width: 4, groupIndex: 1.468, inputNA: 0.22, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } });
  for (const delayMm of [10, 31.6]) for (const params of [{}, ARGON]) {
    const what = `${delayMm} mm, ${params.fiberModel || 'fiber'}`, end = place('detector', 700, { aperture: 60 });
    traceScene([place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode: 'line', avgPowerW: 1, repRateMHz: 80 }, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45),
      ...[1, -1].flatMap(side => [place('mirror', 250, {}, 150 * side, 90), place('delayline', 325, { delayMm: side === 1 ? delayMm : 0, aperture: 30 }, 75 * side, -45 * side)]), end],
    [fiber('one', [{ x: 400, y: 0 }, { x: 500, y: 0 }], params), patch]);
    close(detectorReading(end.id).signal, 1, 1e-9, what);
    assert.deepEqual(probeBeamsAt(600, 0, 8).map(beam => Number(beam.power.toFixed(9))), [0.5, 0.5], what);
    if (params === ARGON) {
      assert.equal(fiberReading('one').state, 'linearOnly', what);
      close(fiberReading('one').energyJ, 12.5e-9, 1e-15, what);
    }
  }
});

test('arms from two fibers are told apart by when their power arrives', () => {
  // A neutral-density filter over part of one patch's cone moves its mean arrival, by 0.18 mm.
  const patch = side => fiber(`patch${side}`, [{ x: 280, y: 120 * side }, { x: 330, y: 70 * side }], { groupIndex: 1.46, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } });
  for (const params of [{}, ARGON]) {
    const read = blocked => {
      const crystal = mixer(700, 0, 0);
      traceScene([place('pulsedlaser', -50, { wavelength: 800, pulseWidthFs: 50, beamMode: 'line' }, -150, 45), place('bs', 100, { ratio: 0.5 }, 0, 45), ...[1, -1].map(side => place('mirror', 250, {}, 150 * side, 90)),
        ...(blocked ? [place('blocker', 200, {}, 100 * blocked)] : []), place('filter', 365, { ftype: 'nd', trans: 0.2, length: 20 }, 45.05), crystal], [patch(1), patch(-1), fiber('one', [{ x: 400, y: 0 }, { x: 500, y: 0 }], params)]);
      return specimenIncidentBeams(crystal.id).map(beam => [beam.opl, beam.power]).sort((a, b) => a[0] - b[0]);
    };
    const both = read(0), alone = [...read(1), ...read(-1)].sort((a, b) => a[0] - b[0]);
    assert.equal(both.length, 2);
    assert.ok(both[1][0] - both[0][0] > 0.1);
    both.forEach(([opl, power], i) => { close(opl, alone[i][0], 1e-6, 'arrival'); close(power, alone[i][1], 1e-9, 'power'); });
  }
});

test('a capillary refuses a wide pulse of which one half comes late, also behind other fibers', () => {
  const patch = (id, from, to) => fiber(id, [{ x: from, y: 0 }, { x: to, y: 0 }], { out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } });
  for (const patches of [[], [patch('p', 100, 199)], [patch('p', 100, 140), patch('q', 145, 199)]]) for (const [delayMm, y, state] of [[0, 2.04, 'field'], [3, 2.04, 'linearOnly'], [3, 0, 'field']]) {
    traceScene([place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 2, wavelength: 800, pulseWidthFs: 50, avgPowerW: 0.01, repRateMHz: 0.001 }), place('delayline', 60, { delayMm, aperture: 4 }, y)],
      [...patches, fiber('one', [{ x: 200, y: 0 }, { x: 300, y: 0 }], ARGON)]);
    assert.equal(fiberReading('one').state, state, `${patches.length} fibers before, ${delayMm} mm at ${y}`);
  }
  // Behind a fiber too, and whatever the delay of the whole beam: a delay longer than
  // the pulse (15 µm) is two arrivals, a shorter one is not.
  for (const [common, delayMm, state] of [[0, 0.3, 'linearOnly'], [0.4, 0.3, 'linearOnly'], [0.6, 0.3, 'linearOnly'], [0, 0.01, 'field'], [0.3, 0.01, 'field'],
    // The same 10 µm on either side of a half millimetre: where the beam is on a whole-millimetre scale does not matter.
    [0.489, 0.01, 'field'], [0.495, 0.01, 'field'], [0.501, 0.01, 'field']]) {
    traceScene([place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 2, wavelength: 800, pulseWidthFs: 50, avgPowerW: 0.01, repRateMHz: 0.001 }),
      place('delayline', 30, { delayMm: common, aperture: 6 }), place('delayline', 60, { delayMm, aperture: 4 }, 2.04)],
    [patch('p', 100, 199), fiber('one', [{ x: 200, y: 0 }, { x: 300, y: 0 }], ARGON)]);
    assert.equal(fiberReading('one').state, state, `${delayMm} mm beside ${common} mm`);
  }
});

test('a capillary refuses a delayed half behind a slit that leaves too few rays to tell the parts', () => {
  // The slit passes two rays of each half (1 mm) or one (0.5 mm); at 1.5 mm there are enough to split them.
  for (const [gap, delayMm, state] of [[0.5, 0.3, 'linearOnly'], [1, 0.3, 'linearOnly'], [1.5, 0.3, 'linearOnly'], [1, -0.3, 'linearOnly'], [0.5, 0.01, 'field'], [1, 0.01, 'field'], [1, 0, 'field']]) for (const x of [100, 100.4, 100.8]) {
    traceScene([place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 6, wavelength: 800, pulseWidthFs: 50, avgPowerW: 0.01, repRateMHz: 0.001 }), place('slit', 20, { gap }, 0.125),
      place('delayline', 60, { delayMm: Math.abs(delayMm), aperture: 6 }, 0.125 + 3 * (Math.sign(delayMm) || 1))],
    [fiber('p', [{ x, y: 0 }, { x: 199, y: 0 }], { out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } }), fiber('one', [{ x: 200, y: 0 }, { x: 300, y: 0 }], ARGON)]);
    assert.equal(fiberReading('one').state, state, `slit ${gap} mm, ${delayMm} mm late, fiber at ${x} mm`);
  }
});

test('a beam that enters a fiber at an angle is one pulse for a capillary behind it up to a millimetre, wherever the fiber stands', () => {
  // The path to the slanted end differs by 2 mm times the tangent of the angle: 0.54, 0.93 and 1.15 mm.
  const wide = { out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  for (const [deg, state] of [[15, 'field'], [25, 'field'], [30, 'linearOnly']]) for (let x = 100; x < 101; x += 0.125) {
    const cos = Math.cos(deg * Math.PI / 180), sin = Math.sin(deg * Math.PI / 180), at = mm => ({ x: x + mm * cos, y: mm * sin });
    traceScene([place('pulsedlaser', -52, { beamMode: 'beam', beamWidth: 2, wavelength: 800, pulseWidthFs: 50, avgPowerW: 0.01, repRateMHz: 0.001 })],
      [fiber('p', [at(0), at(99)], wide), fiber('one', [at(100), at(200)], ARGON)]);
    assert.equal(fiberReading('one').state, state, `${deg} degrees at ${x} mm`);
  }
});

test('colours that a grating sends through different lenslets are not two arms', () => {
  // Every lenslet holds other colours, so the capillary receives one pulse.
  const Y = 140 * Math.tan(Math.asin(0.24)), end = place('detector', 700, { aperture: 120 }, Y);
  const across = (x, orders, y) => place('grating', x, { transmissive: true, lines: 300, orders, length: 60 }, y);
  const array = place('slm', 120, { transmissive: true, zeroOrder: false, length: 10, layers: [{ type: 'lensarray', n: 2, f: 1000 }] }, 70 * Math.tan(Math.asin(0.24)) + 3);
  traceScene([pulsed(800, { pulseWidthFs: 50 }), across(50, '1', 0), array, across(190, '-1', Y), end], [fiber('hollow', [{ x: 300, y: Y }, { x: 400, y: Y }], { ...ARGON, width: 60 })]);
  assert.equal(probeBeamsAt(600, Y, 8).length, 1);
  assert.ok(detectorReading(end.id).signal > 0.5);
});
