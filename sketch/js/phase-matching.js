// SPDX-FileCopyrightText: 2026 Luca Genchi and contributors
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Phase matching in a uniaxial crystal (step P6 of the Physics in 2D track,
// docs/physics/phase-matching.md). DOM-free; the Crystal element's χ⁽²⁾ mode
// uses it when a crystal material is chosen.
//
// Type I in a negative crystal, o + o → e: two ordinary waves make an
// extraordinary one. The optic axis lies in the drawing plane, so ordinary
// light is s (out of the plane) and the light made is p (in it).
//
// The plate is described in the coordinates of its entrance face: m̂ is the
// face normal, pointing the way the light travels, and t̂ runs along the
// face. The polarization that two waves drive has the sum of their wave
// vectors, and the face conserves the components along t̂, so the generated
// wave shares that sum exactly and only the components along m̂ can differ:
//
//   Δk = 2π (q₃/λ₃ − q₁/λ₁ − q₂/λ₂),  q the index-vector component along m̂.
//
// Undepleted, the light made in a thickness L is sinc²(ΔkL/2) of what a
// phase-matched crystal would make. That factor is relative: it multiplies
// the efficiency set on the element, which is the value at Δk = 0.

import { MATERIAL_RECORDS, fitIndex } from './materials/catalogue.js';
import { crystalName, crystalWave, extraordinaryIndex, walkoffAngle } from './uniaxial.js';

export const PHASE_MATCHING_MATERIALS = Object.freeze(['bbo']);
export const PHASE_MATCHING_OPTIONS = Object.freeze([
  ['set', 'Off (any angle)'],
  ['bbo', 'BBO, type I'],
]);
export const hasPhaseMatching = material => PHASE_MATCHING_MATERIALS.includes(material);

export const CRYSTAL_LENGTH_RANGE = Object.freeze([0.01, 50]);
export const crystalLengthMm = value => {
  const mm = Number(value);
  return Number.isFinite(mm) && mm > 0 ? Math.min(CRYSTAL_LENGTH_RANGE[1], Math.max(CRYSTAL_LENGTH_RANGE[0], mm)) : 1;
};

const D2R = Math.PI / 180;
// The half phase mismatch at which sinc² is one half.
export const HALF_POWER_PHASE = 1.3915573782515;

// The principal indices at a vacuum wavelength, or { issue } where the
// crystal has no data.
export function phaseMatchingIndices(material, wavelengthNm) {
  const record = hasPhaseMatching(material) ? MATERIAL_RECORDS.get(material) : null;
  if (!record) return { issue: 'no crystal is chosen' };
  const no = fitIndex(record.ordinary, wavelengthNm), ne = fitIndex(record.extraordinary, wavelengthNm);
  if (no === null || ne === null) {
    const [lo, hi] = [0, 1].map(i => (i ? Math.min : Math.max)(record.ordinary.range[i], record.extraordinary.range[i]));
    return { issue: `${crystalName(record)} has index data only for ${lo}–${hi} nm` };
  }
  return { no, ne };
}

export const sincSquared = x => (Math.abs(x) < 1e-6 ? 1 - x * x / 3 : (Math.sin(x) / x) ** 2);

const T = { x: 0, y: 1 }, M = { x: 1, y: 0 };

// The mismatch of a plate for two waves that arrive with the components
// `nt1` and `nt2` of their index vectors along the face (n sin i outside it).
// `axis` is the optic axis as { m, t }, its components along the two face
// directions. Returns { halfPhase: ΔkL/2, wavelengthNm, thetaRad, walkoffRad },
// θ the angle of the generated wave's normal to the optic axis, or { issue }.
export function plateMismatch({ material, axis, lengthMm, wavelengthNm, partnerNm = wavelengthNm, nt1 = 0, nt2 = nt1 }) {
  const made = 1 / (1 / wavelengthNm + 1 / partnerNm);
  const [a, b, c] = [wavelengthNm, partnerNm, made].map(nm => phaseMatchingIndices(material, nm));
  const issue = a.issue || b.issue || c.issue;
  if (issue) return { issue };
  const optic = { x: axis.m, y: axis.t };
  const wave = (kind, nt, { no, ne }) => crystalWave(kind, nt, T, M, { no, ne, axis: optic });
  const one = wave('o', nt1, a), two = wave('o', nt2, b);
  const out = wave('e', made * (nt1 / wavelengthNm + nt2 / partnerNm), c);
  if (!one || !two || !out) return { issue: 'the light is totally reflected at its face' };
  const thetaRad = Math.acos(Math.min(1, Math.abs(out.k.x * optic.x + out.k.y * optic.y)));
  return {
    // λ in nm and L in mm.
    halfPhase: Math.PI * lengthMm * 1e6 * (out.N.x / made - one.N.x / wavelengthNm - two.N.x / partnerNm),
    wavelengthNm: made, thetaRad, walkoffRad: walkoffAngle(c.no, c.ne, thetaRad),
  };
}

// The angle between the wave normal and the optic axis at which two
// collinear waves are phase matched, in radians: n_e(θ) at the new
// wavelength equals the mean of the two ordinary indices, weighted by
// frequency. { issue } where no angle does it.
export function phaseMatchingAngle(material, wavelengthNm, partnerNm = wavelengthNm) {
  const made = 1 / (1 / wavelengthNm + 1 / partnerNm);
  const [a, b, c] = [wavelengthNm, partnerNm, made].map(nm => phaseMatchingIndices(material, nm));
  const issue = a.issue || b.issue || c.issue;
  if (issue) return { issue };
  const needed = made * (a.no / wavelengthNm + b.no / partnerNm);
  const s2 = (needed ** -2 - c.no ** -2) / (c.ne ** -2 - c.no ** -2);
  if (!(s2 >= 0 && s2 <= 1)) return { issue: `no angle phase-matches it in this crystal` };
  const thetaRad = Math.asin(Math.sqrt(s2));
  return { thetaRad, index: extraordinaryIndex(c.no, c.ne, thetaRad), wavelengthNm: made };
}

// The walk-off of the light made at `wavelengthNm`, at θ to the optic axis:
// how far its beam runs from the light that makes it.
export function walkoffAt(material, wavelengthNm, thetaRad) {
  const { no, ne, issue } = phaseMatchingIndices(material, wavelengthNm);
  return issue ? null : walkoffAngle(no, ne, thetaRad);
}

// The full width between the two half-power points of `factor` around x0, where
// it is 1, searched outwards from `step` and bisected, inside [lo, hi]. The side
// lobes of sinc² stay below 0.05, so the first value under one half ends the
// central one. Infinity where the factor is still above one half at an end of the
// range; null where the crystal has no data to tell.
function halfPowerWidth(factor, x0, step, lo, hi) {
  const side = sign => {
    const end = sign > 0 ? hi - x0 : x0 - lo;
    let inside = 0, outside = Math.min(step, end);
    for (;;) {
      const f = factor(x0 + sign * outside);
      if (f === null) return null;
      if (f < 0.5) break;
      if (outside >= end) return Infinity;
      inside = outside; outside = Math.min(end, outside * 1.2);
    }
    for (let i = 0; i < 60; i++) {
      const mid = (inside + outside) / 2;
      if (factor(x0 + sign * mid) >= 0.5) inside = mid; else outside = mid;
    }
    return (inside + outside) / 2;
  };
  const up = side(1), down = side(-1);
  return up === null || down === null ? null : up + down;
}

// For one narrow line, at normal incidence, in a plate cut for doubling
// `wavelengthNm`: how far the plate can be turned (`turnDeg`, the angle of
// incidence outside it) and the line tuned (`bandNm`) between the points where
// the conversion factor is one half. Full widths; Infinity for one that reaches
// past ±30° or an end of the crystal's data.
export function phaseMatchingAcceptance(material, wavelengthNm, lengthMm) {
  const matched = phaseMatchingAngle(material, wavelengthNm);
  if (matched.issue) return matched;
  const axis = { m: Math.cos(matched.thetaRad), t: Math.sin(matched.thetaRad) };
  const factor = (nm, turnDeg) => {
    const nt1 = Math.sin(turnDeg * D2R), found = plateMismatch({ material, axis, lengthMm, wavelengthNm: nm, nt1 });
    return found.issue ? null : sincSquared(found.halfPhase);
  };
  const { ordinary, extraordinary } = MATERIAL_RECORDS.get(material);
  const [lo, hi] = [2 * Math.max(ordinary.range[0], extraordinary.range[0]), Math.min(ordinary.range[1], extraordinary.range[1])];
  return {
    thetaRad: matched.thetaRad,
    turnDeg: halfPowerWidth(x => factor(wavelengthNm, x), 0, 1e-4, -30, 30),
    bandNm: halfPowerWidth(x => factor(x, 0), wavelengthNm, 1e-3, lo, hi),
  };
}

// Where along [loNm, hiNm] of the harmonic the field changes sign: the zeros
// of sinc(ΔkL/2), at ΔkL/2 = ±π, ±2π, … `halfPhaseAt` gives ΔkL/2 at a
// wavelength, or null.
export function signChanges(halfPhaseAt, loNm, hiNm, points = 512) {
  const found = [];
  let nm0 = loNm, x0 = halfPhaseAt(loNm);
  for (let i = 1; i <= points; i++) {
    const nm1 = loNm + (hiNm - loNm) * i / points, x1 = halfPhaseAt(nm1);
    if (x0 !== null && x1 !== null) {
      const low = Math.min(x0, x1) / Math.PI, high = Math.max(x0, x1) / Math.PI;
      for (let k = Math.floor(low) + 1; k <= high; k++) {
        if (!k) continue;   // sinc is 1 at zero mismatch, not zero
        let a = nm0, b = nm1;
        for (let j = 0; j < 40; j++) {
          const mid = (a + b) / 2;
          if ((x0 - k * Math.PI) * (halfPhaseAt(mid) - k * Math.PI) > 0) a = mid; else b = mid;
        }
        found.push((a + b) / 2);
      }
    }
    nm0 = nm1; x0 = x1;
  }
  return found.sort((a, b) => a - b);
}

// A smooth function of the wavelength read from `nodes` values over
// [loNm, hiNm], by the cubic through the four around it. ΔkL/2 is smooth where
// its sinc² is not, so a spectrum can be weighed at thousands of wavelengths
// for the price of a few dozen waves. Null where the function is: outside the
// one stretch the crystal has data for.
export function smoothPhase(at, loNm, hiNm, nodes = 65) {
  const nodesOver = (lo, hi) => Array.from({ length: nodes }, (_, i) => at(lo + (hi - lo) * i / (nodes - 1)));
  let [lo, hi] = [loNm, hiNm], y = nodesOver(lo, hi);
  const first = y.findIndex(v => v !== null), last = y.findLastIndex(v => v !== null);
  if (first < 0 || !(hi > lo)) return () => null;
  if (first > 0 || last < nodes - 1) {
    // The edge of the data between a wavelength that has them and one without.
    const edge = (some, none) => {
      for (let i = 0; i < 50; i++) { const mid = (some + none) / 2; if (at(mid) === null) none = mid; else some = mid; }
      return some;
    };
    const step = (hi - lo) / (nodes - 1), from = lo;
    if (first > 0) lo = edge(from + step * first, from + step * (first - 1));
    if (last < nodes - 1) hi = edge(from + step * last, from + step * (last + 1));
    y = nodesOver(lo, hi);
    if (!(hi > lo) || y.some(v => v === null)) return at;
  }
  const step = (hi - lo) / (nodes - 1);
  return nm => {
    if (nm < lo - 1e-9 || nm > hi + 1e-9) return null;
    const u = (nm - lo) / step, i = Math.min(nodes - 4, Math.max(0, Math.floor(u) - 1)), t = u - i;
    const [a, b, c, d] = [t, t - 1, t - 2, t - 3];
    return -y[i] * b * c * d / 6 + y[i + 1] * a * c * d / 2 - y[i + 2] * a * b * d / 2 + y[i + 3] * a * b * c / 6;
  };
}
