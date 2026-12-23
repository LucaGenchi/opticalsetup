// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Step P3 of the Physics in 2D track: uniaxial crystals and the beam
// displacer (docs/physics/uniaxial.md). The refraction and the traced
// displacement are also checked against validation/reference/uniaxial.py.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createElement, registry } from '../sketch/js/elements.js';
import {
  traceScene, detectorReading, probeBeamsAt, displacerReading,
  CRYSTAL_POWER_NOTE, CRYSTAL_POLARIZATION_NOTE, CRYSTAL_PULSE_ISSUE, CRYSTAL_GENERATED_ISSUE, beamAtPoint, probeAt,
} from '../sketch/js/raytrace.js';
import {
  extraordinaryIndex, walkoffAngle, maximumWalkoff, crystalWave, faceFrame, enterCrystal, leaveCrystal,
  reflectInCrystal, plateWalkoff, principalIndices, DISPLACER_MATERIAL_OPTIONS,
} from '../sketch/js/uniaxial.js';
import { MATERIAL_RECORDS, fitIndex } from '../sketch/js/materials/catalogue.js';
import { parseSketch } from '../sketch/js/state.js';
import { probePathDifference, upstreamProbePath } from '../sketch/js/probe.js';

await import('../sketch/js/detector-instruments.js');

let seq = 0;
const make = (type, x, y, params = {}, rot = 0) => {
  const el = createElement(type, x, y);
  Object.assign(el.params, params);
  el.rot = rot;
  el.id = `${type}-${++seq}`;
  return el;
};
const close = (a, b, tol, label = '') => assert.ok(Math.abs(a - b) <= tol, `${label} ${a} vs ${b}`);
const rad = deg => deg * Math.PI / 180;
const laser = (params = {}) => make('cwlaser', -100, 0, { beamMode: 'line', wavelength: 632.8, pol: 45, avgPowerW: 1, ...params });
const displacer = (params = {}) => make('beamdisplacer', 100, 0, { lengthMm: 10, aperture: 30, axisDeg: 45, ...params });
// The traced beams leaving a displacer: each path starts at the entrance
// face, reaches the far face and goes on.
const outputs = paths => paths.filter(p => p.crystalBranches?.length && p.pts.length >= 3);
const branchOf = p => p.crystalBranches.at(-1).branch;
const readout = el => registry[el.type].params.find(p => p.key === 'walkoff').readout(el.params, el);

test('P3: the extraordinary index and the walk-off follow the index surface', () => {
  close(extraordinaryIndex(1.6, 1.9, 0), 1.6, 1e-15, 'along the axis: n_o');
  close(extraordinaryIndex(1.6, 1.9, Math.PI / 2), 1.9, 1e-15, 'across it: n_e');
  close(walkoffAngle(1.6, 1.9, 0), 0, 1e-15);
  close(walkoffAngle(1.6, 1.9, Math.PI / 2), 0, 1e-15);
  // Negative crystal: away from the axis; positive: towards it.
  assert.ok(walkoffAngle(1.6557, 1.4849, rad(45)) > 0);
  assert.ok(walkoffAngle(1.958, 2.168, rad(45)) < 0);
  const max = maximumWalkoff(1.6557, 1.4849);
  close(max.rhoRad, walkoffAngle(1.6557, 1.4849, max.thetaRad), 1e-14, 'largest walk-off');
  for (const t of [30, 40, 50, 60]) assert.ok(walkoffAngle(1.6557, 1.4849, rad(t)) <= max.rhoRad + 1e-15);
});

test('P3: a face conserves the tangential index, and a wave it cannot pass is reflected as the same wave', () => {
  const crystal = { no: 1.6557, ne: 1.4849, axis: { x: Math.cos(rad(45)), y: Math.sin(rad(45)) } };
  const frame = faceFrame({ x: 0, y: 1 }, { x: -1, y: 0 });
  const d = { x: Math.cos(rad(25)), y: Math.sin(rad(25)) };
  for (const kind of ['o', 'e']) {
    const w = enterCrystal(kind, d, 1, frame, crystal);
    close(w.N.y, d.y, 1e-15, `${kind}: tangential index`);
    assert.ok(w.ray.x > 0, 'energy into the crystal');
    // Leaving through a parallel face, the light is parallel to how it came.
    const out = leaveCrystal(w.N, 1, faceFrame({ x: 0, y: 1 }, { x: 1, y: 0 }));
    close(out.x, d.x, 1e-14); close(out.y, d.y, 1e-14);
  }
  // A face steep to the wave: no real root outside, total reflection inside.
  const steep = faceFrame({ x: 1, y: 0.2 }, { x: -0.2, y: 1 });
  const inside = enterCrystal('e', { x: 1, y: 0 }, 1, frame, crystal);
  assert.equal(leaveCrystal(inside.N, 1, steep), null);
  const back = reflectInCrystal('e', inside.N, steep, crystal);
  close(back.N.x * steep.t.x + back.N.y * steep.t.y, inside.N.x * steep.t.x + inside.N.y * steep.t.y, 1e-14, 'tangential kept');
  assert.ok(back.ray.x * steep.out.x + back.ray.y * steep.out.y < 0, 'energy goes back into the crystal');
  // No transmitted wave exists past an index too low to hold it.
  assert.equal(crystalWave('o', 1.8, frame.t, frame.into, crystal), null);
});

test('P3: the displacer offers calcite, YVO₄ and custom indices, and refuses light outside a crystal\'s data', () => {
  assert.deepEqual(DISPLACER_MATERIAL_OPTIONS.map(([id]) => id), ['calcite', 'yvo4', 'custom']);
  const calcite = MATERIAL_RECORDS.get('calcite');
  assert.deepEqual(principalIndices({ material: 'calcite' }, 1064), {
    no: fitIndex(calcite.ordinary, 1064), ne: fitIndex(calcite.extraordinary, 1064), record: calcite,
  });
  assert.deepEqual(principalIndices({ material: 'custom', noCustom: 1.7, neCustom: 9 }, 500), { no: 1.7, ne: 3 });
  assert.match(principalIndices({ material: 'yvo4' }, 405).issue, /YVO₄|Yttrium orthovanadate/);
  // Traced: 405 nm stops at a YVO₄ displacer's entrance face, and its readout says why.
  const block = displacer({ material: 'yvo4' });
  const det = make('detector', 200, 0);
  traceScene([laser({ wavelength: 405 }), block, det]);
  assert.equal(detectorReading(det.id), null);
  assert.match(readout(block), /405 nm: not traced, Yttrium orthovanadate has index data only for 488–3390 nm/);
});

