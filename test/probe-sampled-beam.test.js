// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Dispersive glass carries a broadband beam on as wavelength samples. Until
// something turns them apart they are one beam, and the probe reads one.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createElement, registry } from '../sketch/js/elements.js';
import { traceScene, detectorReading, probeAt, probeBeamsAt } from '../sketch/js/raytrace.js';
import { spectrumWeight } from '../sketch/js/spectrum.js';
import { scopeTrace } from '../sketch/js/pulses.js';

await import('../sketch/js/detector-instruments.js');

let seq = 0;
const place = (type, x, y = 0, params = {}, rot = 0) => {
  const el = createElement(type, x, y);
  Object.assign(el.params, params);
  el.rot = rot;
  el.id = `${type}-${++seq}`;
  return el;
};
const close = (a, b, tol, label = '') => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);
const pulsed = (params = {}) => place('pulsedlaser', -100, 0, { beamMode: 'line', wavelength: 800, pulseWidthFs: 30, avgPowerW: 1, ...params });
const rod = (x, params = {}) => place('glassrod', x, 0, { rodlen: 20, dia: 25, material: 'nbk7', ...params });
const card = (prop, elements, x = 200, y = 0) => {
  const probe = place('probe', x, y, { prop });
  const all = [...elements, probe];
  traceScene(all);
  return registry.probe.svg(probe, all).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
};
const beams = (elements, x = 200, y = 0) => { traceScene(elements); return probeBeamsAt(x, y, 5); };

test('a pulse behind glass is one beam in every view, with the band it had', () => {
  for (const source of [pulsed(), pulsed({ beamMode: 'beam', beamWidth: 4 })]) {
    const before = beams([source])[0], after = beams([source, rod(50)]);
    assert.equal(after.length, 1);
    close(after[0].wl, before.wl, 1e-9, 'wavelength');
    close(after[0].bw, before.bw, 1e-9, 'bandwidth');
    assert.deepEqual(after[0].spec, before.spec, 'the spectrum it was cut from');
    assert.equal(card('wl', [source, rod(50)]), card('wl', [source]));
    assert.equal(card('spectrum', [source, rod(50)]), card('spectrum', [source]));
    assert.match(card('duration', [source, rod(50)]), /^87\.8 fs$/);
    assert.equal(card('pol', [source, rod(50)]), 'linear 0°');
  }
});

test('its numbers are the detector\'s: power, duration, and arrival', () => {
  const det = place('detector', 300, 0, { aperture: 20 });
  traceScene([pulsed(), rod(50), det]);
  const [beam] = probeBeamsAt(200, 0, 5), reading = detectorReading(det.id);
  close(beam.power, reading.signal, 1e-12, 'power');
  close(beam.pulse.durationFs, reading.pulse.stretchedPulseWidthFs, 1e-9, 'duration');
  const nearest = probeAt(200, 0);
  close(nearest.intensity, reading.signal, 1e-12, 'the single reading carries all of it too');
  close(nearest.bw, beam.bw, 1e-12, 'and its band');
});

test('a filter behind the glass leaves one beam with the band it passed', () => {
  const det = place('detector', 300, 0, { aperture: 20 });
  const elements = [pulsed(), rod(50), place('filter', 120, 0, { ftype: 'bandpass', center: 805, band: 20 })];
  traceScene([...elements, det]);
  const [beam, ...others] = probeBeamsAt(200, 0, 5);
  assert.equal(others.length, 0);
  close(beam.spec.lo, 795, 1e-6); close(beam.spec.hi, 815, 1e-6);
  close(beam.power, detectorReading(det.id).signal, 1e-12);
  // The same filter before the glass leaves the same light.
  const [first] = beams([pulsed(), place('filter', -20, 0, { ftype: 'bandpass', center: 805, band: 20 }), rod(50)]);
  close(beam.wl, first.wl, 0.05, 'centre'); close(beam.bw, first.bw, 0.2, 'width');
});

test('a continuum and a lamp behind glass keep their band and their lines', () => {
  const sc = place('sclaser', -100, 0, { beamMode: 'line', scMin: 500, scMax: 900, avgPowerW: 1 });
  assert.equal(card('wl', [sc, rod(50)]), 'SC 500–900 nm');
  // A mercury lamp collimated by an off-axis parabola, through a window.
  const lamp = createElement('pointsource', 175, 200), oap = createElement('oap', 150, 200);
  Object.assign(lamp.params, { sourceKind: 'lamp', lampType: 'mercury', spread: 360, nrays: 24 });
  Object.assign(oap.params, { length: 110, f: 25 });
  const window = place('glassrod', 230, 200, { rodlen: 20, dia: 60, material: 'nbk7' });
  const lines = elements => { traceScene(elements); return probeBeamsAt(280, 200, 5).filter(b => b.spec?.kind === 'lines').map(b => b.spec.lines.map(l => l.nm)); };
  // (Oblique lamp light also reaches the window's side and leaves as separate colours.)
  const longest = lists => lists.reduce((a, b) => (b.length > a.length ? b : a));
  const through = longest(lines([lamp, oap, window])), free = longest(lines([lamp, oap]));
  assert.equal(free.length, 7);
  assert.deepEqual(through, free, 'its lines together, with and without the window');
});

