// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// How much the two bands that a filter leaves of one pulse, on both sides of a
// wavelength, overlap in time at a crystal: each is a pulse of its own, that comes at the
// mean time of its colours with the duration that a detector there reads for it alone.
// `beams` are those at the crystal, which stands at x. null where that duration is not known.

import { createElement } from '../../sketch/js/elements.js';
import { mixOverlap } from '../../sketch/js/parametric.js';
import { detectorReading, traceScene } from '../../sketch/js/raytrace.js';

export function bandOverlap(elements, paths, x, cutoff, beams) {
  const sides = ['longpass', 'shortpass'].map(ftype => {
    const filter = createElement('filter', x - 40, 0), end = createElement('detector', x, 0);
    Object.assign(filter.params, { ftype, cutoff, length: 80 });
    end.params.aperture = 80;
    traceScene([...elements, filter, end], paths);
    const mine = beams.filter(beam => (ftype === 'longpass') === beam.wl > cutoff), power = mine.reduce((sum, beam) => sum + beam.power, 0);
    return { pulse: { ...mine[0].pulse, pulseWidthFs: detectorReading(end.id)?.pulse?.stretchedPulseWidthFs }, opl: mine.reduce((sum, beam) => sum + beam.power * beam.opl, 0) / power };
  });
  return sides.every(side => side.pulse.pulseWidthFs > 0) ? mixOverlap(...sides).factor : null;
}