test('P3: the p share goes to the extraordinary beam and the s share to the ordinary, each in a pure linear state', () => {
  for (const [pol, eShare] of [[0, 1], [90, 0], [45, 0.5], [30, 0.75]]) {
    const { paths } = traceScene([laser({ pol }), displacer()]);
    const outs = outputs(paths);
    const e = outs.find(p => branchOf(p) === 'e'), o = outs.find(p => branchOf(p) === 'o');
    close(e?.intensity ?? 0, eShare, 1e-12, `e at ${pol}°`);
    close(o?.intensity ?? 0, 1 - eShare, 1e-12, `o at ${pol}°`);
    if (e) assert.deepEqual([e.stokes.s1, Math.abs(e.stokes.s2) < 1e-15], [1, true], 'e: p');
    if (o) assert.deepEqual([o.stokes.s1, Math.abs(o.stokes.s2) < 1e-12], [-1, true], 'o: s');
  }
  // Each face applies its transmission.
  const { paths } = traceScene([laser({ pol: 45 }), displacer({ transEff: 90 })]);
  const outs = outputs(paths);
  assert.equal(outs.length, 2);
  for (const p of outs) close(p.intensity, 0.5 * 0.81, 1e-12);
});

test('P3: the traced displacement is L·tan ρ, the beams leave parallel, and the readout says so', () => {
  const block = displacer({ lengthMm: 20 });
  const { paths } = traceScene([laser(), block]);
  const outs = outputs(paths);
  assert.equal(outs.length, 2);
  const [n] = [principalIndices({ material: 'calcite' }, 632.8)];
  const expected = plateWalkoff(n.no, n.ne, 45, 20);
  close(expected.rhoDeg, 6.1888, 1e-4, 'calcite at 45°, 632.8 nm');
  const e = outs.find(p => branchOf(p) === 'e'), o = outs.find(p => branchOf(p) === 'o');
  close(Math.abs(e.pts[1].y - o.pts[1].y), Math.abs(expected.displacementMm), 1e-9, 'displacement');
  // The axis drawn at +45° (towards +y) sends the extraordinary beam the
  // other way, away from it.
  assert.ok(e.pts[1].y < o.pts[1].y);
  for (const p of outs) close(p.pts[2].y - p.pts[1].y, 0, 1e-9, 'parallel to the input');
  assert.match(readout(block), /632\.8 nm: n_o = 1\.6557, n_e = 1\.4849; walk-off 6\.19°, away from the optic axis, displacement 2\.169 mm over 20 mm/);
  assert.match(readout(block), /Ordinary beam: s-polarized/);
  assert.equal(displacerReading(block.id).length, 1);
});

test('P3: with the optic axis out of the plane, s sees n_e, p sees n_o, and nothing walks off at normal incidence', () => {
  const block = displacer({ axisPlane: 'normal' });
  const { paths } = traceScene([laser(), block]);
  const outs = outputs(paths);
  assert.equal(outs.length, 2);
  for (const p of outs) close(p.pts[1].y, 0, 1e-12);
  const s = outs.find(p => p.stokes.s1 < 0), pw = outs.find(p => p.stokes.s1 > 0);
  assert.equal(branchOf(s), 'e');
  assert.equal(branchOf(pw), 'o');
  assert.match(readout(block), /no walk-off with the axis out of the plane/);
  assert.match(readout(block), /Extraordinary beam: s-polarized/);
});

test('P3: a broadband beam is sampled across its band, each wavelength walking off by its own angle', () => {
  const { paths } = traceScene([make('pulsedlaser', -100, 0, { beamMode: 'line', wavelength: 800, pulseWidthFs: 8, pol: 45 }), displacer({ lengthMm: 30 })]);
  const es = outputs(paths).filter(p => branchOf(p) === 'e');
  assert.ok(es.length >= 2, 'an 8 fs pulse is sampled across its band');
  const wls = es.map(p => p.wl);
  assert.ok(Math.max(...wls) - Math.min(...wls) > 50, 'samples across the band');
  const ys = new Set(es.map(p => p.pts[1].y.toFixed(6)));
  assert.ok(ys.size > 1, 'each sample is displaced by its own walk-off');
  close(es.reduce((sum, p) => sum + p.intensity, 0), 0.5, 1e-9, 'the e beam keeps its share');
});

test('P3: a pulse through the displacer is stretched by the crystal\'s own dispersion, and the probe agrees with the detector', () => {
  // 30 fs at 800 nm, p-polarized: the extraordinary wave through 10 mm of
  // calcite cut at 45° adds 550.956 fs² (validation/reference/uniaxial.py).
  const det = make('detector', 220, 0);
  const { paths } = traceScene([make('pulsedlaser', -152, 0, { wavelength: 800, pulseWidthFs: 30, pol: 0, beamMode: 'line' }), make('beamdisplacer', 105, 0, { lengthMm: 10, aperture: 40, axisDeg: 45 }), det]);
  const samples = outputs(paths);
  assert.ok(samples.length > 1, 'the pulse is sampled across its band');
  const centre = samples.find(p => Math.abs(p.wl - 800) < 1e-6);
  close(centre.gdd, 550.956, 1e-3, 'the centre sample carries the pulse\'s GDD');
  assert.ok(samples.some(p => p.wl > 800 && p.gdd < centre.gdd) && samples.some(p => p.wl < 800 && p.gdd > centre.gdd), 'the others carry their own, as in glass');
  const expected = 30 * Math.sqrt(1 + (4 * Math.LN2 * 550.956 / 900) ** 2);
  close(detectorReading(det.id).pulse.stretchedPulseWidthFs, expected, 1e-3, 'Gaussian pulse through that GDD');
  assert.ok(samples.every(p => !p.pulse.fieldIssue));
  // The samples leave side by side: whichever a probe lands on, it reads the
  // duration of the pulse, not of that sample.
  for (const p of samples) close(probeAt(150, p.pts[1].y).pulse.durationFs, expected, 1e-3, `probe on the ${p.wl.toFixed(1)} nm sample`);
});