test('colours a prism has turned apart stay separate beams, and those it reflects out in parallel are one', () => {
  const read = rot => {
    const { paths } = traceScene([pulsed({ pulseWidthFs: 10 }), place('prism', 60, 5, { material: 'nsf11', psize: 40 }, rot)]);
    const out = paths.filter(p => p.pathPhase).map(p => ({ wl: p.wl, a: p.pts.at(-2), b: p.pts.at(-1) })).filter(o => Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y) > 500);
    const angles = out.map(o => Math.atan2(o.b.y - o.a.y, o.b.x - o.a.x));
    const { a, b } = out.reduce((best, o) => (Math.abs(o.wl - 800) < Math.abs(best.wl - 800) ? o : best)), l = Math.hypot(b.x - a.x, b.y - a.y);
    return { spread: Math.max(...angles) - Math.min(...angles), beams: probeBeamsAt(a.x + 40 * (b.x - a.x) / l, a.y + 40 * (b.y - a.y) / l, 5).length };
  };
  // Near minimum deviation the colours leave 34 mrad apart.
  const refracted = read(30);
  assert.ok(refracted.spread > 0.03, `${refracted.spread} rad`);
  assert.equal(refracted.beams, 5);
  // Turned so that the light reflects inside, entry and exit undo each other.
  const reflected = read(0);
  assert.ok(reflected.spread < 1e-9, `${reflected.spread} rad`);
  assert.equal(reflected.beams, 1);
});

test('two pulses behind one piece of glass are two beams, however close their colours', () => {
  const near = beams([pulsed(), Object.assign(pulsed({ wavelength: 810 }), { y: 3 }), rod(50)]);
  assert.equal(near.length, 2);
  close(near[0].wl, 800, 1e-6); close(near[1].wl, 810, 1e-6);
});

test('two arms of one pulse, stretched by glass, are still told apart by their delay', () => {
  // A Mach–Zehnder behind glass: equal arms are one beam, 0.1 mm of extra
  // path (333.56 fs) makes two.
  const read = extra => beams([pulsed(), rod(-20), place('bs', 60, 0, {}, 90), place('mirror', 60, 60, { length: 20 }, -45), place('mirror', 160, 0, { length: 20 }, -45),
    place('delayline', 110, 0, { delayMm: extra }), place('bs', 160, 60, {}, 90)], 210, 60);
  assert.equal(read(0).length, 1);
  const two = read(0.1);
  assert.equal(two.length, 2);
  close(Math.abs(two[1].arrivalNs - two[0].arrivalNs) * 1e6, 333.56, 0.1, 'delay (fs)');
});

test('wavelengths a Faraday rotator turned differently read as one, partly polarized', () => {
  const det = place('detector', 300, 0, { aperture: 20 });
  const elements = [pulsed({ pol: 0 }), rod(20), place('faraday', 90, 0, { fieldT: 1, lengthMm: 60 })];
  traceScene([...elements, det]);
  const [beam, ...others] = probeBeamsAt(200, 0, 5), { normalizedStokes: s } = detectorReading(det.id);
  assert.equal(others.length, 0);
  for (const key of ['s1', 's2', 's3']) close(beam.stokes[key], s[key], 1e-9, key);
  assert.ok(Math.hypot(beam.stokes.s1, beam.stokes.s2) < 0.97);
});

// --- Andrea's cases on #346 --------------------------------------------------

test('a band-pass that cuts some samples and passes others whole leaves one beam', () => {
  const filter = x => place('filter', x, 0, { ftype: 'bandpass', center: 800, band: 40 });
  const behind = beams([pulsed(), rod(50), filter(120)]), before = beams([pulsed(), filter(0), rod(50)]);
  assert.equal(behind.length, 1);
  assert.equal(before.length, 1);
  close(behind[0].wl, before[0].wl, 0.05, 'centre'); close(behind[0].bw, before[0].bw, 0.2, 'width');
  close(behind[0].power, before[0].power, 1e-3, 'power');
});

test('an isolator reshapes every sample by itself, and the beam keeps its whole band', () => {
  const isolator = place('isolator', 120, 0, { isolatorModel: 'physical', designWl: 800, extinctionDb: 40 });
  const [behind, ...others] = beams([pulsed({ pol: 0 }), rod(50), isolator]), [free] = beams([pulsed({ pol: 0 }), isolator]);
  assert.equal(others.length, 0);
  close(behind.wl, free.wl, 0.1, 'centre'); close(behind.bw, free.bw, 0.5, 'width');
});

