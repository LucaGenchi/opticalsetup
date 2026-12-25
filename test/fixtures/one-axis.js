// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Two beams that are to act on each other have to be in one place. This joins a
// second arm to a beam along y = 0, as a dichroic does on an optical table.

import { createElement } from '../../sketch/js/elements.js';

// `elements` are the second arm as if it ran along x like the first one: a laser
// and what stands in its beam, each at its x. Copies of them are turned to stand
// beside the first beam and to meet it on a dichroic at x = `at`, so that every path
// length stays what it was. The dichroic passes the first beam and turns the second:
// `long` says that the second one has the longer wavelength, `cutoff` is between them.
export function joinArm(elements, { at = 160, cutoff = 900, long = true } = {}) {
  const dichroic = createElement('dichroic', at, 0);
  dichroic.rot = 45;
  Object.assign(dichroic.params, { dtype: long ? 'shortpass' : 'longpass', cutoff, length: 30 });
  return [...elements.map(el => ({ ...el, x: at, y: at - el.x, rot: (el.rot || 0) - 90 })), dichroic];
}

// A bench drawn with its second arm at y = `arm`, and what both beams reach at
// arm / 2, with that arm joined to the first beam at x = `at`.
export function meet(arm, at, elements) {
  const second = elements.filter(el => el.y === arm && el.x < at), first = elements.filter(el => !second.includes(el));
  const colour = list => list.find(el => el.type.endsWith('laser') && Number.isFinite(el.params.wavelength)).params.wavelength;
  const [a, b] = [colour(first), colour(second)];
  return [...first.map(el => (el.y === arm / 2 ? { ...el, y: 0 } : el)), ...joinArm(second, { at, cutoff: (a + b) / 2, long: b > a })];
}