test('P3: a harmonic is dispersed at its own wavelength, from its own duration', () => {
  // The second harmonic of a 1064 nm pulse, alone after a short-pass: the
  // extraordinary wave at 532 nm gets 968.93 fs² from 10 mm of calcite, not
  // the 330.13 fs² of the pump, on a pulse √2 shorter than the pump's 30 fs.
  const det = make('detector', 260, 0, { aperture: 40 });
  const { paths } = traceScene([make('pulsedlaser', -52, 0, { beamMode: 'line', wavelength: 1064, pulseWidthFs: 30, pol: 0 }), make('crystal', 20, 0, { convert: 'shg', efficiency: 0.3 }),
    make('filter', 45, 0, { ftype: 'shortpass', cutoff: 700 }), make('beamdisplacer', 105, 0, { lengthMm: 10, aperture: 40, axisDeg: 45 }), det]);
  const samples = outputs(paths);
  assert.ok(samples.length && samples.every(p => p.wl < 700));
  const centre = samples.reduce((a, b) => (Math.abs(a.wl - 532) < Math.abs(b.wl - 532) ? a : b));
  close(centre.gdd, 968.93, 0.01);
  const { pulse } = detectorReading(det.id);
  close(pulse.gddFs2, 968.93, 0.01, 'the detector reads it at the harmonic\'s centre');
  const tau = 30 / Math.SQRT2, expected = tau * Math.hypot(1, 4 * Math.LN2 * 968.93 / tau ** 2);
  close(pulse.stretchedPulseWidthFs, expected, 0.01);
  for (const p of samples) close(probeAt(150, p.pts[1].y).pulse.durationFs, expected, 0.01, `probe on the ${p.wl.toFixed(1)} nm sample`);
});

test('P3 with T2: the probe\'s optical path and group delay use the crystal\'s own indices', () => {
  const L = 40, wl = 800, params = { material: 'calcite' };
  // Along the face normal the wave's phase index is n_o, or the
  // extraordinary index at the axis's angle to the normal.
  const index = { s: nm => principalIndices(params, nm).no, p: nm => {
    const { no, ne } = principalIndices(params, nm), a = Math.PI / 4;
    return no * ne / Math.hypot(no * Math.sin(a), ne * Math.cos(a));
  } };
  const read = (source, displacer) => {
    const before = make('probe', 40, 0, { prop: 'path' });
    const { paths } = traceScene([source, make('beamdisplacer', 105, 0, { lengthMm: L, aperture: 40, axisDeg: 45, ...displacer }), before]);
    const start = probeAt(40, 0).path;
    return outputs(paths).map(p => {
      const { y } = p.pts.at(-1), past = probeAt(165, y).path;
      return { past, difference: probePathDifference(past, upstreamProbePath(past, [start])) };
    });
  };
  const air = 125 - L;
  for (const [state, pol] of [['s', 90], ['p', 0]]) {
    const n = index[state], h = 0.05, ng = n(wl) - wl * (n(wl + h) - n(wl - h)) / (2 * h);
    const cw = make('cwlaser', -52, 0, { beamMode: 'line', wavelength: wl, pol });
    const pulsed = make('pulsedlaser', -52, 0, { beamMode: 'line', wavelength: wl, pulseWidthFs: 30, pol });
    for (const source of [cw, pulsed]) {
      const beams = read(source);
      assert.ok(beams.length >= 1);
      for (const { past, difference } of beams) {
        close(difference.phaseMm, air + n(wl) * L, 1e-6, `${state}: optical path`);
        close(difference.groupDelayPs, (air + ng * L) / 0.299792458, 1e-4, `${state}: group delay`);
        assert.ok(!past.notes.some(note => /set index/.test(note)));
      }
    }
    // Custom indices are the same at every wavelength: n_g = n, and it says so.
    const [{ past, difference }] = read(cw, { material: 'custom', noCustom: 1.6, neCustom: 1.5 });
    const fixed = state === 's' ? 1.6 : 1.6 * 1.5 / Math.hypot(1.6 * Math.SQRT1_2, 1.5 * Math.SQRT1_2);
    close(difference.phaseMm, air + fixed * L, 1e-6);
    close(difference.groupDelayPs * 0.299792458, air + fixed * L, 1e-6);
    assert.ok(past.notes.some(note => /set index/.test(note)));
  }
});

test('P3 with T2: light that starts inside the block has no optical path, whatever it meets first', () => {
  // The laser leaves 52 mm in front of its centre: at x = 0, the middle.
  const block = make('beamdisplacer', 0, 0, { lengthMm: 50, aperture: 40, axisDeg: 45, material: 'yvo4' });
  const laserAt = x => make('cwlaser', x - 52, 0, { beamMode: 'line', wavelength: 520, pol: 90 });
  for (const first of [[], [make('filter', 10, 0, { ftype: 'nd', trans: 0.5 })], [make('detector', 15, 0)]]) {
    traceScene([laserAt(0), block, ...first]);
    for (const x of first[0]?.type === 'detector' ? [5] : [5, 20, 50]) {
      const { path } = probeAt(x, 0);
      assert.equal(path.phaseMm, null, `${first[0]?.type || 'nothing'}, probe at ${x} mm`);
      assert.equal(path.groupDelayPs, null);
      assert.ok(path.notes.some(note => /inside a beam displacer/.test(note)));
    }
  }
  // On the entrance face, or within the 0.05 mm where the tracer meets no
  // surface, the light is not split and the crossing cannot be counted.
  for (const x of [-25, -25.02, -25.049]) {
    traceScene([laserAt(x), block]);
    for (const at of [0, 50]) assert.equal(probeAt(at, 0).path.phaseMm, null, `start ${x} mm`);
  }
  // From further back it is, and light leaving the exit face never was inside.
  const no = principalIndices({ material: 'yvo4' }, 520).no;
  for (const x of [-25.051, -25.1, -30]) {
    traceScene([laserAt(x), block]);
    close(probeAt(50, 0).path.phaseMm, 50 * no + (50 - x - 50), 1e-6, `start ${x} mm`);
  }
  // The same just behind another element; what lies before it stays known.
  const nd = x => make('filter', x, 0, { ftype: 'nd', trans: 0.5 });
  for (const x of [-25, -25.02]) {
    traceScene([laserAt(-50), nd(x), block]);
    close(probeAt(-30, 0).path.phaseMm, 20, 1e-9, 'before the filter');
    assert.deepEqual(probeAt(-30, 0).path.notes, []);
    for (const at of [0, 50]) assert.equal(probeAt(at, 0).path.phaseMm, null, `filter at ${x} mm`);
  }
  traceScene([laserAt(-50), nd(-25.1), block]);
  close(probeAt(50, 0).path.phaseMm, 50 * no + 50, 1e-6, 'filter 0.1 mm away');
  // An element inside the block, met by light that entered by the face.
  traceScene([laserAt(-50), block, nd(0)]);
  close(probeAt(50, 0).path.phaseMm, 50 * no + 50, 1e-6, 'filter inside');
  // The exit face can be missed the same way, just past an element inside.
  traceScene([laserAt(-50), block, nd(24.98)]);
  close(probeAt(20, 0).path.phaseMm, 45 * no + 25, 1e-6, 'before the filter');
  assert.equal(probeAt(50, 0).path.phaseMm, null, 'filter 0.02 mm before the exit face');
  traceScene([laserAt(25), block]);
  close(probeAt(50, 0).path.phaseMm, 25, 1e-9, 'from the exit face outward');
});