test('a grating separates the colours whatever stood before it', () => {
  // An AOM ends the path-phase model; the colours still leave the grating in
  // directions of their own.
  const grating = place('grating', 140, 0, { gmode: 'transmission', mode: 'transmission', lines: 600, order: 1 });
  const colours = extra => {
    const { paths } = traceScene([pulsed(), rod(30), ...extra, grating]);
    const out = paths.filter(p => Math.abs(p.pts[0].x - 140) < 1e-6 && Math.abs(p.pts[1].y) > 1 && p.wl > 799 && p.wl < 801)[0];
    if (!out) return null;
    const [a, b] = out.pts, l = Math.hypot(b.x - a.x, b.y - a.y);
    return probeBeamsAt(a.x + 40 * (b.x - a.x) / l, a.y + 40 * (b.y - a.y) / l, 5).length;
  };
  const plain = colours([]);
  assert.ok(plain >= 5, `${plain} colours`);
  assert.equal(colours([place('aom', 85, 0, { modulate: false, deflect: 0, eff: 1, zero: false })]), plain);
});

test('a continuum is timed at the middle of its band', () => {
  const sc = place('sclaser', -100, 0, { temporalMode: 'pulsed', beamMode: 'line', scMin: 500, scMax: 900, avgPowerW: 1 });
  const { paths } = traceScene([sc, rod(50)]);
  const centre = paths.filter(p => p.pathPhase).reduce((a, b) => (Math.abs(b.wl - 700) < Math.abs(a.wl - 700) ? b : a));
  const [beam] = probeBeamsAt(200, 0, 5);
  const a = centre.pts[1], b = centre.pts[2], along = (200 - a.x) / (b.x - a.x);
  close(beam.oplMm, centre.opls[1] + (centre.opls[2] - centre.opls[1]) * along, 1e-9, 'path of the 700 nm sample');
});

test('a pulse through a plate at 45° is still one beam', () => {
  const plate = place('glassrod', 50, 0, { rodlen: 20, dia: 60, material: 'nbk7' }, 45);
  const { paths } = traceScene([pulsed(), plate]);
  const y = paths.find(p => p.pathPhase && p.pts.length >= 3).pts[1].y;
  assert.equal(probeBeamsAt(200, y, 5).length, 1);
});

test('the probe times a beam behind glass as a detector there does, whatever stands on the way', () => {
  const filter = params => x => [place('filter', x, 0, params)];
  const optics = {
    nothing: () => [], bandpass: filter({ ftype: 'bandpass', center: 800, band: 40 }), 'narrow band-pass': filter({ ftype: 'bandpass', center: 815, band: 10 }),
    notch: filter({ ftype: 'notch', center: 800, band: 10 }), longpass: filter({ ftype: 'longpass', cutoff: 800 }), shortpass: filter({ ftype: 'shortpass', cutoff: 800 }),
    isolator: x => [place('isolator', x, 0, { isolatorModel: 'physical', designWl: 800, extinctionDb: 40 })], polarizer: x => [place('polarizer', x, 0, { angle: 30 })],
    compressor: x => [place('pulsecompressor', x, 0, { gddFs2: -500 })],
  };
  const sources = { Gaussian: { pol: 0 }, sech: { pol: 0, pulseShape: 'sech2' }, chirped: { pol: 0, transformLimited: false, bandwidth: 40, inputChirp: 'negative', chirpGddFs2: 800 } };
  let timed = 0, declined = 0;
  for (const [source, params] of Object.entries(sources)) for (const [name, of] of Object.entries(optics)) for (const [order, elements] of [
    ['behind the glass', [rod(20), ...of(80)]], ['before the glass', [...of(0), rod(60)]],
  ]) {
    const label = `${source}, ${name} ${order}`, det = place('detector', 179, 0, { aperture: 16 });
    const light = beams([pulsed(params), ...elements], 159, 0), near = probeAt(159, 0);
    assert.equal(light.length, 1, label);
    traceScene([pulsed(params), ...elements, det]);
    const expected = detectorReading(det.id).pulse.stretchedPulseWidthFs;
    for (const beam of [light[0], near]) {
      if (expected === null) { assert.equal(beam.pulse.durationFs, null, label); assert.ok(beam.pulse.durationIssue, label); }
      else close(beam.pulse.durationFs, expected, 1e-6 * expected, label);
    }
    expected === null ? declined++ : timed++;
  }
  assert.ok(timed > 10 && declined > 2, `${timed} timed, ${declined} declined`);
});

