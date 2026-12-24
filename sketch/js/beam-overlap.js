// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later

// Whether two beams meet in space.
//
// A process that takes n photons from one beam and m from another is driven at
// each point by I₁ⁿ·I₂ᵐ. Its signal is compared with that of the same two beams on
// one axis, so beams that share an axis give 1 whatever their sizes, and an
// aligned setup is left as it is:
//
//   G = ∫ I₁ⁿ I₂ᵐ dV  /  the same with both axes together.
//
// For two round Gaussian beams side by side, one photon each, that is
// exp(−2d²/(w₁² + w₂²)), with d the distance of the axes and w the 1/e² radii.
// Where the axes cross at an angle it is summed slice by slice along the
// bisector, each slice weighed by how bright both beams are there.
//
// The drawing is one plane: the beams are taken to be at the same height.
// Walk-off, and the phase mismatch that a crossing angle brings, are not computed.

// Below this overlap two beams have not met, and nothing is drawn.
export const MIN_SPACE_OVERLAP = 0.01;
// A beam drawn as a simple line has no width of its own: it counts as 1 mm wide.
export const LINE_BEAM_RADIUS_MM = 0.5;
// The length of crystal two beams mix in. The drawn body is far longer than a
// real crystal: this much of it counts, where the beams come closest inside it.
export const MIXING_LENGTH_MM = 2;
// Beams that run against each other mix no colours in a crystal, as no phase
// matching holds for them. Their directions differ by more than this (cosine).
export const OPPOSITE_COSINE = -0.2;

const NODES = [0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363];
const WEIGHTS = [0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];

// Two beams are { xMm, zMm, angleRad, radiusMm: s => mm, focusMm, zRMm }: a point
// of the axis, its direction from the bisector (z), and the 1/e² radius at the
// distance s along the axis from that point; `focusMm` is where along it the beam
// is narrowest, if it has a focus. The medium reaches along z from `fromMm` to `toMm`,
// and `lengthMm` of it counts.
// Returns { factor, apartMm, atMm }: G, how far apart the axes are where they come
// closest inside the medium, and where along z that is. The length that counts is
// centred there, or as near to it as the medium leaves room for.
export function overlapInSpace(a, b, { orderA = 1, orderB = 1, fromMm = -MIXING_LENGTH_MM / 2, toMm = MIXING_LENGTH_MM / 2, lengthMm = MIXING_LENGTH_MM } = {}) {
  const axis = beam => {
    const cos = Math.cos(beam.angleRad || 0), tan = Math.tan(beam.angleRad || 0);
    return { cos, tan, at: z => beam.xMm + (z - (beam.zMm || 0)) * tan, radius: z => beam.radiusMm((z - (beam.zMm || 0)) / cos) };
  };
  const one = axis(a), two = axis(b);
  if (!(one.cos > 1e-6) || !(two.cos > 1e-6)) return { factor: 0, apartMm: Infinity, atMm: 0 };
  const length = Math.min(Math.max(0, lengthMm), Math.max(0, toMm - fromMm)), first = Math.min(fromMm, toMm) + length / 2, last = Math.max(fromMm, toMm) - length / 2;
  const slope = one.tan - two.tan, apart = z => one.at(z) - two.at(z);
  const meet = Math.abs(slope) > 1e-12 ? -apart(0) / slope : 0, within = (lo, hi) => Math.min(hi, Math.max(lo, meet));
  const closest = within(first, last), atMm = within(Math.min(fromMm, toMm), Math.max(fromMm, toMm));
  // What a slice makes, with the beams where they are and on one axis.
  const slice = z => {
    const w1 = one.radius(z), w2 = two.radius(z);
    if (!(w1 > 0) || !(w2 > 0)) return [0, 0];
    const p = 2 * orderA / (w1 * w1), q = 2 * orderB / (w2 * w2);
    const together = (w1 ** (-2 * orderA)) * (w2 ** (-2 * orderB)) / Math.sqrt(p + q);
    // Across the plane of the drawing a tilted beam is wider by 1/cos.
    const p1 = p * one.cos ** 2, q1 = q * two.cos ** 2;
    return [together / Math.sqrt(p1 + q1) * Math.exp(-p1 * q1 / (p1 + q1) * apart(z) ** 2), together / Math.sqrt(p + q)];
  };
  let made = 0, most = 0;
  if (length > 0) {
    // Steps as fine as what changes along z: the crossing, and each focus.
    const lo = closest - length / 2, hi = closest + length / 2, cuts = new Set([lo, hi, closest]);
    const around = (z, step) => {
      if (!Number.isFinite(z) || !(step > 0) || !Number.isFinite(step)) return;
      for (const k of [0, 0.5, 1, 2, 4, 8, 16, 32]) for (const at of [z - k * step, z + k * step]) if (at > lo && at < hi) cuts.add(at);
    };
    if (Math.abs(slope) > 1e-12) around(-apart(0) / slope, Math.min(one.radius(closest), two.radius(closest)) / Math.abs(slope));
    for (const [beam, line] of [[a, one], [b, two]]) if (Number.isFinite(beam.focusMm)) around((beam.zMm || 0) + beam.focusMm * line.cos, beam.zRMm);
    const edges = [...cuts].sort((x, y) => x - y);
    for (let i = 1; i < edges.length; i++) {
      const middle = (edges[i] + edges[i - 1]) / 2, half = (edges[i] - edges[i - 1]) / 2;
      if (!(half > 0)) continue;
      NODES.forEach((node, k) => {
        for (const side of [-1, 1]) {
          const [here, best] = slice(middle + side * node * half);
          made += WEIGHTS[k] * half * here;
          most += WEIGHTS[k] * half * best;
        }
      });
    }
  } else [made, most] = slice(closest);
  const factor = most > 0 ? Math.min(1, made / most) : 0;
  return { factor: Number.isFinite(factor) ? factor : 0, apartMm: Math.abs(apart(atMm)), atMm };
}