test('P3 with T2: at the edge of the crystal\'s data the optical path stays, without the group delay', () => {
  const read = wavelength => {
    traceScene([make('cwlaser', -52, 0, { beamMode: 'line', wavelength, pol: 90 }), make('beamdisplacer', 105, 0, { lengthMm: 40, aperture: 40, axisDeg: 45, material: 'yvo4' })]);
    return probeAt(165, 0).path;
  };
  const edge = read(488.05);
  close(edge.phaseMm, 165 - 40 + 40 * principalIndices({ material: 'yvo4' }, 488.05).no, 1e-6);
  assert.equal(edge.groupDelayPs, null);
  assert.ok(edge.notes.some(note => /group index cannot be computed/.test(note)));
  assert.ok(read(489).groupDelayPs > 0);
});

test('P3: a filter before the crystal decides which band the crystal\'s data must cover', () => {
  // A 6 fs pulse at 520 nm reaches below YVO₄'s 488 nm; the 515–525 nm a
  // band-pass leaves of it does not.
  const read = band => {
    const det = make('detector', 260, 0, { aperture: 40 });
    const { paths } = traceScene([make('pulsedlaser', -52, 0, { beamMode: 'line', wavelength: 520, pulseWidthFs: 6, pol: 0 }),
      make('filter', 45, 0, { ftype: 'bandpass', center: 520, band }), make('beamdisplacer', 105, 0, { lengthMm: 10, aperture: 40, axisDeg: 45, material: 'yvo4' }), det]);
    return { pulse: detectorReading(det.id).pulse, outs: outputs(paths) };
  };
  const inside = read(10);
  assert.ok(inside.pulse.stretchedPulseWidthFs > 0, 'the filtered band is covered');
  assert.match(inside.pulse.dispersionModel, /Filtered spectrum/);
  assert.ok(inside.outs.every(p => p.pulseDescribed && p.pulse.filteredPieces?.length === 1), 'the samples keep the filtered record');
  const across = read(100);
  assert.equal(across.pulse.stretchedPulseWidthFs, null, 'a band reaching below 488 nm still declines');
  assert.equal(across.pulse.dispersionModel, CRYSTAL_PULSE_ISSUE);
});

test('P3: a pulse whose band reaches past the crystal\'s data has no stated duration past it', () => {
  // YVO₄'s fit starts at 488 nm: a 6 fs pulse at 520 nm reaches below it.
  const { paths } = traceScene([make('pulsedlaser', -152, 0, { wavelength: 520, pulseWidthFs: 6, pol: 0, beamMode: 'line' }), make('beamdisplacer', 105, 0, { lengthMm: 10, aperture: 40, axisDeg: 45, material: 'yvo4' })]);
  const outs = outputs(paths).filter(p => p.pulse);
  assert.ok(outs.length);
  assert.ok(outs.some(p => p.pulse.fieldIssue === CRYSTAL_PULSE_ISSUE));
});

test('P3: the Gaussian beam is followed through the crystal, each beam with its own index', () => {
  // A 100 µm waist 3 mm before 40 mm of calcite: the readout past it is the
  // plate's equivalent air length (validation/reference/uniaxial.py), and the
  // matrix stays lossless (no estimate).
  for (const [pol, equivalent] of [[0, 25.28529], [90, 24.15911]]) {
    const det = make('detector', 300, 0);
    traceScene([make('cwlaser', -9, 0, { beamMode: 'beam', beamWidth: 0.2, wavelength: 632.8, pol }), make('beamdisplacer', 120, 0, { lengthMm: 40, aperture: 40, axisDeg: 45 }), det]);
    const reading = detectorReading(det.id);
    assert.ok(reading.beam?.branches?.length, 'a beam reaches the detector');
    assert.ok(!reading.beam.declined?.length, 'nothing declines it');
    const [b] = reading.beam.branches;
    assert.equal(b.estimate ?? null, null);
    close(b.waistUm, 100, 1e-6, 'a parallel plate keeps the waist');
  }
  // With the axis out of the plane each beam alone is followed; both
  // together leave on one line, where the detector says two branches overlap
  // (each was followed up to it, paired with its own companions).
  for (const pol of [0, 90]) {
    const one = make('detector', 300, 0);
    traceScene([make('cwlaser', -9, 0, { beamMode: 'beam', beamWidth: 0.2, wavelength: 632.8, pol }), make('beamdisplacer', 120, 0, { lengthMm: 40, aperture: 40, axisPlane: 'normal' }), one]);
    close(detectorReading(one.id).beam.branches[0].waistUm, 100, 1e-6);
  }
  const both = make('detector', 300, 0);
  traceScene([make('cwlaser', -9, 0, { beamMode: 'beam', beamWidth: 0.2, wavelength: 632.8, pol: 45 }), make('beamdisplacer', 120, 0, { lengthMm: 40, aperture: 40, axisPlane: 'normal' }), both]);
  // They are orthogonal: the reading says their powers add without
  // interfering, not that they interfere.
  const reason = detectorReading(both.id).beam.declined[0].reason;
  assert.match(reason, /orthogonal polarizations: their powers add without interfering/);
  assert.doesNotMatch(reason, /they interfere/);
  // After an analyzer at 45° the two are in one state: now they interfere.
  const analyzed = make('detector', 300, 0);
  traceScene([make('cwlaser', -9, 0, { beamMode: 'beam', beamWidth: 0.2, wavelength: 632.8, pol: 45 }), make('beamdisplacer', 120, 0, { lengthMm: 40, aperture: 40, axisPlane: 'normal' }),
    make('polarizer', 200, 0, { pangle: 45, length: 30 }), analyzed]);
  assert.match(detectorReading(analyzed.id).beam.declined[0].reason, /add as fields \(they interfere\)/);
});

test('P3: each beam keeps its split record through a split, a recombination and a wavelength conversion', () => {
  // A split: a beamsplitter after the displacer; a conversion: an SHG
  // crystal on the transmitted side.
  const { paths } = traceScene([laser({ wavelength: 1064 }), displacer({ aperture: 30 }), make('bs', 160, 0), make('crystal', 220, 0, { convert: 'shg', efficiency: 0.3 })]);
  const records = paths.filter(p => p.crystalBranches?.length);
  const splits = new Set(records.flatMap(p => p.crystalBranches.map(b => b.split)));
  assert.equal(splits.size, 1, 'one split');
  // Reflected by the beamsplitter: a path that starts on it and leaves across the bench.
  const reflected = records.filter(p => Math.abs(p.pts[0].x - 160) < 2 && Math.abs(p.pts[1].x - p.pts[0].x) < 1e-6);
  assert.deepEqual(new Set(reflected.map(branchOf)), new Set(['o', 'e']), 'both beams reflected by the beamsplitter keep their record');
  const green = records.filter(p => Math.abs(p.wl - 532) < 1e-6);
  assert.deepEqual(new Set(green.map(branchOf)), new Set(['o', 'e']), 'the generated light keeps the record of the beam that made it');
  // Everything else carries no record.
  const { paths: plain } = traceScene([laser(), make('bs', 160, 0)]);
  assert.ok(plain.every(p => !p.crystalBranches));
});

