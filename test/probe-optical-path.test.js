// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';

import { createElement, registry } from '../sketch/js/elements.js';
import { probeAt, traceScene, PATH_NOTES } from '../sketch/js/raytrace.js';
import { glassGroupIndex, glassIndexUnbucketed } from '../sketch/js/glass.js';
import { C_MM_PER_NS } from '../sketch/js/pulses.js';
import { formatDelayPs, formatPathMm, probePathDifference, upstreamProbePath } from '../sketch/js/probe.js';

// Step T2 (issue #313): the beam probe reports the optical path Σ n·L and the
// group delay Σ n_g·L / c since the source, and for two probes on one beam
// their difference.

const near = (actual, expected, tolerance, what = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what} ${actual} is not within ${tolerance} of ${expected}`);
const pathAt = (x, y = 0) => probeAt(x, y)?.path;

function laser(type = 'cwlaser', params = {}) {
  const el = createElement(type, 0, 0);
  Object.assign(el.params, { wavelength: 800, beamMode: 'line', avgPowerW: 1, ...params });
  return el;
}
function rod(x, params = {}) {
  const el = createElement('glassrod', x, 0);
  Object.assign(el.params, { rodlen: 100, dia: 20, material: 'nbk7', ...params });
  return el;
}
function probe(x, y = 0) {
  const el = createElement('probe', x, y);
  el.params.prop = 'path';
  return el;
}

// Done when: for a glass rod of known length between two probes, the
// difference matches n(λ)·L and n_g(λ)·L / c from the glass catalogue.
for (const [material, wavelength, type] of [['nbk7', 800, 'cwlaser'], ['silica', 1030, 'pulsedlaser'], ['nsf11', 532, 'cwlaser'], ['caf2', 1550, 'pulsedlaser']]) {
  test(`a ${material} rod between two probes adds n·L and n_g·L / c at ${wavelength} nm (${type})`, () => {
    traceScene([laser(type, { wavelength, pulseWidthFs: 200 }), rod(200, { material })]);
    const before = pathAt(100), after = pathAt(320);
    assert.equal(before.wavelengthNm, wavelength);
    assert.equal(after.wavelengthNm, wavelength);
    const n = glassIndexUnbucketed(material, wavelength), ng = glassGroupIndex(material, wavelength);
    // 120 mm of air (taken as vacuum) and the 100 mm rod lie between them.
    const d = probePathDifference(after, before);
    near(d.phaseMm, 120 + 100 * n, 1e-9, 'optical path');
    near(d.groupDelayPs, (120 + 100 * ng) / C_MM_PER_NS * 1000, 1e-9, 'group delay');
    assert.ok(d.groupDelayPs > d.phaseMm / C_MM_PER_NS * 1000, 'normal dispersion: the group delay exceeds the phase delay');
    assert.deepEqual(after.notes, []);
    assert.equal(upstreamProbePath(after, [before]), before);
  });
}

test('half way through the rod the probe reads half the glass', () => {
  traceScene([laser(), rod(200)]);
  const inside = pathAt(200), before = pathAt(100);
  near(inside.phaseMm - before.phaseMm, 50 + 50 * glassIndexUnbucketed('nbk7', 800), 1e-9);
});

test('a rod with a set index is taken as non-dispersive, and says so', () => {
  traceScene([laser(), rod(200, { material: 'constant', ior: 1.6 })]);
  const before = pathAt(100), after = pathAt(320);
  const d = probePathDifference(after, before);
  near(d.phaseMm, 120 + 160, 1e-9);
  near(d.groupDelayPs, (120 + 160) / C_MM_PER_NS * 1000, 1e-9);
  assert.ok(after.notes.includes(PATH_NOTES.constantIndex));
  assert.deepEqual(before.notes, [], 'no note before the light reaches the glass');
});

test('the readings start at the source and count a delay line in both', () => {
  const source = laser('pulsedlaser');
  traceScene([source]);
  const a = pathAt(100), b = pathAt(300);
  assert.equal(a.from, source.id);
  near(b.phaseMm - a.phaseMm, 200, 1e-9);
  near(b.groupMm - a.groupMm, 200, 1e-9);
  const delay = createElement('delayline', 200, 0);
  delay.params.delayMm = 75;
  traceScene([source, delay]);
  const d = probePathDifference(pathAt(300), pathAt(100));
  near(d.phaseMm, 275, 1e-9);
  near(d.groupDelayPs, 275 / C_MM_PER_NS * 1000, 1e-9);
});

// New ray state: what a child inherits at a split, a recombination and a
// wavelength conversion.
test('both arms of a beamsplitter start from the path at the split', () => {
  const split = createElement('bs', 150, 0);
  traceScene([laser(), split]);
  const at = pathAt(149.9), through = pathAt(250, 0), reflected = pathAt(150, -100);
  assert.ok(through && reflected, 'both arms are read');
  near(through.phaseMm - at.phaseMm, 100.1, 1e-6);
  near(reflected.phaseMm - at.phaseMm, 100.1, 1e-6);
  assert.notEqual(through.branch, reflected.branch);
  // Each arm's upstream probe is the one before the split, never the other
  // arm's.
  assert.equal(upstreamProbePath(through, [at, reflected]), at);
  assert.equal(upstreamProbePath(reflected, [at, through]), at);
});

test('after a recombination each arm keeps its own path, and only its own upstream probe counts', () => {
  // A Mach-Zehnder with two 300 mm arms.
  const bs1 = createElement('bs', 100, 0);
  const m1 = createElement('mirror', 100, -150); m1.rot = 45;
  const m2 = createElement('mirror', 250, 0); m2.rot = 45;
  const bs2 = createElement('bs', 250, -150);
  traceScene([laser(), bs1, m1, m2, bs2]);
  const start = pathAt(90);
  const armA = pathAt(100, -75), armB = pathAt(175, 0);
  assert.ok(start && armA && armB);
  for (const reading of [armA, armB]) assert.equal(upstreamProbePath(reading, [start]), start);
  assert.equal(upstreamProbePath(armA, [armB]), null, 'the other arm is not upstream');
  assert.equal(upstreamProbePath(armB, [armA]), null, 'nor the reverse');
  // Past the second beamsplitter the arms overlap: the probe reads one of
  // them, 300 mm of arm plus 100 mm on from the start probe at x = 90.
  const out = pathAt(350, -150);
  assert.ok(out, 'light leaves the interferometer');
  near(out.phaseMm - start.phaseMm, 10 + 300 + 100, 1e-6);
  assert.ok([armA, armB].includes(upstreamProbePath(out, [start, armA, armB])), 'the probe on its own arm is the nearer one upstream');
});

test('light a crystal converts keeps the path so far and goes on at its own wavelength', () => {
  const xtal = createElement('crystal', 150, 0);
  Object.assign(xtal.params, { convert: 'shg', efficiency: 0.5, transmitPump: false });
  traceScene([laser('pulsedlaser', { wavelength: 1064 }), xtal]);
  const before = pathAt(100), after = pathAt(300);
  assert.equal(before.wavelengthNm, 1064);
  assert.equal(after.wavelengthNm, 532);
  assert.ok(after.notes.includes(PATH_NOTES.converted));
  assert.equal(after.from, before.from, 'still measured from the laser');
  assert.ok(after.phaseMm > before.phaseMm + 150, 'the path continues through the conversion');
  assert.equal(upstreamProbePath(after, [before]), null, 'a probe at another wavelength is not compared');
});

const fiberPath = (id, from, to) => ({
  id, kind: 'fiber', pts: [from, to],
  width: 20, propagate: true, inputNA: 0.22, groupIndex: 1.5, lossDbPerM: 0, lengthM: 1,
  out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 },
});
const cardText = (el, elements) => registry.probe.svg(el, elements).replace(/<[^>]+>/g, '');

test('through a fiber the group delay runs on, the optical path is declined, and the probe before it stays upstream', () => {
  const source = laser(), first = probe(80), second = probe(260);
  const elements = [source, first, second];
  traceScene(elements, [fiberPath('fiber-t2', { x: 100, y: 0 }, { x: 200, y: 0 })]);
  const before = pathAt(80), after = pathAt(260);
  assert.ok(before && after);
  assert.equal(after.phaseMm, null);
  assert.ok(after.notes.includes(PATH_NOTES.fiber));
  // 20 mm of air to the tip, 1 m at n_g = 1.5, 0.1 mm to the relaunch point
  // and 59.9 mm of air: 1580 mm of group path.
  assert.equal(upstreamProbePath(after, [before]), before, 'the probe before the fiber is upstream');
  near(probePathDifference(after, before).groupDelayPs, 1580 / C_MM_PER_NS * 1000, 1e-6, 'Δ group delay');
  const card = registry.probe.svg(second, elements);
  assert.match(card, /data-probe-path="difference"/);
  assert.match(cardText(second, elements), /Δ group delay = \+5\.270313 ns/);
  assert.match(cardText(second, elements), /Δ optical path = —/);
});

test('two fibers in two arms are two routes: neither output compares with the other arm', () => {
  const source = laser(), split = createElement('bs', 60, 0);
  const pA = probe(40), outT = probe(260), outR = probe(60, -260);
  const elements = [source, split, pA, outT, outR];
  traceScene(elements, [
    fiberPath('fiber-T', { x: 100, y: 0 }, { x: 200, y: 0 }),
    fiberPath('fiber-R', { x: 60, y: -40 }, { x: 60, y: -140 }),
  ]);
  const t = pathAt(260), r = probeAt(60, -260)?.path;
  assert.ok(t && r, 'both arms reach their probes');
  assert.equal(upstreamProbePath(t, [r]), null);
  assert.equal(upstreamProbePath(r, [t]), null);
  assert.deepEqual(upstreamProbePath(t, [r, pathAt(40)]), pathAt(40), 'the probe before the split is upstream of both');
});

test('a fiber merging two arms keeps the group delay only where both arrive with the same one', () => {
  // A balanced Mach–Zehnder recombined into one fiber; then 0.3 mm more in
  // one arm (within the fiber's merging tolerance of half a millimetre).
  const read = extra => {
    const mk = (type, x, y, params = {}, rot = 0) => Object.assign(createElement(type, x, y), { rot, params: { ...createElement(type, x, y).params, ...params } });
    traceScene([laser(), mk('bs', 60, 0, {}, 90), mk('mirror', 110 + extra, 0, { length: 10 }, -45),
      mk('mirror', 60, 50, { length: 10 }, -45), mk('bs', 110, 50, {}, 90)],
    [fiberPath('fiber-mz', { x: 150, y: 50 }, { x: 250, y: 50 })]);
    return probeAt(320, 50)?.path;
  };
  const balanced = read(0);
  assert.ok(balanced.routeAmbiguous && balanced.notes.includes(PATH_NOTES.ambiguous));
  assert.ok(Number.isFinite(balanced.groupDelayPs), 'equal group paths: the delay stands');
  assert.ok(!balanced.notes.includes(PATH_NOTES.mergedDelay));
  const unequal = read(0.15);
  assert.equal(unequal.groupDelayPs, null, 'different group paths: no single delay');
  assert.ok(unequal.notes.includes(PATH_NOTES.mergedDelay));
});

test('a wavelength outside the glass fit gives no path past the glass, and says why', () => {
  traceScene([laser('cwlaser', { wavelength: 250 }), rod(200)]);
  const before = pathAt(100), after = pathAt(300);
  assert.ok(Number.isFinite(before.groupDelayPs));
  assert.equal(after.phaseMm, null);
  assert.equal(after.groupDelayPs, null);
  assert.ok(after.notes.some(note => /dispersion fit covers .* not 250 nm/.test(note)));
  // Inside the fit the same rod is computed.
  traceScene([laser('cwlaser', { wavelength: 400 }), rod(200)]);
  assert.ok(Number.isFinite(pathAt(300).groupDelayPs));
});

test('a filter selecting part of a band is not a conversion', () => {
  const sc = createElement('sclaser', 0, 0);
  Object.assign(sc.params, { beamMode: 'line', avgPowerW: 1 });
  const filter = createElement('filter', 150, 0);
  Object.assign(filter.params, { ftype: 'bandpass', center: 600, band: 20 });
  traceScene([sc, filter]);
  const after = pathAt(300);
  assert.ok(after, 'light passes the filter');
  assert.ok(!after.notes.includes(PATH_NOTES.converted));
  assert.ok(after.notes.includes(PATH_NOTES.selected));
});

test('the card shows the readings and the difference from the probe upstream', () => {
  const source = laser(), glass = rod(200), first = probe(100), second = probe(320);
  const elements = [source, glass, first, second];
  traceScene(elements);
  const text = svg => svg.replace(/<[^>]+>/g, '');
  const card = registry.probe.svg(second, elements);
  assert.match(card, /data-probe-path="difference"/);
  assert.match(text(card), /Optical path Σ n·L = 319\.078 mm/);
  assert.match(text(card), /Δ optical path = \+271\.078 mm/);
  assert.match(text(card), /Δ group delay = \+909\.512 ps/);
  const firstCard = registry.probe.svg(first, elements);
  assert.match(firstCard, /data-probe-path="absolute"/);
  // A probe showing another view is not compared: with the second probe on
  // the spectrum, a third one past it measures from the first.
  second.params.prop = 'spectrum';
  const third = probe(400);
  assert.match(text(registry.probe.svg(third, elements.concat(third))), /Δ optical path = \+351\.078 mm/);
  const lone = probe(400);
  assert.match(registry.probe.svg(lone, [source, glass, lone]), /data-probe-path="absolute"/);
  // Away from any beam.
  const nowhere = probe(100, 300);
  assert.match(text(registry.probe.svg(nowhere, elements)), /no beam/);
});

test('formatting keeps the micrometre and the femtosecond', () => {
  assert.equal(formatPathMm(271.0776), '271.078 mm');
  assert.equal(formatPathMm(-0.5, { signed: true }), '−0.500 mm');
  assert.equal(formatPathMm(12345.6789), '12.345679 m');
  assert.equal(formatDelayPs(909.5124), '909.512 ps');
  assert.equal(formatDelayPs(1069.6232), '1.069623 ns');
  assert.equal(formatDelayPs(12, { signed: true }), '+12.000 ps');
  assert.equal(formatPathMm(null), '—');
});