test('a colour a grating sent off is a line at its own wavelength, and has no duration of its own', () => {
  const grating = place('grating', 140, 0, { gmode: 'transmission', mode: 'transmission', lines: 600, order: 1 });
  const read = (source, extra, nm) => {
    const { paths } = traceScene([source, ...extra, grating]);
    const { pts: [a, b], wl } = paths.filter(p => Math.abs(p.pts[0].x - 140) < 1e-6 && Math.abs(p.pts[1].y) > 1).reduce((best, p) => (Math.abs(p.wl - nm) < Math.abs(best.wl - nm) ? p : best));
    const l = Math.hypot(b.x - a.x, b.y - a.y), x = a.x + 300 * (b.x - a.x) / l, y = a.y + 300 * (b.y - a.y) / l;
    return { wl, all: [probeAt(x, y), ...probeBeamsAt(x, y, 0.5)] };
  };
  const sc = place('sclaser', -100, 0, { temporalMode: 'pulsed', beamMode: 'line', scMin: 500, scMax: 900 });
  const edge = read(sc, [], 500);
  assert.equal(edge.all.length, 2);
  for (const beam of edge.all) { close(beam.wl, 500, 1e-6); assert.equal(beam.bw, 0); }
  // Behind glass, with and without an AOM (which ends the path-phase model).
  for (const extra of [[], [place('aom', 85, 0, { modulate: false, deflect: 0, eff: 1, zero: false })]]) {
    for (const beam of read(pulsed(), [rod(30), ...extra], 800).all) assert.equal(beam.pulse.durationFs, null);
  }
});

test('a narrow notch leaves its mark in the spectrum', () => {
  const sc = place('sclaser', -100, 0, { temporalMode: 'pulsed', beamMode: 'line', scMin: 500, scMax: 900 });
  for (const band of [1, 0.2]) {
    const [beam, ...others] = beams([sc, rod(50), place('filter', 120, 0, { ftype: 'notch', center: 710, band })]);
    assert.equal(others.length, 0);
    assert.equal(spectrumWeight(beam.spec, 710), 0, `${band} nm`);
    close(spectrumWeight(beam.spec, 710 + band), 1, 1e-6); close(spectrumWeight(beam.spec, 710 - band), 1, 1e-6);
  }
});

test('a modulated beam behind glass is one beam, and keeps its duration', () => {
  // Each wavelength meets the modulator at an optical path of its own.
  for (const [type, params] of [['chopper', { frequencyMHz: 0.001, duty: 0.5 }], ['aom', { deflect: 0, zero: false, eff: 1, modulate: true }], ['eom', { modulate: true, driveMode: 'switching' }]]) {
    const modulator = x => place(type, x, 0, params);
    const [free] = beams([pulsed(), modulator(0), rod(60)]), [behind, ...others] = beams([pulsed(), rod(20), modulator(100)]);
    assert.equal(others.length, 0, type);
    close(behind.pulse.durationFs, free.pulse.durationFs, 1e-6, `${type}: duration`);
    close(behind.power, free.power, 1e-9, `${type}: power`);
    assert.equal(behind.pulse.gates.length, free.pulse.gates.length);
  }
});

test('colours turned apart have no duration, whatever filter or modulator came before', () => {
  const filter = (band, x) => place('filter', x, 0, { ftype: 'bandpass', center: 800, band });
  const aom = place('aom', 60, 0, { modulate: false, deflect: 0, eff: 1, zero: false });
  const grating = place('grating', 140, 0, { gmode: 'transmission', mode: 'transmission', lines: 600, order: 1 });
  const colours = (elements, last) => {
    const { paths } = traceScene([pulsed(), rod(20), ...elements, last]);
    const out = paths.filter(p => p.pathPhase && Math.abs(p.pts.at(-1).y) > 5 && p.pts.length > 1).map(p => p.pts.slice(-2));
    return out.flatMap(([a, b]) => {
      const l = Math.hypot(b.x - a.x, b.y - a.y), x = a.x + 40 * (b.x - a.x) / l, y = a.y + 40 * (b.y - a.y) / l;
      return [probeAt(x, y), ...probeBeamsAt(x, y, 0.2)];
    });
  };
  // An acousto-optic deflector steers each wavelength by its own angle too.
  for (const last of [grating, place('aod', 140, 0, { zero: false })]) {
    for (const before of [[filter(30, 100)], [aom, filter(40, 100)], [aom]]) {
      const read = colours(before, last);
      assert.ok(read.length >= 6, `${last.type}: ${read.length} readings`);
      for (const beam of read) { assert.equal(beam.pulse.durationFs, null, last.type); assert.ok(beam.pulse.durationIssue); }
    }
  }
});

test('wavelengths modulated to different depths add up in time as on a detector', () => {
  // The Faraday rotator turns each wavelength differently, so a polarizer
  // behind it makes gates of different levels from one modulator.
  const optics = [pulsed(), rod(20), place('eom', 80, 0, { modulate: true, driveMode: 'switching', switchMode: 'flip', switchFreqMHz: 1, switchDuty: 0.5 }),
    place('faraday', 160, 0, { material: 'tgg', fieldT: 3, lengthMm: 100 }), place('polarizer', 260, 0, { pangle: 70 })];
  const depth = pulse => {
    const values = scopeTrace(pulse, { samples: 400 }).envelope.map(e => e.value);
    return Math.min(...values) / Math.max(...values);
  };
  const detector = place('detector', 400, 0, { aperture: 20 });
  traceScene([...optics, detector]);
  const seen = depth(detectorReading(detector.id).pulse);
  traceScene(optics);
  const [beam, ...others] = probeBeamsAt(300, 0, 0.3);
  assert.equal(others.length, 0);
  close(seen, 0.695, 0.001, 'detector');
  close(depth(beam.pulse), seen, 1e-6, 'beam');
  close(depth(probeAt(300, 0).pulse), seen, 1e-6, 'nearest light');
});