// The issue's case: a displacer whose s beam alone crosses a half-wave plate
// at 45°, then a non-polarizing beamsplitter overlaps the two beams. Variant
// A sends the e beam round by three mirrors, B the o beam, so they reach the
// beamsplitter in either order.
function overlapScene({ hwp, variant }) {
  const ye = -50 * Math.tan(rad(6.188764336175));
  const els = [laser({ pol: 30 }), make('beamdisplacer', 60, 0, { lengthMm: 50, aperture: 30, axisDeg: 45 })];
  if (hwp) els.push(make('hwp', 130, 0, { a: 45, length: 3 }));
  if (variant === 'A') {
    els.push(make('mirror', 160, ye, { length: 3 }, -45), make('mirror', 160, 30, { length: 6 }, -45), make('mirror', 200, 30, { length: 6 }, 45));
    els.push(make('bs', 200, 0));
  } else {
    els.push(make('mirror', 160, 0, { length: 3 }, -45), make('mirror', 160, 30, { length: 6 }, -45), make('mirror', 200, 30, { length: 6 }, 45));
    els.push(make('bs', 200, ye));
  }
  const y = variant === 'A' ? 0 : ye;
  const det = make('detector', 260, y);
  els.push(det);
  const power = make('probe', 240, y, { prop: 'power', sampleDiameterMm: 2 });
  const pol = make('probe', 240, y, { prop: 'pol', sampleDiameterMm: 2 });
  els.push(power, pol);
  traceScene(els);
  const card = el => registry.probe.svg(el, els).replace(/<[^>]+>/g, ' ');
  return { reading: detectorReading(det.id), probe: probeBeamsAt(240, y, 1), powerCard: card(power), polCard: card(pol) };
}

test('P3: beams of one split that a half-wave plate in one arm and a beamsplitter overlap carry the power warning, in either order', () => {
  for (const variant of ['A', 'B']) {
    const withPlate = overlapScene({ hwp: true, variant });
    close(withPlate.reading.signal, 0.5, 1e-9, `${variant}: the beamsplitter port gets half of each`);
    assert.ok(withPlate.reading.approximations.includes(CRYSTAL_POWER_NOTE), `${variant}: power warning`);
    assert.ok(withPlate.reading.approximations.includes(CRYSTAL_POLARIZATION_NOTE), `${variant}: polarization caveat`);
    assert.ok(withPlate.probe.length && withPlate.probe.every(b => b.approximation.includes(CRYSTAL_POWER_NOTE)), `${variant}: probe warns`);
    const without = overlapScene({ hwp: false, variant });
    assert.ok(!without.reading.approximations.includes(CRYSTAL_POWER_NOTE), `${variant}: orthogonal beams add exactly`);
    assert.ok(without.reading.approximations.includes(CRYSTAL_POLARIZATION_NOTE), `${variant}: the overlap's state is still an average`);
    assert.ok(without.probe.every(b => !b.approximation?.includes(CRYSTAL_POWER_NOTE)));
    // The probe's cards say so, not only its data.
    assert.match(withPlate.powerCard, /Power may be off: unmodelled interference of displacer beams/);
    assert.doesNotMatch(without.powerCard, /unmodelled interference/);
    assert.match(without.polCard, /Both beams of a displacer: average state, not their overlap/);
  }
});

test('P3: a polarizer at an angle projects both beams onto one axis: where a lens then overlaps them a reading warns; a second displacer that recombines them does not', () => {
  // Both beams through one analyzer at 45°: side by side on a wide detector
  // they do not overlap, so no power warning; a lens focusing both onto it
  // overlaps them, and the reading warns.
  const det = make('detector', 200, 0, { aperture: 20 });
  traceScene([laser(), displacer(), make('polarizer', 150, 0, { pangle: 45, length: 30 }), det]);
  assert.ok(!detectorReading(det.id).approximations.includes(CRYSTAL_POWER_NOTE), 'side by side');
  const focus = make('detector', 269, 0, { aperture: 20 }); // its face at the focus, 250 mm
  traceScene([laser(), displacer(), make('polarizer', 150, 0, { pangle: 45, length: 30 }), make('lens', 200, 0, { f: 50 }), focus]);
  const r = detectorReading(focus.id);
  assert.ok(r.approximations.includes(CRYSTAL_POWER_NOTE), 'overlapped at the focus');
  // An analyzer at 0° passes only the p beam: no overlap, no warning.
  const det2 = make('detector', 200, 0, { aperture: 20 });
  traceScene([laser(), displacer(), make('polarizer', 150, 0, { pangle: 0, length: 30 }), det2]);
  assert.ok(!detectorReading(det2.id).approximations.some(a => a === CRYSTAL_POWER_NOTE || a === CRYSTAL_POLARIZATION_NOTE));
  // A second displacer with the axis mirrored walks the e beam back: the two
  // overlap again, orthogonal, so the power is exact and only the state is
  // an average.
  const det3 = make('detector', 200, 0, { aperture: 4 });
  const { paths } = traceScene([laser(), displacer(), make('beamdisplacer', 125, 0, { lengthMm: 10, aperture: 30, axisDeg: -45 }), det3]);
  const r3 = detectorReading(det3.id);
  close(r3.signal, 1, 1e-9);
  assert.ok(!r3.approximations.includes(CRYSTAL_POWER_NOTE));
  assert.ok(r3.approximations.includes(CRYSTAL_POLARIZATION_NOTE));
  const ends = paths.filter(p => Math.abs(p.pts.at(-1).x - 200) < 1e-6 || p.pts.at(-1).x > 1000).map(p => p.pts.at(-2).y);
  for (const y of ends) close(y, 0, 1e-9, 'recombined');
});

test('P3: a saved beam displacer missing its settings opens with the defaults', () => {
  const sketch = parseSketch(JSON.stringify({ version: 1, elements: [{ id: 'b1', type: 'beamdisplacer', x: 0, y: 0, rot: 0, params: { lengthMm: 15 } }] }), registry);
  const el = sketch.elements.find(e => e.id === 'b1');
  assert.equal(el.params.lengthMm, 15);
  assert.equal(el.params.material, 'calcite');
  assert.equal(el.params.axisDeg, 45);
  assert.equal(el.params.axisPlane, 'plane');
});

