// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Dispersive glass carries a broadband beam on as wavelength samples. Until
// something turns them apart they are one beam, and the probe reads one.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createElement, registry } from '../sketch/js/elements.js';
import { traceScene, detectorReading, probeAt, probeBeamsAt } from '../sketch/js/raytrace.js';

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
  const [through] = lines([lamp, oap, window]), [free] = lines([lamp, oap]);
  assert.equal(free.length, 7);
  assert.deepEqual(through, free, 'its lines together, with and without the window');
});

test('colours a prism has turned apart stay separate beams', () => {
  const laser = pulsed({ pulseWidthFs: 10 });
  const prism = place('prism', 60, 5, { material: 'nsf11', psize: 40 });
  const { paths } = traceScene([laser, prism]);
  const fan = paths.filter(p => p.pathPhase?.fanned);
  assert.ok(fan.length >= 5, 'the prism fans the pulse');
  const middle = fan[Math.floor(fan.length / 2)], a = middle.pts.at(-2), b = middle.pts.at(-1), l = Math.hypot(b.x - a.x, b.y - a.y);
  const near = probeBeamsAt(a.x + 30 * (b.x - a.x) / l, a.y + 30 * (b.y - a.y) / l, 5);
  assert.ok(near.length >= 5, `${near.length} colours`);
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