test('a harmonic made behind glass is a beam of its own beside its pump', () => {
  const doubler = place('crystal', 120, 0, { convert: 'shg', efficiency: 0.3 });
  const infrared = extra => pulsed({ wavelength: 1064, ...extra });
  for (const after of [[], [rod(160)]]) {
    const plain = beams([infrared(), doubler]), glass = beams([infrared(), rod(50), doubler, ...after]);
    assert.equal(glass.length, 2);
    glass.forEach((beam, i) => {
      close(beam.wl, plain[i].wl, 0.06, 'wavelength');
      close(beam.bw, plain[i].bw, 0.01, 'bandwidth');
      close(beam.power / (glass[0].power + glass[1].power), plain[i].power, 1e-9, 'share of the power');
      assert.ok(beam.pulse.durationFs > plain[i].pulse.durationFs && !beam.pulse.durationIssue);
    });
  }
});

test('each beam behind a beam displacer is one beam, with the pulse the detector reads', () => {
  const displacer = place('beamdisplacer', 60, 0, { lengthMm: 10, aperture: 40, axisDeg: 45 });
  for (const glass of [[], [rod(20)]]) {
    const det = place('detector', 300, 0, { aperture: 60 });
    const source = pulsed({ pol: 45, wavelength: 1064 });
    const both = beams([source, ...glass, displacer, det]);
    assert.equal(both.length, 2, 'the ordinary and the extraordinary');
    const [before] = beams([source]);
    for (const beam of both) {
      close(beam.wl, before.wl, 1e-9, 'wavelength');
      close(beam.bw, before.bw, 1e-9, 'bandwidth');
      assert.ok(beam.pulse.durationFs > 30 && !beam.pulse.durationIssue);
    }
    close(both[0].power, both[1].power, 1e-12, 'half the light each');
    // One at a time on a detector: the same pulse and power.
    for (const [pol, stokes] of [[0, 1], [90, -1]]) {
      const alone = place('detector', 300, 0, { aperture: 60 });
      const [beam] = beams([pulsed({ pol, wavelength: 1064 }), ...glass, displacer, alone]);
      const reading = detectorReading(alone.id);
      close(beam.power, reading.signal, 1e-9, 'power');
      close(beam.pulse.durationFs, reading.pulse.stretchedPulseWidthFs, 1e-6, 'duration');
      const split = both.find(b => Math.abs(b.stokes.s1 - stokes) < 1e-9);
      close(split.pulse.durationFs, beam.pulse.durationFs, 1e-6, 'the same in the split pair');
    }
  }
});

test('the optical path of a beam in samples is the beam\'s, with nothing said of spread colours', () => {
  const steady = place('cwlaser', -100, 0, { beamMode: 'line', wavelength: 800 });
  for (const optic of [rod(50), place('beamdisplacer', 60, 0, { lengthMm: 10, aperture: 40, axisDeg: 45 })]) {
    traceScene([steady, optic]);
    const reference = probeAt(200, 0).path;
    traceScene([pulsed(), optic]);
    const { path } = probeAt(200, 0);
    close(path.phaseMm, reference.phaseMm, 1e-4, 'optical path');
    close(path.groupDelayPs, reference.groupDelayPs, 1e-3, 'group delay');
    assert.deepEqual(path.notes, reference.notes);
  }
});

test('a filter behind a displacer leaves the probe and the detector on one duration', () => {
  // The band passes the pulse's middle sample whole and cuts the ones beside
  // it: all three are the pulse.
  const displacer = lengthMm => place('beamdisplacer', 40, 0, { lengthMm, aperture: 40, axisDeg: 45 });
  for (const width of [12, 30, 50]) {
    const det = place('detector', 300, 0, { aperture: 60 });
    traceScene([pulsed({ wavelength: 1064, pulseWidthFs: 60, pol: 90 }), displacer(30), place('filter', 120, 0, { ftype: 'bandpass', center: 1064, band: width, length: 60 }), det]);
    const expected = detectorReading(det.id).pulse.stretchedPulseWidthFs;
    assert.ok(expected > 0);
    const [beam, ...rest] = probeBeamsAt(200, 0, 5);
    assert.equal(rest.length, 0);
    close(beam.pulse.durationFs, expected, 1e-6, `${width} nm`);
    close(probeAt(200, 0).pulse.durationFs, expected, 1e-6, `${width} nm, nearest`);
  }
});