// Every number the example page quotes, read from the trace, in the page's
// order: each change from the setup as it opens.
test('P3: the beam displacer example reads what its page says', async () => {
  const { readFile } = await import('node:fs/promises');
  const text = await readFile(new URL('../Examples/Beam Routing/Beam displacer — two polarizations side by side.json', import.meta.url), 'utf8');
  const meters = change => {
    const scene = parseSketch(text, registry);
    change(id => scene.elements.find(e => e.id === id).params);
    traceScene(scene.elements, scene.beams);
    const mW = id => (detectorReading(id)?.sourceFractions || []).reduce((sum, f) => sum + f.fraction, 0) * 10;
    return { e: mW('meterE'), o: mW('meterO'), notes: detectorReading('meterO')?.approximations || [] };
  };
  const opens = meters(() => {});
  close(opens.e, 7.5, 0.005, 'extraordinary meter');
  close(opens.o, 2.5, 0.005, 'ordinary meter');
  const block = parseSketch(text, registry).elements.find(e => e.id === 'displacer');
  traceScene(parseSketch(text, registry).elements);
  assert.match(readout(block), /walk-off 6\.19°, away from the optic axis, displacement 4\.337 mm over 40 mm/);
  const rows = [
    [p => { p('laser').pol = 0; }, 10, 0],
    [p => { p('laser').pol = 45; }, 5, 5],
    [p => { p('displacer').axisPlane = 'normal'; }, 0, 10],
    [p => { p('displacer').material = 'yvo4'; }, 0, 10],
  ];
  for (const [change, e, o] of rows) {
    const r = meters(change);
    close(r.e, e, 0.005); close(r.o, o, 0.005);
    if (o === 10) assert.ok(r.notes.includes(CRYSTAL_POLARIZATION_NOTE), 'both beams on one meter: the polarization is an average');
  }
});

test('P3: a warning the beams earned upstream survives a fiber, and the fiber input is a place they meet', () => {
  // The issue's overlap (half-wave plate in the o beam, beamsplitter), then a
  // polarizing beamsplitter that keeps one beam's light: the reading after
  // it warns, with or without a fiber between.
  const ye = -50 * Math.tan(rad(6.188764336175));
  const base = () => [laser({ pol: 30 }), make('beamdisplacer', 60, 0, { lengthMm: 50, aperture: 30, axisDeg: 45 }),
    make('hwp', 130, 0, { a: 22.5, length: 3 }),
    make('mirror', 160, ye, { length: 3 }, -45), make('mirror', 160, 30, { length: 6 }, -45), make('mirror', 200, 30, { length: 6 }, 45),
    make('bs', 200, 0)];
  const direct = make('detector', 300, 0);
  traceScene([...base(), direct]);
  assert.ok(detectorReading(direct.id).approximations.includes(CRYSTAL_POWER_NOTE));
  const after = make('detector', 420, 0, { aperture: 40 });
  traceScene([...base(), after], [{
    id: 'fiber-p3', kind: 'fiber', pts: [{ x: 260, y: 0 }, { x: 360, y: 0 }], width: 20, propagate: true, inputNA: 0.22,
    groupIndex: 1.5, lossDbPerM: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 },
  }]);
  const r = detectorReading(after.id);
  assert.ok(r, 'light comes out of the fiber');
  assert.ok(r.approximations.includes(CRYSTAL_POWER_NOTE), 'the warning comes through the fiber');
});

test('P3: two beams crossing one element at different places do not meet there', () => {
  // After a half-wave plate in the o beam both are p; they cross one ND
  // filter 5.4 mm apart. A narrow detector on the o beam alone reads it
  // without a power warning, filter or not.
  for (const nd of [false, true]) {
    const det = make('detector', 260, 0, { aperture: 2 });
    const els = [laser({ pol: 30 }), make('beamdisplacer', 60, 0, { lengthMm: 50, aperture: 30, axisDeg: 45 }), make('hwp', 130, 0, { a: 45, length: 3 }), det];
    if (nd) els.push(make('filter', 200, 0, { ftype: 'nd', trans: 0.5, length: 30 }));
    traceScene(els);
    const r = detectorReading(det.id);
    close(r.signal, 0.25 * (nd ? 0.5 : 1), 1e-9);
    assert.ok(!r.approximations.includes(CRYSTAL_POWER_NOTE), nd ? 'with the filter' : 'without it');
  }
});

test('P3: the drawn block, the traced block and the readout share one length, and the readout names the sense from the axis', () => {
  for (const L of [1, 2.5]) {
    const block = displacer({ lengthMm: L });
    const { paths } = traceScene([laser(), block]);
    const outs = outputs(paths);
    const n = principalIndices({ material: 'calcite' }, 632.8);
    const want = Math.abs(plateWalkoff(n.no, n.ne, 45, L).displacementMm);
    close(Math.abs(outs[0].pts[1].y - outs[1].pts[1].y), want, 1e-9, `traced at ${L} mm`);
    assert.match(readout(block), new RegExp(`displacement ${want.toFixed(3).replace('.', '\\.')} mm over ${L} mm`));
    close(registry.beamdisplacer.size_(block).w, L + 8, 1e-12, 'drawn');
  }
  const mirrored = displacer({ axisDeg: -45 });
  const { paths } = traceScene([laser(), mirrored]);
  const e = outputs(paths).find(p => branchOf(p) === 'e');
  assert.ok(e.pts[1].y > 0, 'with the axis at −45° the e beam walks to +y, away from it');
  assert.match(readout(mirrored), /away from the optic axis/);
});

test('P3: light that starts inside the block survives a total reflection as the ordinary wave', () => {
  // A source inside a long block, aimed steeply at its side wall.
  // (The laser's beam leaves 52 mm in front of the element's centre.)
  const source = make('cwlaser', -30 - 52 * Math.cos(rad(20)), -52 * Math.sin(rad(20)), { beamMode: 'line', wavelength: 632.8, pol: 90, avgPowerW: 1 }, 20);
  const block = make('beamdisplacer', 0, 0, { lengthMm: 100, aperture: 40, axisDeg: 45 });
  const { paths } = traceScene([block, source]);
  const inside = paths.filter(p => p.pts.some(q => Math.abs(q.y) > 19.9 && Math.abs(q.y) < 20.1));
  assert.ok(inside.length, 'the light reaches the side wall');
  assert.ok(paths.some(p => p.pts.length >= 2 && p.pts.some(q => Math.abs(q.x) >= 49.9)), 'and goes on past the reflection');
});

