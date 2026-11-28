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

test('through a fiber the group delay runs on and the optical path is declined', () => {
  const source = laser();
  const fiber = {
    id: 'fiber-t2', kind: 'fiber', pts: [{ x: 100, y: 0 }, { x: 200, y: 0 }],
    width: 20, propagate: true, inputNA: 0.22, groupIndex: 1.5, lossDbPerM: 0, lengthMm: 1000,
    out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 },
  };
  traceScene([source], [fiber]);
  const before = pathAt(80), after = pathAt(260);
  assert.ok(before && after);
  assert.equal(after.phaseMm, null);
  assert.ok(after.notes.includes(PATH_NOTES.fiber));
  assert.ok(Number.isFinite(after.groupDelayPs) && after.groupDelayPs > before.groupDelayPs);
  assert.equal(probePathDifference(after, before).phaseMm, null);
  assert.ok(Number.isFinite(probePathDifference(after, before).groupDelayPs));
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