test('behind a displacer too, colours turned apart have no duration', () => {
  const displacer = place('beamdisplacer', 30, 0, { lengthMm: 30, aperture: 60, axisDeg: 45 });
  const filter = place('filter', 100, 0, { ftype: 'bandpass', center: 1064, band: 30, length: 60 });
  const source = pulsed({ wavelength: 1064, pulseWidthFs: 60, pol: 90 });
  for (const last of [place('grating', 160, 0, { transmissive: true, lines: 600, orders: '1', length: 100 }), place('aod', 160, 0, { aperture: 60, zero: false })]) {
    for (const before of [[displacer, filter], [displacer], ...(last.type === 'aod' ? [[]] : [])]) {
      const { paths } = traceScene([source, ...before, last]);
      const out = paths.filter(p => p.pts.length > 1 && p.pts.at(-1).x > 200).map(p => p.pts.slice(-2));
      assert.ok(out.length >= 3, `${last.type}: ${out.length} colours`);
      for (const [a, b] of out) {
        const x = 200, y = a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
        for (const beam of [probeAt(x, y), ...probeBeamsAt(x, y, 0.2)]) {
          assert.equal(beam.pulse.durationFs, null, last.type);
          assert.ok(beam.pulse.durationIssue);
        }
      }
      assert.ok(probeAt(130, 0).pulse.durationFs > 59.9, 'before it the pulse has one');
    }
  }
});

test('a pulse the displacer spreads sideways is timed whole, behind glass and a lens too', () => {
  const displacer = place('beamdisplacer', 80, 0, { lengthMm: 100, aperture: 60, axisDeg: 45 });
  const lens = place('lens', 180, 0, { f: 80, length: 40 });
  for (const elements of [[displacer], [rod(0), displacer], [rod(0), displacer, lens]]) {
    const det = place('detector', 300, 0, { aperture: 100 });
    const { paths } = traceScene([pulsed({ wavelength: 1064, pulseWidthFs: 8, pol: 0 }), ...elements, det]);
    const expected = detectorReading(det.id).pulse.stretchedPulseWidthFs;
    assert.ok(expected > 1000);
    const out = paths.filter(p => p.crystalBranches?.length && p.pts.at(-1).x > 240).map(p => p.pts.slice(-2));
    assert.ok(out.length >= 5);
    for (const [a, b] of out) {
      const y = a.y + (b.y - a.y) * (230 - a.x) / (b.x - a.x);
      close(probeAt(230, y).pulse.durationFs, expected, 1e-3, `${elements.length} elements, y = ${y}`);
    }
  }
});

test('one colour a filter leaves of a deflected pulse has no duration', () => {
  traceScene([pulsed({ wavelength: 1064, pulseWidthFs: 40 }), place('aod', 20, 0, { aperture: 60, zero: false }), place('filter', 80, 0, { ftype: 'bandpass', center: 1066, band: 20, length: 60 })]);
  const [beam, ...rest] = probeBeamsAt(160, 0, 60);
  assert.equal(rest.length, 0);
  assert.equal(beam.pulse.durationFs, null);
});

test('a probe reads many rays behind displacers without comparing them all again', () => {
  const D = x => place('beamdisplacer', x, 0, { lengthMm: 20, aperture: 40, axisDeg: 45 });
  traceScene([pulsed({ beamMode: 'beam', beamWidth: 3, wavelength: 1064, pulseWidthFs: 10, pol: 30 }), D(0), place('crystal', 50, 0, { convert: 'shg', efficiency: 0.3, aperture: 40 }), D(100)]);
  const start = performance.now();
  assert.ok(probeBeamsAt(200, 0, 5).length);
  // 28 s before each element's meeting was kept; some 60 ms now.
  assert.ok(performance.now() - start < 5000);
});

test('light one crystal makes from different photons is different beams', () => {
  const crystals = [-50, 0, 50].map(x => place('crystal', x + 100, 0, { convert: 'shg', efficiency: 0.3, aperture: 40 }));
  const read = before => {
    traceScene([pulsed({ wavelength: 1064, pulseWidthFs: 60, avgPowerW: 1 }), ...before, ...crystals]);
    return probeBeamsAt(260, 0, 20);
  };
  // 152 nm: the third crystal sums the 266 and 354.67 nm light of the second.
  const lines = [133, 152, 177.33, 212.8, 266, 354.67, 532, 1064];
  const orderOf = nm => lines.reduce((best, line) => (Math.abs(line - nm) < Math.abs(best - nm) ? line : best));
  const totals = beams => {
    const sum = new Map(lines.map(line => [line, 0]));
    for (const beam of beams) sum.set(orderOf(beam.wl), sum.get(orderOf(beam.wl)) + beam.power);
    return sum;
  };
  // Glass or a displacer cuts the band; the harmonics it makes stay apart.
  for (const before of [[rod(0)], [place('beamdisplacer', 0, 0, { lengthMm: 20, aperture: 40, axisDeg: 45 })]]) {
    const beams = read(before), sums = totals(beams);
    for (const beam of beams) {
      assert.ok(Math.abs(beam.wl / orderOf(beam.wl) - 1) < 0.02, `${beam.wl} nm is a harmonic`);
      assert.ok(beam.bw < 0.12 * beam.wl, `${beam.wl} nm: ${beam.bw} nm wide`);
    }
    // (The later crystals can use up the 532 and 1064 nm light.)
    for (const line of lines.slice(0, 6)) assert.ok(sums.get(line) > 0, `${line} nm is there`);
  }
});

