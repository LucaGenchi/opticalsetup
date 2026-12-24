// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from '../sketch/js/elements.js';
import '../sketch/js/detector-instruments.js';
import { traceScene, detectorReading, weakLightShortfallFromLastTrace, WEAK_LIGHT_NOTE } from '../sketch/js/raytrace.js';

function chain(count) {
  const source = createElement('cwlaser', 0, 0);
  Object.assign(source.params, { beamMode: 'line', avgPowerW: 1 });
  const meter = createElement('powermeter', 150 + count * 130, 0);
  meter.params.aperture = 200;
  const fibers = Array.from({ length: count }, (_, i) => ({
    id: `fiber-${i}`, kind: 'fiber', pts: [{ x: 100 + i * 130, y: 0 }, { x: 200 + i * 130, y: 0 }],
    width: 20, propagate: true, inputNA: 0.22, groupIndex: 1, lossDbPerM: 0,
    out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 },
  }));
  return { source, meter, fibers, elements: [source, meter] };
}

test('lossless fiber chains continue beyond the old three-hop cutoff', () => {
  for (const count of [1, 3, 4, 6]) {
    const { elements, meter, fibers } = chain(count);
    traceScene(elements, fibers);
    assert.ok(Math.abs(detectorReading(meter.id)?.signal - 1) < 1e-8, `${count} fibers deliver the incident power`);
    assert.deepEqual(weakLightShortfallFromLastTrace(), []);
  }
});

test('an exhausted fiber budget flags pending light and downstream readings', () => {
  const { source, meter, fibers, elements } = chain(4);
  // An independent beam reaches the meter, so its partial reading must carry
  // the caveat even when the unfinished fiber has not reached the sensor yet.
  const direct = createElement('cwlaser', 300, 50);
  direct.params.beamMode = 'line';
  elements.push(direct);
  traceScene(elements, fibers, { fiberEmissionBudget: 2 });
  const omitted = weakLightShortfallFromLastTrace();
  assert.ok(omitted.some(row => row.sourceId === source.id && row.fraction > 0));
  assert.equal(detectorReading(meter.id).weakLightIncomplete, true);
  assert.match(WEAK_LIGHT_NOTE, /fiber propagation budget/);
  traceScene(elements, fibers);
  assert.equal(detectorReading(meter.id).weakLightIncomplete, undefined, 'the next complete trace clears the caveat');
});

test('light in other fibers, for which a capillary waits, takes nothing from the hops of its own path', () => {
  // Sixty hops at most, with or without eight unrelated fibers beside.
  for (const [count, beside, want] of [[53, 0, 1], [53, 8, 1], [60, 8, 1], [61, 0, 0], [61, 8, 0]]) {
    const { source, meter, fibers, elements } = chain(count);
    Object.assign(fibers[0], { fiberModel: 'argon', lengthM: 1, lossModel: 'manual', lossDbPerM: 0 });
    const other = chain(beside || 1);
    for (const el of other.elements) el.y += 250;
    for (const f of other.fibers) { f.id = `beside-${f.id}`; for (const p of f.pts) p.y += 250; }
    traceScene([...elements, ...(beside ? other.elements : [])], [...fibers, ...(beside ? other.fibers : [])]);
    const what = `${count} fibers, ${beside} beside`;
    assert.ok(Math.abs((detectorReading(meter.id)?.signal ?? 0) - want) < 1e-8, what);
    const missed = weakLightShortfallFromLastTrace().find(row => row.sourceId === source.id)?.fraction ?? 0;
    assert.ok(Math.abs(missed - (1 - want)) < 1e-8, what);
    if (beside) assert.ok(Math.abs(detectorReading(other.meter.id).signal - 1) < 1e-8, `${what}: the light beside`);
  }
});

test('the name of a fiber counts for nothing', () => {
  for (const [count, want] of [[31, 1], [60, 1], [61, 0]]) {
    const { meter, fibers, elements } = chain(count);
    fibers.forEach((f, i) => { f.id = `bench:fiber-${i}:fiber`; });
    traceScene(elements, fibers);
    assert.ok(Math.abs((detectorReading(meter.id)?.signal ?? 0) - want) < 1e-8, `${count} fibers`);
  }
});

test('of two arms merged in one fiber, each has the hops of its own path', () => {
  const place = (type, x, params, y = 0, rot = 0) => { const el = createElement(type, x, y); el.rot = rot; Object.assign(el.params, params); return el; };
  const lossless = { width: 20, propagate: true, inputNA: 0.9, groupIndex: 1, lossDbPerM: 0, out0: { mode: 'diverge', na: 0.01 }, out1: { mode: 'diverge', na: 0.01 } };
  // One arm comes through a patch fiber and the other directly, into one
  // fiber that `after` more follow.
  for (const model of ['argon', 'glass']) for (const [after, blocked, want, lost] of [[58, 0, 1, 0], [59, 0, 0.5, 0.5], [59, 1, 0.5, 0], [59, -1, 0, 0.5], [60, 0, 0, 1]]) {
    const source = place('cwlaser', -50, { beamMode: 'line', avgPowerW: 1 }, -150, 45), meter = place('powermeter', 580 + after * 130, { aperture: 200 });
    const elements = [source, place('bs', 100, { ratio: 0.5 }, 0, 45), place('mirror', 250, {}, 150, 90), place('mirror', 250, {}, -150, 90), meter,
      ...(blocked ? [place('blocker', 175, {}, -75 * blocked, -45 * blocked)] : [])];
    const first = { ...lossless, id: 'one', kind: 'fiber', pts: [{ x: 400, y: 0 }, { x: 500, y: 0 }], ...(model === 'argon' ? { fiberModel: 'argon', lengthM: 1, lossModel: 'manual' } : {}) };
    const patch = { ...lossless, id: 'patch', kind: 'fiber', pts: [{ x: 340, y: -60 }, { x: 385, y: -15 }], width: 4 };
    const rest = Array.from({ length: after }, (_, i) => ({ ...lossless, id: `after-${i}`, kind: 'fiber', pts: [{ x: 550 + i * 130, y: 0 }, { x: 650 + i * 130, y: 0 }] }));
    traceScene(elements, [first, patch, ...rest]);
    const what = `${model}, ${after} after, ${blocked} blocked`;
    assert.ok(Math.abs((detectorReading(meter.id)?.signal ?? 0) - want) < 1e-6, `${what}: ${detectorReading(meter.id)?.signal}`);
    const missed = weakLightShortfallFromLastTrace().reduce((sum, row) => sum + row.fraction, 0);
    assert.ok(Math.abs(missed - lost) < 1e-6, `${what}: ${missed} untraced`);
  }
});
