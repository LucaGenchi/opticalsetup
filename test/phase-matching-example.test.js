// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Step P6's example does what its page says (tools/examples-content.mjs): the
// scene is traced as shipped and with each change the page lists, from the
// setup as it opens, and every number the page quotes is read here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registry } from '../sketch/js/elements.js';
import '../sketch/js/detector-instruments.js';
import { parseSketch } from '../sketch/js/state.js';
import { traceScene, detectorReading } from '../sketch/js/raytrace.js';
import { enhancedReading } from '../sketch/js/detector-measurements.js';

const file = new URL('../Examples/Nonlinear Optics/Phase matching — doubling 800 nm in BBO.json', import.meta.url);
async function run(edit = () => {}) {
  const scene = parseSketch(await readFile(file, 'utf8'), registry);
  const get = id => scene.elements.find(el => el.id === id);
  edit(get);
  traceScene(scene.elements, scene.beams);
  return {
    mW: 1000 * (enhancedReading(get('blue'), scene.elements)?.detectedPowerW ?? 0),
    leftMW: 1000 * (enhancedReading(get('red'), scene.elements)?.detectedPowerW ?? 0),
    fs: detectorReading('blue')?.pulse?.stretchedPulseWidthFs,
    panel: registry.crystal.params.find(p => p.key === 'matchState').readout(get('crystal').params, get('crystal')),
  };
}
const close = (actual, expected, tolerance, what) => assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} != ${expected} ± ${tolerance}`);

test('phase matching example: the figures its page quotes', async () => {
  const { mW, leftMW, fs, panel } = await run();
  close(mW, 414, 0.5, '400 nm');
  close(mW + leftMW, 1000, 0.01, 'power');
  close(fs, 88, 0.5, 'duration');
  assert.match(panel, /800 nm → 400 nm: phase matching leaves 82\.9%/);
  assert.match(panel, /θ = 29\.20°; Δk = 0 at 29\.21°/);
  assert.match(panel, /Δk·L = 0\.167 rad/);
  assert.match(panel, /9\.82 nm of 800 nm light/);
  assert.match(panel, /ρ = 3\.88°/);
});

test('phase matching example: each change in its table', async () => {
  const crystal = params => get => Object.assign(get('crystal').params, params), laser = params => get => Object.assign(get('laser').params, params);
  const turn = deg => get => { get('crystal').rot = deg; };
  for (const [what, edits, mW, fs] of [
    ['turned by 0.3°', [turn(0.3)], 267], ['turned by 0.5°', [turn(0.5)], 107],
    ['polarized at 45°', [laser({ pol: 45 })], 104], ['polarized at 0°', [laser({ pol: 0 })], 0],
    ['820 nm', [laser({ wavelength: 820 })], 12.6], ['820 nm, turned by −1.1°', [laser({ wavelength: 820 }), turn(-1.1)], 417],
    ['0.1 mm', [crystal({ lengthMm: 0.1 })], 496, 71], ['2 mm', [crystal({ lengthMm: 2 })], 171, 339],
  ]) {
    const read = await run(get => edits.forEach(edit => edit(get)));
    close(read.mW, mW, mW < 20 ? 0.05 : 0.5, what);
    if (fs) close(read.fs, fs, 0.5, `${what}, duration`);
  }
});