test('P3: a probe whose circle holds the crossing warns, wherever in the circle the beams cross', () => {
  // A 45° analyzer and a lens cross the two beams at x = 250 mm; a 10 mm
  // probe centred 3 mm before the crossing still takes it in.
  for (const at of [250, 247]) {
    const power = make('probe', at, 0, { prop: 'power', sampleDiameterMm: 10 });
    const els = [laser(), displacer(), make('polarizer', 150, 0, { pangle: 45, length: 30 }), make('lens', 200, 0, { f: 50 }), power];
    traceScene(els);
    assert.match(registry.probe.svg(power, els).replace(/<[^>]+>/g, ' '), /unmodelled interference/, `probe at ${at} mm`);
  }
  // Away from the crossing, past where the beams have separated again, it does not.
  const far = make('probe', 300, 0, { prop: 'power', sampleDiameterMm: 1 });
  const els = [laser(), displacer(), make('polarizer', 150, 0, { pangle: 45, length: 30 }), make('lens', 200, 0, { f: 50 }), far];
  traceScene(els);
  assert.doesNotMatch(registry.probe.svg(far, els).replace(/<[^>]+>/g, ' '), /unmodelled interference/);
});

test('P3: beams of one split that share no wavelength have no cross term: polarization caveat, no power warning', () => {
  // The issue's overlap, with the o beam frequency-doubled and its
  // fundamental removed before the beamsplitter.
  const ye = -50 * Math.tan(rad(6.188764336175));
  const det = make('detector', 260, 0);
  const els = [laser({ pol: 30 }), make('beamdisplacer', 60, 0, { lengthMm: 50, aperture: 30, axisDeg: 45 }),
    make('hwp', 120, 0, { a: 45, length: 3 }), make('crystal', 135, 0, { convert: 'shg', efficiency: 0.3, aperture: 6 }),
    make('filter', 150, 0, { ftype: 'shortpass', cutoff: 500, length: 4 }),
    make('mirror', 160, ye, { length: 3 }, -45), make('mirror', 160, 30, { length: 6 }, -45), make('mirror', 200, 30, { length: 6 }, 45),
    make('bs', 200, 0), det];
  traceScene(els);
  const r = detectorReading(det.id);
  assert.ok(r, 'both reach the detector');
  assert.ok(!r.approximations.includes(CRYSTAL_POWER_NOTE), 'no shared wavelength, no interference');
  assert.ok(r.approximations.includes(CRYSTAL_POLARIZATION_NOTE));
});

test('P3: broadband slices are compared by the bands they stand for, not by their node wavelengths', () => {
  // A 600–680 nm continuum through the displacer; each beam passes its own
  // band-pass, then a 45° analyzer and a lens bring them to one focus.
  const read = (bandE, bandO) => {
    const sc = make('sclaser', -100, 0, { beamMode: 'line', avgPowerW: 1, scMin: 600, scMax: 680, pol: 45 });
    const ye = -10 * Math.tan(rad(6.188764336175));
    const filt = (y, [lo, hi]) => make('filter', 130, y, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 0.8 });
    const det = make('detector', 269, 0, { aperture: 20 });
    traceScene([sc, displacer(), filt(ye, bandE), filt(0, bandO), make('polarizer', 150, 0, { pangle: 45, length: 30 }), make('lens', 200, 0, { f: 50 }), det]);
    return detectorReading(det.id);
  };
  const shared = read([632, 638], [636, 639]);
  assert.ok(shared, 'both bands reach the focus');
  assert.ok(shared.approximations.includes(CRYSTAL_POWER_NOTE), '636–638 nm is shared');
  const touching = read([632, 640], [640, 648]);
  assert.ok(touching.approximations.includes(CRYSTAL_POLARIZATION_NOTE), 'both reach');
  assert.ok(!touching.approximations.includes(CRYSTAL_POWER_NOTE), 'bands that only touch share no light');
});

test('P3: the beam readout takes the polarization each branch arrives with, after a mirror too', () => {
  // A half-wave plate turns both beams by 45°, orthogonal still; a mirror
  // folds the extraordinary one onto the ordinary, and its reflection turns
  // the state over: both arrive in the same one, and their fields add.
  const ye = -40 * Math.tan(rad(6.188764336175)), delta = Math.atan(-ye / 15);
  const det = make('detector', 369, 0, { aperture: 10 });
  const els = [make('cwlaser', -9, 0, { beamMode: 'beam', beamWidth: 0.2, wavelength: 632.8, pol: 45 }), make('beamdisplacer', 120, 0, { lengthMm: 40, aperture: 40, axisDeg: 45 }),
    make('hwp', 200, 0, { a: 22.5 }), make('mirror', 335, ye, { length: 25 }, 90 + delta * 90 / Math.PI), det];
  traceScene(els);
  const { beam } = detectorReading(det.id);
  assert.match(beam.declined[0]?.reason ?? '', /they interfere/, JSON.stringify(beam));
});

test('P3: the beam readout compares the bands that overlap, not the sample wavelengths', () => {
  const read = (bandE, bandO) => {
    const ye = -40 * Math.tan(rad(6.18));
    const filt = (y, [lo, hi]) => make('filter', 160, y, { ftype: 'bandpass', center: (lo + hi) / 2, band: hi - lo, length: 3 });
    const det = make('detector', 319, 0, { aperture: 20 });
    traceScene([make('sclaser', -9, 0, { beamMode: 'beam', beamWidth: 0.2, scMin: 600, scMax: 680, pol: 45 }), make('beamdisplacer', 120, 0, { lengthMm: 40, aperture: 40, axisDeg: 45 }),
      filt(ye, bandE), filt(0, bandO), make('polarizer', 180, 0, { pangle: 45, length: 30 }), make('lens', 250, 0, { f: 50 }), det]);
    return { det: detectorReading(det.id), probe: beamAtPoint(299.5, 0, 1) };
  };
  const shared = read([632, 638], [636, 639]);
  assert.match(shared.det.beam.declined[0]?.reason ?? '', /they interfere/, '636–638 nm is shared');
  assert.ok(shared.probe.some(b => /they interfere/.test(b.issue?.reason)), 'and at the probe');
  const touching = read([632, 640], [640, 648]);
  assert.equal(touching.det.beam.declined.length, 0, 'bands that only touch share no light');
  assert.ok(touching.det.beam.branches.length >= 1);
  assert.ok(touching.probe.every(b => !b.issue));
});

