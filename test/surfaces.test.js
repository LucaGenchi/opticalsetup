// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The surface library the canvas and the lens designer share (step A4,
// sketch/js/surfaces.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import * as library from '../sketch/js/surfaces.js';
import * as designer from '../calculators/lens-design/engine/surfaces.js';
import { asphereSag, asphereSlope } from '../sketch/js/asphere.js';

const { conicDomain, heldConicSag, intersect, makeSurface, meridionalCrossing, normalAt, sag, sagSlopeRho, sphereSag } = library;
const close = (a, b, tol, label = '') => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);
// A fixed sequence, so that a failure repeats.
const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('the lens designer uses the same functions, not a copy', async () => {
  assert.deepEqual(Object.keys(designer).sort(), Object.keys(library).sort());
  for (const name of Object.keys(library)) assert.equal(designer[name], library[name], name);
  // Nor does the canvas keep one: neither a conic root nor a sphere of its own.
  for (const file of ['asphere.js', 'lensgroup.js']) {
    assert.doesNotMatch(await readFile(new URL(`../sketch/js/${file}`, import.meta.url), 'utf8'), /1 - \(1 \+ k\) \*|R \* R - y \* y/, file);
  }
});

test('the canvas and the designer cross the same surface at the same place', () => {
  const next = random(11), between = (lo, hi) => lo + (hi - lo) * next();
  let met = 0;
  for (let i = 0; i < 4000; i++) {
    const radius = i % 7 ? (next() < 0.5 ? -1 : 1) * between(15, 300) : 0, conic = i % 3 ? between(-3, 0.8) : 0;
    // Departures of real aspheres: tens of micrometres at the rim, to A16.
    const terms = i % 2 ? Array.from({ length: 7 }, (_, j) => between(-1, 1) * 0.02 / 10 ** (2 * j + 4)) : [];
    const surf = makeSurface({ radius, conic, asphere: terms });
    const angle = between(-0.35, 0.35), z0 = between(-60, -25), r0 = between(-6, 6) - Math.tan(angle) * -z0;
    const t = meridionalCrossing(surf, { z0, r0, dz: Math.cos(angle), dr: Math.sin(angle) }, { halfAperture: 10, minT: 0.05 });
    const found = intersect(surf, [0, r0, z0], [0, Math.sin(angle), Math.cos(angle)], 0.05);
    const inside = found.t !== undefined && Math.abs(r0 + found.t * Math.sin(angle)) < 10 - 1e-6;
    if (inside) { assert.ok(t !== null, `${JSON.stringify(surf)} ${angle} ${z0} ${r0}`); close(t, found.t, 1e-8, 'distance'); met++; }
    else if (t !== null) close(Math.abs(r0 + t * Math.sin(angle)), 10, 1e-5, 'at the rim only');
  }
  assert.ok(met > 3000, `${met} crossings compared`);
});

test('the canvas finds the nearest of several crossings, from either side, where one iteration would follow one', () => {
  // Across a strongly curved face, almost along the vertex plane: in at one
  // side and out at the other.
  const bowl = makeSurface({ radius: 12, conic: -1 }), h = 10;   // z = r² / 24
  const across = { z0: 2, r0: -20, dz: 0, dr: 1 }, root = Math.sqrt(48);
  close(meridionalCrossing(bowl, across, { halfAperture: h, minT: 0.05 }), 20 - root, 1e-9, 'first');
  close(meridionalCrossing(bowl, across, { halfAperture: h, minT: 20 }), 20 + root, 1e-9, 'second, from inside');
  // A graze: z = r²/24 touched by its tangent at r = 6, z = 1.5, slope 1/2.
  const n = Math.hypot(1, 0.5);
  const graze = meridionalCrossing(bowl, { z0: 1.5 - 5, r0: 6 - 10, dz: 0.5 / n, dr: 1 / n }, { halfAperture: h, minT: 0.05 });
  close(graze, 10 * n, 1e-3, 'tangent');
  // A miss, a clipped rim, a central hole.
  assert.equal(meridionalCrossing(bowl, { z0: -1, r0: -20, dz: 0, dr: 1 }, { halfAperture: h, minT: 0.05 }), null);
  assert.equal(meridionalCrossing(bowl, { z0: -5, r0: 10.1, dz: 1, dr: 0 }, { halfAperture: h, minT: 0.05 }), null);
  assert.equal(meridionalCrossing(bowl, { z0: -5, r0: 1, dz: 1, dr: 0 }, { halfAperture: h, minT: 0.05, accept: () => false }), null);
});

test('a crossing is not lost among the terms of a degree-32 equation', () => {
  // Built in powers of t and then converted, this one was: the conversion
  // cancels numbers of 1e10.
  const surf = makeSurface({ radius: 32.13, asphere: [-1.03e-6, -1.73e-9, -1.13e-10, 1.54e-12, 8.87e-15, 1.44e-16, -1.58e-18] });
  const ray = { z0: -51.645, r0: 12.957, dz: Math.cos(-0.3497), dr: Math.sin(-0.3497) };
  const t = meridionalCrossing(surf, ray, { halfAperture: 10, minT: 0.05 });
  assert.ok(t !== null);
  close(ray.z0 + ray.dz * t, sag(surf, (ray.r0 + ray.dr * t) ** 2), 1e-9, 'on the surface');
});

test('sag, slope and normal agree, to A16, and the canvas reads the same ones', () => {
  const surf = makeSurface({ radius: 40, conic: -0.6, asphere: [2e-5, -3e-8, 1e-10, 2e-12, -1e-14, 1e-16, 1e-18] });
  for (const r of [0, 0.5, 4, 9]) {
    const step = 1e-5, slope = (sag(surf, (r + step) ** 2) - sag(surf, (r - step) ** 2)) / (2 * step);
    close(2 * r * sagSlopeRho(surf, r * r), slope, 1e-8, 'slope');
    const [, ny, nz] = normalAt(surf, 0, r);
    close(-ny / nz, slope, 1e-8, 'normal');
  }
  const profile = { R: 40, k: -0.6, a4: 2e-5, a6: -3e-8, a8: 1e-10 };
  const same = makeSurface({ radius: 40, conic: -0.6, asphere: [2e-5, -3e-8, 1e-10] });
  for (const y of [-9, -1, 0, 3, 8]) {
    close(asphereSag(y, profile), sag(same, y * y), 1e-14, 'sag');
    close(asphereSlope(y, profile), 2 * y * sagSlopeRho(same, y * y), 1e-14, 'slope');
  }
});

test('past the rim of a conic the library says so, and a drawing holds the rim', () => {
  const sphere = makeSurface({ radius: 10 });
  close(conicDomain(sphere), 100, 1e-12, 'domain');
  assert.ok(Number.isNaN(sag(sphere, 121)));
  close(heldConicSag(0.1, 0, 121), 10, 1e-12, 'a sphere stops at its equator');
  close(sphereSag(11, -10), -10, 1e-12, 'also a concave one');
  assert.equal(sphereSag(5, 0), 0);
  for (const y of [9, 11, 1e6]) assert.ok(Number.isFinite(asphereSag(y, { R: 10, k: 0 })) && Number.isFinite(asphereSlope(y, { R: 10, k: 0 })));
});
