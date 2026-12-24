// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from '../sketch/js/elements.js';
import { traceScene, detectorReading, probeBeamsAt, mixReading, specimenIncidentBeams } from '../sketch/js/raytrace.js';
import '../sketch/js/detector-instruments.js';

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
    close(behind.signal, bare.signal, 1e-9, `${optics.join(', ')}, fiber`);
  }
  // A filter that only narrows the band leaves one.
  for (const optics of [['metalens'], ['metalens', 'bandpass'], ['bandpass', 'metalens'], ['glass', 'bandpass', 'metalens']]) assert.deepEqual(read(optics, []), { state: 'oneBeam', signal: 0 }, optics.join(', '));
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
    traceScene([pulsed(800, { pulseWidthFs: 50 }), place('cwlaser', 200, { beamMode: 'line', wavelength: 1030 }, 25), ...optics, beside]);
    assert.equal(mixReading(beside.id).state, 'mixing');
    const { driverWl, partnerWl } = mixReading(beside.id);
    assert.equal(Math.max(driverWl, partnerWl), 1030);
  }
});

test('a fiber ahead of everything changes no reading of what one pulse makes', () => {
  // The filter behind the optics cuts some of the samples and passes others whole.
  const lead = fiber('lead', [{ x: 15, y: 0 }, { x: 35, y: 0 }]);
  const filter = params => place('filter', 220, { length: 60, ...params });
  const after = { nothing: [], bandpass: [filter({ ftype: 'bandpass', center: 800, band: 14 })], longpass: [filter({ ftype: 'longpass', cutoff: 797 })],
    'two filters': [place('filter', 200, { ftype: 'longpass', cutoff: 797, length: 60 }), filter({ ftype: 'bandpass', center: 800, band: 14 })],
    'filter and splitter': [place('filter', 200, { ftype: 'bandpass', center: 800, band: 14, length: 60 }), place('bs', 230, { ratio: 0.8 }, 0, 45)],
    'half mirror': [place('dichroic', 220, { dtype: 'notch', center: 800, band: 3, bandRefl: 50, length: 60 })] };
  const optics = { ...SPLIT, 'glass rod': [place('glassrod', 120, { material: 'nbk7', rodlen: 20, dia: 30 })] };
  const read = (chain, beams, mixEfficiency) => {
    const crystal = mixer(300, 0.3, mixEfficiency), end = place('detector', 500, { aperture: 100 });
    traceScene([pulsed(800, { pulseWidthFs: 50 }), ...chain, crystal, place('filter', 400, { ftype: 'shortpass', cutoff: 550, length: 80 }), end], beams);
    return { state: mixReading(crystal.id)?.state, signal: detectorReading(end.id)?.signal || 0 };
  };
  for (const [label, split] of Object.entries(optics)) for (const [which, last] of Object.entries(after)) {
    const what = `${label}, then ${which}`, chain = [...split, ...last], alone = read(chain, [], 0).signal;
    assert.ok(alone > 0.1, `${what}: ${alone}`);
    const without = read(chain, [], 0.4), { state, signal } = read(chain, [lead], 0.4);
    assert.equal(state, without.state, what);
    close(signal, without.signal, 1e-6, what);
    // The half mirror leaves three bands, which mix where they are told apart.
    if (which === 'half mirror') continue;
    assert.equal(state, 'oneBeam', what);
    close(signal, alone, 1e-6, what);
  }
});

test('glass reads a notch the same with a fiber between them', () => {
  const notch = place('filter', 60, { ftype: 'notch', center: 800, band: 3, length: 60 }), rod = place('glassrod', 200, { material: 'nbk7', rodlen: 20, dia: 30 });
  const names = beams => {
    const crystal = mixer(300, 0, 0.4);
    traceScene([pulsed(800, { pulseWidthFs: 50 }), notch, rod, crystal], beams);
    return new Set(specimenIncidentBeams(crystal.id).map(beam => beam.bandKey)).size;
  };
  assert.equal(names([fiber('between', [{ x: 100, y: 0 }, { x: 140, y: 0 }])]), names([]));
});

test('fluorescence that a fiber collects is one beam behind it', () => {
  const dye = place('sample', 100, { aperture: 30, specimenType: 'nonlinear', channels: [{ kind: 'tpef', wl: 520, eff: 0.1, epi: false, autoWl: false }] });
  traceScene([pulsed(920, { pulseWidthFs: 100 }), dye], [fiber('collect', [{ x: 104, y: 0 }, { x: 140, y: 0 }])]);
  assert.equal(probeBeamsAt(200, 0, 8).filter(beam => Math.abs(beam.wl - 520) < 1).length, 1);
});

test('a sample exactly on the edge of a filter belongs to the band the filter passes', () => {
  // 800 nm is the middle sample of the pulse, and the edge of each filter here.
  const metalens = place('metalens', 60, { designWavelength: 800, f: 2000, focusEff: 100 }), rod = place('glassrod', 0, { material: 'nbk7', rodlen: 20, dia: 30 });
  const patch = fiber('patch', [{ x: 80, y: 0 }, { x: 140, y: 0 }]);
  for (const [label, type, params] of [['longpass', 'filter', { ftype: 'longpass', cutoff: 800 }], ['shortpass', 'filter', { ftype: 'shortpass', cutoff: 800 }],
    ['bandpass', 'filter', { ftype: 'bandpass', center: 807.5, band: 15 }], ['dichroic', 'dichroic', { dtype: 'longpass', cutoff: 800 }]]) {
    for (const [optics, beams] of [[[metalens], []], [[metalens], [patch]], [[rod], [patch]]]) {
      const crystal = mixer(300, 0, 0.4), what = `${label}, ${optics[0].type}, ${beams.length} fiber`;
      traceScene([pulsed(800, { pulseWidthFs: 50 }), ...optics, place(type, 220, { length: 60, ...params }), crystal], beams);
      assert.ok(specimenIncidentBeams(crystal.id).length > 1, what);
      assert.equal(mixReading(crystal.id).state, 'oneBeam', what);
    }
  }
});

test('a notch splits a pulse that a filter has cut and a fiber has carried', () => {
  // Bare lines of a pulse already cut pass the second filter as the same rays.
  const filter = (x, params) => place('filter', x, { length: 60, ...params });
  const metalens = place('metalens', 60, { designWavelength: 800, f: 2000, focusEff: 100 });
  const read = (last, beams) => {
    const crystal = mixer(300, 0, 0.4), end = place('detector', 600, { aperture: 100 });
    traceScene([pulsed(800, { pulseWidthFs: 50 }), filter(10, { ftype: 'bandpass', center: 800, band: 30 }), metalens, filter(220, last), crystal,
      filter(400, { ftype: 'shortpass', cutoff: 550, length: 100 }), end], beams);
    return { state: mixReading(crystal.id).state, signal: detectorReading(end.id)?.signal || 0 };
  };
  for (const [label, last, state] of [['notch', { ftype: 'notch', center: 800, band: 3 }, 'mixing'], ['same bandpass', { ftype: 'bandpass', center: 800, band: 30 }, 'oneBeam']]) {
    const without = read(last, []);
    assert.equal(without.state, state, label);
    for (const at of [20, 100]) {
      const { state: got, signal } = read(last, [fiber('patch', [{ x: at, y: 0 }, { x: at + 20, y: 0 }])]);
      assert.equal(got, state, `${label}, fiber at ${at}`);
      close(signal, without.signal, 1e-6, `${label}, fiber at ${at}`);
    }
  }
});