test('P3: light a crystal generates inside the pump\'s own band has no duration past the displacer, through a fiber too', () => {
  // A fixed 805 nm line from a 100 fs pump at 800 nm still carries the
  // pump's record, and its wavelength does not tell it apart.
  const pump = () => make('pulsedlaser', -52, 0, { beamMode: 'line', wavelength: 800, pulseWidthFs: 100, pol: 0 });
  const line = outWl => make('crystal', 20, 0, { convert: 'custom', outWl, efficiency: 0.5, transmitPump: false });
  const read = (elements, beams = []) => {
    const det = make('detector', 420, 0, { aperture: 60 });
    traceScene([...elements, make('beamdisplacer', 305, 0, { lengthMm: 10, aperture: 40, axisDeg: 45 }), det], beams);
    return detectorReading(det.id).pulse;
  };
  const fiber = [{ id: 'fiber-gen', kind: 'fiber', pts: [{ x: 80, y: 0 }, { x: 200, y: 0 }], width: 20, propagate: true, inputNA: 0.22,
    groupIndex: 1.5, lossDbPerM: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } }];
  for (const wl of [805, 850]) {
    for (const beams of [[], fiber]) {
      const pulse = read([pump(), line(wl)], beams);
      assert.equal(pulse.stretchedPulseWidthFs, null, `${wl} nm${beams.length ? ' through a fiber' : ''}`);
      assert.equal(pulse.dispersionModel, CRYSTAL_GENERATED_ISSUE);
    }
  }
  // The laser's own pulse keeps its duration through the same fiber.
  assert.ok(read([pump()], fiber).stretchedPulseWidthFs > 100);
});

test('P3: the probe declines a filtered pulse where the detector does', () => {
  // 6 fs at 520 nm cut to 505–535 nm: 10 mm of YVO₄ varies the GDD across
  // that band by more than one quadratic phase describes.
  const read = band => {
    const det = make('detector', 260, 0, { aperture: 40 });
    const { paths } = traceScene([make('pulsedlaser', -52, 0, { beamMode: 'line', wavelength: 520, pulseWidthFs: 6, pol: 0 }),
      make('filter', 45, 0, { ftype: 'bandpass', center: 520, band }), make('beamdisplacer', 105, 0, { lengthMm: 10, aperture: 40, axisDeg: 45, material: 'yvo4' }), det]);
    const { pulse } = detectorReading(det.id);
    return { pulse, probes: outputs(paths).map(p => probeAt(200, p.pts[1].y).pulse) };
  };
  const wide = read(30);
  assert.equal(wide.pulse.stretchedPulseWidthFs, null);
  for (const probe of wide.probes) {
    assert.equal(probe.durationFs, null);
    assert.equal(probe.durationIssue, wide.pulse.dispersionModel);
  }
  const narrow = read(10);
  for (const probe of narrow.probes) close(probe.durationFs, narrow.pulse.stretchedPulseWidthFs, 1e-9, 'the same number where it has one');
});

test('P3: the probe agrees with the detector on a filtered pulse behind a fiber, and at the edge of the crystal\'s data', () => {
  const read = ({ band, center, lengthMm, fiber }) => {
    const det = make('detector', 420, 0, { aperture: 60 });
    const beams = fiber ? [{ id: 'fiber-own', kind: 'fiber', pts: [{ x: 20, y: 0 }, { x: 140, y: 0 }], width: 20, propagate: true, inputNA: 0.22,
      groupIndex: 1.5, lossDbPerM: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } }] : [];
    const { paths } = traceScene([make('pulsedlaser', -52, 0, { beamMode: 'line', wavelength: 520, pulseWidthFs: 6, pol: 0 }),
      make('filter', 200, 0, { ftype: 'bandpass', center, band }), make('beamdisplacer', 305, 0, { lengthMm, aperture: 40, axisDeg: 45, material: 'yvo4' }), det], beams);
    const { pulse } = detectorReading(det.id);
    const outs = outputs(paths).filter(p => p.pts[1].x < 420);
    assert.ok(outs.length >= 5);
    return { pulse, probes: outs.map(p => { const [a, b] = p.pts.slice(1, 3), t = (400 - a.x) / (b.x - a.x); return probeAt(400, a.y + t * (b.y - a.y)).pulse; }) };
  };
  // Through a fiber the pulse is still its own: 505–535 nm is too broad for
  // one quadratic phase after 10 mm of YVO₄.
  const relaunched = read({ center: 520, band: 30, lengthMm: 10, fiber: true });
  // At 488 nm, the end of YVO₄'s data, the sample's own dispersion is unknown.
  const edge = read({ center: 493, band: 10, lengthMm: 1, fiber: false });
  for (const { pulse, probes } of [relaunched, edge]) {
    assert.equal(pulse.stretchedPulseWidthFs, null);
    for (const probe of probes) {
      assert.equal(probe.durationFs, null);
      assert.equal(probe.durationIssue, pulse.dispersionModel);
    }
  }
});

test('P3: the probe keeps apart one laser\'s pulses relaunched by two fibers', () => {
  // One 30 fs pulse split into two 120 mm fibers, 0 and 30 ps²/km, whose
  // outputs cross one calcite displacer 18 mm apart.
  const fiber = (id, y, beta2) => ({ id, kind: 'fiber', pts: [{ x: 60, y }, { x: 180, y }], width: 20, propagate: true, inputNA: 0.22,
    groupIndex: 1.5, lossDbPerM: 0, dispersionParameter: 'beta2', beta2Ps2PerKm: beta2, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } });
  const run = dets => traceScene([make('pulsedlaser', -100, 0, { beamMode: 'line', wavelength: 800, pulseWidthFs: 30, pol: 0 }),
    make('bs', 0, 0, {}, 90), make('mirror', 0, 18, { length: 12 }, -45),
    make('beamdisplacer', 305, 9, { lengthMm: 10, aperture: 60, axisDeg: 45, material: 'calcite' }), ...dets], [fiber('fiber-a', 0, 0), fiber('fiber-b', 18, 30)]).paths;
  // Each fiber emits a cone, whose rays cross the crystal at angles of their
  // own: probe and detector are compared on the same ray of each.
  const at420 = run([]).filter(p => p.crystalBranches?.length && Math.abs(p.wl - 800) < 1).map(p => p.pts.slice(-2)).filter(([, b]) => b.x > 420)
    .map(([a, b]) => a.y + (420 - a.x) / (b.x - a.x) * (b.y - a.y));
  const read = [0, 18].map(axis => {
    const y = at420.reduce((best, v) => (Math.abs(v - axis) < Math.abs(best - axis) ? v : best));
    const det = make('detector', 439, y, { aperture: 0.6 }); // its face is at 420
    run([det]);
    const { stretchedPulseWidthFs } = detectorReading(det.id).pulse;
    close(probeAt(419.9, y).pulse.durationFs, stretchedPulseWidthFs, 1e-6);
    const beams = probeBeamsAt(419.9, y, 0.2);
    assert.ok(beams.length);
    for (const beam of beams) close(beam.pulse.durationFs, stretchedPulseWidthFs, 1e-6);
    return stretchedPulseWidthFs;
  });
  close(read[0], 59.1, 0.1);
  close(read[1], 384.8, 0.5);
});