test('sums and differences with two steady lasers are two beams each behind glass', () => {
  const steady = (wavelength, degrees) => {
    const a = degrees * Math.PI / 180;
    const el = place('cwlaser', 200 - 150 * Math.cos(a), -150 * Math.sin(a), { beamMode: 'line', wavelength, powerW: 1 });
    el.rot = degrees;
    return el;
  };
  const broad = place('sclaser', -100, 0, { beamMode: 'line', temporalMode: 'cw', scMin: 700, scMax: 760 });
  const made = (source, mixDfg, glass) => {
    traceScene([source, ...(glass ? [rod(0)] : []), steady(1064, 20), steady(1550, -20),
      place('crystal', 200, 0, { convert: 'shg', efficiency: 0.3, aperture: 60, mixDfg })]);
    return probeBeamsAt(360, 0, 1).map(beam => beam.wl).sort((a, b) => a - b);
  };
  for (const source of [pulsed({ wavelength: 800, pulseWidthFs: 60 }), broad]) {
    for (const mixDfg of source === broad ? [false] : [false, true]) {
      const open = made(source, mixDfg, false), behind = made(source, mixDfg, true);
      assert.equal(open.length, mixDfg ? 6 : 4);
      // (Behind glass the colours of the steady band mix with each other too,
      // beside its harmonic and until little of it is left.)
      const near = (list, wl) => list.some(other => Math.abs(wl / other - 1) < 0.02);
      if (source !== broad) assert.equal(behind.length, open.length, `${behind.map(wl => wl.toFixed(0))}`);
      for (const wl of behind) assert.ok(near(open, wl), `${wl} nm is one of ${open.map(x => x.toFixed(0))}`);
      for (const wl of open.filter(x => source !== broad || Math.abs(x - 730) > 1)) assert.ok(near(behind, wl), `${wl} nm is read behind glass`);
    }
  }
});

test("a specimen's harmonics are a beam each behind glass or a displacer, for steady light too", () => {
  const led = place('ledsource', -100, 0, { beamMode: 'line', ledPreset: 'custom', wavelength: 900, bandwidth: 10, bw: 10 });
  const cut = place('filter', 70, 0, { ftype: 'bandpass', center: 900, band: 4, length: 60 });
  const channel = kind => ({ kind, eff: 0.3, autoWl: true, autoColor: true });
  const both = place('sample', 150, 0, { aperture: 60, specimenType: 'nonlinear', transmitExc: false, channels: [channel('shg'), channel('thg')] });
  for (const before of [rod(0), place('beamdisplacer', 0, 0, { lengthMm: 20, aperture: 40, axisDeg: 0 })]) {
    traceScene([led, before, cut, both]);
    const beams = probeBeamsAt(260, 0, 20), found = [...new Set(beams.map(beam => Math.round(beam.wl)))].sort((a, b) => a - b);
    assert.deepEqual(found, [300, 450], before.type);
    assert.ok([300, 450].includes(Math.round(probeAt(260, 0).wl)), `${probeAt(260, 0).wl}`);
  }
});

test('one channel driven by two colours makes two beams behind a displacer', () => {
  const stokes = place('cwlaser', 60, -100, { beamMode: 'line', wavelength: 1300, powerW: 1 });
  stokes.rot = 45;
  // The 800 nm light and its third harmonic both drive CARS with the 1300 nm
  // beam: 578 and 149 nm, which read as one beam at 449 nm.
  traceScene([place('ledsource', -100, 0, { beamMode: 'line', ledPreset: 'custom', wavelength: 800, bandwidth: 10, bw: 10 }),
    place('beamdisplacer', 0, 0, { lengthMm: 20, aperture: 40, axisDeg: 0 }),
    place('crystal', 80, 0, { convert: 'thg', efficiency: 0.3, aperture: 60 }), stokes,
    place('sample', 160, 0, { aperture: 60, specimenType: 'nonlinear', transmitExc: true, transmission: 0.8,
      channels: [{ kind: 'cars', eff: 0.3, autoWl: true, autoColor: true }] })]);
  const beams = probeBeamsAt(260, 0, 1).map(beam => beam.wl);
  for (const wl of [1 / (2 / 800 - 1 / 1300), 1 / (6 / 800 - 1 / 1300)]) {
    assert.ok(beams.some(found => Math.abs(found / wl - 1) < 0.01), `${wl.toFixed(1)} nm among ${beams.map(x => x.toFixed(1))}`);
  }
});

test('a crystal does not change what a probe reads ahead of it, whatever line it makes', () => {
  for (const before of [rod(0), place('beamdisplacer', 0, 0, { lengthMm: 20, aperture: 40, axisDeg: 0 })]) {
    const read = outWl => {
      traceScene([pulsed({ wavelength: 800, pulseWidthFs: 60, avgPowerW: 1 }), before,
        ...(outWl ? [place('crystal', 150, 0, { convert: 'custom', outWl, efficiency: 0.3, transmitPump: false, aperture: 60 })] : [])]);
      const at = x => probeBeamsAt(x, 0, 1).map(beam => ({ wl: beam.wl, bw: beam.bw, power: beam.power, fs: beam.pulse?.durationFs ?? null }));
      return { ahead: at(100), behind: at(200), lines: probeBeamsAt(200, 0, 1).map(beam => beam.spec?.lines?.length ?? 1) };
    };
    const alone = read(null).ahead;
    assert.ok(alone.length >= 1 && alone.every(beam => beam.fs > 60));
    for (const outWl of [550, 799, 800]) {
      const { ahead, behind, lines } = read(outWl);
      assert.deepEqual(ahead, alone, `${before.type}, ${outWl} nm`);
      // Every sample of the pump makes the same line: one, with all the power.
      assert.ok(behind.every(beam => beam.wl === outWl && beam.bw === 0), `${outWl} nm behind`);
      assert.ok(lines.every(count => count === 1));
      const sum = beams => beams.reduce((total, beam) => total + beam.power, 0);
      close(sum(behind), 0.3 * sum(alone), 1e-9, `${outWl} nm power`);
    }
  }
});

test('a line many samples make is timed as a detector times it', () => {
  const crystal = (outWl, transmitPump) => place('crystal', 150, 0, { convert: 'custom', outWl, efficiency: 0.3, transmitPump, aperture: 60 });
  const cut = place('filter', 60, 0, { ftype: 'bandpass', center: 800, band: 15, length: 60 });
  const times = (width, before, outWl) => {
    const det = place('detector', 260, 0, { aperture: 40 });
    traceScene([pulsed({ wavelength: 800, pulseWidthFs: width, avgPowerW: 1 }), ...before, crystal(outWl, false), det]);
    const [beam, ...rest] = probeBeamsAt(220, 0, 1), read = detectorReading(det.id).pulse;
    assert.equal(rest.length, 0);
    assert.equal(probeAt(220, 0).pulse.durationFs, beam.pulse.durationFs);
    return [beam.pulse.durationFs, read.dispersionAvailable === false ? null : read.stretchedPulseWidthFs];
  };
  for (const outWl of [550, 800]) {
    // The samples crossed the glass with different dispersion, 60 and 10 fs.
    for (const width of [60, 10]) assert.deepEqual(times(width, [rod(0)], outWl), [null, null], `${width} fs, ${outWl} nm`);
    assert.deepEqual(times(60, [cut], outWl), [null, null], `filtered, ${outWl} nm`);
    // A band narrow enough for one dispersion keeps its duration.
    const [probe, read] = times(1000, [rod(0)], outWl);
    assert.ok(read > 0);
    close(probe, read, 1e-3, `${outWl} nm`);
  }
  // One line, whether or not the pump passes beside it.
  for (const outWl of [550, 799, 800]) {
    for (const transmitPump of [false, true]) {
      traceScene([pulsed({ wavelength: 800, pulseWidthFs: 60, avgPowerW: 1 }), rod(0), crystal(outWl, transmitPump)]);
      const lines = probeBeamsAt(220, 0, 1).filter(beam => beam.wl === outWl && beam.bw === 0);
      assert.equal(lines.length, 1, `${outWl} nm, pump ${transmitPump}`);
      close(lines[0].power, 0.27648, 1e-3);
    }
  }
});

test("a detector reads a fixed line on the pump's own wavelength as it does beside it", () => {
  const read = outWl => {
    const det = place('detector', 260, 0, { aperture: 40 });
    traceScene([pulsed({ wavelength: 800, pulseWidthFs: 200, avgPowerW: 1 }), rod(0),
      place('crystal', 150, 0, { convert: 'custom', outWl, efficiency: 0.3, transmitPump: false, aperture: 60 }), det]);
    const { pulse, spectrum } = detectorReading(det.id);
    return { fs: pulse.stretchedPulseWidthFs, lines: spectrum.length, power: spectrum.reduce((sum, line) => sum + line.power, 0) };
  };
  const beside = read(799), on = read(800);
  assert.ok(beside.fs > 200);
  assert.equal(on.lines, 1);
  close(on.fs, beside.fs, 1e-6);
  close(on.power, beside.power, 1e-9);
});
